import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import mammoth from 'mammoth';
import { createServer as createViteServer } from 'vite';
import { createRateLimiter } from './server/rateLimiter.ts';
import {
  AiServiceError,
  generateDraftQuestionsWithGemini,
} from './server/questionAi.ts';
import {
  addDirectMessageInStore,
  addReferenceChunkToBook,
  BOOTSTRAPPED_OWNER_DISPLAY_NAME,
  BOOTSTRAPPED_OWNER_EMAIL,
  bulkDeleteQuestionsFromStore,
  bulkUpdateQuestionStatusInStore,
  clearAuditLogsInStore,
  clearPracticeDataInStore,
  createGuestSessionRecord,
  createReferenceBookInStore,
  deleteDirectMessageFromStore,
  deleteReferenceBookFromStore,
  deleteReferenceChunkFromBook,
  deleteTopicFromStore,
  finalizeAttemptOnServer,
  generateEntityId,
  getActiveAttemptStatus,
  getDbState,
  getDuplicatePairsReport,
  getExposureAnalyticsSummary,
  hashRecoveryCode,
  importQuestionsCsvToStore,
  listDirectMessagesInStore,
  persistState,
  recordAuditLog,
  restoreDemoQuestionsInStore,
  saveAiDraftQuestionsToStore,
  signToken,
  startFullUtmeAttempt,
  updateDirectMessageStatusInStore,
  updateQuestionWorkflowStatus,
  updateSubjectInStore,
  updateTopicInStore,
  upsertCombinationMetadataInStore,
  verifySignedToken,
} from './server/store.ts';
import type {
  AdminAttemptSummary,
  AdminRole,
  AttemptAnswerState,
  CombinationGuidanceType,
  CombinationVerificationStatus,
  CsvImportMode,
  Department,
  DepartmentSubjectCombination,
  ExaminationConfig,
  OptionLetter,
  QuestionDifficulty,
  QuestionFull,
  QuestionStatus,
  Subject,
} from './src/types/cbt.ts';
import { validateDepartmentCombination } from './src/utils/examLogic.ts';
import { formatProfessionalTitleCase, normalizeLookupKey } from './src/utils/textFormat.ts';
import {
  isValidEntityId,
  normalizeRecoveryCode,
  normalizeSystemSettingsUpdate,
  RECOVERY_CODE_PATTERN,
  sanitizeImageUrl,
  sanitizeSlugId,
  stripLegacyDemoPrefix,
  SUBJECT_CODE_PATTERN,
  validateDirectMessageInput,
  validateQuestionInput,
  validateStudentName,
} from './src/utils/validation.ts';

const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
if (fs.existsSync(firebaseConfigPath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as { projectId?: string };
    firebaseProjectId = parsed.projectId ?? '';
  } catch {
    firebaseProjectId = '';
  }
}

const adminApp =
  firebaseProjectId && firebaseProjectId !== 'remixed-project-id'
    ? getApps().length
      ? getApp()
      : initializeApp({ projectId: firebaseProjectId })
    : null;

interface AuthenticatedAdmin {
  uid: string;
  email: string;
  role: AdminRole;
  displayName: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    adminUser?: AuthenticatedAdmin;
  }
}

async function requireAdmin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): Promise<void> {
  try {
    if (!adminApp) {
      res.status(503).json({ error: 'Firebase Authentication is not initialized yet.' });
      return;
    }
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Administrator authentication required.' });
      return;
    }
    const decoded = await getAuth(adminApp).verifyIdToken(token);
    if (!decoded.email || decoded.email_verified !== true) {
      res.status(403).json({ error: 'A verified email account is required for administrator access.' });
      return;
    }

    const email = decoded.email.toLowerCase();
    const state = getDbState();
    const adminRec = state.administrators[email];

    if (email === BOOTSTRAPPED_OWNER_EMAIL) {
      req.adminUser = {
        uid: decoded.uid,
        email,
        role: 'super_admin',
        displayName: adminRec?.displayName || BOOTSTRAPPED_OWNER_DISPLAY_NAME,
      };
      next();
      return;
    }

    if (!adminRec || !adminRec.isActive) {
      res.status(403).json({ error: 'Your account is not authorized as a platform administrator.' });
      return;
    }

    req.adminUser = {
      uid: decoded.uid,
      email,
      role: adminRec.role,
      displayName: adminRec.displayName || decoded.name || email,
    };
    next();
  } catch (err) {
    console.error('Admin auth verification error:', err);
    res.status(401).json({ error: 'Invalid or expired administrator session.' });
  }
}

