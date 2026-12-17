import type {
  AnswerChoice,
  AttemptAnswerState,
  DepartmentSubjectCombination,
  ExamQuestionClient,
  ExaminationConfig,
  ExaminationResult,
  QuestionKey,
  QuestionPublic,
  ReviewItem,
  Subject,
  SubmissionReason,
} from '../types/cbt.ts';

export const COMPULSORY_ENGLISH_ID = 'eng';

export function validateDepartmentCombination(
  subjectIds: string[],
  compulsorySubjectId: string = COMPULSORY_ENGLISH_ID,
): { valid: boolean; error?: string } {
  if (!Array.isArray(subjectIds) || subjectIds.length !== 4) {
    return { valid: false, error: 'A UTME subject combination must contain exactly 4 subjects.' };
  }
  const unique = new Set(subjectIds);
  if (unique.size !== 4) {
    return { valid: false, error: 'All 4 subjects in the combination must be distinct.' };
  }
  if (!unique.has(compulsorySubjectId)) {
    return { valid: false, error: 'Use of English is compulsory and must be included.' };
  }
  return { valid: true };
}

export function orderSubjectsWithEnglishFirst(subjects: Subject[]): Subject[] {
  return [...subjects].sort((a, b) => {
    if (a.id === COMPULSORY_ENGLISH_ID || a.isCompulsory) return -1;
    if (b.id === COMPULSORY_ENGLISH_ID || b.isCompulsory) return 1;
    return a.name.localeCompare(b.name);
  });
}

export function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    seed ^= seedStr.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  for (let i = arr.length - 1; i > 0; i--) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const j = Math.abs(seed) % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function buildExamPaper(
  orderedSubjects: Subject[],
  publishedQuestions: QuestionPublic[],
  config: ExaminationConfig,
  attemptSeed: string,
): { questions: ExamQuestionClient[]; questionIds: string[] } {
  const paper: ExamQuestionClient[] = [];
  let orderIndex = 0;

  for (const subject of orderedSubjects) {
    const isEnglish = subject.id === COMPULSORY_ENGLISH_ID || subject.isCompulsory;
    const targetCount = isEnglish ? config.englishQuestionCount : config.otherSubjectQuestionCount;
    const pool = publishedQuestions.filter(
      (q) => q.subjectId === subject.id && q.status === 'published',
    );
    const shuffled = deterministicShuffle(pool, `${attemptSeed}_${subject.id}`);
    const selected = shuffled.slice(0, targetCount);

    for (const q of selected) {
      paper.push({
        orderIndex,
        id: q.id,
        subjectId: q.subjectId,
        subjectName: subject.name,
        topicId: q.topicId,
        stem: q.stem,
        optionA: q.optionA,
        optionB: q.optionB,
        optionC: q.optionC,
        optionD: q.optionD,
        imageUrl: q.imageUrl,
        isDemo: q.isDemo,
      });
      orderIndex++;
    }
  }

  return {
    questions: paper,
    questionIds: paper.map((q) => q.id),
  };
}

export function computeRemainingSeconds(expiresAtMs: number, serverNowMs: number): number {
  return Math.max(0, Math.floor((expiresAtMs - serverNowMs) / 1000));
}

export function scoreExamAttempt(params: {
  resultId: string;
  attemptId: string;
  guestId: string;
  recoveryTokenHash: string;
  studentName: string;
  departmentId: string;
  departmentName: string;
  startedAtMs: number;
  submittedAtMs: number;
  durationMinutes: number;
  paperQuestions: ExamQuestionClient[];
  answers: Record<string, AttemptAnswerState>;
  questionKeys: Record<string, QuestionKey>;
  submissionReason: SubmissionReason;
}): ExaminationResult {
  let correctAnswers = 0;
  let incorrectAnswers = 0;
  let unansweredQuestions = 0;

  const reviewItems: ReviewItem[] = params.paperQuestions.map((q) => {
    const ans = params.answers[q.id];
    const selectedOption: AnswerChoice = ans?.selectedOption ?? '';
    const key = params.questionKeys[q.id];
    const correctOption = key?.correctOption ?? 'A';
    const explanation = key?.explanation ?? '';

    let outcome: 'correct' | 'incorrect' | 'unanswered';
    if (!selectedOption) {
      outcome = 'unanswered';
      unansweredQuestions++;
    } else if (selectedOption === correctOption) {
      outcome = 'correct';
      correctAnswers++;
    } else {
      outcome = 'incorrect';
      incorrectAnswers++;
    }

    return {
      orderIndex: q.orderIndex,
      questionId: q.id,
      subjectId: q.subjectId,
      subjectName: q.subjectName,
      stem: q.stem,
      optionA: q.optionA,
      optionB: q.optionB,
      optionC: q.optionC,
      optionD: q.optionD,
      imageUrl: q.imageUrl,
      selectedOption,
      correctOption,
      explanation,
      outcome,
      isFlagged: Boolean(ans?.isFlagged),
      isDemo: q.isDemo,
    };
  });

  const totalQuestions = params.paperQuestions.length;
  const percentage = totalQuestions > 0 ? Math.round((correctAnswers / totalQuestions) * 1000) / 10 : 0;
  const maxSeconds = params.durationMinutes * 60;
  const rawElapsed = Math.max(0, Math.round((params.submittedAtMs - params.startedAtMs) / 1000));
  const timeSpentSeconds = Math.min(maxSeconds, rawElapsed);
  const examDateIso = new Date(params.submittedAtMs).toISOString();

  return {
    id: params.resultId,
    attemptId: params.attemptId,
    guestId: params.guestId,
    recoveryTokenHash: params.recoveryTokenHash,
    studentName: params.studentName,
    departmentId: params.departmentId,
    departmentName: params.departmentName,
    examDateIso,
    durationMinutes: params.durationMinutes,
    timeSpentSeconds,
    totalQuestions,
    correctAnswers,
    incorrectAnswers,
    unansweredQuestions,
    practiceScore: correctAnswers,
    percentage,
    submissionReason: params.submissionReason,
    isPracticeOnly: true,
    reviewItems,
    createdAt: examDateIso,
  };
}

export function resolveCombinationSubjects(
  combination: DepartmentSubjectCombination,
  allSubjects: Subject[],
): Subject[] {
  const map = new Map(allSubjects.map((s) => [s.id, s]));
  const resolved = combination.subjectIds
    .map((id) => map.get(id))
    .filter((s): s is Subject => Boolean(s));
  return orderSubjectsWithEnglishFirst(resolved);
}
