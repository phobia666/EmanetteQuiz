import 'dotenv/config';
import http from 'http';
import express from 'express';
import { Server } from 'socket.io';
import { io as ioc } from 'socket.io-client';
import assert from 'assert';
import * as engine from './src/services/sessionEngine.js';
import { registerSockets } from './src/sockets/handlers.js';
import { adminRouter } from './src/routes/admin.js';
import { _resetAdminLockForTest } from './src/services/adminAuth.js';
import { pool } from './src/db.js';

// Fast timers for testing all 50 questions & 5 category transitions
process.env.COUNTDOWN_SECONDS = '1';
process.env.CATEGORY_TRANSITION_SECONDS = '1';

const app = express();
app.use(express.json());
app.use('/api/admin', adminRouter);
const server = http.createServer(app);
const io = new Server(server);
app.set('io', io);
registerSockets(io);

await new Promise((resolve) => server.listen(0, resolve));
const { port } = server.address();
const URL = `http://localhost:${port}`;

async function run() {
  _resetAdminLockForTest();
  const [[quiz]] = await pool.query('SELECT id FROM quizzes WHERE title = ?', [
    'Emanate Magazine Quiz',
  ]);
  assert(quiz, 'Emanate Magazine Quiz must be seeded');

  const { sessionId, code } = await engine.createSession(quiz.id);
  console.log(`Created test session ${code} (id=${sessionId}) for quiz ${quiz.id}`);

  // Authenticate as admin via /api/admin/login to obtain HttpOnly session cookie
  const loginRes = await fetch(`${URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
  });
  assert.strictEqual(loginRes.status, 200, 'Admin login must succeed');
  const adminCookie = loginRes.headers.get('set-cookie').split(';')[0];

  const admin = ioc(URL, { extraHeaders: { cookie: adminCookie } });
  const player = ioc(URL);

  await new Promise((r) =>
    admin.emit('admin:join', { code }, (res) => {
      assert.strictEqual(res.ok, true);
      r();
    })
  );

  let playerId;
  await new Promise((r) =>
    player.emit(
      'player:join',
      {
        code,
        name: 'FlowTester',
        participantId: 'FLOW-001',
        contact: 'flow@test.com',
      },
      (res) => {
        assert.strictEqual(res.ok, true);
        assert.strictEqual(res.state.phase, 'lobby');
        playerId = res.playerId;
        r();
      }
    )
  );

  // Security check: participant cannot advance
  await new Promise((r) =>
    player.emit('admin:next', (res) => {
      assert.strictEqual(res.ok, false);
      assert(res.error.includes('Unauthorized'));
      r();
    })
  );

  const events = [];
  let currentQuestion = null;

  player.on('session:countdown', (d) => {
    events.push({ type: 'countdown', startsAt: d.startsAt });
  });

  player.on('session:category_transition', async (d) => {
    events.push({
      type: 'category_transition',
      catPos: d.category?.position,
      title: d.category?.title,
      questionIndex: d.questionIndex,
      durationSec: d.durationSec,
    });

    // Test reconnection snapshot during Category 2 transition
    if (d.category?.position === 2) {
      const snap = engine.snapshot(code, playerId);
      assert.strictEqual(snap.phase, 'category_transition');
      assert.strictEqual(snap.categoryTransition.category.position, 2);
      assert(snap.categoryTransition.endsAt > Date.now() - 1000);
      // Test host skipping transition wait on Category 2
      admin.emit('admin:skipTransition', (res) => {
        assert.strictEqual(res.ok, true, 'Host skipTransition should succeed');
      });
    }
  });

  player.on('question:show', (q) => {
    assert.strictEqual(q.correct, undefined, 'Correct answer must never be in question:show');
    assert.strictEqual(q.correctAnswer, undefined);
    assert(q.category, `Question ${q.index + 1} must include category`);
    currentQuestion = q;
    events.push({
      type: 'question',
      index: q.index,
      catPos: q.category.position,
      catQPos: q.categoryPosition,
    });

    // Submit first option, then end question early via admin to walk all 50 rapidly
    player.emit('player:answer', { answer: [q.options[0].id] }, (res) => {
      assert.strictEqual(res.ok, true);
      admin.emit('admin:endQuestion', (endRes) => {
        assert.strictEqual(endRes.ok, true);
      });
    });
  });

  player.on('question:result', (r) => {
    events.push({ type: 'result', index: r.index, isLast: r.isLast });
    // Advance to next question/transition/finish
    admin.emit('admin:next', (res) => {
      assert.strictEqual(res.ok, true, `admin:next failed at Q${r.index + 1}: ${res.error}`);
    });
  });

  const finishedPromise = new Promise((resolve) => {
    player.on('session:finished', () => {
      events.push({ type: 'finished' });
      resolve();
    });
  });

  // Start quiz!
  await new Promise((r) =>
    admin.emit('admin:start', (res) => {
      assert.strictEqual(res.ok, true);
      r();
    })
  );

  await finishedPromise;

  // Assertions on full sequence
  const transitions = events.filter((e) => e.type === 'category_transition');
  const questions = events.filter((e) => e.type === 'question');
  const results = events.filter((e) => e.type === 'result');

  assert.strictEqual(transitions.length, 5, 'Should have 5 category transitions');
  assert.deepStrictEqual(
    transitions.map((t) => [t.catPos, t.questionIndex]),
    [
      [1, 0],
      [2, 10],
      [3, 20],
      [4, 30],
      [5, 40],
    ],
    'Category transitions must occur at indices 0, 10, 20, 30, 40'
  );
  assert.strictEqual(questions.length, 50, 'Should have 50 questions');
  assert.strictEqual(results.length, 50, 'Should have 50 results');
  assert.strictEqual(results[49].isLast, true, 'Q50 result should have isLast=true');

  // Verify MySQL persistence
  const [ansRows] = await pool.query(
    'SELECT COUNT(*) AS cnt FROM answers WHERE player_id = ?',
    [playerId]
  );
  assert.strictEqual(ansRows[0].cnt, 50, 'Player must have 50 answer rows in MySQL');

  const [lbRows] = await pool.query(
    'SELECT * FROM leaderboard WHERE session_id = ? AND player_id = ?',
    [sessionId, playerId]
  );
  assert.strictEqual(lbRows.length, 1, 'Leaderboard row must exist');
  assert.strictEqual(lbRows[0].rank, 1);

  console.log('PASSED: All 5 categories, 50 questions, category transitions, skipTransition, reconnect snapshot, and DB persistence verified!');

  admin.disconnect();
  player.disconnect();
  io.close();
  server.close();
  await pool.end();
  process.exit(0);
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
