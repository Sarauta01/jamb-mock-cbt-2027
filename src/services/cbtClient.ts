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
import { parseQuestionImportCsv, normalizeStemForMatch } from '../utils/csv.ts';
import {
  buildExamPaper,
  resolveCombinationSubjects,
  scoreExamAttempt,
  validateDepartmentCombination,
} from '../utils/examLogic.ts';
import {
  isCopyrightHintChapterTopic,
  normalizeRecoveryCode,
  normalizeSystemSettingsUpdate,
  RECOVERY_CODE_PATTERN,
  sanitizeImageUrl,
  sanitizeSlugId,
  sanitizeTopicNameForSubject,
  stripLegacyDemoPrefix,
  SUBJECT_CODE_PATTERN,
  validateDirectMessageInput,
  validateQuestionInput,
  validateStudentName,
} from '../utils/validation.ts';
import {
  deleteDirectMessageFromFirestore,
  recoverGuestFromFirestore,
  syncAdminRecordToFirestore,
  syncAnswerToFirestore,
  syncAttemptStartToFirestore,
  syncAuditLogToFirestore,
  syncDepartmentToFirestore,
  syncDirectMessageToFirestore,
  syncExaminationToFirestore,
  syncGuestRecoveryToFirestore,
  syncQuestionBankStateToFirestore,
  syncQuestionToFirestore,
  syncResultToFirestore,
  syncSubjectToFirestore,
  syncSystemSettingsToFirestore,
  syncTopicToFirestore,
  updateDirectMessageStatusInFirestore,
} from './firestoreSync.ts';
import type {
  ActiveAttemptPayload,
  AdminAttemptSummary,
  AdministratorRecord,
  AdminRole,
  AttemptAnswerState,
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
  ExaminationConfig,
  ExaminationResult,
  GuestSessionResponse,
  OptionLetter,
  OwnerPhotoSize,
  QuestionDifficulty,
  QuestionFull,
  QuestionKey,
  QuestionPublic,
  QuestionStatus,
  QuestionValidationChecks,
  ReferenceBook,
  Subject,
  SystemSettings,
  Topic,
} from '../types/cbt.ts';
import { formatProfessionalTitleCase, normalizeLookupKey } from '../utils/textFormat.ts';

export const BOOTSTRAPPED_OWNER_EMAIL = 'isyakuibrahim2232@gmail.com';
export const BOOTSTRAPPED_OWNER_DISPLAY_NAME = 'ISYAKU IBRAHIM TOFA';
const STATIC_ATTEMPTS_KEY = 'naijaprep_static_attempts_v1';
const STATIC_GUESTS_KEY = 'naijaprep_static_guests_v1';
const GUEST_HISTORY_KEY = 'naijaprep_guest_history_v1';
const PENDING_SYNC_KEY = 'naijaprep_pending_firestore_sync_v1';
const SEED_QUESTION_ID_SET = new Set(SEED_QUESTIONS.map((q) => q.id));

export interface CatalogResponse {
  subjects: Subject[];
  departments: Department[];
  combinations: DepartmentSubjectCombination[];
  examination: ExaminationConfig;
  systemSettings: SystemSettings;
  publishedCountsBySubject: Record<string, number>;
}

export interface ExposureAnalyticsSummary {
  totalExposures: number;
  uniqueQuestionsExposed: number;
  publishedCount: number;
  totalTrackedGuests: number;
  activeAttempts: number;
  rotatedAttempts: number;
  validationQueueCount: number;
  duplicateCount: number;
  coveragePercent: number;
}

export interface AdminOverviewData {
  admin: { uid: string; email: string; role: AdminRole; displayName: string };
  stats: {
    totalAttempts: number;
    submittedResults: number;
    totalGuestStudents: number;
    activeDepartments: number;
    activeSubjects: number;
    totalSubjects?: number;
    unreadMessagesCount?: number;
    exposureAnalytics?: ExposureAnalyticsSummary;
    questionStats: {
      total: number;
      published: number;
      approved: number;
      validation?: number;
      draft: number;
      archived: number;
      demo: number;
      custom: number;
      aiGenerated?: number;
    };
  };
  recentResults: ExaminationResult[];
  recentAttempts: AdminAttemptSummary[];
  hiddenSeedCount?: number;
  subjects: Subject[];
  topics: Topic[];
  departments: Department[];
  combinations: DepartmentSubjectCombination[];
  questions: QuestionFull[];
  referenceBooks?: ReferenceBook[];
  examination: ExaminationConfig;
  systemSettings: SystemSettings;
  administrators: AdministratorRecord[];
  auditLogs: AuditLogEntry[];
  directMessages?: DirectMessageRecord[];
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
let lastBackendProbeFailedAtMs = 0;
let backendProbePromise: Promise<boolean> | null = null;
const BACKEND_RETRY_COOLDOWN_MS = 3000;

export async function isBackendAvailable(forceFresh = false): Promise<boolean> {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (
      host.endsWith('.github.io') ||
      host.endsWith('.pages.dev') ||
      host.endsWith('.workers.dev') ||
      host.endsWith('.vercel.app') ||
      host.endsWith('.web.app') ||
      host.endsWith('.firebaseapp.com') ||
      host.endsWith('.netlify.app')
    ) {
      cachedHasBackend = false;
      return false;
    }
  }
  if (!forceFresh) {
    if (cachedHasBackend === true) return true;
    if (
      cachedHasBackend === false &&
      Date.now() - lastBackendProbeFailedAtMs < BACKEND_RETRY_COOLDOWN_MS
    ) {
      return false;
    }
  }
  if (backendProbePromise) return backendProbePromise;

