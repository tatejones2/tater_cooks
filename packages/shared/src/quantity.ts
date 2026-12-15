import {
  type Rational,
  add,
  compare,
  fromDecimalString,
  isInteger,
  multiply,
  rational,
  toNumber,
} from './rational';

export type Quantity =
  | { kind: 'exact'; numerator: number; denominator: number }
  | { kind: 'range'; min: Rational; max: Rational }
  | { kind: 'unquantified' };

export const UNQUANTIFIED: Quantity = { kind: 'unquantified' };

const UNICODE_FRACTIONS: Record<string, [number, number]> = {
  '½': [1, 2], '⅓': [1, 3], '⅔': [2, 3], '¼': [1, 4], '¾': [3, 4],
  '⅕': [1, 5], '⅖': [2, 5], '⅗': [3, 5], '⅘': [4, 5], '⅙': [1, 6], '⅚': [5, 6],
  '⅐': [1, 7], '⅛': [1, 8], '⅜': [3, 8], '⅝': [5, 8], '⅞': [7, 8], '⅑': [1, 9], '⅒': [1, 10],
};
const UNICODE_FRACTION_RE = new RegExp(`(\\d?)\\s*([${Object.keys(UNICODE_FRACTIONS).join('')}])`, 'g');

/** Replace Unicode vulgar fractions and fraction slashes with ASCII "n/d", keeping mixed numbers. */
export function normalizeFractions(text: string): string {
  return text
    .replace(/\s*\u2044\s*/g, '/')
    .replace(UNICODE_FRACTION_RE, (_m, whole: string, glyph: string) => {
      const [n, d] = UNICODE_FRACTIONS[glyph]!;
      return whole ? `${whole} ${n}/${d}` : `${n}/${d}`;
    });
}

/** A single number: "1 1/2", "1-1/2", "3/4", "0.5", ".5", "2". */
export const NUMBER_SOURCE = String.raw`(?:\d+\s+\d+\/\d+|\d+-\d+\/\d+|\d+\/\d+|\d*\.\d+|\d+)`;
const RANGE_SEP_SOURCE = String.raw`\s*(?:-|–|—|to|or)\s*`;