function requireSuperAdmin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void {
  if (!req.adminUser || req.adminUser.role !== 'super_admin') {
    res.status(403).json({ error: 'Super Administrator role required for this operation.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  const jsonParser2mb = express.json({ limit: '2mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/admin/reference-books/extract-docx') {
      return next();
    }
    return jsonParser2mb(req, res, next);
  });

  // Rate limiters
  const generalLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 180, keyPrefix: 'gen' });
  const recoveryLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 15, keyPrefix: 'rec' });
  const examStartLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20, keyPrefix: 'start' });
  const directMessageLimiter = createRateLimiter({ windowMs: 10 * 60_000, maxRequests: 5, keyPrefix: 'msg' });

  app.use('/api', generalLimiter);

  // ------------------------------------------------------------------
  // Public Health, Time & Sanitized Catalog
  // ------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, serverNowMs: Date.now() });
  });

  app.get('/api/time', (_req, res) => {
    res.json({ serverNowMs: Date.now() });
  });

  app.get('/api/catalog', (_req, res) => {
    const state = getDbState();
    const activeSubjects = state.subjects.filter((s) => s.isActive);
    const activeDepartments = state.departments.filter((d) => d.isActive);
    const activeCombinations = state.combinations.filter((c) => c.isActive);
    const activeTopics = state.topics.filter((t) => t.isActive);

    const publishedCountsBySubject: Record<string, number> = {};
    for (const q of state.questions) {
      if (q.status === 'published') {
        publishedCountsBySubject[q.subjectId] = (publishedCountsBySubject[q.subjectId] ?? 0) + 1;
      }
    }

    res.json({
      subjects: activeSubjects,
      topics: activeTopics,
      departments: activeDepartments,
      combinations: activeCombinations,
      examination: state.examination,
      systemSettings: state.systemSettings,
      publishedCountsBySubject,
      serverNowMs: Date.now(),
    });
  });

  // Public Direct Message to Platform Admin
  app.post('/api/messages', directMessageLimiter, (req, res) => {
    const check = validateDirectMessageInput({
      senderName: req.body?.senderName,
      senderContact: req.body?.senderContact,
      message: req.body?.message,
    });
    if (!check.valid) {
      res.status(400).json({ error: check.error || 'Please enter a valid message.' });
      return;
    }
    const created = addDirectMessageInStore({
      senderName: check.cleaned.senderName
        ? formatProfessionalTitleCase(check.cleaned.senderName)
        : 'Anonymous Student',
      senderContact: check.cleaned.senderContact,
      message: check.cleaned.message,
    });
    res.status(201).json({ message: created });
  });

  // ------------------------------------------------------------------
  // Guest Student Access & Recovery
  // ------------------------------------------------------------------
  app.post('/api/guest/session', examStartLimiter, (req, res) => {
    const currentSettings = getDbState().systemSettings;
    if (currentSettings.siteLive === false) {
      res.status(503).json({
        error:
          currentSettings.maintenanceMessage?.trim() ||
          'This platform is temporarily paused by the administrator. Please check back shortly.',
        sitePaused: true,
      });
      return;
    }
    const { studentName, departmentId, customDepartmentName, customElectiveSubjectIds } = req.body ?? {};
    const nameCheck = validateStudentName(studentName);
    if (!nameCheck.valid) {
      res.status(400).json({ error: nameCheck.error });
      return;
    }

    const hasValidDeptId = typeof departmentId === 'string' && isValidEntityId(departmentId);
    const hasCustomDept = typeof customDepartmentName === 'string' && customDepartmentName.trim().length >= 2;
    if (!hasValidDeptId && !hasCustomDept) {
      res.status(400).json({ error: 'Please select or enter a valid department or programme.' });
      return;
    }

    const created = createGuestSessionRecord({
      studentName: formatProfessionalTitleCase(nameCheck.cleaned),
      departmentId: hasValidDeptId ? departmentId : undefined,
      customDepartmentName: hasCustomDept ? customDepartmentName : undefined,
      customElectiveSubjectIds: Array.isArray(customElectiveSubjectIds)
        ? customElectiveSubjectIds.filter((s: unknown): s is string => typeof s === 'string')
        : undefined,
    });
    if ('error' in created) {
      res.status(400).json({ error: created.error });
      return;
    }

    res.json(created);
  });

  app.post('/api/guest/recover', recoveryLimiter, (req, res) => {
    const rawCode = typeof req.body?.recoveryCode === 'string' ? req.body.recoveryCode : '';
    const normalized = normalizeRecoveryCode(rawCode);
    if (!RECOVERY_CODE_PATTERN.test(normalized)) {
      res.status(400).json({ error: 'Recovery code must match the format JMB-XXXX-XXXX-XXXX.' });
      return;
    }

    const tokenHash = hashRecoveryCode(normalized);
    const state = getDbState();
    const profile = state.guestsByTokenHash[tokenHash];
    if (!profile) {
      res.status(404).json({ error: 'No practice history was found for that recovery code.' });
      return;
    }

    const results = profile.resultIds
      .map((id) => state.results[id])
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .sort((a, b) => (b.examDateIso > a.examDateIso ? 1 : -1));

    const dept = state.departments.find((d) => d.id === profile.departmentId) ?? null;
    const comb = state.combinations.find((c) => c.departmentId === profile.departmentId) ?? null;

    const guestSessionToken = signToken({
      type: 'guest',
      guestId: profile.guestId,
      recoveryTokenHash: tokenHash,
      iat: Date.now(),
    });

    res.json({
      guestId: profile.guestId,
      guestSessionToken,
      recoveryTokenHash: tokenHash,
      studentName: profile.studentName,
      departmentId: profile.departmentId,
      departmentName: profile.departmentName,
      department: dept,
      combination: comb,
      results,
    });
  });

  // ------------------------------------------------------------------
  // Server-Authoritative CBT Examination Engine
  // ------------------------------------------------------------------
  app.post('/api/exam/start', examStartLimiter, (req, res) => {
    const { guestSessionToken, departmentId, customDepartmentName, customElectiveSubjectIds, studentName } = req.body ?? {};
    const verified = verifySignedToken<{
      type?: string;
      guestId?: string;
      recoveryTokenHash?: string;
    }>(String(guestSessionToken || ''));

    if (!verified || verified.type !== 'guest' || !verified.guestId || !verified.recoveryTokenHash) {
      res.status(401).json({ error: 'Invalid guest session. Please re-enter your name and department.' });
      return;
    }

    const state = getDbState();
    if (state.systemSettings.siteLive === false) {
      res.status(503).json({
        error:
          state.systemSettings.maintenanceMessage?.trim() ||
          'This platform is temporarily paused by the administrator. Please check back shortly.',
        sitePaused: true,
      });
      return;
    }
    const profile = state.guestsByTokenHash[verified.recoveryTokenHash];
    const cleanName = validateStudentName(studentName ?? profile?.studentName ?? '');
    if (!cleanName.valid) {
      res.status(400).json({ error: cleanName.error });
      return;
    }
    const targetDeptId =
      typeof departmentId === 'string' && isValidEntityId(departmentId)
        ? departmentId
        : profile?.departmentId;
    const effectiveCustomName =
      typeof customDepartmentName === 'string' && customDepartmentName.trim().length >= 2
        ? customDepartmentName.trim()
        : profile?.isCustomDepartment
          ? profile.departmentName
          : undefined;
    if (!targetDeptId && !effectiveCustomName) {
      res.status(400).json({ error: 'Department is required to start the examination.' });
      return;
    }

    const started = startFullUtmeAttempt({
      guestId: verified.guestId,
      recoveryTokenHash: verified.recoveryTokenHash,
      studentName: formatProfessionalTitleCase(cleanName.cleaned),
      departmentId: targetDeptId,
      customDepartmentName: effectiveCustomName,
      customElectiveSubjectIds: Array.isArray(customElectiveSubjectIds)
        ? customElectiveSubjectIds.filter((s: unknown): s is string => typeof s === 'string')
        : profile?.customElectiveSubjectIds,
    });

    if ('error' in started) {
      res.status(400).json({ error: started.error });
      return;
    }

    const { attempt, attemptToken } = started;
    res.json({
      attemptId: attempt.id,
      attemptToken,
      guestId: attempt.guestId,
      recoveryTokenHash: attempt.recoveryTokenHash,
      studentName: attempt.studentName,
      departmentId: attempt.departmentId,
      departmentName: attempt.departmentName,
      examinationId: attempt.examinationId,
      examinationTitle: attempt.examinationTitle,
      subjects: attempt.subjects,
      subjectOrderRotated: Boolean(attempt.subjectOrderRotated),
      startedAtMs: attempt.startedAtMs,
      expiresAtMs: attempt.expiresAtMs,
      serverNowMs: Date.now(),
      durationMinutes: attempt.durationMinutes,
      totalQuestions: attempt.totalQuestions,
      status: attempt.status,
      questions: attempt.questions,
      answers: attempt.answers,
    });
  });

  app.get('/api/exam/attempt/:attemptId', (req, res) => {
    const attemptId = req.params.attemptId;
    const token = String(req.headers['x-attempt-token'] || '');
    const verified = verifySignedToken<{ type?: string; attemptId?: string }>(token);
    if (!verified || verified.type !== 'attempt' || verified.attemptId !== attemptId) {
      res.status(401).json({ error: 'Invalid or missing attempt session token.' });
      return;
    }

    const state = getDbState();
    const attempt = state.attempts[attemptId];
    if (!attempt) {
      res.status(404).json({ error: 'Examination attempt not found.' });
      return;
    }

    const status = getActiveAttemptStatus(attempt);
    if (status.expired) {
      res.json({
        status: attempt.status,
        serverNowMs: status.serverNowMs,
        result: status.result,
      });
      return;
    }

    res.json({
      attemptId: attempt.id,
      attemptToken: token,
      guestId: attempt.guestId,
      recoveryTokenHash: attempt.recoveryTokenHash,
      studentName: attempt.studentName,
      departmentId: attempt.departmentId,
      departmentName: attempt.departmentName,
      examinationId: attempt.examinationId,
      examinationTitle: attempt.examinationTitle,
      subjects: attempt.subjects,
      subjectOrderRotated: Boolean(attempt.subjectOrderRotated),
      startedAtMs: attempt.startedAtMs,
      expiresAtMs: attempt.expiresAtMs,
      serverNowMs: status.serverNowMs,
      remainingSeconds: status.remainingSeconds,
      durationMinutes: attempt.durationMinutes,
      totalQuestions: attempt.totalQuestions,
      status: attempt.status,
      questions: attempt.questions,
      answers: attempt.answers,
    });
  });

  app.post('/api/exam/answer', (req, res) => {
    const { attemptId, attemptToken, updates } = req.body ?? {};
    const verified = verifySignedToken<{ type?: string; attemptId?: string }>(String(attemptToken || ''));
    if (!verified || verified.type !== 'attempt' || verified.attemptId !== attemptId) {
      res.status(401).json({ error: 'Invalid attempt session token.' });
      return;
    }

    const state = getDbState();
    const attempt = state.attempts[String(attemptId)];
    if (!attempt) {
      res.status(404).json({ error: 'Examination attempt not found.' });
      return;
    }

    const now = Date.now();
    // 5-second grace window strictly for in-flight network packets at the exact expiry boundary
    if (attempt.status !== 'in_progress' || now > attempt.expiresAtMs + 5000) {
      const result = finalizeAttemptOnServer(attempt, 'time_expired');
      res.status(409).json({
        error: 'Examination time has expired and the paper was automatically submitted.',
        expired: true,
        result,
      });
      return;
    }

    const list: Array<{ questionId: string; selectedOption?: string; isFlagged?: boolean }> = Array.isArray(updates)
      ? updates
      : req.body?.questionId
      ? [{ questionId: req.body.questionId, selectedOption: req.body.selectedOption, isFlagged: req.body.isFlagged }]
      : [];

    if (list.length === 0 || list.length > 250) {
      res.status(400).json({ error: 'Invalid answer update payload.' });
      return;
    }

    const validQuestionIds = new Set(attempt.questions.map((q) => q.id));
    for (const item of list) {
      if (!validQuestionIds.has(item.questionId)) continue;
      const prev = attempt.answers[item.questionId] ?? {
        questionId: item.questionId,
        selectedOption: '' as const,
        isFlagged: false,
        updatedAtMs: now,
      };
      const nextOption =
        item.selectedOption !== undefined
          ? (['', 'A', 'B', 'C', 'D'].includes(item.selectedOption) ? (item.selectedOption as '' | OptionLetter) : prev.selectedOption)
          : prev.selectedOption;
      const nextFlagged = typeof item.isFlagged === 'boolean' ? item.isFlagged : prev.isFlagged;

      const updated: AttemptAnswerState = {
        questionId: item.questionId,
        selectedOption: nextOption,
        isFlagged: nextFlagged,
        updatedAtMs: now,
      };
      attempt.answers[item.questionId] = updated;
    }

    persistState();
    res.json({
      saved: true,
      serverNowMs: now,
      remainingSeconds: Math.max(0, Math.floor((attempt.expiresAtMs - now) / 1000)),
      answeredCount: Object.values(attempt.answers).filter((a) => a.selectedOption !== '').length,
    });
  });

  app.post('/api/exam/submit', (req, res) => {
    const { attemptId, attemptToken, reason } = req.body ?? {};
    const verified = verifySignedToken<{ type?: string; attemptId?: string }>(String(attemptToken || ''));
    if (!verified || verified.type !== 'attempt' || verified.attemptId !== attemptId) {
      res.status(401).json({ error: 'Invalid attempt session token.' });
      return;
    }

    const state = getDbState();
    const attempt = state.attempts[String(attemptId)];
    if (!attempt) {
      res.status(404).json({ error: 'Examination attempt not found.' });
      return;
    }

    const now = Date.now();
    const effectiveReason =
      now >= attempt.expiresAtMs || reason === 'time_expired' ? 'time_expired' : 'manual';
    const result = finalizeAttemptOnServer(attempt, effectiveReason);
    res.json({ result });
  });

  // ------------------------------------------------------------------
  // Protected Administrator Endpoints (Firebase ID Token Verified)
  // ------------------------------------------------------------------
  app.get('/api/admin/me', requireAdmin, (req, res) => {
    res.json({ admin: req.adminUser });
  });

  app.get('/api/admin/overview', requireAdmin, (req, res) => {
    const state = getDbState();
    const allResults = Object.values(state.results).sort((a, b) =>
      b.examDateIso > a.examDateIso ? 1 : -1,
    );
    const allAttempts = Object.values(state.attempts)
      .sort((a, b) => b.startedAtMs - a.startedAtMs);
    const recentAttempts: AdminAttemptSummary[] = allAttempts.slice(0, 50).map((a) => ({
      id: a.id,
      guestId: a.guestId,
      studentName: a.studentName,
      departmentName: a.departmentName,
      status: a.status,
      totalQuestions: a.totalQuestions,
      startedAtMs: a.startedAtMs,
      submittedAtMs: a.submittedAtMs,
      subjectOrderRotated: Boolean(a.subjectOrderRotated),
    }));
    const guestCount = Object.keys(state.guestsByTokenHash).length;

    const questionStats = {
      total: state.questions.length,
      published: state.questions.filter((q) => q.status === 'published').length,
      approved: state.questions.filter((q) => q.status === 'approved').length,
      validation: state.questions.filter((q) => q.status === 'validation').length,
      draft: state.questions.filter((q) => q.status === 'draft').length,
      archived: state.questions.filter((q) => q.status === 'archived').length,
      demo: state.questions.filter((q) => q.isDemo).length,
      custom: state.questions.filter((q) => !q.isDemo).length,
      aiGenerated: state.questions.filter((q) => q.sourceType === 'ai_generated').length,
    };

    const exposureAnalytics = getExposureAnalyticsSummary();
    const directMessages = listDirectMessagesInStore();
    const unreadMessagesCount = directMessages.filter((m) => m.status === 'unread').length;

    res.json({
      admin: req.adminUser,
      stats: {
        totalAttempts: allAttempts.length,
        submittedResults: allResults.length,
        totalGuestStudents: guestCount,
        questionStats,
        activeDepartments: state.departments.filter((d) => d.isActive).length,
        activeSubjects: state.subjects.filter((s) => s.isActive).length,
        totalSubjects: state.subjects.length,
        unreadMessagesCount,
        exposureAnalytics,
      },
      recentResults: allResults.slice(0, 50),
      recentAttempts,
      subjects: state.subjects,
      topics: state.topics,
      departments: state.departments,
      combinations: state.combinations,
      questions: state.questions,
      referenceBooks: state.referenceBooks,
      examination: state.examination,
      systemSettings: state.systemSettings,
      administrators: Object.values(state.administrators),
      auditLogs: state.auditLogs.slice(0, 100),
      directMessages,
    });
  });

  // Admin Direct Messages Inbox
  app.get('/api/admin/messages', requireAdmin, (_req, res) => {
    const messages = listDirectMessagesInStore();
    const unreadCount = messages.filter((m) => m.status === 'unread').length;
    res.json({ messages, unreadCount });
  });

  app.patch('/api/admin/messages/:id', requireAdmin, (req, res) => {
    const status = req.body?.status;
    if (status !== 'read' && status !== 'unread') {
      res.status(400).json({ error: 'Message status must be "read" or "unread".' });
      return;
    }
    const updated = updateDirectMessageStatusInStore(req.params.id, status);
    if (!updated) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    res.json({ message: updated });
  });

  app.delete('/api/admin/messages/:id', requireAdmin, (req, res) => {
    const deleted = deleteDirectMessageFromStore(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    recordAuditLog({
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
      action: 'DELETE_DIRECT_MESSAGE',
      targetCollection: 'direct_messages',
      targetId: req.params.id,
      summary: `Deleted direct message ${req.params.id}`,
    });
    res.json({ deleted: true, id: req.params.id });
  });

  // Subjects CRUD
  app.post('/api/admin/subjects', requireAdmin, (req, res) => {
    const { code, name, isCompulsory, isActive } = req.body ?? {};
    const cleanCode = String(code || '').trim().toUpperCase();
    const cleanName = String(name || '').trim();
    if (!SUBJECT_CODE_PATTERN.test(cleanCode) || cleanCode.length < 2 || cleanCode.length > 16) {
      res.status(400).json({ error: 'Subject code must be 2-16 uppercase letters/numbers.' });
      return;
    }
    if (cleanName.length < 2 || cleanName.length > 100) {
      res.status(400).json({ error: 'Subject name must be 2-100 characters.' });
      return;
    }

    const state = getDbState();
    const id = sanitizeSlugId(cleanCode, 'sub').replace(/^sub_/, '');
    if (state.subjects.some((s) => s.id === id || s.code === cleanCode)) {
      res.status(409).json({ error: 'A subject with that code already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const subject: Subject = {
      id,
      code: cleanCode,
      name: cleanName,
      isCompulsory: Boolean(isCompulsory),
      isActive: isActive !== false,
      createdAt: now,
      updatedAt: now,
    };
    state.subjects.push(subject);
    recordAuditLog({
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
      action: 'CREATE_SUBJECT',
      targetCollection: 'subjects',
      targetId: subject.id,
      summary: `Created subject ${subject.code} (${subject.name})`,
    });
    persistState();
    res.json({ subject });
  });

  app.put('/api/admin/subjects/:id', requireAdmin, (req, res) => {
    const { code, name, isActive, syllabusVerified, syllabusNote } = req.body ?? {};
    const updated = updateSubjectInStore({
      subjectId: req.params.id,
      code: typeof code === 'string' ? code : undefined,
      name: typeof name === 'string' ? name : undefined,
      isActive: typeof isActive === 'boolean' ? isActive : undefined,
      syllabusVerified: typeof syllabusVerified === 'boolean' ? syllabusVerified : undefined,
      syllabusNote: typeof syllabusNote === 'string' ? syllabusNote : undefined,
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
    });
    if ('error' in updated) {
      res.status(updated.error === 'Subject not found.' ? 404 : 400).json({ error: updated.error });
      return;
    }
    res.json(updated);
  });

  // Departments & IBASS Subject Combinations
  app.post('/api/admin/departments', requireAdmin, (req, res) => {
    const {
      name,
      faculty,
      ibassReference,
      subjectIds,
      notes,
      isActive,
      guidanceType,
      verificationStatus,
      verificationSource,
      verificationDate,
      academicSession,
      alternativeSubjectIds,
      optionalCount,
    } = req.body ?? {};
    const cleanName = formatProfessionalTitleCase(String(name || '')).trim();
    const cleanFaculty = String(faculty || '').trim();
    const cleanIbass = String(ibassReference || '').trim();
    if (cleanName.length < 2 || cleanName.length > 140) {
      res.status(400).json({ error: 'Department name must be 2-140 characters.' });
      return;
    }
    if (cleanFaculty.length < 2 || cleanFaculty.length > 120) {
      res.status(400).json({ error: 'Faculty name must be 2-120 characters.' });
      return;
    }

    const combCheck = validateDepartmentCombination(Array.isArray(subjectIds) ? subjectIds : []);
    if (!combCheck.valid) {
      res.status(400).json({ error: combCheck.error });
      return;
    }

    const state = getDbState();
    const deptId = sanitizeSlugId(cleanName, 'dept');
    const lookup = normalizeLookupKey(cleanName);
    if (
      state.departments.some(
        (d) => d.id === deptId || normalizeLookupKey(d.name) === lookup
      )
    ) {
      res.status(409).json({ error: 'A department or programme with this name already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const department: Department = {
      id: deptId,
      name: cleanName,
      faculty: cleanFaculty,
      ibassReference: cleanIbass.slice(0, 240) || 'Admin verified JAMB IBASS combination',
      isActive: isActive !== false,
      createdAt: now,
      updatedAt: now,
    };

    const orderedIds = ['eng', ...subjectIds.filter((s: string) => s !== 'eng')];
    const combination: DepartmentSubjectCombination = {
      id: `comb_${deptId.replace(/^dept_/, '')}`,
      departmentId: deptId,
      compulsorySubjectId: 'eng',
      subjectIds: orderedIds,
      alternativeSubjectIds: Array.isArray(alternativeSubjectIds)
        ? alternativeSubjectIds.filter((s: unknown): s is string => typeof s === 'string')
        : [],
      optionalCount: typeof optionalCount === 'number' ? Math.max(0, Math.min(3, Math.round(optionalCount))) : 0,
      guidanceType: guidanceType === 'general' ? 'general' : 'institution_varies',
      verificationStatus:
        verificationStatus === 'verified' || verificationStatus === 'varies_by_institution'
          ? verificationStatus
          : 'draft',
      verificationSource: typeof verificationSource === 'string' ? verificationSource.trim().slice(0, 160) : 'JAMB IBASS Brochure Guidance',
      verificationDate: typeof verificationDate === 'string' ? verificationDate.trim().slice(0, 32) : now.slice(0, 10),
      academicSession: typeof academicSession === 'string' ? academicSession.trim().slice(0, 32) : '2026/2027',
      notes: typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
      isActive: department.isActive,
      updatedAt: now,
    };

    state.departments.push(department);
    state.combinations.push(combination);
    recordAuditLog({
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
      action: 'CREATE_DEPARTMENT',
      targetCollection: 'departments',
      targetId: deptId,
      summary: `Created department ${cleanName} with subjects ${orderedIds.join(', ')}`,
    });
    persistState();
    res.json({ department, combination });
  });

  app.put('/api/admin/departments/:id', requireAdmin, (req, res) => {
    const state = getDbState();
    const dept = state.departments.find((d) => d.id === req.params.id);
    if (!dept) {
      res.status(404).json({ error: 'Department not found.' });
      return;
    }
    const {
      name,
      faculty,
      ibassReference,
      isActive,
      subjectIds,
      notes,
      guidanceType,
      verificationStatus,
      verificationSource,
      verificationDate,
      academicSession,
      alternativeSubjectIds,
      optionalCount,
    } = req.body ?? {};
    const now = new Date().toISOString();

    if (typeof name === 'string' && name.trim().length >= 2 && name.trim().length <= 140) {
      const formatted = formatProfessionalTitleCase(name);
      const lookup = normalizeLookupKey(formatted);
      if (state.departments.some((d) => d.id !== dept.id && normalizeLookupKey(d.name) === lookup)) {
        res.status(409).json({ error: 'Another programme with this name already exists.' });
        return;
      }
      dept.name = formatted;
    }
    if (typeof faculty === 'string' && faculty.trim().length >= 2 && faculty.trim().length <= 120) {
      dept.faculty = faculty.trim();
    }
    if (typeof ibassReference === 'string') {
      dept.ibassReference = ibassReference.trim().slice(0, 240);
    }
    if (typeof isActive === 'boolean') {
      dept.isActive = isActive;
    }
    dept.updatedAt = now;

    let comb = state.combinations.find((c) => c.departmentId === dept.id);
    if (Array.isArray(subjectIds)) {
      const combCheck = validateDepartmentCombination(subjectIds);
      if (!combCheck.valid) {
        res.status(400).json({ error: combCheck.error });
        return;
      }
      const orderedIds = ['eng', ...subjectIds.filter((s: string) => s !== 'eng')];
      if (!comb) {
        comb = {
          id: `comb_${dept.id.replace(/^dept_/, '')}`,
          departmentId: dept.id,
          compulsorySubjectId: 'eng',
          subjectIds: orderedIds,
          notes: typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
          isActive: dept.isActive,
          updatedAt: now,
        };
        state.combinations.push(comb);
      } else {
        comb.subjectIds = orderedIds;
        comb.isActive = dept.isActive;
        if (typeof notes === 'string') comb.notes = notes.trim().slice(0, 400);
        comb.updatedAt = now;
      }
    } else if (comb && typeof isActive === 'boolean') {
      comb.isActive = isActive;
      comb.updatedAt = now;
    }

    const updatedComb = upsertCombinationMetadataInStore({
      departmentId: dept.id,
      guidanceType: guidanceType as CombinationGuidanceType | undefined,
      verificationStatus: verificationStatus as CombinationVerificationStatus | undefined,
      verificationSource: typeof verificationSource === 'string' ? verificationSource : undefined,
      verificationDate: typeof verificationDate === 'string' ? verificationDate : undefined,
      academicSession: typeof academicSession === 'string' ? academicSession : undefined,
      alternativeSubjectIds: Array.isArray(alternativeSubjectIds) ? alternativeSubjectIds : undefined,
      optionalCount: typeof optionalCount === 'number' ? optionalCount : undefined,
    });

    recordAuditLog({
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
      action: 'UPDATE_DEPARTMENT',
      targetCollection: 'departments',
      targetId: dept.id,
      summary: `Updated department ${dept.name} (active=${dept.isActive})`,
    });
    persistState();
    res.json({ department: dept, combination: updatedComb ?? comb });
  });

  // Questions CRUD & CSV Import
  app.post('/api/admin/questions', requireAdmin, (req, res) => {
    const body = req.body ?? {};
    const validation = validateQuestionInput(body);
    if (!validation.valid) {
      res.status(400).json({ error: validation.errors.join(' ') });
      return;
    }

    const state = getDbState();
    const now = new Date().toISOString();
    const id = generateEntityId('q');
    const status: QuestionStatus =
      body.status === 'published' || body.status === 'approved' || body.status === 'archived'
        ? body.status
        : 'draft';

    const question: QuestionFull = {
      id,
      subjectId: String(body.subjectId),
      topicId: String(body.topicId),
      stem: stripLegacyDemoPrefix(String(body.stem)),
      optionA: String(body.optionA).trim(),
      optionB: String(body.optionB).trim(),
      optionC: String(body.optionC).trim(),
      optionD: String(body.optionD).trim(),
      correctOption: body.correctOption as OptionLetter,
      explanation: String(body.explanation || '').trim(),
      imageUrl: sanitizeImageUrl(body.imageUrl),
      status,
      isDemo: Boolean(body.isDemo),
      createdBy: req.adminUser!.email,
      createdAt: now,
      updatedAt: now,
    };

    state.questions.unshift(question);
    recordAuditLog({
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
      action: 'CREATE_QUESTION',
      targetCollection: 'questions',
      targetId: question.id,
      summary: `Created ${question.subjectId} question (${question.status})`,
    });
    persistState();
    res.json({ question });
  });

  app.put('/api/admin/questions/:id', requireAdmin, (req, res) => {
    const state = getDbState();
    const q = state.questions.find((item) => item.id === req.params.id);
    if (!q) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }

    const merged = { ...q, ...(req.body ?? {}) };
    const validation = validateQuestionInput(merged);
    if (!validation.valid) {
      res.status(400).json({ error: validation.errors.join(' ') });
      return;
    }

    q.subjectId = String(merged.subjectId);
    q.topicId = String(merged.topicId);
    q.stem = stripLegacyDemoPrefix(String(merged.stem));
    q.optionA = String(merged.optionA).trim();
    q.optionB = String(merged.optionB).trim();
    q.optionC = String(merged.optionC).trim();
    q.optionD = String(merged.optionD).trim();
    q.correctOption = merged.correctOption as OptionLetter;
    q.explanation = String(merged.explanation || '').trim();
    q.imageUrl = sanitizeImageUrl(merged.imageUrl);
    q.status = merged.status as QuestionStatus;
    if (typeof req.body?.isDemo === 'boolean') {
      q.isDemo = req.body.isDemo;
    }
    q.updatedAt = new Date().toISOString();

    recordAuditLog({
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
      action: 'UPDATE_QUESTION',
      targetCollection: 'questions',
      targetId: q.id,
      summary: `Updated question ${q.id} (${q.status})`,
    });
    persistState();
    res.json({ question: q });
  });

  app.delete('/api/admin/questions/:id', requireAdmin, (req, res) => {
    const state = getDbState();
    const idx = state.questions.findIndex((item) => item.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    const [removed] = state.questions.splice(idx, 1);
    recordAuditLog({
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
      action: 'DELETE_QUESTION',
      targetCollection: 'questions',
      targetId: removed.id,
      summary: `Deleted question ${removed.id} (${removed.subjectId})`,
    });
    persistState();
    res.json({ deleted: true, id: removed.id });
  });

  app.post('/api/admin/questions/bulk-delete', requireAdmin, (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? (req.body.ids as string[]) : undefined;
    const deleteAll = Boolean(req.body?.deleteAll);
    const subjectId = typeof req.body?.subjectId === 'string' ? req.body.subjectId : undefined;

    if (!deleteAll && (!ids || ids.length === 0)) {
      res.status(400).json({ error: 'Select at least one question to delete.' });
      return;
    }

    const result = bulkDeleteQuestionsFromStore({
      ids,
      deleteAll,
      subjectId,
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
    });
    res.json(result);
  });

  app.post('/api/admin/questions/bulk-status', requireAdmin, (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? (req.body.ids as string[]) : undefined;
    const applyToAll = Boolean(req.body?.applyToAll);
    const subjectId = typeof req.body?.subjectId === 'string' ? req.body.subjectId : undefined;
    const rawStatus = String(req.body?.status || '');
    if (
      rawStatus !== 'published' &&
      rawStatus !== 'validation' &&
      rawStatus !== 'draft' &&
      rawStatus !== 'approved' &&
      rawStatus !== 'archived'
    ) {
      res.status(400).json({ error: 'Invalid target question status.' });
      return;
    }

    if (!applyToAll && (!ids || ids.length === 0)) {
      res.status(400).json({ error: 'Select at least one question to update.' });
      return;
    }

    const result = bulkUpdateQuestionStatusInStore({
      ids,
      applyToAll,
      subjectId,
      status: rawStatus as QuestionStatus,
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
    });
    res.json(result);
  });

  // Duplicate Detection (flag only — never auto-deletes)
  app.get('/api/admin/questions/duplicates', requireAdmin, (req, res) => {
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
    const pairs = getDuplicatePairsReport(subjectId);
    res.json({ pairs, count: pairs.length });
  });

  // Question Workflow Transition & Validation Checklist
  app.post('/api/admin/questions/:id/workflow', requireAdmin, (req, res) => {
    const { nextStatus, validationChecks } = req.body ?? {};
    const result = updateQuestionWorkflowStatus({
      questionId: req.params.id,
      nextStatus: nextStatus as QuestionStatus,
      validationChecks,
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
    });
    if ('error' in result) {
      res.status(result.error === 'Question not found.' ? 404 : 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  // Topics & Subtopics CRUD
  app.post('/api/admin/topics', requireAdmin, (req, res) => {
    const { subjectId, name, subtopics } = req.body ?? {};
    const state = getDbState();
    const subject = state.subjects.find((s) => s.id === subjectId);
    if (!subject) {
      res.status(400).json({ error: 'Please select a valid subject.' });
      return;
    }
    const cleanName = String(name || '').trim().slice(0, 140);
    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Topic name must be at least 2 characters.' });
      return;
    }
    if (
      state.topics.some(
        (t) => t.subjectId === subject.id && normalizeLookupKey(t.name) === normalizeLookupKey(cleanName)
      )
    ) {
      res.status(409).json({ error: 'A topic with this name already exists in the selected subject.' });
      return;
    }
    const now = new Date().toISOString();
    const topic = {
      id: sanitizeSlugId(`${subject.id}_${cleanName}`, 'top'),
      subjectId: subject.id,
      name: cleanName,
      subtopics: Array.isArray(subtopics)
        ? [...new Set(subtopics.map((s: unknown) => String(s).trim()).filter(Boolean))].slice(0, 40)
        : [],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    state.topics.push(topic);
    recordAuditLog({
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
      action: 'CREATE_TOPIC',
      targetCollection: 'topics',
      targetId: topic.id,
      summary: `Created topic "${topic.name}" under ${subject.code}`,
    });
    persistState();
    res.json({ topic });
  });

  app.put('/api/admin/topics/:id', requireAdmin, (req, res) => {
    const { name, subtopics, isActive } = req.body ?? {};
    const result = updateTopicInStore({
      topicId: req.params.id,
      name: typeof name === 'string' ? name : undefined,
      subtopics: Array.isArray(subtopics) ? subtopics : undefined,
      isActive: typeof isActive === 'boolean' ? isActive : undefined,
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
    });
    if ('error' in result) {
      res.status(result.error === 'Topic not found.' ? 404 : 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.delete('/api/admin/topics/:id', requireAdmin, (req, res) => {
    const result = deleteTopicFromStore({
      topicId: req.params.id,
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
    });
    if (!result.deleted) {
      res.status(404).json({ error: 'Topic not found.' });
      return;
    }
    res.json(result);
  });

  // Reference Books & Text Chunks (fully admin-configured)
  app.get('/api/admin/reference-books', requireAdmin, (_req, res) => {
    res.json({ books: getDbState().referenceBooks });
  });

  app.post('/api/admin/reference-books', requireAdmin, (req, res) => {
    const { title, author, subjectId, academicSession, notes } = req.body ?? {};
    const result = createReferenceBookInStore({
      title,
      author,
      subjectId,
      academicSession,
      notes,
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
    });
    if ('error' in result) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  const MAX_DOCX_BYTES = 50 * 1024 * 1024;
  const MAX_CHUNK_TEXT_BYTES = 500 * 1024;

  app.post(
    '/api/admin/reference-books/extract-docx',
    requireAdmin,
    express.raw({
      type: [
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/msword',
        'application/octet-stream',
      ],
      limit: '52mb',
    }),
    async (req, res) => {
      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (buffer.length < 8) {
        res.status(400).json({ error: 'Uploaded Word document is empty or corrupted.' });
        return;
      }
      if (buffer.length > MAX_DOCX_BYTES) {
        res.status(413).json({ error: 'DOCX file exceeds the 50 MB maximum upload size.' });
        return;
      }

      // Detect legacy binary .doc (OLE Compound File header)
      const isLegacyDoc =
        buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0;
      if (isLegacyDoc) {
        res.status(400).json({
          error:
            'Legacy binary DOC files cannot be extracted directly. Please re-save as DOCX, or paste the text directly.',
        });
        return;
      }

      // Verify ZIP/OOXML magic bytes (PK\x03\x04)
      const isZip =
        buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
      if (!isZip) {
        res.status(400).json({ error: 'Only valid DOCX Word documents are supported.' });
        return;
      }

      try {
        const result = await mammoth.extractRawText({ buffer });
        const cleaned = String(result.value || '')
          .replace(/\r\n/g, '\n')
          .replace(/[ \t]+\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim();

        if (cleaned.length < 10) {
          res.status(400).json({
            error:
              'No readable text was found in this Word document. Please upload a text-based DOCX file or paste the text directly.',
          });
          return;
        }

        let finalText = cleaned;
        let truncated = false;
        if (Buffer.byteLength(finalText, 'utf8') > MAX_CHUNK_TEXT_BYTES) {
          truncated = true;
          let end = Math.min(finalText.length, MAX_CHUNK_TEXT_BYTES);
          while (end > 0 && Buffer.byteLength(finalText.slice(0, end), 'utf8') > MAX_CHUNK_TEXT_BYTES) {
            end = Math.floor(end * 0.95);
          }
          finalText = finalText.slice(0, end).trimEnd();
        }

        res.json({
          text: finalText,
          truncated,
        });
      } catch (err) {
        console.error('DOCX extraction failed:', err instanceof Error ? err.message : String(err));
        res.status(400).json({
          error: 'Unable to read text from this Word document. It may be corrupted or password-protected.',
        });
      }
    },
  );

  app.delete('/api/admin/reference-books/:id', requireAdmin, (req, res) => {
    const result = deleteReferenceBookFromStore({
      bookId: req.params.id,
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
    });
    if ('error' in result) {
      res.status(404).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/reference-books/:id/chunks', requireAdmin, (req, res) => {
    const { label, chapter, pageRange, content, subjectIdCheck } = req.body ?? {};
    const result = addReferenceChunkToBook({
      bookId: req.params.id,
      label,
      chapter,
      pageRange,
      content,
      subjectIdCheck,
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
    });
    if ('error' in result) {
      res.status(result.error === 'Reference book not found.' ? 404 : 400).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.delete('/api/admin/reference-books/:id/chunks/:chunkId', requireAdmin, (req, res) => {
    const result = deleteReferenceChunkFromBook({
      bookId: req.params.id,
      chunkId: req.params.chunkId,
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
    });
    if ('error' in result) {
      res.status(404).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  // Server-Side Gemini AI Assisted Question Generation (always saves as DRAFT)
  app.post('/api/admin/ai/generate-questions', requireAdmin, async (req, res) => {
    const {
      subjectId,
      topicId,
      subtopic,
      difficulty,
      count,
      questionStyle,
      referenceBookId,
      referenceChunkId,
      customGuidance,
    } = req.body ?? {};

    const state = getDbState();
    const subject = state.subjects.find((s) => s.id === subjectId);
    if (!subject) {
      res.status(400).json({ error: 'Selected subject does not exist.' });
      return;
    }
    const topic = state.topics.find((t) => t.id === topicId && t.subjectId === subject.id);
    if (!topic) {
      res.status(400).json({ error: 'Selected topic does not belong to the chosen subject.' });
      return;
    }

    let refBook = undefined as (typeof state.referenceBooks)[number] | undefined;
    let refChunk = undefined as (typeof state.referenceBooks)[number]['chunks'][number] | undefined;
    if (referenceBookId) {
      refBook = state.referenceBooks.find((b) => b.id === referenceBookId);
      if (!refBook) {
        res.status(404).json({ error: 'Selected reference book was not found.' });
        return;
      }
      if (refBook.subjectId !== subject.id) {
        res.status(400).json({
          error: `"${refBook.title}" is strictly linked to ${refBook.subjectId.toUpperCase()} and cannot be attached to ${subject.code}.`,
        });
        return;
      }
      if (referenceChunkId) {
        refChunk = refBook.chunks.find((c) => c.id === referenceChunkId);
      } else if (refBook.chunks.length > 0) {
        refChunk = refBook.chunks[0];
      }
    }

    const safeDifficulty: QuestionDifficulty =
      difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'medium';
    const safeCount = Math.min(Math.max(Math.round(Number(count) || 3), 1), 100);

    try {
      const drafts = await generateDraftQuestionsWithGemini({
        subjectCode: subject.code,
        subjectName: subject.name,
        topicName: topic.name,
        subtopic: typeof subtopic === 'string' ? subtopic.trim().slice(0, 100) : undefined,
        difficulty: safeDifficulty,
        count: safeCount,
        questionStyle,
        referenceBookTitle: refBook?.title,
        referenceBookAuthor: refBook?.author,
        referenceChunkLabel: refChunk?.label,
        referenceExcerpt: refChunk?.content,
        customGuidance: typeof customGuidance === 'string' ? customGuidance : undefined,
      });

      const stored = saveAiDraftQuestionsToStore({
        subjectId: subject.id,
        topicId: topic.id,
        sourceBookId: refBook?.id,
        sourceBookTitle: refBook?.title,
        drafts,
        actorEmail: req.adminUser!.email,
        actorRole: req.adminUser!.role,
      });

      res.json({
        generatedCount: stored.saved.length,
        questions: stored.saved,
        duplicateWarnings: stored.duplicateWarnings,
        usedReferenceChunk: Boolean(refChunk),
      });
    } catch (err) {
      if (err instanceof AiServiceError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unexpected AI generation error.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/admin/practice-data/clear', requireAdmin, (req, res) => {
    if (req.adminUser!.role !== 'super_admin') {
      res.status(403).json({ error: 'Only a Super Admin can clear Dashboard and Practice Report data.' });
      return;
    }
    const cleared = clearPracticeDataInStore();
    res.json({ cleared: true, ...cleared });
  });

  app.post('/api/admin/audit-logs/clear', requireAdmin, requireSuperAdmin, (_req, res) => {
    const cleared = clearAuditLogsInStore();
    res.json({ cleared: true, ...cleared });
  });

  app.post('/api/admin/questions/restore-demo', requireAdmin, (req, res) => {
    const result = restoreDemoQuestionsInStore({
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
    });
    res.json(result);
  });

  app.post('/api/admin/questions/import-csv', requireAdmin, (req, res) => {
    const csvText = typeof req.body?.csvText === 'string' ? req.body.csvText : '';
    const markAsDemo = Boolean(req.body?.isDemo);
    const rawMode = String(req.body?.importMode || 'upsert');
    const importMode: CsvImportMode =
      rawMode === 'replace_all' || rawMode === 'replace_subjects' ? rawMode : 'upsert';
    const rawStatus = String(req.body?.statusOverride || 'csv');
    const statusOverride =
      rawStatus === 'draft' || rawStatus === 'approved' || rawStatus === 'published' || rawStatus === 'archived'
        ? rawStatus
        : 'csv';

    let rowStatuses: Record<number, QuestionStatus> | undefined;
    if (req.body?.rowStatuses && typeof req.body.rowStatuses === 'object') {
      rowStatuses = {};
      for (const [k, v] of Object.entries(req.body.rowStatuses as Record<string, unknown>)) {
        const rowNum = Number(k);
        if (
          Number.isInteger(rowNum) &&
          rowNum >= 2 &&
          (v === 'draft' || v === 'approved' || v === 'published' || v === 'archived')
        ) {
          rowStatuses[rowNum] = v;
        }
      }
    }

    if (!csvText.trim()) {
      res.status(400).json({ error: 'CSV content is empty.' });
      return;
    }

    const result = importQuestionsCsvToStore({
      csvText,
      isDemo: markAsDemo,
      importMode,
      statusOverride,
      rowStatuses,
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
    });

    if ('error' in result) {
      res.status(400).json(result);
      return;
    }

    res.json(result);
  });

  // Examination Config
  app.put('/api/admin/examination', requireAdmin, (req, res) => {
    const { title, durationMinutes, englishQuestionCount, otherSubjectQuestionCount, isPublished } = req.body ?? {};
    const dur = Number(durationMinutes);
    const eng = Number(englishQuestionCount);
    const oth = Number(otherSubjectQuestionCount);

    if (!Number.isFinite(dur) || dur < 5 || dur > 300) {
      res.status(400).json({ error: 'Duration must be between 5 and 300 minutes.' });
      return;
    }
    if (!Number.isFinite(eng) || eng < 1 || eng > 100) {
      res.status(400).json({ error: 'Use of English question count must be between 1 and 100.' });
      return;
    }
    if (!Number.isFinite(oth) || oth < 1 || oth > 100) {
      res.status(400).json({ error: 'Other subject question count must be between 1 and 100.' });
      return;
    }

    const state = getDbState();
    const updated: ExaminationConfig = {
      ...state.examination,
      title:
        typeof title === 'string' && title.trim().length >= 3 && title.trim().length <= 140
          ? title.trim()
          : state.examination.title,
      mode: 'FULL_UTME_MOCK',
      durationMinutes: Math.round(dur),
      englishQuestionCount: Math.round(eng),
      otherSubjectQuestionCount: Math.round(oth),
      totalQuestions: Math.round(eng) + Math.round(oth) * 3,
      isPublished: typeof isPublished === 'boolean' ? isPublished : state.examination.isPublished,
      updatedAt: new Date().toISOString(),
    };

    state.examination = updated;
    recordAuditLog({
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
      action: 'UPDATE_EXAM_CONFIG',
      targetCollection: 'examinations',
      targetId: updated.id,
      summary: `Updated exam config: ${updated.totalQuestions} questions, ${updated.durationMinutes} min, published=${updated.isPublished}`,
    });
    persistState();
    res.json({ examination: updated });
  });

  // Reports Search
  app.get('/api/admin/reports', requireAdmin, (req, res) => {
    const queryText = String(req.query.q || '').trim().toLowerCase();
    const state = getDbState();
    let results = Object.values(state.results).sort((a, b) =>
      b.examDateIso > a.examDateIso ? 1 : -1,
    );
    if (queryText) {
      results = results.filter(
        (r) =>
          r.studentName.toLowerCase().includes(queryText) ||
          r.departmentName.toLowerCase().includes(queryText),
      );
    }
    res.json({ results: results.slice(0, 200) });
  });

  // Super Admin RBAC Management
  app.post('/api/admin/admins', requireAdmin, requireSuperAdmin, (req, res) => {
    const { email, displayName, role, isActive } = req.body ?? {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(displayName || '').trim();
    if (!cleanEmail.includes('@') || cleanEmail.length < 5 || cleanEmail.length > 254) {
      res.status(400).json({ error: 'A valid administrator email address is required.' });
      return;
    }
    if (cleanName.length < 2 || cleanName.length > 120) {
      res.status(400).json({ error: 'Display name must be 2-120 characters.' });
      return;
    }
    const cleanRole: AdminRole = role === 'super_admin' ? 'super_admin' : 'content_manager';
    if (cleanEmail === BOOTSTRAPPED_OWNER_EMAIL && (cleanRole !== 'super_admin' || isActive === false)) {
      res.status(400).json({ error: 'Primary platform owner cannot be deactivated or downgraded.' });
      return;
    }

    const state = getDbState();
    const now = new Date().toISOString();
    const existing = state.administrators[cleanEmail];
    state.administrators[cleanEmail] = {
      email: cleanEmail,
      displayName: cleanName,
      role: cleanRole,
      isActive: isActive !== false,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    recordAuditLog({
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
      action: 'UPSERT_ADMINISTRATOR',
      targetCollection: 'administrators',
      targetId: cleanEmail,
      summary: `Set administrator ${cleanEmail} role=${cleanRole} active=${isActive !== false}`,
    });
    persistState();
    res.json({ administrator: state.administrators[cleanEmail] });
  });

  // System Settings (Super Admin)
  app.put('/api/admin/settings', requireAdmin, requireSuperAdmin, (req, res) => {
    const state = getDbState();
    const { settings, error } = normalizeSystemSettingsUpdate(state.systemSettings, req.body ?? {});
    if (error) {
      return res.status(400).json({ error });
    }
    state.systemSettings = settings;
    recordAuditLog({
      actorEmail: req.adminUser!.email,
      actorRole: req.adminUser!.role,
      action: 'UPDATE_SYSTEM_SETTINGS',
      targetCollection: 'system_settings',
      targetId: 'global',
      summary: `Updated settings: brand (${settings.platformName}), access=${settings.siteLive === false ? 'PAUSED' : 'LIVE'}, owner (${settings.ownerName || 'none'}), year=${settings.examYear}, retention=${settings.retentionDays}d`,
    });
    persistState();
    res.json({ systemSettings: state.systemSettings });
  });

  const httpServer = http.createServer(app);

  // ------------------------------------------------------------------
  // Frontend Serving (Vite Dev Middleware vs Production Static)
  // ------------------------------------------------------------------
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist'));
  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest'
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = Number(process.env.PORT || 3000);
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`NaijaPrep UTME CBT server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
