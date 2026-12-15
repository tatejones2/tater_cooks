import { RecipeInputSchema, newId, parseIngredientLine } from '@mise/shared';
import { describe, expect, it } from 'vitest';
import { emptyRecipe, fromFormValues, toFormValues } from './formModel';

describe('editor form model', () => {
  it('round-trips groups as section headings and back', () => {
    const recipe = {
      ...emptyRecipe(),
      title: 'Tacos',
      baseServings: 4,
      originalYield: '4 servings',
      ingredients: [
        { id: newId(), group: 'Filling', ...parseIngredientLine('1 lb beef') },
        { id: newId(), group: 'Filling', ...parseIngredientLine('1 onion') },
        { id: newId(), group: 'Salsa', ...parseIngredientLine('2 tomatoes') },
      ],
      steps: [{ id: newId(), group: null, text: 'Cook.' }],
    };
    const values = toFormValues(recipe);
    expect(values.ingredients.map((r) => [r.kind, r.text])).toEqual([
      ['heading', 'Filling'], ['item', '1 lb beef'], ['item', '1 onion'], ['heading', 'Salsa'], ['item', '2 tomatoes'],
    ]);
    const back = fromFormValues(values, recipe);
    expect(back.ingredients).toEqual(recipe.ingredients);
    expect(back.originalYield).toBe('4 servings');
    expect(RecipeInputSchema.safeParse(back).success).toBe(true);
  });

  it('drops blank rows, re-parses edited text and clears stale yield wording', () => {
    const recipe = { ...emptyRecipe(), title: 'Soup', baseServings: 4, originalYield: 'Serves 4' };
    const values = toFormValues(recipe);
    values.ingredients = [
      { id: 'a', kind: 'item', text: '  2 cups stock ', parsed: null },
      { id: 'b', kind: 'item', text: '   ', parsed: null },
      { id: 'c', kind: 'heading', text: '', parsed: null },
      { id: 'd', kind: 'item', text: 'salt', parsed: parseIngredientLine('pepper') },
    ];
    values.baseServings = '6';
    values.prepMinutes = '';
    const out = fromFormValues(values, recipe);
    expect(out.ingredients.map((i) => [i.rawText, i.name, i.group])).toEqual([
      ['2 cups stock', 'stock', null],
      ['salt', 'salt', null],
    ]);
    expect(out.baseServings).toBe(6);
    expect(out.prepMinutes).toBeNull();
    expect(out.originalYield).toBeNull();
  });
});
