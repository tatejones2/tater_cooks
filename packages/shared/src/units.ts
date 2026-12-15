/**
 * Unit vocabulary. Units are preserved as written (so "tablespoons" stays
 * "tablespoons"); this table only recognises them and inflects word units
 * between singular and plural when a scaled quantity crosses 1.
 */
export type UnitKind = 'volume' | 'mass' | 'container' | 'count' | 'small';

export type UnitInfo = {
  key: string;
  kind: UnitKind;
  /** Word forms that inflect, e.g. cup/cups. Abbreviations have no forms. */
  singular?: string;
  plural?: string;
  metric?: boolean;
};

type Def = { key: string; kind: UnitKind; words?: [string, string]; aliases: string[]; metric?: boolean; caseSensitive?: string[] };

const DEFS: Def[] = [
  { key: 'teaspoon', kind: 'volume', words: ['teaspoon', 'teaspoons'], aliases: ['tsp', 'tsps', 'tsp.', 'tspn', 'teas'], caseSensitive: ['t'] },
  { key: 'tablespoon', kind: 'volume', words: ['tablespoon', 'tablespoons'], aliases: ['tbsp', 'tbsps', 'tbs', 'tbl', 'tbl.', 'tblsp', 'tbsp.'], caseSensitive: ['T'] },
  { key: 'cup', kind: 'volume', words: ['cup', 'cups'], aliases: ['c', 'c.'] },
  { key: 'fluid ounce', kind: 'volume', words: ['fluid ounce', 'fluid ounces'], aliases: ['fl oz', 'fl. oz.', 'fl.oz.', 'fl oz.', 'floz'] },
  { key: 'pint', kind: 'volume', words: ['pint', 'pints'], aliases: ['pt', 'pts'] },
  { key: 'quart', kind: 'volume', words: ['quart', 'quarts'], aliases: ['qt', 'qts'] },
  { key: 'gallon', kind: 'volume', words: ['gallon', 'gallons'], aliases: ['gal'] },
  { key: 'milliliter', kind: 'volume', words: ['milliliter', 'milliliters'], aliases: ['ml', 'mls', 'millilitre', 'millilitres'], metric: true },
  { key: 'centiliter', kind: 'volume', words: ['centiliter', 'centiliters'], aliases: ['cl'], metric: true },
  { key: 'deciliter', kind: 'volume', words: ['deciliter', 'deciliters'], aliases: ['dl'], metric: true },
  { key: 'liter', kind: 'volume', words: ['liter', 'liters'], aliases: ['l', 'litre', 'litres', 'ltr'], metric: true },
  { key: 'ounce', kind: 'mass', words: ['ounce', 'ounces'], aliases: ['oz', 'oz.', 'ozs'] },
  { key: 'pound', kind: 'mass', words: ['pound', 'pounds'], aliases: ['lb', 'lbs', 'lb.', 'lbs.', '#'] },
  { key: 'milligram', kind: 'mass', words: ['milligram', 'milligrams'], aliases: ['mg', 'milligramme', 'milligrammes'], metric: true },
  { key: 'gram', kind: 'mass', words: ['gram', 'grams'], aliases: ['g', 'gr', 'grs', 'gm', 'gms', 'gramme', 'grammes'], metric: true },
  { key: 'kilogram', kind: 'mass', words: ['kilogram', 'kilograms'], aliases: ['kg', 'kgs', 'kilo', 'kilos', 'kilogramme', 'kilogrammes'], metric: true },
  { key: 'pinch', kind: 'small', words: ['pinch', 'pinches'], aliases: [] },
  { key: 'dash', kind: 'small', words: ['dash', 'dashes'], aliases: [] },
  { key: 'drop', kind: 'small', words: ['drop', 'drops'], aliases: [] },
  { key: 'splash', kind: 'small', words: ['splash', 'splashes'], aliases: [] },
  { key: 'smidgen', kind: 'small', words: ['smidgen', 'smidgens'], aliases: [] },
  { key: 'can', kind: 'container', words: ['can', 'cans'], aliases: [] },
  { key: 'tin', kind: 'container', words: ['tin', 'tins'], aliases: [] },
  { key: 'jar', kind: 'container', words: ['jar', 'jars'], aliases: [] },
  { key: 'package', kind: 'container', words: ['package', 'packages'], aliases: ['pkg', 'pkgs', 'pkg.', 'pack', 'packs', 'packet', 'packets'] },
  { key: 'bag', kind: 'container', words: ['bag', 'bags'], aliases: [] },
  { key: 'box', kind: 'container', words: ['box', 'boxes'], aliases: [] },
  { key: 'bottle', kind: 'container', words: ['bottle', 'bottles'], aliases: [] },
  { key: 'carton', kind: 'container', words: ['carton', 'cartons'], aliases: [] },
  { key: 'container', kind: 'container', words: ['container', 'containers'], aliases: [] },
  { key: 'envelope', kind: 'container', words: ['envelope', 'envelopes'], aliases: [] },
  { key: 'stick', kind: 'container', words: ['stick', 'sticks'], aliases: [] },
  { key: 'block', kind: 'container', words: ['block', 'blocks'], aliases: [] },
  { key: 'clove', kind: 'count', words: ['clove', 'cloves'], aliases: [] },
  { key: 'slice', kind: 'count', words: ['slice', 'slices'], aliases: [] },
  { key: 'sprig', kind: 'count', words: ['sprig', 'sprigs'], aliases: [] },
  { key: 'stalk', kind: 'count', words: ['stalk', 'stalks'], aliases: [] },
  { key: 'rib', kind: 'count', words: ['rib', 'ribs'], aliases: [] },
  { key: 'bunch', kind: 'count', words: ['bunch', 'bunches'], aliases: [] },
  { key: 'head', kind: 'count', words: ['head', 'heads'], aliases: [] },
  { key: 'handful', kind: 'count', words: ['handful', 'handfuls'], aliases: [] },
  { key: 'piece', kind: 'count', words: ['piece', 'pieces'], aliases: ['pc', 'pcs'] },
  { key: 'fillet', kind: 'count', words: ['fillet', 'fillets'], aliases: [] },
  { key: 'sheet', kind: 'count', words: ['sheet', 'sheets'], aliases: [] },
  { key: 'scoop', kind: 'count', words: ['scoop', 'scoops'], aliases: [] },
  { key: 'cube', kind: 'count', words: ['cube', 'cubes'], aliases: [] },
  { key: 'knob', kind: 'count', words: ['knob', 'knobs'], aliases: [] },
  { key: 'strip', kind: 'count', words: ['strip', 'strips'], aliases: [] },
  { key: 'leaf', kind: 'count', words: ['leaf', 'leaves'], aliases: [] },
  { key: 'ear', kind: 'count', words: ['ear', 'ears'], aliases: [] },
  { key: 'loaf', kind: 'count', words: ['loaf', 'loaves'], aliases: [] },
];

