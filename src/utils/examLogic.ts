import type {
  AnswerChoice,
  AttemptAnswerState,
  DepartmentSubjectCombination,
  ExamQuestionClient,
  ExaminationConfig,
  ExaminationResult,
  OptionLetter,
  OptionRemapMeta,
  QuestionExposureRecord,
  QuestionKey,
  QuestionPublic,
  ReviewItem,
  Subject,
  SubmissionReason,
} from '../types/cbt.ts';

export const COMPULSORY_ENGLISH_ID = 'eng';
const OPTION_LETTERS: OptionLetter[] = ['A', 'B', 'C', 'D'];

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
  // Strong 32-bit FNV-1a + Murmur-style mix so similar seeds diverge cleanly
  let h1 = 2166136261 >>> 0;
  let h2 = 0x9e3779b9 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    const ch = seedStr.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 16777619) >>> 0;
    h2 ^= Math.imul(ch + i, 2246822519) >>> 0;
    h2 = (h2 << 13) | (h2 >>> 19);
  }
  let state = (h1 ^ Math.imul(h2, 3266489917)) >>> 0;
  if (state === 0) state = 0x6d2b79f5;

  const nextUint32 = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };

  for (let i = arr.length - 1; i > 0; i--) {
    const j = nextUint32() % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Randomly rotates the examination order of all 4 subjects independently per session.
 * Guarantees Use of English remains included with zero duplication or omission.
 */
export function rotateSubjectOrder(subjects: Subject[], seedStr: string): Subject[] {
  if (subjects.length <= 1) return [...subjects];
  const uniqueMap = new Map<string, Subject>();
  for (const s of subjects) {
    if (!uniqueMap.has(s.id)) uniqueMap.set(s.id, s);
  }
  const distinct = [...uniqueMap.values()];
  return deterministicShuffle(distinct, `subject_order_${seedStr}`);
}

/**
 * Detects option text where shuffling would harm clarity (e.g. "Both A and B", "All of the above").
 */
export function shouldAvoidOptionShuffle(q: Pick<QuestionPublic, 'optionA' | 'optionB' | 'optionC' | 'optionD'>): boolean {
  const joined = `${q.optionA} | ${q.optionB} | ${q.optionC} | ${q.optionD}`.toLowerCase();
  return /\b(all of the above|none of the above|both a and b|both b and c|both a and c|a and b only|b and c only|all of these|none of these)\b/.test(
    joined
  );
}

/**
 * Selects questions prioritizing unseen items first, then least recently seen,
 * shuffling within each exposure tier using the attempt seed.
 */
function selectWithRepetitionControl(
  pool: QuestionPublic[],
  targetCount: number,
  seedStr: string,
  exposureHistory?: Record<string, QuestionExposureRecord>
): QuestionPublic[] {
  if (!exposureHistory || Object.keys(exposureHistory).length === 0) {
    return deterministicShuffle(pool, seedStr).slice(0, targetCount);
  }

  const unseen: QuestionPublic[] = [];
  const seen: { q: QuestionPublic; lastSeenMs: number; count: number }[] = [];

  for (const q of pool) {
    const rec = exposureHistory[q.id];
    if (!rec || rec.count <= 0) {
      unseen.push(q);
    } else {
      seen.push({ q, lastSeenMs: rec.lastSeenMs || 0, count: rec.count });
    }
  }

  const shuffledUnseen = deterministicShuffle(unseen, `${seedStr}_unseen`);
  if (shuffledUnseen.length >= targetCount) {
    return shuffledUnseen.slice(0, targetCount);
  }

  // Group seen items by recency buckets / deterministic tie-break so least recently seen come first
  const tieBroken = deterministicShuffle(seen, `${seedStr}_seen`);
  tieBroken.sort((a, b) => {
    if (a.lastSeenMs !== b.lastSeenMs) return a.lastSeenMs - b.lastSeenMs;
    return a.count - b.count;
  });

  const combined = [...shuffledUnseen, ...tieBroken.map((x) => x.q)];
  return combined.slice(0, targetCount);
}

export interface BuildExamPaperOptions {
  exposureHistory?: Record<string, QuestionExposureRecord>;
  shuffleOptions?: boolean;
  /** Optional map of questionId -> original correctOption; returned remapped only for server storage */
  questionCorrectMap?: Record<string, OptionLetter>;
}

export function buildExamPaper(
  orderedSubjects: Subject[],
  publishedQuestions: QuestionPublic[],
  config: ExaminationConfig,
  attemptSeed: string,
  opts: BuildExamPaperOptions = {},
): {
  questions: ExamQuestionClient[];
  questionIds: string[];
  optionRemapByQuestionId: Record<string, OptionRemapMeta>;
} {
  const paper: ExamQuestionClient[] = [];
  const optionRemapByQuestionId: Record<string, OptionRemapMeta> = {};
  let orderIndex = 0;

  for (const subject of orderedSubjects) {
    const isEnglish = subject.id === COMPULSORY_ENGLISH_ID || subject.isCompulsory;
    const targetCount = isEnglish ? config.englishQuestionCount : config.otherSubjectQuestionCount;
    const pool = publishedQuestions.filter(
      (q) => q.subjectId === subject.id && q.status === 'published',
    );
    const selected = selectWithRepetitionControl(
      pool,
      targetCount,
      `${attemptSeed}_${subject.id}`,
      opts.exposureHistory
    );

    for (const q of selected) {
      let optionA = q.optionA;
      let optionB = q.optionB;
      let optionC = q.optionC;
      let optionD = q.optionD;

      const origValues: Record<OptionLetter, string> = {
        A: q.optionA,
        B: q.optionB,
        C: q.optionC,
        D: q.optionD,
      };

      let perm: OptionLetter[] = ['A', 'B', 'C', 'D'];
      if (opts.shuffleOptions && !shouldAvoidOptionShuffle(q)) {
        perm = deterministicShuffle(OPTION_LETTERS, `opt_${attemptSeed}_${q.id}`);
        optionA = origValues[perm[0]];
        optionB = origValues[perm[1]];
        optionC = origValues[perm[2]];
        optionD = origValues[perm[3]];
      }

      const displayToOriginal: Record<OptionLetter, OptionLetter> = {
        A: perm[0],
        B: perm[1],
        C: perm[2],
        D: perm[3],
      };

      if (opts.questionCorrectMap && opts.questionCorrectMap[q.id]) {
        const origCorrect = opts.questionCorrectMap[q.id];
        const displayedCorrectOption =
          OPTION_LETTERS.find((letter) => displayToOriginal[letter] === origCorrect) ?? origCorrect;
        optionRemapByQuestionId[q.id] = {
          displayToOriginal,
          displayedCorrectOption,
        };
      }

      paper.push({
        orderIndex,
        id: q.id,
        subjectId: q.subjectId,
        subjectName: subject.name,
        topicId: q.topicId,
        stem: q.stem,
        optionA,
        optionB,
        optionC,
        optionD,
        imageUrl: q.imageUrl,
        isDemo: q.isDemo,
      });
      orderIndex++;
    }
  }

  return {
    questions: paper,
    questionIds: paper.map((q) => q.id),
    optionRemapByQuestionId,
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
  optionRemapByQuestionId?: Record<string, OptionRemapMeta>;
  submissionReason: SubmissionReason;
}): ExaminationResult {
  let correctAnswers = 0;
  let incorrectAnswers = 0;
  let unansweredQuestions = 0;

  const reviewItems: ReviewItem[] = params.paperQuestions.map((q) => {
    const ans = params.answers[q.id];
    const selectedOption: AnswerChoice = ans?.selectedOption ?? '';
    const key = params.questionKeys[q.id];
    const remap = params.optionRemapByQuestionId?.[q.id];
    const correctOption: OptionLetter = remap?.displayedCorrectOption ?? key?.correctOption ?? 'A';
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
  rotateSeed?: string,
): Subject[] {
  const map = new Map(allSubjects.map((s) => [s.id, s]));
  const resolved = combination.subjectIds
    .map((id) => map.get(id))
    .filter((s): s is Subject => Boolean(s));
  if (rotateSeed) {
    return rotateSubjectOrder(resolved, rotateSeed);
  }
  return orderSubjectsWithEnglishFirst(resolved);
}
