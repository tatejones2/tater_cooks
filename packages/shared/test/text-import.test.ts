import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { formatIngredient, parseRecipeText, scaleFactor } from '../src';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`../../../tests/fixtures/pasted/${name}`, import.meta.url)), 'utf8');

describe('parseRecipeText', () => {
  it('imports a ChatGPT-style Markdown response', () => {
    const result = parseRecipeText(fixture('chatgpt-chicken.md'));
    expect(result).toHaveLength(1);
    const { draft, warnings } = result[0]!;
    expect(draft.title).toBe('Lemon Garlic Chicken');
    expect(draft.description).toBe('A bright, one-pan chicken dinner with a buttery pan sauce.');
    expect(draft.baseServings).toBe(4);
    expect(draft.prepMinutes).toBe(10);
    expect(draft.cookMinutes).toBe(25);
    expect(draft.sourceType).toBe('pasted');
    expect(draft.ingredients.map((i) => i.rawText)).toEqual([
      '1 ½ lb boneless chicken thighs',
      '1/2 tsp kosher salt, divided',
      '2–3 tbsp olive oil',
      '4 cloves garlic, minced',
      '⅓ cup chicken broth',
      'Juice of 1 lemon',
      '2 tbsp butter (cold)',
      'Fresh parsley, for garnish',
    ]);
    expect(draft.ingredients[0]!.group).toBe('For the chicken');
    expect(draft.ingredients[3]!.group).toBe('For the sauce');
    expect(draft.steps).toHaveLength(4);
    expect(draft.steps[0]!.text).toBe('Prep the chicken: Pat the chicken dry and season with 1/4 tsp of the salt.');
    expect(draft.notes).toBe('- Swap thighs for breasts; reduce cook time slightly.');
    // Chat commentary is dropped, not turned into steps or notes
    expect(JSON.stringify(draft)).not.toMatch(/Enjoy|Let me know|Sure!/);
    // "Juice of 1 lemon" cannot be scaled reliably and is flagged
    expect(draft.ingredients[5]!.needsReview).toBe(true);
    expect(warnings.some((w) => w.field === 'ingredients')).toBe(true);
    // Scaled from 4 to 6
    expect(formatIngredient(draft.ingredients[0]!, scaleFactor(6, 4)).text).toBe('2 1/4 lb boneless chicken thighs');
  });

  it('imports a Claude-style response with tables', () => {
    const [{ draft }] = parseRecipeText(fixture('claude-cookies.md')) as [ReturnType<typeof parseRecipeText>[number]];
    expect(draft.title).toBe('Brown Butter Chocolate Chip Cookies');
    expect(draft.baseServings).toBe(24);
    expect(draft.yieldUnit).toBe('cookies');
    expect(draft.prepMinutes).toBe(20);
    expect(draft.cookMinutes).toBe(12);
    expect(draft.ingredients.map((i) => i.rawText)).toEqual(['1 cup unsalted butter', '2 ¼ cups all-purpose flour', '1 egg', '1 tsp vanilla extract']);
    expect(draft.ingredients.every((i) => !i.needsReview)).toBe(true);
    expect(draft.steps).toHaveLength(4);
    expect(draft.steps[3]!.text).toBe('Bake at 350°F for 10–12 minutes.');
    expect(JSON.stringify(draft)).not.toMatch(/I hope/);
  });

  it('returns separate candidates for multiple recipes instead of merging', () => {
    const result = parseRecipeText(fixture('two-recipes.md'));
    expect(result.map((r) => r.draft.title)).toEqual(['Classic Pancakes', 'Buttermilk Waffles']);
    expect(result[0]!.draft.ingredients).toHaveLength(2);
    expect(result[1]!.draft.steps[1]!.text).toBe('Cook in a waffle iron.');
  });

  it('turns numbered headings with sub-bullets into step sections', () => {
    const [{ draft }] = parseRecipeText(fixture('nested-steps.md')) as [ReturnType<typeof parseRecipeText>[number]];
    expect(draft.baseServings).toBe(2);
    expect(draft.steps.map((s) => [s.group, s.text])).toEqual([
      ['Make the eggs', 'Scramble the eggs in a hot wok.'],
      ['Make the eggs', 'Set aside.'],
      ['Fry the rice', 'Add the rice and fry for 3 minutes.'],
      ['Fry the rice', 'Return the eggs and season with soy sauce.'],
    ]);
  });

  it('separates an unstructured note into ingredients and steps, with a warning', () => {
    const [{ draft, warnings }] = parseRecipeText(fixture('plain-note.txt')) as [ReturnType<typeof parseRecipeText>[number]];
    expect(draft.title).toBe("Grandma's Tomato Soup");
    expect(draft.ingredients.map((i) => i.rawText)).toEqual(['2 tbsp butter', '1 onion, diced', '1 (28 oz) can whole tomatoes', '2 cups vegetable stock', 'Salt to taste']);
    expect(draft.steps).toHaveLength(2);
    expect(draft.baseServings).toBeNull();
    expect(warnings.map((w) => w.message).join(' ')).toMatch(/No section headings/);
    expect(warnings.map((w) => w.message).join(' ')).toMatch(/No servings/);
  });

  it('never invents data for empty or nonsense input', () => {
    const [{ draft, warnings }] = parseRecipeText('hello there') as [ReturnType<typeof parseRecipeText>[number]];
    expect(draft.baseServings).toBeNull();
    expect(draft.prepMinutes).toBeNull();
    expect(warnings.length).toBeGreaterThan(0);
  });
});
