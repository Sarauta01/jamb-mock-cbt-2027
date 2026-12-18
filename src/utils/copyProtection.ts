import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

export interface CopyShortcutEventLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey?: boolean;
  targetTagName?: string;
}

const BLOCKED_CTRL_KEYS = new Set(['c', 'x', 'a', 's', 'u', 'p']);
const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * Determines whether a keyboard event is a blocked copy/export/print shortcut
 * while keeping single-key CBT exam shortcuts (A/B/C/D/F) and form inputs unaffected.
 */
export function isBlockedCopyShortcut(event: CopyShortcutEventLike): boolean {
  const tag = event.targetTagName?.toUpperCase() ?? '';
  if (EDITABLE_TAGS.has(tag)) {
    return false;
  }

  if (event.altKey) {
    return false;
  }

  if (event.ctrlKey || event.metaKey) {
    return BLOCKED_CTRL_KEYS.has(event.key.toLowerCase());
  }

  return false;
}

export function clearActiveTextSelection(): void {
  if (typeof window === 'undefined') return;
  try {
    window.getSelection()?.removeAllRanges();
  } catch {
    // Ignore browser selection errors
  }
}

export function useQuestionCopyGuard(active: boolean) {
  const [notice, setNotice] = useState<string>('');
  const timerRef = useRef<number | null>(null);

  const triggerNotice = useCallback(() => {
    setNotice('Question copying is disabled to protect exam content.');
    if (typeof window === 'undefined') return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setNotice('');
      timerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    if (!active) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        isBlockedCopyShortcut({
          key: e.key,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
          targetTagName: target?.tagName,
        })
      ) {
        e.preventDefault();
        e.stopPropagation();
        clearActiveTextSelection();
        triggerNotice();
      }
    };

    const handleCopy = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && EDITABLE_TAGS.has(target.tagName)) return;
      e.preventDefault();
      clearActiveTextSelection();
      triggerNotice();
    };

    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('copy', handleCopy, true);
    document.addEventListener('cut', handleCopy, true);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('copy', handleCopy, true);
      document.removeEventListener('cut', handleCopy, true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [active, triggerNotice]);

  const guardProps = {
    onCopy: (e: React.ClipboardEvent) => {
      e.preventDefault();
      clearActiveTextSelection();
      triggerNotice();
    },
    onCut: (e: React.ClipboardEvent) => {
      e.preventDefault();
      clearActiveTextSelection();
      triggerNotice();
    },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      triggerNotice();
    },
    onDragStart: (e: React.DragEvent) => {
      e.preventDefault();
    },
  };

  return { notice, guardProps };
}
