import { useCallback, useEffect, useRef, useState } from 'react';

export type ScreenGuardReason = 'none' | 'split_screen' | 'app_hidden' | 'window_unfocused';

export interface ScreenGuardMetrics {
  innerWidth: number;
  innerHeight: number;
  outerWidth: number;
  outerHeight: number;
  screenAvailWidth: number;
  screenAvailHeight: number;
  baselineWidth: number;
  baselineHeight: number;
  isEmbedded: boolean;
  isFullscreen: boolean;
  isDocumentHidden: boolean;
  hasWindowFocus: boolean;
  isEditableFocused: boolean;
}

export interface ScreenGuardEvaluation {
  blocked: boolean;
  reason: ScreenGuardReason;
  title: string;
  message: string;
  widthRatio: number;
  heightRatio: number;
}

const ALLOWED: Omit<ScreenGuardEvaluation, 'widthRatio' | 'heightRatio'> = {
  blocked: false,
  reason: 'none',
  title: '',
  message: '',
};

/**
 * Pure evaluator that detects split-screen, side-by-side snap, pop-up windows,
 * tab switching, and focus loss across Windows desktop and Android mobile browsers.
 *
 * Note: Web browsers cannot disable OS-level split-screen controls directly, so this
 * guard obscures exam content and blocks interaction whenever split-screen is detected.
 */
export function evaluateSplitScreenState(metrics: ScreenGuardMetrics): ScreenGuardEvaluation {
  const safeInnerW = Math.max(1, metrics.innerWidth);
  const safeInnerH = Math.max(1, metrics.innerHeight);
  const isCompactDevice =
    metrics.screenAvailWidth > 0 &&
    metrics.screenAvailHeight > 0 &&
    Math.min(metrics.screenAvailWidth, metrics.screenAvailHeight) <= 900;

  const effectiveW = isCompactDevice
    ? safeInnerW
    : metrics.outerWidth > 0
    ? metrics.outerWidth
    : safeInnerW;
  const effectiveH = isCompactDevice
    ? safeInnerH
    : metrics.outerHeight > 0
    ? metrics.outerHeight
    : safeInnerH;

  const widthRatio =
    metrics.screenAvailWidth > 0 ? effectiveW / metrics.screenAvailWidth : 1;
  const heightRatio =
    metrics.screenAvailHeight > 0 ? effectiveH / metrics.screenAvailHeight : 1;

  // 1. Tab switched or app minimized / backgrounded
  if (metrics.isDocumentHidden) {
    return {
      blocked: true,
      reason: 'app_hidden',
      title: 'Examination Window Hidden',
      message:
        'You switched away from the exam screen. Return directly to this window to resume—your timer is still running.',
      widthRatio,
      heightRatio,
    };
  }

  // Never trigger resize locks when a soft keyboard opens for an editable input
  if (metrics.isEditableFocused) {
    return { ...ALLOWED, widthRatio, heightRatio };
  }

  // 2. Session baseline shrink check (works on Windows, Android, and embedded preview iframes)
  const hasBaseline = metrics.baselineWidth >= 300 && metrics.baselineHeight >= 300;
  const baselineShrankWidth = hasBaseline && safeInnerW < metrics.baselineWidth * 0.78;
  const baselineShrankHeight = hasBaseline && safeInnerH < metrics.baselineHeight * 0.74;

  // 3. Absolute screen ratio check (top-level non-fullscreen windows)
  let ratioBlocked = false;
  if (
    !metrics.isEmbedded &&
    !metrics.isFullscreen &&
    metrics.screenAvailWidth >= 320 &&
    metrics.screenAvailHeight >= 320
  ) {
    if (isCompactDevice) {
      // Android / phone portrait or landscape split-screen / floating window
      // (Generous height threshold preserves room for Chrome URL + navigation bars)
      ratioBlocked = widthRatio < 0.76 || heightRatio < 0.68;
    } else {
      // Windows / desktop Snap side-by-side, narrow split, or top/bottom split
      const narrowSplit = widthRatio < 0.72 && effectiveW < 1200;
      const severeWidthSplit = widthRatio < 0.52;
      const heightSplit = heightRatio < 0.68;
      ratioBlocked = narrowSplit || severeWidthSplit || heightSplit;
    }
  }

  if (baselineShrankWidth || baselineShrankHeight || ratioBlocked) {
    return {
      blocked: true,
      reason: 'split_screen',
      title: 'Split-Screen Mode Blocked',
      message:
        'Split-screen, side-by-side, or resized floating windows are not allowed during this examination. On Windows, maximize your browser window; on Android, exit split-screen or pop-up view (or tap Enter Fullscreen below).',
      widthRatio,
      heightRatio,
    };
  }

  // 4. Focus loss (e.g. tapping a second window on Windows or Android)
  // Skip inside embedded preview frames to avoid false locks when clicking outside the frame.
  if (!metrics.isEmbedded && !metrics.hasWindowFocus) {
    return {
      blocked: true,
      reason: 'window_unfocused',
      title: 'Return to Examination Window',
      message:
        'The exam window lost focus. Click or tap inside this screen to resume—your timer is still running.',
      widthRatio,
      heightRatio,
    };
  }

  return { ...ALLOWED, widthRatio, heightRatio };
}

