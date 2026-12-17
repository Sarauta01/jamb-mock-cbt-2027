import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase.ts';
import {
  DEFAULT_EXAM_CONFIG,
  DEFAULT_SYSTEM_SETTINGS,
  SEED_COMBINATIONS,
  SEED_DEPARTMENTS,
  SEED_QUESTIONS,
  SEED_SUBJECTS,
  SEED_TOPICS,
} from '../data/demoSeed.ts';
import { parseQuestionImportCsv } from '../utils/csv.ts';
import {
  buildExamPaper,
  resolveCombinationSubjects,
  scoreExamAttempt,
  validateDepartmentCombination,
} from '../utils/examLogic.ts';
import {
  normalizeRecoveryCode,
  RECOVERY_CODE_PATTERN,
  sanitizeImageUrl,
  sanitizeSlugId,
  SUBJECT_CODE_PATTERN,
  validateQuestionInput,
  validateStudentName,
} from '../utils/validation.ts';
import {
  recoverGuestFromFirestore,
  syncAdminRecordToFirestore,
  syncAnswerToFirestore,
  syncAttemptStartToFirestore,
  syncAuditLogToFirestore,
  syncDepartmentToFirestore,
  syncExaminationToFirestore,
  syncGuestRecoveryToFirestore,
  syncQuestionToFirestore,
  syncResultToFirestore,
  syncSubjectToFirestore,
  syncSystemSettingsToFirestore,
} from './firestoreSync.ts';
import type {
  ActiveAttemptPayload,
  AdministratorRecord,
  AdminRole,
  AttemptAnswerState,
  AuditLogEntry,
  Department,
  DepartmentSubjectCombination,
  ExaminationConfig,
  ExaminationResult,
  GuestSessionResponse,
  OptionLetter,
  QuestionFull,
  QuestionKey,
  QuestionPublic,
  QuestionStatus,
  Subject,
  SystemSettings,
  Topic,
} from '../types/cbt.ts';

export const BOOTSTRAPPED_OWNER_EMAIL = 'tahirsanialhassan3@gmail.com';
const STATIC_ATTEMPTS_KEY = 'naijaprep_static_attempts_v1';
const STATIC_GUESTS_KEY = 'naijaprep_static_guests_v1';
const GUEST_HISTORY_KEY = 'naijaprep_guest_history_v1';

export interface CatalogResponse {
  subjects: Subject[];
  departments: Department[];
  combinations: DepartmentSubjectCombination[];
  examination: ExaminationConfig;
  systemSettings: SystemSettings;
  publishedCountsBySubject: Record<string, number>;
}

export interface AdminOverviewData {
  admin: { uid: string; email: string; role: AdminRole; displayName: string };
  stats: {
    totalAttempts: number;
    submittedResults: number;
    totalGuestStudents: number;
    activeDepartments: number;
    activeSubjects: number;
    questionStats: {
      total: number;
      published: number;
      approved: number;
      draft: number;
      archived: number;
      demo: number;
      custom: number;
    };
  };
  recentResults: ExaminationResult[];
  subjects: Subject[];
  topics: Topic[];
  departments: Department[];
  combinations: DepartmentSubjectCombination[];
  questions: QuestionFull[];
  examination: ExaminationConfig;
  systemSettings: SystemSettings;
  administrators: AdministratorRecord[];
  auditLogs: AuditLogEntry[];
}

interface StoredStaticAttempt extends ActiveAttemptPayload {
  result?: ExaminationResult;
}

interface StoredStaticGuest {
  guestId: string;
  recoveryTokenHash: string;
  studentName: string;
  departmentId: string;
  departmentName: string;
  resultIds: string[];
}

let cachedHasBackend: boolean | null = null;
let backendProbePromise: Promise<boolean> | null = null;

export async function isBackendAvailable(): Promise<boolean> {
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) {
    cachedHasBackend = false;
    return false;
  }
  if (cachedHasBackend !== null) return cachedHasBackend;
  if (backendProbePromise) return backendProbePromise;

  backendProbePromise = (async () => {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 3000);
      const res = await fetch('/api/time', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        cachedHasBackend = false;
        return false;
      }
      const data = (await res.json()) as { serverNowMs?: number };
      cachedHasBackend = typeof data.serverNowMs === 'number';
      return cachedHasBackend;
    } catch {
      cachedHasBackend = false;
      return false;
    } finally {
      backendProbePromise = null;
    }
  })();

  return backendProbePromise;
}

function randomCodeSegment(len = 4): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

function generateRecoveryCodeClient(): string {
  return `JMB-${randomCodeSegment(4)}-${randomCodeSegment(4)}-${randomCodeSegment(4)}`;
}