  backendProbePromise = (async () => {
    const controller = new AbortController();
    const timer =
      typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 8000) : null;
    try {
      const res = await fetch('/api/time', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        cachedHasBackend = false;
        lastBackendProbeFailedAtMs = Date.now();
        return false;
      }
      const data = (await res.json()) as { serverNowMs?: number };
      const ok = typeof data.serverNowMs === 'number';
      cachedHasBackend = ok;
      if (!ok) lastBackendProbeFailedAtMs = Date.now();
      return ok;
    } catch {
      cachedHasBackend = false;
      lastBackendProbeFailedAtMs = Date.now();
      return false;
    } finally {
      if (timer !== null) window.clearTimeout(timer);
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

type PendingSyncItem =
  | { type: 'attempt'; payload: ActiveAttemptPayload }
  | { type: 'result'; payload: ExaminationResult };

function enqueuePendingSync(item: PendingSyncItem): void {
  const queue = readJsonStorage<PendingSyncItem[]>(PENDING_SYNC_KEY, []);
  const key = item.type === 'attempt' ? `att:${item.payload.attemptId}` : `res:${item.payload.id}`;
  const filtered = queue.filter((q) => {
    const qKey = q.type === 'attempt' ? `att:${q.payload.attemptId}` : `res:${q.payload.id}`;
    return qKey !== key;
  });
  filtered.push(item);
  writeJsonStorage(PENDING_SYNC_KEY, filtered.slice(-40));
}

async function flushPendingFirestoreSyncs(): Promise<void> {
  const queue = readJsonStorage<PendingSyncItem[]>(PENDING_SYNC_KEY, []);
  if (queue.length === 0) return;

  const remaining: PendingSyncItem[] = [];
  for (const item of queue) {
    try {
      if (item.type === 'attempt') {
        await syncAttemptStartToFirestore(item.payload);
      } else {
        await syncResultToFirestore(item.payload);
      }
    } catch {
      remaining.push(item);
    }
  }
  writeJsonStorage(PENDING_SYNC_KEY, remaining);
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void flushPendingFirestoreSyncs().catch(() => undefined);
  });
}

interface QuestionBankStateLocal {
  hideAllSeedQuestions: boolean;
  hiddenSeedIds: string[];
}

async function readQuestionBankStateFromFirestore(): Promise<QuestionBankStateLocal> {
  try {
    const snap = await getDoc(doc(db, 'question_bank_state', 'global'));
    if (snap.exists()) {
      const d = snap.data();
      return {
        hideAllSeedQuestions: Boolean(d.hideAllSeedQuestions),
        hiddenSeedIds: Array.isArray(d.hiddenSeedIds) ? (d.hiddenSeedIds as string[]) : [],
      };
    }
  } catch {
    // Offline fallback
  }
  return { hideAllSeedQuestions: false, hiddenSeedIds: [] };
}

function filterVisibleSeedQuestions<T extends { id: string }>(
  seeds: T[],
  bankState: QuestionBankStateLocal,
): T[] {
  if (bankState.hideAllSeedQuestions) return [];
  if (bankState.hiddenSeedIds.length === 0) return seeds;
  const hidden = new Set(bankState.hiddenSeedIds);
  return seeds.filter((q) => !hidden.has(q.id));
}

async function loadStaticCatalogFromFirestoreAndSeed(): Promise<{
  subjects: Subject[];
  topics: Topic[];
  departments: Department[];
  combinations: DepartmentSubjectCombination[];
  questionsPublic: QuestionPublic[];
  examination: ExaminationConfig;
  systemSettings: SystemSettings;
}> {
  let fsSubjects: Subject[] = [];
  let fsTopics: Topic[] = [];
  let fsDepartments: Department[] = [];
  let fsCombinations: DepartmentSubjectCombination[] = [];
  let fsQuestions: QuestionPublic[] = [];
  let fsExam: ExaminationConfig | null = null;
  let fsSettings: SystemSettings | null = null;
  let bankState: QuestionBankStateLocal = { hideAllSeedQuestions: false, hiddenSeedIds: [] };

  try {
    const [subSnap, topSnap, deptSnap, combSnap, qSnap, examSnap, setSnap, loadedBankState] = await Promise.all([
      getDocs(query(collection(db, 'subjects'), where('isActive', '==', true))).catch(() => null),
      getDocs(query(collection(db, 'topics'), where('isActive', '==', true))).catch(() => null),
      getDocs(query(collection(db, 'departments'), where('isActive', '==', true))).catch(() => null),
      getDocs(query(collection(db, 'department_subject_combinations'), where('isActive', '==', true))).catch(() => null),
      getDocs(query(collection(db, 'questions'), where('status', '==', 'published'))).catch(() => null),
      getDocs(query(collection(db, 'examinations'), where('isPublished', '==', true))).catch(() => null),
      getDoc(doc(db, 'system_settings', 'global')).catch(() => null),
      readQuestionBankStateFromFirestore(),
    ]);
    bankState = loadedBankState;

    if (topSnap) {
      fsTopics = topSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          subjectId: String(data.subjectId || ''),
          name: String(data.name || ''),
          isActive: Boolean(data.isActive),
          createdAt: toIsoString(data.createdAt),
        };
      });
    }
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
          stem: stripLegacyDemoPrefix(String(data.stem || '')),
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
        siteLive: d.siteLive !== false,
        maintenanceMessage:
          typeof d.maintenanceMessage === 'string'
            ? d.maintenanceMessage
            : (DEFAULT_SYSTEM_SETTINGS.maintenanceMessage ?? ''),
        ownerName:
          typeof d.ownerName === 'string'
            ? d.ownerName
            : DEFAULT_SYSTEM_SETTINGS.ownerName,
        ownerBio:
          typeof d.ownerBio === 'string'
            ? d.ownerBio
            : DEFAULT_SYSTEM_SETTINGS.ownerBio,
        contactInfo:
          typeof d.contactInfo === 'string'
            ? d.contactInfo
            : DEFAULT_SYSTEM_SETTINGS.contactInfo,
        ownerPhotoUrl:
          typeof d.ownerPhotoUrl === 'string'
            ? d.ownerPhotoUrl
            : DEFAULT_SYSTEM_SETTINGS.ownerPhotoUrl,
        ownerPhotoSize:
          d.ownerPhotoSize === 'small' || d.ownerPhotoSize === 'large'
            ? (d.ownerPhotoSize as OwnerPhotoSize)
            : 'medium',
        disclaimerText:
          typeof d.disclaimerText === 'string'
            ? d.disclaimerText
            : DEFAULT_SYSTEM_SETTINGS.disclaimerText,
        updatedAt: toIsoString(d.updatedAt),
      };
    }
  } catch {
    // Offline or Firestore unreachable: bundled demo seed remains active
  }

  const visibleSeedPublic: QuestionPublic[] = filterVisibleSeedQuestions(SEED_QUESTIONS, bankState).map(
    ({ correctOption: _co, explanation: _exp, ...rest }) => rest,
  );

  return {
    subjects: mergeById(SEED_SUBJECTS, fsSubjects),
    topics: mergeById(SEED_TOPICS, fsTopics).filter(
      (t) => !isCopyrightHintChapterTopic(t.subjectId, t),
    ),
    departments: mergeById(SEED_DEPARTMENTS, fsDepartments),
    combinations: mergeById(SEED_COMBINATIONS, fsCombinations),
    questionsPublic: mergeById(visibleSeedPublic, fsQuestions),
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
  void flushPendingFirestoreSyncs().catch(() => undefined);
  if (await isBackendAvailable()) {
    const res = await fetch('/api/catalog', { cache: 'no-store' });
    if (!res.ok) throw new Error('Failed to load examination catalog.');
    const serverCatalog = (await res.json()) as CatalogResponse;
    try {
      const fsSetSnap = await getDoc(doc(db, 'system_settings', 'global'));
      if (fsSetSnap.exists()) {
        const d = fsSetSnap.data();
        const fsUpdatedAt = toIsoString(d.updatedAt);
        if (!serverCatalog.systemSettings.updatedAt || fsUpdatedAt >= serverCatalog.systemSettings.updatedAt) {
          serverCatalog.systemSettings = {
            id: String(d.id || 'global'),
            platformName: String(d.platformName || serverCatalog.systemSettings.platformName),
            examYear: Number(d.examYear || serverCatalog.systemSettings.examYear),
            retentionDays: Number(d.retentionDays || serverCatalog.systemSettings.retentionDays),
            isPublic: Boolean(d.isPublic),
            siteLive:
              typeof d.siteLive === 'boolean'
                ? d.siteLive
                : serverCatalog.systemSettings.siteLive !== false,
            maintenanceMessage:
              typeof d.maintenanceMessage === 'string'
                ? d.maintenanceMessage
                : (serverCatalog.systemSettings.maintenanceMessage ?? ''),
            ownerName:
              typeof d.ownerName === 'string'
                ? d.ownerName
                : (serverCatalog.systemSettings.ownerName ?? DEFAULT_SYSTEM_SETTINGS.ownerName),
            ownerBio:
              typeof d.ownerBio === 'string'
                ? d.ownerBio
                : (serverCatalog.systemSettings.ownerBio ?? DEFAULT_SYSTEM_SETTINGS.ownerBio),
            contactInfo:
              typeof d.contactInfo === 'string'
                ? d.contactInfo
                : (serverCatalog.systemSettings.contactInfo ?? DEFAULT_SYSTEM_SETTINGS.contactInfo),
            ownerPhotoUrl:
              typeof d.ownerPhotoUrl === 'string'
                ? d.ownerPhotoUrl
                : (serverCatalog.systemSettings.ownerPhotoUrl ?? DEFAULT_SYSTEM_SETTINGS.ownerPhotoUrl),
            ownerPhotoSize:
              d.ownerPhotoSize === 'small' || d.ownerPhotoSize === 'large'
                ? (d.ownerPhotoSize as OwnerPhotoSize)
                : (serverCatalog.systemSettings.ownerPhotoSize ?? 'medium'),
            disclaimerText:
              typeof d.disclaimerText === 'string'
                ? d.disclaimerText
                : (serverCatalog.systemSettings.disclaimerText ?? DEFAULT_SYSTEM_SETTINGS.disclaimerText),
            updatedAt: fsUpdatedAt,
          };
        }
      }
    } catch {
      // Ignore if Firestore is offline in local preview
    }
    return serverCatalog;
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
  departmentId?: string;
  customDepartmentName?: string;
  customElectiveSubjectIds?: string[];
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
  const cleanedName = formatProfessionalTitleCase(nameCheck.cleaned);
  const catalog = await loadStaticCatalogFromFirestoreAndSeed();
  if (catalog.systemSettings.siteLive === false) {
    throw new Error(
      catalog.systemSettings.maintenanceMessage?.trim() ||
        'This platform is temporarily paused by the administrator. Please check back shortly.',
    );
  }

  let dept: Department | undefined;
  let comb: DepartmentSubjectCombination | undefined;
  let isCustomDepartment = false;
  let customElectiveSubjectIds: string[] | undefined;

  if (params.departmentId && !params.departmentId.startsWith('custom_')) {
    dept = catalog.departments.find((d) => d.id === params.departmentId && d.isActive);
    comb = dept ? catalog.combinations.find((c) => c.departmentId === dept!.id && c.isActive) : undefined;
    if (!dept || !comb) {
      throw new Error('Selected department is unavailable.');
    }
  } else if (params.customDepartmentName) {
    const formattedDept = formatProfessionalTitleCase(params.customDepartmentName);
    const lookup = normalizeLookupKey(formattedDept);
    const matchedDept = catalog.departments.find((d) => d.isActive && normalizeLookupKey(d.name) === lookup);
    if (matchedDept) {
      const matchedComb = catalog.combinations.find((c) => c.departmentId === matchedDept.id && c.isActive);
      if (matchedComb) {
        dept = matchedDept;
        comb = matchedComb;
      }
    }
    if (!dept || !comb) {
      const electives = [...new Set((params.customElectiveSubjectIds || []).filter((id) => id !== 'eng'))].slice(0, 3);
      const ids = ['eng', ...electives];
      if (!validateDepartmentCombination(ids, 'eng').valid) {
        throw new Error('Please choose 3 distinct elective subjects (Use of English is compulsory).');
      }
      const customId = `custom_${lookup.replace(/\s+/g, '_').slice(0, 48)}`;
      dept = {
        id: customId,
        name: formattedDept,
        faculty: 'Candidate-Entered Programme',
        ibassReference: 'Custom practice entry — confirm official subject requirements before registration.',
        isActive: true,
      };
      comb = {
        id: `comb_${customId}`,
        departmentId: customId,
        compulsorySubjectId: 'eng',
        subjectIds: ids,
        guidanceType: 'institution_varies',
        verificationStatus: 'draft',
        notes: 'Custom programme entered by candidate. Confirm official requirements before registration.',
        isActive: true,
      };
      isCustomDepartment = true;
      customElectiveSubjectIds = electives;
    }
  } else {
    throw new Error('Please select or enter your intended department.');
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
    isCustomDepartment,
    customElectiveSubjectIds,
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
        customDepartmentName: session.isCustomDepartment ? session.department.name : undefined,
        customElectiveSubjectIds: session.customElectiveSubjectIds,
        studentName: session.studentName,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not start examination.');
    const attempt = data as ActiveAttemptPayload;
    void syncAttemptStartToFirestore(attempt).catch(() => {
      enqueuePendingSync({ type: 'attempt', payload: attempt });
    });
    return attempt;
  }

  const catalog = await loadStaticCatalogFromFirestoreAndSeed();
  if (catalog.systemSettings.siteLive === false) {
    throw new Error(
      catalog.systemSettings.maintenanceMessage?.trim() ||
        'This platform is temporarily paused by the administrator. Please check back shortly.',
    );
  }
  if (!catalog.examination.isPublished) {
    throw new Error('The Full UTME Mock examination is currently paused.');
  }

  const attemptId = generateIdClient('att_static');
  const rotatedSubjects = resolveCombinationSubjects(session.combination, catalog.subjects, attemptId);
  const { questions } = buildExamPaper(
    rotatedSubjects,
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
    subjects: rotatedSubjects,
    subjectOrderRotated: true,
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
  try {
    await syncAttemptStartToFirestore(attempt);
  } catch {
    enqueuePendingSync({ type: 'attempt', payload: attempt });
  }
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
    const serverResult = data.result as ExaminationResult;
    try {
      await syncResultToFirestore(serverResult);
    } catch {
      enqueuePendingSync({ type: 'result', payload: serverResult });
    }
    return serverResult;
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

  try {
    await flushPendingFirestoreSyncs();
    await syncResultToFirestore(result);
  } catch {
    enqueuePendingSync({ type: 'result', payload: result });
  }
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
    throw new Error('Please sign in with your registered administrator account.');
  }
  const email = user.email.toLowerCase();
  if (email === BOOTSTRAPPED_OWNER_EMAIL) {
    return {
      uid: user.uid,
      email,
      role: 'super_admin',
      displayName: BOOTSTRAPPED_OWNER_DISPLAY_NAME,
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
  throw new Error('This account is not authorized as an administrator.');
}

async function adminFetchServer(token: string, url: string, options: RequestInit = {}) {
  const res = await fetch(url, {
    cache: 'no-store',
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

function logStaticAdminAudit(
  admin: { email: string; role: AdminRole },
  action: string,
  targetCollection: string,
  targetId: string,
  summary: string,
) {
  return syncAuditLogToFirestore({
    id: generateIdClient('log'),
    actorEmail: admin.email,
    actorRole: admin.role,
    action,
    targetCollection,
    targetId,
    summary,
    createdAt: new Date().toISOString(),
  }).catch(() => undefined);
}

async function loadStaticAdminOverviewFromFirestore(admin: {
  uid: string;
  email: string;
  role: AdminRole;
  displayName: string;
}): Promise<AdminOverviewData> {
  await flushPendingFirestoreSyncs().catch(() => undefined);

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
    guestSnap,
    admSnap,
    logSnap,
    msgSnap,
    setSnap,
    bankState,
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
    getDocs(collection(db, 'guest_recovery_tokens')).catch(() => null),
    getDocs(collection(db, 'administrators')).catch(() => null),
    getDocs(collection(db, 'audit_logs')).catch(() => null),
    getDocs(collection(db, 'direct_messages')).catch(() => null),
    getDoc(doc(db, 'system_settings', 'global')).catch(() => null),
    readQuestionBankStateFromFirestore(),
  ]);

  const subjects = mergeById(
    SEED_SUBJECTS,
    subSnap ? subSnap.docs.map((d) => ({ ...(d.data() as Subject), id: String(d.data().id || d.id) })) : [],
  );
  const rawFsTopics: Topic[] = topSnap
    ? topSnap.docs.map((d) => ({ ...(d.data() as Topic), id: String(d.data().id || d.id) }))
    : [];
  const flaggedChapterTopics = rawFsTopics.filter((t) =>
    isCopyrightHintChapterTopic(t.subjectId, t),
  );
  const flaggedTopicIdSet = new Set(flaggedChapterTopics.map((t) => t.id));
  const cleanFsTopics = rawFsTopics.filter((t) => !isCopyrightHintChapterTopic(t.subjectId, t));

  const topics = mergeById(SEED_TOPICS, cleanFsTopics);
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

  const rawFsQuestions: QuestionFull[] = qSnap
    ? qSnap.docs.map((d) => {
        const qd = d.data() as QuestionPublic;
        const id = String(qd.id || d.id);
        const k = keyMap.get(id);
        return {
          ...qd,
          id,
          createdAt: toIsoString(qd.createdAt),
          updatedAt: toIsoString(qd.updatedAt),
          correctOption: k?.correctOption ?? 'A',
          explanation: k?.explanation ?? '',
        };
      })
    : [];

  const questionsToReassign = rawFsQuestions.filter(
    (q) =>
      q.subjectId === 'eng' &&
      (flaggedTopicIdSet.has(q.topicId) || isCopyrightHintChapterTopic('eng', { id: q.topicId })),
  );

  if (flaggedChapterTopics.length > 0 || questionsToReassign.length > 0) {
    try {
      for (let i = 0; i < questionsToReassign.length; i += 150) {
        const chunk = questionsToReassign.slice(i, i + 150);
        const batch = writeBatch(db);
        for (const q of chunk) {
          batch.update(doc(db, 'questions', q.id), {
            topicId: 'top_eng_comp',
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      for (let i = 0; i < flaggedChapterTopics.length; i += 150) {
        const chunk = flaggedChapterTopics.slice(i, i + 150);
        const batch = writeBatch(db);
        for (const t of chunk) {
          batch.delete(doc(db, 'topics', t.id));
        }
        await batch.commit();
      }
    } catch {
      // Filtered out from UI even if write cleanup is skipped
    }
  }

  const questionsWithLegacyDemo = rawFsQuestions.filter((q) => /^\s*\[demo\]/i.test(q.stem || ''));
  if (questionsWithLegacyDemo.length > 0) {
    try {
      for (let i = 0; i < questionsWithLegacyDemo.length; i += 150) {
        const chunk = questionsWithLegacyDemo.slice(i, i + 150);
        const batch = writeBatch(db);
        for (const q of chunk) {
          batch.update(doc(db, 'questions', q.id), {
            stem: stripLegacyDemoPrefix(q.stem),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    } catch {
      // Normalized in memory below even if write cleanup is skipped
    }
  }

  const fsFullQuestions: QuestionFull[] = rawFsQuestions.map((q) => {
    const cleanStem = stripLegacyDemoPrefix(String(q.stem || ''));
    const nextTopicId =
      q.subjectId === 'eng' &&
      (flaggedTopicIdSet.has(q.topicId) || isCopyrightHintChapterTopic('eng', { id: q.topicId }))
        ? 'top_eng_comp'
        : q.topicId;
    return cleanStem !== q.stem || nextTopicId !== q.topicId
      ? { ...q, stem: cleanStem, topicId: nextTopicId }
      : q;
  });

  const visibleSeeds = filterVisibleSeedQuestions(SEED_QUESTIONS, bankState);
  const hiddenSeedCount = SEED_QUESTIONS.length - visibleSeeds.length;
  const questions = mergeById(visibleSeeds, fsFullQuestions);
  const examination =
    examSnap && !examSnap.empty
      ? { ...(examSnap.docs[0].data() as ExaminationConfig), id: String(examSnap.docs[0].data().id || examSnap.docs[0].id) }
      : DEFAULT_EXAM_CONFIG;

  const systemSettings: SystemSettings =
    setSnap && setSnap.exists()
      ? {
          id: 'global',
          platformName: String(setSnap.data().platformName || DEFAULT_SYSTEM_SETTINGS.platformName),
          examYear: Number(setSnap.data().examYear || DEFAULT_SYSTEM_SETTINGS.examYear),
          retentionDays: Number(setSnap.data().retentionDays || DEFAULT_SYSTEM_SETTINGS.retentionDays),
          isPublic: Boolean(setSnap.data().isPublic ?? true),
          siteLive: setSnap.data().siteLive !== false,
          maintenanceMessage:
            typeof setSnap.data().maintenanceMessage === 'string'
              ? setSnap.data().maintenanceMessage
              : (DEFAULT_SYSTEM_SETTINGS.maintenanceMessage ?? ''),
          ownerName:
            typeof setSnap.data().ownerName === 'string'
              ? setSnap.data().ownerName
              : DEFAULT_SYSTEM_SETTINGS.ownerName,
          ownerBio:
            typeof setSnap.data().ownerBio === 'string'
              ? setSnap.data().ownerBio
              : DEFAULT_SYSTEM_SETTINGS.ownerBio,
          contactInfo:
            typeof setSnap.data().contactInfo === 'string'
              ? setSnap.data().contactInfo
              : DEFAULT_SYSTEM_SETTINGS.contactInfo,
          ownerPhotoUrl:
            typeof setSnap.data().ownerPhotoUrl === 'string'
              ? setSnap.data().ownerPhotoUrl
              : DEFAULT_SYSTEM_SETTINGS.ownerPhotoUrl,
          ownerPhotoSize:
            setSnap.data().ownerPhotoSize === 'small' || setSnap.data().ownerPhotoSize === 'large'
              ? (setSnap.data().ownerPhotoSize as OwnerPhotoSize)
              : 'medium',
          disclaimerText:
            typeof setSnap.data().disclaimerText === 'string'
              ? setSnap.data().disclaimerText
              : DEFAULT_SYSTEM_SETTINGS.disclaimerText,
          updatedAt: toIsoString(setSnap.data().updatedAt),
        }
      : DEFAULT_SYSTEM_SETTINGS;

  const recentResults: ExaminationResult[] = resSnap
    ? resSnap.docs
        .map((d) => d.data() as ExaminationResult)
        .sort((a, b) => (b.examDateIso || '').localeCompare(a.examDateIso || ''))
    : [];

  const recentAttempts: AdminAttemptSummary[] = attSnap
    ? attSnap.docs
        .map((d) => {
          const ad = d.data();
          return {
            id: String(ad.id || d.id),
            guestId: String(ad.guestId || ''),
            studentName: String(ad.studentName || 'Guest Student'),
            departmentName: String(ad.departmentName || ''),
            status: (ad.status as AdminAttemptSummary['status']) || 'in_progress',
            totalQuestions: Number(ad.totalQuestions || 0),
            startedAtMs: Number(ad.startedAtMs || 0),
            submittedAtMs: typeof ad.submittedAtMs === 'number' ? ad.submittedAtMs : undefined,
          };
        })
        .sort((a, b) => b.startedAtMs - a.startedAtMs)
    : [];

  const ownerAdmin: AdministratorRecord = {
    email: BOOTSTRAPPED_OWNER_EMAIL,
    displayName: BOOTSTRAPPED_OWNER_DISPLAY_NAME,
    role: 'super_admin',
    isActive: true,
  };
  const fsAdmins: AdministratorRecord[] = admSnap
    ? admSnap.docs.map((d) => d.data() as AdministratorRecord)
    : [];
  const adminMap = new Map<string, AdministratorRecord>();
  adminMap.set(ownerAdmin.email, ownerAdmin);
  for (const a of fsAdmins) {
    const lower = a.email.toLowerCase();
    if (lower === 'tahirsanialhassan3@gmail.com') continue;
    adminMap.set(lower, a);
  }

  const auditLogs: AuditLogEntry[] = logSnap
    ? logSnap.docs
        .map((d) => ({ ...(d.data() as AuditLogEntry), createdAt: toIsoString(d.data().createdAt) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 100)
    : [];

  const uniqueGuests = new Set<string>();
  for (const r of recentResults) {
    if (r.guestId) uniqueGuests.add(r.guestId);
  }
  for (const a of recentAttempts) {
    if (a.guestId) uniqueGuests.add(a.guestId);
  }
  if (guestSnap) {
    for (const d of guestSnap.docs) {
      const gId = String(d.data().guestId || d.id);
      if (gId) uniqueGuests.add(gId);
    }
  }

  const directMessages: DirectMessageRecord[] = msgSnap
    ? msgSnap.docs
        .map((d) => {
          const md = d.data();
          return {
            id: String(md.id || d.id),
            senderName: String(md.senderName || 'Anonymous Student'),
            senderContact: typeof md.senderContact === 'string' ? md.senderContact : '',
            message: String(md.message || ''),
            status: md.status === 'read' ? 'read' : 'unread',
            createdAt: toIsoString(md.createdAt),
          } satisfies DirectMessageRecord;
        })
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    : [];

  return {
    admin,
    stats: {
      totalAttempts: attSnap ? attSnap.size : recentResults.length,
      submittedResults: recentResults.length,
      totalGuestStudents: uniqueGuests.size,
      activeDepartments: departments.filter((d) => d.isActive).length,
      activeSubjects: subjects.filter((s) => s.isActive).length,
      unreadMessagesCount: directMessages.filter((m) => m.status === 'unread').length,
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
    recentAttempts: recentAttempts.slice(0, 50),
    hiddenSeedCount,
    subjects,
    topics,
    departments,
    combinations,
    questions,
    examination,
    systemSettings,
    administrators: Array.from(adminMap.values()),
    auditLogs,
    directMessages,
  };
}

export async function loadAdminOverviewData(
  token: string,
  options?: { forceFresh?: boolean },
): Promise<AdminOverviewData> {
  const forceFresh = Boolean(options?.forceFresh);
  void flushPendingFirestoreSyncs().catch(() => undefined);

  if (await isBackendAvailable(forceFresh)) {
    const overviewUrl = forceFresh
      ? `/api/admin/overview?_t=${Date.now()}`
      : '/api/admin/overview';
    const serverOverview = (await adminFetchServer(token, overviewUrl)) as AdminOverviewData;
    const serverQuestionIds = new Set(serverOverview.questions.map((q) => q.id));
    const serverHiddenSeedCount = SEED_QUESTIONS.filter((s) => !serverQuestionIds.has(s.id)).length;

    if (!auth.currentUser) {
      return {
        ...serverOverview,
        hiddenSeedCount: serverHiddenSeedCount,
      };
    }

    const fsOverview = await loadStaticAdminOverviewFromFirestore(serverOverview.admin).catch(() => null);
    if (!fsOverview) {
      return {
        ...serverOverview,
        hiddenSeedCount: serverHiddenSeedCount,
      };
    }

    const mergedResults = mergeById(serverOverview.recentResults, fsOverview.recentResults).sort((a, b) =>
      (b.examDateIso || '').localeCompare(a.examDateIso || ''),
    );
    const mergedAttempts = mergeById(serverOverview.recentAttempts || [], fsOverview.recentAttempts || []).sort(
      (a, b) => b.startedAtMs - a.startedAtMs,
    );
    const mergedAuditLogs = mergeById(serverOverview.auditLogs, fsOverview.auditLogs).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || ''),
    );

    const uniqueGuests = new Set<string>();
    for (const r of mergedResults) {
      if (r.guestId) uniqueGuests.add(r.guestId);
    }
    for (const a of mergedAttempts) {
      if (a.guestId) uniqueGuests.add(a.guestId);
    }

    const mergedSettings =
      fsOverview.systemSettings.updatedAt &&
      (!serverOverview.systemSettings.updatedAt ||
        fsOverview.systemSettings.updatedAt >= serverOverview.systemSettings.updatedAt)
        ? fsOverview.systemSettings
        : serverOverview.systemSettings;

    const mergedMessages = mergeById(
      serverOverview.directMessages || [],
      fsOverview.directMessages || [],
    ).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    return {
      ...serverOverview,
      systemSettings: mergedSettings,
      stats: {
        ...serverOverview.stats,
        totalAttempts: Math.max(
          serverOverview.stats.totalAttempts,
          fsOverview.stats.totalAttempts,
          mergedAttempts.length,
        ),
        submittedResults: Math.max(
          serverOverview.stats.submittedResults,
          fsOverview.stats.submittedResults,
          mergedResults.length,
        ),
        totalGuestStudents: Math.max(
          serverOverview.stats.totalGuestStudents,
          fsOverview.stats.totalGuestStudents,
          uniqueGuests.size,
        ),
        unreadMessagesCount: mergedMessages.filter((m) => m.status === 'unread').length,
      },
      recentResults: mergedResults.slice(0, 100),
      recentAttempts: mergedAttempts.slice(0, 50),
      hiddenSeedCount: serverHiddenSeedCount,
      auditLogs: mergedAuditLogs.slice(0, 100),
      directMessages: mergedMessages,
    };
  }

  const admin = await verifyStaticAdmin();
  return loadStaticAdminOverviewFromFirestore(admin);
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

  const admin = await verifyStaticAdmin();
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
  await logStaticAdminAudit(
    admin,
    'UPDATE_SUBJECT',
    'subjects',
    sub.id,
    `${nextActive ? 'Activated' : 'Deactivated'} subject ${sub.name} (${sub.code})`,
  );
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
      stem: stripLegacyDemoPrefix(payload.stem),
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
      stem: stripLegacyDemoPrefix(payload.stem),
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

  await logStaticAdminAudit(
    admin,
    editingQuestionId ? 'UPDATE_QUESTION' : 'CREATE_QUESTION',
    'questions',
    id,
    `${editingQuestionId ? 'Updated' : 'Created'} ${payload.subjectId} question (${payload.status})`,
  );
}

async function deleteFirestoreQuestionDocsChunked(ids: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(ids)).filter(Boolean);
  for (let i = 0; i < uniqueIds.length; i += 150) {
    const chunk = uniqueIds.slice(i, i + 150);
    const batch = writeBatch(db);
    for (const qId of chunk) {
      batch.delete(doc(db, 'questions', qId));
      batch.delete(doc(db, 'question_keys', qId));
    }
    await batch.commit();
  }
}

async function applyDeleteQuestionToFirestore(id: string): Promise<void> {
  await Promise.all([
    deleteDoc(doc(db, 'questions', id)).catch(() => undefined),
    deleteDoc(doc(db, 'question_keys', id)).catch(() => undefined),
  ]);

  if (SEED_QUESTION_ID_SET.has(id)) {
    const bankState = await readQuestionBankStateFromFirestore();
    if (!bankState.hideAllSeedQuestions && !bankState.hiddenSeedIds.includes(id)) {
      await syncQuestionBankStateToFirestore({
        hideAllSeedQuestions: false,
        hiddenSeedIds: [...bankState.hiddenSeedIds, id],
      });
    }
  }
}

export async function adminDeleteQuestionData(token: string, id: string): Promise<void> {
  if (await isBackendAvailable()) {
    await adminFetchServer(token, `/api/admin/questions/${id}`, { method: 'DELETE' });
    await applyDeleteQuestionToFirestore(id).catch(() => undefined);
    return;
  }

  const admin = await verifyStaticAdmin();
  await applyDeleteQuestionToFirestore(id);

  await logStaticAdminAudit(
    admin,
    'DELETE_QUESTION',
    'questions',
    id,
    `Deleted question ${id}`,
  );
}

async function applyBulkDeleteToFirestore(params: {
  ids?: string[];
  deleteAll?: boolean;
  subjectId?: string;
}): Promise<number> {
  const scopeSubject = params.subjectId && params.subjectId !== 'all' ? params.subjectId : null;
  const [qSnap, bankState] = await Promise.all([
    getDocs(collection(db, 'questions')).catch(() => null),
    readQuestionBankStateFromFirestore(),
  ]);

  const existingFsDocs = qSnap
    ? qSnap.docs.map((d) => ({
        id: String(d.data().id || d.id),
        subjectId: String(d.data().subjectId || ''),
      }))
    : [];

  let deletedCount = 0;

  if (params.deleteAll) {
    const visibleSeeds = filterVisibleSeedQuestions(SEED_QUESTIONS, bankState);
    if (!scopeSubject) {
      const fsIds = existingFsDocs.map((d) => d.id);
      deletedCount = new Set([...visibleSeeds.map((s) => s.id), ...fsIds]).size;
      if (fsIds.length > 0) {
        await deleteFirestoreQuestionDocsChunked(fsIds);
      }
      await syncQuestionBankStateToFirestore({
        hideAllSeedQuestions: true,
        hiddenSeedIds: [],
      });
    } else {
      const matchingFsIds = existingFsDocs.filter((d) => d.subjectId === scopeSubject).map((d) => d.id);
      const matchingSeeds = visibleSeeds.filter((s) => s.subjectId === scopeSubject).map((s) => s.id);
      deletedCount = new Set([...matchingFsIds, ...matchingSeeds]).size;
      if (matchingFsIds.length > 0) {
        await deleteFirestoreQuestionDocsChunked(matchingFsIds);
      }
      if (matchingSeeds.length > 0 && !bankState.hideAllSeedQuestions) {
        const mergedHidden = Array.from(new Set([...bankState.hiddenSeedIds, ...matchingSeeds]));
        await syncQuestionBankStateToFirestore({
          hideAllSeedQuestions: false,
          hiddenSeedIds: mergedHidden,
        });
      }
    }
  } else {
    const targetIds = Array.from(new Set(params.ids || [])).filter(Boolean);
    deletedCount = targetIds.length;
    const fsTargets = targetIds.filter((id) => existingFsDocs.some((d) => d.id === id));
    if (fsTargets.length > 0) {
      await deleteFirestoreQuestionDocsChunked(fsTargets);
    }
    const seedTargets = targetIds.filter((id) => SEED_QUESTION_ID_SET.has(id));
    if (seedTargets.length > 0 && !bankState.hideAllSeedQuestions) {
      const mergedHidden = Array.from(new Set([...bankState.hiddenSeedIds, ...seedTargets]));
      await syncQuestionBankStateToFirestore({
        hideAllSeedQuestions: false,
        hiddenSeedIds: mergedHidden,
      });
    }
  }

  return deletedCount;
}

export async function adminBulkDeleteQuestionsData(
  token: string,
  params: { ids?: string[]; deleteAll?: boolean; subjectId?: string },
): Promise<{ deletedCount: number }> {
  if (await isBackendAvailable()) {
    const res = (await adminFetchServer(token, '/api/admin/questions/bulk-delete', {
      method: 'POST',
      body: JSON.stringify(params),
    })) as { deletedCount: number };
    await applyBulkDeleteToFirestore(params).catch(() => undefined);
    return res;
  }

  const admin = await verifyStaticAdmin();
  const scopeSubject = params.subjectId && params.subjectId !== 'all' ? params.subjectId : null;
  const deletedCount = await applyBulkDeleteToFirestore(params);

  await logStaticAdminAudit(
    admin,
    params.deleteAll ? 'DELETE_ALL_QUESTIONS' : 'BULK_DELETE_QUESTIONS',
    'questions',
    scopeSubject ?? 'bulk_questions',
    `${params.deleteAll ? 'Deleted all' : 'Bulk deleted'} ${deletedCount} questions${scopeSubject ? ` in ${scopeSubject}` : ''}`,
  );

  return { deletedCount };
}

export async function adminRestoreDemoQuestionsData(
  token: string,
): Promise<{ restoredCount: number }> {
  if (await isBackendAvailable()) {
    const res = (await adminFetchServer(token, '/api/admin/questions/restore-demo', {
      method: 'POST',
      body: JSON.stringify({}),
    })) as { restoredCount: number };
    await syncQuestionBankStateToFirestore({
      hideAllSeedQuestions: false,
      hiddenSeedIds: [],
    }).catch(() => undefined);
    return res;
  }

  const admin = await verifyStaticAdmin();
  const bankState = await readQuestionBankStateFromFirestore();
  const visibleBefore = filterVisibleSeedQuestions(SEED_QUESTIONS, bankState).length;
  const restoredCount = SEED_QUESTIONS.length - visibleBefore;

  await syncQuestionBankStateToFirestore({
    hideAllSeedQuestions: false,
    hiddenSeedIds: [],
  });

  await logStaticAdminAudit(
    admin,
    'RESTORE_DEMO_QUESTIONS',
    'questions',
    'demo_seed_bank',
    `Restored ${restoredCount} built-in mock sample questions`,
  );

  return { restoredCount };
}

async function applyBulkStatusToFirestore(params: {
  ids?: string[];
  applyToAll?: boolean;
  subjectId?: string;
  status: QuestionStatus;
  actorEmail?: string;
}): Promise<number> {
  const scopeSubject = params.subjectId && params.subjectId !== 'all' ? params.subjectId : null;
  const [qSnap, bankState] = await Promise.all([
    getDocs(collection(db, 'questions')).catch(() => null),
    readQuestionBankStateFromFirestore(),
  ]);

  const existingFsDocs = qSnap
    ? qSnap.docs.map((d) => ({
        id: String(d.data().id || d.id),
        subjectId: String(d.data().subjectId || ''),
      }))
    : [];
  const existingFsIdSet = new Set(existingFsDocs.map((d) => d.id));
  const visibleSeeds = filterVisibleSeedQuestions(SEED_QUESTIONS, bankState);
  const targetIdSet = new Set((params.ids || []).filter(Boolean));

  const fsToUpdateIds = existingFsDocs
    .filter((d) =>
      params.applyToAll ? !scopeSubject || d.subjectId === scopeSubject : targetIdSet.has(d.id),
    )
    .map((d) => d.id);

  const seedsToMaterialize = visibleSeeds.filter(
    (s) =>
      !existingFsIdSet.has(s.id) &&
      (params.applyToAll ? !scopeSubject || s.subjectId === scopeSubject : targetIdSet.has(s.id)),
  );

  for (let i = 0; i < fsToUpdateIds.length; i += 150) {
    const chunk = fsToUpdateIds.slice(i, i + 150);
    const batch = writeBatch(db);
    for (const qId of chunk) {
      batch.update(doc(db, 'questions', qId), {
        status: params.status,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }

  for (let i = 0; i < seedsToMaterialize.length; i += 100) {
    const chunk = seedsToMaterialize.slice(i, i + 100);
    const batch = writeBatch(db);
    for (const s of chunk) {
      batch.set(doc(db, 'questions', s.id), {
        id: s.id,
        subjectId: s.subjectId,
        topicId: s.topicId,
        stem: s.stem,
        optionA: s.optionA,
        optionB: s.optionB,
        optionC: s.optionC,
        optionD: s.optionD,
        imageUrl: s.imageUrl || '',
        status: params.status,
        isDemo: s.isDemo,
        createdBy: (params.actorEmail || s.createdBy || 'admin').slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'question_keys', s.id), {
        questionId: s.id,
        correctOption: s.correctOption,
        explanation: s.explanation || '',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }

  return fsToUpdateIds.length + seedsToMaterialize.length;
}

export async function adminBulkUpdateQuestionStatusData(
  token: string,
  params: {
    ids?: string[];
    applyToAll?: boolean;
    subjectId?: string;
    status: QuestionStatus;
  },
): Promise<{ updatedCount: number }> {
  if (await isBackendAvailable()) {
    const res = (await adminFetchServer(token, '/api/admin/questions/bulk-status', {
      method: 'POST',
      body: JSON.stringify(params),
    })) as { updatedCount: number; updatedQuestions?: QuestionFull[] };
    await applyBulkStatusToFirestore(params).catch(() => undefined);
    return { updatedCount: res.updatedCount };
  }

  const admin = await verifyStaticAdmin();
  const scopeSubject = params.subjectId && params.subjectId !== 'all' ? params.subjectId : null;
  const updatedCount = await applyBulkStatusToFirestore({
    ...params,
    actorEmail: admin.email,
  });

  await logStaticAdminAudit(
    admin,
    'BULK_UPDATE_QUESTION_STATUS',
    'questions',
    scopeSubject ?? 'bulk_questions',
    `Set ${updatedCount} question(s) to ${params.status}${scopeSubject ? ` in ${scopeSubject}` : ''}`,
  );

  return { updatedCount };
}

export async function adminDeleteTopicData(token: string, topicId: string): Promise<void> {
  if (await isBackendAvailable()) {
    await adminFetchServer(token, `/api/admin/topics/${encodeURIComponent(topicId)}`, {
      method: 'DELETE',
    });
  } else {
    const admin = await verifyStaticAdmin();
    await logStaticAdminAudit(admin, 'DELETE_TOPIC', 'topics', topicId, `Deleted topic ${topicId}`);
  }

  try {
    const [topSnap, qSnap] = await Promise.all([
      getDocs(collection(db, 'topics')).catch(() => null),
      getDocs(query(collection(db, 'questions'), where('topicId', '==', topicId))).catch(() => null),
    ]);
    const targetDoc = topSnap?.docs.find((d) => String(d.data().id || d.id) === topicId);
    const subjectId = targetDoc ? String(targetDoc.data().subjectId || '') : '';
    const fallbackTopicId = subjectId === 'eng' ? 'top_eng_comp' : `${subjectId || 'gen'}_general`;
    if (qSnap && !qSnap.empty) {
      for (let i = 0; i < qSnap.docs.length; i += 150) {
        const chunk = qSnap.docs.slice(i, i + 150);
        const batch = writeBatch(db);
        for (const qDoc of chunk) {
          batch.update(doc(db, 'questions', qDoc.id), {
            topicId: fallbackTopicId,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    }
    await deleteDoc(doc(db, 'topics', topicId)).catch(() => undefined);
  } catch {
    // Best-effort Firestore cleanup when backend handles authoritative state
  }
}

async function syncBatchQuestionsToFirestore(questions: QuestionFull[]): Promise<void> {
  if (questions.length === 0) return;
  const qSnap = await getDocs(collection(db, 'questions')).catch(() => null);
  const existingFsIds = new Set(qSnap ? qSnap.docs.map((d) => String(d.data().id || d.id)) : []);

  for (let i = 0; i < questions.length; i += 150) {
    const chunk = questions.slice(i, i + 150);
    const batch = writeBatch(db);
    for (const q of chunk) {
      if (existingFsIds.has(q.id)) {
        batch.update(doc(db, 'questions', q.id), {
          subjectId: q.subjectId,
          topicId: q.topicId,
          stem: q.stem,
          optionA: q.optionA,
          optionB: q.optionB,
          optionC: q.optionC,
          optionD: q.optionD,
          imageUrl: q.imageUrl || '',
          status: q.status,
          isDemo: q.isDemo,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'questions', q.id), {
          id: q.id,
          subjectId: q.subjectId,
          topicId: q.topicId,
          stem: q.stem,
          optionA: q.optionA,
          optionB: q.optionB,
          optionC: q.optionC,
          optionD: q.optionD,
          imageUrl: q.imageUrl || '',
          status: q.status,
          isDemo: q.isDemo,
          createdBy: (q.createdBy || 'admin').slice(0, 128),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'question_keys', q.id), {
        questionId: q.id,
        correctOption: q.correctOption,
        explanation: q.explanation || '',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }
}

export async function adminImportCsvData(
  token: string,
  csvText: string,
  isDemo: boolean,
  importMode: CsvImportMode = 'upsert',
  statusOverride: CsvStatusOverride = 'csv',
  rowStatuses?: Record<number, QuestionStatus>,
): Promise<{
  importedCount: number;
  insertedCount?: number;
  updatedCount?: number;
  replacedCount?: number;
  errors: { rowNumber: number; message: string }[];
}> {
  if (await isBackendAvailable()) {
    const res = (await adminFetchServer(token, '/api/admin/questions/import-csv', {
      method: 'POST',
      body: JSON.stringify({ csvText, isDemo, importMode, statusOverride, rowStatuses }),
    })) as {
      importedCount: number;
      insertedCount?: number;
      updatedCount?: number;
      replacedCount?: number;
      importedQuestions?: QuestionFull[];
      errors: { rowNumber: number; message: string }[];
    };

    if (res.importedQuestions && res.importedQuestions.length > 0) {
      if (importMode === 'replace_all') {
        await applyBulkDeleteToFirestore({ deleteAll: true }).catch(() => undefined);
      } else if (importMode === 'replace_subjects') {
        const subjectIds = Array.from(new Set(res.importedQuestions.map((q) => q.subjectId)));
        for (const subId of subjectIds) {
          await applyBulkDeleteToFirestore({ deleteAll: true, subjectId: subId }).catch(() => undefined);
        }
      }
      await syncBatchQuestionsToFirestore(res.importedQuestions).catch(() => undefined);
    }

    return res;
  }

  const admin = await verifyStaticAdmin();
  const [subSnap, topSnap, qSnap, bankState] = await Promise.all([
    getDocs(collection(db, 'subjects')).catch(() => null),
    getDocs(collection(db, 'topics')).catch(() => null),
    getDocs(collection(db, 'questions')).catch(() => null),
    readQuestionBankStateFromFirestore(),
  ]);

  const subjects = mergeById(
    SEED_SUBJECTS,
    subSnap ? subSnap.docs.map((d) => ({ ...(d.data() as Subject), id: String(d.data().id || d.id) })) : [],
  );
  const topics = mergeById(
    SEED_TOPICS,
    topSnap ? topSnap.docs.map((d) => ({ ...(d.data() as Topic), id: String(d.data().id || d.id) })) : [],
  ).filter((t) => !isCopyrightHintChapterTopic(t.subjectId, t));

  const subjectCodeToId: Record<string, string> = {};
  for (const s of subjects) {
    subjectCodeToId[s.code.toUpperCase()] = s.id;
  }

  const parsed = parseQuestionImportCsv(csvText, subjectCodeToId, statusOverride, rowStatuses);
  if (parsed.validRows.length === 0) {
    throw new Error(parsed.errors[0]?.message || 'No valid question rows found in CSV.');
  }

  const existingFsDocs: Array<{ id: string; subjectId: string; stem: string }> = qSnap
    ? qSnap.docs.map((d) => ({
        id: String(d.data().id || d.id),
        subjectId: String(d.data().subjectId || ''),
        stem: String(d.data().stem || ''),
      }))
    : [];
  const existingFsIds = new Set(existingFsDocs.map((d) => d.id));
  let visibleSeeds = filterVisibleSeedQuestions(SEED_QUESTIONS, bankState);
  let replacedCount = 0;

  if (importMode === 'replace_all') {
    replacedCount = new Set([
      ...existingFsDocs.map((d) => d.id),
      ...visibleSeeds.map((s) => s.id),
    ]).size;
    if (existingFsDocs.length > 0) {
      await deleteFirestoreQuestionDocsChunked(existingFsDocs.map((d) => d.id));
      existingFsIds.clear();
    }
    await syncQuestionBankStateToFirestore({
      hideAllSeedQuestions: true,
      hiddenSeedIds: [],
    });
    visibleSeeds = [];
  } else if (importMode === 'replace_subjects') {
    const targetSubjects = new Set(parsed.validRows.map((r) => subjectCodeToId[r.subjectCode.toUpperCase()]));
    const fsToRemove = existingFsDocs.filter((d) => targetSubjects.has(d.subjectId)).map((d) => d.id);
    const seedsToRemove = visibleSeeds.filter((s) => targetSubjects.has(s.subjectId)).map((s) => s.id);
    replacedCount = new Set([...fsToRemove, ...seedsToRemove]).size;
    if (fsToRemove.length > 0) {
      await deleteFirestoreQuestionDocsChunked(fsToRemove);
      for (const rId of fsToRemove) existingFsIds.delete(rId);
    }
    if (seedsToRemove.length > 0 && !bankState.hideAllSeedQuestions) {
      const mergedHidden = Array.from(new Set([...bankState.hiddenSeedIds, ...seedsToRemove]));
      await syncQuestionBankStateToFirestore({
        hideAllSeedQuestions: false,
        hiddenSeedIds: mergedHidden,
      });
      const hiddenSet = new Set(mergedHidden);
      visibleSeeds = SEED_QUESTIONS.filter((s) => !hiddenSet.has(s.id));
    }
  }

  // Build active match indexes for upsert mode
  const existingAll = mergeById(
    visibleSeeds.map((s) => ({ id: s.id, subjectId: s.subjectId, stem: s.stem })),
    importMode === 'replace_all'
      ? []
      : existingFsDocs.filter((d) => existingFsIds.has(d.id)),
  );
  const byIdMap = new Map<string, string>();
  const byStemMap = new Map<string, string>();
  for (const item of existingAll) {
    byIdMap.set(item.id, item.id);
    byStemMap.set(`${item.subjectId}::${normalizeStemForMatch(item.stem)}`, item.id);
  }

  const knownTopics = [...topics];
  const createdTopics: Topic[] = [];
  const prepared: Array<{ question: QuestionFull; isFsUpdate: boolean }> = [];
  let insertedCount = 0;
  let updatedCount = 0;

  for (const row of parsed.validRows) {
    const subId = subjectCodeToId[row.subjectCode.toUpperCase()];
    if (!subId) continue;

    const safeTopicName = sanitizeTopicNameForSubject(subId, row.topicName);
    const candidateTopicId = sanitizeSlugId(`${subId}_${safeTopicName}`, 'top');
    let topic = knownTopics.find(
      (t) =>
        t.id === candidateTopicId ||
        (t.subjectId === subId &&
          (t.name.toLowerCase() === safeTopicName.toLowerCase() || t.id === safeTopicName)),
    );
    if (!topic) {
      topic = {
        id: candidateTopicId,
        subjectId: subId,
        name: safeTopicName,
        isActive: true,
      };
      knownTopics.push(topic);
      createdTopics.push(topic);
    }

    const stemKey = `${subId}::${normalizeStemForMatch(row.stem)}`;
    let matchedId: string | undefined;
    if (importMode === 'upsert') {
      if (row.questionId && byIdMap.has(row.questionId)) {
        matchedId = row.questionId;
      } else if (byStemMap.has(stemKey)) {
        matchedId = byStemMap.get(stemKey);
      }
    }

    const id = matchedId || (row.questionId && !existingFsIds.has(row.questionId) ? row.questionId : generateIdClient('q_csv'));
    const isFsUpdate = existingFsIds.has(id);

    if (matchedId) {
      updatedCount++;
    } else {
      insertedCount++;
      byIdMap.set(id, id);
      byStemMap.set(stemKey, id);
    }

    prepared.push({
      question: {
        id,
        subjectId: subId,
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
        isDemo,
        createdBy: admin.email.slice(0, 128),
      },
      isFsUpdate,
    });
  }

  for (const newTopic of createdTopics) {
    await syncTopicToFirestore(newTopic).catch(() => undefined);
  }

  for (let i = 0; i < prepared.length; i += 150) {
    const chunk = prepared.slice(i, i + 150);
    const batch = writeBatch(db);
    for (const { question: q, isFsUpdate } of chunk) {
      if (isFsUpdate) {
        batch.update(doc(db, 'questions', q.id), {
          subjectId: q.subjectId,
          topicId: q.topicId,
          stem: q.stem,
          optionA: q.optionA,
          optionB: q.optionB,
          optionC: q.optionC,
          optionD: q.optionD,
          imageUrl: q.imageUrl || '',
          status: q.status,
          isDemo: q.isDemo,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'questions', q.id), {
          id: q.id,
          subjectId: q.subjectId,
          topicId: q.topicId,
          stem: q.stem,
          optionA: q.optionA,
          optionB: q.optionB,
          optionC: q.optionC,
          optionD: q.optionD,
          imageUrl: q.imageUrl || '',
          status: q.status,
          isDemo: q.isDemo,
          createdBy: (q.createdBy || admin.email).slice(0, 128),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'question_keys', q.id), {
        questionId: q.id,
        correctOption: q.correctOption,
        explanation: q.explanation || '',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }

  const importedCount = prepared.length;
  await logStaticAdminAudit(
    admin,
    'IMPORT_QUESTIONS_CSV',
    'questions',
    prepared[0]?.question.id ?? 'csv_batch',
    `CSV import (${importMode}): ${insertedCount} added, ${updatedCount} updated, ${replacedCount} replaced (${parsed.errors.length} skipped)`,
  );

  return {
    importedCount,
    insertedCount,
    updatedCount,
    replacedCount,
    errors: parsed.errors,
  };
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

  const admin = await verifyStaticAdmin();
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
  await logStaticAdminAudit(
    admin,
    'UPDATE_EXAM_CONFIG',
    'examinations',
    exam.id,
    `Updated exam config: ${exam.totalQuestions} questions, ${exam.durationMinutes} min, published=${exam.isPublished}`,
  );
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

  await logStaticAdminAudit(
    admin,
    'UPSERT_ADMINISTRATOR',
    'administrators',
    email,
    `Set administrator ${email} role=${payload.role} active=${payload.isActive}`,
  );
}

export async function adminSaveSettingsData(
  token: string,
  payload: Partial<
    Pick<
      SystemSettings,
      | 'platformName'
      | 'examYear'
      | 'retentionDays'
      | 'siteLive'
      | 'maintenanceMessage'
      | 'ownerName'
      | 'ownerBio'
      | 'contactInfo'
      | 'ownerPhotoUrl'
      | 'ownerPhotoSize'
      | 'disclaimerText'
    >
  >,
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
    throw new Error('Only a Super Administrator can update platform settings.');
  }

  let baseSettings: SystemSettings = DEFAULT_SYSTEM_SETTINGS;
  try {
    const existingSnap = await getDoc(doc(db, 'system_settings', 'global'));
    if (existingSnap.exists()) {
      const d = existingSnap.data();
      baseSettings = {
        ...DEFAULT_SYSTEM_SETTINGS,
        platformName: String(d.platformName || DEFAULT_SYSTEM_SETTINGS.platformName),
        examYear: Number(d.examYear || DEFAULT_SYSTEM_SETTINGS.examYear),
        retentionDays: Number(d.retentionDays || DEFAULT_SYSTEM_SETTINGS.retentionDays),
        siteLive: d.siteLive !== false,
        maintenanceMessage:
          typeof d.maintenanceMessage === 'string'
            ? d.maintenanceMessage
            : (DEFAULT_SYSTEM_SETTINGS.maintenanceMessage ?? ''),
        ownerName: typeof d.ownerName === 'string' ? d.ownerName : DEFAULT_SYSTEM_SETTINGS.ownerName,
        ownerBio: typeof d.ownerBio === 'string' ? d.ownerBio : DEFAULT_SYSTEM_SETTINGS.ownerBio,
        contactInfo:
          typeof d.contactInfo === 'string' ? d.contactInfo : DEFAULT_SYSTEM_SETTINGS.contactInfo,
        ownerPhotoUrl:
          typeof d.ownerPhotoUrl === 'string'
            ? d.ownerPhotoUrl
            : DEFAULT_SYSTEM_SETTINGS.ownerPhotoUrl,
        ownerPhotoSize:
          d.ownerPhotoSize === 'small' || d.ownerPhotoSize === 'large'
            ? (d.ownerPhotoSize as OwnerPhotoSize)
            : 'medium',
        disclaimerText:
          typeof d.disclaimerText === 'string'
            ? d.disclaimerText
            : DEFAULT_SYSTEM_SETTINGS.disclaimerText,
      };
    }
  } catch {
    // Use defaults if unreadable
  }

  const { settings: nextSettings, error } = normalizeSystemSettingsUpdate(baseSettings, payload);
  if (error) {
    throw new Error(error);
  }

  await syncSystemSettingsToFirestore(nextSettings);
  await logStaticAdminAudit(
    admin,
    'UPDATE_SYSTEM_SETTINGS',
    'system_settings',
    'global',
    `Updated settings: brand (${nextSettings.platformName}), access=${nextSettings.siteLive === false ? 'PAUSED' : 'LIVE'}, owner (${nextSettings.ownerName || 'none'}), retention=${nextSettings.retentionDays}d`,
  );
}

// ------------------------------------------------------------------
// Controlled Platform Upgrade Admin Helpers
// ------------------------------------------------------------------
export async function adminUpdateSubjectData(
  token: string,
  subjectId: string,
  payload: {
    code?: string;
    name?: string;
    isActive?: boolean;
    syllabusVerified?: boolean;
    syllabusNote?: string;
  },
): Promise<Subject> {
  if (!(await isBackendAvailable())) {
    throw new Error('Subject metadata editing requires the live server backend.');
  }
  const res = await adminFetchServer(token, `/api/admin/subjects/${encodeURIComponent(subjectId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  if (res.subject) {
    await syncSubjectToFirestore(res.subject).catch(() => undefined);
  }
  return res.subject as Subject;
}

export async function adminCreateTopicData(
  token: string,
  payload: { subjectId: string; name: string; subtopics?: string[] },
): Promise<Topic> {
  if (!(await isBackendAvailable())) {
    throw new Error('Creating topics with subtopics requires the live server backend.');
  }
  const res = await adminFetchServer(token, '/api/admin/topics', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (res.topic) {
    await syncTopicToFirestore(res.topic).catch(() => undefined);
  }
  return res.topic as Topic;
}

export async function adminUpdateTopicData(
  token: string,
  topicId: string,
  payload: { name?: string; subtopics?: string[]; isActive?: boolean },
): Promise<Topic> {
  if (!(await isBackendAvailable())) {
    throw new Error('Updating topics requires the live server backend.');
  }
  const res = await adminFetchServer(token, `/api/admin/topics/${encodeURIComponent(topicId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  if (res.topic) {
    await syncTopicToFirestore(res.topic).catch(() => undefined);
  }
  return res.topic as Topic;
}

export async function adminFetchDuplicateQuestionsData(
  token: string,
  subjectId?: string,
): Promise<{ pairs: DuplicatePair[]; count: number }> {
  if (!(await isBackendAvailable())) {
    return { pairs: [], count: 0 };
  }
  const qs = subjectId && subjectId !== 'all' ? `?subjectId=${encodeURIComponent(subjectId)}` : '';
  return (await adminFetchServer(token, `/api/admin/questions/duplicates${qs}`)) as {
    pairs: DuplicatePair[];
    count: number;
  };
}

export async function adminTransitionQuestionWorkflowData(
  token: string,
  questionId: string,
  payload: { nextStatus: QuestionStatus; validationChecks?: QuestionValidationChecks },
): Promise<QuestionFull> {
  if (!(await isBackendAvailable())) {
    throw new Error('Workflow transitions require the live server backend.');
  }
  const res = await adminFetchServer(token, `/api/admin/questions/${encodeURIComponent(questionId)}/workflow`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (res.question) {
    await syncQuestionToFirestore(res.question).catch(() => undefined);
  }
  return res.question as QuestionFull;
}

export async function adminFetchReferenceBooksData(token: string): Promise<ReferenceBook[]> {
  if (!(await isBackendAvailable(true))) return [];
  const res = await adminFetchServer(token, '/api/admin/reference-books');
  return (res.books || []) as ReferenceBook[];
}

export async function adminCreateReferenceBookData(
  token: string,
  payload: { title: string; author: string; subjectId: string; academicSession?: string; notes?: string },
): Promise<{ book: ReferenceBook }> {
  if (!(await isBackendAvailable(true))) {
    throw new Error('Unable to reach the server to save reference books. Please refresh and try again.');
  }
  return (await adminFetchServer(token, '/api/admin/reference-books', {
    method: 'POST',
    body: JSON.stringify(payload),
  })) as { book: ReferenceBook };
}

export async function adminDeleteReferenceBookData(
  token: string,
  bookId: string,
): Promise<{ deleted: true; bookId: string }> {
  if (!(await isBackendAvailable(true))) {
    throw new Error('Unable to reach the server to manage reference books. Please refresh and try again.');
  }
  return (await adminFetchServer(token, `/api/admin/reference-books/${encodeURIComponent(bookId)}`, {
    method: 'DELETE',
  })) as { deleted: true; bookId: string };
}

export async function adminExtractPdfTextData(
  token: string,
  file: File,
): Promise<{ text: string; totalPages: number; truncated: boolean }> {
  if (!(await isBackendAvailable(true))) {
    throw new Error('Unable to reach the server to extract PDF text. Please refresh and try again.');
  }
  const res = await fetch('/api/admin/reference-books/extract-pdf', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/pdf',
      Authorization: `Bearer ${token}`,
    },
    body: file,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || 'Unable to extract text from PDF.');
  }
  return json as { text: string; totalPages: number; truncated: boolean };
}

export async function adminExtractDocxTextData(
  token: string,
  file: File,
): Promise<{ text: string; truncated: boolean }> {
  if (!(await isBackendAvailable(true))) {
    throw new Error('Unable to reach the server to extract Word document text. Please refresh and try again.');
  }
  const res = await fetch('/api/admin/reference-books/extract-docx', {
    method: 'POST',
    headers: {
      'Content-Type':
        file.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      Authorization: `Bearer ${token}`,
    },
    body: file,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || 'Unable to extract text from Word document.');
  }
  return json as { text: string; truncated: boolean };
}

export async function adminAddReferenceChunkData(
  token: string,
  bookId: string,
  payload: { label: string; chapter?: string; pageRange?: string; content: string; subjectIdCheck?: string },
): Promise<{ book: ReferenceBook }> {
  if (!(await isBackendAvailable(true))) {
    throw new Error('Unable to reach the server to save this excerpt. Please refresh and try again.');
  }
  return (await adminFetchServer(token, `/api/admin/reference-books/${encodeURIComponent(bookId)}/chunks`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })) as { book: ReferenceBook };
}

export async function adminDeleteReferenceChunkData(
  token: string,
  bookId: string,
  chunkId: string,
): Promise<{ book: ReferenceBook }> {
  if (!(await isBackendAvailable(true))) {
    throw new Error('Unable to reach the server to remove this excerpt. Please refresh and try again.');
  }
  return (await adminFetchServer(
    token,
    `/api/admin/reference-books/${encodeURIComponent(bookId)}/chunks/${encodeURIComponent(chunkId)}`,
    { method: 'DELETE' },
  )) as { book: ReferenceBook };
}

export async function adminGenerateAiDraftsData(
  token: string,
  payload: {
    subjectId: string;
    topicId: string;
    subtopic?: string;
    difficulty: QuestionDifficulty;
    count: number;
    questionStyle?: 'standard_utme' | 'comprehension' | 'application' | 'conceptual';
    referenceBookId?: string;
    referenceChunkId?: string;
    customGuidance?: string;
  },
): Promise<{
  generatedCount: number;
  questions: QuestionFull[];
  duplicateWarnings: DuplicatePair[];
  usedReferenceChunk: boolean;
}> {
  if (!(await isBackendAvailable(true))) {
    throw new Error(
      'Unable to reach the server for AI question generation. Please refresh the page and try again.',
    );
  }
  return (await adminFetchServer(token, '/api/admin/ai/generate-questions', {
    method: 'POST',
    body: JSON.stringify(payload),
  })) as {
    generatedCount: number;
    questions: QuestionFull[];
    duplicateWarnings: DuplicatePair[];
    usedReferenceChunk: boolean;
  };
}

export async function adminSaveDepartmentWithMetadataData(
  token: string,
  editingDeptId: string | null,
  payload: {
    name: string;
    faculty: string;
    ibassReference: string;
    subjectIds: string[];
    isActive: boolean;
    notes?: string;
    guidanceType?: CombinationGuidanceType;
    verificationStatus?: CombinationVerificationStatus;
    verificationSource?: string;
    verificationDate?: string;
    academicSession?: string;
    alternativeSubjectIds?: string[];
  },
): Promise<void> {
  if (await isBackendAvailable()) {
    const res = editingDeptId
      ? await adminFetchServer(token, `/api/admin/departments/${encodeURIComponent(editingDeptId)}`, {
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
  return adminSaveDepartmentData(token, editingDeptId, payload);
}

// ------------------------------------------------------------------
// Direct Messages (Public Send + Admin Inbox)
// ------------------------------------------------------------------
export async function submitDirectMessageData(payload: {
  senderName?: string;
  senderContact?: string;
  message: string;
}): Promise<DirectMessageRecord> {
  const check = validateDirectMessageInput(payload);
  if (!check.valid) {
    throw new Error(check.error || 'Please enter a valid message.');
  }
  const cleanPayload = {
    senderName: check.cleaned.senderName
      ? formatProfessionalTitleCase(check.cleaned.senderName)
      : 'Anonymous Student',
    senderContact: check.cleaned.senderContact,
    message: check.cleaned.message,
  };

  if (await isBackendAvailable()) {
    const res = await fetch('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanPayload),
    });
    const data = await res.json();
    if (!res.ok || !data.message) {
      throw new Error(data.error || 'Unable to send your message right now. Please try again.');
    }
    const created = data.message as DirectMessageRecord;
    void syncDirectMessageToFirestore(created).catch(() => undefined);
    return created;
  }

  const created: DirectMessageRecord = {
    id: generateIdClient('msg'),
    senderName: cleanPayload.senderName,
    senderContact: cleanPayload.senderContact,
    message: cleanPayload.message,
    status: 'unread',
    createdAt: new Date().toISOString(),
  };
  await syncDirectMessageToFirestore(created);
  return created;
}

export async function adminFetchMessagesData(
  token: string,
): Promise<{ messages: DirectMessageRecord[]; unreadCount: number }> {
  if (await isBackendAvailable()) {
    return (await adminFetchServer(token, '/api/admin/messages')) as {
      messages: DirectMessageRecord[];
      unreadCount: number;
    };
  }
  await verifyStaticAdmin();
  const snap = await getDocs(collection(db, 'direct_messages'));
  const messages: DirectMessageRecord[] = snap.docs
    .map((d) => {
      const md = d.data();
      return {
        id: String(md.id || d.id),
        senderName: String(md.senderName || 'Anonymous Student'),
        senderContact: typeof md.senderContact === 'string' ? md.senderContact : '',
        message: String(md.message || ''),
        status: md.status === 'read' ? 'read' : 'unread',
        createdAt: toIsoString(md.createdAt),
      } satisfies DirectMessageRecord;
    })
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return {
    messages,
    unreadCount: messages.filter((m) => m.status === 'unread').length,
  };
}

export async function adminUpdateMessageStatusData(
  token: string,
  messageId: string,
  status: DirectMessageStatus,
): Promise<void> {
  if (await isBackendAvailable()) {
    await adminFetchServer(token, `/api/admin/messages/${encodeURIComponent(messageId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await updateDirectMessageStatusInFirestore(messageId, status).catch(() => undefined);
    return;
  }
  await verifyStaticAdmin();
  await updateDirectMessageStatusInFirestore(messageId, status);
}

export async function adminDeleteMessageData(
  token: string,
  messageId: string,
): Promise<void> {
  if (await isBackendAvailable()) {
    await adminFetchServer(token, `/api/admin/messages/${encodeURIComponent(messageId)}`, {
      method: 'DELETE',
    });
    await deleteDirectMessageFromFirestore(messageId).catch(() => undefined);
    return;
  }
  await verifyStaticAdmin();
  await deleteDirectMessageFromFirestore(messageId);
}

async function deleteAllDocsInCollection(collectionName: string): Promise<number> {
  const snap = await getDocs(collection(db, collectionName));
  if (snap.empty) return 0;
  let deleted = 0;
  const docs = snap.docs;
  for (let i = 0; i < docs.length; i += 400) {
    const batch = writeBatch(db);
    const slice = docs.slice(i, i + 400);
    for (const d of slice) {
      batch.delete(d.ref);
    }
    await batch.commit();
    deleted += slice.length;
  }
  return deleted;
}

export async function adminClearPracticeData(token: string): Promise<{
  serverCleared: boolean;
  firestoreDeleted: number;
}> {
  let serverCleared = false;
  if (await isBackendAvailable(true)) {
    await adminFetchServer(token, '/api/admin/practice-data/clear', {
      method: 'POST',
    });
    serverCleared = true;
  } else {
    await verifyStaticAdmin();
  }

  let firestoreDeleted = 0;
  if (auth.currentUser) {
    const collections = [
      'attempt_answers',
      'examination_results',
      'examination_attempts',
      'guest_recovery_tokens',
    ];
    for (const name of collections) {
      firestoreDeleted += await deleteAllDocsInCollection(name).catch(() => 0);
    }
  }

  return { serverCleared, firestoreDeleted };
}

export async function adminClearAuditLogsData(token: string): Promise<{
  serverCleared: boolean;
  firestoreDeleted: number;
}> {
  let serverCleared = false;
  if (await isBackendAvailable(true)) {
    await adminFetchServer(token, '/api/admin/audit-logs/clear', {
      method: 'POST',
    });
    serverCleared = true;
  } else {
    await verifyStaticAdmin();
  }

  let firestoreDeleted = 0;
  if (auth.currentUser) {
    firestoreDeleted += await deleteAllDocsInCollection('audit_logs').catch(() => 0);
  }

  return { serverCleared, firestoreDeleted };
}
