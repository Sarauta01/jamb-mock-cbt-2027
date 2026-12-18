import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_EXAM_CONFIG,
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
  CsvImportMode,
  CsvStatusOverride,
  Department,
  DepartmentSubjectCombination,
  ExamQuestionClient,
  ExaminationConfig,
  ExaminationResult,
  QuestionFull,
  QuestionKey,
  QuestionPublic,
  QuestionStatus,
  Subject,
  SubmissionReason,
  SystemSettings,
  Topic,
} from '../src/types/cbt.ts';
import { normalizeStemForMatch, parseQuestionImportCsv } from '../src/utils/csv.ts';
import {
  buildExamPaper,
  computeRemainingSeconds,
  resolveCombinationSubjects,
  scoreExamAttempt,
} from '../src/utils/examLogic.ts';
import {
  isCopyrightHintChapterTopic,
  sanitizeSlugId,
  sanitizeTopicNameForSubject,
  stripLegacyDemoPrefix,
} from '../src/utils/validation.ts';

export const BOOTSTRAPPED_OWNER_EMAIL = 'tahirsanialhassan3@gmail.com';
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
  status: AttemptStatus;
  startedAtMs: number;
  expiresAtMs: number;
  submittedAtMs?: number;
  durationMinutes: number;
  totalQuestions: number;
  questions: ExamQuestionClient[];
  answers: Record<string, AttemptAnswerState>;
  resultId?: string;
}

export interface StoredGuestProfile {
  guestId: string;
  recoveryTokenHash: string;
  studentName: string;
  departmentId: string;
  departmentName: string;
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
  examination: ExaminationConfig;
  systemSettings: SystemSettings;
  guestsByTokenHash: Record<string, StoredGuestProfile>;
  attempts: Record<string, StoredAttempt>;
  results: Record<string, ExaminationResult>;
  auditLogs: AuditLogEntry[];
}

function createInitialState(): ServerDatabaseState {
  const nowIso = new Date().toISOString();
  return {
    administrators: {
      [BOOTSTRAPPED_OWNER_EMAIL]: {
        email: BOOTSTRAPPED_OWNER_EMAIL,
        displayName: 'Platform Super Administrator',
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
    examination: structuredClone(DEFAULT_EXAM_CONFIG),
    systemSettings: structuredClone(DEFAULT_SYSTEM_SETTINGS),
    guestsByTokenHash: {},
    attempts: {},
    results: {},
    auditLogs: [],
  };
}

let dbState: ServerDatabaseState = loadState();

function loadState(): ServerDatabaseState {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ServerDatabaseState>;
      const base = createInitialState();
      const rawTopics =
        Array.isArray(parsed.topics) && parsed.topics.length > 0 ? parsed.topics : base.topics;
      const cleanTopics = rawTopics.filter((t) => !isCopyrightHintChapterTopic(t.subjectId, t));
      const cleanTopicIds = new Set(cleanTopics.map((t) => t.id));
      for (const seedTopic of base.topics) {
        if (!cleanTopicIds.has(seedTopic.id)) {
          cleanTopics.push(seedTopic);
          cleanTopicIds.add(seedTopic.id);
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
      return {
        ...base,
        ...parsed,
        administrators: {
          ...base.administrators,
          ...(parsed.administrators ?? {}),
        },
        subjects: Array.isArray(parsed.subjects) && parsed.subjects.length > 0 ? parsed.subjects : base.subjects,
        topics: cleanTopics,
        departments: Array.isArray(parsed.departments) && parsed.departments.length > 0 ? parsed.departments : base.departments,
        combinations: Array.isArray(parsed.combinations) && parsed.combinations.length > 0 ? parsed.combinations : base.combinations,
        questions: cleanQuestions,
        examination: parsed.examination ?? base.examination,
        systemSettings: parsed.systemSettings ?? base.systemSettings,
        guestsByTokenHash: parsed.guestsByTokenHash ?? {},
        attempts: parsed.attempts ?? {},
        results: parsed.results ?? {},
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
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

export function createGuestSessionRecord(params: {
  studentName: string;
  departmentId: string;
}) {
  const dept = dbState.departments.find((d) => d.id === params.departmentId && d.isActive);
  if (!dept) {
    return { error: 'Selected department is not available.' as const };
  }
  const comb = dbState.combinations.find((c) => c.departmentId === dept.id && c.isActive);
  if (!comb) {
    return { error: 'Subject combination is not configured for this department.' as const };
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
    studentName: params.studentName,
    departmentId: dept.id,
    departmentName: dept.name,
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
    studentName: params.studentName,
    department: dept,
    subjects,
    combination: comb,
  };
}

export function startFullUtmeAttempt(params: {
  guestId: string;
  recoveryTokenHash: string;
  studentName: string;
  departmentId: string;
}) {
  if (!dbState.examination.isPublished) {
    return { error: 'The Full UTME Mock examination is currently paused by the administrator.' as const };
  }

  const dept = dbState.departments.find((d) => d.id === params.departmentId && d.isActive);
  const comb = dbState.combinations.find((c) => c.departmentId === params.departmentId && c.isActive);
  if (!dept || !comb) {
    return { error: 'Department or verified subject combination not found.' as const };
  }

  const orderedSubjects = resolveCombinationSubjects(comb, dbState.subjects);
  if (orderedSubjects.length !== 4) {
    return { error: 'Approved 4-subject combination is incomplete.' as const };
  }

  const attemptId = generateEntityId('att');
  const publicQuestions = dbState.questions
    .filter((q) => q.status === 'published')
    .map(stripQuestionKey);

  const { questions } = buildExamPaper(orderedSubjects, publicQuestions, dbState.examination, attemptId);
  if (questions.length === 0) {
    return { error: 'No published questions are available for this subject combination yet.' as const };
  }

  const startedAtMs = Date.now();
  const durationMinutes = dbState.examination.durationMinutes;
  const expiresAtMs = startedAtMs + durationMinutes * 60 * 1000;

  const attempt: StoredAttempt = {
    id: attemptId,
    guestId: params.guestId,
    recoveryTokenHash: params.recoveryTokenHash,
    studentName: params.studentName,
    departmentId: dept.id,
    departmentName: dept.name,
    examinationId: dbState.examination.id,
    examinationTitle: dbState.examination.title,
    subjectIds: orderedSubjects.map((s) => s.id),
    subjects: orderedSubjects,
    status: 'in_progress',
    startedAtMs,
    expiresAtMs,
    durationMinutes,
    totalQuestions: questions.length,
    questions,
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
    submissionReason: reason,
  });

  attempt.status = reason === 'time_expired' ? 'expired' : 'submitted';
  attempt.submittedAtMs = submittedAtMs;
  attempt.resultId = resultId;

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
    let topic = dbState.topics.find(
      (t) =>
        t.subjectId === subjectId &&
        (t.name.toLowerCase() === safeTopicName.toLowerCase() || t.id === safeTopicName),
    );
    if (!topic) {
      topic = {
        id: sanitizeSlugId(`${subjectId}_${safeTopicName}`, 'top'),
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
