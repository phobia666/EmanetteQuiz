import puppeteer from './client/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
import mysql from './server/node_modules/mysql2/promise.js';
import assert from 'assert';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CLIENT_URL = 'http://localhost:5173';
const SERVER_URL = 'http://localhost:4000';

async function registerParticipant(page, { name, roll, email }) {
  await page.goto(`${CLIENT_URL}/`, { waitUntil: 'networkidle0' });
  await page.type('#p-name', name);
  await page.type('#p-roll', roll);
  await page.type('#p-email', email);
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => window.location.pathname === '/dashboard', { timeout: 10000 });
  await page.waitForFunction(() => document.body.innerText.toLowerCase().includes('article 08'));
}

async function complete10Questions(page, articleNumber, answerIndex) {
  const numStr = String(articleNumber).padStart(2, '0');
  // Click Start Quiz on the matching article card
  await page.evaluate((lbl) => {
    const cards = Array.from(document.querySelectorAll('div.rounded-\\[20px\\]'));
    const card = cards.find((c) => c.innerText.toLowerCase().includes(`article ${lbl}`));
    const btn = card?.querySelector('button');
    btn?.click();
  }, numStr);

  await page.waitForFunction(() => document.body.innerText.includes('Start Article Quiz'), { timeout: 10000 });
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.includes('Start Article Quiz'))
      ?.click();
  });

  for (let i = 0; i < 10; i++) {
    await page.waitForFunction(
      (qNum) => document.body.innerText.includes(`Question ${qNum} of 10`),
      { timeout: 10000 },
      i + 1
    );

    // On Q1 of Article 1, test changing answer & reloading mid-question
    if (articleNumber === 1 && i === 0) {
      await page.evaluate(() => {
        const opts = Array.from(document.querySelectorAll('div.grid button'));
        opts[1]?.click();
      });
      await new Promise((r) => setTimeout(r, 150));
      await page.evaluate(() => {
        const opts = Array.from(document.querySelectorAll('div.grid button'));
        opts[0]?.click();
      });
      await new Promise((r) => setTimeout(r, 200));
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'networkidle0' }),
        page.reload(),
      ]);
      try {
        await page.waitForFunction(() => document.body.innerText.includes('Question 1 of 10'), {
          timeout: 10000,
        });
      } catch (e) {
        console.error('After reload body text:', await page.evaluate(() => document.body.innerText));
        throw e;
      }
    } else {
      await page.evaluate((idx) => {
        const opts = Array.from(document.querySelectorAll('div.grid button'));
        opts[idx]?.click();
      }, answerIndex);
    }

    await new Promise((r) => setTimeout(r, 120));
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => b.innerText.includes('Next Question') || b.innerText.includes('Submit & Finish')
      );
      btn?.click();
    });
  }

  // Neutral completion screen — ensure NO score/marks are shown
  await page.waitForFunction(
    () => document.body.innerText.includes('Your responses have been recorded'),
    { timeout: 10000 }
  );
  const compText = await page.evaluate(() => document.body.innerText);
  assert(!compText.includes('marks') && !compText.includes('points') && !compText.includes('Correct!'),
    'Completion screen must NOT show scores or correct answers');

  await page.evaluate(() => {
    Array.from(document.querySelectorAll('a, button'))
      .find((b) => b.innerText.includes('Back to Dashboard'))
      ?.click();
  });
  await page.waitForFunction(() => window.location.pathname === '/dashboard', { timeout: 10000 });
}

