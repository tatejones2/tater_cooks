import {
  type FractionStyle,
  type Quantity,
  UNQUANTIFIED,
  formatQuantity,
  normalizeFractions,
  quantityIsValid,
  quantityIsWhole,
  quantityUpperValue,
  readLeadingQuantity,
  scaleQuantity,
} from './quantity';
import { type Rational, ONE, compare, rational } from './rational';
import { UNIT_MODIFIERS, inflectUnit, lookupUnit, matchUnitAt, unitInfoFor } from './units';

export type SecondaryMeasure = { quantity: Quantity; unit: string | null };

export type Ingredient = {
  id: string;
  rawText: string;
  quantity: Quantity;
  unit: string | null;
  name: string;
  preparation: string | null;
  /** Size of one package, e.g. "14 oz". Never scaled; the package count is. */
  packageSize: string | null;
  /** An alternate measure written alongside, e.g. the "(250 g)" in "2 cups (250 g) flour". Scaled. */
  secondary: SecondaryMeasure | null;
  group: string | null;
  needsReview: boolean;
};

export type ParsedIngredientFields = Omit<Ingredient, 'id' | 'group'>;

/** Remove list bullets, checkbox glyphs and stray whitespace that importers drag in. */
export function cleanIngredientText(raw: string): string {
  return raw
    .replace(/[\u00a0\u2009\u202f]/g, ' ')
    .replace(/^\s*(?:(?:[-*•·▪◦‣○●▢☐□✓✔]|\[\s?[xX]?\s?\])\s*)+/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const PACKAGE_SIZE_UNIT = String.raw`(?:fl\.?\s?oz|oz|ounces?|lbs?|pounds?|g|grams?|kg|ml|millilit(?:er|re)s?|l|lit(?:er|re)s?|cl|inch(?:es)?|in|cm|count|ct)\.?`;
const MEASURE_RE = new RegExp(String.raw`^\d+(?:[.,/]\d+)?(?:\s?-\s?\d+(?:[./]\d+)?)?\s?-?\s?${PACKAGE_SIZE_UNIT}$`, 'i');

function isMeasure(text: string): boolean {
  return MEASURE_RE.test(normalizeFractions(text.trim()));
}

/** Split "name, preparation" on the first comma outside parentheses, and lift trailing notes. */
function splitNamePreparation(text: string): { name: string; preparation: string | null } {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const name = text.slice(0, i).trim();
      const preparation = text.slice(i + 1).trim();
      if (name) return { name, preparation: preparation || null };
    }
  }
  // Trailing parenthetical note: "butter (softened)" → name "butter", preparation "softened".
  const paren = /^(.*\S)\s*\(([^()]+)\)$/.exec(text.trim());
  if (paren && !/\d/.test(paren[2]!)) return { name: paren[1]!.trim(), preparation: paren[2]!.trim() };
  // Trailing "to taste" / "as needed" / "for garnish" / "optional"
  const tail = /^(.*\S)\s+((?:to taste|as needed|as required|for (?:garnish|serving|dusting|greasing|frying|topping)|optional)\b.*)$/i.exec(text.trim());
  if (tail) return { name: tail[1]!.replace(/,\s*$/, '').trim(), preparation: tail[2]!.trim() };
  return { name: text.trim(), preparation: null };
}

function unquantified(rawText: string, body: string): ParsedIngredientFields {
  const { name, preparation } = splitNamePreparation(body);
  // A number we could not interpret ("Juice of 1 lemon", "2% milk") means it may need adjusting by hand.
  return {
    rawText,
    quantity: UNQUANTIFIED,
    unit: null,
    name: name || body,
    preparation,
    packageSize: null,
    secondary: null,
    needsReview: /\d/.test(body),
  };
}

/**
 * Parse one ingredient line. The parser is deliberately conservative: anything it cannot read
 * confidently is returned unquantified with `needsReview` so the cook can fix it by hand,
 * rather than being guessed.
 */
