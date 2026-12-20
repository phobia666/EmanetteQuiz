import crypto from 'crypto';
import { pool } from '../db.js';
import { isCorrect, calcPoints } from './scoring.js';

async function loadQuizQuestions(conn, quizId) {
  const [[quiz]] = await conn.query(
    'SELECT id, article_number, title, instructions, time_per_question FROM quizzes WHERE id = ? AND article_number IS NOT NULL',
    [quizId]
  );
  if (!quiz) {
    const err = new Error('Article quiz not found');
    err.status = 404;
    throw err;
  }

  const [qs] = await conn.query(
    'SELECT * FROM questions WHERE quiz_id = ? ORDER BY position',
    [quizId]
  );
  if (!qs.length) {
    const err = new Error('Quiz has no questions');
    err.status = 400;
    throw err;
  }

  const [opts] = await conn.query(
    'SELECT id, question_id, label, position FROM options WHERE question_id IN (?) ORDER BY position',
    [qs.map((q) => q.id)]
  );

  const questions = qs.map((q) => ({
    id: q.id,
    position: q.position,
    text: q.text,
    type: q.type,
    points: q.points,
    limitSec: q.time_limit || quiz.time_per_question || 30,
    correct:
      typeof q.correct_answer === 'string'
        ? JSON.parse(q.correct_answer)
        : q.correct_answer,
    options: opts
      .filter((o) => o.question_id === q.id)
      .map((o) => ({ id: o.id, label: o.label })),
  }));

  return { quiz, questions };
}

function publicQuestionPayload(quiz, questions, attempt, currentAnswer = null) {
  const q = questions[attempt.current_index];
  const startedMs = new Date(attempt.question_started_at).getTime();
  const endsMs = new Date(attempt.question_ends_at).getTime();
  return {
    attemptId: attempt.id,
    status: attempt.status,
    completed: false,
    quiz: {
      id: quiz.id,
      articleNumber: quiz.article_number,
      title: quiz.title,
      totalQuestions: questions.length,
      timePerQuestion: quiz.time_per_question,
    },
    currentIndex: attempt.current_index,
    totalQuestions: questions.length,
    question: {
      id: q.id,
      index: attempt.current_index,
      total: questions.length,
      text: q.text,
      type: q.type,
      limitSec: q.limitSec,
      options: q.options, // NEVER include correct answer
      questionStartedAt: startedMs,
      questionEndsAt: endsMs,
      endsAt: endsMs,
      serverNow: Date.now(),
    },
    currentAnswer,
  };
}

/**
 * Scores the question at attempt.current_index and updates attempt_answers + attempt totals.
 */
async function finalizeQuestionAt(conn, attempt, q, { expired = false } = {}) {
  const limitMs = q.limitSec * 1000;
  const [[saved]] = await conn.query(
    'SELECT id, answer, answered, response_ms FROM attempt_answers WHERE attempt_id = ? AND question_id = ? LIMIT 1',
    [attempt.id, q.id]
  );

  let isCorr = 0;
  let pts = 0;
  let respMs = limitMs;

  if (saved && saved.answered) {
    const parsedAnswer =
      typeof saved.answer === 'string' ? JSON.parse(saved.answer) : saved.answer;
    const correctBool = isCorrect(q, parsedAnswer);
    isCorr = correctBool ? 1 : 0;
    pts = calcPoints(q, correctBool);
    respMs = Math.min(Math.max(0, saved.response_ms ?? limitMs), limitMs);

    await conn.query(
      'UPDATE attempt_answers SET is_correct = ?, points = ?, response_ms = ? WHERE id = ?',
      [isCorr, pts, respMs, saved.id]
    );
  } else {
    respMs = limitMs;
    await conn.query(
      `INSERT INTO attempt_answers (attempt_id, question_id, answer, answered, is_correct, points, response_ms)
       VALUES (?, ?, NULL, 0, 0, 0, ?)
       ON DUPLICATE KEY UPDATE answered = 0, is_correct = 0, points = 0, response_ms = ?`,
      [attempt.id, q.id, respMs, respMs]
    );
  }

  attempt.total_points += pts;
  attempt.total_time_ms += respMs;
}

