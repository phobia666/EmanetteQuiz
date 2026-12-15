import 'dotenv/config';
import http from 'http';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { io as ioc } from 'socket.io-client';
import assert from 'assert';
import { adminRouter } from './src/routes/admin.js';
import { registerSockets } from './src/sockets/handlers.js';
import { _resetAdminLockForTest } from './src/services/adminAuth.js';
import * as engine from './src/services/sessionEngine.js';
import { pool } from './src/db.js';

process.env.ADMIN_PASSWORD = 'test-secret-password';
process.env.ADMIN_TOKEN_SECRET = 'test-hmac-secret';
process.env.ADMIN_SESSION_TTL_SECONDS = '5';
process.env.ADMIN_GRACE_SECONDS = '2';

const app = express();
app.use(cors({ origin: 'http://localhost:5173', credentials: true }));
app.use(express.json());
app.use('/api/admin', adminRouter);

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: 'http://localhost:5173', credentials: true } });
app.set('io', io);
registerSockets(io);

await new Promise((r) => server.listen(0, r));
const { port } = server.address();
const BASE = `http://localhost:${port}`;

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return '';
  return setCookie.split(';')[0];
}

async function run() {
  _resetAdminLockForTest();
  const { code } = await engine.createSession(1);

  // 1. Incorrect password
  const badLogin = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'wrong-password' }),
  });
  assert.strictEqual(badLogin.status, 401, 'Wrong password must return 401');
  assert.strictEqual(extractCookie(badLogin), '', 'No cookie on failed login');

  // Unauthenticated REST check
  const unauthSessions = await fetch(`${BASE}/api/admin/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ quizId: 1 }),
  });
  assert.strictEqual(unauthSessions.status, 401, 'Unauthenticated REST must return 401');

  // 2. Direct Socket.io events without authentication
  const unauthSocket = ioc(BASE);
  await new Promise((r) => unauthSocket.on('connect', r));
  for (const ev of ['admin:join', 'admin:start', 'admin:next', 'admin:skipTransition', 'admin:endQuestion']) {
    const res = await new Promise((r) => unauthSocket.emit(ev, { code }, r));
    assert.strictEqual(res.ok, false, `Unauthenticated ${ev} must be rejected`);
  }
  unauthSocket.disconnect();

  // 3. Correct password -> acquires exclusive lock + HTTP-only cookie
  const goodLogin = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'test-secret-password' }),
  });
  assert.strictEqual(goodLogin.status, 200);
  const rawSetCookie = goodLogin.headers.get('set-cookie');
  assert(rawSetCookie.includes('HttpOnly'), 'Cookie must be HttpOnly');
  assert(rawSetCookie.includes('SameSite=Lax'), 'Cookie must have SameSite');
  const adminCookie = extractCookie(goodLogin);

  // Validate /api/admin/me
  const meRes = await fetch(`${BASE}/api/admin/me`, { headers: { Cookie: adminCookie } });
  assert.strictEqual(meRes.status, 200);
  const meData = await meRes.json();
  assert.strictEqual(meData.authenticated, true);

  // 4. Duplicate administrator login from second browser must be rejected (409)
  const dupLogin = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'test-secret-password' }),
  });
  assert.strictEqual(dupLogin.status, 409, 'Duplicate admin login must be rejected with 409');

  // 5. Second browser attempting Socket.io admin:join with forged cookie must fail
  const rogueSocket = ioc(BASE, { extraHeaders: { cookie: 'lq_admin_session=forged.token' } });
  await new Promise((r) => rogueSocket.on('connect', r));
  const rogueJoin = await new Promise((r) => rogueSocket.emit('admin:join', { code }, r));
  assert.strictEqual(rogueJoin.ok, false, 'Forged cookie socket admin:join must fail');
  rogueSocket.disconnect();

  // 6. Original admin connects socket, disconnects unexpectedly, and reconnects within grace period
  let adminSocket = ioc(BASE, { extraHeaders: { cookie: adminCookie } });
  await new Promise((r) => adminSocket.on('connect', r));
  const joinRes1 = await new Promise((r) => adminSocket.emit('admin:join', { code }, r));
  assert.strictEqual(joinRes1.ok, true, 'Authenticated admin must join socket');

  // Unexpected disconnect -> starts 2s grace period
  adminSocket.disconnect();
  await new Promise((r) => setTimeout(r, 300));

  // During grace period, another login must STILL be rejected
  const duringGraceLogin = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'test-secret-password' }),
  });
  assert.strictEqual(duringGraceLogin.status, 409, 'Lock must remain held during grace period');

  // Original admin reconnects with same cookie
  adminSocket = ioc(BASE, { extraHeaders: { cookie: adminCookie } });
  await new Promise((r) => adminSocket.on('connect', r));
  const rejoinRes = await new Promise((r) => adminSocket.emit('admin:join', { code }, r));
  assert.strictEqual(rejoinRes.ok, true, 'Original admin must reconnect seamlessly');

  // 7. Admin logout releases the lock & disconnects socket
  const logoutRes = await fetch(`${BASE}/api/admin/logout`, {
    method: 'POST',
    headers: { Cookie: adminCookie },
  });
  assert.strictEqual(logoutRes.status, 200);

  const afterLogoutMe = await fetch(`${BASE}/api/admin/me`, { headers: { Cookie: adminCookie } });
  assert.strictEqual(afterLogoutMe.status, 401, 'Session must be invalid after logout');

  // 8. Session expiry test (using 1s TTL)
  process.env.ADMIN_SESSION_TTL_SECONDS = '1';
  const shortLogin = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'test-secret-password' }),
  });
  assert.strictEqual(shortLogin.status, 200, 'New login must succeed after logout released lock');
  const shortCookie = extractCookie(shortLogin);

  const shortSocket = ioc(BASE, { extraHeaders: { cookie: shortCookie } });
  await new Promise((r) => shortSocket.on('connect', r));
  const shortJoin = await new Promise((r) => shortSocket.emit('admin:join', { code }, r));
  assert.strictEqual(shortJoin.ok, true);

  // Wait > 1.1s for session to expire
  await new Promise((r) => setTimeout(r, 1200));

  const expiredMe = await fetch(`${BASE}/api/admin/me`, { headers: { Cookie: shortCookie } });
  assert.strictEqual(expiredMe.status, 401, 'Expired session must return 401');

  const expiredStart = await new Promise((r) => shortSocket.emit('admin:start', r));
  assert.strictEqual(expiredStart.ok, false, 'Expired session socket cannot invoke admin:start');

  shortSocket.disconnect();
  io.close();
  server.close();
  await pool.end();
  console.log('ALL 8 SECURITY & LOCK TESTS PASSED!');
  process.exit(0);
}

run().catch((err) => {
  console.error('SECURITY TEST FAILED:', err);
  process.exit(1);
});