function generateIdClient(prefix: string): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${hex}`;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues
  }
}

function mergeById<T extends { id: string }>(base: T[], overrides: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of base) map.set(item.id, item);
  for (const item of overrides) map.set(item.id, item);
  return Array.from(map.values());
}

function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

async function loadStaticCatalogFromFirestoreAndSeed(): Promise<{
  subjects: Subject[];
  departments: Department[];
  combinations: DepartmentSubjectCombination[];
  questionsPublic: QuestionPublic[];
  examination: ExaminationConfig;
  systemSettings: SystemSettings;
}> {
  let fsSubjects: Subject[] = [];
  let fsDepartments: Department[] = [];
  let fsCombinations: DepartmentSubjectCombination[] = [];
  let fsQuestions: QuestionPublic[] = [];
  let fsExam: ExaminationConfig | null = null;
  let fsSettings: SystemSettings | null = null;

  try {
    const [subSnap, deptSnap, combSnap, qSnap, examSnap, setSnap] = await Promise.all([
      getDocs(query(collection(db, 'subjects'), where('isActive', '==', true))).catch(() => null),
      getDocs(query(collection(db, 'departments'), where('isActive', '==', true))).catch(() => null),
      getDocs(query(collection(db, 'department_subject_combinations'), where('isActive', '==', true))).catch(() => null),
      getDocs(query(collection(db, 'questions'), where('status', '==', 'published'))).catch(() => null),
      getDocs(query(collection(db, 'examinations'), where('isPublished', '==', true))).catch(() => null),
      getDoc(doc(db, 'system_settings', 'global')).catch(() => null),
    ]);

    if (subSnap) {
      fsSubjects = subSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          code: String(data.code || ''),
          name: String(data.name || ''),
          isCompulsory: Boolean(data.isCompulsory),
          isActive: Boolean(data.isActive),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
    }
    if (deptSnap) {
      fsDepartments = deptSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          name: String(data.name || ''),
          faculty: String(data.faculty || ''),
          ibassReference: String(data.ibassReference || ''),
          isActive: Boolean(data.isActive),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
    }
    if (combSnap) {
      fsCombinations = combSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          departmentId: String(data.departmentId || ''),
          compulsorySubjectId: String(data.compulsorySubjectId || 'eng'),
          subjectIds: Array.isArray(data.subjectIds) ? (data.subjectIds as string[]) : [],
          notes: data.notes ? String(data.notes) : '',
          isActive: Boolean(data.isActive),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
    }
    if (qSnap) {
      fsQuestions = qSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          subjectId: String(data.subjectId || ''),
          topicId: String(data.topicId || ''),
          stem: String(data.stem || ''),
          optionA: String(data.optionA || ''),
          optionB: String(data.optionB || ''),
          optionC: String(data.optionC || ''),
          optionD: String(data.optionD || ''),
          imageUrl: data.imageUrl ? String(data.imageUrl) : '',
          status: (data.status as QuestionStatus) || 'published',
          isDemo: Boolean(data.isDemo),
          createdBy: data.createdBy ? String(data.createdBy) : 'admin',
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
    }
    if (examSnap && !examSnap.empty) {
      const d = examSnap.docs[0].data();
      fsExam = {
        id: String(d.id || examSnap.docs[0].id),
        title: String(d.title || DEFAULT_EXAM_CONFIG.title),
        mode: 'FULL_UTME_MOCK',
        durationMinutes: Number(d.durationMinutes || DEFAULT_EXAM_CONFIG.durationMinutes),
        englishQuestionCount: Number(d.englishQuestionCount || DEFAULT_EXAM_CONFIG.englishQuestionCount),
        otherSubjectQuestionCount: Number(d.otherSubjectQuestionCount || DEFAULT_EXAM_CONFIG.otherSubjectQuestionCount),
        totalQuestions: Number(d.totalQuestions || DEFAULT_EXAM_CONFIG.totalQuestions),
        isPublished: Boolean(d.isPublished),
        updatedAt: toIsoString(d.updatedAt),
      };
    }
    if (setSnap && setSnap.exists()) {
      const d = setSnap.data();
      fsSettings = {
        id: String(d.id || 'global'),
        platformName: String(d.platformName || DEFAULT_SYSTEM_SETTINGS.platformName),
        examYear: Number(d.examYear || DEFAULT_SYSTEM_SETTINGS.examYear),
        retentionDays: Number(d.retentionDays || DEFAULT_SYSTEM_SETTINGS.retentionDays),
        isPublic: Boolean(d.isPublic),
        updatedAt: toIsoString(d.updatedAt),
      };
    }
  } catch {
    // Offline or Firestore unreachable: bundled demo seed remains active
  }

  const seedPublic: QuestionPublic[] = SEED_QUESTIONS.map(
    ({ correctOption: _co, explanation: _exp, ...rest }) => rest,
  );

  return {
    subjects: mergeById(SEED_SUBJECTS, fsSubjects),
    departments: mergeById(SEED_DEPARTMENTS, fsDepartments),
    combinations: mergeById(SEED_COMBINATIONS, fsCombinations),
    questionsPublic: mergeById(seedPublic, fsQuestions),
    examination: fsExam ?? DEFAULT_EXAM_CONFIG,
    systemSettings: fsSettings ?? DEFAULT_SYSTEM_SETTINGS,
  };
}

function buildStaticQuestionKeyMap(extraKeys: Record<string, QuestionKey> = {}): Record<string, QuestionKey> {
  const keys: Record<string, QuestionKey> = {};
  for (const q of SEED_QUESTIONS) {
    keys[q.id] = {
      questionId: q.id,
      correctOption: q.correctOption,
      explanation: q.explanation,
      updatedAt: q.updatedAt,
    };
  }
  return { ...keys, ...extraKeys };
}

// ------------------------------------------------------------------
// Public & Student APIs (Dual Mode: Express Backend or GitHub Pages Static + Firestore)
// ------------------------------------------------------------------

export async function fetchCatalogData(): Promise<CatalogResponse> {
  if (await isBackendAvailable()) {
    const res = await fetch('/api/catalog');
    if (!res.ok) throw new Error('Failed to load examination catalog.');
    return (await res.json()) as CatalogResponse;
  }

  const loaded = await loadStaticCatalogFromFirestoreAndSeed();
  const publishedCountsBySubject: Record<string, number> = {};
  for (const q of loaded.questionsPublic) {
    if (q.status === 'published') {
      publishedCountsBySubject[q.subjectId] = (publishedCountsBySubject[q.subjectId] ?? 0) + 1;
    }
  }
  return {
    subjects: loaded.subjects.filter((s) => s.isActive),
    departments: loaded.departments.filter((d) => d.isActive),
    combinations: loaded.combinations.filter((c) => c.isActive),
    examination: loaded.examination,
    systemSettings: loaded.systemSettings,
    publishedCountsBySubject,
  };
}

export async function createGuestSessionData(params: {
  studentName: string;
  departmentId: string;
}): Promise<GuestSessionResponse> {
  if (await isBackendAvailable()) {
    const res = await fetch('/api/guest/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not create guest session.');
    const session = data as GuestSessionResponse;
    void syncGuestRecoveryToFirestore(session).catch(() => undefined);
    return session;
  }

  const nameCheck = validateStudentName(params.studentName);
  if (!nameCheck.valid) {
    throw new Error(nameCheck.error || 'Please enter a valid name or nickname (2-80 characters).');
  }
  const cleanedName = nameCheck.cleaned;
  const catalog = await loadStaticCatalogFromFirestoreAndSeed();
  const dept = catalog.departments.find((d) => d.id === params.departmentId && d.isActive);
  if (!dept) {
    throw new Error('Selected department is unavailable.');
  }
  const comb = catalog.combinations.find((c) => c.departmentId === dept.id && c.isActive);
  if (!comb) {
    throw new Error('No verified subject combination configured for this department.');
  }
  const subjects = resolveCombinationSubjects(comb, catalog.subjects);
  if (subjects.length !== 4) {
    throw new Error('Department subject combination is incomplete.');
  }

  const guestId = generateIdClient('gst');
  const recoveryCode = generateRecoveryCodeClient();
  const recoveryTokenHash = await sha256Hex(recoveryCode);

  const guests = readJsonStorage<Record<string, StoredStaticGuest>>(STATIC_GUESTS_KEY, {});
  guests[recoveryTokenHash] = {
    guestId,
    recoveryTokenHash,
    studentName: cleanedName,
    departmentId: dept.id,
    departmentName: dept.name,
    resultIds: [],
  };
  writeJsonStorage(STATIC_GUESTS_KEY, guests);

  const session: GuestSessionResponse = {
    guestId,
    guestSessionToken: recoveryTokenHash,
    recoveryCode,
    recoveryTokenHash,
    studentName: cleanedName,
    department: dept,
    subjects,
    combination: comb,
  };
  void syncGuestRecoveryToFirestore(session).catch(() => undefined);
  return session;
}

export async function startExamSessionData(session: GuestSessionResponse): Promise<ActiveAttemptPayload> {
  if (await isBackendAvailable()) {
    const res = await fetch('/api/exam/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guestSessionToken: session.guestSessionToken,
        departmentId: session.department.id,
        studentName: session.studentName,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not start examination.');
    const attempt = data as ActiveAttemptPayload;
    void syncAttemptStartToFirestore(attempt).catch(() => undefined);
    return attempt;
  }

  const catalog = await loadStaticCatalogFromFirestoreAndSeed();
  if (!catalog.examination.isPublished) {
    throw new Error('The Full UTME Mock examination is currently paused.');
  }

  const attemptId = generateIdClient('att_static');
  const { questions } = buildExamPaper(
    session.subjects,
    catalog.questionsPublic,
    catalog.examination,
    attemptId,
  );
  if (questions.length < 4) {
    throw new Error('Not enough published questions are available yet.');
  }

  const now = Date.now();
  const expiresAtMs = now + catalog.examination.durationMinutes * 60 * 1000;
  const attempt: StoredStaticAttempt = {
    attemptId,
    attemptToken: session.recoveryTokenHash,
    guestId: session.guestId,
    recoveryTokenHash: session.recoveryTokenHash,
    studentName: session.studentName,
    departmentId: session.department.id,
    departmentName: session.department.name,
    examinationId: catalog.examination.id,
    examinationTitle: catalog.examination.title,
    subjects: session.subjects,
    startedAtMs: now,
    expiresAtMs,
    serverNowMs: now,
    durationMinutes: catalog.examination.durationMinutes,
    totalQuestions: questions.length,
    status: 'in_progress',
    questions,
    answers: {},
  };

  const attempts = readJsonStorage<Record<string, StoredStaticAttempt>>(STATIC_ATTEMPTS_KEY, {});
  attempts[attemptId] = attempt;
  writeJsonStorage(STATIC_ATTEMPTS_KEY, attempts);
  void syncAttemptStartToFirestore(attempt).catch(() => undefined);
  return attempt;
}

export async function getAttemptStatusData(
  attemptId: string,
  attemptToken: string,
): Promise<{ attempt?: ActiveAttemptPayload; result?: ExaminationResult } | null> {
  if (await isBackendAvailable()) {
    const res = await fetch(`/api/exam/attempt/${encodeURIComponent(attemptId)}`, {
      headers: { 'x-attempt-token': attemptToken },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.result) return { result: data.result as ExaminationResult };
    if (data.attemptId && data.status === 'in_progress') {
      return { attempt: data as ActiveAttemptPayload };
    }
    return null;
  }

  const attempts = readJsonStorage<Record<string, StoredStaticAttempt>>(STATIC_ATTEMPTS_KEY, {});
  const attempt = attempts[attemptId];
  if (!attempt || attempt.attemptToken !== attemptToken) return null;
  if (attempt.result) return { result: attempt.result };
  if (Date.now() >= attempt.expiresAtMs) {
    const result = await submitExamSessionData({ attemptId, attemptToken, reason: 'time_expired' });
    return { result };
  }
  return { attempt: { ...attempt, serverNowMs: Date.now() } };
}

export async function fetchServerTimeMs(): Promise<number | null> {
  if (await isBackendAvailable()) {
    const res = await fetch('/api/time');
    if (res.ok) {
      const data = (await res.json()) as { serverNowMs: number };
      return data.serverNowMs;
    }
    return null;
  }
  return Date.now();
}

export async function saveExamAnswersData(params: {
  attemptId: string;
  attemptToken: string;
  updates: AttemptAnswerState[];
}): Promise<{ expired?: boolean; result?: ExaminationResult; serverNowMs: number }> {
  if (await isBackendAvailable()) {
    const res = await fetch('/api/exam/answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (res.status === 409 && data.expired && data.result) {
      return { expired: true, result: data.result as ExaminationResult, serverNowMs: Date.now() };
    }
    if (!res.ok) throw new Error(data.error || 'Failed to save answers to server.');
    for (const item of params.updates) {
      void syncAnswerToFirestore(params.attemptId, item).catch(() => undefined);
    }
    return { serverNowMs: typeof data.serverNowMs === 'number' ? data.serverNowMs : Date.now() };
  }

  const attempts = readJsonStorage<Record<string, StoredStaticAttempt>>(STATIC_ATTEMPTS_KEY, {});
  const attempt = attempts[params.attemptId];
  if (!attempt || attempt.attemptToken !== params.attemptToken) {
    throw new Error('Examination session could not be verified.');
  }
  if (attempt.result) {
    return { expired: true, result: attempt.result, serverNowMs: Date.now() };
  }
  if (Date.now() >= attempt.expiresAtMs) {
    const result = await submitExamSessionData({
      attemptId: params.attemptId,
      attemptToken: params.attemptToken,
      reason: 'time_expired',
    });
    return { expired: true, result, serverNowMs: Date.now() };
  }

  const nextAnswers = { ...attempt.answers };
  for (const item of params.updates) {
    nextAnswers[item.questionId] = item;
    void syncAnswerToFirestore(params.attemptId, item).catch(() => undefined);
  }
  attempt.answers = nextAnswers;
  attempts[params.attemptId] = attempt;
  writeJsonStorage(STATIC_ATTEMPTS_KEY, attempts);
  return { serverNowMs: Date.now() };
}

export async function submitExamSessionData(params: {
  attemptId: string;
  attemptToken: string;
  reason: 'manual' | 'time_expired';
}): Promise<ExaminationResult> {
  if (await isBackendAvailable()) {
    const res = await fetch('/api/exam/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok || !data.result) {
      throw new Error(data.error || 'Could not submit examination.');
    }
    return data.result as ExaminationResult;
  }

  const attempts = readJsonStorage<Record<string, StoredStaticAttempt>>(STATIC_ATTEMPTS_KEY, {});
  const attempt = attempts[params.attemptId];
  if (!attempt || attempt.attemptToken !== params.attemptToken) {
    throw new Error('Examination attempt could not be located.');
  }
  if (attempt.result) return attempt.result;

  const submittedAtMs = Math.min(Date.now(), attempt.expiresAtMs);
  const resultId = generateIdClient('res_static');
  const keys = buildStaticQuestionKeyMap();

  const result = scoreExamAttempt({
    resultId,
    attemptId: attempt.attemptId,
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
    questionKeys: keys,
    submissionReason: params.reason,
  });

  attempt.status = params.reason === 'time_expired' ? 'expired' : 'submitted';
  attempt.result = result;
  attempts[params.attemptId] = attempt;
  writeJsonStorage(STATIC_ATTEMPTS_KEY, attempts);

  const guests = readJsonStorage<Record<string, StoredStaticGuest>>(STATIC_GUESTS_KEY, {});
  if (guests[attempt.recoveryTokenHash]) {
    guests[attempt.recoveryTokenHash].resultIds = [
      result.id,
      ...guests[attempt.recoveryTokenHash].resultIds,
    ].slice(0, 50);
    writeJsonStorage(STATIC_GUESTS_KEY, guests);
  }

  void syncResultToFirestore(result).catch(() => undefined);
  return result;
}

export async function recoverGuestHistoryData(rawRecoveryCode: string): Promise<{
  studentName: string;
  departmentId: string;
  departmentName: string;
  guestId: string;
  results: ExaminationResult[];
}> {
  const normalized = normalizeRecoveryCode(rawRecoveryCode);
  if (!RECOVERY_CODE_PATTERN.test(normalized)) {
    throw new Error('Please enter a valid recovery code (format: JMB-XXXX-XXXX-XXXX).');
  }

  if (await isBackendAvailable()) {
    const res = await fetch('/api/guest/recover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recoveryCode: normalized }),
    });
    if (res.ok) {
      return (await res.json()) as {
        studentName: string;
        departmentId: string;
        departmentName: string;
        guestId: string;
        results: ExaminationResult[];
      };
    }
  }

  const hash = await sha256Hex(normalized);
  const firestoreRecord = await recoverGuestFromFirestore(hash);
  if (firestoreRecord) {
    return firestoreRecord;
  }

  const guests = readJsonStorage<Record<string, StoredStaticGuest>>(STATIC_GUESTS_KEY, {});
  const localGuest = guests[hash];
  if (localGuest) {
    const allHistory = readJsonStorage<ExaminationResult[]>(GUEST_HISTORY_KEY, []);
    const matched = allHistory.filter((r) => r.recoveryTokenHash === hash);
    return {
      guestId: localGuest.guestId,
      studentName: localGuest.studentName,
      departmentId: localGuest.departmentId,
      departmentName: localGuest.departmentName,
      results: matched,
    };
  }

  throw new Error('No practice history found for that recovery code.');
}

// ------------------------------------------------------------------
// Administrator APIs (Dual Mode: Express Admin API or Direct Firestore Admin Mode)
// ------------------------------------------------------------------

async function verifyStaticAdmin(): Promise<{
  uid: string;
  email: string;
  role: AdminRole;
  displayName: string;
}> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Please sign in with your Google administrator account.');
  }
  const email = user.email.toLowerCase();
  if (email === BOOTSTRAPPED_OWNER_EMAIL) {
    return {
      uid: user.uid,
      email,
      role: 'super_admin',
      displayName: user.displayName || 'Platform Owner',
    };
  }

  const byEmail = await getDoc(doc(db, 'administrators', email)).catch(() => null);
  const byUid = byEmail?.exists() ? byEmail : await getDoc(doc(db, 'administrators', user.uid)).catch(() => null);
  if (byUid && byUid.exists()) {
    const data = byUid.data();
    if (data.isActive) {
      return {
        uid: user.uid,
        email,
        role: (data.role as AdminRole) || 'content_manager',
        displayName: String(data.displayName || user.displayName || email),
      };
    }
  }
  throw new Error('Your Google account is not authorized as an administrator.');
}

async function adminFetchServer(token: string, url: string, options: RequestInit = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Administrator request failed.');
  return json;
}

export async function loadAdminOverviewData(token: string): Promise<AdminOverviewData> {
  if (await isBackendAvailable()) {
    return (await adminFetchServer(token, '/api/admin/overview')) as AdminOverviewData;
  }

  const admin = await verifyStaticAdmin();
  const [
    subSnap,
    topSnap,
    deptSnap,
    combSnap,
    qSnap,
    qkSnap,
    examSnap,
    resSnap,
    attSnap,
    admSnap,
    logSnap,
    setSnap,
  ] = await Promise.all([
    getDocs(collection(db, 'subjects')).catch(() => null),
    getDocs(collection(db, 'topics')).catch(() => null),
    getDocs(collection(db, 'departments')).catch(() => null),
    getDocs(collection(db, 'department_subject_combinations')).catch(() => null),
    getDocs(collection(db, 'questions')).catch(() => null),
    getDocs(collection(db, 'question_keys')).catch(() => null),
    getDocs(collection(db, 'examinations')).catch(() => null),
    getDocs(collection(db, 'examination_results')).catch(() => null),
    getDocs(collection(db, 'examination_attempts')).catch(() => null),
    getDocs(collection(db, 'administrators')).catch(() => null),
    getDocs(collection(db, 'audit_logs')).catch(() => null),
    getDoc(doc(db, 'system_settings', 'global')).catch(() => null),
  ]);

  const subjects = mergeById(
    SEED_SUBJECTS,
    subSnap ? subSnap.docs.map((d) => ({ ...(d.data() as Subject), id: String(d.data().id || d.id) })) : [],
  );
  const topics = mergeById(
    SEED_TOPICS,
    topSnap ? topSnap.docs.map((d) => ({ ...(d.data() as Topic), id: String(d.data().id || d.id) })) : [],
  );
  const departments = mergeById(
    SEED_DEPARTMENTS,
    deptSnap ? deptSnap.docs.map((d) => ({ ...(d.data() as Department), id: String(d.data().id || d.id) })) : [],
  );
  const combinations = mergeById(
    SEED_COMBINATIONS,
    combSnap
      ? combSnap.docs.map((d) => ({
          ...(d.data() as DepartmentSubjectCombination),
          id: String(d.data().id || d.id),
        }))
      : [],
  );

  const keyMap = new Map<string, QuestionKey>();
  if (qkSnap) {
    for (const d of qkSnap.docs) {
      const kd = d.data() as QuestionKey;
      keyMap.set(kd.questionId || d.id, kd);
    }
  }

  const fsFullQuestions: QuestionFull[] = qSnap
    ? qSnap.docs.map((d) => {
        const qd = d.data() as QuestionPublic;
        const id = String(qd.id || d.id);
        const k = keyMap.get(id);
        return {
          ...qd,
          id,
          correctOption: k?.correctOption ?? 'A',
          explanation: k?.explanation ?? '',
        };
      })
    : [];

  const questions = mergeById(SEED_QUESTIONS, fsFullQuestions);
  const examination =
    examSnap && !examSnap.empty
      ? { ...(examSnap.docs[0].data() as ExaminationConfig), id: String(examSnap.docs[0].data().id || examSnap.docs[0].id) }
      : DEFAULT_EXAM_CONFIG;

  const systemSettings =
    setSnap && setSnap.exists()
      ? { ...(setSnap.data() as SystemSettings), id: 'global' }
      : DEFAULT_SYSTEM_SETTINGS;

  const recentResults: ExaminationResult[] = resSnap
    ? resSnap.docs
        .map((d) => d.data() as ExaminationResult)
        .sort((a, b) => (b.examDateIso || '').localeCompare(a.examDateIso || ''))
    : [];

  const ownerAdmin: AdministratorRecord = {
    email: BOOTSTRAPPED_OWNER_EMAIL,
    displayName: 'Platform Owner',
    role: 'super_admin',
    isActive: true,
  };
  const fsAdmins: AdministratorRecord[] = admSnap
    ? admSnap.docs.map((d) => d.data() as AdministratorRecord)
    : [];
  const adminMap = new Map<string, AdministratorRecord>();
  adminMap.set(ownerAdmin.email, ownerAdmin);
  for (const a of fsAdmins) adminMap.set(a.email.toLowerCase(), a);

  const auditLogs: AuditLogEntry[] = logSnap
    ? logSnap.docs
        .map((d) => ({ ...(d.data() as AuditLogEntry), createdAt: toIsoString(d.data().createdAt) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 100)
    : [];

  const uniqueGuests = new Set(recentResults.map((r) => r.guestId));

  return {
    admin,
    stats: {
      totalAttempts: attSnap ? attSnap.size : recentResults.length,
      submittedResults: recentResults.length,
      totalGuestStudents: uniqueGuests.size,
      activeDepartments: departments.filter((d) => d.isActive).length,
      activeSubjects: subjects.filter((s) => s.isActive).length,
      questionStats: {
        total: questions.length,
        published: questions.filter((q) => q.status === 'published').length,
        approved: questions.filter((q) => q.status === 'approved').length,
        draft: questions.filter((q) => q.status === 'draft').length,
        archived: questions.filter((q) => q.status === 'archived').length,
        demo: questions.filter((q) => q.isDemo).length,
        custom: questions.filter((q) => !q.isDemo).length,
      },
    },
    recentResults: recentResults.slice(0, 100),
    subjects,
    topics,
    departments,
    combinations,
    questions,
    examination,
    systemSettings,
    administrators: Array.from(adminMap.values()),
    auditLogs,
  };
}

export async function adminSaveDepartmentData(
  token: string,
  editingDeptId: string | null,
  payload: {
    name: string;
    faculty: string;
    ibassReference: string;
    subjectIds: string[];
    isActive: boolean;
  },
): Promise<void> {
  if (await isBackendAvailable()) {
    const res = editingDeptId
      ? await adminFetchServer(token, `/api/admin/departments/${editingDeptId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        })
      : await adminFetchServer(token, '/api/admin/departments', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
    if (res.department && res.combination) {
      await syncDepartmentToFirestore(res.department, res.combination).catch(() => undefined);
    }
    return;
  }

  const admin = await verifyStaticAdmin();
  const check = validateDepartmentCombination(payload.subjectIds, 'eng');
  if (!check.valid) throw new Error(check.error || 'Invalid UTME subject combination.');
  if (!payload.name.trim() || !payload.faculty.trim()) {
    throw new Error('Department name and faculty are required.');
  }

  const deptId = editingDeptId || sanitizeSlugId(payload.name, 'dept');
  const combId = editingDeptId
    ? `comb_${editingDeptId.replace(/^dept_/, '')}`
    : sanitizeSlugId(payload.name, 'comb');
  const existingDept = await getDoc(doc(db, 'departments', deptId));

  const batch = writeBatch(db);
  if (existingDept.exists()) {
    batch.update(doc(db, 'departments', deptId), {
      name: payload.name.trim(),
      faculty: payload.faculty.trim(),
      ibassReference: payload.ibassReference.trim(),
      isActive: payload.isActive,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(doc(db, 'departments', deptId), {
      id: deptId,
      name: payload.name.trim(),
      faculty: payload.faculty.trim(),
      ibassReference: payload.ibassReference.trim(),
      isActive: payload.isActive,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  batch.set(doc(db, 'department_subject_combinations', combId), {
    id: combId,
    departmentId: deptId,
    compulsorySubjectId: 'eng',
    subjectIds: payload.subjectIds,
    notes: 'Use of English is compulsory alongside 3 verified subjects.',
    isActive: payload.isActive,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();

  await syncAuditLogToFirestore({
    id: generateIdClient('log'),
    actorEmail: admin.email,
    actorRole: admin.role,
    action: editingDeptId ? 'UPDATE_DEPARTMENT' : 'CREATE_DEPARTMENT',
    targetCollection: 'departments',
    targetId: deptId,
    summary: `Saved department ${payload.name.trim()}`,
    createdAt: new Date().toISOString(),
  }).catch(() => undefined);
}

export async function adminToggleDepartmentData(token: string, dept: Department): Promise<void> {
  if (await isBackendAvailable()) {
    const res = await adminFetchServer(token, `/api/admin/departments/${dept.id}`, {
      method: 'PUT',
      body: JSON.stringify({ isActive: !dept.isActive }),
    });
    if (res.department && res.combination) {
      await syncDepartmentToFirestore(res.department, res.combination).catch(() => undefined);
    }
    return;
  }

  const admin = await verifyStaticAdmin();
  const nextActive = !dept.isActive;
  const existingDept = await getDoc(doc(db, 'departments', dept.id));
  if (existingDept.exists()) {
    await updateDoc(doc(db, 'departments', dept.id), {
      isActive: nextActive,
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(doc(db, 'departments', dept.id), {
      id: dept.id,
      name: dept.name,
      faculty: dept.faculty,
      ibassReference: dept.ibassReference,
      isActive: nextActive,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await syncAuditLogToFirestore({
    id: generateIdClient('log'),
    actorEmail: admin.email,
    actorRole: admin.role,
    action: 'TOGGLE_DEPARTMENT',
    targetCollection: 'departments',
    targetId: dept.id,
    summary: `${nextActive ? 'Activated' : 'Deactivated'} department ${dept.name}`,
    createdAt: new Date().toISOString(),
  }).catch(() => undefined);
}

export async function adminAddSubjectData(
  token: string,
  payload: { code: string; name: string },
): Promise<void> {
  if (await isBackendAvailable()) {
    const res = await adminFetchServer(token, '/api/admin/subjects', {
      method: 'POST',
      body: JSON.stringify({ ...payload, isCompulsory: false, isActive: true }),
    });
    if (res.subject) {
      await syncSubjectToFirestore(res.subject).catch(() => undefined);
    }
    return;
  }

  const admin = await verifyStaticAdmin();
  const code = payload.code.trim().toUpperCase();
  const name = payload.name.trim();
  if (!SUBJECT_CODE_PATTERN.test(code)) {
    throw new Error('Subject code must be 2-10 alphanumeric characters.');
  }
  if (name.length < 2) throw new Error('Subject name is required.');

  const id = sanitizeSlugId(code, 'sub');
  const subject: Subject = { id, code, name, isCompulsory: false, isActive: true };
  await syncSubjectToFirestore(subject);
  await syncAuditLogToFirestore({
    id: generateIdClient('log'),
    actorEmail: admin.email,
    actorRole: admin.role,
    action: 'CREATE_SUBJECT',
    targetCollection: 'subjects',
    targetId: id,
    summary: `Added subject ${name} (${code})`,
    createdAt: new Date().toISOString(),
  }).catch(() => undefined);
}

export async function adminToggleSubjectData(token: string, sub: Subject): Promise<void> {
  if (await isBackendAvailable()) {
    const res = await adminFetchServer(token, `/api/admin/subjects/${sub.id}`, {
      method: 'PUT',
      body: JSON.stringify({ isActive: !sub.isActive }),
    });
    if (res.subject) {
      await syncSubjectToFirestore(res.subject).catch(() => undefined);
    }
    return;
  }

  await verifyStaticAdmin();
  const nextActive = !sub.isActive;
  const existing = await getDoc(doc(db, 'subjects', sub.id));
  if (existing.exists()) {
    await updateDoc(doc(db, 'subjects', sub.id), {
      isActive: nextActive,
      updatedAt: serverTimestamp(),
    });
  } else {
    await syncSubjectToFirestore({ ...sub, isActive: nextActive });
  }
}

export async function adminSaveQuestionData(
  token: string,
  editingQuestionId: string | null,
  payload: {
    subjectId: string;
    topicId: string;
    stem: string;
    optionA: string;
    optionB: string;
    optionC: string;
    optionD: string;
    correctOption: OptionLetter;
    explanation: string;
    imageUrl: string;
    status: QuestionStatus;
    isDemo: boolean;
  },
): Promise<void> {
  if (await isBackendAvailable()) {
    const res = editingQuestionId
      ? await adminFetchServer(token, `/api/admin/questions/${editingQuestionId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        })
      : await adminFetchServer(token, '/api/admin/questions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
    if (res.question) {
      await syncQuestionToFirestore(res.question).catch(() => undefined);
    }
    return;
  }

  const admin = await verifyStaticAdmin();
  const check = validateQuestionInput({
    subjectId: payload.subjectId,
    topicId: payload.topicId,
    stem: payload.stem,
    optionA: payload.optionA,
    optionB: payload.optionB,
    optionC: payload.optionC,
    optionD: payload.optionD,
    correctOption: payload.correctOption,
    explanation: payload.explanation,
    imageUrl: payload.imageUrl,
    status: payload.status,
  });
  if (!check.valid) throw new Error(check.errors.join(' '));

  const cleanImg = payload.imageUrl ? sanitizeImageUrl(payload.imageUrl) : '';
  const id = editingQuestionId || generateIdClient('q_adm');
  const existingQ = await getDoc(doc(db, 'questions', id));

  if (existingQ.exists()) {
    const batch = writeBatch(db);
    batch.update(doc(db, 'questions', id), {
      subjectId: payload.subjectId,
      topicId: payload.topicId,
      stem: payload.stem.trim(),
      optionA: payload.optionA.trim(),
      optionB: payload.optionB.trim(),
      optionC: payload.optionC.trim(),
      optionD: payload.optionD.trim(),
      imageUrl: cleanImg,
      status: payload.status,
      isDemo: payload.isDemo,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'question_keys', id), {
      questionId: id,
      correctOption: payload.correctOption,
      explanation: payload.explanation.trim(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } else {
    const fullQ: QuestionFull = {
      id,
      subjectId: payload.subjectId,
      topicId: payload.topicId,
      stem: payload.stem.trim(),
      optionA: payload.optionA.trim(),
      optionB: payload.optionB.trim(),
      optionC: payload.optionC.trim(),
      optionD: payload.optionD.trim(),
      imageUrl: cleanImg,
      correctOption: payload.correctOption,
      explanation: payload.explanation.trim(),
      status: payload.status,
      isDemo: payload.isDemo,
      createdBy: admin.email,
    };
    await syncQuestionToFirestore(fullQ);
  }
}

export async function adminDeleteQuestionData(token: string, id: string): Promise<void> {
  if (await isBackendAvailable()) {
    await adminFetchServer(token, `/api/admin/questions/${id}`, { method: 'DELETE' });
    return;
  }

  await verifyStaticAdmin();
  await Promise.all([
    deleteDoc(doc(db, 'questions', id)).catch(() => undefined),
    deleteDoc(doc(db, 'question_keys', id)).catch(() => undefined),
  ]);
}

export async function adminImportCsvData(
  token: string,
  csvText: string,
  isDemo: boolean,
): Promise<{ importedCount: number; errors: { rowNumber: number; message: string }[] }> {
  if (await isBackendAvailable()) {
    return (await adminFetchServer(token, '/api/admin/questions/import-csv', {
      method: 'POST',
      body: JSON.stringify({ csvText, isDemo }),
    })) as { importedCount: number; errors: { rowNumber: number; message: string }[] };
  }

  const admin = await verifyStaticAdmin();
  const subSnap = await getDocs(collection(db, 'subjects')).catch(() => null);
  const subjects = mergeById(
    SEED_SUBJECTS,
    subSnap ? subSnap.docs.map((d) => d.data() as Subject) : [],
  );
  const subjectCodeToId: Record<string, string> = {};
  for (const s of subjects) {
    subjectCodeToId[s.code.toUpperCase()] = s.id;
  }

  const parsed = parseQuestionImportCsv(csvText, subjectCodeToId);

  let importedCount = 0;
  for (const row of parsed.validRows) {
    const subId = subjectCodeToId[row.subjectCode.toUpperCase()];
    if (!subId) continue;
    const id = generateIdClient('q_csv');
    await syncQuestionToFirestore({
      id,
      subjectId: subId,
      topicId: SEED_TOPICS.find((t) => t.subjectId === subId)?.id || 'top_eng_lexis',
      stem: row.stem,
      optionA: row.optionA,
      optionB: row.optionB,
      optionC: row.optionC,
      optionD: row.optionD,
      correctOption: row.correctOption,
      explanation: row.explanation,
      imageUrl: row.imageUrl,
      status: row.status,
      isDemo,
      createdBy: admin.email,
    });
    importedCount++;
  }

  return { importedCount, errors: parsed.errors };
}

export async function adminSaveExamConfigData(
  token: string,
  payload: {
    title: string;
    durationMinutes: number;
    englishQuestionCount: number;
    otherSubjectQuestionCount: number;
    isPublished: boolean;
  },
): Promise<void> {
  if (await isBackendAvailable()) {
    const res = await adminFetchServer(token, '/api/admin/examination', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (res.examination) {
      await syncExaminationToFirestore(res.examination).catch(() => undefined);
    }
    return;
  }

  await verifyStaticAdmin();
  const totalQuestions = payload.englishQuestionCount + payload.otherSubjectQuestionCount * 3;
  const exam: ExaminationConfig = {
    id: DEFAULT_EXAM_CONFIG.id,
    title: payload.title.trim() || DEFAULT_EXAM_CONFIG.title,
    mode: 'FULL_UTME_MOCK',
    durationMinutes: Math.max(5, Math.min(300, Number(payload.durationMinutes))),
    englishQuestionCount: Math.max(1, Math.min(100, Number(payload.englishQuestionCount))),
    otherSubjectQuestionCount: Math.max(1, Math.min(100, Number(payload.otherSubjectQuestionCount))),
    totalQuestions,
    isPublished: payload.isPublished,
  };
  await syncExaminationToFirestore(exam);
}

export async function adminSearchReportsData(
  token: string,
  q: string,
): Promise<ExaminationResult[]> {
  if (await isBackendAvailable()) {
    const res = await adminFetchServer(token, `/api/admin/reports?q=${encodeURIComponent(q)}`);
    return (res.results ?? []) as ExaminationResult[];
  }

  await verifyStaticAdmin();
  const resSnap = await getDocs(collection(db, 'examination_results'));
  const term = q.trim().toLowerCase();
  return resSnap.docs
    .map((d) => d.data() as ExaminationResult)
    .filter((r) =>
      !term
        ? true
        : r.studentName.toLowerCase().includes(term) ||
          r.departmentName.toLowerCase().includes(term) ||
          r.guestId.toLowerCase().includes(term),
    )
    .sort((a, b) => (b.examDateIso || '').localeCompare(a.examDateIso || ''));
}

export async function adminSaveAdministratorData(
  token: string,
  payload: { email: string; displayName: string; role: AdminRole; isActive: boolean },
): Promise<void> {
  if (await isBackendAvailable()) {
    const res = await adminFetchServer(token, '/api/admin/admins', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.administrator) {
      await syncAdminRecordToFirestore(res.administrator).catch(() => undefined);
    }
    return;
  }

  const admin = await verifyStaticAdmin();
  if (admin.role !== 'super_admin') {
    throw new Error('Only a Super Administrator can manage administrator accounts.');
  }
  const email = payload.email.trim().toLowerCase();
  const existing = await getDoc(doc(db, 'administrators', email));
  if (existing.exists()) {
    await updateDoc(doc(db, 'administrators', email), {
      displayName: payload.displayName.trim() || email,
      role: payload.role,
      isActive: payload.isActive,
      updatedAt: serverTimestamp(),
    });
  } else {
    await syncAdminRecordToFirestore({
      email,
      displayName: payload.displayName.trim() || email,
      role: payload.role,
      isActive: payload.isActive,
    });
  }
}

export async function adminSaveSettingsData(
  token: string,
  payload: { retentionDays: number },
): Promise<void> {
  if (await isBackendAvailable()) {
    const res = await adminFetchServer(token, '/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (res.systemSettings) {
      await syncSystemSettingsToFirestore(res.systemSettings).catch(() => undefined);
    }
    return;
  }

  const admin = await verifyStaticAdmin();
  if (admin.role !== 'super_admin') {
    throw new Error('Only a Super Administrator can update system retention settings.');
  }
  await syncSystemSettingsToFirestore({
    ...DEFAULT_SYSTEM_SETTINGS,
    retentionDays: Math.max(1, Math.min(365, Number(payload.retentionDays))),
  });
}
