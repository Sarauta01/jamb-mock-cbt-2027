const SMALL_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'but',
  'by',
  'for',
  'in',
  'nor',
  'of',
  'on',
  'or',
  'the',
  'to',
  'up',
  'with',
]);

const KNOWN_ACRONYMS: Record<string, string> = {
  ict: 'ICT',
  it: 'IT',
  ai: 'AI',
  gis: 'GIS',
  mls: 'MLS',
  him: 'HIM',
  bds: 'BDS',
  mbbs: 'MBBS',
  llb: 'LL.B',
  'll.b': 'LL.B',
  bsc: 'B.Sc',
  'b.sc': 'B.Sc',
  beng: 'B.Eng',
  'b.eng': 'B.Eng',
  bed: 'B.Ed',
  'b.ed': 'B.Ed',
  ba: 'B.A',
  'b.a': 'B.A',
  ed: 'Ed',
  utme: 'UTME',
  jamb: 'JAMB',
  ibass: 'IBASS',
  crs: 'CRS',
  irs: 'IRS',
  phe: 'PHE',
  tv: 'TV',
  pr: 'PR',
};

function formatToken(rawToken: string, isFirstOrLast: boolean): string {
  // Preserve surrounding parentheses/punctuation while casing inner word
  const match = rawToken.match(/^([^A-Za-z0-9.]*)(.*?)([^A-Za-z0-9.]*)$/);
  if (!match) return rawToken;
  const [, prefix, core, suffix] = match;
  if (!core) return rawToken;

  // Handle hyphenated words like "Biomedical-Engineering" or "Socio-Economic"
  if (core.includes('-')) {
    const parts = core.split('-');
    return (
      prefix +
      parts
        .map((part, idx) => formatToken(part, isFirstOrLast || idx === 0 || idx === parts.length - 1))
        .join('-') +
      suffix
    );
  }

  // Handle slash-separated words like "Film/Television"
  if (core.includes('/')) {
    const parts = core.split('/');
    return prefix + parts.map((part) => formatToken(part, true)).join('/') + suffix;
  }

  const lower = core.toLowerCase();
  if (KNOWN_ACRONYMS[lower]) {
    return prefix + KNOWN_ACRONYMS[lower] + suffix;
  }

  // Check word ending with dot stripped of trailing period if it matches acronym
  const trimmedDot = lower.replace(/\.$/, '');
  if (KNOWN_ACRONYMS[trimmedDot] && core.endsWith('.')) {
    return prefix + KNOWN_ACRONYMS[trimmedDot] + '.' + suffix;
  }

  if (!isFirstOrLast && SMALL_WORDS.has(lower)) {
    return prefix + lower + suffix;
  }

  return prefix + lower.charAt(0).toUpperCase() + lower.slice(1) + suffix;
}

/**
 * Formats department, programme, and person names into professional Title Case.
 * Examples:
 * - "health Information MANAGEMENT" -> "Health Information Management"
 * - "medicine and surgery" -> "Medicine and Surgery"
 * - "computer science (ict)" -> "Computer Science (ICT)"
 */
export function formatProfessionalTitleCase(input: string): string {
  const collapsed = input.replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';

  const tokens = collapsed.split(' ');
  return tokens
    .map((token, idx) => formatToken(token, idx === 0 || idx === tokens.length - 1))
    .join(' ');
}

/**
 * Normalizes a label for duplicate/matching comparisons.
 */
export function normalizeLookupKey(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
