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

  const safeCount = Math.min(Math.max(Math.round(req.count || 3), 1), 100);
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

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const MODEL_FALLBACK_CHAIN = [
    'gemini-helium',
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
  ] as const;

  const isTransientAiError = (err: unknown): { transient: boolean; quota: boolean; message: string } => {
    const rawMsg = err instanceof Error ? err.message : String(err || 'Upstream AI request failed.');
    const lower = rawMsg.toLowerCase();
    const status = (err as { status?: number; code?: number } | null)?.status ??
      (err as { code?: number } | null)?.code;
    const isAuthOrClient =
      status === 400 ||
      status === 401 ||
      status === 403 ||
      lower.includes('api_key_invalid') ||
      lower.includes('permission_denied') ||
      lower.includes('invalid_argument');
    if (isAuthOrClient) {
      return { transient: false, quota: false, message: rawMsg };
    }
    const isQuota =
      status === 429 || lower.includes('429') || lower.includes('resource_exhausted');
    const isTransient =
      status === 503 ||
      status === 504 ||
      status === 502 ||
      status === 500 ||
      isQuota ||
      lower.includes('503') ||
      lower.includes('unavailable') ||
      lower.includes('high demand') ||
      lower.includes('overloaded') ||
      lower.includes('temporarily') ||
      lower.includes('timeout') ||
      lower.includes('deadline');
    return { transient: isTransient, quota: isQuota, message: rawMsg };
  };

  const normalizeStemKey = (stem: string) =>
    stem.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  const requestBatch = async (
    batchCount: number,
    existingStems: string[],
  ): Promise<GeneratedQuestionDraft[]> => {
    const avoidBlock =
      existingStems.length > 0
        ? [
            'DO NOT repeat or closely paraphrase any of these already-generated questions:',
            ...existingStems.slice(-40).map((s, idx) => `${idx + 1}. ${s.slice(0, 95)}`),
          ].join('\n')
        : '';

    const userPrompt = [
      `Generate exactly ${batchCount} original, distinct UTME mock practice draft questions.`,
      `Subject: ${req.subjectName} (${req.subjectCode})`,
      `Topic: ${req.topicName}${req.subtopic ? ` | Subtopic: ${req.subtopic}` : ''}`,
      `Difficulty: ${req.difficulty}`,
      `Style: ${styleDesc}`,
      req.customGuidance ? `Additional guidance: ${req.customGuidance.slice(0, 500)}` : '',
      avoidBlock,
      '',
      referenceBlock,
    ]
      .filter(Boolean)
      .join('\n');

    let rawText = '';
    let lastFailure: { transient: boolean; quota: boolean; message: string } | null = null;

    outer: for (let m = 0; m < MODEL_FALLBACK_CHAIN.length; m++) {
      const model = MODEL_FALLBACK_CHAIN[m];
      const maxAttempts = 2;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const interaction = await ai.interactions.create({
            model,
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
          if (rawText) {
            break outer;
          }
          lastFailure = { transient: true, quota: false, message: 'AI returned an empty response.' };
        } catch (err) {
          const info = isTransientAiError(err);
          lastFailure = info;
          if (!info.transient) {
            throw new AiServiceError(`AI generation failed: ${info.message}`, 502);
          }
          console.warn(
            `AI draft generation attempt ${attempt}/${maxAttempts} failed on ${model}: ${info.message}`,
          );
          if (attempt < maxAttempts) {
            await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
          }
        }
      }
    }

    if (!rawText) {
      if (lastFailure?.quota) {
        throw new AiServiceError(
          'AI question generation is temporarily rate-limited. Please wait a moment and try again.',
          429,
        );
      }
      if (lastFailure?.transient) {
        throw new AiServiceError(
          'The AI service is temporarily experiencing high demand. Please wait a moment and try again.',
          503,
        );
      }
      throw new AiServiceError(
        `AI generation failed: ${lastFailure?.message || 'Empty response received.'}`,
        502,
      );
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

    const batchItems: GeneratedQuestionDraft[] = [];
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

      batchItems.push({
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
              : `${req.subjectCode} Syllabus (${req.topicName})`),
        ).slice(0, 240),
      });
    }
    return batchItems;
  };

  const BATCH_SIZE = 10;
  const collected: GeneratedQuestionDraft[] = [];
  const seenKeys = new Set<string>();
  const maxBatches = Math.ceil(safeCount / BATCH_SIZE) + 1;
  let batchIndex = 0;

  while (collected.length < safeCount && batchIndex < maxBatches) {
    batchIndex++;
    const remaining = safeCount - collected.length;
    const toRequest = Math.min(remaining, BATCH_SIZE);
    let batchResult: GeneratedQuestionDraft[] = [];
    try {
      batchResult = await requestBatch(
        toRequest,
        collected.map((q) => q.stem),
      );
    } catch (err) {
      if (collected.length > 0 && err instanceof AiServiceError && (err.status === 503 || err.status === 429)) {
        break;
      }
      throw err;
    }

    let added = 0;
    for (const item of batchResult) {
      const key = normalizeStemKey(item.stem);
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);
      collected.push(item);
      added++;
      if (collected.length >= safeCount) break;
    }
    if (added === 0) break;
  }

  if (collected.length === 0) {
    throw new AiServiceError('Generated items were incomplete and could not be saved.', 502);
  }

  return collected;
}
