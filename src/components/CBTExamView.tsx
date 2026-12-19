import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Grid,
  Maximize2,
  Minimize2,
  RefreshCw,
  Send,
  ShieldAlert,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  ActiveAttemptPayload,
  AnswerChoice,
  AttemptAnswerState,
  ExaminationResult,
  OptionLetter,
} from '../types/cbt.ts';
import { computeRemainingSeconds } from '../utils/examLogic.ts';
import { useQuestionCopyGuard } from '../utils/copyProtection.ts';
import { resolveCbtKeyboardAction, stepQuestionIndex } from '../utils/keyboardNav.ts';
import { useExamScreenGuard } from '../utils/screenGuard.ts';
import { MOCK_QUESTION_HEADING } from '../utils/validation.ts';
import {
  fetchServerTimeMs,
  saveExamAnswersData,
  submitExamSessionData,
} from '../services/cbtClient.ts';

interface CBTExamViewProps {
  attempt: ActiveAttemptPayload;
  onAttemptCompleted: (result: ExaminationResult) => void;
}

const OPTION_LETTERS: OptionLetter[] = ['A', 'B', 'C', 'D'];
const BACKUP_STORAGE_KEY = 'naijaprep_active_exam_backup';

function formatCountdown(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export const CBTExamView: React.FC<CBTExamViewProps> = ({ attempt, onAttemptCompleted }) => {
  const [answers, setAnswers] = useState<Record<string, AttemptAnswerState>>(() => attempt.answers ?? {});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [activeSubjectId, setActiveSubjectId] = useState<string>(
    attempt.subjects[0]?.id ?? attempt.questions[0]?.subjectId ?? 'eng',
  );
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(attempt.serverNowMs - Date.now());
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    computeRemainingSeconds(attempt.expiresAtMs, attempt.serverNowMs),
  );
  const [syncState, setSyncState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [syncMessage, setSyncMessage] = useState<string>('All answers saved to server');
  const [pendingQueue, setPendingQueue] = useState<Record<string, AttemptAnswerState>>({});
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showMobileGrid, setShowMobileGrid] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [imgErrorIds, setImgErrorIds] = useState<Record<string, boolean>>({});

  const autoSubmittedRef = useRef(false);
  const submittingRef = useRef(false);
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const pendingQueueRef = useRef(pendingQueue);
  pendingQueueRef.current = pendingQueue;
  const inFlightSaveRef = useRef<Promise<void> | null>(null);
  const { notice: copyNotice, guardProps } = useQuestionCopyGuard(true);
  const {
    guard: screenGuard,
    isFullscreen,
    canFullscreen,
    enterFullscreen,
    exitFullscreen,
    recheck: recheckScreen,
  } = useExamScreenGuard(true);

  const currentQuestion = attempt.questions[currentIndex];

  // Keep subject tab synced with current question
  useEffect(() => {
    if (currentQuestion && currentQuestion.subjectId !== activeSubjectId) {
      setActiveSubjectId(currentQuestion.subjectId);
    }
  }, [currentQuestion, activeSubjectId]);

  // Persist local recovery backup so temporary browser/network drops never lose selections
  useEffect(() => {
    try {
      localStorage.setItem(
        BACKUP_STORAGE_KEY,
        JSON.stringify({
          attemptId: attempt.attemptId,
          attemptToken: attempt.attemptToken,
          answers,
          updatedAtMs: Date.now(),
        }),
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [attempt.attemptId, attempt.attemptToken, answers]);

  // Server-authoritative countdown tick (resists device clock manipulation)
  useEffect(() => {
    const tick = () => {
      const estimatedServerNow = Date.now() + serverOffsetMs;
      const secs = computeRemainingSeconds(attempt.expiresAtMs, estimatedServerNow);
      setRemainingSeconds(secs);
      if (secs <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void performSubmission('time_expired');
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt.expiresAtMs, serverOffsetMs]);

  // Periodic server clock & attempt status heartbeat every 30s
  useEffect(() => {
    const syncTime = async () => {
      try {
        const serverNowMs = await fetchServerTimeMs();
        if (typeof serverNowMs === 'number') {
          setServerOffsetMs(serverNowMs - Date.now());
        }
      } catch {
        // Offline handled gracefully by queue
      }
    };
    const timer = window.setInterval(syncTime, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const flushUpdates = (batch: AttemptAnswerState[]): Promise<void> => {
    if (batch.length === 0) return Promise.resolve();
    const task = (async () => {
      setSyncState('saving');
      setSyncMessage('Saving...');
      try {
        const data = await saveExamAnswersData({
          attemptId: attempt.attemptId,
          attemptToken: attempt.attemptToken,
          updates: batch,
        });
        if (data.expired && data.result) {
          localStorage.removeItem(BACKUP_STORAGE_KEY);
          onAttemptCompleted(data.result);
          return;
        }

        if (typeof data.serverNowMs === 'number') {
          setServerOffsetMs(data.serverNowMs - Date.now());
        }

        setPendingQueue((prev) => {
          const next = { ...prev };
          for (const item of batch) {
            if (next[item.questionId]?.updatedAtMs === item.updatedAtMs) {
              delete next[item.questionId];
            }
          }
          pendingQueueRef.current = next;
          return next;
        });
        setSyncState('saved');
        setSyncMessage('Saved to server');
      } catch (err) {
        setPendingQueue((prev) => {
          const next = { ...prev };
          for (const item of batch) {
            next[item.questionId] = item;
          }
          pendingQueueRef.current = next;
          return next;
        });
        setSyncState('error');
        setSyncMessage(
          err instanceof Error
            ? `Sync paused (${err.message}). Answers kept safely on device.`
            : 'Connection interrupted. Answers kept safely on device.',
        );
      }
    })();

    inFlightSaveRef.current = task.finally(() => {
      if (inFlightSaveRef.current === task) {
        inFlightSaveRef.current = null;
      }
    });
    return task;
  };

  // Automatic flush when network reconnects
  useEffect(() => {
    const handleOnline = () => {
      const queued = Object.values(pendingQueueRef.current);
      if (queued.length > 0) {
        void flushUpdates(queued);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingQueue]);

  const updateAnswer = (questionId: string, patch: { selectedOption?: AnswerChoice; isFlagged?: boolean }) => {
    const prev = answersRef.current[questionId];
    const nextSelected = patch.selectedOption !== undefined ? patch.selectedOption : (prev?.selectedOption ?? '');
    const nextFlagged = patch.isFlagged !== undefined ? patch.isFlagged : (prev?.isFlagged ?? false);

    // Avoid duplicate saves/records when pressing the already-selected option key again
    if (prev && prev.selectedOption === nextSelected && prev.isFlagged === nextFlagged) {
      return;
    }

    const now = Date.now();
    const nextItem: AttemptAnswerState = {
      questionId,
      selectedOption: nextSelected,
      isFlagged: nextFlagged,
      updatedAtMs: now,
    };
    const nextAnswers = { ...answersRef.current, [questionId]: nextItem };
    answersRef.current = nextAnswers;
    setAnswers(nextAnswers);
    setPendingQueue((curr) => {
      const nextQueue = { ...curr, [questionId]: nextItem };
      pendingQueueRef.current = nextQueue;
      return nextQueue;
    });
    void flushUpdates([nextItem]);
  };

  const navigateQuestion = (direction: 'next' | 'previous') => {
    const currentQ = attempt.questions[currentIndex];
    if (currentQ) {
      const queuedCurrent = pendingQueueRef.current[currentQ.id];
      if (queuedCurrent && !inFlightSaveRef.current) {
        void flushUpdates([queuedCurrent]);
      }
    }
    setCurrentIndex((i) => stepQuestionIndex(i, direction, attempt.questions.length));
  };

  const performSubmission = async (reason: 'manual' | 'time_expired') => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError('');
    try {
      if (inFlightSaveRef.current) {
        await inFlightSaveRef.current.catch(() => undefined);
      }
      const queued = Object.values(pendingQueueRef.current);
      if (queued.length > 0 && reason === 'manual') {
        await saveExamAnswersData({
          attemptId: attempt.attemptId,
          attemptToken: attempt.attemptToken,
          updates: queued,
        }).catch(() => undefined);
      }

      const result = await submitExamSessionData({
        attemptId: attempt.attemptId,
        attemptToken: attempt.attemptToken,
        reason,
      });
      localStorage.removeItem(BACKUP_STORAGE_KEY);
      onAttemptCompleted(result);
    } catch (err) {
      submittingRef.current = false;
      setSubmitError(
        err instanceof Error ? err.message : 'Network error during submission. Please retry.',
      );
      setSubmitting(false);
    }
  };

  // Single ref-backed keyboard listener for complete keyboard-only CBT navigation
  // (A/B/C/D answer, P/N or arrows navigate, F flag, S open submit, Y confirm, R cancel)
  const keyStateRef = useRef({
    currentQuestion,
    showConfirmModal,
    showMobileGrid,
    submitting,
    screenLocked: screenGuard.blocked,
    updateAnswer,
    navigateQuestion,
    performSubmission,
  });
  keyStateRef.current = {
    currentQuestion,
    showConfirmModal,
    showMobileGrid,
    submitting,
    screenLocked: screenGuard.blocked,
    updateAnswer,
    navigateQuestion,
    performSubmission,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const s = keyStateRef.current;
      const target = e.target as HTMLElement | null;
      const enclosingDialog = target?.closest?.('[role="dialog"]') as HTMLElement | null;
      const isInsideUnrelatedDialog = Boolean(
        enclosingDialog && enclosingDialog.dataset.submitDialog !== 'true',
      );

      const action = resolveCbtKeyboardAction(
        {
          key: e.key,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
          repeat: e.repeat,
          targetTagName: target?.tagName ?? null,
          isContentEditable: Boolean(target?.isContentEditable),
          isInsideUnrelatedDialog,
        },
        {
          isConfirmModalOpen: s.showConfirmModal,
          isMobileGridOpen: s.showMobileGrid,
          isSubmitting: s.submitting || submittingRef.current,
          hasCurrentQuestion: Boolean(s.currentQuestion),
          isScreenLocked: s.screenLocked,
        },
      );

      if (action.type === 'none') return;
      e.preventDefault();

      switch (action.type) {
        case 'select_option':
          if (s.currentQuestion) {
            s.updateAnswer(s.currentQuestion.id, { selectedOption: action.option });
          }
          break;
        case 'next_question':
          s.navigateQuestion('next');
          break;
        case 'previous_question':
          s.navigateQuestion('previous');
          break;
        case 'toggle_flag':
          if (s.currentQuestion) {
            const flagged = Boolean(answersRef.current[s.currentQuestion.id]?.isFlagged);
            s.updateAnswer(s.currentQuestion.id, { isFlagged: !flagged });
          }
          break;
        case 'open_submit_confirm':
          setShowConfirmModal(true);
          break;
        case 'confirm_submit':
          void s.performSubmission('manual');
          break;
        case 'cancel_submit':
          setShowConfirmModal(false);
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const subjectQuestions = useMemo(() => {
    return attempt.questions.filter((q) => q.subjectId === activeSubjectId);
  }, [attempt.questions, activeSubjectId]);

  const stats = useMemo(() => {
    let answered = 0;
    let flagged = 0;
    for (const q of attempt.questions) {
      const a = answers[q.id];
      if (a?.selectedOption) answered++;
      if (a?.isFlagged) flagged++;
    }
    return {
      answered,
      flagged,
      unanswered: attempt.questions.length - answered,
    };
  }, [attempt.questions, answers]);

  const switchToSubject = (subjectId: string) => {
    setActiveSubjectId(subjectId);
    const firstIdx = attempt.questions.findIndex((q) => q.subjectId === subjectId);
    if (firstIdx !== -1) {
      setCurrentIndex(firstIdx);
    }
  };

  if (!currentQuestion) {
    return null;
  }

  const currentAnswer = answers[currentQuestion.id];
  const isUrgent = remainingSeconds <= 300;
  const isWarning = remainingSeconds <= 600 && !isUrgent;
  const pendingCount = Object.keys(pendingQueue).length;

  return (
    <div
      {...guardProps}
      className="min-h-screen bg-slate-100 flex flex-col protect-question-content no-print-questions"
    >
      {/* Compact Sticky CBT Header (stays well below 15% mobile height cap) */}
      <div
        aria-hidden={screenGuard.blocked}
        className={`flex-1 flex flex-col transition-[filter] duration-150 ${
          screenGuard.blocked ? 'blur-xl pointer-events-none select-none' : ''
        }`}
      >
      <header className="sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-slate-300 truncate">
              {attempt.studentName} · {attempt.departmentName}
            </p>
            <p className="text-sm font-semibold text-white truncate">{attempt.examinationTitle}</p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div
              role="timer"
              aria-live="off"
              aria-label={`Time remaining ${formatCountdown(remainingSeconds)}`}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono-tabular text-sm sm:text-base font-bold border ${
                isUrgent
                  ? 'bg-red-700 border-red-500 text-white'
                  : isWarning
                  ? 'bg-amber-700 border-amber-500 text-white'
                  : 'bg-slate-800 border-slate-700 text-emerald-300'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{formatCountdown(remainingSeconds)}</span>
            </div>

            {canFullscreen && (
              <button
                type="button"
                onClick={() => void (isFullscreen ? exitFullscreen() : enterFullscreen())}
                title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen mode'}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen mode'}
                className="hidden sm:inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 p-2 text-slate-200 transition-colors shrink-0 cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            )}

            <button
              type="button"
              aria-keyshortcuts="S"
              onClick={() => setShowConfirmModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Submit</span>
              <kbd className="hidden sm:inline-block rounded bg-emerald-900/60 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-emerald-100">
                S
              </kbd>
            </button>
          </div>
        </div>
      </header>

      {/* Subject Navigation Tabs */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 flex items-center justify-between gap-4">
          <div role="tablist" aria-label="Examination subjects" className="flex items-center gap-1 overflow-x-auto py-2">
            {attempt.subjects.map((sub) => {
              const subQs = attempt.questions.filter((q) => q.subjectId === sub.id);
              const subAnswered = subQs.filter((q) => Boolean(answers[q.id]?.selectedOption)).length;
              const isActive = activeSubjectId === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => switchToSubject(sub.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-emerald-800 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {sub.name}{' '}
                  <span className={`font-mono-tabular ml-1 ${isActive ? 'text-emerald-200' : 'text-slate-500'}`}>
                    ({subAnswered}/{subQs.length})
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowMobileGrid(true)}
            className="lg:hidden inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Grid className="w-3.5 h-3.5" aria-hidden="true" />
            Grid
          </button>
        </div>
      </div>

      {/* Sync / Network Interruption Alert Bar */}
      {(syncState === 'error' || pendingCount > 0) && (
        <div
          role="alert"
          className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-xs sm:text-sm text-amber-900"
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>{syncMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => void flushUpdates(Object.values(pendingQueue))}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-800 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-900 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              Retry Sync ({pendingCount})
            </button>
          </div>
        </div>
      )}

      {/* Main CBT Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Question Card */}
        <section
          aria-label="Current examination question"
          className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 sm:p-8 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-emerald-800">
                {currentQuestion.subjectName} · {MOCK_QUESTION_HEADING}
              </p>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 font-mono-tabular">
                Question {currentIndex + 1} of {attempt.totalQuestions}
              </h2>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-500 hidden sm:inline">
                {syncState === 'saving' ? 'Saving...' : syncState === 'saved' ? 'Saved' : 'Pending Sync'}
              </span>
              <button
                type="button"
                onClick={() =>
                  updateAnswer(currentQuestion.id, { isFlagged: !currentAnswer?.isFlagged })
                }
                aria-pressed={Boolean(currentAnswer?.isFlagged)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  currentAnswer?.isFlagged
                    ? 'border-amber-400 bg-amber-50 text-amber-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Flag className="w-4 h-4" aria-hidden="true" />
                {currentAnswer?.isFlagged ? 'Flagged for Review' : 'Flag Question'}
              </button>
            </div>
          </div>

          {/* Question Stem */}
          <div className="space-y-4">
            <p className="text-base sm:text-lg text-slate-900 leading-relaxed whitespace-pre-line">
              {currentQuestion.stem}
            </p>
            {currentQuestion.imageUrl && !imgErrorIds[currentQuestion.id] && (
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 max-w-md">
                <img
                  src={currentQuestion.imageUrl}
                  alt={`Diagram for Question ${currentIndex + 1}`}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setImgErrorIds((prev) => ({ ...prev, [currentQuestion.id]: true }))
                  }
                  className="max-h-64 w-auto rounded object-contain mx-auto"
                />
              </div>
            )}
          </div>

          {/* Answer Options A - D (Large Mobile-Friendly Touch Targets) */}
          <div role="radiogroup" aria-label="Answer options" className="space-y-3">
            {OPTION_LETTERS.map((letter) => {
              const optionText =
                letter === 'A'
                  ? currentQuestion.optionA
                  : letter === 'B'
                  ? currentQuestion.optionB
                  : letter === 'C'
                  ? currentQuestion.optionC
                  : currentQuestion.optionD;
              const isSelected = currentAnswer?.selectedOption === letter;

              return (
                <button
                  key={letter}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  aria-keyshortcuts={letter}
                  onClick={() => updateAnswer(currentQuestion.id, { selectedOption: letter })}
                  className={`w-full min-h-[56px] text-left rounded-xl border p-4 flex items-start gap-3.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-emerald-700 bg-emerald-50 text-slate-950 ring-2 ring-emerald-700/20'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 hover:border-slate-300'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold font-mono-tabular shrink-0 border ${
                      isSelected
                        ? 'bg-emerald-800 text-white border-emerald-800'
                        : 'bg-slate-100 text-slate-700 border-slate-300'
                    }`}
                  >
                    {letter}
                  </span>
                  <span className="flex-1 text-sm sm:text-base leading-snug pt-1">{optionText}</span>
                  {isSelected && (
                    <Check className="w-5 h-5 text-emerald-800 shrink-0 mt-1" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Previous & Next Navigation */}
          <div className="space-y-3 pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between gap-4">
              <button
                type="button"
                disabled={currentIndex === 0}
                aria-keyshortcuts="P ArrowLeft"
                onClick={() => navigateQuestion('previous')}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 min-h-[48px] text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                <span>Previous</span>
                <kbd className="hidden sm:inline-block rounded bg-slate-100 border border-slate-300 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-slate-600">
                  P
                </kbd>
              </button>

              <span className="text-xs text-slate-500 font-mono-tabular hidden sm:inline">
                Answered {stats.answered} / {attempt.totalQuestions}
              </span>

              {currentIndex < attempt.questions.length - 1 ? (
                <button
                  type="button"
                  aria-keyshortcuts="N ArrowRight"
                  onClick={() => navigateQuestion('next')}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-5 py-3 min-h-[48px] text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                >
                  <span>Next</span>
                  <kbd className="hidden sm:inline-block rounded bg-emerald-950/60 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-emerald-100">
                    N
                  </kbd>
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  aria-keyshortcuts="S"
                  onClick={() => setShowConfirmModal(true)}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-5 py-3 min-h-[48px] text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                >
                  <span>Review &amp; Submit</span>
                  <kbd className="hidden sm:inline-block rounded bg-emerald-950/60 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-emerald-100">
                    S
                  </kbd>
                  <Send className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="hidden sm:flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
              <span>
                <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono-tabular font-semibold text-slate-700">A–D</kbd>{' '}
                Select Option
              </span>
              <span>
                <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono-tabular font-semibold text-slate-700">P</kbd>{' '}
                Previous
              </span>
              <span>
                <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono-tabular font-semibold text-slate-700">N</kbd>{' '}
                Next
              </span>
              <span>
                <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono-tabular font-semibold text-slate-700">F</kbd>{' '}
                Flag
              </span>
              <span>
                <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono-tabular font-semibold text-slate-700">S</kbd>{' '}
                Submit
              </span>
            </div>
          </div>
        </section>

        {/* Desktop Question Navigation Grid */}
        <aside
          aria-label="Question navigation palette"
          className="hidden lg:block lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 sticky top-20"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Question Navigator</h3>
            <span className="text-xs text-slate-500 font-mono-tabular">
              {stats.answered} Done · {stats.flagged} Flagged
            </span>
          </div>

          <div className="grid grid-cols-6 gap-1.5 max-h-[380px] overflow-y-auto pr-1">
            {subjectQuestions.map((q, localIdx) => {
              const ans = answers[q.id];
              const isCurrent = q.orderIndex === currentIndex;
              const isAnswered = Boolean(ans?.selectedOption);
              const isFlagged = Boolean(ans?.isFlagged);

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIndex(q.orderIndex)}
                  aria-label={`Question ${q.orderIndex + 1} (${isAnswered ? 'Answered' : 'Unanswered'}${isFlagged ? ', Flagged' : ''})`}
                  className={`h-9 rounded-md text-xs font-semibold font-mono-tabular border transition-colors cursor-pointer relative ${
                    isCurrent
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : isFlagged
                      ? 'border-amber-400 bg-amber-100 text-amber-950'
                      : isAnswered
                      ? 'border-emerald-600 bg-emerald-100 text-emerald-950'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {localIdx + 1}
                </button>
              );
            })}
          </div>

          <div className="border-t border-slate-200 pt-3 grid grid-cols-2 gap-2 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-3.5 rounded bg-emerald-100 border border-emerald-600 shrink-0" />
              <span>Answered ({stats.answered})</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-3.5 rounded bg-amber-100 border border-amber-400 shrink-0" />
              <span>Flagged ({stats.flagged})</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-3.5 rounded bg-slate-50 border border-slate-300 shrink-0" />
              <span>Unanswered ({stats.unanswered})</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-3.5 rounded bg-slate-900 shrink-0" />
              <span>Current</span>
            </div>
          </div>
        </aside>
      </main>

      {/* Mobile Question Grid Drawer */}
      {showMobileGrid && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Question navigator"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-end sm:items-center justify-center p-0 sm:p-4 lg:hidden"
        >
          <div className="w-full max-w-lg bg-white rounded-t-2xl sm:rounded-xl p-5 space-y-4 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {attempt.subjects.find((s) => s.id === activeSubjectId)?.name} Grid
              </h3>
              <button
                type="button"
                onClick={() => setShowMobileGrid(false)}
                aria-label="Close question grid"
                className="p-2 text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-6 gap-2 overflow-y-auto py-1">
              {subjectQuestions.map((q, localIdx) => {
                const ans = answers[q.id];
                const isCurrent = q.orderIndex === currentIndex;
                const isAnswered = Boolean(ans?.selectedOption);
                const isFlagged = Boolean(ans?.isFlagged);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(q.orderIndex);
                      setShowMobileGrid(false);
                    }}
                    className={`h-11 rounded-lg text-xs font-semibold font-mono-tabular border cursor-pointer ${
                      isCurrent
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : isFlagged
                        ? 'border-amber-400 bg-amber-100 text-amber-950'
                        : isAnswered
                        ? 'border-emerald-600 bg-emerald-100 text-emerald-950'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {localIdx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Manual Submission Confirmation Modal */}
      {showConfirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          data-submit-dialog="true"
          aria-labelledby="submit-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h3 id="submit-modal-title" className="text-lg font-bold text-slate-900">
                  Submit Full UTME Mock?
                </h3>
                <p className="text-sm text-slate-600">
                  Once submitted, your answers are locked and graded immediately. You will not be able
                  to return to this attempt.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-3 gap-3 text-center">
              <div>
                <p className="text-xs text-slate-500">Answered</p>
                <p className="text-lg font-bold text-emerald-800 font-mono-tabular">{stats.answered}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Flagged</p>
                <p className="text-lg font-bold text-amber-700 font-mono-tabular">{stats.flagged}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Unanswered</p>
                <p className="text-lg font-bold text-slate-800 font-mono-tabular">{stats.unanswered}</p>
              </div>
            </div>

            {submitError && (
              <div role="alert" className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800">
                {submitError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                aria-keyshortcuts="R"
                onClick={() => setShowConfirmModal(false)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <span>Return to Exam</span>
                <kbd className="hidden sm:inline-block rounded bg-slate-100 border border-slate-300 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-slate-600">
                  R
                </kbd>
              </button>
              <button
                type="button"
                disabled={submitting}
                aria-keyshortcuts="Y"
                onClick={() => void performSubmission('manual')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-800 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
              >
                <span>{submitting ? 'Submitting...' : 'Confirm Submission'}</span>
                {!submitting && (
                  <kbd className="hidden sm:inline-block rounded bg-emerald-950/60 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-emerald-100">
                    Y
                  </kbd>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {copyNotice && !screenGuard.blocked && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg"
        >
          {copyNotice}
        </div>
      )}
      </div>

      {/* Split-Screen / Window Focus Guard Overlay (Windows & Android) */}
      {screenGuard.blocked && (
        <div
          role="alertdialog"
          aria-modal="true"
          data-screen-lock="true"
          aria-labelledby="screen-guard-title"
          className="fixed inset-0 z-[60] bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5 text-center shadow-2xl">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-red-100 border border-red-200 flex items-center justify-center">
              <ShieldAlert className="w-7 h-7 text-red-700" aria-hidden="true" />
            </div>

            <div className="space-y-2">
              <h2 id="screen-guard-title" className="text-xl font-bold text-slate-900">
                {screenGuard.title}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">{screenGuard.message}</p>
            </div>

            <div className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 font-mono-tabular text-sm font-bold text-emerald-300">
              <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Timer Running: {formatCountdown(remainingSeconds)}</span>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
              {canFullscreen && (
                <button
                  type="button"
                  onClick={() => void enterFullscreen()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 px-5 py-3 text-sm font-semibold text-white transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4" aria-hidden="true" />
                  <span>Enter Fullscreen &amp; Resume</span>
                </button>
              )}
              <button
                type="button"
                onClick={recheckScreen}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-5 py-3 text-sm font-semibold text-slate-800 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Check Screen Again</span>
              </button>
            </div>

            <p className="text-[11px] text-slate-500">
              All selected answers are safely saved while this screen is locked.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
