import { GoogleGenAI } from '@google/genai';
import type { OptionLetter, QuestionDifficulty } from '../src/types/cbt.ts';

export interface GeneratedQuestionDraft {
  stem: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: OptionLetter;
  explanation: string;
  difficulty: QuestionDifficulty;
  sourceReference: string;
}

export interface GenerateQuestionsRequest {
  subjectCode: string;
  subjectName: string;
  topicName: string;
  subtopic?: string;
  difficulty: QuestionDifficulty;
  count: number;
  questionStyle?: 'standard_utme' | 'comprehension' | 'application' | 'conceptual';
  referenceBookTitle?: string;
  referenceBookAuthor?: string;
  referenceChunkLabel?: string;
  referenceExcerpt?: string;
  customGuidance?: string;
}

export class AiServiceError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const QUESTION_BATCH_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          stem: { type: 'string' },
          optionA: { type: 'string' },
          optionB: { type: 'string' },
          optionC: { type: 'string' },
          optionD: { type: 'string' },
          correctOption: { type: 'string', enum: ['A', 'B', 'C', 'D'] },
          explanation: { type: 'string' },
          difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
          sourceReference: { type: 'string' },
        },
        required: [
          'stem',
          'optionA',
          'optionB',
          'optionC',
          'optionD',
          'correctOption',
          'explanation',
          'difficulty',
          'sourceReference',
        ],
        additionalProperties: false,
      },
    },
  },
  required: ['questions'],
  additionalProperties: false,
};

function sanitizeOptionLetter(val: unknown): OptionLetter {
  const s = String(val || '').trim().toUpperCase();
  if (s === 'A' || s === 'B' || s === 'C' || s === 'D') return s;
  return 'A';
}

function sanitizeDifficulty(val: unknown, fallback: QuestionDifficulty): QuestionDifficulty {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'easy' || s === 'medium' || s === 'hard') return s;
  return fallback;
}

export async function generateDraftQuestionsWithGemini(
  req: GenerateQuestionsRequest
): Promise<GeneratedQuestionDraft[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length < 10) {
    throw new AiServiceError(
      'AI question generation is not configured yet. Please add GEMINI_API_KEY in the server environment to enable draft generation.',
      503
    );
  }

  const safeCount = Math.min(Math.max(Math.round(req.count || 3), 1), 10);
  const styleDesc =
    req.questionStyle === 'comprehension'
      ? 'Passage-based / comprehension style testing inference, vocabulary in context, and textual evidence.'
      : req.questionStyle === 'application'
        ? 'Applied problem-solving and reasoning style suitable for UTME CBT.'
        : req.questionStyle === 'conceptual'
          ? 'Core conceptual understanding and syllabus principles.'
          : 'Balanced official-style UTME multiple-choice objective items.';

  const hasReferenceExcerpt = Boolean(req.referenceExcerpt && req.referenceExcerpt.trim().length > 20);
  const referenceBlock = hasReferenceExcerpt
    ? [
        `REFERENCE BOOK: "${req.referenceBookTitle || 'Uploaded Reference'}" by ${req.referenceBookAuthor || 'Author'}`,
        `SECTION/LABEL: ${req.referenceChunkLabel || 'Excerpt'}`,
        'EXCERPT (ground every factual detail strictly in this text):',
        req.referenceExcerpt!.slice(0, 12000),
      ].join('\n')
    : req.referenceBookTitle
      ? `NOTE: Reference book "${req.referenceBookTitle}" has NO uploaded excerpt yet. Do NOT invent plot details, character names, events, or quotations from that book. Write syllabus-aligned general ${req.subjectName} questions instead and set sourceReference to "${req.subjectCode} Syllabus (${req.topicName})".`
      : `Source: Official JAMB UTME ${req.subjectName} (${req.subjectCode}) syllabus — Topic: ${req.topicName}${req.subtopic ? ` / ${req.subtopic}` : ''}.`;

  const systemInstruction = [
    'You are an experienced Nigerian UTME examination-item writer producing ORIGINAL practice draft questions.',
    'Rules:',
    '1. Every question MUST have exactly 4 plausible, distinct options (optionA, optionB, optionC, optionD) and exactly ONE unambiguously correct answer.',
    '2. Avoid "All of the above" or "None of the above" where possible.',
    '3. Write concise, clear, accurate explanations teaching why the correct option is right.',
    '4. CRITICAL INTEGRITY RULE: NEVER fabricate quotations, chapters, characters, or plot events from any book that was not provided verbatim in the EXCERPT.',
    '5. When an excerpt is provided, every comprehension/text-based claim MUST come strictly from that excerpt and cite the section label in sourceReference.',
    '6. Produce original mock practice items—do not copy copyrighted past examination papers verbatim.',
    '7. Output strictly valid JSON matching the requested schema.',
  ].join('\n');

  const userPrompt = [
    `Generate exactly ${safeCount} original UTME mock practice draft questions.`,
    `Subject: ${req.subjectName} (${req.subjectCode})`,
    `Topic: ${req.topicName}${req.subtopic ? ` | Subtopic: ${req.subtopic}` : ''}`,
    `Difficulty: ${req.difficulty}`,
    `Style: ${styleDesc}`,
    req.customGuidance ? `Additional guidance: ${req.customGuidance.slice(0, 500)}` : '',
    '',
    referenceBlock,
  ]
    .filter(Boolean)
    .join('\n');

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  let rawText = '';
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: systemInstruction,
      input: userPrompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: QUESTION_BATCH_SCHEMA,
      },
      store: false,
    });
    rawText = (interaction.output_text || '').trim();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Upstream AI request failed.';
    throw new AiServiceError(`AI generation failed: ${msg}`, 502);
  }

  if (!rawText) {
    throw new AiServiceError('AI returned an empty response. Please try again.', 502);
  }

  let parsed: { questions?: unknown[] };
  try {
    parsed = JSON.parse(rawText) as { questions?: unknown[] };
  } catch {
    throw new AiServiceError('AI returned malformed JSON output. Please try again.', 502);
  }

  if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
    throw new AiServiceError('AI did not return any draft questions.', 502);
  }

  const normalized: GeneratedQuestionDraft[] = [];
  for (const item of parsed.questions) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const stem = String(obj.stem || '').trim();
    const optionA = String(obj.optionA || '').trim();
    const optionB = String(obj.optionB || '').trim();
    const optionC = String(obj.optionC || '').trim();
    const optionD = String(obj.optionD || '').trim();
    const explanation = String(obj.explanation || '').trim();
    if (!stem || !optionA || !optionB || !optionC || !optionD) continue;

    normalized.push({
      stem: stem.slice(0, 1200),
      optionA: optionA.slice(0, 400),
      optionB: optionB.slice(0, 400),
      optionC: optionC.slice(0, 400),
      optionD: optionD.slice(0, 400),
      correctOption: sanitizeOptionLetter(obj.correctOption),
      explanation: (explanation || 'Explanation pending reviewer confirmation.').slice(0, 1000),
      difficulty: sanitizeDifficulty(obj.difficulty, req.difficulty),
      sourceReference: String(
        obj.sourceReference ||
          (req.referenceChunkLabel
            ? `${req.referenceBookTitle || 'Reference'} — ${req.referenceChunkLabel}`
            : `${req.subjectCode} Syllabus (${req.topicName})`)
      ).slice(0, 240),
    });
  }

  if (normalized.length === 0) {
    throw new AiServiceError('Generated items were incomplete and could not be saved.', 502);
  }

  return normalized;
}
