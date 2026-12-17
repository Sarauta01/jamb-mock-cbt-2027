import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGuestSessionRecord,
  finalizeAttemptOnServer,
  getActiveAttemptStatus,
  getDbState,
  hashRecoveryCode,
  startFullUtmeAttempt,
} from './store.ts';

test('guest session generates unique recovery code and verified 4-subject combination', () => {
  const session = createGuestSessionRecord({
    studentName: 'Fatima Yusuf',
    departmentId: 'dept_medicine',
  });
  assert.ok(!('error' in session));
  assert.match(session.recoveryCode, /^JMB-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(session.subjects.length, 4);
  assert.equal(session.subjects[0].id, 'eng');
  assert.equal(hashRecoveryCode(session.recoveryCode), session.recoveryTokenHash);
});

test('startFullUtmeAttempt creates 180 questions without leaking correctOption or explanation', () => {
  const session = createGuestSessionRecord({
    studentName: 'Tunde Adeyemi',
    departmentId: 'dept_computer_science',
  });
  assert.ok(!('error' in session));

  const started = startFullUtmeAttempt({
    guestId: session.guestId,
    recoveryTokenHash: session.recoveryTokenHash,
    studentName: session.studentName,
    departmentId: 'dept_computer_science',
  });
  assert.ok(!('error' in started));

  const { attempt } = started;
  assert.equal(attempt.totalQuestions, 180);
  assert.equal(attempt.durationMinutes, 120);
  for (const q of attempt.questions) {
    assert.equal('correctOption' in q, false, 'correctOption must never be sent before submission');
    assert.equal('explanation' in q, false, 'explanation must never be sent before submission');
  }
});

test('server-side expiration auto-finalizes attempt when clock passes expiresAtMs', () => {
  const session = createGuestSessionRecord({
    studentName: 'Ngozi Eze',
    departmentId: 'dept_law',
  });
  assert.ok(!('error' in session));

  const started = startFullUtmeAttempt({
    guestId: session.guestId,
    recoveryTokenHash: session.recoveryTokenHash,
    studentName: session.studentName,
    departmentId: 'dept_law',
  });
  assert.ok(!('error' in started));

  const { attempt } = started;
  // Simulate server expiration
  attempt.expiresAtMs = Date.now() - 2000;
  const status = getActiveAttemptStatus(attempt);
  assert.equal(status.expired, true);
  assert.equal(attempt.status, 'expired');
  assert.equal(status.result.submissionReason, 'time_expired');
  assert.equal(status.result.isPracticeOnly, true);

  // Confirm recovery profile tracks this result
  const profile = getDbState().guestsByTokenHash[session.recoveryTokenHash];
  assert.ok(profile.resultIds.includes(status.result.id));
});

test('manual submission scores answered, wrong, and unanswered questions accurately', () => {
  const session = createGuestSessionRecord({
    studentName: 'Ibrahim Musa',
    departmentId: 'dept_economics',
  });
  assert.ok(!('error' in session));

  const started = startFullUtmeAttempt({
    guestId: session.guestId,
    recoveryTokenHash: session.recoveryTokenHash,
    studentName: session.studentName,
    departmentId: 'dept_economics',
  });
  assert.ok(!('error' in started));

  const { attempt } = started;
  const q0 = attempt.questions[0];
  const q1 = attempt.questions[1];
  const state = getDbState();
  const key0 = state.questions.find((q) => q.id === q0.id)!;
  const key1 = state.questions.find((q) => q.id === q1.id)!;

  attempt.answers[q0.id] = {
    questionId: q0.id,
    selectedOption: key0.correctOption,
    isFlagged: false,
    updatedAtMs: Date.now(),
  };
  attempt.answers[q1.id] = {
    questionId: q1.id,
    selectedOption: key1.correctOption === 'A' ? 'B' : 'A',
    isFlagged: true,
    updatedAtMs: Date.now(),
  };

  const result = finalizeAttemptOnServer(attempt, 'manual');
  assert.equal(result.correctAnswers, 1);
  assert.equal(result.incorrectAnswers, 1);
  assert.equal(result.unansweredQuestions, 178);
  assert.equal(result.reviewItems[0].outcome, 'correct');
  assert.equal(result.reviewItems[1].outcome, 'incorrect');
  assert.equal(result.reviewItems[2].outcome, 'unanswered');
});
