import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_EXAM_CONFIG,
  DEFAULT_REFERENCE_BOOKS,
  DEFAULT_SYSTEM_SETTINGS,
  SEED_COMBINATIONS,
  SEED_DEPARTMENTS,
  SEED_QUESTIONS,
  SEED_SUBJECTS,
  SEED_TOPICS,
} from '../src/data/demoSeed.ts';
import type {
  AdministratorRecord,
  AdminRole,
  AttemptAnswerState,
  AttemptStatus,
  AuditLogEntry,
  CombinationGuidanceType,
  CombinationVerificationStatus,
  CsvImportMode,
  CsvStatusOverride,
  Department,
  DepartmentSubjectCombination,
  DirectMessageRecord,
  DirectMessageStatus,
  DuplicatePair,
  ExamQuestionClient,
  ExaminationConfig,
  ExaminationResult,
  OptionLetter,
  OptionRemapMeta,
  QuestionDifficulty,
  QuestionExposureRecord,
  QuestionFull,
  QuestionKey,
  QuestionPublic,
  QuestionStatsRecord,
  QuestionStatus,
  QuestionValidationChecks,
  ReferenceBook,
  ReferenceChunk,
  Subject,
  SubmissionReason,
  SystemSettings,
  Topic,
} from '../src/types/cbt.ts';
import { normalizeStemForMatch, parseQuestionImportCsv } from '../src/utils/csv.ts';
import { detectDuplicateQuestions, findDuplicatesForCandidate } from '../src/utils/duplicateDetection.ts';
import {
  buildExamPaper,
  COMPULSORY_ENGLISH_ID,
  computeRemainingSeconds,
  resolveCombinationSubjects,
  scoreExamAttempt,
  validateDepartmentCombination,
} from '../src/utils/examLogic.ts';
import { formatProfessionalTitleCase, normalizeLookupKey } from '../src/utils/textFormat.ts';
import {
  isCopyrightHintChapterTopic,
  sanitizeSlugId,
  sanitizeTopicNameForSubject,
  stripLegacyDemoPrefix,
} from '../src/utils/validation.ts';

export const BOOTSTRAPPED_OWNER_EMAIL = 'isyakuibrahim2232@gmail.com';
export const BOOTSTRAPPED_OWNER_DISPLAY_NAME = 'ISYAKU IBRAHIM TOFA';
const LEGACY_OWNER_EMAIL = 'tahirsanialhassan3@gmail.com';
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.resolve(DATA_DIR, 'cbt-store.json');

const SIGNING_SECRET =
  process.env.SESSION_SIGNING_SECRET && process.env.SESSION_SIGNING_SECRET.length >= 16
    ? process.env.SESSION_SIGNING_SECRET
    : crypto.randomBytes(32).toString('hex');

export interface StoredAttempt {
  id: string;
  guestId: string;
  recoveryTokenHash: string;
  studentName: string;
  departmentId: string;
  departmentName: string;
  examinationId: string;
  examinationTitle: string;
  subjectIds: string[];
  subjects: Subject[];
  subjectOrderRotated?: boolean;
  randomSeed?: string;
  status: AttemptStatus;
  startedAtMs: number;
  expiresAtMs: number;
  submittedAtMs?: number;
  durationMinutes: number;
  totalQuestions: number;
  questions: ExamQuestionClient[];
  /** Server-only option permutation & remapped correct keys; NEVER sent to clients before submission */
  optionRemapByQuestionId?: Record<string, OptionRemapMeta>;
  answers: Record<string, AttemptAnswerState>;
  resultId?: string;
}

