import React, { useCallback, useEffect, useState } from 'react';
import { Lock, RefreshCw, Shield } from 'lucide-react';
import { AdminDashboardView } from './components/AdminDashboardView.tsx';
import { CBTExamView } from './components/CBTExamView.tsx';
import { GuestEntryView } from './components/GuestEntryView.tsx';
import { HistoryRecoveryView } from './components/HistoryRecoveryView.tsx';
import { InstructionsView } from './components/InstructionsView.tsx';
import { OfflineIndicator } from './components/PWAInstallButton.tsx';
import { ResultView } from './components/ResultView.tsx';
import { TopNav, type AppRoute } from './components/TopNav.tsx';
import {
  DEFAULT_EXAM_CONFIG,
  DEFAULT_SYSTEM_SETTINGS,
  SEED_COMBINATIONS,
  SEED_DEPARTMENTS,
  SEED_SUBJECTS,
} from './data/demoSeed.ts';
import {
  createGuestSessionData,
  fetchCatalogData,
  getAttemptStatusData,
  startExamSessionData,
} from './services/cbtClient.ts';
import { buildContactHref } from './utils/validation.ts';
import type {
  ActiveAttemptPayload,
  Department,
  DepartmentSubjectCombination,
  ExaminationConfig,
  ExaminationResult,
  GuestSessionResponse,
  Subject,
  SystemSettings,
} from './types/cbt.ts';

const ACTIVE_ATTEMPT_KEY = 'naijaprep_active_attempt_ref';
const GUEST_HISTORY_KEY = 'naijaprep_guest_history_v1';

