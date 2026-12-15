export const CATEGORIES = ['breakfast', 'lunch', 'dinner', 'sides', 'snacks', 'desserts', 'drinks', 'sauces', 'uncategorized'] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  sides: 'Sides',
  snacks: 'Snacks',
  desserts: 'Desserts',
  drinks: 'Drinks',
  sauces: 'Sauces',
  uncategorized: 'Uncategorized',
};

const MAP: [RegExp, Category][] = [
  [/\b(breakfast|brunch)\b/i, 'breakfast'],
  [/\b(lunch|sandwich(es)?)\b/i, 'lunch'],
  [/\b(dinner|supper|main( course| dish)?s?|entr[ée]es?)\b/i, 'dinner'],
  [/\b(sides?( dish(es)?)?|salads?)\b/i, 'sides'],
  [/\b(snacks?|appeti[sz]ers?|starters?|finger food)\b/i, 'snacks'],
  [/\b(desserts?|sweets?|baking|cakes?|cookies?|pies?)\b/i, 'desserts'],
  [/\b(drinks?|beverages?|cocktails?|smoothies?)\b/i, 'drinks'],
  [/\b(sauces?|condiments?|dressings?|dips?|marinades?)\b/i, 'sauces'],
];

/** Map an imported category label onto one of ours, or undefined when nothing fits. */
export function mapCategory(label: string): Category | undefined {
  for (const [re, cat] of MAP) if (re.test(label)) return cat;
  return undefined;
}

export function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && (CATEGORIES as readonly string[]).includes(value);
}
