import type { OptionLetter, QuestionStatus, SystemSettings } from '../types/cbt.ts';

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
  platformName: 120,
  ownerName: 120,
  ownerBio: 2000,
  contactInfo: 160,
  ownerPhotoUrl: 80000,
  disclaimerText: 600,
  maintenanceMessage: 400,
  messageSenderName: 80,
  messageSenderContact: 120,
  messageBody: 280,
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

export function isCopyrightHintChapterTopic(
  subjectId: string,
  topic: { id?: string; name?: string },
): boolean {
  if (subjectId !== 'eng') return false;
  const id = (topic.id ?? '').trim().toLowerCase();
  const name = (topic.name ?? '').trim().toLowerCase();
  if (id.startsWith('top_eng_chapter_')) return true;
  if (/^chapter\s*\d+\b/i.test(name)) return true;
  if (name.includes('lekki headmaster') || id.includes('lekki_headmaster')) return true;
  return false;
}

export function sanitizeTopicNameForSubject(subjectId: string, topicName: string): string {
  const trimmed = topicName.trim();
  if (subjectId === 'eng' && isCopyrightHintChapterTopic('eng', { name: trimmed })) {
    return 'Comprehension and Passage Analysis';
  }
  return trimmed.length >= 2 ? trimmed.slice(0, MAX_LENGTHS.topicName) : 'General';
}

export const MOCK_QUESTION_HEADING = 'Mock Practice Only';

export function stripLegacyDemoPrefix(stem: string): string {
  return stem.replace(/^(?:\s*\[demo\]\s*)+/i, '').trim();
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

export function sanitizeOwnerPhotoUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > MAX_LENGTHS.ownerPhotoUrl) return '';
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return sanitizeImageUrl(trimmed);
}

export function buildContactHref(
  contactInfo: string | undefined,
): { href: string; isWhatsApp: boolean } | null {
  if (typeof contactInfo !== 'string') return null;
  const trimmed = contactInfo.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    const safe = sanitizeImageUrl(trimmed);
    if (!safe) return null;
    try {
      const parsed = new URL(safe);
      const host = parsed.hostname.toLowerCase();
      return {
        href: safe,
        isWhatsApp: host === 'wa.me' || host.endsWith('whatsapp.com'),
      };
    } catch {
      return null;
    }
  }

  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return { href: `mailto:${trimmed}`, isWhatsApp: false };
  }

  // Only treat as a WhatsApp phone number if it contains phone-style characters
  if (/^[+\d\s().-]+$/.test(trimmed)) {
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length === 11 && digits.startsWith('0')) {
      return { href: `https://wa.me/234${digits.slice(1)}`, isWhatsApp: true };
    }
    if (digits.length >= 10 && digits.length <= 15) {
      return { href: `https://wa.me/${digits}`, isWhatsApp: true };
    }
  }

  return null;
}

