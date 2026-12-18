import React, { useState } from 'react';
import { ArrowLeft, Check, Copy, Play, ShieldAlert } from 'lucide-react';
import type { ExaminationConfig, GuestSessionResponse } from '../types/cbt.ts';

interface InstructionsViewProps {
  session: GuestSessionResponse;
  examination: ExaminationConfig;
  onStartExam: () => Promise<void>;
  onBack: () => void;
}

export const InstructionsView: React.FC<InstructionsViewProps> = ({
  session,
  examination,
  onStartExam,
  onBack,
}) => {
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(session.recoveryCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const handleStart = async () => {
    setErrorMsg('');
    setStarting(true);
    try {
      await onStartExam();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start examination.');
      setStarting(false);
    }
  };

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Change Name or Department
      </button>

      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5 border-b border-slate-200 pb-5">
          <p className="text-xs font-semibold text-emerald-800">
            FULL UTME MOCK · EXAMINATION BRIEFING
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Candidate Instructions
          </h1>
          <p className="text-sm text-slate-600">
            Candidate: <strong className="text-slate-900">{session.studentName}</strong> · Programme:{' '}
            <strong className="text-slate-900">{session.department.name}</strong>
          </p>
        </div>

        {/* Recovery Code Notice */}
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 space-y-3">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 flex-1">
              <h2 className="text-sm font-bold text-amber-950">
                Save Your Recovery Code Before Starting
              </h2>
              <p className="text-xs sm:text-sm text-amber-900">
                Keep this unique code safe. You will need it to recover your practice history and
                answer reviews on another phone or computer.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-amber-200 rounded-lg px-4 py-3">
            <div>
              <p className="text-xs text-slate-500">Recovery Code (Guest ID: {session.guestId})</p>
              <p
                data-testid="guest-recovery-code"
                className="text-lg sm:text-xl font-bold font-mono-tabular text-slate-900 tracking-wider"
              >
                {session.recoveryCode}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Copy Code
                </>
              )}
            </button>
          </div>
        </div>

        {/* Approved 4-Subject Breakdown */}
        <div className="space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            Your Approved UTME Subject Combination ({examination.totalQuestions} Questions)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {session.subjects.map((sub, idx) => {
              const isEnglish = sub.isCompulsory || sub.id === 'eng';
              const qCount = isEnglish
                ? examination.englishQuestionCount
                : examination.otherSubjectQuestionCount;
              return (
                <div
                  key={sub.id}
                  className="border border-slate-200 rounded-lg p-3.5 flex items-center justify-between bg-slate-50"
                >
                  <div>
                    <p className="text-xs text-slate-500">
                      Subject {idx + 1} {isEnglish ? '· Compulsory' : ''}
                    </p>
                    <p className="text-sm font-bold text-slate-900">{sub.name}</p>
                  </div>
                  <span className="text-sm font-bold font-mono-tabular text-emerald-800">
                    {qCount} Qs
                  </span>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-slate-600">
            Subject order rotates randomly between positions 1 and 4 for each independent examination
            session. Use of English remains compulsory regardless of its tab position.
          </p>
        </div>

        {/* Rules */}
        <div className="space-y-2.5 text-sm text-slate-700">
          <h2 className="text-base font-bold text-slate-900">Examination Rules</h2>
          <ul className="space-y-2 list-disc list-inside">
            <li>
              <strong>Single Shared Timer:</strong> You have{' '}
              <span className="font-mono-tabular font-semibold">{examination.durationMinutes} minutes</span>{' '}
              to complete all four subjects together. The server enforces the countdown clock.
            </li>
            <li>
              <strong>Free Subject Switching:</strong> Move freely across Use of English and your
              other three subjects using the top subject tabs or question navigator grid.
            </li>
            <li>
              <strong>Automatic Saving & Network Recovery:</strong> Every selected option is saved
              automatically. If your connection drops temporarily, answers are preserved locally and
              sync when reconnected.
            </li>
            <li>
              <strong>Practice Simulation Notice:</strong> Correct answers are withheld until final
              submission. Results are strictly for practice and do not represent official JAMB
              scores.
            </li>
          </ul>
        </div>

        {errorMsg && (
          <div role="alert" className="rounded-lg bg-red-50 border border-red-200 p-3.5 text-sm text-red-800">
            {errorMsg}
          </div>
        )}

        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-slate-200">
          <p className="text-xs text-slate-500">
            The countdown starts on the server as soon as you click Start Examination.
          </p>
          <button
            type="button"
            disabled={starting}
            onClick={() => void handleStart()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-6 py-3.5 text-base font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            {starting ? 'Loading Examination...' : 'Start Examination'}
          </button>
        </div>
      </section>
    </main>
  );
};