const LOOKUP = new Map<string, UnitInfo>();
const CASE_SENSITIVE = new Map<string, UnitInfo>();

for (const def of DEFS) {
  const info: UnitInfo = {
    key: def.key,
    kind: def.kind,
    singular: def.words?.[0],
    plural: def.words?.[1],
    metric: def.metric,
  };
  for (const alias of [...def.aliases, ...(def.words ?? [])]) LOOKUP.set(alias.toLowerCase(), info);
  for (const alias of def.caseSensitive ?? []) CASE_SENSITIVE.set(alias, info);
}

/** Size/amount modifiers that may precede a unit: "1 heaping tbsp". */
export const UNIT_MODIFIERS = new Set(['heaping', 'heaped', 'scant', 'level', 'rounded', 'generous', 'large', 'small', 'medium', 'big', 'good', 'full', 'packed', 'lightly']);

export function lookupUnit(token: string): UnitInfo | undefined {
  if (!token) return undefined;
  const exact = CASE_SENSITIVE.get(token);
  if (exact) return exact;
  return LOOKUP.get(token.toLowerCase());
}

/** Longest unit phrase (up to 3 words) at the start of `words`. Returns word count consumed. */
export function matchUnitAt(words: string[], start: number): { info: UnitInfo; length: number } | undefined {
  for (let len = Math.min(3, words.length - start); len >= 1; len--) {
    const phrase = words.slice(start, start + len).join(' ');
    const info = lookupUnit(phrase) ?? lookupUnit(phrase.replace(/[.,;:]+$/, ''));
    if (info) return { info, length: len };
  }
  return undefined;
}

/** Inflect the unit as written for a new quantity. Abbreviations are left alone. */
export function inflectUnit(unit: string, plural: boolean): string {
  const words = unit.split(' ');
  const last = words[words.length - 1] ?? '';
  const info = lookupUnit(last) ?? lookupUnit(unit);
  if (!info?.singular || !info.plural) return unit;
  const lower = last.toLowerCase();
  if (lower !== info.singular && lower !== info.plural) return unit; // abbreviation
  const replacement = plural ? info.plural : info.singular;
  const cased = last[0] && last[0] === last[0].toUpperCase() ? replacement[0]!.toUpperCase() + replacement.slice(1) : replacement;
  return [...words.slice(0, -1), cased].join(' ');
}

export function unitInfoFor(unit: string | null | undefined): UnitInfo | undefined {
  if (!unit) return undefined;
  const words = unit.split(' ');
  return lookupUnit(unit) ?? lookupUnit(words[words.length - 1] ?? '');
}
