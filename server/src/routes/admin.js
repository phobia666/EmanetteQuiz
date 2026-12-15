import { Router } from 'express';
import { pool } from '../db.js';
import { createSession, getLatestActiveSessionCode } from '../services/sessionEngine.js';
import {
  ADMIN_COOKIE_NAME,
  loginAdmin,
  logoutAdmin,
  verifyAdminSessionFromCookie,
} from '../services/adminAuth.js';

export const adminRouter = Router();

function cookieOptions(req, maxAgeMs) {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.COOKIE_SECURE === 'true';

  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
    ...(maxAgeMs !== undefined ? { maxAge: maxAgeMs } : {}),
  };
}

// Public auth routes (login, me, logout)
adminRouter.post('/login', (req, res) => {
  try {
    const { password } = req.body || {};
    const { token, expiresAt } = loginAdmin(password, req.headers.cookie);
    const maxAgeMs = Math.max(0, expiresAt - Date.now());
    res.cookie(ADMIN_COOKIE_NAME, token, cookieOptions(req, maxAgeMs));
    res.json({ ok: true, expiresAt });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

adminRouter.get('/me', (req, res) => {
  const session = verifyAdminSessionFromCookie(req.headers.cookie);
  if (!session) {
    return res.status(401).json({ authenticated: false, error: 'Unauthorized' });
  }
  res.json({ authenticated: true, expiresAt: session.expiresAt });
});

adminRouter.post('/logout', (req, res) => {
  const io = req.app.get('io');
  logoutAdmin(req.headers.cookie, io);
  res.clearCookie(ADMIN_COOKIE_NAME, cookieOptions(req));
  res.json({ ok: true });
});

// Protect every subsequent admin REST endpoint
adminRouter.use((req, res, next) => {
  const session = verifyAdminSessionFromCookie(req.headers.cookie);
  if (!session) {
    return res.status(401).json({ error: 'Unauthorized: administrator login required' });
  }
  req.adminSession = session;
  next();
});

adminRouter.get('/quizzes', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT q.id, q.title, q.time_per_question,
              (SELECT COUNT(*) FROM questions qs WHERE qs.quiz_id = q.id) AS total_questions,
              (SELECT COUNT(*) FROM categories c WHERE c.quiz_id = q.id) AS total_categories
       FROM quizzes q
       ORDER BY q.id DESC`
    );
    res.json({ quizzes: rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

adminRouter.get('/sessions/active', (req, res) => {
  const code = getLatestActiveSessionCode();
  res.json({ code });
});

adminRouter.post('/sessions', async (req, res) => {
  try {
    res.json(await createSession(req.body.quizId));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

adminRouter.get('/sessions/:code/leaderboard', async (req, res) => {
  try {
    const code = String(req.params.code || '').toUpperCase();
    const [[session]] = await pool.query('SELECT id, status FROM sessions WHERE code = ?', [code]);
    if (!session) return res.status(404).json({ error: 'Session not found' });

    const [rows] = await pool.query(
      `SELECT l.rank, l.total_points, l.total_time_ms, p.name, p.participant_id
       FROM leaderboard l
       JOIN players p ON l.player_id = p.id
       WHERE l.session_id = ?
       ORDER BY l.rank ASC`,
      [session.id]
    );
    res.json({ status: session.status, leaderboard: rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