/**
 * Reconciles any questions whose server-authoritative deadline has passed.
 */
async function reconcileExpired(conn, attempt, questions) {
  let now = Date.now();
  let changed = false;

  while (
    attempt.status === 'in_progress' &&
    attempt.question_ends_at &&
    now > new Date(attempt.question_ends_at).getTime()
  ) {
    changed = true;
    const q = questions[attempt.current_index];
    await finalizeQuestionAt(conn, attempt, q, { expired: true });

    const nextIndex = attempt.current_index + 1;
    if (nextIndex >= questions.length) {
      attempt.status = 'completed';
      attempt.current_index = questions.length;
      attempt.question_started_at = null;
      attempt.question_ends_at = null;
      attempt.completed_at = new Date();
      break;
    } else {
      const nextQ = questions[nextIndex];
      const prevEnd = new Date(attempt.question_ends_at).getTime();
      const nextStart = new Date(prevEnd);
      const nextEnd = new Date(prevEnd + nextQ.limitSec * 1000);
      attempt.current_index = nextIndex;
      attempt.question_started_at = nextStart;
      attempt.question_ends_at = nextEnd;
    }
  }

  if (changed) {
    await conn.query(
      `UPDATE attempts
       SET status = ?, current_index = ?, question_started_at = ?, question_ends_at = ?,
           total_points = ?, total_time_ms = ?, completed_at = ?
       WHERE id = ?`,
      [
        attempt.status,
        attempt.current_index,
        attempt.question_started_at,
        attempt.question_ends_at,
        attempt.total_points,
        attempt.total_time_ms,
        attempt.completed_at || null,
        attempt.id,
      ]
    );
  }
}

export async function listArticlesForParticipant(participantId) {
  const [quizzes] = await pool.query(
    `SELECT q.id, q.article_number, q.slug, q.title, q.instructions, q.description,
            q.time_per_question, q.display_order, q.image_path,
            (SELECT COUNT(*) FROM questions qs WHERE qs.quiz_id = q.id) AS total_questions
     FROM quizzes q
     WHERE q.article_number IS NOT NULL
     ORDER BY COALESCE(q.display_order, q.article_number) ASC`
  );

  const [attempts] = await pool.query(
    'SELECT id, quiz_id, status, current_index FROM attempts WHERE participant_id = ?',
    [participantId]
  );

  const attemptByQuiz = new Map(attempts.map((a) => [a.quiz_id, a]));

  const articles = [];
  let completedCount = 0;
  let inProgressCount = 0;

  for (const qz of quizzes) {
    let att = attemptByQuiz.get(qz.id);
    if (att && att.status === 'in_progress') {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [[lockedAtt]] = await conn.query(
          'SELECT * FROM attempts WHERE id = ? FOR UPDATE',
          [att.id]
        );
        if (lockedAtt && lockedAtt.status === 'in_progress') {
          const { questions } = await loadQuizQuestions(conn, qz.id);
          await reconcileExpired(conn, lockedAtt, questions);
          att = lockedAtt;
        }
        await conn.commit();
      } catch (e) {
        await conn.rollback();
        throw e;
      } finally {
        conn.release();
      }
    }

    const status = att ? att.status : 'available';
    if (status === 'completed') completedCount += 1;
    else if (status === 'in_progress') inProgressCount += 1;

    articles.push({
      quizId: qz.id,
      articleNumber: qz.article_number,
      slug: qz.slug,
      title: qz.title,
      instructions: qz.instructions,
      description: qz.description,
      timePerQuestion: qz.time_per_question,
      displayOrder: qz.display_order ?? qz.article_number,
      imagePath: qz.image_path,
      totalQuestions: qz.total_questions,
      status, // 'available' | 'in_progress' | 'completed'
      attemptId: att?.id || null,
      currentIndex: att?.current_index ?? 0,
    });
  }

  return {
    articles,
    totalCount: articles.length,
    completedCount,
    inProgressCount,
    remainingCount: articles.length - completedCount,
  };
}

