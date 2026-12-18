import type { DuplicatePair, DuplicateReason, QuestionFull } from '../types/cbt.ts';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'of', 'to', 'in', 'is', 'are', 'was', 'were', 'be', 'been',
  'for', 'on', 'with', 'as', 'by', 'at', 'from', 'that', 'this', 'which', 'what',
  'who', 'when', 'where', 'why', 'how', 'and', 'or', 'not', 'but', 'if', 'into',
  'following', 'below', 'above', 'option', 'choose', 'correct', 'answer', 'best',
]);

export function normalizeQuestionText(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function lightStemToken(token: string): string {
  if (token.length <= 4) return token;
  if (token.endsWith('ing') && token.length > 5) return token.slice(0, -3).replace(/([^aeiou])$/, '$1');
  if (token.endsWith('ies') && token.length > 4) return `${token.slice(0, -3)}y`;
  if (token.endsWith('es') && token.length > 4) return token.slice(0, -2);
  if (token.endsWith('ed') && token.length > 4) return token.slice(0, -2);
  if (token.endsWith('s') && !token.endsWith('ss') && token.length > 4) return token.slice(0, -1);
  return token;
}

export function tokenizeSignificant(text: string): string[] {
  const normalized = normalizeQuestionText(text);
  if (!normalized) return [];
  return normalized
    .split(' ')
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token))
    .map(lightStemToken);
}

export function buildShingles(tokens: string[], size = 2): Set<string> {
  const out = new Set<string>();
  if (tokens.length === 0) return out;
  if (tokens.length < size) {
    out.add(tokens.join(' '));
    return out;
  }
  for (let i = 0; i <= tokens.length - size; i++) {
    out.add(tokens.slice(i, i + size).join(' '));
  }
  return out;
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let intersection = 0;
  const smaller = a.size <= b.size ? a : b;
  const larger = a.size <= b.size ? b : a;
  for (const item of smaller) {
    if (larger.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function diceSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let intersection = 0;
  const smaller = a.size <= b.size ? a : b;
  const larger = a.size <= b.size ? b : a;
  for (const item of smaller) {
    if (larger.has(item)) intersection++;
  }
  return (2 * intersection) / (a.size + b.size);
}

interface PreparedQuestion {
  q: QuestionFull;
  normStem: string;
  stemTokens: Set<string>;
  stemShingles: Set<string>;
  normOptions: Set<string>;
}

function prepareQuestion(q: QuestionFull): PreparedQuestion {
  const normStem = normalizeQuestionText(q.stem);
  const tokens = tokenizeSignificant(q.stem);
  const stemTokens = new Set(tokens);
  const stemShingles = buildShingles(tokens, 2);
  const normOptions = new Set(
    [q.optionA, q.optionB, q.optionC, q.optionD]
      .map((opt) => normalizeQuestionText(opt))
      .filter(Boolean)
  );
  return { q, normStem, stemTokens, stemShingles, normOptions };
}

export interface DuplicateDetectionOptions {
  subjectId?: string;
  similarityThreshold?: number;
  optionOverlapThreshold?: number;
  maxPairs?: number;
}

/**
 * Flags exact duplicate stems, near-duplicate stems, and heavily overlapping option sets.
 * Strictly advisory: never deletes or mutates questions.
 */
export function detectDuplicateQuestions(
  questions: QuestionFull[],
  opts: DuplicateDetectionOptions = {}
): DuplicatePair[] {
  const threshold = opts.similarityThreshold ?? 0.62;
  const optionThreshold = opts.optionOverlapThreshold ?? 0.75;
  const maxPairs = opts.maxPairs ?? 200;

  const filtered = opts.subjectId
    ? questions.filter((q) => q.subjectId === opts.subjectId && q.status !== 'archived')
    : questions.filter((q) => q.status !== 'archived');

  const bySubject = new Map<string, PreparedQuestion[]>();
  for (const q of filtered) {
    const list = bySubject.get(q.subjectId) || [];
    list.push(prepareQuestion(q));
    bySubject.set(q.subjectId, list);
  }

  const pairs: DuplicatePair[] = [];

  for (const [subjectId, group] of bySubject.entries()) {
    for (let i = 0; i < group.length; i++) {
      const a = group[i];
      for (let j = i + 1; j < group.length; j++) {
        const b = group[j];

        let reason: DuplicateReason | null = null;
        let similarity = 0;

        if (a.normStem && a.normStem === b.normStem) {
          reason = 'exact_stem';
          similarity = 1;
        } else {
          const tokJac = jaccardSimilarity(a.stemTokens, b.stemTokens);
          const tokenSim = Math.max(tokJac, diceSimilarity(a.stemTokens, b.stemTokens));
          const shingleSim = jaccardSimilarity(a.stemShingles, b.stemShingles);
          const stemScore = Math.max(tokenSim * 0.78 + shingleSim * 0.22, tokJac);
          const optionSim = jaccardSimilarity(a.normOptions, b.normOptions);

          if (stemScore >= threshold) {
            reason = 'near_duplicate';
            similarity = Number(stemScore.toFixed(3));
          } else if (optionSim >= optionThreshold && tokenSim >= 0.35) {
            reason = 'similar_options';
            similarity = Number(Math.max(optionSim, stemScore).toFixed(3));
          }
        }

        if (reason) {
          pairs.push({
            id: `dup_${a.q.id}_${b.q.id}`,
            subjectId,
            reason,
            similarity,
            questionAId: a.q.id,
            questionBId: b.q.id,
            questionAText: a.q.stem,
            questionBText: b.q.stem,
            questionAStatus: a.q.status,
            questionBStatus: b.q.status,
          });
        }
      }
    }
  }

  pairs.sort((x, y) => y.similarity - x.similarity);
  return pairs.slice(0, maxPairs);
}

/**
 * Checks one candidate question against an existing bank without mutating anything.
 */
export function findDuplicatesForCandidate(
  candidate: Pick<QuestionFull, 'id' | 'subjectId' | 'stem' | 'optionA' | 'optionB' | 'optionC' | 'optionD'>,
  existing: QuestionFull[],
  threshold = 0.6
): DuplicatePair[] {
  const tempCandidate: QuestionFull = {
    id: candidate.id || '__candidate__',
    subjectId: candidate.subjectId,
    topicId: '',
    stem: candidate.stem,
    optionA: candidate.optionA,
    optionB: candidate.optionB,
    optionC: candidate.optionC,
    optionD: candidate.optionD,
    correctOption: 'A',
    explanation: '',
    status: 'draft',
    isDemo: false,
    createdAt: '',
    updatedAt: '',
  };
  const all = detectDuplicateQuestions(
    [
      tempCandidate,
      ...existing.filter((q) => q.subjectId === candidate.subjectId && q.id !== tempCandidate.id),
    ],
    {
      subjectId: candidate.subjectId,
      similarityThreshold: threshold,
      maxPairs: 50,
    }
  );
  return all.filter((p) => p.questionAId === tempCandidate.id || p.questionBId === tempCandidate.id);
}
