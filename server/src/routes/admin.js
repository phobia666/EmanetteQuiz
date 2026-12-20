import { Router } from 'express';
import { pool } from '../db.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  ADMIN_COOKIE_NAME,
  loginAdmin,
  logoutAdmin,
  verifyAdminSessionFromCookie,
} from '../services/adminAuth.js';
import {
  getOnlineParticipantIds,
  disconnectParticipantSockets,
  emitHostDataRefresh,
} from '../sockets/handlers.js';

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

const adminLoginLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 15,
  message: 'Too many login attempts. Please wait a minute before trying again.',
});

// Public auth routes (login, me, logout)
adminRouter.post('/login', adminLoginLimiter, (req, res) => {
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

// 8 separate article leaderboards (private to host)
adminRouter.get('/leaderboards', async (req, res) => {
  try {
    const [articles] = await pool.query(
      `SELECT id, article_number, title,
              (SELECT COUNT(*) FROM questions q WHERE q.quiz_id = quizzes.id) AS total_questions
       FROM quizzes
       WHERE article_number IS NOT NULL
       ORDER BY article_number ASC`
    );

    const [attempts] = await pool.query(
      `SELECT a.id, a.quiz_id, a.total_points, a.total_time_ms, a.completed_at,
              p.id AS participant_id, p.name, p.roll_number, p.email
       FROM attempts a
       JOIN participants p ON a.participant_id = p.id
       WHERE a.status = 'completed'
       ORDER BY a.quiz_id ASC, a.total_points DESC, a.total_time_ms ASC, a.completed_at ASC`
    );

    const byQuiz = new Map();
    for (const row of attempts) {
      if (!byQuiz.has(row.quiz_id)) byQuiz.set(row.quiz_id, []);
      const list = byQuiz.get(row.quiz_id);
      list.push({
        rank: list.length + 1,
        attemptId: row.id,
        participantId: row.participant_id,
        name: row.name,
        rollNumber: row.roll_number,
        email: row.email,
        totalPoints: row.total_points,
        totalTimeMs: row.total_time_ms,
        completedAt: row.completed_at,
      });
    }

    const leaderboards = articles.map((art) => ({
      quizId: art.id,
      articleNumber: art.article_number,
      title: art.title,
      totalQuestions: art.total_questions,
      maxPoints: art.total_questions * 10,
      entries: byQuiz.get(art.id) || [],
    }));

    res.json({ leaderboards });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Registered participants + online presence + per-article status & private scores
adminRouter.get('/participants', async (req, res) => {
  try {
    const [articles] = await pool.query(
      'SELECT id, article_number, title FROM quizzes WHERE article_number IS NOT NULL ORDER BY article_number ASC'
    );
    const [participants] = await pool.query(
      'SELECT id, name, roll_number, email, created_at, last_seen_at FROM participants ORDER BY created_at DESC'
    );
    const [attempts] = await pool.query(
      'SELECT participant_id, quiz_id, status, current_index, started_at, completed_at FROM attempts'
    );

    const onlineSet = new Set(getOnlineParticipantIds());
    const attemptsByPid = new Map();
    for (const a of attempts) {
      if (!attemptsByPid.has(a.participant_id)) attemptsByPid.set(a.participant_id, new Map());
      attemptsByPid.get(a.participant_id).set(a.quiz_id, a);
    }

    let totalCompletedAttempts = 0;
    let totalInProgressAttempts = 0;

    const list = participants.map((p) => {
      const pAttempts = attemptsByPid.get(p.id) || new Map();
      let completedCount = 0;
      let inProgressCount = 0;
      const articleStatuses = articles.map((art) => {
        const att = pAttempts.get(art.id);
        const status = att ? att.status : 'available';
        if (status === 'completed') {
          completedCount += 1;
          totalCompletedAttempts += 1;
        } else if (status === 'in_progress') {
          inProgressCount += 1;
          totalInProgressAttempts += 1;
        }
        return {
          quizId: art.id,
          articleNumber: art.article_number,
          title: art.title,
          status,
          currentIndex: att?.current_index ?? 0,
          startedAt: att?.started_at ?? null,
          completedAt: att?.completed_at ?? null,
        };
      });

      return {
        id: p.id,
        name: p.name,
        rollNumber: p.roll_number,
        email: p.email,
        createdAt: p.created_at,
        lastSeenAt: p.last_seen_at,
        online: onlineSet.has(p.id),
        completedCount,
        inProgressCount,
        remainingCount: articles.length - completedCount,
        totalArticles: articles.length,
        articleStatuses,
      };
    });

    const totalPossibleAttempts = list.length * articles.length;
    const totalRemainingAttempts = totalPossibleAttempts - totalCompletedAttempts;

    res.json({
      articles: articles.map((a) => ({
        quizId: a.id,
        articleNumber: a.article_number,
        title: a.title,
      })),
      participants: list,
      onlineCount: list.filter((p) => p.online).length,
      totalCompletedAttempts,
      totalInProgressAttempts,
      totalRemainingAttempts,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Delete a participant transactionally (cascades attempts, attempt_answers, attempt_violations & revokes session)
adminRouter.delete('/participants/:id', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const pid = req.params.id;
    const [result] = await conn.query('DELETE FROM participants WHERE id = ?', [pid]);
    if (result.affectedRows === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'Participant not found' });
    }
    await conn.commit();

    const io = req.app.get('io');
    disconnectParticipantSockets(io, pid);
    emitHostDataRefresh(io);
    res.json({ ok: true });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({ error: e.message });
  } finally {
    conn.release();
  }
});