export async function startOrResumeAttempt(participantId, quizId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { quiz, questions } = await loadQuizQuestions(conn, quizId);

    const [[existing]] = await conn.query(
      'SELECT * FROM attempts WHERE participant_id = ? AND quiz_id = ? FOR UPDATE',
      [participantId, quiz.id]
    );

    if (existing) {
      if (existing.status === 'completed') {
        await conn.commit();
        const err = new Error('You have already completed this article quiz.');
        err.status = 409;
        throw err;
      }

      await reconcileExpired(conn, existing, questions);
      if (existing.status === 'completed') {
        await conn.commit();
        return {
          attemptId: existing.id,
          status: 'completed',
          completed: true,
          quiz: {
            id: quiz.id,
            articleNumber: quiz.article_number,
            title: quiz.title,
            totalQuestions: questions.length,
          },
        };
      }

      const currentQ = questions[existing.current_index];
      const [[savedAns]] = await conn.query(
        'SELECT answer, answered FROM attempt_answers WHERE attempt_id = ? AND question_id = ? LIMIT 1',
        [existing.id, currentQ.id]
      );
      const currentAnswer =
        savedAns && savedAns.answered
          ? typeof savedAns.answer === 'string'
            ? JSON.parse(savedAns.answer)
            : savedAns.answer
          : null;

      await conn.commit();
      return publicQuestionPayload(quiz, questions, existing, currentAnswer);
    }

    const attemptId = crypto.randomUUID();
    const now = Date.now();
    const firstQ = questions[0];
    const startedAt = new Date(now);
    const endsAt = new Date(now + firstQ.limitSec * 1000);

    await conn.query(
      `INSERT INTO attempts
       (id, participant_id, quiz_id, status, current_index, question_started_at, question_ends_at)
       VALUES (?, ?, ?, 'in_progress', 0, ?, ?)`,
      [attemptId, participantId, quiz.id, startedAt, endsAt]
    );

    const [[created]] = await conn.query('SELECT * FROM attempts WHERE id = ?', [attemptId]);
    await conn.commit();
    return publicQuestionPayload(quiz, questions, created, null);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function getAttemptState(participantId, attemptId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[attempt]] = await conn.query(
      'SELECT * FROM attempts WHERE id = ? AND participant_id = ? FOR UPDATE',
      [attemptId, participantId]
    );
    if (!attempt) {
      const err = new Error('Attempt not found');
      err.status = 404;
      throw err;
    }

    const { quiz, questions } = await loadQuizQuestions(conn, attempt.quiz_id);
    if (attempt.status === 'in_progress') {
      await reconcileExpired(conn, attempt, questions);
    }

    if (attempt.status === 'completed') {
      await conn.commit();
      return {
        attemptId: attempt.id,
        status: 'completed',
        completed: true,
        quiz: {
          id: quiz.id,
          articleNumber: quiz.article_number,
          title: quiz.title,
          totalQuestions: questions.length,
        },
      };
    }

    const currentQ = questions[attempt.current_index];
    const [[savedAns]] = await conn.query(
      'SELECT answer, answered FROM attempt_answers WHERE attempt_id = ? AND question_id = ? LIMIT 1',
      [attempt.id, currentQ.id]
    );
    const currentAnswer =
      savedAns && savedAns.answered
        ? typeof savedAns.answer === 'string'
          ? JSON.parse(savedAns.answer)
          : savedAns.answer
        : null;

    await conn.commit();
    return publicQuestionPayload(quiz, questions, attempt, currentAnswer);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function submitAttemptAnswer(participantId, attemptId, answer, expectedQuestionId = null) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[attempt]] = await conn.query(
      'SELECT * FROM attempts WHERE id = ? AND participant_id = ? FOR UPDATE',
      [attemptId, participantId]
    );
    if (!attempt) {
      const err = new Error('Attempt not found');
      err.status = 404;
      throw err;
    }
    if (attempt.status !== 'in_progress') {
      const err = new Error('This quiz attempt is already completed');
      err.status = 409;
      throw err;
    }

    const { questions } = await loadQuizQuestions(conn, attempt.quiz_id);
    const q = questions[attempt.current_index];

    if (expectedQuestionId != null && Number(expectedQuestionId) !== q.id) {
      const err = new Error('This question has already advanced');
      err.status = 409;
      throw err;
    }
    const now = Date.now();
    const startedAt = new Date(attempt.question_started_at).getTime();
    const endsAt = new Date(attempt.question_ends_at).getTime();
    const limitMs = q.limitSec * 1000;

    if (now > endsAt) {
      const err = new Error('Time is up for this question');
      err.status = 409;
      throw err;
    }

    const isEmpty =
      answer === null ||
      answer === undefined ||
      (Array.isArray(answer) && answer.length === 0) ||
      (typeof answer === 'string' && answer.trim() === '');

    let normalizedAnswer = answer;

    if (!isEmpty && q.type !== 'text') {
      const validOptionIds = new Set(q.options.map((o) => Number(o.id)));
      const givenIds = [].concat(answer).map(Number);

      if (givenIds.some((id) => !Number.isInteger(id) || !validOptionIds.has(id))) {
        const err = new Error('Invalid option selected for this question');
        err.status = 400;
        throw err;
      }

      if ((q.type === 'single' || q.type === 'truefalse') && givenIds.length !== 1) {
        const err = new Error('Exactly one option must be selected');
        err.status = 400;
        throw err;
      }

      normalizedAnswer = [...new Set(givenIds)];
    }

    const responseMs = Math.min(Math.max(0, now - startedAt), limitMs);

    if (isEmpty) {
      await conn.query(
        `INSERT INTO attempt_answers (attempt_id, question_id, answer, answered, is_correct, points, response_ms)
         VALUES (?, ?, NULL, 0, 0, 0, ?)
         ON DUPLICATE KEY UPDATE answer = NULL, answered = 0, response_ms = ?`,
        [attempt.id, q.id, limitMs, limitMs]
      );
    } else {
      await conn.query(
        `INSERT INTO attempt_answers (attempt_id, question_id, answer, answered, is_correct, points, response_ms)
         VALUES (?, ?, ?, 1, 0, 0, ?)
         ON DUPLICATE KEY UPDATE answer = VALUES(answer), answered = 1, response_ms = VALUES(response_ms)`,
        [attempt.id, q.id, JSON.stringify(normalizedAnswer), responseMs]
      );
    }

    await conn.commit();
    return { ok: true, recorded: true };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function advanceAttemptQuestion(participantId, attemptId, expectedQuestionId = null) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[attempt]] = await conn.query(
      'SELECT * FROM attempts WHERE id = ? AND participant_id = ? FOR UPDATE',
      [attemptId, participantId]
    );
    if (!attempt) {
      const err = new Error('Attempt not found');
      err.status = 404;
      throw err;
    }

    const { quiz, questions } = await loadQuizQuestions(conn, attempt.quiz_id);

    if (attempt.status === 'completed') {
      await conn.commit();
      return {
        attemptId: attempt.id,
        status: 'completed',
        completed: true,
        quiz: {
          id: quiz.id,
          articleNumber: quiz.article_number,
          title: quiz.title,
          totalQuestions: questions.length,
        },
      };
    }

    // Idempotent guard: if another tab already advanced past expectedQuestionId,
    // return the current state instead of advancing a second time!
    const currentQ = questions[attempt.current_index];
    if (expectedQuestionId != null && Number(expectedQuestionId) !== currentQ.id) {
      const [[savedAns]] = await conn.query(
        'SELECT answer, answered FROM attempt_answers WHERE attempt_id = ? AND question_id = ? LIMIT 1',
        [attempt.id, currentQ.id]
      );
      const currentAnswer =
        savedAns && savedAns.answered
          ? typeof savedAns.answer === 'string'
            ? JSON.parse(savedAns.answer)
            : savedAns.answer
          : null;
      await conn.commit();
      return publicQuestionPayload(quiz, questions, attempt, currentAnswer);
    }

    const now = Date.now();
    const endsAt = new Date(attempt.question_ends_at).getTime();

    if (now > endsAt) {
      // Reconcile all expired windows
      await reconcileExpired(conn, attempt, questions);
    } else {
      // Participant clicked Next before 30s elapsed -> finalize current question & advance
      const currentQ = questions[attempt.current_index];
      await finalizeQuestionAt(conn, attempt, currentQ);

      const nextIndex = attempt.current_index + 1;
      if (nextIndex >= questions.length) {
        attempt.status = 'completed';
        attempt.current_index = questions.length;
        attempt.question_started_at = null;
        attempt.question_ends_at = null;
        attempt.completed_at = new Date();
      } else {
        const nextQ = questions[nextIndex];
        attempt.current_index = nextIndex;
        attempt.question_started_at = new Date(now);
        attempt.question_ends_at = new Date(now + nextQ.limitSec * 1000);
      }

      await conn.query(
        `UPDATE attempts
         SET status = ?, current_index = ?, question_started_at = ?, question_ends_at = ?,
             total_points = ?, total_time_ms = ?, completed_at = ?
         WHERE id = ?`,
        [
          attempt.status,
          attempt.current_index,
          attempt.question_started_at,
          attempt.question_ends_at,
          attempt.total_points,
          attempt.total_time_ms,
          attempt.completed_at || null,
          attempt.id,
        ]
      );
    }

    await conn.commit();

    if (attempt.status === 'completed') {
      return {
        attemptId: attempt.id,
        status: 'completed',
        completed: true,
        quiz: {
          id: quiz.id,
          articleNumber: quiz.article_number,
          title: quiz.title,
          totalQuestions: questions.length,
        },
      };
    }

    return publicQuestionPayload(quiz, questions, attempt, null);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Durable background sweeper & restart recovery:
 * Finds any in-progress attempts whose current question_ends_at has passed
 * and advances/completes them in MySQL.
 */
