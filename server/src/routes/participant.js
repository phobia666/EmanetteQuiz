import { Router } from 'express';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  PARTICIPANT_COOKIE_NAME,
  registerOrLoginParticipant,
  verifyParticipantFromCookie,
} from '../services/participantAuth.js';
import {
  listArticlesForParticipant,
  startOrResumeAttempt,
  getAttemptState,
  submitAttemptAnswer,
  advanceAttemptQuestion,
  recordAttemptViolation,
} from '../services/attemptEngine.js';
import { emitHostDataRefresh } from '../sockets/handlers.js';

export const participantRouter = Router();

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

const registerLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 30,
  message: 'Too many registration requests. Please wait a minute.',
});

participantRouter.post('/participant/register', registerLimiter, async (req, res) => {
  try {
    const { participant, token, expiresAt } = await registerOrLoginParticipant(req.body || {});
    const maxAgeMs = Math.max(0, expiresAt - Date.now());
    res.cookie(PARTICIPANT_COOKIE_NAME, token, cookieOptions(req, maxAgeMs));
    emitHostDataRefresh(req.app.get('io'));
    res.json({ ok: true, participant, expiresAt });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

participantRouter.get('/participant/me', async (req, res) => {
  const participant = await verifyParticipantFromCookie(req.headers.cookie);
  if (!participant) {
    return res.status(401).json({ authenticated: false, error: 'Unauthorized' });
  }
  res.json({ authenticated: true, participant });
});

participantRouter.post('/participant/logout', (req, res) => {
  res.clearCookie(PARTICIPANT_COOKIE_NAME, cookieOptions(req));
  res.json({ ok: true });
});

// Middleware protecting participant dashboard & attempt routes
async function requireParticipant(req, res, next) {
  const participant = await verifyParticipantFromCookie(req.headers.cookie);
  if (!participant) {
    return res.status(401).json({ error: 'Unauthorized: please sign in first' });
  }
  req.participant = participant;
  next();
}

participantRouter.get('/articles', requireParticipant, async (req, res) => {
  try {
    const data = await listArticlesForParticipant(req.participant.id);
    res.json(data);
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

participantRouter.post('/articles/:quizId/attempt', requireParticipant, async (req, res) => {
  try {
    const data = await startOrResumeAttempt(req.participant.id, Number(req.params.quizId));
    emitHostDataRefresh(req.app.get('io'));
    res.json(data);
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

participantRouter.get('/attempts/:attemptId', requireParticipant, async (req, res) => {
  try {
    const data = await getAttemptState(req.participant.id, req.params.attemptId);
    if (data.completed) emitHostDataRefresh(req.app.get('io'));
    res.json(data);
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

participantRouter.post('/attempts/:attemptId/answer', requireParticipant, async (req, res) => {
  try {
    const data = await submitAttemptAnswer(
      req.participant.id,
      req.params.attemptId,
      req.body?.answer,
      req.body?.questionId ?? null
    );
    res.json(data);
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

participantRouter.post('/attempts/:attemptId/next', requireParticipant, async (req, res) => {
  try {
    const data = await advanceAttemptQuestion(
      req.participant.id,
      req.params.attemptId,
      req.body?.questionId ?? null
    );
    if (data.completed) emitHostDataRefresh(req.app.get('io'));
    res.json(data);
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

participantRouter.post('/attempts/:attemptId/violation', requireParticipant, async (req, res) => {
  try {
    const { eventType, detail } = req.body || {};
    const data = await recordAttemptViolation(
      req.participant.id,
      req.params.attemptId,
      eventType,
      detail
    );
    res.json(data);
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});