export interface StoredGuestProfile {
  guestId: string;
  recoveryTokenHash: string;
  studentName: string;
  departmentId: string;
  departmentName: string;
  isCustomDepartment?: boolean;
  customElectiveSubjectIds?: string[];
  resultIds: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ServerDatabaseState {
  administrators: Record<string, AdministratorRecord>;
  subjects: Subject[];
  topics: Topic[];
  departments: Department[];
  combinations: DepartmentSubjectCombination[];
  questions: QuestionFull[];
  referenceBooks: ReferenceBook[];
  questionExposureByGuest: Record<string, Record<string, QuestionExposureRecord>>;
  questionStatsById: Record<string, QuestionStatsRecord>;
  examination: ExaminationConfig;
  systemSettings: SystemSettings;
  guestsByTokenHash: Record<string, StoredGuestProfile>;
  attempts: Record<string, StoredAttempt>;
  results: Record<string, ExaminationResult>;
  auditLogs: AuditLogEntry[];
  directMessages: DirectMessageRecord[];
}

function createInitialState(): ServerDatabaseState {
  const nowIso = new Date().toISOString();
  return {
    administrators: {
      [BOOTSTRAPPED_OWNER_EMAIL]: {
        email: BOOTSTRAPPED_OWNER_EMAIL,
        displayName: BOOTSTRAPPED_OWNER_DISPLAY_NAME,
        role: 'super_admin',
        isActive: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    },
    subjects: structuredClone(SEED_SUBJECTS),
    topics: structuredClone(SEED_TOPICS),
    departments: structuredClone(SEED_DEPARTMENTS),
    combinations: structuredClone(SEED_COMBINATIONS),
    questions: structuredClone(SEED_QUESTIONS),
    referenceBooks: structuredClone(DEFAULT_REFERENCE_BOOKS),
    questionExposureByGuest: {},
    questionStatsById: {},
    examination: structuredClone(DEFAULT_EXAM_CONFIG),
    systemSettings: structuredClone(DEFAULT_SYSTEM_SETTINGS),
    guestsByTokenHash: {},
    attempts: {},
    results: {},
    auditLogs: [],
    directMessages: [],
  };
}

let dbState: ServerDatabaseState = loadState();

function loadState(): ServerDatabaseState {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ServerDatabaseState>;
      const base = createInitialState();

      // Safe additive merge for subjects: preserve admin edits, add missing 25-subject catalogue entries
      const existingSubjects =
        Array.isArray(parsed.subjects) && parsed.subjects.length > 0
          ? [...parsed.subjects]
          : [...base.subjects];
      const existingSubjectIds = new Set(existingSubjects.map((s) => s.id));
      const existingSubjectCodes = new Set(existingSubjects.map((s) => s.code.toUpperCase()));
      for (const seedSub of base.subjects) {
        if (!existingSubjectIds.has(seedSub.id) && !existingSubjectCodes.has(seedSub.code.toUpperCase())) {
          existingSubjects.push(seedSub);
          existingSubjectIds.add(seedSub.id);
          existingSubjectCodes.add(seedSub.code.toUpperCase());
        } else {
          const match = existingSubjects.find((s) => s.id === seedSub.id);
          if (match) {
            if (match.syllabusVerified === undefined) match.syllabusVerified = seedSub.syllabusVerified;
            if (!match.verificationStatus) match.verificationStatus = seedSub.verificationStatus;
            if (!match.syllabusNote) match.syllabusNote = seedSub.syllabusNote;
          }
        }
      }

      // Topics: preserve user topics, deduplicate by ID, remove copyrighted chapter hints, backfill missing subtopics on seed topics
      const rawTopics =
        Array.isArray(parsed.topics) && parsed.topics.length > 0 ? parsed.topics : base.topics;
      const cleanTopics: Topic[] = [];
      const cleanTopicsById = new Map<string, Topic>();
      for (const t of rawTopics) {
        if (!t?.id || isCopyrightHintChapterTopic(t.subjectId, t)) continue;
        const existing = cleanTopicsById.get(t.id);
        if (existing) {
          if (Array.isArray(t.subtopics) && t.subtopics.length > 0) {
            const merged = new Set([...(existing.subtopics || []), ...t.subtopics]);
            existing.subtopics = [...merged];
          }
          continue;
        }
        const copy = { ...t };
        cleanTopics.push(copy);
        cleanTopicsById.set(copy.id, copy);
      }
      for (const seedTopic of base.topics) {
        const match = cleanTopicsById.get(seedTopic.id);
        if (!match) {
          cleanTopics.push(seedTopic);
          cleanTopicsById.set(seedTopic.id, seedTopic);
        } else if ((!Array.isArray(match.subtopics) || match.subtopics.length === 0) && seedTopic.subtopics) {
          match.subtopics = [...seedTopic.subtopics];
        }
      }

      // Safe additive merge for departments (preserve all existing edits)
      const existingDepts =
        Array.isArray(parsed.departments) && parsed.departments.length > 0
          ? [...parsed.departments]
          : [...base.departments];
      const existingDeptIds = new Set(existingDepts.map((d) => d.id));
      const existingDeptNames = new Set(existingDepts.map((d) => normalizeLookupKey(d.name)));
      for (const seedDept of base.departments) {
        if (!existingDeptIds.has(seedDept.id) && !existingDeptNames.has(normalizeLookupKey(seedDept.name))) {
          existingDepts.push(seedDept);
          existingDeptIds.add(seedDept.id);
          existingDeptNames.add(normalizeLookupKey(seedDept.name));
        }
      }

      // Safe additive merge for combinations + backfill accuracy metadata where missing
      const existingCombs =
        Array.isArray(parsed.combinations) && parsed.combinations.length > 0
          ? [...parsed.combinations]
          : [...base.combinations];
      const existingCombDeptIds = new Set(existingCombs.map((c) => c.departmentId));
      for (const seedComb of base.combinations) {
        if (!existingCombDeptIds.has(seedComb.departmentId)) {
          existingCombs.push(seedComb);
          existingCombDeptIds.add(seedComb.departmentId);
        } else {
          const match = existingCombs.find((c) => c.departmentId === seedComb.departmentId);
          if (match) {
            if (!match.guidanceType) match.guidanceType = seedComb.guidanceType;
            if (!match.verificationStatus) match.verificationStatus = seedComb.verificationStatus;
            if (!match.verificationSource) match.verificationSource = seedComb.verificationSource;
            if (!match.verificationDate) match.verificationDate = seedComb.verificationDate;
            if (!match.academicSession) match.academicSession = seedComb.academicSession;
            if (!match.alternativeSubjectIds) match.alternativeSubjectIds = seedComb.alternativeSubjectIds;
          }
        }
      }

      // Preserve configured reference books (no hardcoded book entries injected)
      const existingBooks = Array.isArray(parsed.referenceBooks) ? [...parsed.referenceBooks] : [];
      const existingBookIds = new Set(existingBooks.map((b) => b.id));
      for (const seedBook of base.referenceBooks) {
        if (!existingBookIds.has(seedBook.id)) {
          existingBooks.push(seedBook);
          existingBookIds.add(seedBook.id);
        }
      }

      const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : base.questions;
      const cleanQuestions = rawQuestions.map((q) => {
        const cleanStem = stripLegacyDemoPrefix(String(q.stem || ''));
        const nextTopicId =
          q.subjectId === 'eng' && isCopyrightHintChapterTopic('eng', { id: q.topicId })
            ? 'top_eng_comp'
            : q.topicId;
        return cleanStem !== q.stem || nextTopicId !== q.topicId
          ? { ...q, stem: cleanStem, topicId: nextTopicId }
          : q;
      });
      const mergedAdmins: Record<string, AdministratorRecord> = {
        ...base.administrators,
        ...(parsed.administrators ?? {}),
      };
      delete mergedAdmins[LEGACY_OWNER_EMAIL];
      mergedAdmins[BOOTSTRAPPED_OWNER_EMAIL] = {
        email: BOOTSTRAPPED_OWNER_EMAIL,
        displayName:
          mergedAdmins[BOOTSTRAPPED_OWNER_EMAIL]?.displayName || BOOTSTRAPPED_OWNER_DISPLAY_NAME,
        role: 'super_admin',
        isActive: true,
        createdAt: mergedAdmins[BOOTSTRAPPED_OWNER_EMAIL]?.createdAt || new Date().toISOString(),
        updatedAt: mergedAdmins[BOOTSTRAPPED_OWNER_EMAIL]?.updatedAt || new Date().toISOString(),
      };
      return {
        ...base,
        ...parsed,
        administrators: mergedAdmins,
        subjects: existingSubjects,
        topics: cleanTopics,
        departments: existingDepts,
        combinations: existingCombs,
        questions: cleanQuestions,
        referenceBooks: existingBooks,
        questionExposureByGuest: parsed.questionExposureByGuest ?? {},
        questionStatsById: parsed.questionStatsById ?? {},
        examination: parsed.examination ?? base.examination,
        systemSettings: parsed.systemSettings ?? base.systemSettings,
        guestsByTokenHash: parsed.guestsByTokenHash ?? {},
        attempts: parsed.attempts ?? {},
        results: parsed.results ?? {},
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        directMessages: Array.isArray(parsed.directMessages) ? parsed.directMessages : [],
      };
    }
  } catch (err) {
    console.error('Failed to read server store, initializing fresh state:', err);
  }
  return createInitialState();
}

export function persistState(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = path.resolve(DATA_DIR, `cbt-store.${process.pid}.tmp`);
    if (!tmpFile.startsWith(DATA_DIR + path.sep)) {
      throw new Error('Invalid store path');
    }
    fs.writeFileSync(tmpFile, JSON.stringify(dbState), 'utf8');
    fs.renameSync(tmpFile, STORE_FILE);
  } catch (err) {
    console.error('Failed to persist server store:', err);
  }
}

export function getDbState(): ServerDatabaseState {
  return dbState;
}

export function stripQuestionKey(q: QuestionFull): QuestionPublic {
  return {
    id: q.id,
    subjectId: q.subjectId,
    topicId: q.topicId,
    stem: q.stem,
    optionA: q.optionA,
    optionB: q.optionB,
    optionC: q.optionC,
    optionD: q.optionD,
    imageUrl: q.imageUrl,
    status: q.status,
    isDemo: q.isDemo,
    difficulty: q.difficulty,
    sourceType: q.sourceType,
    sourceBookId: q.sourceBookId,
    sourceBookTitle: q.sourceBookTitle,
    sourceReference: q.sourceReference,
    validationChecks: q.validationChecks,
    duplicateFlagIds: q.duplicateFlagIds,
    createdBy: q.createdBy,
    createdAt: q.createdAt,
    updatedAt: q.updatedAt,
  };
}

export function generateRecoveryCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const group = () => {
    let out = '';
    const bytes = crypto.randomBytes(4);
    for (let i = 0; i < 4; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  };
  return `JMB-${group()}-${group()}-${group()}`;
}

