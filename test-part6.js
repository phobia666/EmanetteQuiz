import puppeteer from './client/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
import { io } from './server/node_modules/socket.io-client/build/esm/index.js';
import mysql from './server/node_modules/mysql2/promise.js';
import assert from 'assert';
import crypto from 'crypto';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CLIENT_URL = 'http://localhost:5173';
const SERVER_URL = 'http://localhost:4000';

async function run() {
  const pool = mysql.createPool({
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: 'turasqlMine13adow@',
    database: 'quizapp',
  });

  await pool.query("DELETE FROM participants WHERE roll_number IN ('P6RANK1', 'P6RANK2', 'P6RANK3')");

  // 1. Unauthorized leaderboard & participant access rejection
  const unauthLb = await fetch(`${SERVER_URL}/api/admin/leaderboards`);
  const unauthPart = await fetch(`${SERVER_URL}/api/admin/participants`);
  assert.strictEqual(unauthLb.status, 401, 'Unauthenticated /api/admin/leaderboards must return 401');
  assert.strictEqual(unauthPart.status, 401, 'Unauthenticated /api/admin/participants must return 401');
  console.log('1. Unauthorized host API access rejected (401)');

  // 2. Register 3 participants and seed completed attempts on Article 1 to test ranking & tie-breakers
  const reg = async (name, roll, email) => {
    const r = await fetch(`${SERVER_URL}/api/participant/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, rollNumber: roll, email }),
    });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const data = await r.json();
    return { ...data.participant, cookie };
  };

  const u1 = await reg('Rank One', 'P6RANK1', 'r1@test.com');   // 80 pts, 25000ms
  const u2 = await reg('Rank Two', 'P6RANK2', 'r2@test.com');   // 80 pts, 40000ms (tie-breaker!)
  const u3 = await reg('Rank Three', 'P6RANK3', 'r3@test.com'); // 60 pts, 10000ms

  const [[art1]] = await pool.query('SELECT id FROM quizzes WHERE article_number = 1 LIMIT 1');

  await pool.query(
    `INSERT INTO attempts (id, participant_id, quiz_id, status, current_index, total_points, total_time_ms, completed_at)
     VALUES
     (?, ?, ?, 'completed', 10, 80, 25000, NOW(3)),
     (?, ?, ?, 'completed', 10, 80, 40000, DATE_SUB(NOW(3), INTERVAL 10 SECOND)),
     (?, ?, ?, 'completed', 10, 60, 10000, NOW(3))`,
    [
      crypto.randomUUID(), u1.id, art1.id,
      crypto.randomUUID(), u2.id, art1.id,
      crypto.randomUUID(), u3.id, art1.id,
    ]
  );

  // 3. Test participant access to host endpoints (must be 401)
  const pTryingHost = await fetch(`${SERVER_URL}/api/admin/leaderboards`, {
    headers: { Cookie: u1.cookie },
  });
  assert.strictEqual(pTryingHost.status, 401, 'Participant cookie must NOT access host leaderboards');
  console.log('2. Participant cookie blocked from host leaderboard endpoint (401)');

  // 4. Open /admin in Puppeteer
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  const adminPage = await browser.newPage();
  await adminPage.setViewport({ width: 1280, height: 900 });

  await adminPage.goto(`${CLIENT_URL}/admin/login`, { waitUntil: 'networkidle0' });
  await adminPage.type('#admin-password', 'emanate-host-2026');
  await adminPage.click('button[type="submit"]');
  await adminPage.waitForFunction(() => window.location.pathname === '/admin', { timeout: 10000 });
  await adminPage.waitForFunction(() => document.body.innerText.includes('8 Article Leaderboards'));

  // Verify 8 leaderboard tabs & ranking order on Article 1 (#1 Rank One, #2 Rank Two, #3 Rank Three)
  const lbCheck = await adminPage.evaluate(() => {
    const txt = document.body.innerText;
    const rows = Array.from(document.querySelectorAll('tbody tr')).map((r) => r.innerText);
    return {
      has8Tabs: txt.toUpperCase().includes('ARTICLE 08'),
      rows,
    };
  });
  assert.strictEqual(lbCheck.has8Tabs, true, 'Must display all 8 article leaderboard tabs');
  assert(lbCheck.rows[0].includes('#1') && lbCheck.rows[0].includes('P6RANK1'));
  assert(lbCheck.rows[1].includes('#2') && lbCheck.rows[1].includes('P6RANK2'));
  assert(lbCheck.rows[2].includes('#3') && lbCheck.rows[2].includes('P6RANK3'));
  console.log('3. Eight separate leaderboards & points/response-time tie-breaker ranking verified');

  // 5. Multi-tab online presence test for u1 (2 concurrent sockets)
  const s1 = io(SERVER_URL, { extraHeaders: { cookie: u1.cookie } });
  const s2 = io(SERVER_URL, { extraHeaders: { cookie: u1.cookie } });
  await new Promise((r) => s1.emit('participant:online', r));
  await new Promise((r) => s2.emit('participant:online', r));

  // Switch to Participant Management tab
  await adminPage.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.includes('Participant Management'))
      ?.click();
  });
  await adminPage.waitForFunction(() => document.body.innerText.includes('Online'));

  // Close tab 1 -> u1 must STILL be Online (because tab 2 is still connected)
  s1.disconnect();
  await new Promise((r) => setTimeout(r, 400));
  const stillOnline = await adminPage.evaluate(() => {
    const row = Array.from(document.querySelectorAll('tbody tr')).find((r) =>
      r.innerText.includes('P6RANK1')
    );
    return row && row.innerText.includes('Online');
  });
  assert.strictEqual(stillOnline, true, 'Participant with 2nd tab open must stay Online');
  console.log('4. Multi-tab presence verified (remains Online when 1 of 2 tabs closes)');

  // 6. Verify general participant list shows NO scores, and Inspect modal shows 8 articles & timestamps
  const listHasNoScores = await adminPage.evaluate(() => {
    const row = Array.from(document.querySelectorAll('tbody tr')).find((r) =>
      r.innerText.includes('P6RANK1')
    );
    return row && !row.innerText.includes('80') && !row.innerText.includes('pts');
  });
  assert.strictEqual(listHasNoScores, true, 'General participant list must NOT show scores');

  await adminPage.evaluate(() => {
    const row = Array.from(document.querySelectorAll('tbody tr')).find((r) =>
      r.innerText.includes('P6RANK1')
    );
    Array.from(row.querySelectorAll('button'))
      .find((b) => b.innerText.includes('Inspect'))
      ?.click();
  });
  await adminPage.waitForSelector('[role="dialog"]');
  const inspectText = await adminPage.$eval('[role="dialog"]', (el) => el.innerText);
  assert(
    inspectText.toUpperCase().includes('ARTICLE 01') &&
      inspectText.toUpperCase().includes('ARTICLE 08')
  );
  assert(inspectText.includes('Started:') && inspectText.includes('Completed:'));
  await adminPage.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.trim() === 'Close')
      ?.click();
  });
  console.log('5. Participant table (no scores) & Inspect modal (8 articles + timestamps) verified');

  // 7. Delete Rank One (P6RANK1) -> verify confirmation modal, session revocation, socket disconnect, & leaderboard recalculation
  await adminPage.evaluate(() => {
    const row = Array.from(document.querySelectorAll('tbody tr')).find((r) =>
      r.innerText.includes('P6RANK1')
    );
    Array.from(row.querySelectorAll('button'))
      .find((b) => b.innerText.includes('Delete User'))
      ?.click();
  });
  await adminPage.waitForSelector('[role="dialog"]');
  await adminPage.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.includes('Confirm Delete'))
      ?.click();
  });
  await adminPage.waitForFunction(() => !document.body.innerText.includes('P6RANK1'));

  // Old participant session cookie must be rejected immediately (401)
  const revokedRes = await fetch(`${SERVER_URL}/api/articles`, {
    headers: { Cookie: u1.cookie },
  });
  assert.strictEqual(revokedRes.status, 401, 'Deleted participant cookie must be revoked (401)');

  // Leaderboard must recalculate -> P6RANK2 is now #1!
  await adminPage.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.includes('8 Article Leaderboards'))
      ?.click();
  });
  await adminPage.waitForFunction(() => {
    const firstRow = document.querySelector('tbody tr');
    return firstRow && firstRow.innerText.includes('#1') && firstRow.innerText.includes('P6RANK2');
  });
  console.log('6. Participant deletion, session revocation, and leaderboard recalculation verified');

  // Cleanup & logout
  await adminPage.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.trim() === 'Logout')
      ?.click();
  });
  await adminPage.waitForFunction(() => window.location.pathname === '/login', { timeout: 10000 });

  s2.disconnect();
  await pool.query("DELETE FROM participants WHERE roll_number IN ('P6RANK1', 'P6RANK2', 'P6RANK3')");
  await pool.end();
  await browser.close();

  console.log('\nALL PART 6 HOST DASHBOARD & LEADERBOARD TESTS PASSED!');
  process.exit(0);
}

run().catch((err) => {
  console.error('PART 6 TEST FAILED:', err);
  process.exit(1);
});
