import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Edit3,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  DuplicatePair,
  QuestionDifficulty,
  QuestionFull,
  ReferenceBook,
  Subject,
  Topic,
} from '../types/cbt.ts';
import {
  adminAddReferenceChunkData,
  adminBulkDeleteQuestionsData,
  adminCreateReferenceBookData,
  adminCreateTopicData,
  adminDeleteQuestionData,
  adminDeleteReferenceBookData,
  adminDeleteReferenceChunkData,
  adminExtractDocxTextData,
  adminFetchDuplicateQuestionsData,
  adminFetchReferenceBooksData,
  adminGenerateAiDraftsData,
  adminUpdateSubjectData,
  adminUpdateTopicData,
} from '../services/cbtClient.ts';

interface SubjectEditInlineProps {
  idToken: string;
  subject: Subject;
  onSaved: (message: string) => Promise<void>;
  onError: (message: string) => void;
  onCancel: () => void;
}

export const SubjectEditInline: React.FC<SubjectEditInlineProps> = ({
  idToken,
  subject,
  onSaved,
  onError,
  onCancel,
}) => {
  const [code, setCode] = useState(subject.code);
  const [name, setName] = useState(subject.name);
  const [syllabusVerified, setSyllabusVerified] = useState(Boolean(subject.syllabusVerified));
  const [syllabusNote, setSyllabusNote] = useState(subject.syllabusNote || '');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await adminUpdateSubjectData(idToken, subject.id, {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        syllabusVerified,
        syllabusNote: syllabusNote.trim(),
      });
      await onSaved(`Updated subject "${name.trim()}".`);
      onCancel();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update subject.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-3"
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Code</label>
          <input
            type="text"
            required
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono-tabular uppercase"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Subject Name</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
        </div>
      </div>

      <div className="space-y-2">
        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={syllabusVerified}
            onChange={(e) => setSyllabusVerified(e.target.checked)}
          />
          Official JAMB syllabus verified
        </label>
        <input
          type="text"
          value={syllabusNote}
          onChange={(e) => setSyllabusNote(e.target.value)}
          placeholder="Syllabus verification note or session reference..."
          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        />
      </div>

      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
        >
          {saving ? 'Saving...' : 'Save Subject'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </form>
  );
};

interface TopicManagerInlineProps {
  idToken: string;
  subjectId: string;
  topics: Topic[];
  onSaved: (message: string) => Promise<void>;
  onError: (message: string) => void;
  onDeleteTopic: (topicId: string, topicName: string) => Promise<void>;
  busyAction: boolean;
}