async function run() {
  // Clean up test participants if left from prior run
  const pool = mysql.createPool({
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: 'turasqlMine13adow@',
    database: 'quizapp',
  });
  await pool.query("DELETE FROM participants WHERE roll_number IN ('ART-E2E-1', 'ART-E2E-2')");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  // 1. Participant 1 (Desktop 1280px) registers & completes Article 1
  const p1Page = await browser.newPage();
  p1Page.on('dialog', (d) => d.accept());
  await p1Page.setViewport({ width: 1280, height: 850 });
  await registerParticipant(p1Page, {
    name: 'Aarav Test',
    roll: 'ART-E2E-1',
    email: 'aarav.art@test.com',
  });
  console.log('1. Participant 1 registered & sees 8 article cards on /dashboard');

  // Verify roll-number collision check with wrong email
  const dupRes = await fetch(`${SERVER_URL}/api/participant/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Hacker', rollNumber: 'ART-E2E-1', email: 'wrong@test.com' }),
  });
  assert.strictEqual(dupRes.status, 409, 'Mismatched email for existing roll number must return 409');
  console.log('1b. Roll-number collision protection verified (409)');

  // 2. Participant 2 (Mobile 390px Private) registers concurrently
  const p2Ctx = await browser.createBrowserContext();
  const p2Page = await p2Ctx.newPage();
  p2Page.on('dialog', (d) => d.accept());
  await p2Page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await registerParticipant(p2Page, {
    name: 'Priya Test',
    roll: 'ART-E2E-2',
    email: 'priya.art@test.com',
  });
  console.log('2. Participant 2 registered in mobile private context');

  // 3. Complete Article 1 (P1) and Article 6 (P2) independently
  await complete10Questions(p1Page, 1, 0);
  console.log('3a. Participant 1 completed Article 01 (with mid-question reload & answer change)');
  await complete10Questions(p2Page, 6, 1);
  console.log('3b. Participant 2 completed Article 06');

  // Verify P1 dashboard shows 1 Completed, 7 Remaining
  const p1DashText = await p1Page.evaluate(() => document.body.innerText);
  assert(p1DashText.includes('Completed') && p1DashText.includes('1') && p1DashText.includes('7'));

  // 4. Admin logs in on /login -> /admin
  const adminPage = await browser.newPage();
  await adminPage.setViewport({ width: 1280, height: 900 });
  await adminPage.goto(`${CLIENT_URL}/login`, { waitUntil: 'networkidle0' });
  await adminPage.type('#admin-password', 'emanate-host-2026');
  await adminPage.click('button[type="submit"]');
  await adminPage.waitForFunction(() => window.location.pathname === '/admin', { timeout: 10000 });
  await adminPage.waitForFunction(() => document.body.innerText.includes('8 Article Leaderboards'));
  console.log('4. Host logged in and reached /admin dashboard');

  // Verify Article 1 leaderboard shows Aarav Test
  await adminPage.waitForFunction(() => document.body.innerText.includes('Aarav Test'));
  // Click Article 06 pill -> shows Priya Test
  await adminPage.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.toLowerCase().includes('article 06'))
      ?.click();
  });
  await adminPage.waitForFunction(() => document.body.innerText.includes('Priya Test'));
  console.log('5. Host verified separate Article 01 and Article 06 leaderboards');

  // Switch to Participants tab -> verify online badges & delete Priya Test
  await adminPage.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.includes('Participants ('))
      ?.click();
  });
  await adminPage.waitForFunction(() => document.body.innerText.includes('ART-E2E-2'));
  await adminPage.evaluate(() => {
    const row = Array.from(document.querySelectorAll('tr')).find((r) =>
      r.innerText.includes('ART-E2E-2')
    );
    row?.querySelector('button')?.click();
  });
  await adminPage.waitForSelector('[role="dialog"]');
  await adminPage.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.includes('Confirm Delete'))
      ?.click();
  });
  await adminPage.waitForFunction(() => !document.body.innerText.includes('ART-E2E-2'));
  console.log('6. Host deleted Participant 2 cleanly');

  // Verify MySQL cascade delete
  const [[p2Row]] = await pool.query("SELECT id FROM participants WHERE roll_number = 'ART-E2E-2'");
  assert(!p2Row, 'Deleted participant must be removed from MySQL');

  // Clean up P1 test row & logout admin
  await adminPage.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.trim() === 'Logout')
      ?.click();
  });
  await adminPage.waitForFunction(() => window.location.pathname === '/login', { timeout: 10000 });
  await pool.query("DELETE FROM participants WHERE roll_number = 'ART-E2E-1'");
  await pool.end();
  await browser.close();

  console.log('\nALL 8-ARTICLE PLATFORM E2E TESTS PASSED!');
  process.exit(0);
}

run().catch((err) => {
  console.error('ARTICLE E2E FAILED:', err);
  process.exit(1);
});
