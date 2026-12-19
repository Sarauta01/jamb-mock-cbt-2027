import test from 'node:test';
import assert from 'node:assert/strict';
import type { AuditLogEntry } from '../types/cbt.ts';
import {
  classifyAuditLog,
  countAuditByCategory,
  filterAuditLogs,
  formatAuditActionLabel,
} from './adminActivity.ts';

const SAMPLE_LOGS: AuditLogEntry[] = [
  {
    id: 'l1',
    actorEmail: 'owner@example.com',
    actorRole: 'super_admin',
    action: 'UPDATE_SYSTEM_SETTINGS',
    targetCollection: 'system_settings',
    targetId: 'global',
    summary: 'Paused public access for maintenance',
    createdAt: '2026-12-19T05:00:00.000Z',
  },
  {
    id: 'l2',
    actorEmail: 'editor@example.com',
    actorRole: 'content_manager',
    action: 'IMPORT_CSV',
    targetCollection: 'questions',
    targetId: 'batch_1',
    summary: 'Imported 25 Mathematics questions',
    createdAt: '2026-12-19T04:00:00.000Z',
  },
  {
    id: 'l3',
    actorEmail: 'owner@example.com',
    actorRole: 'super_admin',
    action: 'UPSERT_ADMIN',
    targetCollection: 'administrators',
    targetId: 'editor@example.com',
    summary: 'Granted content_manager role',
    createdAt: '2026-12-19T03:00:00.000Z',
  },
  {
    id: 'l4',
    actorEmail: 'owner@example.com',
    actorRole: 'super_admin',
    action: 'TOGGLE_SUBJECT',
    targetCollection: 'subjects',
    targetId: 'arb',
    summary: 'Activated Arabic subject',
    createdAt: '2026-12-19T02:00:00.000Z',
  },
  {
    id: 'l5',
    actorEmail: 'owner@example.com',
    actorRole: 'super_admin',
    action: 'CLEAR_PRACTICE_DATA',
    targetCollection: 'examination_results',
    targetId: 'all',
    summary: 'Cleared practice attempts and results',
    createdAt: '2026-12-19T01:00:00.000Z',
  },
];

test('classifyAuditLog maps collections accurately', () => {
  assert.equal(classifyAuditLog(SAMPLE_LOGS[0]), 'settings');
  assert.equal(classifyAuditLog(SAMPLE_LOGS[1]), 'questions');
  assert.equal(classifyAuditLog(SAMPLE_LOGS[2]), 'security');
  assert.equal(classifyAuditLog(SAMPLE_LOGS[3]), 'curriculum');
  assert.equal(classifyAuditLog(SAMPLE_LOGS[4]), 'exams');
});

test('filterAuditLogs filters by category and case-insensitive search', () => {
  assert.equal(filterAuditLogs(SAMPLE_LOGS, '', 'all').length, 5);
  assert.equal(filterAuditLogs(SAMPLE_LOGS, '', 'settings').length, 1);
  assert.equal(filterAuditLogs(SAMPLE_LOGS, 'arabic', 'all').map((l) => l.id)[0], 'l4');
  assert.equal(filterAuditLogs(SAMPLE_LOGS, 'mathematics', 'settings').length, 0);
  assert.equal(filterAuditLogs(SAMPLE_LOGS, 'editor@example.com', 'security').length, 1);
});

test('countAuditByCategory counts all buckets', () => {
  assert.deepEqual(countAuditByCategory(SAMPLE_LOGS), {
    all: 5,
    settings: 1,
    questions: 1,
    curriculum: 1,
    security: 1,
    exams: 1,
  });
});

test('formatAuditActionLabel humanizes snake and screaming case actions', () => {
  assert.equal(formatAuditActionLabel('UPDATE_SYSTEM_SETTINGS'), 'Update System Settings');
  assert.equal(formatAuditActionLabel('toggle-subject'), 'Toggle Subject');
  assert.equal(formatAuditActionLabel(''), 'System Event');
});
