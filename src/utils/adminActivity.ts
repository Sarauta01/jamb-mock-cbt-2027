import type { AuditLogEntry } from '../types/cbt.ts';

export type AuditCategoryFilter =
  | 'all'
  | 'settings'
  | 'questions'
  | 'curriculum'
  | 'security'
  | 'exams';

export function classifyAuditLog(log: AuditLogEntry): Exclude<AuditCategoryFilter, 'all'> {
  const target = (log.targetCollection || '').toLowerCase();
  const action = (log.action || '').toLowerCase();

  if (
    target.includes('system_settings') ||
    action.includes('setting') ||
    action.includes('brand') ||
    action.includes('site_live') ||
    action.includes('maintenance')
  ) {
    return 'settings';
  }

  if (target.includes('administrator') || action.includes('admin') || action.includes('role')) {
    return 'security';
  }

  if (
    target.includes('question') ||
    target.includes('reference') ||
    action.includes('question') ||
    action.includes('csv') ||
    action.includes('duplicate')
  ) {
    return 'questions';
  }

  if (
    target.includes('subject') ||
    target.includes('topic') ||
    target.includes('department') ||
    target.includes('combination') ||
    action.includes('subject') ||
    action.includes('topic') ||
    action.includes('department')
  ) {
    return 'curriculum';
  }

  return 'exams';
}

export function filterAuditLogs(
  logs: AuditLogEntry[],
  searchQuery: string,
  category: AuditCategoryFilter,
): AuditLogEntry[] {
  const q = searchQuery.trim().toLowerCase();
  return logs.filter((log) => {
    if (category !== 'all' && classifyAuditLog(log) !== category) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      log.action,
      log.summary,
      log.actorEmail,
      log.actorRole,
      log.targetCollection,
      log.targetId,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function formatAuditActionLabel(action: string): string {
  const cleaned = (action || '').replace(/[_-]+/g, ' ').trim();
  if (!cleaned) return 'System Event';
  return cleaned
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

export function countAuditByCategory(logs: AuditLogEntry[]): Record<AuditCategoryFilter, number> {
  const counts: Record<AuditCategoryFilter, number> = {
    all: logs.length,
    settings: 0,
    questions: 0,
    curriculum: 0,
    security: 0,
    exams: 0,
  };
  for (const log of logs) {
    counts[classifyAuditLog(log)] += 1;
  }
  return counts;
}
