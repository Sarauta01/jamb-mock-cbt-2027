import test from 'node:test';
import assert from 'node:assert/strict';
import { formatProfessionalTitleCase, normalizeLookupKey } from './textFormat';

test('formatProfessionalTitleCase converts mixed casing to professional Title Case', () => {
  assert.equal(
    formatProfessionalTitleCase('health Information MANAGEMENT'),
    'Health Information Management'
  );
  assert.equal(
    formatProfessionalTitleCase('  medicine   AND  surgery '),
    'Medicine and Surgery'
  );
  assert.equal(
    formatProfessionalTitleCase('faculty of arts and humanities'),
    'Faculty of Arts and Humanities'
  );
  assert.equal(
    formatProfessionalTitleCase('computer science (ict)'),
    'Computer Science (ICT)'
  );
  assert.equal(
    formatProfessionalTitleCase('law (ll.b)'),
    'Law (LL.B)'
  );
  assert.equal(
    formatProfessionalTitleCase('mass communication & film/television'),
    'Mass Communication & Film/Television'
  );
  assert.equal(
    formatProfessionalTitleCase('isyaku ibrahim'),
    'Isyaku Ibrahim'
  );
  assert.equal(
    formatProfessionalTitleCase('socio-economic studies'),
    'Socio-Economic Studies'
  );
  assert.equal(formatProfessionalTitleCase('   '), '');
});

test('normalizeLookupKey strips punctuation and collapses whitespace', () => {
  assert.equal(normalizeLookupKey('Health Information Management!'), 'health information management');
  assert.equal(normalizeLookupKey('Law (LL.B)'), 'law ll b');
});
