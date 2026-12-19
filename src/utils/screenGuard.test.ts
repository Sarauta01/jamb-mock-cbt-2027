import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSplitScreenState, type ScreenGuardMetrics } from './screenGuard.ts';

function desktopMetrics(overrides: Partial<ScreenGuardMetrics> = {}): ScreenGuardMetrics {
  return {
    innerWidth: 1920,
    innerHeight: 960,
    outerWidth: 1920,
    outerHeight: 1040,
    screenAvailWidth: 1920,
    screenAvailHeight: 1040,
    baselineWidth: 1920,
    baselineHeight: 960,
    isEmbedded: false,
    isFullscreen: false,
    isDocumentHidden: false,
    hasWindowFocus: true,
    isEditableFocused: false,
    ...overrides,
  };
}

function androidMetrics(overrides: Partial<ScreenGuardMetrics> = {}): ScreenGuardMetrics {
  return {
    innerWidth: 393,
    innerHeight: 730,
    outerWidth: 393,
    outerHeight: 852,
    screenAvailWidth: 393,
    screenAvailHeight: 852,
    baselineWidth: 393,
    baselineHeight: 730,
    isEmbedded: false,
    isFullscreen: false,
    isDocumentHidden: false,
    hasWindowFocus: true,
    isEditableFocused: false,
    ...overrides,
  };
}

test('allows normal maximized Windows desktop and Android phone with browser toolbar', () => {
  assert.equal(evaluateSplitScreenState(desktopMetrics()).blocked, false);
  assert.equal(
    evaluateSplitScreenState(
      desktopMetrics({
        innerWidth: 1280,
        innerHeight: 720,
        outerWidth: 1280,
        outerHeight: 720,
        screenAvailWidth: 1280,
        screenAvailHeight: 720,
        baselineWidth: 1280,
        baselineHeight: 720,
      }),
    ).blocked,
    false,
  );
  assert.equal(evaluateSplitScreenState(androidMetrics()).blocked, false);
});

test('blocks Windows Snap half-screen and quarter-screen split views', () => {
  const halfSnap1080 = evaluateSplitScreenState(
    desktopMetrics({
      innerWidth: 960,
      outerWidth: 960,
      baselineWidth: 960,
    }),
  );
  assert.equal(halfSnap1080.blocked, true);
  assert.equal(halfSnap1080.reason, 'split_screen');

  const quarterSnap = evaluateSplitScreenState(
    desktopMetrics({
      innerWidth: 960,
      innerHeight: 480,
      outerWidth: 960,
      outerHeight: 520,
      baselineWidth: 960,
      baselineHeight: 480,
    }),
  );
  assert.equal(quarterSnap.blocked, true);
  assert.equal(quarterSnap.reason, 'split_screen');

  const halfSnap1366 = evaluateSplitScreenState(
    desktopMetrics({
      innerWidth: 683,
      outerWidth: 683,
      screenAvailWidth: 1366,
      screenAvailHeight: 728,
      baselineWidth: 683,
      baselineHeight: 640,
    }),
  );
  assert.equal(halfSnap1366.blocked, true);
  assert.equal(halfSnap1366.reason, 'split_screen');

  const narrowDesktopResize = evaluateSplitScreenState(
    desktopMetrics({
      innerWidth: 640,
      innerHeight: 720,
      outerWidth: 1280,
      outerHeight: 720,
      screenAvailWidth: 1280,
      screenAvailHeight: 720,
      baselineWidth: 1280,
      baselineHeight: 720,
    }),
  );
  assert.equal(narrowDesktopResize.blocked, true);
  assert.equal(narrowDesktopResize.reason, 'split_screen');
});

test('blocks Android portrait split-screen, landscape split-screen, and pop-up windows', () => {
  const portraitSplit = evaluateSplitScreenState(
    androidMetrics({
      innerHeight: 410,
      baselineHeight: 410,
    }),
  );
  assert.equal(portraitSplit.blocked, true);
  assert.equal(portraitSplit.reason, 'split_screen');

  const landscapeSplit = evaluateSplitScreenState(
    androidMetrics({
      innerWidth: 420,
      innerHeight: 360,
      screenAvailWidth: 852,
      screenAvailHeight: 393,
      baselineWidth: 420,
      baselineHeight: 360,
    }),
  );
  assert.equal(landscapeSplit.blocked, true);
  assert.equal(landscapeSplit.reason, 'split_screen');

  const popupResize = evaluateSplitScreenState(
    androidMetrics({
      innerWidth: 280,
      innerHeight: 460,
    }),
  );
  assert.equal(popupResize.blocked, true);
  assert.equal(popupResize.reason, 'split_screen');
});

test('supports embedded preview iframes without false locks while still catching active shrinks', () => {
  const normalIframe = evaluateSplitScreenState(
    desktopMetrics({
      innerWidth: 1000,
      innerHeight: 650,
      outerWidth: 1000,
      outerHeight: 650,
      screenAvailWidth: 1920,
      screenAvailHeight: 1040,
      baselineWidth: 1000,
      baselineHeight: 650,
      isEmbedded: true,
      hasWindowFocus: false,
    }),
  );
  assert.equal(normalIframe.blocked, false);

  const shrunkIframe = evaluateSplitScreenState(
    desktopMetrics({
      innerWidth: 500,
      innerHeight: 650,
      baselineWidth: 1000,
      baselineHeight: 650,
      isEmbedded: true,
    }),
  );
  assert.equal(shrunkIframe.blocked, true);
  assert.equal(shrunkIframe.reason, 'split_screen');
});

test('blocks hidden tab/app switching and focus loss, and ignores editable soft-keyboard resizes', () => {
  const hidden = evaluateSplitScreenState(desktopMetrics({ isDocumentHidden: true }));
  assert.equal(hidden.blocked, true);
  assert.equal(hidden.reason, 'app_hidden');

  const blurred = evaluateSplitScreenState(desktopMetrics({ hasWindowFocus: false }));
  assert.equal(blurred.blocked, true);
  assert.equal(blurred.reason, 'window_unfocused');

  const softKeyboard = evaluateSplitScreenState(
    androidMetrics({ innerHeight: 380, isEditableFocused: true }),
  );
  assert.equal(softKeyboard.blocked, false);
});
