import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAndRankDepartments,
  formatProfessionalTitleCase,
  normalizeLookupKey,
} from './textFormat';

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

test('filterAndRankDepartments ranks prefix matches, multi-word queries, and acronyms accurately', () => {
  const sample = [
    { name: 'Biochemistry', faculty: 'Sciences' },
    { name: 'Computer Science', faculty: 'Computing' },
    { name: 'Computer Engineering', faculty: 'Engineering' },
    { name: 'Health Information Management', faculty: 'Medical and Health Sciences' },
    { name: 'Medical Laboratory Science', faculty: 'Medical and Health Sciences' },
    { name: 'Medicine and Surgery', faculty: 'Medical and Health Sciences' },
    { name: 'Law (LL.B)', faculty: 'Law' },
  ];

  assert.equal(filterAndRankDepartments(sample, 'med')[0].name, 'Medical Laboratory Science');
  assert.equal(filterAndRankDepartments(sample, 'med surg')[0].name, 'Medicine and Surgery');
  assert.equal(filterAndRankDepartments(sample, 'him')[0].name, 'Health Information Management');
  assert.equal(filterAndRankDepartments(sample, 'mls')[0].name, 'Medical Laboratory Science');
  assert.equal(filterAndRankDepartments(sample, 'health management')[0].name, 'Health Information Management');
  assert.equal(filterAndRankDepartments(sample, 'cs')[0].name, 'Computer Science');
  assert.equal(filterAndRankDepartments(sample, 'llb')[0].name, 'Law (LL.B)');
  assert.equal(filterAndRankDepartments(sample, '').length, sample.length);
});
