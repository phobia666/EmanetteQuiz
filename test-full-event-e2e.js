import puppeteer from './client/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
import { io } from './server/node_modules/socket.io-client/build/esm/index.js';
import mysql from './server/node_modules/mysql2/promise.js';
import assert from 'assert';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CLIENT_URL = 'http://localhost:5173';
const SERVER_URL = 'http://localhost:4000';

async function joinPlayerBrowser(browser, code, { name, pid, contact }, viewport, incognito = false) {
  const ctx = incognito ? await browser.createBrowserContext() : browser;
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport(viewport);
  await page.goto(`${CLIENT_URL}/join/${code}`, { waitUntil: 'networkidle0' });
  await page.type('input[placeholder="e.g. Aarav Sharma"]', name);
  await page.type('input[placeholder="Roll no. or employee ID"]', pid);
  await page.type('input[placeholder="So we can reach you with results"]', contact);
  await page.click('button[type="submit"]');
  await page.waitForSelector('input[type="checkbox"]');
  await page.click('input[type="checkbox"]');
  await new Promise((r) => setTimeout(r, 200));
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.includes('Join the quiz'))
      ?.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes('PLAYERS IN THE LOBBY'));
  return { page, ctx: incognito ? ctx : null };
}

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  // 1. Admin logs in & creates Emanate Magazine Quiz session on /admin
  const adminPage = await browser.newPage();
  adminPage.on('pageerror', (e) => console.error('[ADMIN PAGEERROR]', e));
  await adminPage.setViewport({ width: 1280, height: 900 });
  await adminPage.goto(`${CLIENT_URL}/login`, { waitUntil: 'networkidle0' });
  await adminPage.type('#admin-password', 'emanate-host-2026');
  await adminPage.click('button[type="submit"]');
  await adminPage.waitForFunction(() => window.location.pathname === '/admin', { timeout: 10000 });
  await adminPage.waitForSelector('select option', { timeout: 10000 });

  await adminPage.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.includes('Create Session'))
      ?.click();
  });
  await adminPage.waitForFunction(() => document.body.innerText.includes('Participant Join Details'));
  const code = await adminPage.evaluate(() => {
    const m = document.body.innerText.match(/Session Code\s+([A-F0-9]{6})/i);
    return m ? m[1] : null;
  });
  assert(code, 'Admin must create session');
  console.log('1. Admin created Emanate Magazine Quiz session:', code);

  // 2. Three individual participants join across Desktop & Mobile contexts
  const p1 = await joinPlayerBrowser(
    browser,
    code,
    { name: 'Aarav Sharma', pid: 'EVT-101', contact: 'aarav@event.com' },
    { width: 1280, height: 800 },
    false
  );
  const p2 = await joinPlayerBrowser(
    browser,
    code,
    { name: 'Priya Patel', pid: 'EVT-102', contact: '+919876543210' },
    { width: 390, height: 844, isMobile: true, hasTouch: true },
    true
  );
  const p3 = await joinPlayerBrowser(
    browser,
    code,
    { name: 'Rohan Verma', pid: 'EVT-103', contact: 'rohan@event.com' },
    { width: 390, height: 844, isMobile: true, hasTouch: true },
    true
  );
  console.log('2. All 3 individual participants joined the lobby (1 desktop + 2 mobile private)');

  // Verify admin dashboard shows 3 connected
  await adminPage.waitForFunction(() => document.body.innerText.includes('3 connected'));
  console.log('2b. Admin dashboard live count updated to 3 connected');

  // 3. Admin clicks Start Quiz -> Initial Countdown -> Category 1 Transition
  await adminPage.evaluate(() => {
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.innerText.trim() === 'Start Quiz')
      ?.click();
  });
  await p1.page.waitForFunction(() => document.body.innerText.includes('Will Start in'), { timeout: 6000 });
  await p2.page.waitForFunction(() => document.body.innerText.includes('Will Start in'), { timeout: 6000 });
  await p3.page.waitForFunction(() => document.body.innerText.includes('Will Start in'), { timeout: 6000 });
  console.log('3. All 3 participants received initial countdown');

  // Late joiner check during started quiz
  const lateSock = io(SERVER_URL);
  const lateRes = await new Promise((r) =>
    lateSock.emit('player:join', {
      code,
      name: 'Latecomer',
      participantId: 'LATE-999',
      contact: 'late@test.com',
    }, r)
  );
  assert.strictEqual(lateRes.ok, false);
  assert.strictEqual(lateRes.error, 'Quiz already started');
  lateSock.disconnect();
  console.log('3b. Late participant rejected ("Quiz already started")');

  // Wait for Category 1 Transition Screen on all 3 players
  for (const p of [p1.page, p2.page, p3.page]) {
    await p.waitForFunction(
      () =>
        document.body.innerText.includes('UP NEXT') &&
        document.body.innerText.toUpperCase().includes('CATEGORY 01') &&
        document.body.innerText.includes('Get ready for the next round.'),
      { timeout: 10000 }
    );
  }
  console.log('4. Category 1 transition screen verified on all 3 players');

  // Reload P1 mid-category-transition to verify snapshot restoration
  await Promise.all([
    p1.page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
    p1.page.reload(),
  ]);
  await p1.page.waitForFunction(() => document.body.innerText.includes('UP NEXT'), { timeout: 8000 });
  console.log('4b. Player 1 reconnected mid-category-transition cleanly');

  // Wait for Category 1 Q1 to start automatically after transition timer
  for (const p of [p1.page, p2.page, p3.page]) {
    await p.waitForFunction(() => document.body.innerText.includes('What does ISRU stand for?'), { timeout: 12000 });
  }
  console.log('5. Category 1 Q1 started automatically on all 3 players');

  // Test answer change on Q1 (tap wrong option then change to correct option) + reload mid-question
  await p1.page.evaluate(() => {
    Array.from(document.querySelectorAll('button')).find((b) => b.innerText.includes('Internal Space Research Unit'))?.click();
  });
  await new Promise((r) => setTimeout(r, 150));
  await p1.page.evaluate(() => {
    Array.from(document.querySelectorAll('button')).find((b) => b.innerText.includes('In-Situ Resource Utilization'))?.click();
  });
  await Promise.all([
    p1.page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
    p1.page.reload(),
  ]);
  await p1.page.waitForFunction(() => document.body.innerText.includes('What does ISRU stand for?'), { timeout: 8000 });
  console.log('5b. Player 1 changed answer and reconnected mid-question cleanly');

  // Walk all 50 questions across all 5 categories
  const seenCategories = new Set(['01']);

  for (let qIdx = 0; qIdx < 50; qIdx++) {
    if (qIdx > 0) {
      // P1 taps option A, P2 taps option B, P3 taps option C
      await p1.page.evaluate(() => {
        const optBtns = Array.from(document.querySelectorAll('div.grid button'));
        if (optBtns[0]) optBtns[0].click();
      });
      await p2.page.evaluate(() => {
        const optBtns = Array.from(document.querySelectorAll('div.grid button'));
        if (optBtns[1]) optBtns[1].click();
      });
      await p3.page.evaluate(() => {
        const optBtns = Array.from(document.querySelectorAll('div.grid button'));
        if (optBtns[2]) optBtns[2].click();
      });
    }

    await adminPage.waitForFunction(
      () => Array.from(document.querySelectorAll('button')).some((b) => b.innerText.includes('End Question Early')),
      { timeout: 10000 }
    );
    await adminPage.evaluate(() => {
      Array.from(document.querySelectorAll('button')).find((b) => b.innerText.includes('End Question Early'))?.click();
    });

    await p1.page.waitForFunction(
      () => document.body.innerText.includes('Correct!') || document.body.innerText.includes('Not quite') || document.body.innerText.includes("Time's up"),
      { timeout: 10000 }
    );
    await adminPage.waitForFunction(
      () => {
        const btn = Array.from(document.querySelectorAll('button')).find(
          (b) => b.innerText.trim() === 'Next Question' || b.innerText.includes('Finish & Save Leaderboard')
        );
        return btn && !btn.disabled;
      },
      { timeout: 10000 }
    );

    await adminPage.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => b.innerText.trim() === 'Next Question' || b.innerText.includes('Finish & Save Leaderboard')
      );
      btn?.click();
    });

    if (qIdx === 9 || qIdx === 19 || qIdx === 29 || qIdx === 39) {
      const nextCatNum = String(Math.floor((qIdx + 1) / 10) + 1).padStart(2, '0');
      for (const p of [p1.page, p2.page, p3.page]) {
        await p.waitForFunction(
          (n) => document.body.innerText.includes('UP NEXT') && document.body.innerText.toUpperCase().includes(`CATEGORY ${n}`),
          { timeout: 10000 },
          nextCatNum
        );
      }
      seenCategories.add(nextCatNum);
      console.log(`Category ${nextCatNum} transition screen verified on all 3 players!`);

      await adminPage.waitForFunction(
        () => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.includes('Skip Category Transition'));
          return btn && !btn.disabled;
        },
        { timeout: 8000 }
      );
      await adminPage.evaluate(() => {
        Array.from(document.querySelectorAll('button')).find((b) => b.innerText.includes('Skip Category Transition'))?.click();
      });
    }

    if (qIdx < 49) {
      const nextQLabel = `Question ${qIdx + 2} of 50`;
      await p1.page.waitForFunction(
        (lbl) => document.body.innerText.includes(lbl),
        { timeout: 10000 },
        nextQLabel
      );
    }
  }

  assert.strictEqual(seenCategories.size, 5, 'All 5 category transitions must have been shown');

  for (const p of [p1.page, p2.page, p3.page]) {
    await p.waitForFunction(() => document.body.innerText.includes('Your answers have been recorded'), { timeout: 10000 });
  }
  console.log('6. After Q50, all 3 players reached Exit screen with no extra category transition!');

  // Verify MySQL answers (50 per player = 150) & leaderboard (3 rows)
  const pool = mysql.createPool({
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: 'turasqlMine13adow@',
    database: 'quizapp',
  });
  const [[sess]] = await pool.query('SELECT id, status FROM sessions WHERE code = ?', [code]);
  assert.strictEqual(sess.status, 'finished');
  const [[ansCount]] = await pool.query(
    'SELECT COUNT(*) AS cnt FROM answers a JOIN players p ON a.player_id = p.id WHERE p.session_id = ?',
    [sess.id]
  );
  assert.strictEqual(ansCount.cnt, 150, '3 players x 50 questions = 150 answer rows');
  const [lbRows] = await pool.query('SELECT * FROM leaderboard WHERE session_id = ? ORDER BY `rank`', [sess.id]);
  assert.strictEqual(lbRows.length, 3, 'Leaderboard must have 3 ranked players');
  await pool.end();
  console.log('7. MySQL verified: 150 answer rows and 3 leaderboard rows');

  // Bring admin tab to front (so headless Chrome does not throttle rAF/paint after p1 fullscreen)
  await adminPage.bringToFront();
  await adminPage.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.trim() === 'Logout');
    btn?.click();
  });
  await adminPage.waitForFunction(() => window.location.pathname === '/login', { timeout: 10000 });
  console.log('8. Admin logged out cleanly -> redirected to /login');

  await browser.close();
  console.log('\nFULL 50-QUESTION 3-PARTICIPANT E2E PASSED!');
  process.exit(0);
}

run().catch((err) => {
  console.error('FULL E2E FAILED:', err);
  process.exit(1);
});
