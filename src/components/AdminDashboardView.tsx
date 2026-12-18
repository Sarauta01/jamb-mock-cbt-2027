import React, { useEffect, useMemo, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  CheckCircle2,
  Download,
  Eye,
  FileUp,
  LogOut,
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
  CsvImportMode,
  CsvStatusOverride,
  Department,
  ExaminationResult,
  OptionLetter,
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
import {
  adminAddSubjectData,
  adminBulkDeleteQuestionsData,
  adminBulkUpdateQuestionStatusData,
  adminDeleteQuestionData,
  adminDeleteTopicData,
  adminImportCsvData,
  adminRestoreDemoQuestionsData,
  adminSaveAdministratorData,
  adminSaveDepartmentData,
  adminSaveExamConfigData,
  adminSaveQuestionData,
  adminSaveSettingsData,
  adminSearchReportsData,
  adminToggleDepartmentData,
  adminToggleSubjectData,
  loadAdminOverviewData,
  type AdminOverviewData,
} from '../services/cbtClient.ts';

type AdminTab =
  | 'overview'
  | 'departments'
  | 'subjects'
  | 'questions'
  | 'examination'
  | 'reports'
  | 'security';

interface AdminDashboardViewProps {
  onCatalogUpdated: () => void;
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

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({ onCatalogUpdated }) => {
  const [authReady, setAuthReady] = useState(false);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [authError, setAuthError] = useState('');
  const [loadingData, setLoadingData] = useState(false);
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Forms state
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptFaculty, setNewDeptFaculty] = useState('');
  const [newDeptIbass, setNewDeptIbass] = useState('');
  const [newDeptSubs, setNewDeptSubs] = useState<string[]>(['eng', 'mth', 'phy', 'chm']);
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);

  const [newSubCode, setNewSubCode] = useState('');
  const [newSubName, setNewSubName] = useState('');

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
  const [disclaimerTextSetting, setDisclaimerTextSetting] = useState('');
  const [retentionDays, setRetentionDays] = useState(90);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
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

  const loadAdminOverview = async (token: string, silent = false) => {
    if (!silent) setLoadingData(true);
    setAuthError('');
    try {
      const overview = await loadAdminOverviewData(token);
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
      setDisclaimerTextSetting(overview.systemSettings.disclaimerText ?? '');
      setRetentionDays(overview.systemSettings.retentionDays);
      setReports(overview.recentResults);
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
      if (!silent) {
        setAuthError(err instanceof Error ? err.message : 'Unable to load administrator dashboard.');
        setData(null);
      }
    } finally {
      if (!silent) setLoadingData(false);
    }
  };

  useEffect(() => {
    if (authReady && idToken) {
      void loadAdminOverview(idToken);
    }
  }, [authReady, idToken]);

  const handleGoogleSignIn = async () => {
    setAuthError('');
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      const token = await cred.user.getIdToken();
      setIdToken(token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in was cancelled or failed.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setIdToken(null);
    setData(null);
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

  // Handlers
  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idToken) return;
    try {
      await adminSaveDepartmentData(idToken, editingDeptId, {
        name: newDeptName,
        faculty: newDeptFaculty,
        ibassReference: newDeptIbass,
        subjectIds: newDeptSubs,
        isActive: true,
      });
      setNewDeptName('');
      setNewDeptFaculty('');
      setNewDeptIbass('');
      setEditingDeptId(null);
      showToast('ok', editingDeptId ? 'Department updated.' : 'Department and IBASS combination created.');
      await loadAdminOverview(idToken);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to save department.');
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
      showToast('ok', 'Passport photo ready. Click "Save Brand & Settings" below to publish it.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to process image file.');
    }
  };

  const handleSaveSystemSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idToken) return;
    try {
      await adminSaveSettingsData(idToken, {
        platformName: platformNameSetting,
        examYear: examYearSetting,
        ownerName: ownerNameSetting,
        ownerBio: ownerBioSetting,
        contactInfo: contactInfoSetting,
        ownerPhotoUrl: ownerPhotoUrlSetting,
        disclaimerText: disclaimerTextSetting,
        retentionDays,
      });
      showToast('ok', 'Platform branding, owner passport, disclaimer, and retention updated.');
      await loadAdminOverview(idToken);
      onCatalogUpdated();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to save settings.');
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
      <main className="max-w-md mx-auto px-4 py-14">
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5 text-center">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center mx-auto">
            <Shield className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-slate-900">Administrator Sign-In</h1>
            <p className="text-sm text-slate-600">
              Sign in with your verified Google administrator account to manage IBASS departments,
              question banks, mock exam settings, and practice reports.
            </p>
          </div>

          {authError && (
            <div role="alert" className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800 text-left">
              {authError}
            </div>
          )}

          <div className="space-y-3 pt-2">
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              className="w-full rounded-lg bg-emerald-800 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900 transition-colors cursor-pointer"
            >
              Sign in with Google
            </button>
            {idToken && (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Sign out current account
              </button>
            )}
          </div>
        </div>
      </main>
    );
  }

  const isSuperAdmin = data.admin.role === 'super_admin';

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Admin Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <p className="text-xs font-semibold text-emerald-800">
            ADMINISTRATOR CONSOLE · {isSuperAdmin ? 'SUPER ADMINISTRATOR' : 'CONTENT MANAGER'}
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {data.admin.displayName} ({data.admin.email})
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {lastRefreshedAt && (
            <span className="text-xs text-slate-500 font-mono-tabular">
              Synced {lastRefreshedAt}
            </span>
          )}
          <button
            type="button"
            onClick={() => idToken && void loadAdminOverview(idToken, true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Refresh Data
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>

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

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-print" role="tablist">
        {(
          [
            { id: 'overview', label: 'Dashboard' },
            { id: 'departments', label: 'Departments & IBASS' },
            { id: 'subjects', label: 'Subjects' },
            { id: 'questions', label: 'Question Bank' },
            { id: 'examination', label: 'Exam Settings' },
            { id: 'reports', label: 'Practice Reports' },
            { id: 'security', label: 'Security & Logs' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => {
              setActiveTab(tab.id);
              if (idToken && (tab.id === 'overview' || tab.id === 'reports' || tab.id === 'security')) {
                void loadAdminOverview(idToken, true);
              }
            }}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'bg-emerald-800 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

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
                {data.stats.activeSubjects} active subjects
              </p>
            </div>
          </div>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Recent Examination Activity ({dashboardExamActivity.length})
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('reports')}
                className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
              >
                Open Full Practice Reports
              </button>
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

      {/* TAB B: DEPARTMENTS & IBASS COMBINATIONS */}
      {activeTab === 'departments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveDepartment}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">
              {editingDeptId ? 'Edit Department & Combination' : 'Add Department (IBASS Mapping)'}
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">JAMB IBASS Citation</label>
              <input
                type="text"
                value={newDeptIbass}
                onChange={(e) => setNewDeptIbass(e.target.value)}
                placeholder="JAMB IBASS: English, Biology, Chemistry, Physics"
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
                  onClick={() => {
                    setEditingDeptId(null);
                    setNewDeptName('');
                    setNewDeptFaculty('');
                    setNewDeptIbass('');
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                Configured Departments ({data.departments.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-200 max-h-[600px] overflow-y-auto">
              {data.departments.map((dept) => {
                const comb = data.combinations.find((c) => c.departmentId === dept.id);
                const subNames = (comb?.subjectIds ?? [])
                  .map((id) => data.subjects.find((s) => s.id === id)?.code ?? id)
                  .join(' · ');
                return (
                  <div key={dept.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold text-slate-900">
                        {dept.name}{' '}
                        <span className="text-xs font-normal text-slate-500">({dept.faculty})</span>
                      </p>
                      <p className="text-xs text-emerald-800 font-mono-tabular">{subNames}</p>
                      <p className="text-xs text-slate-500">{dept.ibassReference}</p>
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
            {data.subjects.map((sub) => {
              const subTopics = data.topics.filter((t) => t.subjectId === sub.id);
              return (
                <div key={sub.id} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {sub.name} <span className="font-mono-tabular text-xs text-slate-500">({sub.code})</span>
                      </p>
                      <p className="text-xs text-slate-500">
                        {sub.isCompulsory ? 'Compulsory UTME Subject' : 'Elective UTME Subject'} ·{' '}
                        {subTopics.length} topic(s)
                      </p>
                    </div>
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
                  {subTopics.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {subTopics.map((topic) => (
                        <span
                          key={topic.id}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
                        >
                          <span>{topic.name}</span>
                          {subTopics.length > 1 && (
                            <button
                              type="button"
                              disabled={busyAction}
                              aria-label={`Remove topic ${topic.name}`}
                              onClick={() => void handleDeleteTopic(topic.id, topic.name)}
                              className="text-slate-400 hover:text-red-700 cursor-pointer disabled:opacity-50"
                            >
                              ×
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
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
        <form
          onSubmit={handleSaveExamConfig}
          className="max-w-2xl bg-white border border-slate-200 rounded-xl p-6 space-y-4"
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

            <div className="flex gap-2">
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
          <div className="lg:col-span-5 space-y-6">
            {isSuperAdmin ? (
              <>
                <form
                  onSubmit={handleAddAdmin}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5"
                >
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-emerald-800" aria-hidden="true" />
                    Manage Administrator Roles
                  </h2>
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

                <form
                  onSubmit={handleSaveSystemSettings}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                >
                  <h2 className="text-base font-bold text-slate-900">
                    Platform Brand, Owner Info &amp; Retention
                  </h2>
                  <div>
                    <label
                      htmlFor="setting-platform-name"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Platform / Brand Name
                    </label>
                    <input
                      id="setting-platform-name"
                      type="text"
                      required
                      minLength={3}
                      maxLength={120}
                      value={platformNameSetting}
                      onChange={(e) => setPlatformNameSetting(e.target.value)}
                      placeholder="e.g., Isyaku UTME Mock CBT"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="setting-owner-name"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Owner / Organization Name
                    </label>
                    <input
                      id="setting-owner-name"
                      type="text"
                      maxLength={120}
                      value={ownerNameSetting}
                      onChange={(e) => setOwnerNameSetting(e.target.value)}
                      placeholder="e.g., Isyaku Academic Portal"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label
                        htmlFor="setting-owner-bio"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Owner Dedication / About Note (shown on Home page)
                      </label>
                      <span className="text-[11px] text-slate-500 font-mono-tabular">
                        {ownerBioSetting.length}/400
                      </span>
                    </div>
                    <textarea
                      id="setting-owner-bio"
                      rows={3}
                      maxLength={400}
                      value={ownerBioSetting}
                      onChange={(e) => setOwnerBioSetting(e.target.value)}
                      placeholder="Write a personal note to students or describe your mission..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="setting-contact-info"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Public Contact Info (optional)
                    </label>
                    <input
                      id="setting-contact-info"
                      type="text"
                      maxLength={160}
                      value={contactInfoSetting}
                      onChange={(e) => setContactInfoSetting(e.target.value)}
                      placeholder="e.g., support@yourdomain.com or WhatsApp"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-2 pt-1">
                    <label
                      htmlFor="setting-owner-photo-upload"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Owner Passport Photograph (shown on Home page)
                    </label>
                    <div className="flex items-center gap-3">
                      {ownerPhotoUrlSetting ? (
                        <img
                          src={ownerPhotoUrlSetting}
                          alt="Owner passport preview"
                          referrerPolicy="no-referrer"
                          className="w-14 h-16 rounded-lg object-cover object-top border border-slate-200 shrink-0 bg-slate-100"
                        />
                      ) : (
                        <div className="w-14 h-16 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-[10px] text-slate-400 text-center px-1 shrink-0">
                          No Photo
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor="setting-owner-photo-upload"
                          className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                        >
                          Upload Passport Photo
                        </label>
                        <input
                          id="setting-owner-photo-upload"
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/*"
                          onChange={handleOwnerPassportUpload}
                          className="sr-only"
                        />
                        {ownerPhotoUrlSetting && (
                          <button
                            type="button"
                            onClick={() => setOwnerPhotoUrlSetting('')}
                            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                          >
                            Remove Photo
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="setting-disclaimer-text"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Disclaimer Note (shown on Home page)
                    </label>
                    <textarea
                      id="setting-disclaimer-text"
                      rows={3}
                      maxLength={600}
                      value={disclaimerTextSetting}
                      onChange={(e) => setDisclaimerTextSetting(e.target.value)}
                      placeholder="Non-affiliation and practice-only disclaimer text..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="setting-exam-year"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Exam Year
                      </label>
                      <input
                        id="setting-exam-year"
                        type="number"
                        min={2024}
                        max={2035}
                        value={examYearSetting}
                        onChange={(e) => setExamYearSetting(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="setting-retention-days"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Retention (Days)
                      </label>
                      <input
                        id="setting-retention-days"
                        type="number"
                        min={1}
                        max={365}
                        value={retentionDays}
                        onChange={(e) => setRetentionDays(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Save Brand &amp; Settings
                  </button>
                </form>
              </>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl p-5 text-sm text-slate-600">
                Only Super Administrators can add administrators or modify global retention settings.
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <h3 className="text-sm font-bold text-slate-900">Authorized Administrators</h3>
              <ul className="divide-y divide-slate-200 text-sm">
                {data.administrators.map((a) => (
                  <li key={a.email} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-900">{a.displayName}</p>
                      <p className="text-xs text-slate-500">{a.email}</p>
                    </div>
                    <span className="text-xs font-mono-tabular text-emerald-800">{a.role}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">Audit Logs</h2>
            </div>
            <div className="divide-y divide-slate-200 max-h-[540px] overflow-y-auto">
              {data.auditLogs.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No administrative audit events recorded yet.
                </div>
              ) : (
                data.auditLogs.map((log) => (
                  <div key={log.id} className="p-4 text-sm space-y-1">
                    <div className="flex items-center justify-between text-xs text-slate-500 font-mono-tabular">
                      <span>{log.action}</span>
                      <span>{new Date(log.createdAt).toLocaleString('en-NG')}</span>
                    </div>
                    <p className="text-slate-900">{log.summary}</p>
                    <p className="text-xs text-slate-500">
                      Actor: {log.actorEmail} ({log.actorRole})
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
