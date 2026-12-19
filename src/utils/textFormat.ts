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

const PROGRAMME_ALIASES: Record<string, string[]> = {
  cs: ['computer science'],
  se: ['software engineering'],
  it: ['information technology'],
  cyber: ['cyber security'],
  him: ['health information management'],
  mls: ['medical laboratory science'],
  mbbs: ['medicine and surgery'],
  bds: ['dentistry'],
  llb: ['law'],
  eee: ['electrical', 'electronics engineering'],
  masscomm: ['mass communication'],
};

/**
 * Filters and ranks university programmes as the candidate types.
 * Supports prefix matching, multi-word out-of-order queries, faculty matching,
 * and common Nigerian programme acronyms (e.g., MLS, HIM, MBBS, CS, LLB).
 */
export function filterAndRankDepartments<T extends { name: string; faculty: string }>(
  departments: T[],
  rawQuery: string,
): T[] {
  const q = normalizeLookupKey(rawQuery);
  if (!q) {
    return [...departments].sort((a, b) => {
      const facCmp = a.faculty.localeCompare(b.faculty);
      return facCmp !== 0 ? facCmp : a.name.localeCompare(b.name);
    });
  }

  const tokens = q.split(' ').filter(Boolean);
  const aliasPhrases = PROGRAMME_ALIASES[q] ?? [];

  const ranked: { item: T; score: number }[] = [];
  for (const item of departments) {
    const nameKey = normalizeLookupKey(item.name);
    const facKey = normalizeLookupKey(item.faculty);
    const combinedKey = `${nameKey} ${facKey}`;
    const nameWords = nameKey.split(' ').filter(Boolean);
    const acronym = nameWords
      .filter((w) => !SMALL_WORDS.has(w))
      .map((w) => w[0])
      .join('');

    let score = -1;
    if (nameKey === q) {
      score = 0;
    } else if (nameKey.startsWith(q)) {
      score = 1;
    } else if (
      aliasPhrases.some((phrase) => nameKey.includes(phrase)) ||
      (q.length >= 2 && acronym.startsWith(q))
    ) {
      score = 2;
    } else if (nameWords.some((word) => word.startsWith(q))) {
      score = 3;
    } else if (nameKey.includes(q)) {
      score = 4;
    } else if (tokens.every((tok) => nameKey.includes(tok))) {
      score = 5;
    } else if (tokens.every((tok) => combinedKey.includes(tok))) {
      score = 6;
    }

    if (score >= 0) {
      ranked.push({ item, score });
    }
  }

  ranked.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return a.item.name.localeCompare(b.item.name);
  });

  return ranked.map((r) => r.item);
}