export const TopicManagerInline: React.FC<TopicManagerInlineProps> = ({
  idToken,
  subjectId,
  topics,
  onSaved,
  onError,
  onDeleteTopic,
  busyAction,
}) => {
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSubtopics, setNewSubtopics] = useState('');
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editSubtopics, setEditSubtopics] = useState('');
  const [saving, setSaving] = useState(false);

  const parseSubtopics = (raw: string): string[] =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    try {
      await adminCreateTopicData(idToken, {
        subjectId,
        name: newName.trim(),
        subtopics: parseSubtopics(newSubtopics),
      });
      setNewName('');
      setNewSubtopics('');
      setShowAdd(false);
      await onSaved('Topic and subtopics added.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to add topic.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTopicId || !editName.trim()) return;
    setSaving(true);
    try {
      await adminUpdateTopicData(idToken, editingTopicId, {
        name: editName.trim(),
        subtopics: parseSubtopics(editSubtopics),
      });
      setEditingTopicId(null);
      await onSaved('Topic and subtopics updated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update topic.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTopicActive = async (topic: Topic) => {
    setSaving(true);
    try {
      const nextActive = !topic.isActive;
      await adminUpdateTopicData(idToken, topic.id, { isActive: nextActive });
      await onSaved(`Topic "${topic.name}" marked ${nextActive ? 'Active' : 'Inactive'}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update topic status.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2.5 pt-1">
      <div className="flex flex-wrap items-center gap-1.5">
        {topics.map((topic) => (
          <div
            key={topic.id}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs ${
              topic.isActive
                ? 'border-slate-200 bg-slate-50 text-slate-700'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <span className="font-medium">{topic.name}</span>
            {topic.subtopics && topic.subtopics.length > 0 && (
              <span className="text-[11px] text-slate-500">
                ({topic.subtopics.length} subtopic{topic.subtopics.length === 1 ? '' : 's'})
              </span>
            )}
            <button
              type="button"
              disabled={saving || busyAction}
              aria-label={`${topic.isActive ? 'Deactivate' : 'Activate'} topic ${topic.name}`}
              onClick={() => void handleToggleTopicActive(topic)}
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer disabled:opacity-50 ${
                topic.isActive
                  ? 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200'
                  : 'bg-amber-200 text-amber-950 hover:bg-amber-300'
              }`}
            >
              {topic.isActive ? 'Active' : 'Inactive'}
            </button>
            <button
              type="button"
              aria-label={`Edit topic ${topic.name}`}
              onClick={() => {
                setEditingTopicId(topic.id);
                setEditName(topic.name);
                setEditSubtopics((topic.subtopics || []).join(', '));
                setShowAdd(false);
              }}
              className="text-slate-400 hover:text-emerald-800 cursor-pointer"
            >
              <Edit3 className="w-3 h-3" aria-hidden="true" />
            </button>
            {topics.length > 1 && (
              <button
                type="button"
                disabled={busyAction}
                aria-label={`Remove topic ${topic.name}`}
                onClick={() => void onDeleteTopic(topic.id, topic.name)}
                className="text-slate-400 hover:text-red-700 cursor-pointer disabled:opacity-50"
              >
                ×
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => {
            setShowAdd((v) => !v);
            setEditingTopicId(null);
          }}
          className="inline-flex items-center gap-1 rounded-md border border-dashed border-slate-300 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
        >
          <Plus className="w-3 h-3" aria-hidden="true" />
          Add Topic
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New topic name"
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={newSubtopics}
              onChange={(e) => setNewSubtopics(e.target.value)}
              placeholder="Subtopics (comma-separated)"
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-emerald-800 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Adding...' : 'Save Topic'}
            </button>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {editingTopicId && (
        <form
          onSubmit={handleUpdate}
          className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 space-y-2"
        >
          <p className="text-[11px] font-semibold text-emerald-900">Edit Topic &amp; Subtopics</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder="Topic name"
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={editSubtopics}
              onChange={(e) => setEditSubtopics(e.target.value)}
              placeholder="Subtopics (comma-separated)"
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-emerald-800 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Update Topic'}
            </button>
            <button
              type="button"
              onClick={() => setEditingTopicId(null)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

interface DuplicateReviewPanelProps {
  idToken: string;
  subjects: Subject[];
  questions: QuestionFull[];
  onDeleted?: (deletedId: string) => Promise<void>;
  onBulkDeleted?: (deletedCount: number) => Promise<void>;
  onError: (message: string) => void;
}

export const DuplicateReviewPanel: React.FC<DuplicateReviewPanelProps> = ({
  idToken,
  subjects,
  questions,
  onDeleted,
  onBulkDeleted,
  onError,
}) => {
  const [filterSubject, setFilterSubject] = useState('all');
  const [pairs, setPairs] = useState<DuplicatePair[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedDupIds, setSelectedDupIds] = useState<Set<string>>(new Set());
  const [confirmBulkMode, setConfirmBulkMode] = useState<'selected' | 'all' | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const qById = useMemo(() => {
    const map = new Map<string, QuestionFull>();
    for (const q of questions) map.set(q.id, q);
    return map;
  }, [questions]);

  const allDuplicateIds = useMemo(() => {
    const keepIds = new Set<string>();
    const dupIds = new Set<string>();
    for (const p of pairs) {
      keepIds.add(p.questionAId);
    }
    for (const p of pairs) {
      if (!keepIds.has(p.questionBId) || p.questionBId !== p.questionAId) {
        dupIds.add(p.questionBId);
      }
    }
    // Avoid accidentally deleting a question that is exclusively acting as A in another pair when duplicates exist
    const safeDupIds = Array.from(dupIds).filter((id) => !keepIds.has(id));
    return safeDupIds.length > 0 ? safeDupIds : Array.from(dupIds);
  }, [pairs]);

  const selectedCount = useMemo(
    () => allDuplicateIds.filter((id) => selectedDupIds.has(id)).length,
    [allDuplicateIds, selectedDupIds],
  );
  const allSelected = allDuplicateIds.length > 0 && selectedCount === allDuplicateIds.length;

  const loadPairs = async (subjectId: string) => {
    setLoading(true);
    try {
      const res = await adminFetchDuplicateQuestionsData(idToken, subjectId);
      setPairs(res.pairs || []);
      setSelectedDupIds(new Set());
      setConfirmBulkMode(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to scan for duplicate questions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPairs(filterSubject);
  }, [idToken, filterSubject]);

  const handleToggleSelectDup = (dupId: string) => {
    setSelectedDupIds((prev) => {
      const next = new Set(prev);
      if (next.has(dupId)) {
        next.delete(dupId);
      } else {
        next.add(dupId);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedDupIds(new Set());
    } else {
      setSelectedDupIds(new Set(allDuplicateIds));
    }
  };

  const handleDeleteDuplicate = async (questionId: string) => {
    setDeletingId(questionId);
    try {
      await adminDeleteQuestionData(idToken, questionId);
      setPairs((prev) =>
        prev.filter((p) => p.questionAId !== questionId && p.questionBId !== questionId),
      );
      setSelectedDupIds((prev) => {
        if (!prev.has(questionId)) return prev;
        const next = new Set(prev);
        next.delete(questionId);
        return next;
      });
      setConfirmDeleteId(null);
      if (onDeleted) {
        await onDeleted(questionId);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete duplicate question.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleBulkDeleteDuplicates = async (mode: 'selected' | 'all') => {
    const targetIds =
      mode === 'all'
        ? allDuplicateIds
        : allDuplicateIds.filter((id) => selectedDupIds.has(id));
    if (targetIds.length === 0) return;
    setBulkDeleting(true);
    try {
      await adminBulkDeleteQuestionsData(idToken, { ids: targetIds });
      const targetSet = new Set(targetIds);
      setPairs((prev) =>
        prev.filter((p) => !targetSet.has(p.questionAId) && !targetSet.has(p.questionBId)),
      );
      setSelectedDupIds(new Set());
      setConfirmBulkMode(null);
      if (onBulkDeleted) {
        await onBulkDeleted(targetIds.length);
      } else if (onDeleted) {
        await onDeleted(targetIds[0]);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete selected duplicate questions.');
    } finally {
      setBulkDeleting(false);
    }
  };

  const renderDeleteControl = (questionId: string, label: string) => {
    const isConfirming = confirmDeleteId === questionId;
    const isDeleting = deletingId === questionId;
    if (isConfirming) {
      return (
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={isDeleting}
            onClick={() => void handleDeleteDuplicate(questionId)}
            className="inline-flex items-center gap-1 rounded bg-red-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" aria-hidden="true" />
            {isDeleting ? 'Deleting...' : 'Confirm'}
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={() => setConfirmDeleteId(null)}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      );
    }
    return (
      <button
        type="button"
        disabled={deletingId !== null}
        aria-label={`Delete ${label} (${questionId})`}
        onClick={() => setConfirmDeleteId(questionId)}
        className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer shrink-0"
      >
        <Trash2 className="w-3 h-3" aria-hidden="true" />
        Delete
      </button>
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700" aria-hidden="true" />
            Duplicate &amp; Similarity Review ({pairs.length})
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Review flagged pairs side by side and delete whichever duplicate copy you do not need.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Filter duplicates by subject"
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadPairs(filterSubject)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Rescan
          </button>
        </div>
      </div>

      {pairs.length > 0 && !loading && (
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={handleToggleSelectAll}
              className="rounded border-slate-300"
            />
            Select All Duplicates ({selectedCount}/{allDuplicateIds.length})
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {confirmBulkMode ? (
              <>
                <button
                  type="button"
                  disabled={bulkDeleting}
                  onClick={() => void handleBulkDeleteDuplicates(confirmBulkMode)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {bulkDeleting
                    ? 'Deleting...'
                    : confirmBulkMode === 'all'
                      ? `Confirm Delete All (${allDuplicateIds.length})`
                      : `Confirm Delete Selected (${selectedCount})`}
                </button>
                <button
                  type="button"
                  disabled={bulkDeleting}
                  onClick={() => setConfirmBulkMode(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={selectedCount === 0 || bulkDeleting || deletingId !== null}
                  onClick={() => setConfirmBulkMode('selected')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Delete Selected ({selectedCount})
                </button>
                <button
                  type="button"
                  disabled={allDuplicateIds.length === 0 || bulkDeleting || deletingId !== null}
                  onClick={() => setConfirmBulkMode('all')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Delete All Duplicates ({allDuplicateIds.length})
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500">Scanning question bank...</div>
      ) : pairs.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-600">
          No duplicate or highly similar question pairs detected in this view.
        </div>
      ) : (
        <div className="divide-y divide-slate-200 max-h-[520px] overflow-y-auto">
          {pairs.map((pair, idx) => {
            const qA = qById.get(pair.questionAId);
            const qB = qById.get(pair.questionBId);
            const isDupSelected = selectedDupIds.has(pair.questionBId);
            const canSelectDup = allDuplicateIds.includes(pair.questionBId);
            return (
              <div
                key={`${pair.questionAId}-${pair.questionBId}-${idx}`}
                className={`p-4 space-y-3 ${isDupSelected ? 'bg-red-50/40' : ''}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5">
                    {canSelectDup && (
                      <input
                        type="checkbox"
                        checked={isDupSelected}
                        onChange={() => handleToggleSelectDup(pair.questionBId)}
                        aria-label={`Select duplicate question ${pair.questionBId}`}
                        className="rounded border-slate-300"
                      />
                    )}
                    <span className="font-semibold text-amber-900">
                      {pair.reason.replace(/_/g, ' ').toUpperCase()} · Similarity{' '}
                      <span className="font-mono-tabular">{Math.round(pair.similarity * 100)}%</span>
                    </span>
                  </div>
                  <span className="font-mono-tabular text-slate-500">
                    {pair.subjectId.toUpperCase()} · {pair.questionAId} ↔ {pair.questionBId}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/30 p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-mono-tabular text-emerald-900 font-semibold">
                        Keep (A) · {pair.questionAId} ({qA?.status ?? pair.questionAStatus})
                      </p>
                      {renderDeleteControl(pair.questionAId, 'Question A')}
                    </div>
                    <p className="text-slate-900">{pair.questionAText}</p>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50/30 p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-mono-tabular text-amber-900 font-semibold">
                        Duplicate (B) · {pair.questionBId} ({qB?.status ?? pair.questionBStatus})
                      </p>
                      {renderDeleteControl(pair.questionBId, 'Question B')}
                    </div>
                    <p className="text-slate-900">{pair.questionBText}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface ReferenceBooksPanelProps {
  idToken: string;
  initialBooks?: ReferenceBook[];
  subjects: Subject[];
  onUpdated: (message: string) => Promise<void>;
  onError: (message: string) => void;
}

const MAX_CHUNK_BYTES = 500 * 1024;

export const ReferenceBooksPanel: React.FC<ReferenceBooksPanelProps> = ({
  idToken,
  initialBooks = [],
  subjects,
  onUpdated,
  onError,
}) => {
  const [books, setBooks] = useState<ReferenceBook[]>(initialBooks);
  const [selectedBookId, setSelectedBookId] = useState<string>(initialBooks[0]?.id || '');
  const [showAddBook, setShowAddBook] = useState(initialBooks.length === 0);
  const [newBookTitle, setNewBookTitle] = useState('');
  const [newBookAuthor, setNewBookAuthor] = useState('');
  const [newBookSession, setNewBookSession] = useState('2026/2027');
  const [newBookNotes, setNewBookNotes] = useState('');
  const [creatingBook, setCreatingBook] = useState(false);

  const [label, setLabel] = useState('');
  const [chapter, setChapter] = useState('');
  const [pageRange, setPageRange] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [extractingFile, setExtractingFile] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const [fileNotice, setFileNotice] = useState<string | null>(null);

  const loadBooks = async () => {
    try {
      const fetched = await adminFetchReferenceBooksData(idToken);
      setBooks(fetched);
      setSelectedBookId((prev) => (fetched.some((b) => b.id === prev) ? prev : fetched[0]?.id || ''));
      if (fetched.length === 0) setShowAddBook(true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load reference books.');
    }
  };

  useEffect(() => {
    void loadBooks();
  }, [idToken]);

  const selectedBook = books.find((b) => b.id === selectedBookId) || books[0] || null;

  const handleCreateBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBookTitle.trim() || !newBookAuthor.trim()) {
      onError('Please enter both a book title and author name.');
      return;
    }
    setCreatingBook(true);
    try {
      const res = await adminCreateReferenceBookData(idToken, {
        title: newBookTitle.trim(),
        author: newBookAuthor.trim(),
        subjectId: 'eng',
        academicSession: newBookSession.trim() || '2026/2027',
        notes: newBookNotes.trim() || undefined,
      });
      setBooks((prev) => [...prev, res.book]);
      setSelectedBookId(res.book.id);
      setNewBookTitle('');
      setNewBookAuthor('');
      setNewBookNotes('');
      setShowAddBook(false);
      await onUpdated(`Added reference book "${res.book.title}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to add reference book.');
    } finally {
      setCreatingBook(false);
    }
  };

  const handleDeleteBook = async (book: ReferenceBook) => {
    setSaving(true);
    try {
      await adminDeleteReferenceBookData(idToken, book.id);
      setBooks((prev) => {
        const next = prev.filter((b) => b.id !== book.id);
        setSelectedBookId((curr) => (curr === book.id ? next[0]?.id || '' : curr));
        if (next.length === 0) setShowAddBook(true);
        return next;
      });
      await onUpdated(`Removed reference book "${book.title}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to remove reference book.');
    } finally {
      setSaving(false);
    }
  };

  const MAX_DOC_BYTES = 50 * 1024 * 1024;

  const processUploadedFile = async (file: File) => {
    setFileNotice(null);

    const isLegacyDoc = /\.doc$/i.test(file.name) && !/\.docx$/i.test(file.name);
    if (isLegacyDoc) {
      onError(
        'Legacy binary DOC files cannot be extracted directly. Please re-save as DOCX, or paste the text directly.',
      );
      return;
    }

    const isDocx =
      file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      /\.docx$/i.test(file.name);
    if (!isDocx) {
      onError(
        'Only DOCX files (up to 50 MB) are allowed for upload. You can also paste your reading passage directly below.',
      );
      return;
    }

    if (file.size > MAX_DOC_BYTES) {
      onError('DOCX file exceeds the 50 MB maximum upload size.');
      return;
    }

    setExtractingFile(true);
    try {
      const extracted = await adminExtractDocxTextData(idToken, file);
      setContent(extracted.text);
      if (!label.trim()) {
        setLabel(file.name.replace(/\.docx$/i, ''));
      }
      setFileNotice(
        extracted.truncated
          ? 'Extracted text from Word document (DOCX). Text was trimmed to fit the 500 KB excerpt limit—review below before saving.'
          : 'Extracted text from Word document (DOCX). Review below and save when ready.',
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to extract text from Word document.');
    } finally {
      setExtractingFile(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processUploadedFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragActive(false);
    if (extractingFile) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processUploadedFile(file);
    }
  };

  const handleAddChunk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBook) return;
    if (!content.trim() || !label.trim()) {
      onError('Please enter both an excerpt label and text content.');
      return;
    }
    if (new Blob([content]).size > MAX_CHUNK_BYTES) {
      onError('Excerpt content exceeds the 500 KB limit.');
      return;
    }
    setSaving(true);
    try {
      const res = await adminAddReferenceChunkData(idToken, selectedBook.id, {
        label: label.trim(),
        chapter: chapter.trim() || undefined,
        pageRange: pageRange.trim() || undefined,
        content: content.trim(),
        subjectIdCheck: selectedBook.subjectId,
      });
      setBooks((prev) => prev.map((b) => (b.id === res.book.id ? res.book : b)));
      setLabel('');
      setChapter('');
      setPageRange('');
      setContent('');
      setFileNotice(null);
      await onUpdated(`Saved reference excerpt to "${res.book.title}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to upload reference excerpt.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteChunk = async (bookId: string, chunkId: string) => {
    setSaving(true);
    try {
      const res = await adminDeleteReferenceChunkData(idToken, bookId, chunkId);
      setBooks((prev) => prev.map((b) => (b.id === res.book.id ? res.book : b)));
      await onUpdated('Removed reference excerpt.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to remove excerpt.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-emerald-800" aria-hidden="true" />
              Reference Books &amp; Texts
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Dedicated to <strong>Use of English (ENG)</strong> reading comprehension. Register a
              book, then upload an authorized DOCX file (up to 50 MB)—or paste the passage directly
              (up to 500 KB of extracted text per excerpt).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddBook((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {showAddBook ? 'Close' : 'Add Book'}
          </button>
        </div>

        {showAddBook && (
          <form
            onSubmit={(e) => void handleCreateBook(e)}
            className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2.5"
          >
            <p className="text-xs font-bold text-emerald-900">Register New Reference Book</p>
            <input
              type="text"
              required
              maxLength={180}
              value={newBookTitle}
              onChange={(e) => setNewBookTitle(e.target.value)}
              placeholder="Book title"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              required
              maxLength={120}
              value={newBookAuthor}
              onChange={(e) => setNewBookAuthor(e.target.value)}
              placeholder="Author name"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div
                aria-label="Course locked to Use of English"
                className="rounded-lg border border-emerald-300 bg-emerald-100/70 px-3 py-1.5 text-xs font-semibold text-emerald-950 flex items-center justify-between gap-2"
              >
                <span>Use of English (ENG)</span>
                <span className="text-[10px] uppercase tracking-wide text-emerald-800">Locked</span>
              </div>
              <input
                type="text"
                maxLength={30}
                value={newBookSession}
                onChange={(e) => setNewBookSession(e.target.value)}
                placeholder="Session (e.g., 2026/2027)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>
            <input
              type="text"
              maxLength={400}
              value={newBookNotes}
              onChange={(e) => setNewBookNotes(e.target.value)}
              placeholder="Optional description or notes"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
            <button
              type="submit"
              disabled={creatingBook}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              {creatingBook ? 'Adding Book...' : 'Save Reference Book'}
            </button>
          </form>
        )}

        {books.length > 0 && (
          <div className="space-y-2.5">
            {books.map((book) => {
              const subName =
                subjects.find((s) => s.id === book.subjectId)?.name ?? 'Use of English';
              const isSelected = selectedBook?.id === book.id;
              return (
                <div
                  key={book.id}
                  className={`rounded-lg border p-3.5 transition-colors ${
                    isSelected
                      ? 'border-emerald-700 bg-emerald-50/50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedBookId(book.id)}
                      className="flex-1 text-left space-y-0.5 cursor-pointer"
                    >
                      <p className="text-sm font-bold text-slate-900">{book.title}</p>
                      <p className="text-xs text-slate-600">by {book.author}</p>
                      <p className="text-[11px] font-semibold text-emerald-800">
                        {subName} · {book.chunks.length} excerpt(s)
                      </p>
                    </button>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <span
                        className={`text-[11px] font-semibold uppercase px-2 py-0.5 rounded border ${
                          book.status === 'ready'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-amber-200 bg-amber-50 text-amber-800'
                        }`}
                      >
                        {book.status === 'ready' ? 'Ready' : 'Awaiting Upload'}
                      </span>
                      <button
                        type="button"
                        disabled={saving}
                        aria-label={`Remove ${book.title}`}
                        onClick={() => void handleDeleteBook(book)}
                        className="text-slate-400 hover:text-red-700 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="border-b border-slate-200 pb-3">
          <p className="text-xs font-semibold text-emerald-800 uppercase tracking-wide">
            Upload or Paste Excerpt
          </p>
          <h4 className="text-base font-bold text-slate-900">
            {selectedBook ? selectedBook.title : 'Use of English (ENG) Reading Passage'}
          </h4>
          <p className="text-xs text-slate-600">
            Upload an authorized document below or paste verified text directly for AI reading
            comprehension drafting (up to 500 KB per excerpt).
          </p>
        </div>

        <form onSubmit={handleAddChunk} className="space-y-3.5">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              if (!extractingFile) setIsDragActive(true);
            }}
            onDragLeave={() => setIsDragActive(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors cursor-pointer ${
              isDragActive
                ? 'border-emerald-700 bg-emerald-50/70'
                : 'border-slate-300 bg-slate-50/80 hover:border-emerald-600 hover:bg-emerald-50/30'
            } ${extractingFile ? 'opacity-60 pointer-events-none' : ''}`}
          >
            <Upload className="w-5 h-5 text-emerald-800" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-900">
              {extractingFile
                ? 'Extracting text from your DOCX document...'
                : 'Drop a DOCX file here, or click to upload'}
            </span>
            <span className="text-[11px] text-slate-500">
              DOCX files only (up to 50 MB)
            </span>
            <input
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              disabled={extractingFile}
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
          </label>

          {fileNotice && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
            >
              {fileNotice}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Excerpt label (e.g., Chapter 1)"
              className="sm:col-span-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={chapter}
              onChange={(e) => setChapter(e.target.value)}
              placeholder="Section / Chapter tag (optional)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={pageRange}
              onChange={(e) => setPageRange(e.target.value)}
              placeholder="Page range (e.g., 12–15)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="reference-excerpt-text"
                className="text-xs font-semibold text-slate-700"
              >
                Or paste reading passage text
              </label>
              <span className="text-[11px] font-mono-tabular text-slate-500">
                {Math.ceil(new Blob([content]).size / 1024)} KB / 500 KB max
              </span>
            </div>
            <textarea
              id="reference-excerpt-text"
              rows={6}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Paste your authorized Use of English reading passage here, or upload a DOCX file above..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={!selectedBook || saving || extractingFile}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              {saving ? 'Saving Excerpt...' : 'Save Reference Excerpt'}
            </button>
            {!selectedBook && (
              <span className="text-xs text-slate-500">
                Save a Use of English book on the left to attach this excerpt.
              </span>
            )}
          </div>
        </form>

        {selectedBook && (
          <div className="border-t border-slate-200 pt-4 space-y-2.5">
            <h5 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              Uploaded Excerpts ({selectedBook.chunks.length})
            </h5>
            {selectedBook.chunks.length === 0 ? (
              <p className="text-xs text-slate-500">
                No excerpts saved for this book yet. Upload a document or paste text above.
              </p>
            ) : (
              <div className="space-y-2 max-h-[260px] overflow-y-auto">
                {selectedBook.chunks.map((chunk) => (
                  <div
                    key={chunk.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-bold text-slate-900">
                        {chunk.label}
                        {chunk.chapter ? ` · ${chunk.chapter}` : ''}
                        {chunk.pageRange ? ` · pp. ${chunk.pageRange}` : ''}
                      </p>
                      <p className="text-xs text-slate-600 line-clamp-2">{chunk.content}</p>
                      <p className="text-[11px] font-mono-tabular text-slate-500">
                        {Math.max(1, Math.ceil(chunk.content.length / 1024))} KB
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      aria-label={`Remove excerpt ${chunk.label}`}
                      onClick={() => void handleDeleteChunk(selectedBook.id, chunk.id)}
                      className="text-red-700 hover:text-red-900 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface AiQuestionGeneratorPanelProps {
  idToken: string;
  subjects: Subject[];
  topics: Topic[];
  initialBooks?: ReferenceBook[];
  onGenerated: (message: string) => Promise<void>;
  onError: (message: string) => void;
}

export const AiQuestionGeneratorPanel: React.FC<AiQuestionGeneratorPanelProps> = ({
  idToken,
  subjects,
  topics,
  initialBooks = [],
  onGenerated,
  onError,
}) => {
  const [books, setBooks] = useState<ReferenceBook[]>(initialBooks);
  const [subjectId, setSubjectId] = useState('eng');
  const [topicId, setTopicId] = useState('');
  const [subtopic, setSubtopic] = useState('');
  const [difficulty, setDifficulty] = useState<QuestionDifficulty>('medium');
  const [questionStyle, setQuestionStyle] = useState<
    'standard_utme' | 'comprehension' | 'application' | 'conceptual'
  >('standard_utme');
  const [count, setCount] = useState(3);
  const [referenceBookId, setReferenceBookId] = useState('');
  const [referenceChunkId, setReferenceChunkId] = useState('');
  const [customGuidance, setCustomGuidance] = useState('');
  const [generating, setGenerating] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [lastResult, setLastResult] = useState<{
    generatedCount: number;
    questions: QuestionFull[];
    duplicateWarnings: DuplicatePair[];
    usedReferenceChunk: boolean;
  } | null>(null);

  useEffect(() => {
    void adminFetchReferenceBooksData(idToken)
      .then((fetched) => {
        setBooks(fetched);
      })
      .catch(() => undefined);
  }, [idToken]);

  const subjectTopics = useMemo(
    () => topics.filter((t) => t.subjectId === subjectId),
    [topics, subjectId],
  );

  useEffect(() => {
    if (!subjectTopics.some((t) => t.id === topicId)) {
      setTopicId(subjectTopics[0]?.id ?? '');
    }
  }, [subjectId, subjectTopics, topicId]);

  const matchingBooks = useMemo(
    () => books.filter((b) => b.subjectId === subjectId),
    [books, subjectId],
  );

  const selectedBook = matchingBooks.find((b) => b.id === referenceBookId) || null;
  const availableSubtopics = subjectTopics.find((t) => t.id === topicId)?.subtopics ?? [];

  useEffect(() => {
    if (referenceBookId && !matchingBooks.some((b) => b.id === referenceBookId)) {
      setReferenceBookId('');
      setReferenceChunkId('');
    }
  }, [subjectId, matchingBooks, referenceBookId]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner('');
    setLastResult(null);
    if (!topicId) {
      setErrorBanner('Please select or create a topic for this subject first.');
      return;
    }
    setGenerating(true);
    try {
      const res = await adminGenerateAiDraftsData(idToken, {
        subjectId,
        topicId,
        subtopic: subtopic.trim() || undefined,
        difficulty,
        count: Math.max(1, Math.min(100, Math.round(Number(count) || 1))),
        questionStyle,
        referenceBookId: referenceBookId || undefined,
        referenceChunkId: referenceChunkId || undefined,
        customGuidance: customGuidance.trim() || undefined,
      });
      setLastResult(res);
      await onGenerated(
        `Generated ${res.generatedCount} AI draft question(s). They are saved as DRAFT and require Validation & Approval before publishing.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate AI draft questions.';
      setErrorBanner(msg);
      onError(msg);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
      <div className="space-y-1">
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-800" aria-hidden="true" />
          AI-Assisted Draft Question Generator
        </h3>
        <p className="text-xs text-slate-600">
          Generated items save strictly as <strong>DRAFT</strong> and must pass Validation →
          Approval → Published review before appearing in student mock exams.
        </p>
      </div>

      {errorBanner && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
        >
          {errorBanner}
        </div>
      )}

      <form onSubmit={handleGenerate} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Topic</label>
            <select
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              {subjectTopics.length === 0 ? (
                <option value="">No topics yet</option>
              ) : (
                subjectTopics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Subtopic (Optional)
            </label>
            <input
              type="text"
              list="ai-subtopics-list"
              value={subtopic}
              onChange={(e) => setSubtopic(e.target.value)}
              placeholder="e.g., Concord, Enzymes..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <datalist id="ai-subtopics-list">
              {availableSubtopics.map((st) => (
                <option key={st} value={st} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Count (1–100 Drafts)
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-tabular"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as QuestionDifficulty)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium (UTME Standard)</option>
              <option value="hard">Hard</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Question Style</label>
            <select
              value={questionStyle}
              onChange={(e) =>
                setQuestionStyle(
                  e.target.value as 'standard_utme' | 'comprehension' | 'application' | 'conceptual',
                )
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="standard_utme">Standard UTME</option>
              <option value="comprehension">Comprehension</option>
              <option value="application">Application</option>
              <option value="conceptual">Conceptual</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reference Book (Locked to Subject)
            </label>
            <select
              value={referenceBookId}
              onChange={(e) => {
                setReferenceBookId(e.target.value);
                setReferenceChunkId('');
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="">None (Syllabus-based)</option>
              {matchingBooks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title} ({b.chunks.length} excerpts)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Uploaded Excerpt
            </label>
            <select
              disabled={!selectedBook || selectedBook.chunks.length === 0}
              value={referenceChunkId}
              onChange={(e) => setReferenceChunkId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:opacity-50"
            >
              <option value="">
                {selectedBook && selectedBook.chunks.length === 0
                  ? 'No excerpts uploaded yet'
                  : 'Select excerpt...'}
              </option>
              {(selectedBook?.chunks ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                  {c.chapter ? ` (${c.chapter})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Additional Drafting Guidance (Optional)
          </label>
          <input
            type="text"
            value={customGuidance}
            onChange={(e) => setCustomGuidance(e.target.value)}
            placeholder="Focus on Nigerian context, avoid ambiguous distractors, include concise explanations..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </div>

        <button
          type="submit"
          disabled={generating || !topicId}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          {generating
            ? count > 10
              ? `Generating ${Math.min(100, Math.round(count))} Drafts in Batches...`
              : 'Generating Draft Questions...'
            : 'Generate Draft Questions'}
        </button>
      </form>

      {lastResult && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-4 space-y-2.5">
          <p className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
            <Check className="w-4 h-4" aria-hidden="true" />
            Saved {lastResult.generatedCount} draft question(s)
            {lastResult.usedReferenceChunk ? ' grounded in uploaded excerpt.' : '.'}
          </p>
          {lastResult.duplicateWarnings.length > 0 && (
            <p className="text-xs text-amber-900">
              Similarity notice: {lastResult.duplicateWarnings.length} potential overlap(s) flagged
              for review in the Duplicates panel.
            </p>
          )}
          <div className="space-y-1.5">
            {lastResult.questions.map((q) => (
              <p key={q.id} className="text-xs text-slate-800 bg-white border border-emerald-100 rounded px-3 py-2">
                <span className="font-mono-tabular font-semibold text-emerald-800">DRAFT</span> ·{' '}
                {q.stem}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
