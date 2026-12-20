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

  // 1. Incorrect password
  const badLogin = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'wrong-password' }),
  });
  assert.strictEqual(badLogin.status, 401, 'Wrong password must return 401');
  assert.strictEqual(extractCookie(badLogin), '', 'No cookie on failed login');

  // Unauthenticated REST check
  const unauthLb = await fetch(`${BASE}/api/admin/leaderboards`);
  assert.strictEqual(unauthLb.status, 401, 'Unauthenticated REST must return 401');

  // 2. Direct Socket.io admin:subscribe without authentication
  const unauthSocket = ioc(BASE);
  await new Promise((r) => unauthSocket.on('connect', r));
  const unauthSub = await new Promise((r) => unauthSocket.emit('admin:subscribe', r));
  assert.strictEqual(unauthSub.ok, false, 'Unauthenticated admin:subscribe must be rejected');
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

  // 5. Second browser attempting Socket.io admin:subscribe with forged cookie must fail
  const rogueSocket = ioc(BASE, { extraHeaders: { cookie: 'lq_admin_session=forged.token' } });
  await new Promise((r) => rogueSocket.on('connect', r));
  const rogueSub = await new Promise((r) => rogueSocket.emit('admin:subscribe', r));
  assert.strictEqual(rogueSub.ok, false, 'Forged cookie socket admin:subscribe must fail');
  rogueSocket.disconnect();

  // 6. Original admin connects socket, disconnects unexpectedly, and reconnects within grace period
  let adminSocket = ioc(BASE, { extraHeaders: { cookie: adminCookie } });
  await new Promise((r) => adminSocket.on('connect', r));
  const subRes1 = await new Promise((r) => adminSocket.emit('admin:subscribe', r));
  assert.strictEqual(subRes1.ok, true, 'Authenticated admin must subscribe');

  adminSocket.disconnect();
  await new Promise((r) => setTimeout(r, 300));

  const duringGraceLogin = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'test-secret-password' }),
  });
  assert.strictEqual(duringGraceLogin.status, 409, 'Lock must remain held during grace period');

  adminSocket = ioc(BASE, { extraHeaders: { cookie: adminCookie } });
  await new Promise((r) => adminSocket.on('connect', r));
  const resubRes = await new Promise((r) => adminSocket.emit('admin:subscribe', r));
  assert.strictEqual(resubRes.ok, true, 'Original admin must reconnect seamlessly');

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

  await new Promise((r) => setTimeout(r, 1200));

  const expiredMe = await fetch(`${BASE}/api/admin/me`, { headers: { Cookie: shortCookie } });
  assert.strictEqual(expiredMe.status, 401, 'Expired session must return 401');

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
