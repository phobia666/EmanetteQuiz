import puppeteer from './client/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
import mysql from './server/node_modules/mysql2/promise.js';
import assert from 'assert';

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
  await pool.query("DELETE FROM participants WHERE roll_number IN ('P3TEST01', 'P3TEST02')");

  // 1. Data isolation check: unauthenticated /api/articles -> 401
  const unauthArt = await fetch(`${SERVER_URL}/api/articles`);
  assert.strictEqual(unauthArt.status, 401, 'Unauthenticated /api/articles must return 401');

  // 2. Backend roll number validation: reject spaces and special chars
  for (const badRoll of ['U23 CH01', 'U23-CH-01', 'U23@01', '']) {
    const r = await fetch(`${SERVER_URL}/api/participant/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Bad Roll', rollNumber: badRoll, email: 'bad@test.com' }),
    });
    assert.strictEqual(r.status, 400, `Backend must reject invalid roll number "${badRoll}"`);
  }
  console.log('1. Backend roll number validation & 401 isolation verified');

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  // 3. Frontend registration: auto-uppercase typing + invalid char rejection
  const page = await browser.newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 1280, height: 850 });
  await page.goto(`${CLIENT_URL}/`, { waitUntil: 'networkidle0' });

  await page.type('#p-name', 'Ananya Rao');
  await page.type('#p-roll', 'p3-test'); // has hyphen
  await page.type('#p-email', 'ananya@test.com');

  const typedRoll = await page.$eval('#p-roll', (el) => el.value);
  assert.strictEqual(typedRoll, 'P3-TEST', 'Roll number input must auto-uppercase while typing');

  await page.click('button[type="submit"]');
  await page.waitForSelector('[role="alert"]');
  console.log('2. Frontend auto-uppercase & invalid roll number rejection verified');

  // Fix roll number to valid lowercase -> auto-uppercases to P3TEST01
  await page.$eval('#p-roll', (el) => (el.value = ''));
  await page.click('#p-roll', { clickCount: 3 });
  await page.type('#p-roll', 'p3test01');
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => window.location.pathname === '/dashboard', { timeout: 10000 });
  await page.waitForFunction(() => document.body.innerText.toLowerCase().includes('article 08'));

  // 4. Verify 8 distinct local images loaded properly, Total 8, 5 minutes, 10 questions
  const dashAudit = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('article img'));
    const srcs = imgs.map((i) => i.getAttribute('src'));
    const allLoaded = imgs.every((i) => i.complete && i.naturalWidth > 0);
    const txt = document.body.innerText;
    return {
      cardCount: imgs.length,
      uniqueSrcCount: new Set(srcs).size,
      allLoaded,
      has5Min: txt.includes('5 minutes'),
      has10Q: txt.includes('10 questions'),
      hasNoScores: !txt.includes('marks') && !txt.includes('points'),
    };
  });
  assert.strictEqual(dashAudit.cardCount, 8, 'Must render 8 article cards');
  assert.strictEqual(dashAudit.uniqueSrcCount, 8, 'All 8 article cards must have distinct images');
  assert.strictEqual(dashAudit.allLoaded, true, 'All 8 local SVG images must load');
  assert.strictEqual(dashAudit.has5Min && dashAudit.has10Q && dashAudit.hasNoScores, true);
  console.log('3. Dashboard 8 cards, 8 distinct local images, and no-score isolation verified');

  // 5. Start Article 3 (non-sequential order) -> verify In Progress status after returning
  await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('article'));
    const art3 = cards.find((c) => c.innerText.toLowerCase().includes('article 03'));
    art3?.querySelector('button')?.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes('Start Article Quiz'));
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.includes('Start Article Quiz'))
      ?.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes('Question 1 of 10'));

  // Logout & return as same roll number + email -> verify progress preserved (In Progress, Resume Quiz)
  await page.goto(`${CLIENT_URL}/dashboard`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.innerText.includes('Resume Quiz'));
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.trim() === 'Logout')
      ?.click();
  });
  await page.waitForFunction(() => window.location.pathname === '/');

  // Returning user login with mismatched email -> 409 error
  await page.type('#p-name', 'Ananya Rao');
  await page.type('#p-roll', 'p3test01');
  await page.type('#p-email', 'wrong@test.com');
  await page.click('button[type="submit"]');
  await page.waitForSelector('[role="alert"]');

  // Returning user login with matching email -> restores In Progress
  await page.$eval('#p-email', (el) => (el.value = ''));
  await page.click('#p-email', { clickCount: 3 });
  await page.type('#p-email', 'ANANYA@TEST.COM');
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => window.location.pathname === '/dashboard', { timeout: 10000 });
  await page.waitForFunction(() => document.body.innerText.includes('Resume Quiz'));
  console.log('4. Returning-user login, email mismatch 409, and In Progress preservation verified');

  // 6. Mobile responsiveness check at 390px (no horizontal overflow)
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await new Promise((r) => setTimeout(r, 200));
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2
  );
  assert.strictEqual(hasOverflow, false, 'Mobile 390px dashboard must not overflow horizontally');
  console.log('5. Mobile 390px responsiveness verified (zero horizontal overflow)');

  await pool.query("DELETE FROM participants WHERE roll_number = 'P3TEST01'");
  await pool.end();
  await browser.close();
  console.log('\nALL PART 3 TESTS PASSED!');
  process.exit(0);
}

run().catch((err) => {
  console.error('PART 3 TEST FAILED:', err);
  process.exit(1);
});
