import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bulkDeleteQuestionsFromStore,
  bulkUpdateQuestionStatusInStore,
  createGuestSessionRecord,
  finalizeAttemptOnServer,
  getActiveAttemptStatus,
  getDbState,
  hashRecoveryCode,
  importQuestionsCsvToStore,
  persistState,
  restoreDemoQuestionsInStore,
  startFullUtmeAttempt,
} from './store.ts';
import { SEED_QUESTIONS } from '../src/data/demoSeed.ts';

test('guest session generates unique recovery code and verified 4-subject combination', () => {
  const session = createGuestSessionRecord({
    studentName: 'Fatima Yusuf',
    departmentId: 'dept_medicine',
  });
  assert.ok(!('error' in session));
  assert.match(session.recoveryCode, /^JMB-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(session.subjects.length, 4);
  assert.ok(session.subjects.some((s) => s.id === 'eng'), 'Use of English must be present');
  assert.equal(hashRecoveryCode(session.recoveryCode), session.recoveryTokenHash);
});

test('startFullUtmeAttempt creates 180 questions without leaking correctOption or explanation', () => {
  const state = getDbState();
  const originalQuestions = state.questions;
  state.questions = structuredClone(SEED_QUESTIONS);
  try {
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
    assert.equal(attempt.subjects.length, 4);
    assert.ok(attempt.subjects.some((s) => s.id === 'eng'));
    assert.equal(attempt.subjectOrderRotated, true);
    for (const q of attempt.questions) {
      assert.equal('correctOption' in q, false, 'correctOption must never be sent before submission');
      assert.equal('explanation' in q, false, 'explanation must never be sent before submission');
    }
  } finally {
    state.questions = originalQuestions;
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

test('manual submission scores answered, wrong, and unanswered questions accurately even with shuffled options', () => {
  const state = getDbState();
  const originalQuestions = state.questions;
  state.questions = structuredClone(SEED_QUESTIONS);
  try {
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
    const orig0 = state.questions.find((q) => q.id === q0.id)!;
    const orig1 = state.questions.find((q) => q.id === q1.id)!;
    const origCorrectText0 = orig0[`option${orig0.correctOption}` as const];
    const origCorrectText1 = orig1[`option${orig1.correctOption}` as const];
    const correctDisplay0 = (['A', 'B', 'C', 'D'] as const).find((l) => q0[`option${l}` as const] === origCorrectText0)!;
    const wrongDisplay1 = (['A', 'B', 'C', 'D'] as const).find((l) => q1[`option${l}` as const] !== origCorrectText1)!;

    attempt.answers[q0.id] = {
      questionId: q0.id,
      selectedOption: correctDisplay0,
      isFlagged: false,
      updatedAtMs: Date.now(),
    };
    attempt.answers[q1.id] = {
      questionId: q1.id,
      selectedOption: wrongDisplay1,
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
  } finally {
    state.questions = originalQuestions;
  }
});

test('CSV import supports upsert in-place update, replace_subjects, and replace_all, plus bulk delete & restore', () => {
  const state = getDbState();
  const originalQuestions = structuredClone(state.questions);
  const originalTopics = structuredClone(state.topics);
  const originalAuditLogs = structuredClone(state.auditLogs);

  try {
    // 1. Delete all questions cleanly
    const deletedAll = bulkDeleteQuestionsFromStore({
      deleteAll: true,
      actorEmail: 'tahirsanialhassan3@gmail.com',
      actorRole: 'super_admin',
    });
    assert.ok(deletedAll.deletedCount > 0);
    assert.equal(state.questions.length, 0);

    // 2. Import two fresh questions via upsert
    const firstCsv = [
      'question_id,subject_code,topic_name,stem,option_a,option_b,option_c,option_d,correct_option,explanation,image_url,status',
      'q_csv_001,MTH,Algebra,What is 5 + 7?,10,11,12,13,C,5 + 7 equals 12.,,published',
      'q_csv_002,ENG,Lexis,Synonym of brief?,Long,Short,Slow,Loud,B,Brief means short.,,published',
    ].join('\n');
    const firstImport = importQuestionsCsvToStore({
      csvText: firstCsv,
      isDemo: false,
      importMode: 'upsert',
      actorEmail: 'tahirsanialhassan3@gmail.com',
      actorRole: 'super_admin',
    });
    assert.ok(!('error' in firstImport));
    assert.equal(firstImport.insertedCount, 2);
    assert.equal(firstImport.updatedCount, 0);
    assert.equal(state.questions.length, 2);
    assert.equal(
      state.topics.filter((t) => t.id === 'top_eng_lexis').length,
      1,
      'Importing ENG,Lexis must reuse existing top_eng_lexis without creating a duplicate topic ID',
    );

    // 3. Re-import matching question_id -> updates in place without duplicating
    const updateCsv = [
      'question_id,subject_code,topic_name,stem,option_a,option_b,option_c,option_d,correct_option,explanation,image_url,status',
      'q_csv_001,MTH,Algebra,What is 5 + 7 updated?,10,11,12,14,C,Updated explanation.,,published',
    ].join('\n');
    const secondImport = importQuestionsCsvToStore({
      csvText: updateCsv,
      isDemo: false,
      importMode: 'upsert',
      actorEmail: 'tahirsanialhassan3@gmail.com',
      actorRole: 'super_admin',
    });
    assert.ok(!('error' in secondImport));
    assert.equal(secondImport.updatedCount, 1);
    assert.equal(secondImport.insertedCount, 0);
    assert.equal(state.questions.length, 2);
    assert.equal(state.questions.find((q) => q.id === 'q_csv_001')?.stem, 'What is 5 + 7 updated?');

    // 4. Replace only MTH questions while keeping ENG intact
    const replaceSubjectCsv = [
      'subject_code,topic_name,stem,option_a,option_b,option_c,option_d,correct_option,explanation,image_url,status',
      'MTH,Geometry,Sum of angles in a triangle?,90,180,270,360,B,Triangle interior angles sum to 180 degrees.,,published',
    ].join('\n');
    const subjectReplace = importQuestionsCsvToStore({
      csvText: replaceSubjectCsv,
      isDemo: false,
      importMode: 'replace_subjects',
      actorEmail: 'tahirsanialhassan3@gmail.com',
      actorRole: 'super_admin',
    });
    assert.ok(!('error' in subjectReplace));
    assert.equal(subjectReplace.replacedCount, 1);
    assert.equal(state.questions.length, 2);
    assert.ok(state.questions.some((q) => q.id === 'q_csv_002'));
    assert.ok(!state.questions.some((q) => q.id === 'q_csv_001'));

    // 5. Bulk delete selected ID
    const bulkSelected = bulkDeleteQuestionsFromStore({
      ids: ['q_csv_002'],
      actorEmail: 'tahirsanialhassan3@gmail.com',
      actorRole: 'super_admin',
    });
    assert.equal(bulkSelected.deletedCount, 1);
    assert.equal(state.questions.length, 1);

    // 6. Replace all questions
    const replaceAllCsv = [
      'subject_code,topic_name,stem,option_a,option_b,option_c,option_d,correct_option,explanation,image_url,status',
      'PHY,Mechanics,Unit of force?,Joule,Newton,Watt,Pascal,B,SI unit of force is Newton.,,published',
    ].join('\n');
    const fullReplace = importQuestionsCsvToStore({
      csvText: replaceAllCsv,
      isDemo: false,
      importMode: 'replace_all',
      statusOverride: 'approved',
      actorEmail: 'tahirsanialhassan3@gmail.com',
      actorRole: 'super_admin',
    });
    assert.ok(!('error' in fullReplace));
    assert.equal(fullReplace.replacedCount, 1);
    assert.equal(state.questions.length, 1);
    assert.equal(state.questions[0].subjectId, 'phy');
    assert.equal(state.questions[0].status, 'approved');

    // 7. Restore demo questions brings back bundled seeds without losing PHY question
    const restored = restoreDemoQuestionsInStore({
      actorEmail: 'tahirsanialhassan3@gmail.com',
      actorRole: 'super_admin',
    });
    assert.ok(restored.restoredCount >= 540);
    assert.ok(state.questions.length > 540);

    // 8. Bulk status update supports selected IDs and applyToAll scoped by subject
    const sampleIds = state.questions.slice(0, 2).map((q) => q.id);
    const draftedSelected = bulkUpdateQuestionStatusInStore({
      ids: sampleIds,
      status: 'draft',
      actorEmail: 'tahirsanialhassan3@gmail.com',
      actorRole: 'super_admin',
    });
    assert.equal(draftedSelected.updatedCount, 2);
    assert.ok(sampleIds.every((id) => state.questions.find((q) => q.id === id)?.status === 'draft'));

    const publishedSelected = bulkUpdateQuestionStatusInStore({
      ids: sampleIds,
      status: 'published',
      actorEmail: 'tahirsanialhassan3@gmail.com',
      actorRole: 'super_admin',
    });
    assert.equal(publishedSelected.updatedCount, 2);
    assert.ok(sampleIds.every((id) => state.questions.find((q) => q.id === id)?.status === 'published'));

    const draftedEngAll = bulkUpdateQuestionStatusInStore({
      applyToAll: true,
      subjectId: 'eng',
      status: 'draft',
      actorEmail: 'tahirsanialhassan3@gmail.com',
      actorRole: 'super_admin',
    });
    assert.ok(draftedEngAll.updatedCount > 0);
    assert.ok(state.questions.filter((q) => q.subjectId === 'eng').every((q) => q.status === 'draft'));
    assert.ok(state.questions.some((q) => q.subjectId === 'mth' && q.status === 'published'));
  } finally {
    state.questions = originalQuestions;
    state.topics = originalTopics;
    state.auditLogs = originalAuditLogs;
    persistState();
  }
});

