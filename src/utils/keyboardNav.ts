import type { OptionLetter } from '../types/cbt.ts';

export type CbtKeyboardAction =
  | { type: 'select_option'; option: OptionLetter }
  | { type: 'next_question' }
  | { type: 'previous_question' }
  | { type: 'toggle_flag' }
  | { type: 'open_submit_confirm' }
  | { type: 'confirm_submit' }
  | { type: 'cancel_submit' }
  | { type: 'none' };

export interface CbtKeyboardEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
  targetTagName?: string | null;
  isContentEditable?: boolean;
  isInsideUnrelatedDialog?: boolean;
}

export interface CbtKeyboardContext {
  isConfirmModalOpen: boolean;
  isMobileGridOpen: boolean;
  isSubmitting: boolean;
  hasCurrentQuestion: boolean;
  isScreenLocked?: boolean;
}

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const NONE: CbtKeyboardAction = { type: 'none' };

/**
 * Pure resolver for desktop/laptop CBT keyboard navigation shortcuts.
 * Supports uppercase & lowercase input while guarding against modifier chords,
 * auto-repeat, editable fields, unrelated dialogs, screen locks, and mid-submission locks.
 */
export function resolveCbtKeyboardAction(
  event: CbtKeyboardEventLike,
  ctx: CbtKeyboardContext,
): CbtKeyboardAction {
  if (!event.key) return NONE;

  // Never hijack browser/OS shortcut chords (Ctrl+R, Cmd+S, Ctrl+A, Alt+N, etc.)
  if (event.ctrlKey || event.metaKey || event.altKey) return NONE;

  // Prevent holding down a key from firing duplicate selections, skips, or submissions
  if (event.repeat) return NONE;

  // Never fire shortcuts while the user is typing in an editable element
  const tag = (event.targetTagName || '').toUpperCase();
  if (EDITABLE_TAGS.has(tag) || event.isContentEditable) return NONE;

  // Block all keyboard shortcuts while split-screen/focus guard overlay is active
  if (ctx.isScreenLocked) return NONE;

  // Block all keyboard shortcuts while final submission is in flight
  if (ctx.isSubmitting) return NONE;

  // Never leak shortcuts behind unrelated dialogs (e.g. mobile question grid or external modal)
  if (ctx.isMobileGridOpen || event.isInsideUnrelatedDialog) return NONE;

  const upper = event.key.toUpperCase();

  // When submission confirmation dialog is open, ONLY Y and R operate.
  if (ctx.isConfirmModalOpen) {
    if (upper === 'Y') return { type: 'confirm_submit' };
    if (upper === 'R') return { type: 'cancel_submit' };
    return NONE;
  }

  // Normal examination mode shortcuts (Y and R intentionally inactive here)
  if (upper === 'A' || upper === 'B' || upper === 'C' || upper === 'D') {
    return ctx.hasCurrentQuestion ? { type: 'select_option', option: upper } : NONE;
  }

  if (upper === 'N' || event.key === 'ArrowRight') {
    return { type: 'next_question' };
  }

  if (upper === 'P' || event.key === 'ArrowLeft') {
    return { type: 'previous_question' };
  }

  if (upper === 'F') {
    return ctx.hasCurrentQuestion ? { type: 'toggle_flag' } : NONE;
  }

  if (upper === 'S') {
    return { type: 'open_submit_confirm' };
  }

  return NONE;
}

/**
 * Clamp question navigation index safely within [0, totalQuestions - 1].
 */
export function stepQuestionIndex(
  currentIndex: number,
  direction: 'next' | 'previous',
  totalQuestions: number,
): number {
  if (totalQuestions <= 0) return 0;
  const maxIndex = totalQuestions - 1;
  if (direction === 'next') {
    return Math.min(maxIndex, Math.max(0, currentIndex + 1));
  }
  return Math.max(0, Math.min(maxIndex, currentIndex - 1));
}
