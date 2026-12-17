import type { OptionLetter, QuestionStatus } from '../types/cbt.ts';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const MAX_LENGTHS = {
  id: 128,
  studentName: 80,
  departmentName: 140,
  faculty: 120,
  ibassReference: 240,
  subjectCode: 16,
  subjectName: 100,
  topicName: 140,
  stem: 2500,
  optionText: 800,
  explanation: 2000,
  imageUrl: 500,
  notes: 400,
  email: 254,
  displayName: 120,
} as const;

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const SUBJECT_CODE_PATTERN = /^[A-Z0-9_]+$/;
export const RECOVERY_CODE_PATTERN = /^JMB-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export function isValidEntityId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= MAX_LENGTHS.id &&
    ID_PATTERN.test(value)
  );
}

export function sanitizeSlugId(raw: string, prefix: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned ? `${prefix}_${cleaned}` : `${prefix}_${Date.now()}`;
}

export function validateStudentName(name: unknown): { valid: boolean; cleaned: string; error?: string } {
  if (typeof name !== 'string') {
    return { valid: false, cleaned: '', error: 'Please enter your name or nickname.' };
  }
  const cleaned = name.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 2) {
    return { valid: false, cleaned, error: 'Name or nickname must be at least 2 characters.' };
  }
  if (cleaned.length > MAX_LENGTHS.studentName) {
    return {
      valid: false,
      cleaned: cleaned.slice(0, MAX_LENGTHS.studentName),
      error: `Name or nickname must be ${MAX_LENGTHS.studentName} characters or fewer.`,
    };
  }
  return { valid: true, cleaned };
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function sanitizeImageUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.length > MAX_LENGTHS.imageUrl) return '';
  // Block javascript:, data:, vbscript:, etc. Allow only relative /assets or https://
  if (trimmed.startsWith('/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

export interface QuestionValidationInput {
  subjectId: string;
  topicId: string;
  stem: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: OptionLetter;
  explanation?: string;
  imageUrl?: string;
  status?: QuestionStatus;
}

export function validateQuestionInput(input: Partial<QuestionValidationInput>): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!isValidEntityId(input.subjectId)) errors.push('Valid subject is required.');
  if (!isValidEntityId(input.topicId)) errors.push('Valid topic is required.');

  const stem = typeof input.stem === 'string' ? input.stem.trim() : '';
  if (stem.length < 3 || stem.length > MAX_LENGTHS.stem) {
    errors.push(`Question stem must be between 3 and ${MAX_LENGTHS.stem} characters.`);
  }

  for (const key of ['optionA', 'optionB', 'optionC', 'optionD'] as const) {
    const val = typeof input[key] === 'string' ? input[key]!.trim() : '';
    if (val.length < 1 || val.length > MAX_LENGTHS.optionText) {
      errors.push(`${key} must be between 1 and ${MAX_LENGTHS.optionText} characters.`);
    }
  }

  if (!input.correctOption || !['A', 'B', 'C', 'D'].includes(input.correctOption)) {
    errors.push('Correct option must be A, B, C, or D.');
  }

  if (input.explanation && input.explanation.length > MAX_LENGTHS.explanation) {
    errors.push(`Explanation must be ${MAX_LENGTHS.explanation} characters or fewer.`);
  }

  if (input.imageUrl && input.imageUrl.trim() && !sanitizeImageUrl(input.imageUrl)) {
    errors.push('Image URL must be an https:// URL or relative path under 500 characters.');
  }

  return { valid: errors.length === 0, errors };
}
