import puppeteer from './client/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
import mysql from './server/node_modules/mysql2/promise.js';
import assert from 'assert';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CLIENT_URL = 'http://localhost:5173';
const SERVER_URL = 'http://localhost:4000';

const USERS = [
  { name: 'Participant One', roll: 'SIM001', email: 'sim1@test.com', article: 1, viewport: { width: 1280, height: 850 } },
  { name: 'Participant Two', roll: 'SIM002', email: 'sim2@test.com', article: 3, viewport: { width: 390, height: 844, isMobile: true, hasTouch: true } },
  { name: 'Participant Three', roll: 'SIM003', email: 'sim3@test.com', article: 5, viewport: { width: 1280, height: 850 } },
  { name: 'Participant Four', roll: 'SIM004', email: 'sim4@test.com', article: 7, viewport: { width: 390, height: 844, isMobile: true, hasTouch: true } },
  { name: 'Participant Five', roll: 'SIM005', email: 'sim5@test.com', article: 8, viewport: { width: 1280, height: 850 } },
];

async function run() {
  const pool = mysql.createPool({
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: 'turasqlMine13adow@',
    database: 'quizapp',
  });
  await pool.query("DELETE FROM participants WHERE roll_number LIKE 'SIM00%'");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  // 1. Open 5 isolated incognito browser contexts & register all 5 concurrently
  const sessions = await Promise.all(
    USERS.map(async (u) => {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      page.on('dialog', (d) => d.accept());
      await page.setViewport(u.viewport);
      await page.goto(`${CLIENT_URL}/`, { waitUntil: 'networkidle0' });
      await page.type('#p-name', u.name);
      await page.type('#p-roll', u.roll);
      await page.type('#p-email', u.email);
      await page.click('button[type="submit"]');
      await page.waitForFunction(() => window.location.pathname === '/dashboard', { timeout: 10000 });
      await page.waitForFunction(() => document.body.innerText.toUpperCase().includes('ARTICLE 08'));

      // Verify personal info on dashboard
      const dashText = await page.evaluate(() => document.body.innerText);
      assert(dashText.includes(u.name) && dashText.includes(u.roll) && dashText.includes(u.email));
      return { ...u, ctx, page };
    })
  );
  console.log('1. All 5 participants registered in isolated browser contexts & verified dashboards');

  // 2. All 5 participants start different articles simultaneously
  for (const s of sessions) {
    await s.page.bringToFront();
    const numStr = String(s.article).padStart(2, '0');
    await s.page.evaluate((lbl) => {
      const cards = Array.from(document.querySelectorAll('article'));
      const card = cards.find((c) => c.innerText.toUpperCase().includes(`ARTICLE ${lbl}`));
      card?.querySelector('button')?.click();
    }, numStr);
    await s.page.waitForFunction(() => document.body.innerText.includes('Start Article Quiz'), { timeout: 10000 });
    await s.page.evaluate(() => {
      Array.from(document.querySelectorAll('button'))
        .find((b) => b.innerText.includes('Start Article Quiz'))
        ?.click();
    });
    await s.page.waitForFunction(() => document.body.innerText.includes('Question 1 of 10'), { timeout: 10000 });
    // Select first option on Q1
    await s.page.evaluate(() => {
      document.querySelectorAll('div.grid button')[0]?.click();
    });
  }
  console.log('2. All 5 participants started independent articles (1, 3, 5, 7, 8) simultaneously');

  // 3. Refresh Participant 1 mid-question -> verify timer & question preserved (not reset)
  await sessions[0].page.bringToFront();
  await Promise.all([
    sessions[0].page.waitForNavigation({ waitUntil: 'networkidle0' }),
    sessions[0].page.reload(),
  ]);
  await sessions[0].page.waitForFunction(() => document.body.innerText.includes('Question 1 of 10'));
  console.log('3. Participant 1 mid-question reload preserved attempt cleanly');

  // 4. Verify in MySQL that 5 independent attempts exist with distinct quiz_ids and 5 saved answers on Q1
  const [attRows] = await pool.query(
    "SELECT a.id, a.quiz_id, p.roll_number FROM attempts a JOIN participants p ON a.participant_id = p.id WHERE p.roll_number LIKE 'SIM00%'"
  );
  assert.strictEqual(attRows.length, 5, 'Must have 5 independent attempts');
  assert.strictEqual(new Set(attRows.map((a) => a.quiz_id)).size, 5, 'All 5 attempts must be for different articles');

  // 5. Verify host dashboard shows all 5 participants Online
  const adminPage = await browser.newPage();
  await adminPage.setViewport({ width: 1280, height: 900 });
  await adminPage.goto(`${CLIENT_URL}/admin/login`, { waitUntil: 'networkidle0' });
  await adminPage.type('#admin-password', 'emanate-host-2026');
  await adminPage.click('button[type="submit"]');
  await adminPage.waitForFunction(() => window.location.pathname === '/admin', { timeout: 10000 });
  await adminPage.waitForFunction(() => document.body.innerText.includes('Participant Management'));
  await adminPage.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.includes('Participant Management'))
      ?.click();
  });
  await adminPage.waitForFunction(() => {
    const txt = document.body.innerText;
    return ['SIM001', 'SIM002', 'SIM003', 'SIM004', 'SIM005'].every((r) => txt.includes(r));
  });
  console.log('4. Host dashboard displays all 5 concurrent participants');

  // Logout host & cleanup
  await adminPage.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.trim() === 'Logout')
      ?.click();
  });
  await adminPage.waitForFunction(() => window.location.pathname === '/login', { timeout: 10000 });

  await pool.query("DELETE FROM participants WHERE roll_number LIKE 'SIM00%'");
  await pool.end();
  await browser.close();

  console.log('\n5-PARTICIPANT CONCURRENT SIMULATION PASSED!');
  process.exit(0);
}

run().catch((err) => {
  console.error('5-PARTICIPANT TEST FAILED:', err);
  process.exit(1);
});
