import React, { useState } from 'react';
import { ArrowRight, History, KeyRound } from 'lucide-react';
import type { ExaminationResult } from '../types/cbt.ts';
import { normalizeRecoveryCode, RECOVERY_CODE_PATTERN } from '../utils/validation.ts';
import { recoverGuestHistoryData } from '../services/cbtClient.ts';

interface HistoryRecoveryViewProps {
  activeGuestTokenHash?: string;
  activeRecoveryCode?: string;
  initialResults: ExaminationResult[];
  onOpenResult: (result: ExaminationResult) => void;
  onRecoveredHistory: (results: ExaminationResult[], studentName: string, departmentName: string) => void;
}

export const HistoryRecoveryView: React.FC<HistoryRecoveryViewProps> = ({
  activeRecoveryCode,
  initialResults,
  onOpenResult,
  onRecoveredHistory,
}) => {
  const [codeInput, setCodeInput] = useState(activeRecoveryCode ?? '');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [results, setResults] = useState<ExaminationResult[]>(initialResults);
  const [recoveredOwner, setRecoveredOwner] = useState<string>('');

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const normalized = normalizeRecoveryCode(codeInput);
    if (!RECOVERY_CODE_PATTERN.test(normalized)) {
      setErrorMsg('Please enter a valid recovery code (format: JMB-XXXX-XXXX-XXXX).');
      return;
    }

    setLoading(true);
    try {
      const recovered = await recoverGuestHistoryData(normalized);
      setResults(recovered.results);
      setRecoveredOwner(`${recovered.studentName} · ${recovered.departmentName}`);
      onRecoveredHistory(recovered.results, recovered.studentName, recovered.departmentName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to recover guest history.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold text-slate-900">
            Practice History & Cross-Device Recovery
          </h1>
          <p className="text-sm text-slate-600">
            Enter your personal recovery code to retrieve your previous UTME mock results and review
            complete question-by-question answer histories. Other students cannot view your records.
          </p>
        </div>

        <form onSubmit={handleRecover} className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <label htmlFor="recovery-code-input" className="sr-only">
              Guest Recovery Code
            </label>
            <div className="relative">
              <KeyRound
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="recovery-code-input"
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="JMB-XXXX-XXXX-XXXX"
                className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-4 py-3 font-mono-tabular text-sm sm:text-base uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? 'Recovering...' : 'Recover My History'}
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>

        {errorMsg && (
          <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
            {errorMsg}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <History className="w-5 h-5 text-emerald-800" aria-hidden="true" />
            Previous Practice Attempts
          </h2>
          {recoveredOwner && <span className="text-xs text-slate-600">{recoveredOwner}</span>}
        </div>

        {results.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
            No completed mock attempts loaded yet. Complete a Full UTME Mock or enter your recovery
            code above.
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
            {results.map((r) => (
              <div
                key={r.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
              >
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-emerald-800">
                    PRACTICE RESULT · {r.departmentName}
                  </p>
                  <p className="text-base font-bold text-slate-900">
                    {r.studentName} —{' '}
                    <span className="font-mono-tabular">
                      {r.practiceScore} / {r.totalQuestions} ({r.percentage}%)
                    </span>
                  </p>
                  <p className="text-xs text-slate-500 font-mono-tabular">
                    {new Date(r.examDateIso).toLocaleString('en-NG', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}{' '}
                    · Correct: {r.correctAnswers} · Incorrect: {r.incorrectAnswers} · Unanswered:{' '}
                    {r.unansweredQuestions}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenResult(r)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Review Answers
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
};
