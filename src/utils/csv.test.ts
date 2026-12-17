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
