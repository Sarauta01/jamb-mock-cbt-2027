import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileUp,
  LogOut,
  Mail,
  MailOpen,
  MessageCircle,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { auth } from '../firebase.ts';
import type {
  CombinationGuidanceType,
  CombinationVerificationStatus,
  CsvImportMode,
  CsvStatusOverride,
  Department,
  DirectMessageRecord,
  ExaminationResult,
  OptionLetter,
  OwnerPhotoSize,
  QuestionFull,
  QuestionStatus,
  Subject,
} from '../types/cbt.ts';
import {
  buildQuestionExportCsv,
  generateQuestionImportTemplateCsv,
  parseQuestionImportCsv,
  serializeCsv,
} from '../utils/csv.ts';
import { compressPassportImageFile } from '../utils/imageCompress.ts';
import { buildContactHref, formatDisplayPhoneNumber } from '../utils/validation.ts';
import {
  adminAddSubjectData,
  adminBulkDeleteQuestionsData,
  adminBulkUpdateQuestionStatusData,
  adminClearAuditLogsData,
  adminClearPracticeData,
  adminDeleteMessageData,
  adminDeleteQuestionData,
  adminDeleteTopicData,
  adminFetchMessagesData,
  adminImportCsvData,
  adminRestoreDemoQuestionsData,
  adminSaveAdministratorData,
  adminSaveDepartmentWithMetadataData,
  adminSaveExamConfigData,
  adminSaveQuestionData,
  adminSaveSettingsData,
  adminSearchReportsData,
  adminToggleDepartmentData,
  adminToggleSubjectData,
  adminTransitionQuestionWorkflowData,
  adminUpdateMessageStatusData,
  adminUpdateTopicData,
  loadAdminOverviewData,
  type AdminOverviewData,
} from '../services/cbtClient.ts';
import {
  countAuditByCategory,
  filterAuditLogs,
  formatAuditActionLabel,
  type AuditCategoryFilter,
} from '../utils/adminActivity.ts';
import { OwnerControlPanel } from './OwnerControlPanel.tsx';
import {
  AiQuestionGeneratorPanel,
  DuplicateReviewPanel,
  ReferenceBooksPanel,
  SubjectEditInline,
  TopicManagerInline,
} from './AdminUpgradePanels.tsx';

type AdminTab =
  | 'overview'
  | 'owner'
  | 'departments'
  | 'subjects'
  | 'questions'
  | 'examination'
  | 'reports'
  | 'messages'
  | 'security';

const ADMIN_MANUAL_LOGIN_KEY = 'naijaprep_admin_manual_login_v1';

interface AdminDashboardViewProps {
  onCatalogUpdated: () => void;
  onAuthStateChange?: (authenticated: boolean) => void;
}

