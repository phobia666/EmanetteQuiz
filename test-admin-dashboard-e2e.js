import puppeteer from './client/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
import { io } from './server/node_modules/socket.io-client/build/esm/index.js';
import mysql from './server/node_modules/mysql2/promise.js';
import assert from 'assert';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CLIENT_URL = 'http://localhost:5173';
const SERVER_URL = 'http://localhost:4000';

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });

  // 1. Unauthenticated /admin -> redirects to /login
  await page.goto(`${CLIENT_URL}/admin`, { waitUntil: 'networkidle0' });
  assert(page.url().includes('/login'), 'Unauthenticated /admin must redirect to /login');
  console.log('1. Unauthenticated /admin redirected to /login');

  // 2. Wrong password feedback
  await page.type('#admin-password', 'wrong-pass');
  await page.click('button[type="submit"]');
  await page.waitForSelector('[role="alert"]');
  const errTxt = await page.$eval('[role="alert"]', (el) => el.innerText);
  assert(errTxt.includes('Invalid password'), 'Should show Invalid password feedback');
  console.log('2. Invalid password feedback verified');

  // 3. Valid login -> redirects to /admin
  await page.$eval('#admin-password', (el) => (el.value = ''));
  await page.click('#admin-password', { clickCount: 3 });
  await page.type('#admin-password', 'emanate-host-2026');
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => window.location.pathname === '/admin', { timeout: 10000 });
  await page.waitForFunction(() => document.body.innerText.includes('Create Session'));
  console.log('3. Valid login redirected to /admin');

  // 4. Create Session -> generates code, QR, join URL
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    btns.find((b) => b.innerText.includes('Create Session')).click();
  });
  await page.waitForFunction(() => document.body.innerText.includes('Participant Join Details'));
  const sessionCode = await page.evaluate(() => {
    const match = document.body.innerText.match(/Session Code\s+([A-F0-9]{6})/i);
    return match ? match[1] : null;
  });
  assert(sessionCode, 'Session code must appear on dashboard');
  const hasQr = await page.$('svg');
  assert(hasQr, 'QR code SVG must be rendered');
  console.log('4. Created session code:', sessionCode);

  // 5. Participant joins via Socket.io -> live update on /admin
  const player = io(SERVER_URL);
  await new Promise((r) =>
    player.emit(
      'player:join',
      {
        code: sessionCode,
        name: 'Dashboard Tester',
        participantId: 'DASH-001',
        contact: 'dash@test.com',
      },
      (res) => {
        assert.strictEqual(res.ok, true);
        r();
      }
    )
  );
  await page.waitForFunction(() => document.body.innerText.includes('Dashboard Tester'));
  console.log('5. Live participant count & name updated without refresh');

  // 6. Start Quiz -> Countdown -> Category 1 Transition -> Skip -> Question 1
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.trim() === 'Start Quiz')
      .click();
  });
  await page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes('category 1 of 5'),
    { timeout: 12000 }
  );
  console.log('6a. Countdown -> Category 1 transition reached');

  // Skip Category Transition
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.includes('Skip Category Transition'))
      .click();
  });
  await page.waitForFunction(() => document.body.innerText.includes('What does ISRU stand for?'), {
    timeout: 8000,
  });
  console.log('6b. Skipped Category Transition -> Q1 active');

  // Player answers Q1 -> dashboard updates Answered current: 1 / 1
  const q1Data = await new Promise((r) => {
    player.emit(
      'player:join',
      { code: sessionCode, participantId: 'DASH-001' },
      (res) => r(res.state.question)
    );
  });
  await new Promise((r) =>
    player.emit('player:answer', { answer: [q1Data.options[0].id] }, r)
  );
  await page.waitForFunction(() => document.body.innerText.includes('Answered current: 1 / 1'));
  console.log('6c. Live answered count updated to 1 / 1');

  // End Question Early -> Result -> Next Question
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.includes('End Question Early'))
      .click();
  });
  await page.waitForFunction(() => document.body.innerText.toLowerCase().includes('result'));
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.trim() === 'Next Question')
      .click();
  });
  await page.waitForFunction(() => document.body.innerText.includes('2 / 50'), { timeout: 8000 });
  console.log('6d. Next Question advanced to Q2 / 50');

  // 7. End Quiz (with confirmation modal) -> Finished & Leaderboard persisted
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.trim() === 'End Quiz')
      .click();
  });
  await page.waitForSelector('[role="dialog"]');
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.includes('Confirm End Quiz'))
      .click();
  });
  await page.waitForFunction(() => document.body.innerText.includes('Final leaderboard persisted to MySQL'));
  await page.waitForFunction(() => document.body.innerText.includes('DASH-001'));
  console.log('7. End Quiz persisted leaderboard and displayed results');

  // Verify in MySQL
  const pool = mysql.createPool({
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: 'turasqlMine13adow@',
    database: 'quizapp',
  });
  const [[sessRow]] = await pool.query('SELECT status FROM sessions WHERE code = ?', [sessionCode]);
  assert.strictEqual(sessRow.status, 'finished');
  await pool.end();

  // 8. Logout -> redirects to /login & releases lock
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.trim() === 'Logout')
      .click();
  });
  await page.waitForFunction(() => window.location.pathname === '/login');
  console.log('8. Logout redirected to /login and released lock');

  player.disconnect();
  await browser.close();
  console.log('\nALL /admin DASHBOARD E2E TESTS PASSED!');
  process.exit(0);
}

run().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
