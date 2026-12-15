import { describe, expect, it } from 'vitest';
import {
  formatIngredient,
  formatRational,
  parseIngredientLine,
  parseQuantityText,
  rational,
  scaleFactor,
  type Ingredient,
} from '../src';

const at = (line: string, from: number, to: number, style: 'ascii' | 'unicode' = 'ascii') => {
  const parsed = parseIngredientLine(line);
  return formatIngredient(parsed, scaleFactor(to, from), { style }).text;
};

describe('spec scaling table (4 → 6 servings)', () => {
  it.each([
    ['2 cups flour', '3 cups flour'],
    ['1/2 tsp salt', '3/4 tsp salt'],
    ['1 1/2 lb chicken', '2 1/4 lb chicken'],
    ['2–3 tbsp olive oil', '3–4 1/2 tbsp olive oil'],
    ['2 eggs', '3 eggs'],
    ['Salt to taste', 'Salt to taste'],
    ['1 (14 oz) can tomatoes', '1 1/2 (14 oz) cans tomatoes'],
  ])('%s → %s', (line, expected) => {
    expect(at(line, 4, 6)).toBe(expected);
  });

  it('restores the original display when scaled back to 4', () => {
    const lines = ['2 cups flour', '1/2 tsp salt', '1 1/2 lb chicken', '2–3 tbsp olive oil', '2 eggs', '1 (14 oz) can tomatoes'];
    for (const line of lines) {
      const parsed = parseIngredientLine(line);
      const base = formatIngredient(parsed, scaleFactor(4, 4)).text;
      formatIngredient(parsed, scaleFactor(6, 4));
      expect(formatIngredient(parsed, scaleFactor(4, 4)).text).toBe(base);
      expect(base).toBe(line);
    }
  });
});

describe('parseIngredientLine', () => {
  it('parses mixed numbers, decimals and unicode fractions', () => {
    expect(parseIngredientLine('1½ cups milk').quantity).toEqual({ kind: 'exact', numerator: 3, denominator: 2 });
    expect(parseIngredientLine('1-1/2 cups milk').quantity).toEqual({ kind: 'exact', numerator: 3, denominator: 2 });
    expect(parseIngredientLine('0.25 cup oil').quantity).toEqual({ kind: 'exact', numerator: 1, denominator: 4 });
    expect(parseIngredientLine('⅓ cup sugar').quantity).toEqual({ kind: 'exact', numerator: 1, denominator: 3 });
    expect(parseIngredientLine('1 ⁄ 2 cup').needsReview).toBe(true);
  });

  it('reads ranges written several ways', () => {
    for (const line of ['2-3 cloves garlic', '2 to 3 cloves garlic', '2 – 3 cloves garlic', '2 or 3 cloves garlic']) {
      const p = parseIngredientLine(line);
      expect(p.quantity).toEqual({ kind: 'range', min: { numerator: 2, denominator: 1 }, max: { numerator: 3, denominator: 1 } });
      expect(p.unit).toBe(line.includes('cloves') ? 'cloves' : null);
      expect(p.name).toBe('garlic');
    }
  });

  it('keeps preparation notes', () => {
    const p = parseIngredientLine('1/2 teaspoon kosher salt, divided');
    expect(p).toMatchObject({ unit: 'teaspoon', name: 'kosher salt', preparation: 'divided' });
    expect(parseIngredientLine('2 tbsp butter (softened)')).toMatchObject({ name: 'butter', preparation: 'softened' });
    expect(parseIngredientLine('1 onion, finely chopped')).toMatchObject({ unit: null, name: 'onion', preparation: 'finely chopped' });
    expect(parseIngredientLine('Fresh parsley, for garnish')).toMatchObject({ quantity: { kind: 'unquantified' }, preparation: 'for garnish', needsReview: false });
  });

  it('handles package sizes in every common position', () => {
    for (const line of ['1 (14 oz) can diced tomatoes', '1 can (14 oz) diced tomatoes', '1 14-oz can diced tomatoes', 'one 14 oz can diced tomatoes']) {
      const p = parseIngredientLine(line);
      expect(p.packageSize, line).toMatch(/14[\s-]?oz/);
      expect(p.unit, line).toBe('can');
      expect(p.name, line).toBe('diced tomatoes');
      expect(formatIngredient(p, rational(2)).text, line).toMatch(/^2 \(14[\s-]?oz\) cans diced tomatoes$/);
    }
    const tins = parseIngredientLine('2 x 400g tins chopped tomatoes');
    expect(tins).toMatchObject({ packageSize: '400g', unit: 'tins', name: 'chopped tomatoes' });
    expect(formatIngredient(tins, rational(1, 2)).text).toBe('1 (400g) tin chopped tomatoes');
  });

  it('scales a secondary metric measure alongside the main one', () => {
    const p = parseIngredientLine('2 cups (250g) flour');
    expect(p.secondary).toEqual({ quantity: { kind: 'exact', numerator: 250, denominator: 1 }, unit: 'g' });
    expect(formatIngredient(p, rational(3, 2)).text).toBe('3 cups (375 g) flour');
  });

  it('reads units attached to numbers and articles', () => {
    expect(parseIngredientLine('200g spaghetti')).toMatchObject({ unit: 'g', name: 'spaghetti' });
    expect(parseIngredientLine('500ml stock')).toMatchObject({ unit: 'ml', name: 'stock' });
    expect(parseIngredientLine('a pinch of salt')).toMatchObject({ quantity: { kind: 'exact', numerator: 1, denominator: 1 }, unit: 'pinch', name: 'salt' });
    expect(parseIngredientLine('2 heaping tbsp cocoa')).toMatchObject({ unit: 'heaping tbsp', name: 'cocoa' });
    expect(parseIngredientLine('1 T butter').unit).toBe('T');
    expect(parseIngredientLine('1 t salt').unit).toBe('t');
  });

  it('does not treat temperatures, percentages or brand numbers as quantities', () => {
    expect(parseIngredientLine('2% milk, 1 cup')).toMatchObject({ quantity: { kind: 'unquantified' }, needsReview: true });
    expect(parseIngredientLine('350°F oven')).toMatchObject({ quantity: { kind: 'unquantified' }, needsReview: true });
    expect(parseIngredientLine('1 cup 2% milk')).toMatchObject({ unit: 'cup', name: '2% milk', needsReview: false });
    expect(parseIngredientLine('Juice of 1 lemon')).toMatchObject({ quantity: { kind: 'unquantified' }, needsReview: true });
  });

  it('flags ambiguous or impossible lines for review', () => {
    expect(parseIngredientLine('3-2 cups flour').needsReview).toBe(true);
    expect(parseIngredientLine('2 cups').needsReview).toBe(true);
    expect(parseIngredientLine('0 cups flour').needsReview).toBe(true);
  });

  it('strips bullets and checkbox glyphs from imported lines', () => {
    expect(parseIngredientLine('▢ 2 cups flour').rawText).toBe('2 cups flour');
    expect(parseIngredientLine('- [ ] 1 egg').rawText).toBe('1 egg');
  });
});