export function formatDisplayPhoneNumber(contactInfo: string | undefined): string {
  if (typeof contactInfo !== 'string') return '';
  const trimmed = contactInfo.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (/^234\d{10}$/.test(digits)) {
    const local = digits.slice(3);
    return `+234 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  }
  if (/^0\d{10}$/.test(digits)) {
    return `+234 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  return trimmed;
}

export function validateDirectMessageInput(input: {
  senderName?: unknown;
  senderContact?: unknown;
  message?: unknown;
}): {
  valid: boolean;
  error?: string;
  cleaned: { senderName: string; senderContact: string; message: string };
} {
  const rawName = typeof input.senderName === 'string' ? input.senderName.trim().replace(/\s+/g, ' ') : '';
  const senderName = rawName ? rawName.slice(0, MAX_LENGTHS.messageSenderName) : 'Anonymous Student';
  const senderContact =
    typeof input.senderContact === 'string'
      ? input.senderContact.trim().slice(0, MAX_LENGTHS.messageSenderContact)
      : '';
  const message =
    typeof input.message === 'string' ? input.message.trim() : '';

  if (message.length < 5) {
    return {
      valid: false,
      error: 'Please write at least 5 characters before sending your message.',
      cleaned: { senderName, senderContact, message },
    };
  }
  if (message.length > MAX_LENGTHS.messageBody) {
    return {
      valid: false,
      error: `Message must be ${MAX_LENGTHS.messageBody} characters or fewer.`,
      cleaned: { senderName, senderContact, message: message.slice(0, MAX_LENGTHS.messageBody) },
    };
  }
  return { valid: true, cleaned: { senderName, senderContact, message } };
}

export interface SystemSettingsPatch {
  platformName?: unknown;
  examYear?: unknown;
  retentionDays?: unknown;
  siteLive?: unknown;
  maintenanceMessage?: unknown;
  ownerName?: unknown;
  ownerBio?: unknown;
  contactInfo?: unknown;
  ownerPhotoUrl?: unknown;
  ownerPhotoSize?: unknown;
  disclaimerText?: unknown;
}

export function normalizeSystemSettingsUpdate(
  current: SystemSettings,
  patch: SystemSettingsPatch,
  nowIso: string = new Date().toISOString(),
): { settings: SystemSettings; error?: string } {
  let nextPlatformName = current.platformName;
  if (patch.platformName !== undefined) {
    if (typeof patch.platformName !== 'string' || patch.platformName.trim().length < 3) {
      return {
        settings: current,
        error: 'Platform / Brand Name must be at least 3 characters.',
      };
    }
    nextPlatformName = patch.platformName.trim().slice(0, MAX_LENGTHS.platformName);
  }

  let nextExamYear = current.examYear;
  if (patch.examYear !== undefined) {
    const parsedYear = Number(patch.examYear);
    if (!Number.isFinite(parsedYear) || parsedYear < 2024 || parsedYear > 2035) {
      return {
        settings: current,
        error: 'Examination year must be between 2024 and 2035.',
      };
    }
    nextExamYear = Math.round(parsedYear);
  }

  let nextRetentionDays = current.retentionDays;
  if (patch.retentionDays !== undefined) {
    const parsedDays = Number(patch.retentionDays);
    if (!Number.isFinite(parsedDays) || parsedDays < 1 || parsedDays > 365) {
      return {
        settings: current,
        error: 'Retention period must be between 1 and 365 days.',
      };
    }
    nextRetentionDays = Math.round(parsedDays);
  }

  const nextOwnerName =
    typeof patch.ownerName === 'string'
      ? patch.ownerName.trim().slice(0, MAX_LENGTHS.ownerName)
      : (current.ownerName ?? '');

  const nextOwnerBio =
    typeof patch.ownerBio === 'string'
      ? patch.ownerBio.trim().slice(0, MAX_LENGTHS.ownerBio)
      : (current.ownerBio ?? '');

  const nextContactInfo =
    typeof patch.contactInfo === 'string'
      ? patch.contactInfo.trim().slice(0, MAX_LENGTHS.contactInfo)
      : (current.contactInfo ?? '');

  let nextOwnerPhotoUrl = current.ownerPhotoUrl ?? '';
  if (patch.ownerPhotoUrl !== undefined) {
    if (typeof patch.ownerPhotoUrl !== 'string') {
      return { settings: current, error: 'Invalid owner passport photo format.' };
    }
    const rawPhoto = patch.ownerPhotoUrl.trim();
    if (!rawPhoto) {
      nextOwnerPhotoUrl = '';
    } else {
      const safePhoto = sanitizeOwnerPhotoUrl(rawPhoto);
      if (!safePhoto) {
        return {
          settings: current,
          error:
            'Owner passport photo must be a compressed JPEG/PNG/WebP upload or valid https:// image URL.',
        };
      }
      nextOwnerPhotoUrl = safePhoto;
    }
  }

  const nextOwnerPhotoSize =
    patch.ownerPhotoSize === 'small' ||
    patch.ownerPhotoSize === 'medium' ||
    patch.ownerPhotoSize === 'large'
      ? patch.ownerPhotoSize
      : (current.ownerPhotoSize ?? 'medium');

  const nextDisclaimerText =
    typeof patch.disclaimerText === 'string'
      ? patch.disclaimerText.trim().slice(0, MAX_LENGTHS.disclaimerText)
      : (current.disclaimerText ?? '');

  const nextSiteLive =
    typeof patch.siteLive === 'boolean'
      ? patch.siteLive
      : current.siteLive !== false;

  const nextMaintenanceMessage =
    typeof patch.maintenanceMessage === 'string'
      ? patch.maintenanceMessage.trim().slice(0, MAX_LENGTHS.maintenanceMessage)
      : (current.maintenanceMessage ?? '');

  return {
    settings: {
      ...current,
      id: 'global',
      platformName: nextPlatformName,
      examYear: nextExamYear,
      retentionDays: nextRetentionDays,
      isPublic: true,
      siteLive: nextSiteLive,
      maintenanceMessage: nextMaintenanceMessage,
      ownerName: nextOwnerName,
      ownerBio: nextOwnerBio,
      contactInfo: nextContactInfo,
      ownerPhotoUrl: nextOwnerPhotoUrl,
      ownerPhotoSize: nextOwnerPhotoSize,
      disclaimerText: nextDisclaimerText,
      updatedAt: nowIso,
    },
  };
}

