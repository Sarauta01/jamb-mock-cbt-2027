import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SYSTEM_SETTINGS, SEED_QUESTIONS } from '../data/demoSeed.ts';
import {
  buildContactHref,
  formatDisplayPhoneNumber,
  isCopyrightHintChapterTopic,
  MOCK_QUESTION_HEADING,
  normalizeSystemSettingsUpdate,
  sanitizeOwnerPhotoUrl,
  sanitizeTopicNameForSubject,
  stripLegacyDemoPrefix,
  validateDirectMessageInput,
} from './validation.ts';

test('normalizeSystemSettingsUpdate updates brand, owner info, passport, and disclaimer while preserving defaults', () => {
  const sampleDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
  const { settings, error } = normalizeSystemSettingsUpdate(
    DEFAULT_SYSTEM_SETTINGS,
    {
      platformName: '  Isyaku UTME Mock Portal  ',
      ownerName: '  Isyaku Academic Foundation  ',
      ownerBio: '  Free public JAMB CBT practice portal for Nigerian students.  ',
      contactInfo: '  support@isyaku.edu.ng  ',
      ownerPhotoUrl: sampleDataUrl,
      disclaimerText: '  Not affiliated with JAMB. Practice only.  ',
      examYear: 2027,
      retentionDays: 120,
    },
    '2026-12-18T10:00:00.000Z',
  );

  assert.equal(error, undefined);
  assert.equal(settings.id, 'global');
  assert.equal(settings.platformName, 'Isyaku UTME Mock Portal');
  assert.equal(settings.ownerName, 'Isyaku Academic Foundation');
  assert.equal(
    settings.ownerBio,
    'Free public JAMB CBT practice portal for Nigerian students.',
  );
  assert.equal(settings.contactInfo, 'support@isyaku.edu.ng');
  assert.equal(settings.ownerPhotoUrl, sampleDataUrl);
  assert.equal(settings.disclaimerText, 'Not affiliated with JAMB. Practice only.');
  assert.equal(settings.retentionDays, 120);
  assert.equal(settings.updatedAt, '2026-12-18T10:00:00.000Z');
});

test('normalizeSystemSettingsUpdate preserves existing brand when only retentionDays is patched', () => {
  const customCurrent = {
    ...DEFAULT_SYSTEM_SETTINGS,
    platformName: 'Sarauta CBT Academy',
    ownerName: 'Sarauta Prep',
  };
  const { settings, error } = normalizeSystemSettingsUpdate(customCurrent, {
    retentionDays: 45,
  });

  assert.equal(error, undefined);
  assert.equal(settings.platformName, 'Sarauta CBT Academy');
  assert.equal(settings.ownerName, 'Sarauta Prep');
  assert.equal(settings.retentionDays, 45);
});

test('sanitizeOwnerPhotoUrl accepts safe raster base64 and https URLs and rejects unsafe schemes', () => {
  assert.equal(
    sanitizeOwnerPhotoUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='),
    'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
  );
  assert.equal(
    sanitizeOwnerPhotoUrl('https://example.com/passport.jpg'),
    'https://example.com/passport.jpg',
  );
  assert.equal(sanitizeOwnerPhotoUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeOwnerPhotoUrl('data:image/svg+xml;base64,PHN2Zz4='), '');
});

test('normalizeSystemSettingsUpdate rejects invalid brand length, year, photo, or retention days', () => {
  const badBrand = normalizeSystemSettingsUpdate(DEFAULT_SYSTEM_SETTINGS, {
    platformName: 'AB',
  });
  assert.ok(badBrand.error);

  const badYear = normalizeSystemSettingsUpdate(DEFAULT_SYSTEM_SETTINGS, {
    examYear: 2010,
  });
  assert.ok(badYear.error);

  const badDays = normalizeSystemSettingsUpdate(DEFAULT_SYSTEM_SETTINGS, {
    retentionDays: 999,
  });
  assert.ok(badDays.error);

  const badPhoto = normalizeSystemSettingsUpdate(DEFAULT_SYSTEM_SETTINGS, {
    ownerPhotoUrl: 'javascript:alert(1)',
  });
  assert.ok(badPhoto.error);
});

test('buildContactHref builds direct WhatsApp links for Nigerian and international numbers', () => {
  assert.deepEqual(buildContactHref('+234 8131916749'), {
    href: 'https://wa.me/2348131916749',
    isWhatsApp: true,
  });
  assert.deepEqual(buildContactHref('08131916749'), {
    href: 'https://wa.me/2348131916749',
    isWhatsApp: true,
  });
  assert.deepEqual(buildContactHref('support@isyaku.edu.ng'), {
    href: 'mailto:support@isyaku.edu.ng',
    isWhatsApp: false,
  });
  assert.deepEqual(buildContactHref('https://wa.me/2348131916749'), {
    href: 'https://wa.me/2348131916749',
    isWhatsApp: true,
  });
  assert.equal(buildContactHref('javascript:alert(1)'), null);
  assert.equal(buildContactHref(''), null);
});

test('isCopyrightHintChapterTopic and sanitizeTopicNameForSubject block English book chapter hints', () => {
  assert.equal(
    isCopyrightHintChapterTopic('eng', { id: 'top_eng_chapter_1_reality_check', name: 'Chapter 1: Reality Check' }),
    true,
  );
  assert.equal(
    isCopyrightHintChapterTopic('eng', { id: 'custom_id', name: 'Chapter 11: Collision' }),
    true,
  );
  assert.equal(
    isCopyrightHintChapterTopic('eng', { id: 'top_eng_lexis', name: 'Lexis and Structure' }),
    false,
  );
  assert.equal(
    isCopyrightHintChapterTopic('lit', { id: 'top_lit_chap1', name: 'Chapter 1: Plot Overview' }),
    false,
  );
  assert.equal(
    sanitizeTopicNameForSubject('eng', 'Chapter 2: Fragility'),
    'Comprehension and Passage Analysis',
  );
  assert.equal(
    sanitizeTopicNameForSubject('eng', 'Grammar and Concord'),
    'Grammar and Concord',
  );
});

