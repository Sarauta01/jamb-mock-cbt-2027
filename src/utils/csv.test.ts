import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuestionExportCsv,
  generateQuestionImportTemplateCsv,
  parseQuestionImportCsv,
} from './csv.ts';

test('CSV import template parses cleanly with zero errors', () => {
  const csv = generateQuestionImportTemplateCsv();
  const parsed = parseQuestionImportCsv(csv, {
    ENG: 'eng',
    MTH: 'mth',
  });
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.validRows.length, 2);
  assert.equal(parsed.validRows[0].subjectCode, 'ENG');
  assert.equal(parsed.validRows[0].correctOption, 'B');
  assert.equal(parsed.validRows[1].subjectCode, 'MTH');
  assert.equal(parsed.validRows[1].status, 'published');
});

test('CSV import rejects invalid subject codes and invalid correct_option values', () => {
  const badCsv = [
    'subject_code,topic_name,stem,option_a,option_b,option_c,option_d,correct_option,explanation,image_url,status',
    'XYZ,Topic,What is 2+2?,1,2,3,4,D,Basic addition,,draft',
    'MTH,Topic,What is 2+2?,1,2,3,4,Z,Basic addition,,draft',
  ].join('\n');

  const parsed = parseQuestionImportCsv(badCsv, { MTH: 'mth' });
  assert.equal(parsed.validRows.length, 0);
  assert.equal(parsed.errors.length, 2);
});

test('buildQuestionExportCsv includes question_id and round-trips cleanly through parseQuestionImportCsv', () => {
  const exported = buildQuestionExportCsv(
    [
      {
        id: 'q_roundtrip_001',
        subjectId: 'mth',
        topicId: 'top_algebra',
        stem: 'Solve for x: 2x + 4 = 10.',
        optionA: '2',
        optionB: '3',
        optionC: '4',
        optionD: '5',
        correctOption: 'B',
        explanation: '2x = 6 so x = 3.',
        imageUrl: '',
        status: 'published',
        isDemo: false,
        createdBy: 'admin@example.com',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    { mth: 'MTH' },
    { top_algebra: 'Algebra' },
  );

  const parsed = parseQuestionImportCsv(exported, { MTH: 'mth' });
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.validRows.length, 1);
  assert.equal(parsed.validRows[0].questionId, 'q_roundtrip_001');
  assert.equal(parsed.validRows[0].topicName, 'Algebra');
  assert.equal(parsed.validRows[0].correctOption, 'B');
});

test('CSV import applies statusOverride to all parsed rows when not csv default', () => {
  const csv = generateQuestionImportTemplateCsv();
  const publishedAll = parseQuestionImportCsv(csv, { ENG: 'eng', MTH: 'mth' }, 'published');
  assert.equal(publishedAll.validRows.length, 2);
  assert.equal(publishedAll.validRows[0].status, 'published');
  assert.equal(publishedAll.validRows[1].status, 'published');

  const approvedAll = parseQuestionImportCsv(csv, { ENG: 'eng', MTH: 'mth' }, 'approved');
  assert.equal(approvedAll.validRows[0].status, 'approved');
  assert.equal(approvedAll.validRows[1].status, 'approved');

  const draftAll = parseQuestionImportCsv(csv, { ENG: 'eng', MTH: 'mth' }, 'draft');
  assert.equal(draftAll.validRows[0].status, 'draft');
  assert.equal(draftAll.validRows[1].status, 'draft');
});

test('CSV import supports per-row tick-box status overrides and neutralizes English chapter topics', () => {
  const csv = [
    'subject_code,topic_name,stem,option_a,option_b,option_c,option_d,correct_option,explanation,image_url,status',
    'ENG,Chapter 2: Fragility,Choose the nearest in meaning to FRUGAL.,thrifty,loud,idle,rude,A,Frugal means thrifty.,,draft',
    'MTH,Algebra,Solve x + 2 = 5.,1,2,3,4,C,x = 3.,,published',
  ].join('\n');

  const parsed = parseQuestionImportCsv(
    csv,
    { ENG: 'eng', MTH: 'mth' },
    'csv',
    { 2: 'published', 3: 'draft' },
  );
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.validRows[0].topicName, 'Comprehension and Passage Analysis');
  assert.equal(parsed.validRows[0].status, 'published');
  assert.equal(parsed.validRows[1].status, 'draft');
});