describe('formatting and precision', () => {
  it('scales exactly with no floating-point drift', () => {
    const p = parseIngredientLine('1/3 cup sugar');
    expect(formatIngredient(p, rational(3)).text).toBe('1 cup sugar');
    expect(formatIngredient(p, rational(3, 2)).text).toBe('1/2 cup sugar');
  });

  it('formats unicode fractions when requested', () => {
    expect(at('1 1/2 cups flour', 1, 1, 'unicode')).toBe('1½ cups flour');
    expect(at('3/4 cup milk', 1, 1, 'unicode')).toBe('¾ cup milk');
  });

  it('marks approximate values instead of silently rounding', () => {
    // 1 cup for 6 → 5 servings = 5/6 cup ≈ 7/8
    const p = parseIngredientLine('1 cup stock');
    const d = formatIngredient(p, rational(5, 6));
    expect(d.approximate).toBe(true);
    expect(d.text).toBe('≈ 7/8 cup stock');
    // 1/2 tsp × 1/3 = 1/6 → decimal fallback
    expect(formatIngredient(parseIngredientLine('1/2 tsp salt'), rational(1, 3)).text).toBe('≈ 0.17 tsp salt');
  });

  it('uses decimals for metric units', () => {
    expect(formatIngredient(parseIngredientLine('250 g butter'), rational(1, 3)).text).toBe('≈ 83 g butter');
    expect(formatIngredient(parseIngredientLine('1 kg potatoes'), rational(5, 2)).text).toBe('2.5 kg potatoes');
  });

  it('never rounds a fractional egg', () => {
    const d = formatIngredient(parseIngredientLine('1 egg'), rational(1, 2));
    expect(d.text).toBe('1/2 egg');
    expect(d.fractionalCount).toBe(true);
    expect(formatIngredient(parseIngredientLine('1 egg'), rational(3, 2)).text).toBe('1 1/2 eggs');
    expect(formatIngredient(parseIngredientLine('3 large eggs'), rational(1, 3)).text).toBe('1 large egg');
    expect(formatIngredient(parseIngredientLine('2 tomatoes'), rational(1, 2)).text).toBe('1 tomato');
  });

  it('inflects word units but not abbreviations', () => {
    expect(formatIngredient(parseIngredientLine('1 cup rice'), rational(2)).text).toBe('2 cups rice');
    expect(formatIngredient(parseIngredientLine('2 tablespoons oil'), rational(1, 2)).text).toBe('1 tablespoon oil');
    expect(formatIngredient(parseIngredientLine('1 lb beef'), rational(2)).text).toBe('2 lb beef');
  });

  it('leaves unscalable lines exactly as written', () => {
    const d = formatIngredient(parseIngredientLine('Salt and pepper, to taste'), rational(3));
    expect(d.unscaled).toBe(true);
    expect(d.text).toBe('Salt and pepper, to taste');
  });

  it('formatRational handles whole numbers and sixteenths', () => {
    expect(formatRational(rational(4)).text).toBe('4');
    expect(formatRational(rational(1, 16)).text).toBe('1/16');
    expect(formatRational(rational(9, 8)).text).toBe('1 1/8');
  });

  it('parses structured quantity fields', () => {
    expect(parseQuantityText('')).toEqual({ kind: 'unquantified' });
    expect(parseQuantityText('1 1/2')).toEqual({ kind: 'exact', numerator: 3, denominator: 2 });
    expect(parseQuantityText('2-3')).toMatchObject({ kind: 'range' });
    expect(parseQuantityText('abc')).toBeUndefined();
    expect(parseQuantityText('3-2')).toBeUndefined();
  });

  it('works through the full Ingredient type', () => {
    const ing: Ingredient = { id: 'x', group: null, ...parseIngredientLine('2 cups flour') };
    expect(formatIngredient(ing, scaleFactor(8, 4)).amount).toBe('4 cups');
    expect(formatIngredient(ing, scaleFactor(8, 4)).label).toBe('flour');
  });
});
