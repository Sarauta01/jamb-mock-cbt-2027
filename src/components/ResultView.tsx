import React, { useMemo, useState } from 'react';
import { CheckCircle2, HelpCircle, Printer, RotateCcw, XCircle } from 'lucide-react';
import type { ExaminationResult, OptionLetter, ReviewOutcome } from '../types/cbt.ts';
import { useQuestionCopyGuard } from '../utils/copyProtection.ts';
import { MOCK_QUESTION_HEADING } from '../utils/validation.ts';

interface ResultViewProps {
  result: ExaminationResult;
  onStartNewMock: () => void;
  onOpenHistory: () => void;
}

const OPTION_LETTERS: OptionLetter[] = ['A', 'B', 'C', 'D'];

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export const ResultView: React.FC<ResultViewProps> = ({
  result,
  onStartNewMock,
  onOpenHistory,
}) => {
  const [filter, setFilter] = useState<'all' | ReviewOutcome>('all');
  const { notice: copyNotice, guardProps } = useQuestionCopyGuard(true);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return result.reviewItems;
    return result.reviewItems.filter((item) => item.outcome === filter);
  }, [result.reviewItems, filter]);

  const formattedDate = new Date(result.examDateIso).toLocaleString('en-NG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Clear PRACTICE RESULTS Banner */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="space-y-1.5">
            <p className="text-xs font-bold tracking-wide text-emerald-800">
              PRACTICE RESULTS · NOT AN OFFICIAL JAMB SCORE
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
              {result.studentName}
            </h1>
            <p className="text-sm text-slate-600">
              Department: <strong className="text-slate-900">{result.departmentName}</strong> · Date:{' '}
              <span className="font-mono-tabular">{formattedDate}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 no-print">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              Print Result
            </button>
            <button
              type="button"
              onClick={onOpenHistory}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              Practice History
            </button>
            <button
              type="button"
              onClick={onStartNewMock}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              New Mock
            </button>
          </div>
        </div>

        {/* Simple Summary Metrics (No subject-by-subject breakdown charts) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-600">Practice Score</p>
            <p className="text-2xl font-bold text-slate-900 font-mono-tabular mt-1">
              {result.practiceScore}/{result.totalQuestions}
            </p>
            <p className="text-xs text-emerald-800 font-semibold font-mono-tabular">
              {result.percentage}%
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-600">Total Questions</p>
            <p className="text-2xl font-bold text-slate-900 font-mono-tabular mt-1">
              {result.totalQuestions}
            </p>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4">
            <p className="text-xs font-semibold text-emerald-900">Correct</p>
            <p className="text-2xl font-bold text-emerald-800 font-mono-tabular mt-1">
              {result.correctAnswers}
            </p>
          </div>
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-xs font-semibold text-red-900">Incorrect</p>
            <p className="text-2xl font-bold text-red-800 font-mono-tabular mt-1">
              {result.incorrectAnswers}
            </p>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
            <p className="text-xs font-semibold text-amber-900">Unanswered</p>
            <p className="text-2xl font-bold text-amber-800 font-mono-tabular mt-1">
              {result.unansweredQuestions}
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-600">Exam Duration</p>
            <p className="text-lg font-bold text-slate-900 font-mono-tabular mt-1">
              {formatDuration(result.timeSpentSeconds)}
            </p>
            <p className="text-xs text-slate-500">Limit: {result.durationMinutes} min</p>
          </div>
        </div>
      </section>

      {/* Complete Question-by-Question Answer History */}
      <section {...guardProps} className="space-y-4 protect-question-content no-print-questions">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-slate-900">
            Question-by-Question Answer History
          </h2>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg no-print">
            {(
              [
                { id: 'all', label: `All (${result.totalQuestions})` },
                { id: 'correct', label: `Correct (${result.correctAnswers})` },
                { id: 'incorrect', label: `Incorrect (${result.incorrectAnswers})` },
                { id: 'unanswered', label: `Unanswered (${result.unansweredQuestions})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
            No questions match this filter.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredItems.map((item) => {
              return (
                <article
                  key={item.questionId}
                  className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <span className="text-xs font-semibold text-slate-600 font-mono-tabular">
                      Question {item.orderIndex + 1} · {item.subjectName} · {MOCK_QUESTION_HEADING}
                    </span>

                    {item.outcome === 'correct' && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md px-2.5 py-1">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Correct
                      </span>
                    )}
                    {item.outcome === 'incorrect' && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-red-800 bg-red-50 border border-red-300 rounded-md px-2.5 py-1">
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        Incorrect
                      </span>
                    )}
                    {item.outcome === 'unanswered' && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900 bg-amber-100 border border-amber-400 rounded-md px-2.5 py-1">
                        <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        Unanswered
                      </span>
                    )}
                  </div>

                  <p className="text-base text-slate-900 leading-relaxed">{item.stem}</p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {OPTION_LETTERS.map((letter) => {
                      const optText =
                        letter === 'A'
                          ? item.optionA
                          : letter === 'B'
                          ? item.optionB
                          : letter === 'C'
                          ? item.optionC
                          : item.optionD;

                      const isCorrectOption = item.correctOption === letter;
                      const isStudentWrong =
                        item.outcome === 'incorrect' && item.selectedOption === letter;
                      const isStudentCorrect =
                        item.outcome === 'correct' && item.selectedOption === letter;

                      let boxClass = 'border-slate-200 bg-slate-50/70 text-slate-800';
                      let roleLabel = '';

                      if (isCorrectOption) {
                        boxClass = 'border-emerald-600 bg-emerald-50 text-emerald-950 font-medium';
                        roleLabel = isStudentCorrect ? 'Your Answer · Correct' : 'Correct Answer';
                      } else if (isStudentWrong) {
                        boxClass = 'border-red-600 bg-red-50 text-red-950 font-medium';
                        roleLabel = 'Your Answer · Incorrect';
                      }

                      return (
                        <div
                          key={letter}
                          className={`rounded-lg border p-3 flex items-start justify-between gap-2 text-sm ${boxClass}`}
                        >
                          <div className="flex items-start gap-2.5">
                            <span className="font-mono-tabular font-bold shrink-0">{letter}.</span>
                            <span>{optText}</span>
                          </div>
                          {roleLabel && (
                            <span className="text-xs font-bold shrink-0">{roleLabel}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {item.explanation && (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-sm text-slate-700">
                      <strong className="text-slate-900">Explanation:</strong> {item.explanation}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {copyNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg no-print"
        >
          {copyNotice}
        </div>
      )}
    </main>
  );
};
