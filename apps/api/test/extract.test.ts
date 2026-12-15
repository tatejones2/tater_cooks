import { describe, expect, it } from 'vitest';
import { extractRecipe } from '../src/services/import/extract';
import { isAllowedByRobots, parseRobots } from '../src/services/import/robots';
import { fixture } from './helpers';

describe('extractRecipe', () => {
  it('reads JSON-LD from a @graph with sections, type arrays, entities and attribution', () => {
    const result = extractRecipe(fixture('html/jsonld-graph.html'), 'https://recipes.test/smoky-black-bean-chili/');
    expect(result?.method).toBe('json-ld');
    expect(result?.candidates).toHaveLength(1);
    const { draft, warnings } = result!.candidates[0]!;
    expect(draft.title).toBe('Smoky Black Bean Chili & Cornbread');
    expect(draft.description).toBe('A hearty, smoky chili.');
    expect(draft.sourceAuthor).toBe('Ada Lovelace, Grace Hopper');
    expect(draft.sourceName).toBe('Test Kitchen');
    expect(draft.sourceUrl).toBe('https://recipes.test/smoky-black-bean-chili/?utm_source=x');
    expect(draft.sourceType).toBe('url');
    expect(draft.imageUrl).toBe('https://recipes.test/img/chili.jpg');
    expect(draft).toMatchObject({ baseServings: 6, yieldUnit: null, prepMinutes: 15, cookMinutes: 60, totalMinutes: 75, category: 'dinner' });
    expect(draft.tags).toEqual(['vegetarian', 'tex-mex', 'chili', 'beans', 'make ahead']);
    expect(draft.ingredients.map((i) => i.rawText)).toEqual([
      '2 tbsp olive oil', '1 large onion, diced', '2 (15 oz) cans black beans, drained', '1 ½ tsp smoked paprika', 'Salt, to taste', '1 cup cornmeal', '1 egg',
    ]);
    expect(draft.ingredients[2]).toMatchObject({ packageSize: '15 oz', unit: 'cans' });
    expect(draft.ingredients.map((i) => i.group)).toEqual(['Chili', 'Chili', 'Chili', 'Chili', 'Chili', 'Cornbread', 'Cornbread']);
    expect(draft.steps.map((s) => [s.group, s.text])).toEqual([
      ['Chili', 'Heat the oil and cook the onion for 8 minutes.'],
      ['Chili', 'Add beans and paprika; simmer 45 minutes.'],
      ['Cornbread', 'Whisk cornmeal and egg.'],
      ['Cornbread', 'Bake at 400°F for 20 minutes.'],
    ]);
    expect(draft.notes).toBe('- Use a cast-iron pan for crisp edges.');
    expect(warnings).toEqual([]);
    expect(JSON.stringify(draft)).not.toContain('never executed');
  });

  it('offers a choice when a page has several plausible recipes', () => {
    const result = extractRecipe(fixture('html/jsonld-multiple.html'), 'https://recipes.test/salad');
    expect(result?.candidates.map((c) => c.draft.title)).toEqual(['Green Salad', 'Vinaigrette']);
    const vinaigrette = result!.candidates[1]!;
    expect(vinaigrette.draft.baseServings).toBeNull();
    expect(vinaigrette.warnings.some((w) => w.field === 'baseServings')).toBe(true);
  });

  it('falls back to microdata', () => {
    const result = extractRecipe(fixture('html/microdata.html'), 'https://recipes.test/garlic-bread');
    expect(result?.method).toBe('microdata');
    const { draft } = result!.candidates[0]!;
    expect(draft).toMatchObject({ title: 'Garlic Bread', baseServings: 8, yieldUnit: 'slices', prepMinutes: 5, cookMinutes: 10, sourceAuthor: 'Test Cook' });
    expect(draft.ingredients).toHaveLength(3);
    expect(draft.steps.map((s) => s.text)).toEqual(['Mix the butter and garlic.', 'Spread on the split baguette and bake for 10 minutes.']);
  });

  it('reads recognisable sections conservatively when there is no structured data, with a warning', () => {
    const result = extractRecipe(fixture('html/dom-only.html'), 'https://recipes.test/hummus');
    expect(result?.method).toBe('dom');
    const { draft, warnings } = result!.candidates[0]!;
    expect(draft.title).toBe('Simple Hummus');
    expect(draft.ingredients.map((i) => i.rawText)).toEqual(['1 (15 oz) can chickpeas', '1/4 cup tahini', '1 lemon, juiced']);
    expect(draft.steps).toHaveLength(2);
    expect(draft.imageUrl).toBe('https://recipes.test/img/hummus.jpg');
    expect(draft.baseServings).toBeNull();
    expect(warnings[0]!.message).toMatch(/no structured recipe data/);
  });

  it('returns null when there is no recipe', () => {
    expect(extractRecipe(fixture('html/no-recipe.html'), 'https://recipes.test/about')).toBeNull();
  });
});

describe('robots.txt', () => {
  const robots = `User-agent: *\nDisallow: /private/\nAllow: /private/ok$\n\nUser-agent: GPTBot\nDisallow: /\n`;
  it('applies longest-match rules for the generic group', () => {
    const rules = parseRobots(robots, 'MiseCookbook');
    expect(isAllowedByRobots(rules, '/recipes/chili')).toBe(true);
    expect(isAllowedByRobots(rules, '/private/thing')).toBe(false);
    expect(isAllowedByRobots(rules, '/private/ok')).toBe(true);
  });
  it('uses a specific group when one names us', () => {
    const rules = parseRobots('User-agent: misecookbook\nDisallow: /\n\nUser-agent: *\nAllow: /\n', 'MiseCookbook');
    expect(isAllowedByRobots(rules, '/anything')).toBe(false);
  });
});