export async function reconcileAllExpiredAttempts(onCompletedCallback) {
  const [expiredRows] = await pool.query(
    `SELECT id, quiz_id FROM attempts
     WHERE status = 'in_progress' AND question_ends_at IS NOT NULL AND question_ends_at <= NOW(3)`
  );

  let reconciledCount = 0;
  for (const row of expiredRows) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[lockedAtt]] = await conn.query(
        'SELECT * FROM attempts WHERE id = ? FOR UPDATE',
        [row.id]
      );
      if (lockedAtt && lockedAtt.status === 'in_progress') {
        const { questions } = await loadQuizQuestions(conn, lockedAtt.quiz_id);
        await reconcileExpired(conn, lockedAtt, questions);
        reconciledCount += 1;
        await conn.commit();
        if (lockedAtt.status === 'completed' && onCompletedCallback) {
          onCompletedCallback(lockedAtt);
        }
      } else {
        await conn.commit();
      }
    } catch (err) {
      await conn.rollback();
      console.error('Failed to reconcile expired attempt', row.id, err.message);
    } finally {
      conn.release();
    }
  }
  return reconciledCount;
}

export async function recordAttemptViolation(participantId, attemptId, eventType, detail = null) {
  const [[attempt]] = await pool.query(
    'SELECT id FROM attempts WHERE id = ? AND participant_id = ? LIMIT 1',
    [attemptId, participantId]
  );
  if (!attempt) {
    const err = new Error('Attempt not found');
    err.status = 404;
    throw err;
  }
  const safeType = String(eventType || 'unknown').slice(0, 50);
  const safeDetail = detail ? String(detail).slice(0, 255) : null;
  await pool.query(
    'INSERT INTO attempt_violations (attempt_id, participant_id, event_type, detail) VALUES (?, ?, ?, ?)',
    [attempt.id, participantId, safeType, safeDetail]
  );
  return { ok: true };
}

export function startAttemptScheduler(onCompletedCallback, intervalMs = 5000) {
  // Run immediately on startup to recover any attempts that expired during downtime
  reconcileAllExpiredAttempts(onCompletedCallback).catch((err) =>
    console.error('Initial attempt recovery failed:', err.message)
  );
  return setInterval(() => {
    reconcileAllExpiredAttempts(onCompletedCallback).catch((err) =>
      console.error('Scheduled attempt reconciliation failed:', err.message)
    );
  }, intervalMs);
}
