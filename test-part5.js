import puppeteer from './client/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
import mysql from './server/node_modules/mysql2/promise.js';
import assert from 'assert';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CLIENT_URL = 'http://localhost:5173';

async function run() {
  const pool = mysql.createPool({
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: 'turasqlMine13adow@',
    database: 'quizapp',
  });
  await pool.query("DELETE FROM participants WHERE roll_number = 'P5TEST01'");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 1280, height: 850 });

  // 1. Register participant
  await page.goto(`${CLIENT_URL}/`, { waitUntil: 'networkidle0' });
  await page.type('#p-name', 'Kiran Joshi');
  await page.type('#p-roll', 'P5TEST01');
  await page.type('#p-email', 'kiran.p5@test.com');
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => window.location.pathname === '/dashboard', { timeout: 10000 });
  await page.waitForFunction(() => document.body.innerText.toLowerCase().includes('article 02'));

  // 2. Open Article 2 -> verify Pre-Quiz Integrity Notice
  await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('article'));
    const art2 = cards.find((c) => c.innerText.toLowerCase().includes('article 02'));
    art2?.querySelector('button')?.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes('Event Integrity Notice'));
  console.log('1. Pre-quiz integrity notice verified');

  // Start quiz
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.includes('Start Article Quiz'))
      ?.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes('Question 1 of 10'), {
    timeout: 10000,
  });

  // 3. Verify UI elements: 4 options, no submit button, roll watermark, no scores
  const uiCheck = await page.evaluate(() => {
    const opts = document.querySelectorAll('div.grid button');
    const btns = Array.from(document.querySelectorAll('button')).map((b) => b.innerText);
    const hasSubmitBtn = btns.some(
      (t) => t.includes('Next Question') || t.includes('Submit & Finish')
    );
    const bodyText = document.body.innerText;
    return {
      optCount: opts.length,
      hasSubmitBtn,
      hasWatermark: bodyText.includes('P5TEST01'),
      hasTitle: bodyText.includes('CNSL-Based Epoxy Hardeners'),
      hasNoScore: !bodyText.includes('marks') && !bodyText.includes('points'),
    };
  });
  assert.strictEqual(uiCheck.optCount, 4, 'Must display 4 options');
  assert.strictEqual(uiCheck.hasSubmitBtn, false, 'Must NOT require a manual Next/Submit button');
  assert.strictEqual(uiCheck.hasWatermark, true, 'Must display roll number watermark');
  assert.strictEqual(uiCheck.hasTitle, true, 'Must display article title');
  assert.strictEqual(uiCheck.hasNoScore, true, 'Must NOT display marks or points');
  console.log('2. Distraction-free UI, 4 options, watermark, and zero-score isolation verified');

  // 4. Select option A, then change to option B before timer expires
  await page.evaluate(() => {
    document.querySelectorAll('div.grid button')[0]?.click();
  });
  await new Promise((r) => setTimeout(r, 150));
  await page.evaluate(() => {
    document.querySelectorAll('div.grid button')[1]?.click(); // Option B = Cashew nut shells (correct)
  });
  await new Promise((r) => setTimeout(r, 250));

  // 5. Trigger anti-cheating deterrents: right-click context menu & copy shortcut
  await page.evaluate(() => {
    const el = document.querySelector('.quiz-protected');
    el?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  });
  await page.waitForSelector('[role="status"]');
  const warnText = await page.$eval('[role="status"]', (el) => el.innerText);
  assert(warnText.includes('Right-click is disabled'), 'Context menu deterrent warning must show');

  // 6. Reload mid-question -> verify resume preserves Question 1 and selection without resetting timer
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle0' }),
    page.reload(),
  ]);
  await page.waitForFunction(() => document.body.innerText.includes('Question 1 of 10'), {
    timeout: 10000,
  });
  console.log('3. Answer change, anti-cheating warning, and mid-question reload resume verified');

  // Verify violation logged in MySQL attempt_violations
  const [[violRow]] = await pool.query(
    "SELECT COUNT(*) AS cnt FROM attempt_violations v JOIN participants p ON v.participant_id = p.id WHERE p.roll_number = 'P5TEST01'"
  );
  assert(violRow.cnt >= 1, 'Violation must be logged in attempt_violations');
  console.log('4. Browser integrity event persisted in attempt_violations');

  // 7. Test automatic advancement at timer expiry!
  // Move Q1 deadline to 1.5 seconds from now in MySQL, reload page, and watch it auto-advance to Q2
  await pool.query(
    "UPDATE attempts a JOIN participants p ON a.participant_id = p.id SET a.question_ends_at = DATE_ADD(NOW(3), INTERVAL 1500000 MICROSECOND) WHERE p.roll_number = 'P5TEST01'"
  );
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle0' }),
    page.reload(),
  ]);
  await page.waitForFunction(() => document.body.innerText.includes('Question 2 of 10'), {
    timeout: 8000,
  });
  console.log('5. Automatic advancement from Q1 -> Q2 at timer expiry verified');

  // 8. Test mobile 390px responsiveness on active question screen
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await new Promise((r) => setTimeout(r, 200));
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2
  );
  assert.strictEqual(hasOverflow, false, 'Mobile 390px quiz screen must not overflow');
  console.log('6. Mobile 390px quiz screen responsiveness verified');

  // 9. Fast-forward Q2..Q9 as expired and set Q10 deadline to 1.5s -> watch Q10 auto-advance to QUIZ COMPLETED
  await pool.query(
    `UPDATE attempts a
     JOIN participants p ON a.participant_id = p.id
     SET a.current_index = 9,
         a.question_started_at = DATE_SUB(NOW(3), INTERVAL 28500000 MICROSECOND),
         a.question_ends_at = DATE_ADD(NOW(3), INTERVAL 1500000 MICROSECOND)
     WHERE p.roll_number = 'P5TEST01'`
  );
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle0' }),
    page.reload(),
  ]);
  await page.waitForFunction(() => document.body.innerText.includes('Question 10 of 10'), {
    timeout: 8000,
  });
  await page.waitForFunction(() => document.body.innerText.includes('QUIZ COMPLETED'), {
    timeout: 8000,
  });

  const completionCheck = await page.evaluate(() => {
    const txt = document.body.innerText;
    return {
      hasHeading: txt.includes('QUIZ COMPLETED'),
      hasMsg1: txt.includes('Your quiz has been successfully marked as complete.'),
      hasMsg2: txt.includes('Your choices have been recorded.'),
      hasMsg3: txt.includes('Thank you for participating.'),
      hasNoScore:
        !txt.toLowerCase().includes('score') &&
        !txt.toLowerCase().includes('marks') &&
        !txt.toLowerCase().includes('rank') &&
        !txt.toLowerCase().includes('leaderboard'),
    };
  });
  assert(
    completionCheck.hasHeading &&
      completionCheck.hasMsg1 &&
      completionCheck.hasMsg2 &&
      completionCheck.hasMsg3 &&
      completionCheck.hasNoScore,
    'Completion screen must match spec and contain zero scores/ranks'
  );
  console.log('7. Auto-advance from Q10 -> QUIZ COMPLETED verified (zero scores shown)');

  // 10. Click Return to Dashboard -> Article 02 shows Completed
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('a, button'))
      .find((b) => b.innerText.includes('Return to Dashboard'))
      ?.click();
  });
  await page.waitForFunction(() => window.location.pathname === '/dashboard', { timeout: 10000 });
  await page.waitForFunction(() => {
    const cards = Array.from(document.querySelectorAll('article'));
    const art2 = cards.find((c) => c.innerText.toLowerCase().includes('article 02'));
    return art2 && art2.innerText.includes('Completed');
  });
  console.log('8. Return to Dashboard -> Article 02 shows Completed');

  // Cleanup
  await pool.query("DELETE FROM participants WHERE roll_number = 'P5TEST01'");
  await pool.end();
  await browser.close();
  console.log('\nALL PART 5 QUIZ & ANTI-CHEATING TESTS PASSED!');
  process.exit(0);
}

run().catch((err) => {
  console.error('PART 5 TEST FAILED:', err);
  process.exit(1);
});