export function parseNumber(text: string): Rational | undefined {
  const t = text.trim();
  let m = /^(\d+)[\s-]+(\d+)\/(\d+)$/.exec(t);
  if (m) {
    const d = Number(m[3]);
    if (d === 0) return undefined;
    return add(rational(Number(m[1])), rational(Number(m[2]), d));
  }
  m = /^(\d+)\/(\d+)$/.exec(t);
  if (m) {
    const d = Number(m[2]);
    if (d === 0) return undefined;
    return rational(Number(m[1]), d);
  }
  if (/^\d*\.?\d+$/.test(t)) return fromDecimalString(t);
  return undefined;
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

export type LeadingQuantity = { quantity: Quantity; rest: string; consumedText: string };

/**
 * Read a quantity (number or range) from the start of `text` (already fraction-normalised).
 * Returns undefined when the text does not start with a quantity.
 */
export function readLeadingQuantity(text: string): LeadingQuantity | undefined {
  const rangeRe = new RegExp(`^(${NUMBER_SOURCE})(?:${RANGE_SEP_SOURCE}(${NUMBER_SOURCE}))?`, 'i');
  const m = rangeRe.exec(text);
  if (m) {
    const first = parseNumber(m[1]!);
    if (!first) return undefined;
    let quantity: Quantity;
    if (m[2]) {
      const second = parseNumber(m[2]);
      if (!second) return undefined;
      quantity = { kind: 'range', min: first, max: second };
    } else {
      quantity = { kind: 'exact', ...first };
    }
    return { quantity, rest: text.slice(m[0].length), consumedText: m[0] };
  }
  const w = /^([a-z]+)\b/i.exec(text);
  if (w) {
    const value = WORD_NUMBERS[w[1]!.toLowerCase()];
    if (value) return { quantity: { kind: 'exact', ...rational(value) }, rest: text.slice(w[0].length), consumedText: w[0] };
  }
  return undefined;
}

export function quantityIsValid(q: Quantity): boolean {
  if (q.kind === 'unquantified') return true;
  if (q.kind === 'exact') return q.denominator > 0 && q.numerator > 0;
  return q.min.denominator > 0 && q.max.denominator > 0 && q.min.numerator > 0 && compare(q.min, q.max) < 0;
}

export function scaleQuantity(q: Quantity, factor: Rational): Quantity {
  switch (q.kind) {
    case 'unquantified':
      return q;
    case 'exact':
      return { kind: 'exact', ...multiply(q, factor) };
    case 'range':
      return { kind: 'range', min: multiply(q.min, factor), max: multiply(q.max, factor) };
  }
}

/** Largest value of a quantity (used for plural decisions). */
export function quantityUpperValue(q: Quantity): number | null {
  if (q.kind === 'exact') return toNumber(q);
  if (q.kind === 'range') return toNumber(q.max);
  return null;
}

export function quantityIsWhole(q: Quantity): boolean {
  if (q.kind === 'exact') return isInteger(q);
  if (q.kind === 'range') return isInteger(q.min) && isInteger(q.max);
  return true;
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export type FractionStyle = 'unicode' | 'ascii';
export type FormattedNumber = { text: string; approximate: boolean };

const GLYPHS: Record<string, string> = {
  '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾',
  '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞',
};

const KITCHEN_DENOMINATORS = [2, 3, 4, 8];

function joinWholeFraction(whole: number, n: number, d: number, style: FractionStyle): string {
  if (n === 0) return String(whole);
  const frac = `${n}/${d}`;
  if (style === 'unicode' && GLYPHS[frac]) return whole ? `${whole}${GLYPHS[frac]}` : GLYPHS[frac]!;
  return whole ? `${whole} ${frac}` : frac;
}

function trimDecimal(value: number, places: number): string {
  return value.toFixed(places).replace(/\.?0+$/, '');
}

/**
 * Format a rational for a cook. Common kitchen fractions are exact; metric values use decimals;
 * anything else falls back to a close kitchen fraction or a rounded decimal, flagged approximate.
 */
export function formatRational(r: Rational, opts: { metric?: boolean; style?: FractionStyle } = {}): FormattedNumber {
  const style = opts.style ?? 'ascii';
  const value = toNumber(r);
  if (isInteger(r)) return { text: String(r.numerator), approximate: false };

  if (opts.metric) {
    // Terminating decimals with ≤2 places are exact (e.g. 2.5 kg, 0.75 l).
    const exact = Number.isInteger(value * 100) && Math.abs(value * 100 - Math.round(value * 100)) < 1e-9;
    if (exact) return { text: trimDecimal(value, 2), approximate: false };
    const text = value >= 10 ? String(Math.round(value)) : trimDecimal(value, value >= 1 ? 1 : 2);
    return { text, approximate: true };
  }

  const whole = Math.floor(value);
  const fracN = r.numerator - whole * r.denominator;
  if (KITCHEN_DENOMINATORS.includes(r.denominator) || (whole === 0 && r.denominator === 16 && fracN === 1)) {
    return { text: joinWholeFraction(whole, fracN, r.denominator, style), approximate: false };
  }

  // Nearest common kitchen fraction within 5% relative error.
  const fractional = value - whole;
  let best: { n: number; d: number; err: number } | undefined;
  for (const d of KITCHEN_DENOMINATORS) {
    const n = Math.round(fractional * d);
    const err = Math.abs(n / d - fractional);
    if (!best || err < best.err - 1e-12) best = { n, d, err };
  }
  if (best && Math.abs(whole + best.n / best.d - value) / value <= 0.05 && whole + best.n / best.d > 0) {
    const { d } = best;
    let { n } = best;
    let w = whole;
    if (n === d) {
      w += 1;
      n = 0;
    }
    const g = n === 0 ? 1 : gcdSmall(n, d);
    return { text: joinWholeFraction(w, n / g, d / g, style), approximate: true };
  }
  return { text: trimDecimal(value, value >= 10 ? 1 : 2), approximate: true };
}

function gcdSmall(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

export function formatQuantity(q: Quantity, opts: { metric?: boolean; style?: FractionStyle } = {}): FormattedNumber | null {
  if (q.kind === 'unquantified') return null;
  if (q.kind === 'exact') return formatRational(q, opts);
  const min = formatRational(q.min, opts);
  const max = formatRational(q.max, opts);
  return { text: `${min.text}–${max.text}`, approximate: min.approximate || max.approximate };
}

/** Parse a quantity typed into a structured field: "1 1/2", "2-3", "½", "" (unquantified). */
export function parseQuantityText(text: string): Quantity | undefined {
  const t = normalizeFractions(text.trim());
  if (!t) return UNQUANTIFIED;
  const lead = readLeadingQuantity(t);
  if (!lead || lead.rest.trim() !== '') return undefined;
  return quantityIsValid(lead.quantity) ? lead.quantity : undefined;
}
