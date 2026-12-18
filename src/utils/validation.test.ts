import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SYSTEM_SETTINGS } from '../data/demoSeed.ts';
import {
  buildContactHref,
  normalizeSystemSettingsUpdate,
  sanitizeOwnerPhotoUrl,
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
