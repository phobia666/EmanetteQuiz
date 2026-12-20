import 'dotenv/config';
import http from 'http';
import express from 'express';
import { Server } from 'socket.io';
import { io as ioc } from 'socket.io-client';
import assert from 'assert';
import { pool } from './src/db.js';
import { registerOrLoginParticipant, verifyParticipantFromCookie } from './src/services/participantAuth.js';
import { _resetAdminLockForTest } from './src/services/adminAuth.js';
import {
  listArticlesForParticipant,
  startOrResumeAttempt,
  submitAttemptAnswer,
  advanceAttemptQuestion,
  reconcileAllExpiredAttempts,
} from './src/services/attemptEngine.js';
import { adminRouter } from './src/routes/admin.js';
import { participantRouter } from './src/routes/participant.js';
import { registerSockets } from './src/sockets/handlers.js';

process.env.ADMIN_PASSWORD = 'audit-admin-password';
process.env.ADMIN_TOKEN_SECRET = 'audit-admin-secret-only';
process.env.PARTICIPANT_TOKEN_SECRET = 'audit-participant-secret-only';

const app = express();
app.use(express.json());
app.use('/api/admin', adminRouter);
app.use('/api', participantRouter);
const server = http.createServer(app);
const io = new Server(server);
app.set('io', io);
registerSockets(io);

await new Promise((r) => server.listen(0, r));
const { port } = server.address();
const BASE = `http://localhost:${port}`;

async function run() {
  _resetAdminLockForTest();
  await pool.query("DELETE FROM participants WHERE roll_number = 'AUDIT001'");

  const { participant, token: pToken } = await registerOrLoginParticipant({
    name: 'Audit Tester',
    rollNumber: 'AUDIT001',
    email: 'audit@test.com',
  });
  const pCookie = `lq_participant_session=${pToken}`;

  const list = await listArticlesForParticipant(participant.id);
  const art1Id = list.articles.find((a) => a.articleNumber === 1).quizId;

  // 1. Two-tab concurrency: simultaneous startOrResumeAttempt -> only 1 attempt created
  const [tab1Start, tab2Start] = await Promise.all([
    startOrResumeAttempt(participant.id, art1Id),
    startOrResumeAttempt(participant.id, art1Id),
  ]);
  assert.strictEqual(tab1Start.attemptId, tab2Start.attemptId, 'Two tabs must share one attemptId');
  const q1Id = tab1Start.question.id;
  const q1Deadline = tab1Start.question.questionEndsAt;

  // 2. Two-tab concurrency: simultaneous advanceAttemptQuestion(q1Id) -> advances ONLY once (Q1 -> Q2)
  const [adv1, adv2] = await Promise.all([
    advanceAttemptQuestion(participant.id, tab1Start.attemptId, q1Id),
    advanceAttemptQuestion(participant.id, tab1Start.attemptId, q1Id),
  ]);
  assert.strictEqual(adv1.question.index, 1, 'Tab 1 must be on Q2');
  assert.strictEqual(adv2.question.index, 1, 'Tab 2 must NOT double-advance to Q3!');
  assert.strictEqual(adv1.question.id, adv2.question.id);

  // 3. Stale tab submitting answer for Q1 while attempt is on Q2 -> rejected (409)
  await assert.rejects(
    () => submitAttemptAnswer(participant.id, tab1Start.attemptId, [tab1Start.question.options[0].id], q1Id),
    (err) => err.status === 409
  );

  // Verify Q1 was not extended or overwritten
  const [[q1Row]] = await pool.query(
    'SELECT answered, points FROM attempt_answers WHERE attempt_id = ? AND question_id = ?',
    [tab1Start.attemptId, q1Id]
  );
  assert.strictEqual(q1Row.answered, 0);
  assert.strictEqual(q1Row.points, 0);
  console.log('1. Two-tab concurrency (single attempt, no double-advance, stale-tab rejection) verified');

  // 4. Parallel scheduler executions on expired Q2 -> only finalizes Q2 once
  await pool.query(
    'UPDATE attempts SET question_ends_at = DATE_SUB(NOW(3), INTERVAL 5 SECOND) WHERE id = ?',
    [tab1Start.attemptId]
  );
  await Promise.all([reconcileAllExpiredAttempts(), reconcileAllExpiredAttempts()]);
  const [[attAfterSched]] = await pool.query(
    'SELECT current_index, total_points FROM attempts WHERE id = ?',
    [tab1Start.attemptId]
  );
  assert.strictEqual(attAfterSched.current_index, 2, 'Parallel schedulers must advance Q2 -> Q3 only once');
  console.log('2. Parallel scheduler idempotency verified');

  // 5. Separate signing secrets: participant token rejected by admin; admin token rejected by participant
  const pOnAdmin = await fetch(`${BASE}/api/admin/leaderboards`, { headers: { Cookie: pCookie } });
  assert.strictEqual(pOnAdmin.status, 401);

  const adminLogin = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'audit-admin-password' }),
  });
  const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0];
  const adminAsParticipant = await verifyParticipantFromCookie(adminCookie);
  assert.strictEqual(adminAsParticipant, null, 'Admin cookie must NOT verify as participant');
  console.log('3. Separate ADMIN_TOKEN_SECRET & PARTICIPANT_TOKEN_SECRET isolation verified');

  // 6. Unauthenticated Socket.io participant:online rejected
  const unauthSock = ioc(BASE);
  await new Promise((r) => unauthSock.on('connect', r));
  const onlineRes = await new Promise((r) => unauthSock.emit('participant:online', r));
  assert.strictEqual(onlineRes.ok, false, 'Unauthenticated participant:online must be rejected');
  unauthSock.disconnect();
  console.log('4. Unauthenticated Socket.io presence spoofing rejected');

  // 7. Rate limiting on /api/admin/login (15/min)
  let got429 = false;
  for (let i = 0; i < 18; i++) {
    const r = await fetch(`${BASE}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong' }),
    });
    if (r.status === 429) {
      got429 = true;
      break;
    }
  }
  assert.strictEqual(got429, true, 'Admin login rate limiter must trigger 429');
  console.log('5. Login rate limiting (429) verified');

  // Cleanup
  await pool.query("DELETE FROM participants WHERE roll_number = 'AUDIT001'");
  io.close();
  server.close();
  await pool.end();
  console.log('\nALL FINAL SECURITY & CONCURRENCY AUDIT TESTS PASSED!');
  process.exit(0);
}

run().catch((err) => {
  console.error('AUDIT TEST FAILED:', err);
  process.exit(1);
});