export function hashRecoveryCode(code: string): string {
  const normalized = code.trim().toUpperCase().replace(/\s+/g, '');
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function signToken(payload: Record<string, string | number>): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifySignedToken<T extends Record<string, unknown>>(token: string): T | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto.createHmac('sha256', SIGNING_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function generateEntityId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`;
}

export function resolveCustomDepartmentAndCombination(params: {
  customDepartmentName: string;
  customElectiveSubjectIds?: string[];
}) {
  const formattedName = formatProfessionalTitleCase(params.customDepartmentName).slice(0, 120);
  if (formattedName.length < 2) {
    return { error: 'Please enter a valid department or programme name.' as const };
  }

  // Check if typed name matches an active catalogue department first
  const lookup = normalizeLookupKey(formattedName);
  const matchedDept = dbState.departments.find(
    (d) => d.isActive && normalizeLookupKey(d.name) === lookup
  );
  if (matchedDept) {
    const matchedComb = dbState.combinations.find(
      (c) => c.departmentId === matchedDept.id && c.isActive
    );
    if (matchedComb) {
      return {
        department: matchedDept,
        combination: matchedComb,
        isCustomDepartment: false,
        customElectiveSubjectIds: undefined,
      };
    }
  }

  const rawElectives = Array.isArray(params.customElectiveSubjectIds)
    ? params.customElectiveSubjectIds.filter((id) => typeof id === 'string' && id !== COMPULSORY_ENGLISH_ID)
    : [];
  const uniqueElectives = [...new Set(rawElectives)].slice(0, 3);
  const fullSubjectIds = [COMPULSORY_ENGLISH_ID, ...uniqueElectives];
  const validation = validateDepartmentCombination(fullSubjectIds, COMPULSORY_ENGLISH_ID);
  if (!validation.valid) {
    return { error: 'For a custom programme name, please select 3 distinct elective subjects (Use of English is compulsory).' as const };
  }

  // Ensure every chosen subject exists and is active
  for (const id of fullSubjectIds) {
    const sub = dbState.subjects.find((s) => s.id === id && s.isActive);
    if (!sub) {
      return { error: 'One or more selected subjects are not currently active for mock practice.' as const };
    }
  }

  const customId = `custom_${normalizeLookupKey(formattedName).replace(/\s+/g, '_').slice(0, 48)}`;
  const nowIso = new Date().toISOString();
  const department: Department = {
    id: customId,
    name: formattedName,
    faculty: 'Candidate-Entered Programme',
    ibassReference: 'Custom practice entry — confirm official subject requirements before registration.',
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const combination: DepartmentSubjectCombination = {
    id: `comb_${customId}`,
    departmentId: customId,
    compulsorySubjectId: COMPULSORY_ENGLISH_ID,
    subjectIds: fullSubjectIds,
    guidanceType: 'institution_varies',
    verificationStatus: 'draft',
    verificationSource: 'Candidate selection (practice only)',
    academicSession: '2026/2027',
    notes: 'Custom programme entered by candidate for mock practice only.',
    isActive: true,
    updatedAt: nowIso,
  };

  return {
    department,
    combination,
    isCustomDepartment: true,
    customElectiveSubjectIds: uniqueElectives,
  };
}

export function createGuestSessionRecord(params: {
  studentName: string;
  departmentId?: string;
  customDepartmentName?: string;
  customElectiveSubjectIds?: string[];
}) {
  let dept: Department | undefined;
  let comb: DepartmentSubjectCombination | undefined;
  let isCustomDepartment = false;
  let customElectiveSubjectIds: string[] | undefined;

  if (params.departmentId && !params.departmentId.startsWith('custom_')) {
    dept = dbState.departments.find((d) => d.id === params.departmentId && d.isActive);
    if (!dept) {
      return { error: 'Selected department is not available.' as const };
    }
    comb = dbState.combinations.find((c) => c.departmentId === dept!.id && c.isActive);
    if (!comb) {
      return { error: 'Subject combination is not configured for this department.' as const };
    }
  } else if (params.customDepartmentName) {
    const resolved = resolveCustomDepartmentAndCombination({
      customDepartmentName: params.customDepartmentName,
      customElectiveSubjectIds: params.customElectiveSubjectIds,
    });
    if ('error' in resolved) return { error: resolved.error };
    dept = resolved.department;
    comb = resolved.combination;
    isCustomDepartment = resolved.isCustomDepartment;
    customElectiveSubjectIds = resolved.customElectiveSubjectIds;
  } else {
    return { error: 'Please select or type your intended department/programme.' as const };
  }

  const subjects = resolveCombinationSubjects(comb, dbState.subjects);
  if (subjects.length !== 4) {
    return { error: 'Subject combination is incomplete.' as const };
  }

  const guestId = generateEntityId('gst');
  const recoveryCode = generateRecoveryCode();
  const recoveryTokenHash = hashRecoveryCode(recoveryCode);
  const now = Date.now();

  const profile: StoredGuestProfile = {
    guestId,
    recoveryTokenHash,
    studentName: formatProfessionalTitleCase(params.studentName),
    departmentId: dept.id,
    departmentName: dept.name,
    isCustomDepartment,
    customElectiveSubjectIds,
    resultIds: [],
    createdAtMs: now,
    updatedAtMs: now,
  };

  dbState.guestsByTokenHash[recoveryTokenHash] = profile;
  persistState();

  const guestSessionToken = signToken({
    type: 'guest',
    guestId,
    recoveryTokenHash,
    iat: now,
  });

  return {
    guestId,
    guestSessionToken,
    recoveryCode,
    recoveryTokenHash,
    studentName: profile.studentName,
    department: dept,
    subjects,
    combination: comb,
    isCustomDepartment,
    customElectiveSubjectIds,
  };
}

export function startFullUtmeAttempt(params: {
  guestId: string;
  recoveryTokenHash: string;
  studentName: string;
  departmentId?: string;
  customDepartmentName?: string;
  customElectiveSubjectIds?: string[];
}) {
  if (!dbState.examination.isPublished) {
    return { error: 'The Full UTME Mock examination is currently paused by the administrator.' as const };
  }

  let dept: Department | undefined;
  let comb: DepartmentSubjectCombination | undefined;

  if (params.departmentId && !params.departmentId.startsWith('custom_')) {
    dept = dbState.departments.find((d) => d.id === params.departmentId && d.isActive);
    comb = dbState.combinations.find((c) => c.departmentId === params.departmentId && c.isActive);
  } else {
    const profile = dbState.guestsByTokenHash[params.recoveryTokenHash];
    const deptName = params.customDepartmentName || profile?.departmentName || '';
    const electives = params.customElectiveSubjectIds || profile?.customElectiveSubjectIds;
    if (deptName) {
      const resolved = resolveCustomDepartmentAndCombination({
        customDepartmentName: deptName,
        customElectiveSubjectIds: electives,
      });
      if ('error' in resolved) return { error: resolved.error };
      dept = resolved.department;
      comb = resolved.combination;
    }
  }

  if (!dept || !comb) {
    return { error: 'Department or verified subject combination not found.' as const };
  }

  const attemptId = generateEntityId('att');
  const randomSeed = crypto.randomBytes(16).toString('hex');

  // Intelligent Subject Order Rotation: Use of English stays compulsory, randomly placed at position 1-4
  const rotatedSubjects = resolveCombinationSubjects(comb, dbState.subjects, randomSeed);
  if (rotatedSubjects.length !== 4) {
    return { error: 'Approved 4-subject combination is incomplete.' as const };
  }

  const publishedFull = dbState.questions.filter((q) => q.status === 'published');
  const publicQuestions = publishedFull.map(stripQuestionKey);
  const questionCorrectMap: Record<string, OptionLetter> = {};
  for (const q of publishedFull) {
    questionCorrectMap[q.id] = q.correctOption;
  }

  const exposureKey = params.recoveryTokenHash || params.guestId;
  const exposureHistory = dbState.questionExposureByGuest[exposureKey];

  const { questions, optionRemapByQuestionId } = buildExamPaper(
    rotatedSubjects,
    publicQuestions,
    dbState.examination,
    randomSeed,
    {
      exposureHistory,
      shuffleOptions: true,
      questionCorrectMap,
    }
  );
  if (questions.length === 0) {
    return { error: 'No published questions are available for this subject combination yet.' as const };
  }

  const startedAtMs = Date.now();
  const durationMinutes = dbState.examination.durationMinutes;
  const expiresAtMs = startedAtMs + durationMinutes * 60 * 1000;

  // Record persistent question exposure history for repetition control & analytics
  if (!dbState.questionExposureByGuest[exposureKey]) {
    dbState.questionExposureByGuest[exposureKey] = {};
  }
  const guestExposure = dbState.questionExposureByGuest[exposureKey];
  for (const q of questions) {
    const prev = guestExposure[q.id];
    guestExposure[q.id] = {
      questionId: q.id,
      subjectId: q.subjectId,
      lastSeenMs: startedAtMs,
      count: (prev?.count ?? 0) + 1,
      lastAttemptId: attemptId,
      lastCorrect: prev?.lastCorrect,
    };
    const stat = dbState.questionStatsById[q.id];
    dbState.questionStatsById[q.id] = {
      questionId: q.id,
      subjectId: q.subjectId,
      exposures: (stat?.exposures ?? 0) + 1,
      correctCount: stat?.correctCount ?? 0,
      incorrectCount: stat?.incorrectCount ?? 0,
      unansweredCount: stat?.unansweredCount ?? 0,
      lastExposedAtMs: startedAtMs,
    };
  }

  const attempt: StoredAttempt = {
    id: attemptId,
    guestId: params.guestId,
    recoveryTokenHash: params.recoveryTokenHash,
    studentName: formatProfessionalTitleCase(params.studentName),
    departmentId: dept.id,
    departmentName: dept.name,
    examinationId: dbState.examination.id,
    examinationTitle: dbState.examination.title,
    subjectIds: rotatedSubjects.map((s) => s.id),
    subjects: rotatedSubjects,
    subjectOrderRotated: true,
    randomSeed,
    status: 'in_progress',
    startedAtMs,
    expiresAtMs,
    durationMinutes,
    totalQuestions: questions.length,
    questions,
    optionRemapByQuestionId,
    answers: {},
  };

  dbState.attempts[attemptId] = attempt;
  persistState();

  const attemptToken = signToken({
    type: 'attempt',
    attemptId,
    guestId: params.guestId,
    expiresAtMs,
  });

  return {
    attempt,
    attemptToken,
  };
}

export function finalizeAttemptOnServer(
  attempt: StoredAttempt,
  reason: SubmissionReason,
): ExaminationResult {
  if (attempt.resultId && dbState.results[attempt.resultId]) {
    return dbState.results[attempt.resultId];
  }

  const submittedAtMs =
    reason === 'time_expired' ? Math.min(Date.now(), attempt.expiresAtMs) : Date.now();
  const resultId = generateEntityId('res');

  const keyMap: Record<string, QuestionKey> = {};
  for (const q of dbState.questions) {
    keyMap[q.id] = {
      questionId: q.id,
      correctOption: q.correctOption,
      explanation: q.explanation,
      updatedAt: q.updatedAt,
    };
  }

  const result = scoreExamAttempt({
    resultId,
    attemptId: attempt.id,
    guestId: attempt.guestId,
    recoveryTokenHash: attempt.recoveryTokenHash,
    studentName: attempt.studentName,
    departmentId: attempt.departmentId,
    departmentName: attempt.departmentName,
    startedAtMs: attempt.startedAtMs,
    submittedAtMs,
    durationMinutes: attempt.durationMinutes,
    paperQuestions: attempt.questions,
    answers: attempt.answers,
    questionKeys: keyMap,
    optionRemapByQuestionId: attempt.optionRemapByQuestionId,
    submissionReason: reason,
  });

  attempt.status = reason === 'time_expired' ? 'expired' : 'submitted';
  attempt.submittedAtMs = submittedAtMs;
  attempt.resultId = resultId;

  // Update exposure outcome stats per candidate and globally
  const exposureKey = attempt.recoveryTokenHash || attempt.guestId;
  const guestExposure = dbState.questionExposureByGuest[exposureKey];
  for (const item of result.reviewItems) {
    if (guestExposure && guestExposure[item.questionId]) {
      guestExposure[item.questionId].lastCorrect = item.outcome === 'correct';
    }
    const stat = dbState.questionStatsById[item.questionId];
    if (stat) {
      if (item.outcome === 'correct') stat.correctCount++;
      else if (item.outcome === 'incorrect') stat.incorrectCount++;
      else stat.unansweredCount++;
    }
  }

  dbState.results[resultId] = result;

  const profile = dbState.guestsByTokenHash[attempt.recoveryTokenHash] ?? {
    guestId: attempt.guestId,
    recoveryTokenHash: attempt.recoveryTokenHash,
    studentName: attempt.studentName,
    departmentId: attempt.departmentId,
    departmentName: attempt.departmentName,
    resultIds: [],
    createdAtMs: attempt.startedAtMs,
    updatedAtMs: submittedAtMs,
  };
  if (!profile.resultIds.includes(resultId)) {
    profile.resultIds = [resultId, ...profile.resultIds].slice(0, 50);
  }
  profile.updatedAtMs = submittedAtMs;
  dbState.guestsByTokenHash[attempt.recoveryTokenHash] = profile;

  persistState();
  return result;
}

export function getActiveAttemptStatus(attempt: StoredAttempt) {
  const now = Date.now();
  const remainingSeconds = computeRemainingSeconds(attempt.expiresAtMs, now);
  if (attempt.status === 'in_progress' && remainingSeconds <= 0) {
    const result = finalizeAttemptOnServer(attempt, 'time_expired');
    return { expired: true as const, result, serverNowMs: now };
  }
  if (attempt.status !== 'in_progress' && attempt.resultId && dbState.results[attempt.resultId]) {
    return { expired: true as const, result: dbState.results[attempt.resultId], serverNowMs: now };
  }
  return { expired: false as const, remainingSeconds, serverNowMs: now };
}

export function recordAuditLog(params: {
  actorEmail: string;
  actorRole: 'super_admin' | 'content_manager';
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
}): AuditLogEntry {
  const entry: AuditLogEntry = {
    id: generateEntityId('log'),
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: params.action,
    targetCollection: params.targetCollection,
    targetId: params.targetId,
    summary: params.summary.slice(0, 400),
    createdAt: new Date().toISOString(),
  };
  dbState.auditLogs = [entry, ...dbState.auditLogs].slice(0, 500);
  persistState();
  return entry;
}

export function importQuestionsCsvToStore(params: {
  csvText: string;
  isDemo: boolean;
  importMode?: CsvImportMode;
  statusOverride?: CsvStatusOverride;
  rowStatuses?: Record<number, QuestionStatus>;
  actorEmail: string;
  actorRole: AdminRole;
}):
  | {
      error: string;
      errors: { rowNumber: number; message: string }[];
    }
  | {
      importedCount: number;
      insertedCount: number;
      updatedCount: number;
      replacedCount: number;
      importedQuestions: QuestionFull[];
      errors: { rowNumber: number; message: string }[];
    } {
  const mode: CsvImportMode =
    params.importMode === 'replace_all' || params.importMode === 'replace_subjects'
      ? params.importMode
      : 'upsert';
  const statusOverride: CsvStatusOverride =
    params.statusOverride === 'draft' ||
    params.statusOverride === 'approved' ||
    params.statusOverride === 'published' ||
    params.statusOverride === 'archived'
      ? params.statusOverride
      : 'csv';

  const codeMap: Record<string, string> = {};
  for (const s of dbState.subjects) {
    codeMap[s.code.toUpperCase()] = s.id;
  }

  const parsed = parseQuestionImportCsv(
    params.csvText,
    codeMap,
    statusOverride,
    params.rowStatuses,
  );
  if (parsed.validRows.length === 0) {
    return {
      error: 'No valid question rows found in CSV.',
      errors: parsed.errors,
    };
  }

  const now = new Date().toISOString();
  let replacedCount = 0;

  if (mode === 'replace_all') {
    replacedCount = dbState.questions.length;
    dbState.questions = [];
  } else if (mode === 'replace_subjects') {
    const targetSubjectIds = new Set(parsed.validRows.map((r) => codeMap[r.subjectCode]));
    const before = dbState.questions.length;
    dbState.questions = dbState.questions.filter((q) => !targetSubjectIds.has(q.subjectId));
    replacedCount = before - dbState.questions.length;
  }

  const imported: QuestionFull[] = [];
  let insertedCount = 0;
  let updatedCount = 0;

  for (const row of parsed.validRows) {
    const subjectId = codeMap[row.subjectCode];
    if (!subjectId) continue;

    const safeTopicName = sanitizeTopicNameForSubject(subjectId, row.topicName);
    const candidateTopicId = sanitizeSlugId(`${subjectId}_${safeTopicName}`, 'top');
    let topic = dbState.topics.find(
      (t) =>
        t.id === candidateTopicId ||
        (t.subjectId === subjectId &&
          (t.name.toLowerCase() === safeTopicName.toLowerCase() || t.id === safeTopicName)),
    );
    if (!topic) {
      topic = {
        id: candidateTopicId,
        subjectId,
        name: safeTopicName.slice(0, 140),
        isActive: true,
        createdAt: now,
      };
      dbState.topics.push(topic);
    }

    const stemKey = normalizeStemForMatch(row.stem);
    const existingMatch =
      mode === 'upsert'
        ? dbState.questions.find(
            (q) =>
              (row.questionId && q.id === row.questionId) ||
              (q.subjectId === subjectId && normalizeStemForMatch(q.stem) === stemKey),
          )
        : undefined;

    if (existingMatch) {
      existingMatch.subjectId = subjectId;
      existingMatch.topicId = topic.id;
      existingMatch.stem = row.stem;
      existingMatch.optionA = row.optionA;
      existingMatch.optionB = row.optionB;
      existingMatch.optionC = row.optionC;
      existingMatch.optionD = row.optionD;
      existingMatch.correctOption = row.correctOption;
      existingMatch.explanation = row.explanation;
      existingMatch.imageUrl = row.imageUrl;
      existingMatch.status = row.status;
      existingMatch.isDemo = params.isDemo;
      existingMatch.updatedAt = now;
      imported.push(existingMatch);
      updatedCount++;
    } else {
      const candidateId =
        row.questionId && !dbState.questions.some((q) => q.id === row.questionId)
          ? row.questionId
          : generateEntityId('q');
      const q: QuestionFull = {
        id: candidateId,
        subjectId,
        topicId: topic.id,
        stem: row.stem,
        optionA: row.optionA,
        optionB: row.optionB,
        optionC: row.optionC,
        optionD: row.optionD,
        correctOption: row.correctOption,
        explanation: row.explanation,
        imageUrl: row.imageUrl,
        status: row.status,
        isDemo: params.isDemo,
        createdBy: params.actorEmail,
        createdAt: now,
        updatedAt: now,
      };
      dbState.questions.unshift(q);
      imported.push(q);
      insertedCount++;
    }
  }

  recordAuditLog({
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: 'IMPORT_QUESTIONS_CSV',
    targetCollection: 'questions',
    targetId: imported[0]?.id ?? 'csv_batch',
    summary: `CSV import (${mode}, status=${statusOverride}): ${insertedCount} added, ${updatedCount} updated, ${replacedCount} replaced (${parsed.errors.length} skipped)`,
  });
  persistState();

  return {
    importedCount: imported.length,
    insertedCount,
    updatedCount,
    replacedCount,
    importedQuestions: imported,
    errors: parsed.errors,
  };
}

export function bulkDeleteQuestionsFromStore(params: {
  ids?: string[];
  deleteAll?: boolean;
  subjectId?: string;
  actorEmail: string;
  actorRole: AdminRole;
}): { deletedCount: number; deletedIds: string[] } {
  const scopeSubject = params.subjectId && params.subjectId !== 'all' ? params.subjectId : null;
  let deletedIds: string[] = [];

  if (params.deleteAll) {
    const kept: QuestionFull[] = [];
    for (const q of dbState.questions) {
      if (!scopeSubject || q.subjectId === scopeSubject) {
        deletedIds.push(q.id);
      } else {
        kept.push(q);
      }
    }
    dbState.questions = kept;
  } else {
    const idSet = new Set(Array.isArray(params.ids) ? params.ids : []);
    const kept: QuestionFull[] = [];
    for (const q of dbState.questions) {
      if (idSet.has(q.id)) {
        deletedIds.push(q.id);
      } else {
        kept.push(q);
      }
    }
    dbState.questions = kept;
  }

  if (deletedIds.length > 0) {
    recordAuditLog({
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: params.deleteAll ? 'DELETE_ALL_QUESTIONS' : 'BULK_DELETE_QUESTIONS',
      targetCollection: 'questions',
      targetId: scopeSubject ?? (deletedIds.length === 1 ? deletedIds[0] : 'bulk_questions'),
      summary: `${params.deleteAll ? 'Deleted all' : 'Bulk deleted'} ${deletedIds.length} questions${scopeSubject ? ` in ${scopeSubject}` : ''}`,
    });
    persistState();
  }

  return { deletedCount: deletedIds.length, deletedIds };
}

export function restoreDemoQuestionsInStore(params: {
  actorEmail: string;
  actorRole: AdminRole;
}): { restoredCount: number } {
  const existingIds = new Set(dbState.questions.map((q) => q.id));
  let restoredCount = 0;
  for (const seedQ of SEED_QUESTIONS) {
    if (!existingIds.has(seedQ.id)) {
      dbState.questions.push(structuredClone(seedQ));
      restoredCount++;
    }
  }
  recordAuditLog({
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: 'RESTORE_DEMO_QUESTIONS',
    targetCollection: 'questions',
    targetId: 'demo_seed_bank',
    summary: `Restored ${restoredCount} demonstration sample questions`,
  });
  persistState();
  return { restoredCount };
}

export function bulkUpdateQuestionStatusInStore(params: {
  ids?: string[];
  applyToAll?: boolean;
  subjectId?: string;
  status: QuestionStatus;
  actorEmail: string;
  actorRole: AdminRole;
}): { updatedCount: number; updatedIds: string[]; updatedQuestions: QuestionFull[] } {
  const scopeSubject = params.subjectId && params.subjectId !== 'all' ? params.subjectId : null;
  const now = new Date().toISOString();
  const idSet = new Set(Array.isArray(params.ids) ? params.ids : []);
  const updatedQuestions: QuestionFull[] = [];
  const updatedIds: string[] = [];

  for (const q of dbState.questions) {
    const matches = params.applyToAll
      ? !scopeSubject || q.subjectId === scopeSubject
      : idSet.has(q.id);
    if (matches) {
      q.status = params.status;
      q.updatedAt = now;
      updatedIds.push(q.id);
      updatedQuestions.push(q);
    }
  }

  if (updatedIds.length > 0) {
    recordAuditLog({
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: 'BULK_UPDATE_QUESTION_STATUS',
      targetCollection: 'questions',
      targetId: scopeSubject ?? (updatedIds.length === 1 ? updatedIds[0] : 'bulk_questions'),
      summary: `Set ${updatedIds.length} question(s) to ${params.status}${scopeSubject ? ` in ${scopeSubject}` : ''}`,
    });
    persistState();
  }

  return { updatedCount: updatedIds.length, updatedIds, updatedQuestions };
}

export function deleteTopicFromStore(params: {
  topicId: string;
  actorEmail: string;
  actorRole: AdminRole;
}): { deleted: boolean; reassignedQuestions: number } {
  const idx = dbState.topics.findIndex((t) => t.id === params.topicId);
  if (idx === -1) {
    return { deleted: false, reassignedQuestions: 0 };
  }
  const [removed] = dbState.topics.splice(idx, 1);
  const fallbackTopic =
    dbState.topics.find((t) => t.subjectId === removed.subjectId)?.id ??
    `${removed.subjectId}_general`;

  let reassignedQuestions = 0;
  for (const q of dbState.questions) {
    if (q.topicId === removed.id) {
      q.topicId = fallbackTopic;
      reassignedQuestions++;
    }
  }

  recordAuditLog({
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: 'DELETE_TOPIC',
    targetCollection: 'topics',
    targetId: removed.id,
    summary: `Deleted topic "${removed.name}" (${removed.subjectId}); reassigned ${reassignedQuestions} question(s)`,
  });
  persistState();
  return { deleted: true, reassignedQuestions };
}

export function updateSubjectInStore(params: {
  subjectId: string;
  code?: string;
  name?: string;
  isActive?: boolean;
  syllabusVerified?: boolean;
  syllabusNote?: string;
  actorEmail: string;
  actorRole: AdminRole;
}): { error: string } | { subject: Subject } {
  const subject = dbState.subjects.find((s) => s.id === params.subjectId);
  if (!subject) return { error: 'Subject not found.' };

  if (params.code !== undefined) {
    const cleanCode = params.code.trim().toUpperCase().slice(0, 8);
    if (!cleanCode) return { error: 'Subject code cannot be empty.' };
    if (dbState.subjects.some((s) => s.id !== subject.id && s.code.toUpperCase() === cleanCode)) {
      return { error: `Subject code "${cleanCode}" already exists.` };
    }
    subject.code = cleanCode;
  }

  if (params.name !== undefined) {
    const cleanName = params.name.trim().slice(0, 100);
    if (!cleanName) return { error: 'Subject name cannot be empty.' };
    if (
      dbState.subjects.some(
        (s) => s.id !== subject.id && normalizeLookupKey(s.name) === normalizeLookupKey(cleanName)
      )
    ) {
      return { error: `Subject "${cleanName}" already exists.` };
    }
    subject.name = cleanName;
  }

  if (typeof params.isActive === 'boolean') {
    if (subject.isCompulsory && !params.isActive) {
      return { error: 'Use of English is compulsory and cannot be deactivated.' };
    }
    subject.isActive = params.isActive;
  }

  if (typeof params.syllabusVerified === 'boolean') {
    subject.syllabusVerified = params.syllabusVerified;
  }

  if (typeof params.syllabusNote === 'string') {
    subject.syllabusNote = params.syllabusNote.trim().slice(0, 320);
  }

  const pubCount = dbState.questions.filter(
    (q) => q.subjectId === subject.id && q.status === 'published'
  ).length;
  subject.verificationStatus =
    subject.isActive && pubCount > 0
      ? 'active_bank'
      : subject.syllabusVerified
        ? 'verified_syllabus'
        : 'pending_review';
  subject.updatedAt = new Date().toISOString();

  recordAuditLog({
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: 'UPDATE_SUBJECT',
    targetCollection: 'subjects',
    targetId: subject.id,
    summary: `Updated subject ${subject.name} (${subject.code}) active=${subject.isActive}`,
  });
  persistState();
  return { subject };
}

export function updateTopicInStore(params: {
  topicId: string;
  name?: string;
  subtopics?: string[];
  isActive?: boolean;
  actorEmail: string;
  actorRole: AdminRole;
}): { error: string } | { topic: Topic } {
  const topic = dbState.topics.find((t) => t.id === params.topicId);
  if (!topic) return { error: 'Topic not found.' };

  if (params.name !== undefined) {
    const clean = sanitizeTopicNameForSubject(topic.subjectId, params.name).trim().slice(0, 140);
    if (!clean) return { error: 'Topic name cannot be empty.' };
    topic.name = clean;
  }
  if (Array.isArray(params.subtopics)) {
    topic.subtopics = [...new Set(params.subtopics.map((s) => String(s).trim()).filter(Boolean))].slice(0, 40);
  }
  if (typeof params.isActive === 'boolean') {
    topic.isActive = params.isActive;
  }
  topic.updatedAt = new Date().toISOString();

  recordAuditLog({
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: 'UPDATE_TOPIC',
    targetCollection: 'topics',
    targetId: topic.id,
    summary: `Updated topic "${topic.name}" (${topic.subtopics?.length ?? 0} subtopics)`,
  });
  persistState();
  return { topic };
}

export function getDuplicatePairsReport(subjectId?: string): DuplicatePair[] {
  const scope = subjectId && subjectId !== 'all' ? subjectId : undefined;
  return detectDuplicateQuestions(dbState.questions, { subjectId: scope, maxPairs: 250 });
}

export function updateQuestionWorkflowStatus(params: {
  questionId: string;
  nextStatus: QuestionStatus;
  validationChecks?: QuestionValidationChecks;
  actorEmail: string;
  actorRole: AdminRole;
}): { error: string } | { question: QuestionFull } {
  const q = dbState.questions.find((item) => item.id === params.questionId);
  if (!q) return { error: 'Question not found.' };

  const allowed: QuestionStatus[] = ['draft', 'validation', 'approved', 'published', 'archived'];
  if (!allowed.includes(params.nextStatus)) {
    return { error: 'Invalid workflow status.' };
  }

  // AI-generated questions cannot jump straight from draft to published without review
  if (q.sourceType === 'ai_generated' && q.status === 'draft' && params.nextStatus === 'published') {
    return {
      error:
        'AI-generated drafts must pass Validation and Approval before publishing. Move to Validation first.',
    };
  }

  if (params.validationChecks) {
    q.validationChecks = {
      ...q.validationChecks,
      ...params.validationChecks,
      checkedBy: params.actorEmail,
      checkedAt: new Date().toISOString(),
    };
  }

  const prevStatus = q.status;
  q.status = params.nextStatus;
  q.updatedAt = new Date().toISOString();

  recordAuditLog({
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: 'QUESTION_WORKFLOW_TRANSITION',
    targetCollection: 'questions',
    targetId: q.id,
    summary: `Moved question ${q.id} from ${prevStatus} to ${params.nextStatus}`,
  });
  persistState();
  return { question: q };
}

export function addReferenceChunkToBook(params: {
  bookId: string;
  label: string;
  chapter?: string;
  pageRange?: string;
  content: string;
  subjectIdCheck?: string;
  actorEmail: string;
  actorRole: AdminRole;
}): { error: string } | { book: ReferenceBook; chunk: ReferenceChunk } {
  const book = dbState.referenceBooks.find((b) => b.id === params.bookId);
  if (!book) return { error: 'Reference book not found.' };

  if (params.subjectIdCheck && params.subjectIdCheck !== book.subjectId) {
    return {
      error: `"${book.title}" is strictly locked to subject "${book.subjectId.toUpperCase()}" and cannot be used for "${params.subjectIdCheck.toUpperCase()}".`,
    };
  }

  const content = String(params.content || '').trim();
  if (content.length < 30) {
    return { error: 'Excerpt content must contain at least 30 characters.' };
  }
  if (Buffer.byteLength(content, 'utf8') > 512 * 1024) {
    return { error: 'Excerpt exceeds the 500 KB maximum upload size per chunk.' };
  }

  const nowIso = new Date().toISOString();
  const wordCount = content.split(/\s+/).filter(Boolean).length;
  const chunk: ReferenceChunk = {
    id: generateEntityId('chk'),
    label: String(params.label || 'Uploaded Excerpt').trim().slice(0, 120),
    chapter: params.chapter ? String(params.chapter).trim().slice(0, 80) : undefined,
    pageRange: params.pageRange ? String(params.pageRange).trim().slice(0, 60) : undefined,
    content,
    wordCount,
    uploadedBy: params.actorEmail,
    createdAt: nowIso,
  };

  book.chunks.push(chunk);
  book.status = 'ready';
  book.updatedAt = nowIso;

  recordAuditLog({
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: 'UPLOAD_REFERENCE_CHUNK',
    targetCollection: 'reference_books',
    targetId: book.id,
    summary: `Added excerpt "${chunk.label}" (${wordCount} words) to "${book.title}"`,
  });
  persistState();
  return { book, chunk };
}

export function deleteReferenceChunkFromBook(params: {
  bookId: string;
  chunkId: string;
  actorEmail: string;
  actorRole: AdminRole;
}): { error: string } | { book: ReferenceBook } {
  const book = dbState.referenceBooks.find((b) => b.id === params.bookId);
  if (!book) return { error: 'Reference book not found.' };
  const before = book.chunks.length;
  book.chunks = book.chunks.filter((c) => c.id !== params.chunkId);
  if (book.chunks.length === before) return { error: 'Chunk not found.' };
  book.status = book.chunks.length > 0 ? 'ready' : 'awaiting_upload';
  book.updatedAt = new Date().toISOString();

  recordAuditLog({
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: 'DELETE_REFERENCE_CHUNK',
    targetCollection: 'reference_books',
    targetId: book.id,
    summary: `Removed excerpt ${params.chunkId} from "${book.title}"`,
  });
  persistState();
  return { book };
}

export function createReferenceBookInStore(params: {
  title: string;
  author: string;
  subjectId: string;
  academicSession?: string;
  notes?: string;
  actorEmail: string;
  actorRole: AdminRole;
}): { error: string } | { book: ReferenceBook } {
  const title = String(params.title || '').trim().slice(0, 180);
  const author = String(params.author || '').trim().slice(0, 120);
  if (!title || !author) return { error: 'Book title and author are required.' };
  // Reading-comprehension reference books are locked strictly to Use of English (eng)
  const subject = dbState.subjects.find((s) => s.id === 'eng') ?? {
    id: 'eng',
    code: 'ENG',
    name: 'Use of English',
  };
  const nowIso = new Date().toISOString();
  const baseId = sanitizeSlugId(title, 'book');
  let id = baseId;
  let suffix = 2;
  while (dbState.referenceBooks.some((b) => b.id === id)) {
    id = `${baseId.slice(0, 118)}_${suffix++}`;
  }
  const book: ReferenceBook = {
    id,
    title,
    author,
    subjectId: subject.id,
    academicSession: String(params.academicSession || '2026/2027').trim().slice(0, 30),
    status: 'awaiting_upload',
    notes: params.notes ? String(params.notes).trim().slice(0, 400) : undefined,
    chunks: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  dbState.referenceBooks.push(book);
  recordAuditLog({
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: 'CREATE_REFERENCE_BOOK',
    targetCollection: 'reference_books',
    targetId: book.id,
    summary: `Registered reference book "${book.title}" for ${subject.code}`,
  });
  persistState();
  return { book };
}

export function deleteReferenceBookFromStore(params: {
  bookId: string;
  actorEmail: string;
  actorRole: AdminRole;
}): { error: string } | { deleted: true; bookId: string } {
  const idx = dbState.referenceBooks.findIndex((b) => b.id === params.bookId);
  if (idx === -1) return { error: 'Reference book not found.' };
  const [removed] = dbState.referenceBooks.splice(idx, 1);
  recordAuditLog({
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: 'DELETE_REFERENCE_BOOK',
    targetCollection: 'reference_books',
    targetId: removed.id,
    summary: `Deleted reference book "${removed.title}"`,
  });
  persistState();
  return { deleted: true, bookId: removed.id };
}

export function saveAiDraftQuestionsToStore(params: {
  subjectId: string;
  topicId: string;
  sourceBookId?: string;
  sourceBookTitle?: string;
  drafts: {
    stem: string;
    optionA: string;
    optionB: string;
    optionC: string;
    optionD: string;
    correctOption: OptionLetter;
    explanation: string;
    difficulty: QuestionDifficulty;
    sourceReference: string;
  }[];
  actorEmail: string;
  actorRole: AdminRole;
}): { saved: QuestionFull[]; duplicateWarnings: DuplicatePair[] } {
  const nowIso = new Date().toISOString();
  const saved: QuestionFull[] = [];
  const duplicateWarnings: DuplicatePair[] = [];

  for (const draft of params.drafts) {
    const id = generateEntityId('q_ai');
    const matches = findDuplicatesForCandidate(
      {
        id,
        subjectId: params.subjectId,
        stem: draft.stem,
        optionA: draft.optionA,
        optionB: draft.optionB,
        optionC: draft.optionC,
        optionD: draft.optionD,
      },
      dbState.questions
    );
    if (matches.length > 0) {
      duplicateWarnings.push(...matches);
    }

    const q: QuestionFull = {
      id,
      subjectId: params.subjectId,
      topicId: params.topicId,
      stem: draft.stem,
      optionA: draft.optionA,
      optionB: draft.optionB,
      optionC: draft.optionC,
      optionD: draft.optionD,
      correctOption: draft.correctOption,
      explanation: draft.explanation,
      status: 'draft', // STRICT: AI-generated questions NEVER bypass draft review
      isDemo: false,
      difficulty: draft.difficulty,
      sourceType: 'ai_generated',
      sourceBookId: params.sourceBookId,
      sourceBookTitle: params.sourceBookTitle,
      sourceReference: draft.sourceReference,
      duplicateFlagIds: matches.map((m) => (m.questionAId === id ? m.questionBId : m.questionAId)),
      validationChecks: {
        syllabusAligned: false,
        singleCorrectAnswer: false,
        clearWording: false,
        noFabricatedReference: false,
      },
      createdBy: params.actorEmail,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    dbState.questions.unshift(q);
    saved.push(q);
  }

  recordAuditLog({
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: 'AI_GENERATE_DRAFTS',
    targetCollection: 'questions',
    targetId: saved[0]?.id ?? 'ai_batch',
    summary: `Generated ${saved.length} AI draft question(s) for ${params.subjectId} (${duplicateWarnings.length} similarity flag(s))`,
  });
  persistState();
  return { saved, duplicateWarnings };
}

export function getExposureAnalyticsSummary() {
  const stats = Object.values(dbState.questionStatsById);
  const totalExposures = stats.reduce((acc, s) => acc + s.exposures, 0);
  const uniqueQuestionsExposed = stats.length;
  const publishedCount = dbState.questions.filter((q) => q.status === 'published').length;
  const totalTrackedGuests = Object.keys(dbState.questionExposureByGuest).length;
  const activeAttempts = Object.values(dbState.attempts).filter(
    (a) => a.status === 'in_progress' && a.expiresAtMs > Date.now()
  ).length;
  const rotatedAttempts = Object.values(dbState.attempts).filter((a) => a.subjectOrderRotated).length;
  const validationQueueCount = dbState.questions.filter((q) => q.status === 'validation').length;
  const duplicateCount = detectDuplicateQuestions(dbState.questions, { maxPairs: 250 }).length;

  return {
    totalExposures,
    uniqueQuestionsExposed,
    publishedCount,
    totalTrackedGuests,
    activeAttempts,
    rotatedAttempts,
    validationQueueCount,
    duplicateCount,
    coveragePercent:
      publishedCount > 0 ? Math.round((uniqueQuestionsExposed / publishedCount) * 1000) / 10 : 0,
  };
}

export function upsertCombinationMetadataInStore(params: {
  departmentId: string;
  guidanceType?: CombinationGuidanceType;
  verificationStatus?: CombinationVerificationStatus;
  verificationSource?: string;
  verificationDate?: string;
  academicSession?: string;
  alternativeSubjectIds?: string[];
  optionalCount?: number;
}) {
  const comb = dbState.combinations.find((c) => c.departmentId === params.departmentId);
  if (!comb) return null;
  if (params.guidanceType === 'general' || params.guidanceType === 'institution_varies') {
    comb.guidanceType = params.guidanceType;
  }
  if (
    params.verificationStatus === 'verified' ||
    params.verificationStatus === 'varies_by_institution' ||
    params.verificationStatus === 'draft'
  ) {
    comb.verificationStatus = params.verificationStatus;
  }
  if (typeof params.verificationSource === 'string') {
    comb.verificationSource = params.verificationSource.trim().slice(0, 160);
  }
  if (typeof params.verificationDate === 'string') {
    comb.verificationDate = params.verificationDate.trim().slice(0, 32);
  }
  if (typeof params.academicSession === 'string') {
    comb.academicSession = params.academicSession.trim().slice(0, 32);
  }
  if (Array.isArray(params.alternativeSubjectIds)) {
    comb.alternativeSubjectIds = [...new Set(params.alternativeSubjectIds.filter(Boolean))].slice(0, 10);
  }
  if (typeof params.optionalCount === 'number' && Number.isFinite(params.optionalCount)) {
    comb.optionalCount = Math.max(0, Math.min(3, Math.round(params.optionalCount)));
  }
  comb.updatedAt = new Date().toISOString();
  persistState();
  return comb;
}

export function addDirectMessageInStore(params: {
  senderName: string;
  senderContact?: string;
  message: string;
}): DirectMessageRecord {
  const record: DirectMessageRecord = {
    id: generateEntityId('msg'),
    senderName: params.senderName.trim().slice(0, 80) || 'Anonymous Student',
    senderContact: params.senderContact ? params.senderContact.trim().slice(0, 120) : '',
    message: params.message.trim().slice(0, 280),
    status: 'unread',
    createdAt: new Date().toISOString(),
  };
  dbState.directMessages = [record, ...dbState.directMessages].slice(0, 500);
  persistState();
  return record;
}

export function listDirectMessagesInStore(): DirectMessageRecord[] {
  return [...dbState.directMessages].sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || ''),
  );
}

export function updateDirectMessageStatusInStore(
  messageId: string,
  status: DirectMessageStatus,
): DirectMessageRecord | null {
  const target = dbState.directMessages.find((m) => m.id === messageId);
  if (!target) return null;
  target.status = status;
  persistState();
  return target;
}

export function deleteDirectMessageFromStore(messageId: string): boolean {
  const before = dbState.directMessages.length;
  dbState.directMessages = dbState.directMessages.filter((m) => m.id !== messageId);
  if (dbState.directMessages.length === before) return false;
  persistState();
  return true;
}

export function clearPracticeDataInStore(): {
  clearedGuests: number;
  clearedAttempts: number;
  clearedResults: number;
  clearedAuditLogs: number;
} {
  const clearedGuests = Object.keys(dbState.guestsByTokenHash).length;
  const clearedAttempts = Object.keys(dbState.attempts).length;
  const clearedResults = Object.keys(dbState.results).length;
  const clearedAuditLogs = dbState.auditLogs.length;

  dbState.guestsByTokenHash = {};
  dbState.attempts = {};
  dbState.results = {};
  dbState.questionExposureByGuest = {};
  dbState.questionStatsById = {};
  dbState.auditLogs = [];
  persistState();

  return { clearedGuests, clearedAttempts, clearedResults, clearedAuditLogs };
}

export function clearAuditLogsInStore(): { clearedAuditLogs: number } {
  const clearedAuditLogs = dbState.auditLogs.length;
  dbState.auditLogs = [];
  persistState();
  return { clearedAuditLogs };
}