function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8;') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  onCatalogUpdated,
  onAuthStateChange,
}) => {
  const [authReady, setAuthReady] = useState(false);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [authError, setAuthError] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const explicitSignInRef = useRef(false);
  const [loadingData, setLoadingData] = useState(false);
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Forms state
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptFaculty, setNewDeptFaculty] = useState('');
  const [newDeptIbass, setNewDeptIbass] = useState('');
  const [newDeptSubs, setNewDeptSubs] = useState<string[]>(['eng', 'mth', 'phy', 'chm']);
  const [newDeptGuidanceType, setNewDeptGuidanceType] = useState<CombinationGuidanceType>('general');
  const [newDeptVerificationStatus, setNewDeptVerificationStatus] =
    useState<CombinationVerificationStatus>('verified');
  const [newDeptVerificationSource, setNewDeptVerificationSource] = useState('General Practice Guidance');
  const [newDeptAcademicSession, setNewDeptAcademicSession] = useState('2026/2027');
  const [newDeptVerificationDate, setNewDeptVerificationDate] = useState('');
  const [newDeptNotes, setNewDeptNotes] = useState('');
  const [deptSearch, setDeptSearch] = useState('');
  const [deptFacultyFilter, setDeptFacultyFilter] = useState('all');
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);

  const [newSubCode, setNewSubCode] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);

  const [qSubPanel, setQSubPanel] = useState<'bank' | 'ai' | 'reference' | 'duplicates'>('bank');
  const [qFilterSubject, setQFilterSubject] = useState('all');
  const [qFilterStatus, setQFilterStatus] = useState('all');
  const [qSearch, setQSearch] = useState('');
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [qSubjectId, setQSubjectId] = useState('eng');
  const [qTopicId, setQTopicId] = useState('top_eng_lexis');
  const [qStem, setQStem] = useState('');
  const [qOptA, setQOptA] = useState('');
  const [qOptB, setQOptB] = useState('');
  const [qOptC, setQOptC] = useState('');
  const [qOptD, setQOptD] = useState('');
  const [qCorrect, setQCorrect] = useState<OptionLetter>('A');
  const [qExplanation, setQExplanation] = useState('');
  const [qImageUrl, setQImageUrl] = useState('');
  const [qStatus, setQStatus] = useState<QuestionStatus>('draft');
  const [qIsDemo, setQIsDemo] = useState(false);
  const [previewQuestion, setPreviewQuestion] = useState<QuestionFull | null>(null);
  const [csvImportText, setCsvImportText] = useState('');
  const [csvImportDemo, setCsvImportDemo] = useState(false);
  const [csvImportMode, setCsvImportMode] = useState<CsvImportMode>('upsert');
  const [csvStatusOverride, setCsvStatusOverride] = useState<CsvStatusOverride>('csv');
  const [csvRowStatuses, setCsvRowStatuses] = useState<Record<number, QuestionStatus>>({});
  const [csvSelectedRows, setCsvSelectedRows] = useState<Set<number>>(new Set());
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(new Set());
  const [confirmDeleteMode, setConfirmDeleteMode] = useState<'selected' | 'all' | null>(null);
  const [confirmBulkStatusMode, setConfirmBulkStatusMode] = useState<'publish_all' | 'draft_all' | null>(null);
  const [confirmClearPractice, setConfirmClearPractice] = useState(false);
  const [clearingPractice, setClearingPractice] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [showAllQuestions, setShowAllQuestions] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);

  const [examTitle, setExamTitle] = useState('');
  const [examDuration, setExamDuration] = useState(120);
  const [examEngCount, setExamEngCount] = useState(60);
  const [examOtherCount, setExamOtherCount] = useState(40);
  const [examPublished, setExamPublished] = useState(true);

  const [reportSearch, setReportSearch] = useState('');
  const [reports, setReports] = useState<ExaminationResult[]>([]);

  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'content_manager' | 'super_admin'>('content_manager');
  const [platformNameSetting, setPlatformNameSetting] = useState('NaijaPrep UTME 2027 CBT');
  const [examYearSetting, setExamYearSetting] = useState(2027);
  const [ownerNameSetting, setOwnerNameSetting] = useState('NaijaPrep UTME Initiative');
  const [ownerBioSetting, setOwnerBioSetting] = useState('');
  const [contactInfoSetting, setContactInfoSetting] = useState('');
  const [ownerPhotoUrlSetting, setOwnerPhotoUrlSetting] = useState('');
  const [ownerPhotoSizeSetting, setOwnerPhotoSizeSetting] = useState<OwnerPhotoSize>('medium');
  const [disclaimerTextSetting, setDisclaimerTextSetting] = useState('');
  const [retentionDays, setRetentionDays] = useState(90);
  const [siteLiveSetting, setSiteLiveSetting] = useState(true);
  const [maintenanceMessageSetting, setMaintenanceMessageSetting] = useState('');
  const [togglingSiteLive, setTogglingSiteLive] = useState(false);
  const [refreshingData, setRefreshingData] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditCategory, setAuditCategory] = useState<AuditCategoryFilter>('all');
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);
  const [clearingLogs, setClearingLogs] = useState(false);
  const [messages, setMessages] = useState<DirectMessageRecord[]>([]);
  const [messageFilter, setMessageFilter] = useState<'all' | 'unread' | 'read'>('all');

  useEffect(() => {
    onAuthStateChange?.(Boolean(idToken && data));
  }, [idToken, data, onAuthStateChange]);

  useEffect(() => {
    return () => {
      onAuthStateChange?.(false);
    };
  }, [onAuthStateChange]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
        let manualRequired = false;
        try {
          manualRequired = sessionStorage.getItem(ADMIN_MANUAL_LOGIN_KEY) === '1';
        } catch {
          manualRequired = false;
        }
        if (manualRequired && !explicitSignInRef.current) {
          await signOut(auth).catch(() => undefined);
          setIdToken(null);
          setData(null);
          setAuthReady(true);
          return;
        }
        const token = await user.getIdToken();
        setIdToken(token);
      } else {
        setIdToken(null);
        setData(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadAdminOverview = async (
    token: string,
    silent = false,
    options?: { forceFresh?: boolean; rethrow?: boolean },
  ) => {
    if (!silent) setLoadingData(true);
    setAuthError('');
    try {
      const overview = await loadAdminOverviewData(token, {
        forceFresh: options?.forceFresh,
      });
      setData(overview);
      setExamTitle(overview.examination.title);
      setExamDuration(overview.examination.durationMinutes);
      setExamEngCount(overview.examination.englishQuestionCount);
      setExamOtherCount(overview.examination.otherSubjectQuestionCount);
      setExamPublished(overview.examination.isPublished);
      setPlatformNameSetting(overview.systemSettings.platformName || 'NaijaPrep UTME 2027 CBT');
      setExamYearSetting(overview.systemSettings.examYear || 2027);
      setOwnerNameSetting(overview.systemSettings.ownerName ?? 'NaijaPrep UTME Initiative');
      setOwnerBioSetting(overview.systemSettings.ownerBio ?? '');
      setContactInfoSetting(overview.systemSettings.contactInfo ?? '');
      setOwnerPhotoUrlSetting(overview.systemSettings.ownerPhotoUrl ?? '');
      setOwnerPhotoSizeSetting(
        overview.systemSettings.ownerPhotoSize === 'small' ||
          overview.systemSettings.ownerPhotoSize === 'large'
          ? overview.systemSettings.ownerPhotoSize
          : 'medium',
      );
      setDisclaimerTextSetting(overview.systemSettings.disclaimerText ?? '');
      setRetentionDays(overview.systemSettings.retentionDays);
      setSiteLiveSetting(overview.systemSettings.siteLive !== false);
      setMaintenanceMessageSetting(overview.systemSettings.maintenanceMessage ?? '');
      setReports(overview.recentResults);
      setMessages(overview.directMessages ?? []);
      setLastRefreshedAt(new Date().toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      setSelectedQuestionIds((prev) => {
        if (prev.size === 0) return prev;
        const validIds = new Set(overview.questions.map((q) => q.id));
        const next = new Set<string>();
        prev.forEach((id) => {
          if (validIds.has(id)) next.add(id);
        });
        return next;
      });
    } catch (err) {
      if (options?.rethrow) {
        throw err;
      }
      if (!silent) {
        setAuthError(err instanceof Error ? err.message : 'Unable to load administrator dashboard.');
        setData(null);
        setIdToken(null);
        try {
          sessionStorage.setItem(ADMIN_MANUAL_LOGIN_KEY, '1');
        } catch {
          // ignore storage errors
        }
        await signOut(auth).catch(() => undefined);
      }
    } finally {
      if (!silent) setLoadingData(false);
    }
  };

  const handleRefreshData = async () => {
    if (refreshingData) return;
    setRefreshingData(true);
    try {
      let token = idToken;
      if (auth.currentUser) {
        token = await auth.currentUser.getIdToken(true);
        setIdToken(token);
      }
      if (!token) {
        showToast('err', 'Your session expired. Please sign in again to refresh.');
        return;
      }
      await loadAdminOverview(token, true, { forceFresh: true, rethrow: true });
      onCatalogUpdated();
      showToast('ok', 'All dashboard data refreshed.');
    } catch (err) {
      showToast(
        'err',
        err instanceof Error ? err.message : 'Unable to refresh data. Please try again.',
      );
    } finally {
      setRefreshingData(false);
    }
  };

  useEffect(() => {
    if (authReady && idToken) {
      void loadAdminOverview(idToken);
    }
  }, [authReady, idToken]);

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const cleanEmail = emailInput.trim();
    if (!cleanEmail || !passwordInput) {
      setAuthError('Enter both your registered administrator email and password.');
      return;
    }
    setSigningIn(true);
    explicitSignInRef.current = true;
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, passwordInput);
      try {
        sessionStorage.removeItem(ADMIN_MANUAL_LOGIN_KEY);
      } catch {
        // ignore storage errors
      }
      const token = await cred.user.getIdToken(true);
      setPasswordInput('');
      setIdToken(token);
    } catch (err) {
      explicitSignInRef.current = false;
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/operation-not-allowed') {
        setAuthError(
          'Email & Password sign-in is not yet enabled in Firebase Authentication. Enable it in Firebase Console (Authentication → Sign-in method → Email/Password), or use "Sign in with Google" below.',
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setAuthError('Invalid email address or password. Check your credentials and try again.');
      } else if (code === 'auth/too-many-requests') {
        setAuthError('Too many failed sign-in attempts. Please wait a moment and try again.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Email sign-in failed.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setSigningIn(true);
    explicitSignInRef.current = true;
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      try {
        sessionStorage.removeItem(ADMIN_MANUAL_LOGIN_KEY);
      } catch {
        // ignore storage errors
      }
      const token = await cred.user.getIdToken(true);
      setIdToken(token);
    } catch (err) {
      explicitSignInRef.current = false;
      setAuthError(err instanceof Error ? err.message : 'Sign-in was cancelled or failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    explicitSignInRef.current = false;
    try {
      sessionStorage.setItem(ADMIN_MANUAL_LOGIN_KEY, '1');
    } catch {
      // ignore storage errors
    }
    await signOut(auth).catch(() => undefined);
    setIdToken(null);
    setData(null);
    setEmailInput('');
    setPasswordInput('');
    setAuthError('');
    onAuthStateChange?.(false);
  };

  const handleClearAuditLogs = async () => {
    if (!idToken) return;
    setClearingLogs(true);
    try {
      await adminClearAuditLogsData(idToken);
      setConfirmClearLogs(false);
      await loadAdminOverview(idToken, true, { forceFresh: true });
      showToast('ok', 'All security audit logs and administrative activity cleared.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to clear audit logs.');
    } finally {
      setClearingLogs(false);
    }
  };

  const showToast = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 6000);
  };

  // Filtered Questions
  const allFilteredQuestions = useMemo(() => {
    if (!data) return [];
    const search = qSearch.trim().toLowerCase();
    return data.questions
      .filter((q) => (qFilterSubject === 'all' ? true : q.subjectId === qFilterSubject))
      .filter((q) => (qFilterStatus === 'all' ? true : q.status === qFilterStatus))
      .filter((q) => (!search ? true : q.stem.toLowerCase().includes(search) || q.id.toLowerCase().includes(search)));
  }, [data, qFilterSubject, qFilterStatus, qSearch]);

  const filteredQuestions = useMemo(() => {
    return showAllQuestions ? allFilteredQuestions : allFilteredQuestions.slice(0, 100);
  }, [allFilteredQuestions, showAllQuestions]);

  const dashboardExamActivity = useMemo(() => {
    if (!data) return [];
    const resultByAttemptId = new Map<string, ExaminationResult>();
    for (const r of data.recentResults) {
      resultByAttemptId.set(r.attemptId, r);
    }

    const rows: Array<{
      key: string;
      studentName: string;
      departmentName: string;
      statusLabel: 'Submitted' | 'Time Expired' | 'In Progress';
      scoreText: string;
      timestampIso: string;
    }> = [];

    for (const r of data.recentResults) {
      rows.push({
        key: `res_${r.id}`,
        studentName: r.studentName,
        departmentName: r.departmentName,
        statusLabel: r.submissionReason === 'time_expired' ? 'Time Expired' : 'Submitted',
        scoreText: `${r.practiceScore}/${r.totalQuestions} (${r.percentage}%)`,
        timestampIso: r.examDateIso,
      });
    }

    for (const att of data.recentAttempts || []) {
      if (!resultByAttemptId.has(att.id)) {
        rows.push({
          key: `att_${att.id}`,
          studentName: att.studentName,
          departmentName: att.departmentName,
          statusLabel:
            att.status === 'in_progress'
              ? 'In Progress'
              : att.status === 'expired'
              ? 'Time Expired'
              : 'Submitted',
          scoreText: att.status === 'in_progress' ? `${att.totalQuestions} Qs (active)` : 'Pending sync',
          timestampIso: new Date(att.submittedAtMs || att.startedAtMs || Date.now()).toISOString(),
        });
      }
    }

    return rows
      .sort((a, b) => (b.timestampIso || '').localeCompare(a.timestampIso || ''))
      .slice(0, 50);
  }, [data]);

  const subjectTopics = useMemo(() => {
    if (!data) return [];
    return data.topics.filter((t) => t.subjectId === qSubjectId);
  }, [data, qSubjectId]);

  const subjectCodeToId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of data?.subjects ?? []) {
      map[s.code.toUpperCase()] = s.id;
    }
    return map;
  }, [data]);

  const csvPreview = useMemo(() => {
    if (!csvImportText.trim()) return null;
    return parseQuestionImportCsv(csvImportText, subjectCodeToId, csvStatusOverride, csvRowStatuses);
  }, [csvImportText, subjectCodeToId, csvStatusOverride, csvRowStatuses]);

  const availableFaculties = useMemo(() => {
    const set = new Set<string>();
    for (const d of data?.departments ?? []) {
      if (d.faculty) set.add(d.faculty);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [data]);

  const filteredDepartments = useMemo(() => {
    if (!data) return [];
    const term = deptSearch.trim().toLowerCase();
    return data.departments.filter((d) => {
      if (deptFacultyFilter !== 'all' && d.faculty !== deptFacultyFilter) return false;
      if (!term) return true;
      return d.name.toLowerCase().includes(term) || d.faculty.toLowerCase().includes(term);
    });
  }, [data, deptSearch, deptFacultyFilter]);

  const resetDepartmentForm = () => {
    setEditingDeptId(null);
    setNewDeptName('');
    setNewDeptFaculty('');
    setNewDeptIbass('');
    setNewDeptGuidanceType('general');
    setNewDeptVerificationStatus('verified');
    setNewDeptVerificationSource('General Practice Guidance');
    setNewDeptAcademicSession('2026/2027');
    setNewDeptVerificationDate('');
    setNewDeptNotes('');
  };

  // Handlers
  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idToken) return;
    try {
      await adminSaveDepartmentWithMetadataData(idToken, editingDeptId, {
        name: newDeptName,
        faculty: newDeptFaculty,
        ibassReference: newDeptIbass,
        subjectIds: newDeptSubs,
        isActive: true,
        guidanceType: newDeptGuidanceType,
        verificationStatus: newDeptVerificationStatus,
        verificationSource: newDeptVerificationSource.trim() || undefined,
        academicSession: newDeptAcademicSession.trim() || undefined,
        verificationDate: newDeptVerificationDate.trim() || undefined,
        notes: newDeptNotes.trim() || undefined,
      });
      const wasEdit = Boolean(editingDeptId);
      resetDepartmentForm();
      showToast('ok', wasEdit ? 'Department and combination updated.' : 'Department and combination created.');
      await loadAdminOverview(idToken);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to save department.');
    }
  };

  const handleWorkflowTransition = async (q: QuestionFull, nextStatus: QuestionStatus) => {
    if (!idToken) return;
    setBusyAction(true);
    try {
      const checks =
        nextStatus === 'approved' || nextStatus === 'published'
          ? {
              syllabusAligned: true,
              singleCorrectAnswer: true,
              clearWording: true,
              noFabricatedReference: true,
            }
          : undefined;
      await adminTransitionQuestionWorkflowData(idToken, q.id, {
        nextStatus,
        validationChecks: checks,
      });
      showToast('ok', `Moved question ${q.id} to ${nextStatus.toUpperCase()}.`);
      await loadAdminOverview(idToken, true);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Workflow transition failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleDepartment = async (dept: Department) => {
    if (!idToken) return;
    try {
      await adminToggleDepartmentData(idToken, dept);
      await loadAdminOverview(idToken);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to toggle department.');
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idToken) return;
    try {
      await adminAddSubjectData(idToken, { code: newSubCode, name: newSubName });
      setNewSubCode('');
      setNewSubName('');
      showToast('ok', 'Subject added successfully.');
      await loadAdminOverview(idToken);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to add subject.');
    }
  };

  const handleToggleSubject = async (sub: Subject) => {
    if (!idToken) return;
    try {
      await adminToggleSubjectData(idToken, sub);
      await loadAdminOverview(idToken);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to update subject.');
    }
  };

  const handleActivateAllInactiveTopics = async () => {
    if (!idToken || !data) return;
    const inactiveTopics = data.topics.filter((t) => !t.isActive);
    if (inactiveTopics.length === 0) {
      showToast('ok', 'All syllabus topics are already active.');
      return;
    }
    setBusyAction(true);
    try {
      for (const topic of inactiveTopics) {
        await adminUpdateTopicData(idToken, topic.id, { isActive: true });
      }
      showToast('ok', `Activated ${inactiveTopics.length} inactive topic(s).`);
      await loadAdminOverview(idToken, true);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to activate inactive topics.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idToken) return;
    try {
      await adminSaveQuestionData(idToken, editingQuestionId, {
        subjectId: qSubjectId,
        topicId: qTopicId || subjectTopics[0]?.id || 'top_eng_lexis',
        stem: qStem,
        optionA: qOptA,
        optionB: qOptB,
        optionC: qOptC,
        optionD: qOptD,
        correctOption: qCorrect,
        explanation: qExplanation,
        imageUrl: qImageUrl,
        status: qStatus,
        isDemo: qIsDemo,
      });
      setEditingQuestionId(null);
      setQStem('');
      setQOptA('');
      setQOptB('');
      setQOptC('');
      setQOptD('');
      setQExplanation('');
      setQImageUrl('');
      showToast('ok', editingQuestionId ? 'Question updated.' : 'Question saved to bank.');
      await loadAdminOverview(idToken);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not save question.');
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    if (!idToken) return;
    try {
      await adminDeleteQuestionData(idToken, id);
      setSelectedQuestionIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      showToast('ok', 'Question deleted.');
      await loadAdminOverview(idToken, true);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleClearPracticeData = async () => {
    if (!idToken || !isSuperAdmin) return;
    setClearingPractice(true);
    try {
      await adminClearPracticeData(idToken);
      setReports([]);
      setConfirmClearPractice(false);
      await loadAdminOverview(idToken, true);
      showToast('ok', 'Cleared all Dashboard and Practice Report data.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not clear practice data.');
    } finally {
      setClearingPractice(false);
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (!idToken || !confirmDeleteMode) return;
    setBusyAction(true);
    try {
      if (confirmDeleteMode === 'selected') {
        const ids = Array.from(selectedQuestionIds);
        const res = await adminBulkDeleteQuestionsData(idToken, { ids });
        setSelectedQuestionIds(new Set());
        showToast('ok', `Deleted ${res.deletedCount} selected question(s).`);
      } else {
        const res = await adminBulkDeleteQuestionsData(idToken, {
          deleteAll: true,
          subjectId: qFilterSubject,
        });
        setSelectedQuestionIds(new Set());
        showToast(
          'ok',
          `Deleted all ${res.deletedCount} question(s)${qFilterSubject !== 'all' ? ' in selected subject' : ' from the bank'}.`,
        );
      }
      setConfirmDeleteMode(null);
      await loadAdminOverview(idToken, true);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Bulk delete failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRestoreDemoQuestions = async () => {
    if (!idToken) return;
    setBusyAction(true);
    try {
      const res = await adminRestoreDemoQuestionsData(idToken);
      showToast('ok', `Restored ${res.restoredCount} built-in mock sample questions.`);
      await loadAdminOverview(idToken, true);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not restore sample questions.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteTopic = async (topicId: string, topicName: string) => {
    if (!idToken) return;
    setBusyAction(true);
    try {
      await adminDeleteTopicData(idToken, topicId);
      showToast('ok', `Removed topic "${topicName}".`);
      await loadAdminOverview(idToken, true);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not remove topic.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleBulkStatusUpdate = async (
    scope: 'selected' | 'all',
    targetStatus: QuestionStatus,
  ) => {
    if (!idToken) return;
    setBusyAction(true);
    try {
      const res =
        scope === 'selected'
          ? await adminBulkUpdateQuestionStatusData(idToken, {
              ids: Array.from(selectedQuestionIds),
              status: targetStatus,
            })
          : await adminBulkUpdateQuestionStatusData(idToken, {
              applyToAll: true,
              subjectId: qFilterSubject,
              status: targetStatus,
            });
      setConfirmBulkStatusMode(null);
      if (scope === 'selected') {
        setSelectedQuestionIds(new Set());
      }
      showToast(
        'ok',
        `Updated ${res.updatedCount} question(s) to ${targetStatus.toUpperCase()}.`,
      );
      await loadAdminOverview(idToken, true);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Bulk status update failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCsvTextInput = (nextText: string) => {
    setCsvImportText(nextText);
    setCsvRowStatuses({});
    if (!nextText.trim()) {
      setCsvSelectedRows(new Set());
      return;
    }
    const parsed = parseQuestionImportCsv(nextText, subjectCodeToId, csvStatusOverride);
    setCsvSelectedRows(new Set(parsed.validRows.map((r) => r.rowNumber)));
  };

  const applyCsvTickBoxStatus = (targetStatus: QuestionStatus, applyToAll: boolean) => {
    if (!csvPreview || csvPreview.validRows.length === 0) return;
    setCsvRowStatuses((prev) => {
      const next: Record<number, QuestionStatus> = { ...prev };
      for (const row of csvPreview.validRows) {
        if (applyToAll || csvSelectedRows.has(row.rowNumber)) {
          next[row.rowNumber] = targetStatus;
        }
      }
      return next;
    });
    if (applyToAll) {
      setCsvSelectedRows(new Set(csvPreview.validRows.map((r) => r.rowNumber)));
    }
  };

  const handleImportCsv = async () => {
    if (!idToken) return;
    setBusyAction(true);
    try {
      const res = await adminImportCsvData(
        idToken,
        csvImportText,
        csvImportDemo,
        csvImportMode,
        csvStatusOverride,
        Object.keys(csvRowStatuses).length > 0 ? csvRowStatuses : undefined,
      );
      setCsvImportText('');
      setCsvRowStatuses({});
      setCsvSelectedRows(new Set());
      const parts: string[] = [];
      if (typeof res.updatedCount === 'number' && res.updatedCount > 0) {
        parts.push(`${res.updatedCount} updated`);
      }
      if (typeof res.insertedCount === 'number' && res.insertedCount > 0) {
        parts.push(`${res.insertedCount} added`);
      }
      if (typeof res.replacedCount === 'number' && res.replacedCount > 0) {
        parts.push(`${res.replacedCount} previous removed`);
      }
      const detail = parts.length > 0 ? parts.join(', ') : `${res.importedCount} processed`;
      showToast(
        'ok',
        `CSV Import complete: ${detail}.${res.errors?.length ? ` (${res.errors.length} skipped)` : ''}`,
      );
      await loadAdminOverview(idToken, true);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveExamConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idToken) return;
    try {
      await adminSaveExamConfigData(idToken, {
        title: examTitle,
        durationMinutes: examDuration,
        englishQuestionCount: examEngCount,
        otherSubjectQuestionCount: examOtherCount,
        isPublished: examPublished,
      });
      showToast('ok', 'Examination configuration saved.');
      await loadAdminOverview(idToken);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to save exam config.');
    }
  };

  const handleSearchReports = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!idToken) return;
    try {
      const found = await adminSearchReportsData(idToken, reportSearch);
      setReports(found);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Search failed.');
    }
  };

  const handleExportResultsCsv = () => {
    const csv = serializeCsv(
      ['Result ID', 'Student Name', 'Department', 'Exam Date', 'Score', 'Total', 'Percentage', 'Correct', 'Incorrect', 'Unanswered', 'Reason'],
      reports.map((r) => [
        r.id,
        r.studentName,
        r.departmentName,
        r.examDateIso,
        r.practiceScore,
        r.totalQuestions,
        `${r.percentage}%`,
        r.correctAnswers,
        r.incorrectAnswers,
        r.unansweredQuestions,
        r.submissionReason,
      ]),
    );
    downloadTextFile('naijaprep-practice-results.csv', csv);
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idToken) return;
    try {
      await adminSaveAdministratorData(idToken, {
        email: newAdminEmail,
        displayName: newAdminName,
        role: newAdminRole,
        isActive: true,
      });
      setNewAdminEmail('');
      setNewAdminName('');
      showToast('ok', 'Administrator role updated.');
      await loadAdminOverview(idToken);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to update administrator.');
    }
  };

  const handleOwnerPassportUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressPassportImageFile(file);
      setOwnerPhotoUrlSetting(compressed);
      showToast(
        'ok',
        'Passport photo ready. Click "Save Owner Profile & Settings" to publish it.',
      );
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to process image file.');
    }
  };

  const handleSaveSystemSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idToken) return;
    setSavingSettings(true);
    try {
      await adminSaveSettingsData(idToken, {
        platformName: platformNameSetting,
        examYear: examYearSetting,
        ownerName: ownerNameSetting,
        ownerBio: ownerBioSetting,
        contactInfo: contactInfoSetting,
        ownerPhotoUrl: ownerPhotoUrlSetting,
        ownerPhotoSize: ownerPhotoSizeSetting,
        disclaimerText: disclaimerTextSetting,
        retentionDays,
        siteLive: siteLiveSetting,
        maintenanceMessage: maintenanceMessageSetting,
      });
      showToast('ok', 'Owner profile, branding, disclaimer, and system settings saved.');
      await loadAdminOverview(idToken, true, { forceFresh: true });
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleToggleSiteLive = async (nextLive: boolean) => {
    if (!idToken) return;
    setTogglingSiteLive(true);
    try {
      await adminSaveSettingsData(idToken, {
        siteLive: nextLive,
        maintenanceMessage: maintenanceMessageSetting.trim(),
      });
      setSiteLiveSetting(nextLive);
      showToast(
        'ok',
        nextLive
          ? 'Platform is now LIVE and open to public students.'
          : 'Public access paused. Visitors now see the maintenance screen while Admin Portal stays open.',
      );
      await loadAdminOverview(idToken, true);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to update website live status.');
    } finally {
      setTogglingSiteLive(false);
    }
  };

  const handleSaveMaintenanceMessage = async () => {
    if (!idToken) return;
    setTogglingSiteLive(true);
    try {
      await adminSaveSettingsData(idToken, {
        siteLive: siteLiveSetting,
        maintenanceMessage: maintenanceMessageSetting.trim(),
      });
      showToast('ok', 'Maintenance notice updated.');
      await loadAdminOverview(idToken, true);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to save maintenance notice.');
    } finally {
      setTogglingSiteLive(false);
    }
  };

  const handleRefreshMessages = async () => {
    if (!idToken) return;
    try {
      const res = await adminFetchMessagesData(idToken);
      setMessages(res.messages);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to refresh messages.');
    }
  };

  const handleToggleMessageStatus = async (msg: DirectMessageRecord) => {
    if (!idToken) return;
    const nextStatus = msg.status === 'unread' ? 'read' : 'unread';
    try {
      await adminUpdateMessageStatusData(idToken, msg.id, nextStatus);
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, status: nextStatus } : m)),
      );
      showToast('ok', nextStatus === 'read' ? 'Message marked as read.' : 'Message marked as unread.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to update message status.');
    }
  };

  const handleDeleteMessage = async (msg: DirectMessageRecord) => {
    if (!idToken) return;
    try {
      await adminDeleteMessageData(idToken, msg.id);
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      showToast('ok', 'Message deleted from inbox.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to delete message.');
    }
  };

  // Sign-In Gate
  if (!authReady || loadingData) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
          Verifying administrator session...
        </div>
      </main>
    );
  }

  if (!idToken || !data) {
    return (
      <main className="max-w-md mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-2xl p-7 sm:p-8 shadow-sm space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center mx-auto">
              <Shield className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Administrator Sign-In</h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Sign in with your registered administrator email &amp; password or choose your authorized Google account.
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800 text-left leading-relaxed"
            >
              {authError}
            </div>
          )}

          <form onSubmit={(e) => void handleEmailSignIn(e)} className="space-y-3.5">
            <div>
              <label
                htmlFor="admin-login-email"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Administrator Email
              </label>
              <input
                id="admin-login-email"
                type="email"
                required
                autoComplete="username"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="Enter registered email"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
            </div>

            <div>
              <label
                htmlFor="admin-login-password"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-lg border border-slate-300 bg-white pl-3.5 pr-11 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Preview password'}
                  aria-pressed={showPassword}
                  title={showPassword ? 'Hide password' : 'Preview password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-700/30 transition-colors cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Use the eye icon to preview your password before signing in.
              </p>
            </div>

            <button
              type="submit"
              disabled={signingIn}
              className="w-full rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {signingIn ? 'Signing in...' : 'Sign in with Email'}
            </button>
          </form>

          <div className="relative flex items-center justify-center">
            <div className="w-full border-t border-slate-200" />
            <span className="bg-white px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
              Or continue with
            </span>
            <div className="w-full border-t border-slate-200" />
          </div>

          <button
            type="button"
            disabled={signingIn}
            onClick={() => void handleGoogleSignIn()}
            className="w-full rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
          >
            Sign in with Google Account
          </button>

          <p className="text-[11px] text-slate-500 text-center leading-relaxed">
            For security, signing out blocks automatic re-login until you choose your account or enter your credentials again.
          </p>
        </div>
      </main>
    );
  }

  const isSuperAdmin = data.admin.role === 'super_admin';
  const unreadMessagesCount = messages.filter((m) => m.status === 'unread').length;
  const filteredMessages = messages.filter((m) =>
    messageFilter === 'all' ? true : m.status === messageFilter,
  );
  const auditCategoryCounts = countAuditByCategory(data.auditLogs);
  const filteredAuditLogs = filterAuditLogs(data.auditLogs, auditSearch, auditCategory);

  const adminTabs = [
    { id: 'overview', label: 'Dashboard' },
    { id: 'owner', label: 'Owner & Control' },
    { id: 'departments', label: 'Departments & Comb.' },
    { id: 'subjects', label: 'Subjects' },
    { id: 'questions', label: 'Question Bank' },
    { id: 'examination', label: 'Exam Settings' },
    { id: 'reports', label: 'Practice Reports' },
    {
      id: 'messages',
      label: unreadMessagesCount > 0 ? `Messages (${unreadMessagesCount})` : 'Messages',
    },
    { id: 'security', label: 'Security & Logs' },
  ] as const;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Cohesive Full-Width Executive Admin Header */}
      <header className="sticky top-0 z-40 bg-slate-900 text-white border-b border-emerald-900/60 shadow-sm no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-emerald-700/90 border border-emerald-500/40 flex items-center justify-center shrink-0">
                <Shield className="w-5 h-5 text-white" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm sm:text-base font-bold tracking-tight truncate">
                    {platformNameSetting || 'NaijaPrep UTME 2027 CBT'}
                  </span>
                  <span className="rounded border border-emerald-400/40 bg-emerald-800/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-100 shrink-0">
                    {isSuperAdmin ? 'Super Admin' : 'Content Mgr'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 truncate">
                  {data.admin.displayName} · {data.admin.email}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {lastRefreshedAt && (
                <span className="hidden sm:inline text-[11px] text-slate-400 font-mono-tabular pr-1">
                  Synced {lastRefreshedAt}
                </span>
              )}
              <button
                type="button"
                disabled={refreshingData}
                onClick={() => void handleRefreshData()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshingData ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {refreshingData ? 'Refreshing...' : 'Refresh Data'}
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/40 bg-red-600/20 px-3.5 py-1.5 text-xs font-semibold text-red-100 hover:bg-red-600 hover:text-white hover:border-red-600 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign Out
              </button>
            </div>
          </div>

          <nav
            aria-label="Administrator navigation"
            role="tablist"
            className="flex items-center gap-1 overflow-x-auto border-t border-slate-800 pt-1"
          >
            {adminTabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveTab(tab.id);
                    if (
                      idToken &&
                      (tab.id === 'overview' ||
                        tab.id === 'owner' ||
                        tab.id === 'reports' ||
                        tab.id === 'messages' ||
                        tab.id === 'security')
                    ) {
                      void loadAdminOverview(idToken, true, { forceFresh: true });
                    }
                  }}
                  className={`px-3.5 py-2.5 text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-emerald-400 text-white'
                      : 'border-transparent text-slate-300 hover:text-white hover:border-slate-600'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6 flex-1">
        {feedback && (
          <div
            role="status"
            className={`rounded-lg border px-4 py-3 text-sm font-medium ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {feedback.text}
          </div>
        )}

      {/* TAB: OWNER & SYSTEM CONTROL */}
      {activeTab === 'owner' && (
        <OwnerControlPanel
          data={data}
          isSuperAdmin={isSuperAdmin}
          refreshing={refreshingData}
          lastRefreshedAt={lastRefreshedAt}
          savingSettings={savingSettings}
          togglingSiteLive={togglingSiteLive}
          clearingPractice={clearingPractice}
          confirmClearPractice={confirmClearPractice}
          platformName={platformNameSetting}
          examYear={examYearSetting}
          ownerName={ownerNameSetting}
          ownerBio={ownerBioSetting}
          contactInfo={contactInfoSetting}
          ownerPhotoUrl={ownerPhotoUrlSetting}
          ownerPhotoSize={ownerPhotoSizeSetting}
          disclaimerText={disclaimerTextSetting}
          retentionDays={retentionDays}
          siteLive={siteLiveSetting}
          maintenanceMessage={maintenanceMessageSetting}
          unreadMessagesCount={unreadMessagesCount}
          onPlatformNameChange={setPlatformNameSetting}
          onExamYearChange={setExamYearSetting}
          onOwnerNameChange={setOwnerNameSetting}
          onOwnerBioChange={setOwnerBioSetting}
          onContactInfoChange={setContactInfoSetting}
          onOwnerPhotoRemove={() => setOwnerPhotoUrlSetting('')}
          onOwnerPhotoUpload={handleOwnerPassportUpload}
          onOwnerPhotoSizeChange={setOwnerPhotoSizeSetting}
          onDisclaimerTextChange={setDisclaimerTextSetting}
          onRetentionDaysChange={setRetentionDays}
          onMaintenanceMessageChange={setMaintenanceMessageSetting}
          onSaveSettings={handleSaveSystemSettings}
          onToggleSiteLive={(nextLive) => void handleToggleSiteLive(nextLive)}
          onSaveMaintenanceMessage={() => void handleSaveMaintenanceMessage()}
          onRefreshAll={() => void handleRefreshData()}
          onSetConfirmClearPractice={setConfirmClearPractice}
          onClearPracticeData={() => void handleClearPracticeData()}
          onNavigateTab={(tab) => setActiveTab(tab)}
        />
      )}

      {/* TAB A: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Total Examination Attempts</p>
              <p className="text-3xl font-bold text-slate-900 font-mono-tabular mt-1">
                {data.stats.totalAttempts}
              </p>
              <p className="text-xs text-slate-600 mt-1 font-mono-tabular">
                {data.stats.submittedResults} submitted
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Total Guest Students</p>
              <p className="text-3xl font-bold text-slate-900 font-mono-tabular mt-1">
                {data.stats.totalGuestStudents}
              </p>
              <p className="text-xs text-slate-600 mt-1">Active recovery profiles</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Published Questions</p>
              <p className="text-3xl font-bold text-emerald-800 font-mono-tabular mt-1">
                {data.stats.questionStats.published}
              </p>
              <p className="text-xs text-slate-600 mt-1 font-mono-tabular">
                {data.stats.questionStats.total} total ({data.stats.questionStats.draft} drafts)
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Active Programmes</p>
              <p className="text-3xl font-bold text-slate-900 font-mono-tabular mt-1">
                {data.stats.activeDepartments}
              </p>
              <p className="text-xs text-slate-600 mt-1 font-mono-tabular">
                {data.stats.activeSubjects} active / {data.stats.totalSubjects ?? data.subjects.length} subjects
              </p>
            </div>
          </div>

          {data.stats.exposureAnalytics && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Validation Queue</p>
                <p className="text-2xl font-bold font-mono-tabular text-amber-800 mt-1">
                  {data.stats.exposureAnalytics.validationQueueCount}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Duplicate Flags</p>
                <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
                  {data.stats.exposureAnalytics.duplicateCount}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Tracked Exposures</p>
                <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
                  {data.stats.exposureAnalytics.totalExposures}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Bank Coverage</p>
                <p className="text-2xl font-bold font-mono-tabular text-emerald-800 mt-1">
                  {data.stats.exposureAnalytics.coveragePercent}%
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Rotated / Active</p>
                <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
                  {data.stats.exposureAnalytics.rotatedAttempts} / {data.stats.exposureAnalytics.activeAttempts}
                </p>
              </div>
            </div>
          )}

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Recent Examination Activity ({dashboardExamActivity.length})
              </h2>
              <div className="flex flex-wrap items-center gap-3">
                {isSuperAdmin && (dashboardExamActivity.length > 0 || data.stats.totalAttempts > 0 || data.stats.totalGuestStudents > 0) && (
                  confirmClearPractice ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={clearingPractice}
                        onClick={() => void handleClearPracticeData()}
                        className="inline-flex items-center gap-1 rounded bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        {clearingPractice ? 'Clearing...' : 'Confirm Clear'}
                      </button>
                      <button
                        type="button"
                        disabled={clearingPractice}
                        onClick={() => setConfirmClearPractice(false)}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearPractice(true)}
                      className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      Clear Data
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab('reports')}
                  className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
                >
                  Open Full Practice Reports
                </button>
              </div>
            </div>
            {dashboardExamActivity.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No student examination attempts have been recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 sticky top-0">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Student</th>
                      <th className="px-4 py-3 font-semibold">Department</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Score</th>
                      <th className="px-4 py-3 font-semibold text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {dashboardExamActivity.map((item) => (
                      <tr key={item.key} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium text-slate-900">{item.studentName}</td>
                        <td className="px-4 py-3 text-slate-600">{item.departmentName}</td>
                        <td className="px-4 py-3 text-xs font-semibold text-slate-700">
                          {item.statusLabel}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-emerald-800">
                          {item.scoreText}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular text-xs text-slate-500">
                          {new Date(item.timestampIso).toLocaleString('en-NG', { dateStyle: 'short', timeStyle: 'short' })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Recent Administrative Activity ({data.auditLogs.length})
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('security')}
                className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
              >
                View All Audit Logs
              </button>
            </div>
            {data.auditLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No administrative audit events recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 max-h-[340px] overflow-y-auto">
                {data.auditLogs.slice(0, 25).map((log) => (
                  <div key={log.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div className="space-y-0.5">
                      <p className="text-slate-900 font-medium">{log.summary}</p>
                      <p className="text-xs text-slate-500 font-mono-tabular">
                        {log.action} · {log.actorEmail}
                      </p>
                    </div>
                    <span className="text-xs text-slate-500 font-mono-tabular">
                      {new Date(log.createdAt).toLocaleString('en-NG', { dateStyle: 'short', timeStyle: 'short' })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB B: DEPARTMENTS & COMBINATIONS */}
      {activeTab === 'departments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveDepartment}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">
              {editingDeptId ? 'Edit Department & Combination' : 'Add Department & Combination'}
            </h2>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Programme / Department Name</label>
              <input
                type="text"
                required
                value={newDeptName}
                onChange={(e) => setNewDeptName(e.target.value)}
                placeholder="e.g., Biochemistry"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Faculty</label>
              <input
                type="text"
                required
                value={newDeptFaculty}
                onChange={(e) => setNewDeptFaculty(e.target.value)}
                placeholder="e.g., Biological Sciences"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reference Note</label>
              <input
                type="text"
                value={newDeptIbass}
                onChange={(e) => setNewDeptIbass(e.target.value)}
                placeholder="General practice combination — confirm official requirements."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">
                4 Approved UTME Subjects (Use of English is Compulsory)
              </p>
              {[1, 2, 3].map((slotIdx) => (
                <select
                  key={slotIdx}
                  value={newDeptSubs[slotIdx] ?? ''}
                  onChange={(e) => {
                    const copy = [...newDeptSubs];
                    copy[0] = 'eng';
                    copy[slotIdx] = e.target.value;
                    setNewDeptSubs(copy);
                  }}
                  aria-label={`Approved Subject ${slotIdx + 1}`}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {data.subjects
                    .filter((s) => s.id !== 'eng')
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                </select>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Guidance Type</label>
                <select
                  value={newDeptGuidanceType}
                  onChange={(e) => setNewDeptGuidanceType(e.target.value as CombinationGuidanceType)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                >
                  <option value="general">General Consistent Guidance</option>
                  <option value="institution_varies">May Vary by Institution</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Verification Status</label>
                <select
                  value={newDeptVerificationStatus}
                  onChange={(e) =>
                    setNewDeptVerificationStatus(e.target.value as CombinationVerificationStatus)
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                >
                  <option value="verified">Verified</option>
                  <option value="varies_by_institution">May Vary by Institution</option>
                  <option value="draft">Draft / Pending Review</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Verification Source</label>
                <input
                  type="text"
                  value={newDeptVerificationSource}
                  onChange={(e) => setNewDeptVerificationSource(e.target.value)}
                  placeholder="General Practice Guidance"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Session</label>
                <input
                  type="text"
                  value={newDeptAcademicSession}
                  onChange={(e) => setNewDeptAcademicSession(e.target.value)}
                  placeholder="2026/2027"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Verification Date &amp; Institution Note (Optional)
                </label>
                <input
                  type="text"
                  value={newDeptNotes}
                  onChange={(e) => setNewDeptNotes(e.target.value)}
                  placeholder="Note any special subject alternatives or institution-specific rules..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                {editingDeptId ? 'Update Department' : 'Save Department'}
              </button>
              {editingDeptId && (
                <button
                  type="button"
                  onClick={resetDepartmentForm}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 space-y-3">
              <h2 className="text-base font-bold text-slate-900">
                Configured Programmes ({filteredDepartments.length} of {data.departments.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                <input
                  type="search"
                  value={deptSearch}
                  onChange={(e) => setDeptSearch(e.target.value)}
                  placeholder="Search programmes or faculties..."
                  className="flex-1 min-w-[180px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <select
                  aria-label="Filter programmes by faculty"
                  value={deptFacultyFilter}
                  onChange={(e) => setDeptFacultyFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="all">All Faculties ({availableFaculties.length})</option>
                  {availableFaculties.map((fac) => (
                    <option key={fac} value={fac}>
                      {fac}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="divide-y divide-slate-200 max-h-[600px] overflow-y-auto">
              {filteredDepartments.map((dept) => {
                const comb = data.combinations.find((c) => c.departmentId === dept.id);
                const subNames = (comb?.subjectIds ?? [])
                  .map((id) => data.subjects.find((s) => s.id === id)?.code ?? id)
                  .join(' · ');
                return (
                  <div key={dept.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5 flex-1 min-w-[200px]">
                      <p className="text-sm font-bold text-slate-900">
                        {dept.name}{' '}
                        <span className="text-xs font-normal text-slate-500">({dept.faculty})</span>
                      </p>
                      <p className="text-xs text-emerald-800 font-mono-tabular">{subNames}</p>
                      <p className="text-xs text-slate-500">
                        {dept.ibassReference}
                        {comb?.guidanceType === 'institution_varies'
                          ? ' · Institution-specific check required'
                          : ''}
                        {comb?.academicSession ? ` · ${comb.academicSession}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDeptId(dept.id);
                          setNewDeptName(dept.name);
                          setNewDeptFaculty(dept.faculty);
                          setNewDeptIbass(dept.ibassReference);
                          if (comb?.subjectIds.length === 4) setNewDeptSubs(comb.subjectIds);
                          setNewDeptGuidanceType(comb?.guidanceType || 'general');
                          setNewDeptVerificationStatus(comb?.verificationStatus || 'verified');
                          setNewDeptVerificationSource(comb?.verificationSource || 'General Practice Guidance');
                          setNewDeptAcademicSession(comb?.academicSession || '2026/2027');
                          setNewDeptVerificationDate(comb?.verificationDate || '');
                          setNewDeptNotes(comb?.notes || '');
                        }}
                        className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleDepartment(dept)}
                        className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                          dept.isActive
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-300'
                        }`}
                      >
                        {dept.isActive ? 'Active' : 'Inactive'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB C: SUBJECTS */}
      {activeTab === 'subjects' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleAddSubject}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">Add UTME Subject</h2>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Code</label>
              <input
                type="text"
                required
                value={newSubCode}
                onChange={(e) => setNewSubCode(e.target.value)}
                placeholder="e.g., IRS or HIS"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Name</label>
              <input
                type="text"
                required
                value={newSubName}
                onChange={(e) => setNewSubName(e.target.value)}
                placeholder="e.g., History"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
            >
              Add Subject
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
            <div className="px-4 py-3 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="font-semibold">Official UTME Subject Catalogue ({data.subjects.length})</span>
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono-tabular">
                  {data.subjects.filter((s) => s.isActive).length} active ·{' '}
                  {data.subjects.filter((s) => !s.isActive).length} inactive subjects ·{' '}
                  {data.topics.filter((t) => t.isActive).length}/{data.topics.length} active topics
                </span>
                {data.topics.some((t) => !t.isActive) && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleActivateAllInactiveTopics()}
                    className="rounded-md bg-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-900 cursor-pointer disabled:opacity-50"
                  >
                    Activate All Inactive Topics ({data.topics.filter((t) => !t.isActive).length})
                  </button>
                )}
              </div>
            </div>
            {data.subjects.map((sub) => {
              const subTopics = data.topics.filter((t) => t.subjectId === sub.id);
              const isEditing = editingSubjectId === sub.id;
              return (
                <div key={sub.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {sub.name}{' '}
                        <span className="font-mono-tabular text-xs text-slate-500">({sub.code})</span>
                      </p>
                      <p className="text-xs text-slate-500">
                        {sub.isCompulsory ? 'Compulsory UTME Subject' : 'Elective UTME Subject'} ·{' '}
                        {sub.verificationStatus === 'active_bank'
                          ? 'Active Question Bank'
                          : sub.verificationStatus === 'verified_syllabus'
                          ? 'Verified Syllabus'
                          : 'Pending Review'}{' '}
                        · {subTopics.length} topic(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingSubjectId(isEditing ? null : sub.id)}
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {isEditing ? 'Close' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        disabled={sub.id === 'eng'}
                        onClick={() => void handleToggleSubject(sub)}
                        className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                          sub.isActive
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-300'
                        }`}
                      >
                        {sub.isActive ? 'Active' : 'Inactive'}
                      </button>
                    </div>
                  </div>
                  {isEditing && idToken && (
                    <SubjectEditInline
                      idToken={idToken}
                      subject={sub}
                      onSaved={async (msg) => {
                        showToast('ok', msg);
                        await loadAdminOverview(idToken, true);
                        onCatalogUpdated();
                      }}
                      onError={(msg) => showToast('err', msg)}
                      onCancel={() => setEditingSubjectId(null)}
                    />
                  )}
                  {idToken && (
                    <TopicManagerInline
                      idToken={idToken}
                      subjectId={sub.id}
                      topics={subTopics}
                      busyAction={busyAction}
                      onDeleteTopic={handleDeleteTopic}
                      onSaved={async (msg) => {
                        showToast('ok', msg);
                        await loadAdminOverview(idToken, true);
                        onCatalogUpdated();
                      }}
                      onError={(msg) => showToast('err', msg)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB D: QUESTION BANK & CSV IMPORT */}
      {activeTab === 'questions' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
            {(
              [
                { id: 'bank', label: 'Question Bank & CSV' },
                { id: 'ai', label: 'AI Draft Generator' },
                { id: 'reference', label: 'Reference Books' },
                { id: 'duplicates', label: 'Duplicates & Similarity' },
              ] as const
            ).map((subTab) => (
              <button
                key={subTab.id}
                type="button"
                onClick={() => setQSubPanel(subTab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  qSubPanel === subTab.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {subTab.label}
              </button>
            ))}
          </div>

          {qSubPanel === 'ai' && idToken && (
            <AiQuestionGeneratorPanel
              idToken={idToken}
              subjects={data.subjects}
              topics={data.topics}
              initialBooks={data.referenceBooks}
              onGenerated={async (msg) => {
                showToast('ok', msg);
                await loadAdminOverview(idToken, true);
              }}
              onError={(msg) => showToast('err', msg)}
            />
          )}

          {qSubPanel === 'reference' && idToken && (
            <ReferenceBooksPanel
              idToken={idToken}
              initialBooks={data.referenceBooks}
              subjects={data.subjects}
              onUpdated={async (msg) => {
                showToast('ok', msg);
                await loadAdminOverview(idToken, true);
              }}
              onError={(msg) => showToast('err', msg)}
            />
          )}

          {qSubPanel === 'duplicates' && idToken && (
            <DuplicateReviewPanel
              idToken={idToken}
              subjects={data.subjects}
              questions={data.questions}
              onDeleted={async () => {
                showToast('ok', 'Duplicate question deleted.');
                await loadAdminOverview(idToken, true, { forceFresh: true });
                onCatalogUpdated();
              }}
              onBulkDeleted={async (count) => {
                showToast('ok', `Deleted ${count} duplicate question${count === 1 ? '' : 's'}.`);
                await loadAdminOverview(idToken, true, { forceFresh: true });
                onCatalogUpdated();
              }}
              onError={(msg) => showToast('err', msg)}
            />
          )}

          {qSubPanel === 'bank' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Create / Edit Question Form */}
            <form
              onSubmit={handleSaveQuestion}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3.5"
            >
              <h2 className="text-base font-bold text-slate-900">
                {editingQuestionId ? 'Edit Question' : 'Mock Question'}
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
                  <select
                    value={qSubjectId}
                    onChange={(e) => setQSubjectId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {data.subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Topic</label>
                  <select
                    value={qTopicId}
                    onChange={(e) => setQTopicId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {subjectTopics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Question Stem</label>
                <textarea
                  rows={3}
                  required
                  value={qStem}
                  onChange={(e) => setQStem(e.target.value)}
                  placeholder="Enter the question text..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={qOptA}
                  onChange={(e) => setQOptA(e.target.value)}
                  placeholder="Option A"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  value={qOptB}
                  onChange={(e) => setQOptB(e.target.value)}
                  placeholder="Option B"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  value={qOptC}
                  onChange={(e) => setQOptC(e.target.value)}
                  placeholder="Option C"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  value={qOptD}
                  onChange={(e) => setQOptD(e.target.value)}
                  placeholder="Option D"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Correct Option</label>
                  <select
                    value={qCorrect}
                    onChange={(e) => setQCorrect(e.target.value as OptionLetter)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="A">Option A</option>
                    <option value="B">Option B</option>
                    <option value="C">Option C</option>
                    <option value="D">Option D</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Publication Status</label>
                  <select
                    value={qStatus}
                    onChange={(e) => setQStatus(e.target.value as QuestionStatus)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="draft">Draft</option>
                    <option value="validation">Validation</option>
                    <option value="approved">Approved</option>
                    <option value="published">Published</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Post-Exam Explanation
                </label>
                <textarea
                  rows={2}
                  value={qExplanation}
                  onChange={(e) => setQExplanation(e.target.value)}
                  placeholder="Shown to student only after final submission..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Optional Image URL (https://)
                </label>
                <input
                  type="url"
                  value={qImageUrl}
                  onChange={(e) => setQImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={qIsDemo}
                  onChange={(e) => setQIsDemo(e.target.checked)}
                />
                Mark as Built-in Sample Mock Question
              </label>

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                >
                  {editingQuestionId ? 'Save Changes' : 'Create Question'}
                </button>
                {editingQuestionId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingQuestionId(null);
                      setQStem('');
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>

            {/* CSV Bulk Import + Question List */}
            <div className="lg:col-span-7 space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900">CSV Bulk Question Import</h2>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile('jamb-question-import-template.csv', generateQuestionImportTemplateCsv())
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Download CSV Template
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const codeMap: Record<string, string> = {};
                        const topicMap: Record<string, string> = {};
                        data.subjects.forEach((s) => (codeMap[s.id] = s.code));
                        data.topics.forEach((t) => (topicMap[t.id] = t.name));
                        downloadTextFile(
                          'naijaprep-question-bank.csv',
                          buildQuestionExportCsv(data.questions, codeMap, topicMap),
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      Export Bank CSV
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-600">
                  Export, edit, or insert questions via CSV. Exported rows include `question_id` so re-importing updates
                  matching questions in place, or choose a replacement mode below.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Import Behaviour Mode
                    </label>
                    <select
                      aria-label="CSV Import Mode"
                      value={csvImportMode}
                      onChange={(e) => setCsvImportMode(e.target.value as CsvImportMode)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium bg-white text-slate-800"
                    >
                      <option value="upsert">Update matching questions &amp; add new (Recommended)</option>
                      <option value="replace_subjects">Replace existing questions in imported subjects</option>
                      <option value="replace_all">Replace entire question bank with this CSV</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Default Status Before Tick Selection
                    </label>
                    <select
                      aria-label="CSV Bulk Publication Status"
                      value={csvStatusOverride}
                      onChange={(e) => {
                        setCsvStatusOverride(e.target.value as CsvStatusOverride);
                        setCsvRowStatuses({});
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium bg-white text-slate-800"
                    >
                      <option value="csv">Use status column in CSV (default)</option>
                      <option value="published">Published (Live in exams immediately)</option>
                      <option value="approved">Approved (Ready to publish)</option>
                      <option value="draft">Draft (Hidden from students)</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                </div>

                <input
                  type="file"
                  accept=".csv,text/csv"
                  aria-label="Upload CSV question file"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => handleCsvTextInput(String(reader.result || ''));
                    reader.readAsText(file);
                  }}
                  className="text-xs text-slate-700"
                />
                <textarea
                  rows={4}
                  value={csvImportText}
                  onChange={(e) => handleCsvTextInput(e.target.value)}
                  placeholder="Paste CSV rows here or choose a .csv file above..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
                />

                {csvPreview && csvPreview.validRows.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
                    <div className="px-3 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={
                            csvPreview.validRows.length > 0 &&
                            csvPreview.validRows.every((r) => csvSelectedRows.has(r.rowNumber))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setCsvSelectedRows(new Set(csvPreview.validRows.map((r) => r.rowNumber)));
                            } else {
                              setCsvSelectedRows(new Set());
                            }
                          }}
                        />
                        Select All CSV Questions ({csvSelectedRows.size}/{csvPreview.validRows.length})
                      </label>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {csvSelectedRows.size > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => applyCsvTickBoxStatus('published', false)}
                              className="rounded-md bg-emerald-800 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                            >
                              Publish Selected ({csvSelectedRows.size})
                            </button>
                            <button
                              type="button"
                              onClick={() => applyCsvTickBoxStatus('draft', false)}
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                            >
                              Draft Selected ({csvSelectedRows.size})
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => applyCsvTickBoxStatus('published', true)}
                          className="rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                        >
                          Publish All
                        </button>
                        <button
                          type="button"
                          onClick={() => applyCsvTickBoxStatus('draft', true)}
                          className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                        >
                          Draft All
                        </button>
                      </div>
                    </div>

                    <div className="max-h-48 overflow-y-auto divide-y divide-slate-200 bg-white">
                      {csvPreview.validRows.slice(0, 150).map((row) => (
                        <label
                          key={row.rowNumber}
                          className="px-3 py-2 flex items-start gap-2.5 text-xs hover:bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={csvSelectedRows.has(row.rowNumber)}
                            onChange={(e) => {
                              setCsvSelectedRows((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(row.rowNumber);
                                else next.delete(row.rowNumber);
                                return next;
                              });
                            }}
                            className="mt-0.5 cursor-pointer"
                          />
                          <span className="font-mono-tabular text-slate-500 shrink-0">
                            {row.subjectCode}
                          </span>
                          <span className="flex-1 text-slate-800 line-clamp-1">{row.stem}</span>
                          <span
                            className={`font-mono-tabular font-semibold uppercase shrink-0 ${
                              row.status === 'published'
                                ? 'text-emerald-800'
                                : row.status === 'draft'
                                ? 'text-amber-800'
                                : 'text-slate-600'
                            }`}
                          >
                            {row.status}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {csvPreview && csvPreview.errors.length > 0 && (
                  <p className="text-xs text-amber-800">
                    {csvPreview.errors.length} row(s) have format warnings and will be skipped:{' '}
                    {csvPreview.errors[0].message}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={csvImportDemo}
                      onChange={(e) => setCsvImportDemo(e.target.checked)}
                    />
                    Tag imported questions as demonstration content
                  </label>
                  <button
                    type="button"
                    disabled={!csvImportText.trim() || busyAction}
                    onClick={() => void handleImportCsv()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
                    {busyAction ? 'Importing...' : 'Import CSV Questions'}
                  </button>
                </div>
              </div>

              {/* Filter & Browse Questions */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      type="search"
                      value={qSearch}
                      onChange={(e) => setQSearch(e.target.value)}
                      placeholder="Search question stems or IDs..."
                      className="flex-1 min-w-[180px] rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                    <select
                      aria-label="Filter by subject"
                      value={qFilterSubject}
                      onChange={(e) => {
                        setQFilterSubject(e.target.value);
                        setSelectedQuestionIds(new Set());
                        setConfirmDeleteMode(null);
                      }}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                    >
                      <option value="all">All Subjects</option>
                      {data.subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filter by status"
                      value={qFilterStatus}
                      onChange={(e) => {
                        setQFilterStatus(e.target.value);
                        setSelectedQuestionIds(new Set());
                      }}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                    >
                      <option value="all">All Statuses</option>
                      <option value="published">Published</option>
                      <option value="approved">Approved</option>
                      <option value="validation">Validation</option>
                      <option value="draft">Draft</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>

                  {/* Admin-Only Bulk Selection, Publish/Draft & Delete Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={
                            filteredQuestions.length > 0 &&
                            filteredQuestions.every((q) => selectedQuestionIds.has(q.id))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedQuestionIds(new Set(filteredQuestions.map((q) => q.id)));
                            } else {
                              setSelectedQuestionIds(new Set());
                            }
                          }}
                        />
                        Select All ({filteredQuestions.length})
                      </label>
                      {allFilteredQuestions.length > filteredQuestions.length && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedQuestionIds(new Set(allFilteredQuestions.map((q) => q.id)))
                          }
                          className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
                        >
                          Select all {allFilteredQuestions.length} matching
                        </button>
                      )}
                      <span className="text-xs text-slate-500 font-mono-tabular">
                        {selectedQuestionIds.size} selected · {allFilteredQuestions.length} matching
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedQuestionIds.size > 0 && (
                        <>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleBulkStatusUpdate('selected', 'published')}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                          >
                            Publish Selected ({selectedQuestionIds.size})
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleBulkStatusUpdate('selected', 'draft')}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                          >
                            Draft Selected ({selectedQuestionIds.size})
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => {
                              setConfirmBulkStatusMode(null);
                              setConfirmDeleteMode('selected');
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Delete Selected ({selectedQuestionIds.size})
                          </button>
                        </>
                      )}
                      {allFilteredQuestions.length > 0 && (
                        <>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => {
                              setConfirmDeleteMode(null);
                              setConfirmBulkStatusMode('publish_all');
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                          >
                            {qFilterSubject === 'all' ? 'Publish All' : 'Publish All in Subject'}
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => {
                              setConfirmDeleteMode(null);
                              setConfirmBulkStatusMode('draft_all');
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                          >
                            {qFilterSubject === 'all' ? 'Draft All' : 'Draft All in Subject'}
                          </button>
                        </>
                      )}
                      {data.questions.length > 0 && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => {
                            setConfirmBulkStatusMode(null);
                            setConfirmDeleteMode('all');
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {qFilterSubject === 'all' ? 'Delete All Questions' : 'Delete All in Subject'}
                        </button>
                      )}
                      {(data.hiddenSeedCount ?? 0) > 0 && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleRestoreDemoQuestions()}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          Restore Sample Bank ({data.hiddenSeedCount})
                        </button>
                      )}
                    </div>
                  </div>

                  {confirmBulkStatusMode && (
                    <div
                      role="alertdialog"
                      aria-label="Confirm bulk status update"
                      className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <p className="text-xs font-medium text-emerald-950">
                        {confirmBulkStatusMode === 'publish_all'
                          ? qFilterSubject === 'all'
                            ? `Publish ALL ${data.questions.length} questions in the bank so they can appear in live student exams?`
                            : `Publish ALL questions in ${
                                data.subjects.find((s) => s.id === qFilterSubject)?.name ?? qFilterSubject
                              }?`
                          : qFilterSubject === 'all'
                          ? `Move ALL ${data.questions.length} questions to Draft so students cannot see them?`
                          : `Move ALL questions in ${
                              data.subjects.find((s) => s.id === qFilterSubject)?.name ?? qFilterSubject
                            } to Draft?`}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => setConfirmBulkStatusMode(null)}
                          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() =>
                            void handleBulkStatusUpdate(
                              'all',
                              confirmBulkStatusMode === 'publish_all' ? 'published' : 'draft',
                            )
                          }
                          className="rounded-md bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                        >
                          {busyAction
                            ? 'Updating...'
                            : confirmBulkStatusMode === 'publish_all'
                            ? 'Confirm Publish All'
                            : 'Confirm Draft All'}
                        </button>
                      </div>
                    </div>
                  )}

                  {confirmDeleteMode && (
                    <div
                      role="alertdialog"
                      aria-label="Confirm question deletion"
                      className="rounded-lg bg-red-50 border border-red-200 p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <p className="text-xs font-medium text-red-900">
                        {confirmDeleteMode === 'selected'
                          ? `Permanently delete ${selectedQuestionIds.size} selected question(s)? Students will no longer receive them in mock exams.`
                          : qFilterSubject === 'all'
                          ? `Permanently delete ALL ${data.questions.length} questions from the Question Bank?`
                          : `Permanently delete ALL questions in ${
                              data.subjects.find((s) => s.id === qFilterSubject)?.name ?? qFilterSubject
                            }?`}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => setConfirmDeleteMode(null)}
                          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleConfirmBulkDelete()}
                          className="rounded-md bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                        >
                          {busyAction ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="divide-y divide-slate-200 max-h-[520px] overflow-y-auto">
                  {filteredQuestions.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      No questions match your current filters. Import a CSV or add a mock question.
                    </div>
                  ) : (
                    filteredQuestions.map((q) => (
                      <div key={q.id} className="p-4 flex items-start gap-3">
                        <input
                          type="checkbox"
                          aria-label={`Select question ${q.id}`}
                          checked={selectedQuestionIds.has(q.id)}
                          onChange={(e) => {
                            setSelectedQuestionIds((prev) => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(q.id);
                              else next.delete(q.id);
                              return next;
                            });
                          }}
                          className="mt-1 cursor-pointer"
                        />
                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-mono-tabular text-slate-500">
                              {q.subjectId.toUpperCase()} · {q.status.toUpperCase()}
                              {q.isDemo ? ' · SAMPLE' : ''} · Answer: {q.correctOption}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setPreviewQuestion(q)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                Preview
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingQuestionId(q.id);
                                  setQSubjectId(q.subjectId);
                                  setQTopicId(q.topicId);
                                  setQStem(q.stem);
                                  setQOptA(q.optionA);
                                  setQOptB(q.optionB);
                                  setQOptC(q.optionC);
                                  setQOptD(q.optionD);
                                  setQCorrect(q.correctOption);
                                  setQExplanation(q.explanation);
                                  setQImageUrl(q.imageUrl || '');
                                  setQStatus(q.status);
                                  setQIsDemo(q.isDemo);
                                }}
                                className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteQuestion(q.id)}
                                aria-label={`Delete question ${q.id}`}
                                className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="text-sm text-slate-900 line-clamp-2">{q.stem}</p>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {q.status === 'draft' && (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void handleWorkflowTransition(q, 'validation')}
                                className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                              >
                                Send to Validation
                              </button>
                            )}
                            {q.status === 'validation' && (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void handleWorkflowTransition(q, 'approved')}
                                className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                              >
                                Approve
                              </button>
                            )}
                            {(q.status === 'approved' || (q.status === 'draft' && q.sourceType !== 'ai_generated')) && (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void handleWorkflowTransition(q, 'published')}
                                className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
                              >
                                Publish
                              </button>
                            )}
                            {q.status !== 'archived' && (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void handleWorkflowTransition(q, 'archived')}
                                className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                              >
                                Archive
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {allFilteredQuestions.length > filteredQuestions.length && (
                  <div className="p-3 border-t border-slate-200 bg-slate-50 text-center">
                    <button
                      type="button"
                      onClick={() => setShowAllQuestions(true)}
                      className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
                    >
                      Show all {allFilteredQuestions.length} matching questions
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
          )}

          {previewQuestion && (
            <div
              role="dialog"
              aria-modal="true"
              className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
            >
              <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-emerald-800">
                    QUESTION PREVIEW · {previewQuestion.status.toUpperCase()}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewQuestion(null)}
                    className="text-xs font-semibold text-slate-600 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                <p className="text-base text-slate-900">{previewQuestion.stem}</p>
                <div className="space-y-1.5 text-sm">
                  <p>A. {previewQuestion.optionA}</p>
                  <p>B. {previewQuestion.optionB}</p>
                  <p>C. {previewQuestion.optionC}</p>
                  <p>D. {previewQuestion.optionD}</p>
                </div>
                <p className="text-xs font-semibold text-emerald-800">
                  Verified Key: {previewQuestion.correctOption} — {previewQuestion.explanation}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB E: EXAMINATION SETTINGS */}
      {activeTab === 'examination' && (
        <div className="space-y-6 max-w-2xl">
          <form
            onSubmit={handleSaveExamConfig}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-lg font-bold text-slate-900">Full UTME Mock Configuration</h2>
          <p className="text-xs text-slate-600">
            Platform operates strictly in FULL UTME MOCK mode (Use of English + 3 approved subjects under one continuous server timer).
          </p>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Mock Examination Title</label>
            <input
              type="text"
              required
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Duration (Minutes)</label>
              <input
                type="number"
                min={5}
                max={300}
                value={examDuration}
                onChange={(e) => setExamDuration(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">English Questions</label>
              <input
                type="number"
                min={1}
                max={100}
                value={examEngCount}
                onChange={(e) => setExamEngCount(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Other 3 Subjects (Each)</label>
              <input
                type="number"
                min={1}
                max={100}
                value={examOtherCount}
                onChange={(e) => setExamOtherCount(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
              />
            </div>
          </div>
          <p className="text-sm font-mono-tabular text-slate-700">
            Total Questions per Full UTME Attempt:{' '}
            <strong>{examEngCount + examOtherCount * 3}</strong>
          </p>
          <label className="flex items-center gap-2 text-sm text-slate-800">
            <input
              type="checkbox"
              checked={examPublished}
              onChange={(e) => setExamPublished(e.target.checked)}
            />
            Mock Examination Published & Open to Students
          </label>
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            Save Examination Settings
          </button>
        </form>
        </div>
      )}

      {/* TAB F: REPORTS */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 no-print">
            <form onSubmit={handleSearchReports} className="flex flex-1 min-w-[240px] gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="search"
                  value={reportSearch}
                  onChange={(e) => setReportSearch(e.target.value)}
                  placeholder="Search by student name or department..."
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Search
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {isSuperAdmin && (
                confirmClearPractice ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={clearingPractice}
                      onClick={() => void handleClearPracticeData()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      {clearingPractice ? 'Clearing...' : 'Confirm Clear All'}
                    </button>
                    <button
                      type="button"
                      disabled={clearingPractice}
                      onClick={() => setConfirmClearPractice(false)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearPractice(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Clear All Data
                  </button>
                )
              )}
              <button
                type="button"
                onClick={handleExportResultsCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                Print Report
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Student</th>
                    <th className="px-4 py-3 font-semibold">Department</th>
                    <th className="px-4 py-3 font-semibold text-right">Practice Score</th>
                    <th className="px-4 py-3 font-semibold text-right">Correct / Wrong / Unans.</th>
                    <th className="px-4 py-3 font-semibold text-right">Exam Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {reports.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        No practice results match your query.
                      </td>
                    </tr>
                  ) : (
                    reports.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">{r.studentName}</td>
                        <td className="px-4 py-3 text-slate-600">{r.departmentName}</td>
                        <td className="px-4 py-3 text-right font-mono-tabular font-bold text-emerald-800">
                          {r.practiceScore}/{r.totalQuestions} ({r.percentage}%)
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular text-xs text-slate-600">
                          {r.correctAnswers} / {r.incorrectAnswers} / {r.unansweredQuestions}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular text-xs text-slate-500">
                          {new Date(r.examDateIso).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB G: SECURITY, RBAC & AUDIT LOGS */}
      {activeTab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 space-y-6">
            {isSuperAdmin ? (
              <form
                onSubmit={handleAddAdmin}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5"
              >
                <div className="space-y-0.5">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-emerald-800" aria-hidden="true" />
                    Manage Administrator Roles
                  </h2>
                  <p className="text-xs text-slate-600">
                    Grant or update access for Content Managers and Super Administrators.
                  </p>
                </div>
                <input
                  type="email"
                  required
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  placeholder="Verified Google email"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  value={newAdminName}
                  onChange={(e) => setNewAdminName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  value={newAdminRole}
                  onChange={(e) =>
                    setNewAdminRole(e.target.value as 'content_manager' | 'super_admin')
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="content_manager">Content Manager</option>
                  <option value="super_admin">Super Administrator</option>
                </select>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                >
                  Save Administrator
                </button>
              </form>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl p-5 text-sm text-slate-600">
                Only Super Administrators can assign or update administrator roles.
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">Authorized Administrators</h3>
                <span className="text-xs font-mono-tabular text-slate-500">
                  {data.administrators.length} total
                </span>
              </div>
              <ul className="divide-y divide-slate-200 text-sm">
                {data.administrators.map((a) => (
                  <li key={a.email} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{a.displayName}</p>
                      <p className="text-xs text-slate-500 truncate">{a.email}</p>
                    </div>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${
                        a.role === 'super_admin'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-slate-100 text-slate-700'
                      }`}
                    >
                      {a.role === 'super_admin' ? 'Super Admin' : 'Content Mgr'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Security Audit Logs</h2>
                  <p className="text-xs text-slate-600">
                    Showing {filteredAuditLogs.length} of {data.auditLogs.length} recorded event{data.auditLogs.length === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isSuperAdmin && data.auditLogs.length > 0 && (
                    confirmClearLogs ? (
                      <>
                        <button
                          type="button"
                          disabled={clearingLogs}
                          onClick={() => void handleClearAuditLogs()}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {clearingLogs ? 'Clearing...' : 'Confirm Clear All'}
                        </button>
                        <button
                          type="button"
                          disabled={clearingLogs}
                          onClick={() => setConfirmClearLogs(false)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmClearLogs(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Clear All Logs
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    disabled={refreshingData}
                    onClick={() => void handleRefreshData()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${refreshingData ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Refresh Logs
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Search by action, summary, or actor email..."
                  aria-label="Search audit logs"
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${auditCategoryCounts.all})` },
                    { id: 'settings', label: `Settings (${auditCategoryCounts.settings})` },
                    { id: 'security', label: `Roles (${auditCategoryCounts.security})` },
                    { id: 'questions', label: `Questions (${auditCategoryCounts.questions})` },
                    { id: 'curriculum', label: `Curriculum (${auditCategoryCounts.curriculum})` },
                    { id: 'exams', label: `Exams & Data (${auditCategoryCounts.exams})` },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setAuditCategory(cat.id)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      auditCategory === cat.id
                        ? 'border-emerald-800 bg-emerald-800 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-200 max-h-[600px] overflow-y-auto">
              {filteredAuditLogs.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  {data.auditLogs.length === 0
                    ? 'No administrative audit events recorded yet.'
                    : 'No audit events match your search or category filter.'}
                </div>
              ) : (
                filteredAuditLogs.map((log) => (
                  <div key={log.id} className="p-4 text-sm space-y-1 hover:bg-slate-50/70">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 font-mono-tabular">
                      <span className="font-semibold text-emerald-900">
                        {formatAuditActionLabel(log.action)}
                      </span>
                      <span>{new Date(log.createdAt).toLocaleString('en-NG')}</span>
                    </div>
                    <p className="text-slate-900">{log.summary}</p>
                    <p className="text-xs text-slate-500">
                      Actor: {log.actorEmail} ({log.actorRole === 'super_admin' ? 'Super Admin' : 'Content Manager'})
                      {log.targetCollection ? ` · Target: ${log.targetCollection}` : ''}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: DIRECT MESSAGES INBOX */}
      {activeTab === 'messages' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Direct Messages Inbox</h2>
              <p className="text-xs text-slate-600">
                {messages.length} total message{messages.length === 1 ? '' : 's'} ·{' '}
                {unreadMessagesCount} unread
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: `All (${messages.length})` },
                  { id: 'unread', label: `Unread (${unreadMessagesCount})` },
                  { id: 'read', label: `Read (${messages.length - unreadMessagesCount})` },
                ] as const
              ).map((flt) => (
                <button
                  key={flt.id}
                  type="button"
                  onClick={() => setMessageFilter(flt.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    messageFilter === flt.id
                      ? 'border-emerald-800 bg-emerald-800 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {flt.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => void handleRefreshMessages()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Refresh
              </button>
            </div>
          </div>

          {filteredMessages.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              {messages.length === 0
                ? 'No direct messages received yet.'
                : 'No messages match the selected filter.'}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredMessages.map((msg) => {
                const replyLink = msg.senderContact ? buildContactHref(msg.senderContact) : null;
                const displayReply = replyLink?.isWhatsApp
                  ? formatDisplayPhoneNumber(msg.senderContact)
                  : msg.senderContact;
                return (
                  <article
                    key={msg.id}
                    className={`rounded-xl border p-5 space-y-3 ${
                      msg.status === 'unread'
                        ? 'border-emerald-300 bg-emerald-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900">{msg.senderName}</h3>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                              msg.status === 'unread'
                                ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
                                : 'border-slate-200 bg-slate-100 text-slate-600'
                            }`}
                          >
                            {msg.status === 'unread' ? 'Unread' : 'Read'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 font-mono-tabular">
                          {new Date(msg.createdAt).toLocaleString('en-NG')}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {msg.senderContact &&
                          (replyLink ? (
                            <a
                              href={replyLink.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                            >
                              <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              {replyLink.isWhatsApp
                                ? `Reply on WhatsApp (${displayReply})`
                                : displayReply}
                            </a>
                          ) : (
                            <span className="text-xs text-slate-600 font-medium px-2">
                              {msg.senderContact}
                            </span>
                          ))}
                        <button
                          type="button"
                          onClick={() => void handleToggleMessageStatus(msg)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          {msg.status === 'unread' ? (
                            <>
                              <MailOpen className="w-3.5 h-3.5" aria-hidden="true" />
                              Mark Read
                            </>
                          ) : (
                            <>
                              <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                              Mark Unread
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteMessage(msg)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Delete
                        </button>
                      </div>
                    </div>

                    <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap text-justify [hyphens:auto]">
                      {msg.message}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
      </main>
    </div>
  );
};