function isEditableElementActive(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName?.toUpperCase() ?? '';
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
}

function readIsEmbedded(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function readScreenOrientationKey(): 'portrait' | 'landscape' {
  if (typeof window === 'undefined') return 'landscape';
  const type = window.screen?.orientation?.type;
  if (type) {
    return type.startsWith('portrait') ? 'portrait' : 'landscape';
  }
  const sw = window.screen?.availWidth || window.innerWidth || 1280;
  const sh = window.screen?.availHeight || window.innerHeight || 720;
  return sh >= sw ? 'portrait' : 'landscape';
}

function readViewportSize(): { width: number; height: number } {
  if (typeof window === 'undefined') return { width: 1280, height: 720 };
  return {
    width: window.innerWidth || document.documentElement.clientWidth || 1280,
    height: window.innerHeight || document.documentElement.clientHeight || 720,
  };
}

export function useExamScreenGuard(active: boolean) {
  const baselineRef = useRef<{
    orientation: 'portrait' | 'landscape';
    width: number;
    height: number;
  }>({
    orientation: readScreenOrientationKey(),
    ...readViewportSize(),
  });

  const isEmbeddedRef = useRef<boolean>(readIsEmbedded());
  const canFullscreen =
    typeof document !== 'undefined' &&
    typeof document.documentElement?.requestFullscreen === 'function' &&
    Boolean(document.fullscreenEnabled);

  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false,
  );

  const compute = useCallback((): ScreenGuardEvaluation => {
    if (!active || typeof window === 'undefined' || typeof document === 'undefined') {
      return { ...ALLOWED, widthRatio: 1, heightRatio: 1 };
    }

    const { width, height } = readViewportSize();
    const orientation = readScreenOrientationKey();

    // Reset baseline ONLY on true physical screen rotation (not narrow desktop Snap!)
    if (baselineRef.current.orientation !== orientation) {
      baselineRef.current = { orientation, width, height };
    } else {
      if (width > baselineRef.current.width) baselineRef.current.width = width;
      if (height > baselineRef.current.height) baselineRef.current.height = height;
    }

    return evaluateSplitScreenState({
      innerWidth: width,
      innerHeight: height,
      outerWidth: window.outerWidth || 0,
      outerHeight: window.outerHeight || 0,
      screenAvailWidth: window.screen?.availWidth || 0,
      screenAvailHeight: window.screen?.availHeight || 0,
      baselineWidth: baselineRef.current.width,
      baselineHeight: baselineRef.current.height,
      isEmbedded: isEmbeddedRef.current,
      isFullscreen: Boolean(document.fullscreenElement),
      isDocumentHidden: Boolean(document.hidden),
      hasWindowFocus: typeof document.hasFocus === 'function' ? document.hasFocus() : true,
      isEditableFocused: isEditableElementActive(),
    });
  }, [active]);

  const [guard, setGuard] = useState<ScreenGuardEvaluation>(() => compute());

  const recheck = useCallback(() => {
    setIsFullscreen(typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false);
    setGuard(compute());
  }, [compute]);

  const enterFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return;
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement && typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen({ navigationUI: 'hide' });
      }
    } catch {
      // Fullscreen may be blocked by browser policy or embedded iframe permissions
    } finally {
      recheck();
    }
  }, [recheck]);

  const exitFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return;
    try {
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore exit errors
    } finally {
      recheck();
    }
  }, [recheck]);

  useEffect(() => {
    if (!active) return;

    const handleChange = () => {
      recheck();
    };

    const handleOrientation = () => {
      window.setTimeout(() => {
        baselineRef.current = {
          orientation: readScreenOrientationKey(),
          ...readViewportSize(),
        };
        recheck();
      }, 200);
    };

    recheck();

    window.addEventListener('resize', handleChange);
    window.addEventListener('orientationchange', handleOrientation);
    window.addEventListener('focus', handleChange);
    window.addEventListener('blur', handleChange);
    document.addEventListener('visibilitychange', handleChange);
    document.addEventListener('fullscreenchange', handleChange);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', handleChange);

    return () => {
      window.removeEventListener('resize', handleChange);
      window.removeEventListener('orientationchange', handleOrientation);
      window.removeEventListener('focus', handleChange);
      window.removeEventListener('blur', handleChange);
      document.removeEventListener('visibilitychange', handleChange);
      document.removeEventListener('fullscreenchange', handleChange);
      vv?.removeEventListener('resize', handleChange);
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        void document.exitFullscreen().catch(() => undefined);
      }
    };
  }, [active, recheck]);

  return { guard, isFullscreen, canFullscreen, enterFullscreen, exitFullscreen, recheck };
}
