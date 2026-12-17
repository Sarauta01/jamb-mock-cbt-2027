import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExamPaper,
  computeRemainingSeconds,
  resolveCombinationSubjects,
  scoreExamAttempt,
  validateDepartmentCombination,
} from './examLogic.ts';
import {
  DEFAULT_EXAM_CONFIG,
  SEED_COMBINATIONS,
  SEED_QUESTIONS,
  SEED_SUBJECTS,
} from '../data/demoSeed.ts';
import type { AttemptAnswerState, QuestionKey } from '../types/cbt.ts';

test('validateDepartmentCombination enforces Use of English compulsory and 4 distinct subjects', () => {
  assert.equal(validateDepartmentCombination(['eng', 'bio', 'chm', 'phy']).valid, true);
  assert.equal(validateDepartmentCombination(['mth', 'bio', 'chm', 'phy']).valid, false);
  assert.equal(validateDepartmentCombination(['eng', 'bio', 'bio', 'phy']).valid, false);
  assert.equal(validateDepartmentCombination(['eng', 'bio', 'chm']).valid, false);
});

test('default Full UTME Mock builds 180 questions (60 English + 40 x 3 subjects) with English first', () => {
  const medComb = SEED_COMBINATIONS.find((c) => c.departmentId === 'dept_medicine')!;
  const orderedSubjects = resolveCombinationSubjects(medComb, SEED_SUBJECTS);
  assert.equal(orderedSubjects.length, 4);
  assert.equal(orderedSubjects[0].id, 'eng');

  const { questions } = buildExamPaper(orderedSubjects, SEED_QUESTIONS, DEFAULT_EXAM_CONFIG, 'attempt_test_1');
  assert.equal(questions.length, 180);

  const engCount = questions.filter((q) => q.subjectId === 'eng').length;
  const bioCount = questions.filter((q) => q.subjectId === 'bio').length;
  const chmCount = questions.filter((q) => q.subjectId === 'chm').length;
  const phyCount = questions.filter((q) => q.subjectId === 'phy').length;

  assert.equal(engCount, 60);
  assert.equal(bioCount, 40);
  assert.equal(chmCount, 40);
  assert.equal(phyCount, 40);
});

test('every seeded department produces a full 180-question paper without missing questions', () => {
  for (const comb of SEED_COMBINATIONS) {
    const subjects = resolveCombinationSubjects(comb, SEED_SUBJECTS);
    const { questions } = buildExamPaper(subjects, SEED_QUESTIONS, DEFAULT_EXAM_CONFIG, `seed_${comb.id}`);
    assert.equal(questions.length, 180, `Expected 180 questions for ${comb.departmentId}`);
  }
});

test('computeRemainingSeconds uses server timestamps and clamps at zero', () => {
  const expiresAt = 1_700_007_200_000;
  assert.equal(computeRemainingSeconds(expiresAt, 1_700_000_000_000), 7200);
  assert.equal(computeRemainingSeconds(expiresAt, 1_700_008_000_000), 0);
});

test('scoreExamAttempt accurately classifies correct, incorrect, and unanswered questions', () => {
  const medComb = SEED_COMBINATIONS.find((c) => c.departmentId === 'dept_medicine')!;
  const orderedSubjects = resolveCombinationSubjects(medComb, SEED_SUBJECTS);
  const { questions } = buildExamPaper(orderedSubjects, SEED_QUESTIONS, DEFAULT_EXAM_CONFIG, 'score_test');

  const keyMap: Record<string, QuestionKey> = {};
  for (const q of SEED_QUESTIONS) {
    keyMap[q.id] = {
      questionId: q.id,
      correctOption: q.correctOption,
      explanation: q.explanation,
    };
  }

  const q0 = questions[0];
  const q1 = questions[1];
  const wrongOption = keyMap[q1.id].correctOption === 'A' ? 'B' : 'A';

  const answers: Record<string, AttemptAnswerState> = {
    [q0.id]: { questionId: q0.id, selectedOption: keyMap[q0.id].correctOption, isFlagged: false, updatedAtMs: 1000 },
    [q1.id]: { questionId: q1.id, selectedOption: wrongOption, isFlagged: true, updatedAtMs: 2000 },
  };

  const result = scoreExamAttempt({
    resultId: 'res_1234567890123456',
    attemptId: 'att_1234567890123456',
    guestId: 'gst_1234567890123456',
    recoveryTokenHash: 'abc123def4567890abc123def4567890',
    studentName: 'Chidi Okafor',
    departmentId: 'dept_medicine',
    departmentName: 'Medicine and Surgery',
    startedAtMs: 1_000_000,
    submittedAtMs: 1_600_000,
    durationMinutes: 120,
    paperQuestions: questions,
    answers,
    questionKeys: keyMap,
    submissionReason: 'manual',
  });

  assert.equal(result.totalQuestions, 180);
  assert.equal(result.correctAnswers, 1);
  assert.equal(result.incorrectAnswers, 1);
  assert.equal(result.unansweredQuestions, 178);
  assert.equal(result.isPracticeOnly, true);
  assert.equal(result.reviewItems[0].outcome, 'correct');
  assert.equal(result.reviewItems[1].outcome, 'incorrect');
  assert.equal(result.reviewItems[2].outcome, 'unanswered');
  assert.equal(result.timeSpentSeconds, 600);
});
