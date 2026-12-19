import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveCbtKeyboardAction, stepQuestionIndex } from './keyboardNav.ts';

const normalCtx = {
  isConfirmModalOpen: false,
  isMobileGridOpen: false,
  isSubmitting: false,
  hasCurrentQuestion: true,
};

const confirmCtx = {
  isConfirmModalOpen: true,
  isMobileGridOpen: false,
  isSubmitting: false,
  hasCurrentQuestion: true,
};

test('A/B/C/D select answer options in both uppercase and lowercase', () => {
  for (const letter of ['A', 'B', 'C', 'D'] as const) {
    assert.deepEqual(resolveCbtKeyboardAction({ key: letter }, normalCtx), {
      type: 'select_option',
      option: letter,
    });
    assert.deepEqual(resolveCbtKeyboardAction({ key: letter.toLowerCase() }, normalCtx), {
      type: 'select_option',
      option: letter,
    });
  }
});

test('N/P and ArrowRight/ArrowLeft navigate questions and clamp at bounds', () => {
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'N' }, normalCtx), { type: 'next_question' });
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'n' }, normalCtx), { type: 'next_question' });
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'ArrowRight' }, normalCtx), { type: 'next_question' });

  assert.deepEqual(resolveCbtKeyboardAction({ key: 'P' }, normalCtx), { type: 'previous_question' });
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'p' }, normalCtx), { type: 'previous_question' });
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'ArrowLeft' }, normalCtx), { type: 'previous_question' });

  // Boundary clamping (first and last question)
  assert.equal(stepQuestionIndex(0, 'previous', 180), 0);
  assert.equal(stepQuestionIndex(179, 'next', 180), 179);
  assert.equal(stepQuestionIndex(59, 'next', 180), 60); // Cross-subject boundary
  assert.equal(stepQuestionIndex(60, 'previous', 180), 59);
  assert.equal(stepQuestionIndex(0, 'next', 1), 0);
  assert.equal(stepQuestionIndex(0, 'next', 0), 0);
});

test('S opens confirmation, while Y and R ONLY operate when confirmation modal is open', () => {
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'S' }, normalCtx), { type: 'open_submit_confirm' });
  assert.deepEqual(resolveCbtKeyboardAction({ key: 's' }, normalCtx), { type: 'open_submit_confirm' });

  // Y and R must do nothing during normal exam mode
  for (const key of ['Y', 'y', 'R', 'r']) {
    assert.deepEqual(resolveCbtKeyboardAction({ key }, normalCtx), { type: 'none' });
  }

  // Inside confirmation modal, Y confirms and R cancels
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'Y' }, confirmCtx), { type: 'confirm_submit' });
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'y' }, confirmCtx), { type: 'confirm_submit' });
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'R' }, confirmCtx), { type: 'cancel_submit' });
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'r' }, confirmCtx), { type: 'cancel_submit' });

  // Answer, navigation, and S keys are strictly locked while confirmation modal is open
  for (const key of ['A', 'B', 'C', 'D', 'N', 'P', 'S', 'F', 'ArrowLeft', 'ArrowRight']) {
    assert.deepEqual(resolveCbtKeyboardAction({ key }, confirmCtx), { type: 'none' });
  }
});

test('preserves F flag toggle during normal mode', () => {
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'f' }, normalCtx), { type: 'toggle_flag' });
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'F' }, normalCtx), { type: 'toggle_flag' });
});

test('blocks browser modifier chords, key repeat, editable targets, dialogs, and mid-submission state', () => {
  // Modifier chords (Ctrl/Cmd/Alt)
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'r', ctrlKey: true }, confirmCtx), { type: 'none' });
  assert.deepEqual(resolveCbtKeyboardAction({ key: 's', metaKey: true }, normalCtx), { type: 'none' });
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'n', altKey: true }, normalCtx), { type: 'none' });
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'a', ctrlKey: true }, normalCtx), { type: 'none' });

  // Auto-repeat prevention
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'A', repeat: true }, normalCtx), { type: 'none' });
  assert.deepEqual(resolveCbtKeyboardAction({ key: 'Y', repeat: true }, confirmCtx), { type: 'none' });

  // Editable elements
  assert.deepEqual(
    resolveCbtKeyboardAction({ key: 'A', targetTagName: 'INPUT' }, normalCtx),
    { type: 'none' },
  );
  assert.deepEqual(
    resolveCbtKeyboardAction({ key: 'N', targetTagName: 'TEXTAREA' }, normalCtx),
    { type: 'none' },
  );
  assert.deepEqual(
    resolveCbtKeyboardAction({ key: 'S', targetTagName: 'SELECT' }, normalCtx),
    { type: 'none' },
  );
  assert.deepEqual(
    resolveCbtKeyboardAction({ key: 'B', isContentEditable: true }, normalCtx),
    { type: 'none' },
  );

  // Unrelated dialogs / mobile grid
  assert.deepEqual(
    resolveCbtKeyboardAction({ key: 'A', isInsideUnrelatedDialog: true }, normalCtx),
    { type: 'none' },
  );
  assert.deepEqual(
    resolveCbtKeyboardAction({ key: 'S' }, { ...normalCtx, isMobileGridOpen: true }),
    { type: 'none' },
  );

  // Submitting lock prevents duplicate submissions or accidental cancel
  assert.deepEqual(
    resolveCbtKeyboardAction({ key: 'Y' }, { ...confirmCtx, isSubmitting: true }),
    { type: 'none' },
  );
  assert.deepEqual(
    resolveCbtKeyboardAction({ key: 'R' }, { ...confirmCtx, isSubmitting: true }),
    { type: 'none' },
  );

  // No current question loaded
  assert.deepEqual(
    resolveCbtKeyboardAction({ key: 'A' }, { ...normalCtx, hasCurrentQuestion: false }),
    { type: 'none' },
  );

  // Split-screen / focus guard lock blocks all exam shortcuts
  for (const key of ['A', 'B', 'C', 'D', 'N', 'P', 'F', 'S', 'Y', 'R']) {
    assert.deepEqual(
      resolveCbtKeyboardAction({ key }, { ...normalCtx, isScreenLocked: true }),
      { type: 'none' },
    );
    assert.deepEqual(
      resolveCbtKeyboardAction({ key }, { ...confirmCtx, isScreenLocked: true }),
      { type: 'none' },
    );
  }
});
