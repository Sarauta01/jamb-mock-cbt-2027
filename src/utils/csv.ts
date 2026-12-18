import type { CsvStatusOverride, OptionLetter, QuestionFull, QuestionStatus } from '../types/cbt.ts';
import {
  isValidEntityId,
  sanitizeImageUrl,
  sanitizeTopicNameForSubject,
  stripLegacyDemoPrefix,
  validateQuestionInput,
} from './validation.ts';

export const QUESTION_CSV_HEADERS = [
  'subject_code',
  'topic_name',
  'stem',
  'option_a',
  'option_b',
  'option_c',
  'option_d',
  'correct_option',
  'explanation',
  'image_url',
  'status',
] as const;

export const QUESTION_EXPORT_CSV_HEADERS = [
  'question_id',
  ...QUESTION_CSV_HEADERS,
] as const;

export function normalizeStemForMatch(stem: string): string {
  return stem.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  const normalized = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const next = normalized[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField);
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim() !== ''));
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeCsv(headers: readonly string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

export function generateQuestionImportTemplateCsv(): string {
  return serializeCsv(QUESTION_CSV_HEADERS, [
    [
      'ENG',
      'Lexis and Structure',
      'Choose the option nearest in meaning to the underlined word: The committee reached an AMICABLE settlement.',
      'hostile',
      'friendly',
      'costly',
      'delayed',
      'B',
      '"Amicable" means characterized by friendliness and absence of discord.',
      '',
      'draft',
    ],
    [
      'MTH',
      'Algebra',
      'If 3x - 7 = 14, find the value of x.',
      '5',
      '6',
      '7',
      '8',
      'C',
      'Adding 7 to both sides gives 3x = 21, so x = 7.',
      '',
      'published',
    ],
  ]);
}

export interface ParsedCsvQuestionRow {
  rowNumber: number;
  questionId?: string;
  subjectCode: string;
  topicName: string;
  stem: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: OptionLetter;
  explanation: string;
  imageUrl: string;
  status: QuestionStatus;
}

export interface CsvImportParseResult {
  validRows: ParsedCsvQuestionRow[];
  errors: { rowNumber: number; message: string }[];
}

export function parseQuestionImportCsv(
  csvText: string,
  subjectCodeToId: Record<string, string>,
  statusOverride: CsvStatusOverride = 'csv',
  rowStatuses?: Record<number, QuestionStatus>,
): CsvImportParseResult {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return {
      validRows: [],
      errors: [{ rowNumber: 1, message: 'CSV must include a header row and at least one question row.' }],
    };
  }

  const headerMap = new Map<string, number>();
  rows[0].forEach((col, idx) => {
    headerMap.set(col.trim().toLowerCase(), idx);
  });

  const requiredCols = ['subject_code', 'stem', 'option_a', 'option_b', 'option_c', 'option_d', 'correct_option'];
  const missingCols = requiredCols.filter((c) => !headerMap.has(c));
  if (missingCols.length > 0) {
    return {
      validRows: [],
      errors: [{ rowNumber: 1, message: `Missing required CSV columns: ${missingCols.join(', ')}` }],
    };
  }

  const getCol = (row: string[], col: string): string => {
    const idx = headerMap.get(col);
    return idx === undefined ? '' : (row[idx] ?? '').trim();
  };

  const validRows: ParsedCsvQuestionRow[] = [];
  const errors: { rowNumber: number; message: string }[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const rowNumber = i + 1;
    const rawId = getCol(row, 'question_id') || getCol(row, 'id');
    const questionId = rawId && isValidEntityId(rawId) ? rawId : undefined;
    const subjectCode = getCol(row, 'subject_code').toUpperCase();
    const subjectId = subjectCodeToId[subjectCode];
    if (!subjectId) {
      errors.push({ rowNumber, message: `Unknown subject_code "${subjectCode}".` });
      continue;
    }

    const topicName = sanitizeTopicNameForSubject(subjectId, getCol(row, 'topic_name') || 'General');
    const stem = stripLegacyDemoPrefix(getCol(row, 'stem'));
    const optionA = getCol(row, 'option_a');
    const optionB = getCol(row, 'option_b');
    const optionC = getCol(row, 'option_c');
    const optionD = getCol(row, 'option_d');
    const correctRaw = getCol(row, 'correct_option').toUpperCase();
    const explanation = getCol(row, 'explanation') || 'Reviewed by platform administrator.';
    const imageUrl = sanitizeImageUrl(getCol(row, 'image_url'));
    const statusRaw = (getCol(row, 'status') || 'draft').toLowerCase();
    const rowStatus: QuestionStatus =
      statusRaw === 'published' ||
      statusRaw === 'approved' ||
      statusRaw === 'validation' ||
      statusRaw === 'archived'
        ? statusRaw
        : 'draft';
    const explicitRowStatus = rowStatuses?.[rowNumber];
    const status: QuestionStatus = explicitRowStatus
      ? explicitRowStatus
      : statusOverride && statusOverride !== 'csv'
      ? statusOverride
      : rowStatus;

    const validation = validateQuestionInput({
      subjectId,
      topicId: 'topic_csv',
      stem,
      optionA,
      optionB,
      optionC,
      optionD,
      correctOption: correctRaw as OptionLetter,
      explanation,
      imageUrl,
      status,
    });

    if (!validation.valid) {
      errors.push({ rowNumber, message: validation.errors.join(' ') });
      continue;
    }

    validRows.push({
      rowNumber,
      ...(questionId ? { questionId } : {}),
      subjectCode,
      topicName,
      stem,
      optionA,
      optionB,
      optionC,
      optionD,
      correctOption: correctRaw as OptionLetter,
      explanation,
      imageUrl,
      status,
    });
  }

  return { validRows, errors };
}

export function buildQuestionExportCsv(
  questions: QuestionFull[],
  subjectIdToCode: Record<string, string>,
  topicIdToName: Record<string, string> = {},
): string {
  return serializeCsv(
    QUESTION_EXPORT_CSV_HEADERS,
    questions.map((q) => [
      q.id,
      subjectIdToCode[q.subjectId] ?? q.subjectId,
      topicIdToName[q.topicId] ?? q.topicId,
      q.stem,
      q.optionA,
      q.optionB,
      q.optionC,
      q.optionD,
      q.correctOption,
      q.explanation,
      q.imageUrl ?? '',
      q.status,
    ]),
  );
}