export function parseIngredientLine(input: string): ParsedIngredientFields {
  const rawText = cleanIngredientText(input);
  const text = normalizeFractions(rawText).replace(/^(\d+)\s*([a-zA-Z])/, '$1 $2');

  let lead = readLeadingQuantity(text);
  // "a pinch of salt", "an 8 oz package"
  if (!lead) {
    const article = /^(an?)\s+/i.exec(text);
    if (article) {
      const after = text.slice(article[0].length);
      const words = after.split(/\s+/);
      const unitHere = matchUnitAt(words, 0) ?? (UNIT_MODIFIERS.has(words[0]?.toLowerCase() ?? '') ? matchUnitAt(words, 1) : undefined);
      const sizeFirst = /^\d/.test(after) && /^(\d[\d./]*\s?-?\s?[a-z.]+)\s+(\S+)/i.exec(after);
      if (unitHere || (sizeFirst && isMeasure(sizeFirst[1]!))) {
        lead = { quantity: { kind: 'exact', ...ONE }, rest: ' ' + after, consumedText: article[0] };
      }
    }
  }
  if (!lead) return unquantified(rawText, rawText);

  let rest = lead.rest;
  // Percentages and temperatures are not quantities.
  if (/^\s*(?:%|°|percent\b|degrees?\b)/i.test(rest)) return unquantified(rawText, rawText);
  if (/^\s*[/\\]/.test(rest)) return { ...unquantified(rawText, rawText), needsReview: true };
  if (!quantityIsValid(lead.quantity)) return { ...unquantified(rawText, rawText), needsReview: true };

  let packageSize: string | null = null;
  let secondary: SecondaryMeasure | null = null;
  let unit: string | null = null;
  rest = rest.trim();

  // "1 (14 oz) can tomatoes"
  let m = /^\(([^()]+)\)\s*/.exec(rest);
  if (m && isMeasure(m[1]!)) {
    packageSize = m[1]!.trim();
    rest = rest.slice(m[0].length);
  }
  // "2 x 400g tins tomatoes"
  m = /^[x×]\s*(\d[\d./]*\s?-?\s?[a-z.]+)\s+/i.exec(rest);
  if (!packageSize && m && isMeasure(m[1]!)) {
    packageSize = m[1]!.trim();
    rest = rest.slice(m[0].length);
  }
  // "1 14-oz can tomatoes" / "2 14 ounce cans"
  m = /^(\d[\d./]*\s?-?\s?[a-z.]+)\s+(\S+)/i.exec(rest);
  if (!packageSize && m && isMeasure(m[1]!) && lookupUnit(m[2]!.replace(/[.,]$/, ''))?.kind === 'container') {
    packageSize = m[1]!.trim();
    rest = rest.slice(m[1]!.length).trim();
  }

  const words = rest.split(/\s+/).filter(Boolean);
  let consumed = 0;
  const direct = matchUnitAt(words, 0);
  if (direct) {
    unit = words.slice(0, direct.length).join(' ').replace(/,$/, '');
    consumed = direct.length;
  } else if (words.length > 1 && UNIT_MODIFIERS.has(words[0]!.toLowerCase())) {
    const after = matchUnitAt(words, 1);
    if (after) {
      unit = words.slice(0, 1 + after.length).join(' ').replace(/,$/, '');
      consumed = 1 + after.length;
    }
  }
  if (unit) unit = unit.replace(/\.$/, '') || unit;
  rest = words.slice(consumed).join(' ');

  // "1 can (14 oz) tomatoes" or "2 cups (250 g) flour"
  m = /^\(([^()]+)\)\s*/.exec(rest);
  if (m && isMeasure(m[1]!)) {
    const info = unitInfoFor(unit);
    if (info?.kind === 'container' && !packageSize) {
      packageSize = m[1]!.trim();
      rest = rest.slice(m[0].length);
    } else if (unit) {
      const inner = normalizeFractions(m[1]!.trim()).replace(/^(\d+(?:\.\d+)?)\s*([a-zA-Z])/, '$1 $2');
      const sec = readLeadingQuantity(inner);
      if (sec && quantityIsValid(sec.quantity)) {
        const secUnit = sec.rest.trim().replace(/\.$/, '');
        secondary = { quantity: sec.quantity, unit: secUnit || null };
        rest = rest.slice(m[0].length);
      }
    }
  }

  rest = rest.replace(/^of\s+/i, '').trim();
  if (!rest) {
    // A quantity with nothing after it ("2 cups") is incomplete.
    return { ...unquantified(rawText, rawText), needsReview: true };
  }
  const { name, preparation } = splitNamePreparation(rest);
  return {
    rawText,
    quantity: lead.quantity,
    unit,
    name,
    preparation,
    packageSize,
    secondary,
    needsReview: false,
  };
}

// ---------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------

const IRREGULAR_PLURALS: Record<string, string> = {
  leaf: 'leaves', loaf: 'loaves', half: 'halves', knife: 'knives', potato: 'potatoes', tomato: 'tomatoes',
  mango: 'mangoes', person: 'people', child: 'children', mouse: 'mice', calf: 'calves', shelf: 'shelves',
};
const IRREGULAR_SINGULARS = Object.fromEntries(Object.entries(IRREGULAR_PLURALS).map(([s, p]) => [p, s]));

function matchCase(source: string, target: string): string {
  return source[0] && source[0] === source[0].toUpperCase() && source[0] !== source[0].toLowerCase()
    ? target[0]!.toUpperCase() + target.slice(1)
    : target;
}

export function pluralizeWord(word: string): string {
  const lower = word.toLowerCase();
  if (!/^[a-z]+$/.test(lower)) return word;
  if (IRREGULAR_PLURALS[lower]) return matchCase(word, IRREGULAR_PLURALS[lower]!);
  if (IRREGULAR_SINGULARS[lower]) return word;
  if (lower.endsWith('s') && !lower.endsWith('ss')) return word; // already plural, or a mass noun like "hummus"
  if (/(?:ss|x|z|ch|sh)$/.test(lower)) return word + 'es';
  if (/[^aeiou]y$/.test(lower)) return word.slice(0, -1) + 'ies';
  return word + 's';
}

