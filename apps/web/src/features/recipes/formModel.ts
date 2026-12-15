import {
  CATEGORIES,
  type Category,
  type Ingredient,
  LIMITS,
  MAX_YIELD,
  type ParsedIngredientFields,
  type RecipeInput,
  isHttpUrl,
  newId,
  parseIngredientLine,
} from '@mise/shared';
import { z } from 'zod';

export type IngredientRow = { id: string; kind: 'item' | 'heading'; text: string; parsed: ParsedIngredientFields | null };
export type StepRow = { id: string; kind: 'item' | 'heading'; text: string };

export type FormValues = {
  title: string;
  description: string;
  category: Category;
  tags: string[];
  imageUrl: string;
  baseServings: string;
  yieldUnit: string;
  prepMinutes: string;
  cookMinutes: string;
  totalMinutes: string;
  ingredients: IngredientRow[];
  steps: StepRow[];
  notes: string;
  sourceUrl: string;
  sourceName: string;
  sourceAuthor: string;
};

const optionalInt = (max: number, label: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === '' || (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= max), { message: `${label} must be a whole number from 1 to ${max}` });

const optionalUrl = z
  .string()
  .trim()
  .max(LIMITS.url)
  .refine((v) => v === '' || isHttpUrl(v), { message: 'Enter a full link starting with https://' });

export const FormSchema = z.object({
  title: z.string().trim().min(1, 'Give the recipe a title').max(LIMITS.title, `Keep the title under ${LIMITS.title} characters`),
  description: z.string().max(LIMITS.description),
  category: z.enum(CATEGORIES),
  tags: z.array(z.string()).max(LIMITS.tags, `Up to ${LIMITS.tags} tags`),
  imageUrl: optionalUrl,
  baseServings: optionalInt(MAX_YIELD, 'Servings'),
  yieldUnit: z.string().max(40),
  prepMinutes: optionalInt(60 * 24 * 30, 'Prep time'),
  cookMinutes: optionalInt(60 * 24 * 30, 'Cook time'),
  totalMinutes: optionalInt(60 * 24 * 30, 'Total time'),
  ingredients: z
    .array(z.object({ id: z.string(), kind: z.enum(['item', 'heading']), text: z.string().max(LIMITS.ingredientText, 'Ingredient line is too long'), parsed: z.any() }))
    .max(LIMITS.ingredients + 40),
  steps: z.array(z.object({ id: z.string(), kind: z.enum(['item', 'heading']), text: z.string().max(LIMITS.stepText, 'Step is too long') })).max(LIMITS.steps + 40),
  notes: z.string().max(LIMITS.notes),
  sourceUrl: optionalUrl,
  sourceName: z.string().max(200),
  sourceAuthor: z.string().max(200),
});

export function emptyRecipe(): RecipeInput {
  return {
    title: '',
    description: null,
    baseServings: null,
    yieldUnit: null,
    originalYield: null,
    prepMinutes: null,
    cookMinutes: null,
    totalMinutes: null,
    ingredients: [],
    steps: [],
    category: 'uncategorized',
    tags: [],
    notes: null,
    imageUrl: null,
    favorite: false,
    sourceType: 'manual',
    sourceUrl: null,
    sourceAuthor: null,
    sourceName: null,
  };
}

export function toFormValues(r: RecipeInput): FormValues {
  const ingredients: IngredientRow[] = [];
  let group: string | null = null;
  for (const ing of r.ingredients) {
    if (ing.group !== group && ing.group) ingredients.push({ id: newId(), kind: 'heading', text: ing.group, parsed: null });
    group = ing.group;
    const { id, group: _g, ...parsed } = ing;
    ingredients.push({ id, kind: 'item', text: ing.rawText, parsed });
  }
  const steps: StepRow[] = [];
  group = null;
  for (const s of r.steps) {
    if (s.group !== group && s.group) steps.push({ id: newId(), kind: 'heading', text: s.group });
    group = s.group;
    steps.push({ id: s.id, kind: 'item', text: s.text });
  }
  if (!ingredients.length) ingredients.push(blankIngredient());
  if (!steps.length) steps.push(blankStep());
  const num = (n: number | null) => (n == null ? '' : String(n));
  return {
    title: r.title,
    description: r.description ?? '',
    category: r.category,
    tags: r.tags,
    imageUrl: r.imageUrl ?? '',
    baseServings: num(r.baseServings),
    yieldUnit: r.yieldUnit ?? '',
    prepMinutes: num(r.prepMinutes),
    cookMinutes: num(r.cookMinutes),
    totalMinutes: num(r.totalMinutes),
    ingredients,
    steps,
    notes: r.notes ?? '',
    sourceUrl: r.sourceUrl ?? '',
    sourceName: r.sourceName ?? '',
    sourceAuthor: r.sourceAuthor ?? '',
  };
}

export const blankIngredient = (): IngredientRow => ({ id: newId(), kind: 'item', text: '', parsed: null });
export const blankStep = (): StepRow => ({ id: newId(), kind: 'item', text: '' });

/** Convert the editor's rows (with section headings) back into the recipe model (with group fields). */
export function fromFormValues(v: FormValues, base: RecipeInput): RecipeInput {
  const ingredients: Ingredient[] = [];
  let group: string | null = null;
  for (const row of v.ingredients) {
    const text = row.text.trim();
    if (row.kind === 'heading') {
      group = text || null;
      continue;
    }
    if (!text) continue;
    const parsed = row.parsed && row.parsed.rawText === text ? row.parsed : parseIngredientLine(text);
    ingredients.push({ ...parsed, rawText: text, id: row.id, group });
  }
  const steps: RecipeInput['steps'] = [];
  group = null;
  for (const row of v.steps) {
    const text = row.text.trim();
    if (row.kind === 'heading') {
      group = text || null;
      continue;
    }
    if (text) steps.push({ id: row.id, text, group });
  }
  const int = (s: string) => (s.trim() === '' ? null : Number(s.trim()));
  const baseServings = int(v.baseServings);
  const yieldUnit = v.yieldUnit.trim() || null;
  return {
    ...base,
    title: v.title.trim(),
    description: v.description.trim() || null,
    category: v.category,
    tags: v.tags,
    imageUrl: v.imageUrl.trim() || null,
    baseServings,
    yieldUnit,
    // If the cook changed the yield, the imported wording no longer describes it.
    originalYield: baseServings === base.baseServings && yieldUnit === base.yieldUnit ? base.originalYield : null,
    prepMinutes: int(v.prepMinutes),
    cookMinutes: int(v.cookMinutes),
    totalMinutes: int(v.totalMinutes),
    ingredients,
    steps,
    notes: v.notes.trim() || null,
    sourceUrl: v.sourceUrl.trim() || null,
    sourceName: v.sourceName.trim() || null,
    sourceAuthor: v.sourceAuthor.trim() || null,
  };
}