interface CatalogResponse {
  subjects: Subject[];
  departments: Department[];
  combinations: DepartmentSubjectCombination[];
  examination: ExaminationConfig;
  systemSettings: SystemSettings;
  publishedCountsBySubject: Record<string, number>;
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => {
    try {
      const h = window.location.hash.toLowerCase();
      if (h === '#admin' || new URLSearchParams(window.location.search).has('admin')) {
        return 'admin';
      }
    } catch {
      // Ignore location access issues
    }
    return 'home';
  });
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [adminAuthenticated, setAdminAuthenticated] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [subjects, setSubjects] = useState<Subject[]>(SEED_SUBJECTS);
  const [departments, setDepartments] = useState<Department[]>(SEED_DEPARTMENTS);
  const [combinations, setCombinations] = useState<DepartmentSubjectCombination[]>(SEED_COMBINATIONS);
  const [examination, setExamination] = useState<ExaminationConfig>(DEFAULT_EXAM_CONFIG);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(DEFAULT_SYSTEM_SETTINGS);
  const [publishedCounts, setPublishedCounts] = useState<Record<string, number>>({});

  const [guestSession, setGuestSession] = useState<GuestSessionResponse | null>(null);
  const [activeAttempt, setActiveAttempt] = useState<ActiveAttemptPayload | null>(null);
  const [recoveringAttempt, setRecoveringAttempt] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(ACTIVE_ATTEMPT_KEY));
    } catch {
      return false;
    }
  });
  const [currentResult, setCurrentResult] = useState<ExaminationResult | null>(null);
  const [historyResults, setHistoryResults] = useState<ExaminationResult[]>(() => {
    try {
      const saved = localStorage.getItem(GUEST_HISTORY_KEY);
      return saved ? (JSON.parse(saved) as ExaminationResult[]) : [];
    } catch {
      return [];
    }
  });

  const loadCatalog = useCallback(async () => {
    try {
      setCatalogError('');
      const data = await fetchCatalogData();
      setSubjects(data.subjects);
      setDepartments(data.departments);
      setCombinations(data.combinations);
      setExamination(data.examination);
      setSystemSettings(data.systemSettings);
      setPublishedCounts(data.publishedCountsBySubject || {});
    } catch (err) {
      setCatalogError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to examination server. Cached catalog is active.',
      );
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    if (systemSettings.platformName) {
      document.title = `${systemSettings.platformName} — Free Public Practice Platform`;
    }
  }, [systemSettings.platformName]);

  // Recover active in-progress exam attempt if user refreshes or reconnects
  useEffect(() => {
    const recoverActiveAttempt = async () => {
      try {
        const rawRef = localStorage.getItem(ACTIVE_ATTEMPT_KEY);
        if (!rawRef) return;
        const { attemptId, attemptToken } = JSON.parse(rawRef) as {
          attemptId: string;
          attemptToken: string;
        };
        if (!attemptId || !attemptToken) return;

        const data = await getAttemptStatusData(attemptId, attemptToken);
        if (!data) {
          localStorage.removeItem(ACTIVE_ATTEMPT_KEY);
          return;
        }
        if (data.result) {
          localStorage.removeItem(ACTIVE_ATTEMPT_KEY);
          setCurrentResult(data.result);
          setRoute('result');
          return;
        }
        if (data.attempt && data.attempt.status === 'in_progress') {
          setActiveAttempt(data.attempt);
          setRoute('exam');
        }
      } catch {
        // Ignore transient offline error on boot
      } finally {
        setRecoveringAttempt(false);
      }
    };
    void recoverActiveAttempt();
  }, []);

  const handleCreateGuestSession = async (params: {
    studentName: string;
    departmentId?: string;
    customDepartmentName?: string;
    customElectiveSubjectIds?: string[];
  }) => {
    const session = await createGuestSessionData(params);
    setGuestSession(session);
    setRoute('instructions');
  };

  const handleStartExam = async () => {
    if (!guestSession) return;
    const attempt = await startExamSessionData(guestSession);
    localStorage.setItem(
      ACTIVE_ATTEMPT_KEY,
      JSON.stringify({ attemptId: attempt.attemptId, attemptToken: attempt.attemptToken }),
    );
    setActiveAttempt(attempt);
    setRoute('exam');
  };

  const handleAttemptCompleted = (result: ExaminationResult) => {
    localStorage.removeItem(ACTIVE_ATTEMPT_KEY);
    setActiveAttempt(null);
    setCurrentResult(result);
    setHistoryResults((prev) => {
      const next = [result, ...prev.filter((r) => r.id !== result.id)].slice(0, 30);
      try {
        localStorage.setItem(GUEST_HISTORY_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
    setRoute('result');
  };

  const handleNavigate = (nextRoute: AppRoute) => {
    if (route === 'exam' && activeAttempt) {
      // Keep user safely inside active exam until submitted
      return;
    }
    setRoute(nextRoute);
  };

  // Fullscreen distraction-free CBT view during an active examination
  if (recoveringAttempt && !activeAttempt) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-5 text-center space-y-2 max-w-sm w-full">
          <p className="text-sm font-bold text-slate-900">Resuming Examination Session</p>
          <p className="text-xs text-slate-600">
            Synchronizing your timer and saved answers from the server...
          </p>
        </div>
      </div>
    );
  }

  if (route === 'exam' && activeAttempt) {
    return (
      <>
        <CBTExamView attempt={activeAttempt} onAttemptCompleted={handleAttemptCompleted} />
        <OfflineIndicator />
      </>
    );
  }

  // Maintenance gate when administrator pauses public access (Admin Portal stays open)
  if (!loadingCatalog && systemSettings.siteLive === false && route !== 'admin') {
    const customMsg =
      systemSettings.maintenanceMessage?.trim() ||
      'This platform is temporarily paused by the administrator for updates. Please check back shortly.';
    const rawContact = systemSettings.contactInfo?.trim() || '';
    const contactLink = rawContact ? buildContactHref(rawContact) : null;

    return (
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <header className="border-b border-slate-200 bg-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" aria-hidden="true" />
              </div>
              <span className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {systemSettings.platformName}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRoute('admin')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" aria-hidden="true" />
              Administrator Portal
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-7 sm:p-9 shadow-sm space-y-5 text-center">
            <div className="mx-auto w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center">
              <Lock className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
                Public Access Temporarily Paused
              </p>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                {systemSettings.platformName} is Currently Offline
              </h1>
              <p className="text-sm leading-relaxed text-slate-600">{customMsg}</p>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void loadCatalog()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                Check Again
              </button>
              <button
                type="button"
                onClick={() => setRoute('admin')}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Administrator Sign In
              </button>
            </div>

            {rawContact && (
              <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                Need help?{' '}
                {contactLink ? (
                  <a
                    href={contactLink.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-800 hover:text-emerald-950 font-medium underline underline-offset-2"
                  >
                    {contactLink.isWhatsApp ? 'Contact on WhatsApp' : rawContact}
                  </a>
                ) : (
                  rawContact
                )}
              </p>
            )}
          </div>
        </main>
        <OfflineIndicator />
      </div>
    );
  }

  const hidePublicChrome = route === 'admin' && adminAuthenticated;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {!hidePublicChrome && (
        <TopNav
          currentRoute={route}
          onNavigate={handleNavigate}
          platformName={systemSettings.platformName}
        />
      )}

      {catalogError && (
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-4">
          <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900">
            {catalogError}
          </div>
        </div>
      )}

      <div className="flex-1">
        {route === 'home' && (
          <GuestEntryView
            departments={departments}
            combinations={combinations}
            subjects={subjects}
            examination={examination}
            systemSettings={systemSettings}
            publishedCountsBySubject={publishedCounts}
            loadingCatalog={loadingCatalog}
            onCreateGuestSession={handleCreateGuestSession}
            onOpenRecovery={() => setRoute('history')}
          />
        )}

        {route === 'instructions' && guestSession && (
          <InstructionsView
            session={guestSession}
            examination={examination}
            onStartExam={handleStartExam}
            onBack={() => setRoute('home')}
          />
        )}

        {route === 'result' && currentResult && (
          <ResultView
            result={currentResult}
            onStartNewMock={() => setRoute('home')}
            onOpenHistory={() => setRoute('history')}
          />
        )}

        {route === 'history' && (
          <HistoryRecoveryView
            activeGuestTokenHash={guestSession?.recoveryTokenHash}
            activeRecoveryCode={guestSession?.recoveryCode}
            initialResults={historyResults}
            onOpenResult={(res) => {
              setCurrentResult(res);
              setRoute('result');
            }}
            onRecoveredHistory={(recovered) => {
              setHistoryResults(recovered);
            }}
          />
        )}

        {route === 'admin' && (
          <AdminDashboardView
            onCatalogUpdated={() => void loadCatalog()}
            onAuthStateChange={setAdminAuthenticated}
          />
        )}
      </div>

      {!hidePublicChrome && (
        <footer className="border-t border-slate-200/90 bg-white py-6 mt-12 no-print">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-600">
          <p className="text-center sm:text-left">
            {systemSettings.platformName}
            {systemSettings.ownerName?.trim() ? ` · Operated by ${systemSettings.ownerName.trim()}` : ''}
            {systemSettings.contactInfo?.trim() && (() => {
              const rawContact = systemSettings.contactInfo.trim();
              const link = buildContactHref(rawContact);
              return (
                <>
                  {' · '}
                  {link ? (
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={link.isWhatsApp ? 'Chat on WhatsApp' : `Contact (${rawContact})`}
                      className="text-emerald-800 hover:text-emerald-950 font-medium underline decoration-emerald-700/40 underline-offset-2"
                    >
                      {link.isWhatsApp ? 'Chat on WhatsApp' : rawContact}
                    </a>
                  ) : (
                    rawContact
                  )}
                </>
              );
            })()}
            {' · '}Free Public Practice Platform · Practice Results Only
          </p>
          <div className="flex items-center gap-5 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate('home')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Student Entry
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('history')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Recover History
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('admin')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Administrator Portal
            </button>
          </div>
        </div>
      </footer>
      )}

      <OfflineIndicator />
    </div>
  );
}