export function singularizeWord(word: string): string {
  const lower = word.toLowerCase();
  if (!/^[a-z]+$/.test(lower)) return word;
  if (IRREGULAR_SINGULARS[lower]) return matchCase(word, IRREGULAR_SINGULARS[lower]!);
  if (/(?:us|ss|is)$/.test(lower)) return word;
  if (lower.endsWith('ies') && lower.length > 4) return word.slice(0, -3) + 'y';
  if (/(?:ches|shes|xes|zes|sses)$/.test(lower)) return word.slice(0, -2);
  if (lower.endsWith('oes')) return word.slice(0, -2);
  if (lower.endsWith('s')) return word.slice(0, -1);
  return word;
}

/** Inflect the head noun of an unmeasured countable ("2 large eggs" → "1 large egg"). */
function inflectName(name: string, plural: boolean): string {
  const m = /^(.*?)([A-Za-z]+)(\s*\(.*\))?$/.exec(name);
  if (!m) return name;
  const word = plural ? pluralizeWord(m[2]!) : singularizeWord(m[2]!);
  return `${m[1]}${word}${m[3] ?? ''}`;
}

export type IngredientDisplay = {
  /** The amount portion, e.g. "1 1/2 (14 oz) cans" — highlighted in the UI. */
  amount: string | null;
  /** Everything after the amount, e.g. "diced tomatoes, drained". */
  label: string;
  /** Full display string. */
  text: string;
  approximate: boolean;
  /** True when this line was not scaled because it is unquantified or needs review. */
  unscaled: boolean;
  /** A countable item scaled to a fractional amount (e.g. 1½ eggs). */
  fractionalCount: boolean;
};

export function isScalable(ing: Pick<Ingredient, 'quantity' | 'needsReview'>): boolean {
  return ing.quantity.kind !== 'unquantified' && !ing.needsReview && quantityIsValid(ing.quantity);
}

export function formatIngredient(
  ing: Pick<Ingredient, 'rawText' | 'quantity' | 'unit' | 'name' | 'preparation' | 'packageSize' | 'secondary' | 'needsReview'>,
  factor: Rational = ONE,
  opts: { style?: FractionStyle } = {},
): IngredientDisplay {
  if (!isScalable(ing)) {
    return { amount: null, label: ing.rawText, text: ing.rawText, approximate: false, unscaled: true, fractionalCount: false };
  }
  const info = unitInfoFor(ing.unit);
  const scaled = scaleQuantity(ing.quantity, factor);
  const formatted = formatQuantity(scaled, { metric: info?.metric, style: opts.style })!;
  const upper = quantityUpperValue(scaled) ?? 0;
  const baseUpper = quantityUpperValue(ing.quantity) ?? 0;
  const plural = upper > 1;

  const amountParts = [(formatted.approximate ? '≈ ' : '') + formatted.text];
  if (ing.packageSize) amountParts.push(`(${ing.packageSize})`);
  if (ing.unit) amountParts.push(inflectUnit(ing.unit, plural));

  let approximate = formatted.approximate;
  let secondaryText = '';
  if (ing.secondary && ing.secondary.quantity.kind !== 'unquantified') {
    const secInfo = unitInfoFor(ing.secondary.unit);
    const sec = formatQuantity(scaleQuantity(ing.secondary.quantity, factor), { metric: secInfo?.metric ?? true, style: opts.style })!;
    approximate ||= sec.approximate;
    secondaryText = `(${sec.approximate ? '≈ ' : ''}${sec.text}${ing.secondary.unit ? ' ' + ing.secondary.unit : ''})`;
  }

  let name = ing.name;
  const countable = !ing.unit || info?.kind === 'count' || info?.kind === 'container';
  if (!ing.unit && (baseUpper > 1) !== plural) name = inflectName(name, plural);

  const label = [secondaryText, name].filter(Boolean).join(' ') + (ing.preparation ? `, ${ing.preparation}` : '');
  const amount = amountParts.join(' ');
  return {
    amount,
    label,
    text: `${amount} ${label}`,
    approximate,
    unscaled: false,
    fractionalCount: countable && !quantityIsWhole(scaled),
  };
}

/** Build canonical text from structured fields (used when the cook edits fields directly). */
export function ingredientToText(ing: Pick<Ingredient, 'rawText' | 'quantity' | 'unit' | 'name' | 'preparation' | 'packageSize' | 'secondary' | 'needsReview'>): string {
  if (ing.quantity.kind === 'unquantified') {
    return [ing.name, ing.preparation].filter(Boolean).join(', ');
  }
  return formatIngredient({ ...ing, needsReview: false }, ONE, { style: 'ascii' }).text;
}

export function scaleFactor(requested: number, base: number): Rational {
  return rational(requested, base);
}

export function factorIsOne(f: Rational): boolean {
  return compare(f, ONE) === 0;
}
