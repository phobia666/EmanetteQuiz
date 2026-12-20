import 'dotenv/config';
import assert from 'assert';
import { pool } from './src/db.js';
import { registerOrLoginParticipant } from './src/services/participantAuth.js';
import {
  listArticlesForParticipant,
  startOrResumeAttempt,
  getAttemptState,
  submitAttemptAnswer,
  advanceAttemptQuestion,
  reconcileAllExpiredAttempts,
} from './src/services/attemptEngine.js';

async function run() {
  // Clean up prior test participants
  await pool.query("DELETE FROM participants WHERE roll_number IN ('P4ENG01', 'P4ENG02')");

  // 1. Register two independent participants
  const { participant: pA } = await registerOrLoginParticipant({
    name: 'Alice',
    rollNumber: 'P4ENG01',
    email: 'alice.p4@test.com',
  });
  const { participant: pB } = await registerOrLoginParticipant({
    name: 'Bob',
    rollNumber: 'P4ENG02',
    email: 'bob.p4@test.com',
  });

  const listA = await listArticlesForParticipant(pA.id);
  const art1Id = listA.articles.find((a) => a.articleNumber === 1).quizId;
  const art6Id = listA.articles.find((a) => a.articleNumber === 6).quizId;

  // 2. Start two different articles simultaneously -> independent timers & no correct answer leak
  const attA = await startOrResumeAttempt(pA.id, art1Id);
  const attB = await startOrResumeAttempt(pB.id, art6Id);

  assert.strictEqual(attA.question.index, 0);
  assert.strictEqual(attB.question.index, 0);
  assert(attA.question.questionStartedAt > 0);
  assert(attA.question.questionEndsAt - attA.question.questionStartedAt === 30000);
  assert(attA.question.serverNow > 0);
  assert.strictEqual(attA.question.correct, undefined, 'Must never expose correct answer');
  assert.strictEqual(attA.question.correctAnswer, undefined);
  console.log('1. Simultaneous independent attempts & security payload verified');

  // 3. Reject invalid option ID (belonging to another question or non-existent)
  await assert.rejects(
    () => submitAttemptAnswer(pA.id, attA.attemptId, [999999]),
    (err) => err.status === 400
  );
  console.log('2. Invalid option ID rejected with 400');

  // 4. Answer changes before expiry: pick wrong option first, then change to correct option (A = options[0])
  await submitAttemptAnswer(pA.id, attA.attemptId, [attA.question.options[1].id]);
  await submitAttemptAnswer(pA.id, attA.attemptId, [attA.question.options[0].id]);

  // Verify refresh mid-question restores original deadline & latest selected answer
  const refreshedA = await getAttemptState(pA.id, attA.attemptId);
  assert.strictEqual(refreshedA.question.questionEndsAt, attA.question.questionEndsAt);
  assert.deepStrictEqual(refreshedA.currentAnswer, [attA.question.options[0].id]);
  console.log('3. Answer change & mid-question refresh restoration verified');

  // 5. Reject submission after deadline
  await pool.query(
    'UPDATE attempts SET question_ends_at = DATE_SUB(NOW(3), INTERVAL 2 SECOND) WHERE id = ?',
    [attA.attemptId]
  );
  await assert.rejects(
    () => submitAttemptAnswer(pA.id, attA.attemptId, [attA.question.options[2].id]),
    (err) => err.status === 409
  );
  console.log('4. Late submission rejected with 409');

  // 6. Reconnection after expiry advances Q1 -> Q2 without granting another 30s to Q1
  // Also Bob's attempt (Article 6) remains untouched at Q1!
  const afterExpA = await getAttemptState(pA.id, attA.attemptId);
  assert.strictEqual(afterExpA.question.index, 1, 'Expired Q1 must advance to Q2');
  const checkB = await getAttemptState(pB.id, attB.attemptId);
  assert.strictEqual(checkB.question.index, 0, 'Bob must still be on Q1 of Article 6');
  console.log('5. Reconnection after expiry & independent timer isolation verified');

  // 7. Empty answer on Q2 -> advance to Q3 -> verify Q2 recorded as answered=0, points=0
  const q2Id = afterExpA.question.id;
  await advanceAttemptQuestion(pA.id, attA.attemptId);
  const [[q2AnsRow]] = await pool.query(
    'SELECT answered, is_correct, points, response_ms FROM attempt_answers WHERE attempt_id = ? AND question_id = ?',
    [attA.attemptId, q2Id]
  );
  assert.strictEqual(q2AnsRow.answered, 0);
  assert.strictEqual(q2AnsRow.is_correct, 0);
  assert.strictEqual(q2AnsRow.points, 0);
  assert.strictEqual(q2AnsRow.response_ms, 30000);
  console.log('6. Empty answer recorded with 0 pts & 30000ms');

  // 8. Complete remaining Q3..Q10 for Alice (leaving blank or answering) -> verify completion state
  let stateA = await getAttemptState(pA.id, attA.attemptId);
  while (!stateA.completed) {
    stateA = await advanceAttemptQuestion(pA.id, attA.attemptId);
  }
  assert.strictEqual(stateA.completed, true);
  assert.strictEqual(stateA.status, 'completed');
  assert.strictEqual(stateA.totalPoints, undefined, 'Must never expose totalPoints to participant');
  assert.strictEqual(stateA.total_points, undefined);
  console.log('7. Article completion verified without exposing score');

  // 9. Duplicate attempt rejection (409)
  await assert.rejects(
    () => startOrResumeAttempt(pA.id, art1Id),
    (err) => err.status === 409
  );
  console.log('8. Duplicate attempt rejected with 409');

  // 10. Backend restart recovery scheduler test on Bob's attempt (expire all 10 questions at once)
  await pool.query(
    'UPDATE attempts SET question_ends_at = DATE_SUB(NOW(3), INTERVAL 400 SECOND) WHERE id = ?',
    [attB.attemptId]
  );
  let completedByRecovery = false;
  const reconciled = await reconcileAllExpiredAttempts((att) => {
    if (att.id === attB.attemptId) completedByRecovery = true;
  });
  assert(reconciled >= 1 && completedByRecovery, 'Scheduler must recover & complete expired attempt');
  console.log('9. Backend restart recovery scheduler verified');

  // 11. Verify Alice's backend score in MySQL (Q1 was correct = 10 pts, Q2..Q10 blank = 0 pts -> total 10)
  const [[aliceDbAtt]] = await pool.query(
    'SELECT status, total_points FROM attempts WHERE id = ?',
    [attA.attemptId]
  );
  assert.strictEqual(aliceDbAtt.status, 'completed');
  assert.strictEqual(aliceDbAtt.total_points, 10);
  console.log('10. Backend scoring in MySQL verified (10 pts)');

  // Cleanup
  await pool.query("DELETE FROM participants WHERE roll_number IN ('P4ENG01', 'P4ENG02')");
  await pool.end();
  console.log('\nALL PART 4 ENGINE TESTS PASSED!');
  process.exit(0);
}

run().catch((err) => {
  console.error('PART 4 TEST FAILED:', err);
  process.exit(1);
});
