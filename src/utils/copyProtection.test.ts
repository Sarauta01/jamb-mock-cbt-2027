import test from 'node:test';
import assert from 'node:assert/strict';
import { isBlockedCopyShortcut } from './copyProtection.ts';

test('isBlockedCopyShortcut blocks Ctrl/Cmd copy, cut, select-all, save, view-source, and print', () => {
  for (const key of ['c', 'C', 'x', 'a', 's', 'u', 'p']) {
    assert.equal(isBlockedCopyShortcut({ key, ctrlKey: true, metaKey: false }), true);
    assert.equal(isBlockedCopyShortcut({ key, ctrlKey: false, metaKey: true }), true);
  }
});

test('isBlockedCopyShortcut preserves plain CBT keyboard shortcuts and editable input fields', () => {
  for (const key of ['a', 'b', 'c', 'd', 'f', 'ArrowRight', 'ArrowLeft']) {
    assert.equal(isBlockedCopyShortcut({ key, ctrlKey: false, metaKey: false }), false);
  }
  assert.equal(
    isBlockedCopyShortcut({ key: 'c', ctrlKey: true, metaKey: false, targetTagName: 'INPUT' }),
    false,
  );
  assert.equal(
    isBlockedCopyShortcut({ key: 'a', ctrlKey: true, metaKey: false, targetTagName: 'TEXTAREA' }),
    false,
  );
});
