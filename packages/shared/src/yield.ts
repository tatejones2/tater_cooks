export type ParsedYield = {
  baseServings: number | null;
  yieldUnit: string | null;
  originalYield: string | null;
  warning?: string;
};

const PEOPLE_WORDS = /^(?:servings?|serves|people|persons?|portions?|adults?|guests?|plates?|bowls?)\b\.?/i;
const WORD_NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };

export const MAX_PEOPLE = 100;
export const MAX_YIELD = 1000;

/**
 * Interpret a recipe yield ("4", "Serves 4", "12 cookies", ["4", "4 servings"], "4-6").
 * People-based yields leave yieldUnit null. Ranges and unparseable yields stay unset with a
 * warning so the cook confirms them before scaling.
 */
export function parseYield(input: unknown): ParsedYield {
  if (input == null || input === '') return { baseServings: null, yieldUnit: null, originalYield: null };
  if (typeof input === 'number') {
    return Number.isInteger(input) && input > 0 && input <= MAX_YIELD
      ? { baseServings: input, yieldUnit: null, originalYield: String(input) }
      : { baseServings: null, yieldUnit: null, originalYield: String(input), warning: 'Could not read the yield; please set servings.' };
  }
  if (Array.isArray(input)) {
    const strings = input.map((v) => (typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : '')).filter(Boolean);
    if (!strings.length) return { baseServings: null, yieldUnit: null, originalYield: null };
    // Prefer the most descriptive entry ("24 cookies" over "24").
    const best = [...strings].sort((a, b) => b.length - a.length)[0]!;
    return parseYield(best);
  }
  if (typeof input !== 'string') return { baseServings: null, yieldUnit: null, originalYield: null };

  const original = input.replace(/\s+/g, ' ').trim().slice(0, 120);
  let text = original
    .replace(/^(?:serves|servings?|yields?|makes|portions?|feeds|for|about|approximately|approx\.?)\s*[:\-–]?\s*/i, '')
    .replace(/^(?:about|approximately|approx\.?|up to)\s+/i, '');
  const word = /^([a-z]+)\b/i.exec(text);
  if (word && WORD_NUMBERS[word[1]!.toLowerCase()]) text = WORD_NUMBERS[word[1]!.toLowerCase()] + text.slice(word[0].length);

  if (/^\d*\s*(?:\d+\s*\/\s*\d+|\.\d|[½⅓⅔¼¾⅛])/.test(text) && !/^\d+\s+[a-z]/i.test(text)) {
    return { baseServings: null, yieldUnit: null, originalYield: original, warning: `The yield (“${original}”) isn’t a whole number of servings. Set the servings you want to scale by.` };
  }
  const range = /^(\d+)\s*(?:-|–|—|to|or)\s*(\d+)\s*(.*)$/i.exec(text);
  if (range) {
    return {
      baseServings: null,
      yieldUnit: unitFrom(range[3]!),
      originalYield: original,
      warning: `The yield is a range (${range[1]}–${range[2]}). Confirm the base servings before scaling.`,
    };
  }
  const m = /^(\d+)\s*(.*)$/.exec(text);
  if (!m) return { baseServings: null, yieldUnit: null, originalYield: original, warning: 'Could not read the yield; please set servings.' };
  const n = Number(m[1]);
  const unit = unitFrom(m[2]!);
  const max = unit ? MAX_YIELD : MAX_PEOPLE;
  if (!(n > 0 && n <= max)) {
    return { baseServings: null, yieldUnit: unit, originalYield: original, warning: 'The yield looks unusual; please confirm servings.' };
  }
  return { baseServings: n, yieldUnit: unit, originalYield: original };
}

function unitFrom(rest: string): string | null {
  let t = rest.replace(/\([^)]*\)/g, '').replace(/[.,;:!]+$/, '').trim();
  t = t.replace(/^(?:x\s+)?/, '');
  if (!t || PEOPLE_WORDS.test(t)) return null;
  t = t.replace(/^(?:servings?\s+)?(?:of\s+)?/i, '').split(/\s*[,;/|]\s*/)[0]!.trim();
  return t ? t.toLowerCase().slice(0, 40) : null;
}

export function yieldLabel(baseServings: number | null, yieldUnit: string | null): string | null {
  if (!baseServings) return null;
  return yieldUnit ? `Makes ${baseServings} ${yieldUnit}` : `Serves ${baseServings}`;
}
