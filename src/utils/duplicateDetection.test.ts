import test from 'node:test';
import assert from 'node:assert/strict';
import { detectDuplicateQuestions, findDuplicatesForCandidate } from './duplicateDetection.ts';
import type { QuestionFull } from '../types/cbt.ts';

function makeQ(
  id: string,
  subjectId: string,
  stem: string,
  optionA: string,
  optionB: string,
  optionC: string,
  optionD: string
): QuestionFull {
  return {
    id,
    subjectId,
    topicId: `top_${subjectId}_1`,
    stem,
    optionA,
    optionB,
    optionC,
    optionD,
    correctOption: 'A',
    explanation: 'Sample explanation.',
    status: 'published',
    isDemo: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

test('detectDuplicateQuestions flags exact duplicates and near duplicates without mutating bank', () => {
  const bank: QuestionFull[] = [
    makeQ(
      'q1',
      'bio',
      'Which organelle is responsible for producing ATP during cellular respiration?',
      'Mitochondrion',
      'Ribosome',
      'Golgi apparatus',
      'Lysosome'
    ),
    makeQ(
      'q2',
      'bio',
      'Which organelle is responsible for producing ATP during cellular respiration!',
      'Mitochondrion',
      'Nucleus',
      'Vacuole',
      'Plastid'
    ),
    makeQ(
      'q3',
      'bio',
      'Which cell organelle produces ATP in cellular respiration?',
      'Mitochondrion',
      'Ribosome',
      'Golgi body',
      'Centriole'
    ),
    makeQ(
      'q4',
      'bio',
      'What is the SI unit of force used in Newtonian mechanics?',
      'Newton',
      'Joule',
      'Watt',
      'Pascal'
    ),
  ];

  const pairs = detectDuplicateQuestions(bank);
  assert.equal(bank.length, 4);
  assert.ok(pairs.some((p) => p.reason === 'exact_stem' && p.questionAId === 'q1' && p.questionBId === 'q2'));
  assert.ok(pairs.some((p) => p.reason === 'near_duplicate' && p.similarity >= 0.62));
  assert.ok(!pairs.some((p) => p.questionAId === 'q4' || p.questionBId === 'q4'));
});

test('detectDuplicateQuestions does not compare across different subjects', () => {
  const bank: QuestionFull[] = [
    makeQ('q1', 'bio', 'Calculate the exact rate of reaction in the laboratory.', '2 mol/s', '4 mol/s', '6 mol/s', '8 mol/s'),
    makeQ('q2', 'chm', 'Calculate the exact rate of reaction in the laboratory.', '2 mol/s', '4 mol/s', '6 mol/s', '8 mol/s'),
  ];

  const pairs = detectDuplicateQuestions(bank);
  assert.equal(pairs.length, 0);
});

test('findDuplicatesForCandidate catches similar newly generated question', () => {
  const existing: QuestionFull[] = [
    makeQ('q1', 'phy', 'What is the SI unit of electrical resistance in a circuit?', 'Ohm', 'Volt', 'Ampere', 'Coulomb'),
  ];

  const matches = findDuplicatesForCandidate(
    {
      id: 'new_1',
      subjectId: 'phy',
      stem: 'The SI unit of electrical resistance in a circuit is:',
      optionA: 'Ohm',
      optionB: 'Watt',
      optionC: 'Tesla',
      optionD: 'Henry',
    },
    existing
  );
  assert.ok(matches.length >= 1);
});