test('stripLegacyDemoPrefix removes [Demo] markers and SEED_QUESTIONS use clean stems with MOCK_QUESTION_HEADING', () => {
  assert.equal(MOCK_QUESTION_HEADING, 'Mock Practice Only');
  assert.equal(stripLegacyDemoPrefix('[Demo] What is 2 + 2?'), 'What is 2 + 2?');
  assert.equal(stripLegacyDemoPrefix('  [demo]  [DEMO]  Define osmosis.'), 'Define osmosis.');
  assert.equal(stripLegacyDemoPrefix('Calculate the velocity.'), 'Calculate the velocity.');
  assert.equal(
    SEED_QUESTIONS.some((q) => /\[demo\]/i.test(q.stem)),
    false,
    'Seeded questions must not contain [Demo] in stems',
  );
});

test('formatDisplayPhoneNumber formats Nigerian numbers cleanly for professional display', () => {
  assert.equal(formatDisplayPhoneNumber('08131916749'), '+234 813 191 6749');
  assert.equal(formatDisplayPhoneNumber('+2348131916749'), '+234 813 191 6749');
  assert.equal(formatDisplayPhoneNumber('234 813 191 6749'), '+234 813 191 6749');
  assert.equal(formatDisplayPhoneNumber('support@naijaprep.ng'), 'support@naijaprep.ng');
});

test('validateDirectMessageInput validates length bounds and defaults blank name to Anonymous Student', () => {
  const short = validateDirectMessageInput({ message: 'Hi' });
  assert.equal(short.valid, false);
  assert.ok(short.error);

  const long = validateDirectMessageInput({ message: 'a'.repeat(285) });
  assert.equal(long.valid, false);
  assert.ok(long.error);

  const anon = validateDirectMessageInput({ senderName: '   ', message: 'Great free mock portal!' });
  assert.equal(anon.valid, true);
  assert.equal(anon.cleaned.senderName, 'Anonymous Student');
  assert.equal(anon.cleaned.senderContact, '');
  assert.equal(anon.cleaned.message, 'Great free mock portal!');

  const named = validateDirectMessageInput({
    senderName: '  Isyaku   Ibrahim  ',
    senderContact: ' 08131916749 ',
    message: '  Please add more Mathematics questions. ',
  });
  assert.equal(named.valid, true);
  assert.equal(named.cleaned.senderName, 'Isyaku Ibrahim');
  assert.equal(named.cleaned.senderContact, '08131916749');
  assert.equal(named.cleaned.message, 'Please add more Mathematics questions.');
});

test('normalizeSystemSettingsUpdate validates and persists ownerPhotoSize with medium default', () => {
  const large = normalizeSystemSettingsUpdate(DEFAULT_SYSTEM_SETTINGS, { ownerPhotoSize: 'large' });
  assert.equal(large.error, undefined);
  assert.equal(large.settings.ownerPhotoSize, 'large');

  const small = normalizeSystemSettingsUpdate(large.settings, { ownerPhotoSize: 'small' });
  assert.equal(small.settings.ownerPhotoSize, 'small');

  const invalid = normalizeSystemSettingsUpdate(DEFAULT_SYSTEM_SETTINGS, { ownerPhotoSize: 'giant' });
  assert.equal(invalid.settings.ownerPhotoSize, 'medium');
});

test('normalizeSystemSettingsUpdate supports long ownerBio notes up to 2000 characters', () => {
  const longNote = 'A'.repeat(1200);
  const res = normalizeSystemSettingsUpdate(DEFAULT_SYSTEM_SETTINGS, { ownerBio: longNote });
  assert.equal(res.error, undefined);
  assert.equal(res.settings.ownerBio?.length, 1200);

  const oversized = 'B'.repeat(2500);
  const clamped = normalizeSystemSettingsUpdate(DEFAULT_SYSTEM_SETTINGS, { ownerBio: oversized });
  assert.equal(clamped.error, undefined);
  assert.equal(clamped.settings.ownerBio?.length, 2000);
});

test('normalizeSystemSettingsUpdate toggles siteLive and clamps maintenanceMessage while keeping isPublic true', () => {
  const paused = normalizeSystemSettingsUpdate(DEFAULT_SYSTEM_SETTINGS, {
    siteLive: false,
    maintenanceMessage: '  Platform is paused for question bank updates.  ',
  });
  assert.equal(paused.error, undefined);
  assert.equal(paused.settings.siteLive, false);
  assert.equal(paused.settings.isPublic, true);
  assert.equal(paused.settings.maintenanceMessage, 'Platform is paused for question bank updates.');

  const retained = normalizeSystemSettingsUpdate(paused.settings, {
    retentionDays: 60,
  });
  assert.equal(retained.settings.siteLive, false);
  assert.equal(retained.settings.maintenanceMessage, 'Platform is paused for question bank updates.');

  const clamped = normalizeSystemSettingsUpdate(retained.settings, {
    siteLive: true,
    maintenanceMessage: 'M'.repeat(550),
  });
  assert.equal(clamped.settings.siteLive, true);
  assert.equal(clamped.settings.isPublic, true);
  assert.equal(clamped.settings.maintenanceMessage?.length, 400);
});
