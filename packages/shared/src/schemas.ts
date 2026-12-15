import { z } from 'zod';
import { CATEGORIES } from './categories';
import { compare } from './rational';
import { MAX_YIELD } from './yield';

export const LIMITS = {
  title: 200,
  description: 2000,
  ingredients: 200,
  ingredientText: 500,
  steps: 150,
  stepText: 5000,
  tags: 30,
  tag: 40,
  notes: 20000,
  url: 2048,
  group: 120,
} as const;

const PositiveInt = z.number().int().positive().max(1_000_000);

export const RationalSchema = z.object({
  numerator: z.number().int().min(0).max(1_000_000_000),
  denominator: z.number().int().positive().max(1_000_000_000),
});

export const QuantitySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('exact'), numerator: z.number().int().positive().max(1_000_000_000), denominator: PositiveInt }),
  z
    .object({ kind: z.literal('range'), min: RationalSchema, max: RationalSchema })
    .refine((q) => q.min.numerator > 0 && compare(q.min, q.max) < 0, { message: 'Range must go from a smaller to a larger amount' }),
  z.object({ kind: z.literal('unquantified') }),
]);

export function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return (u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password;
  } catch {
    return false;
  }
}

const HttpUrl = z
  .string()
  .trim()
  .max(LIMITS.url)
  .refine(isHttpUrl, { message: 'Must be an http(s) link' });

const NullableText = (max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .transform((v) => (v == null || v.trim() === '' ? null : v.trim()));

const Minutes = z.number().int().positive().max(60 * 24 * 30).nullable();

export const IngredientSchema = z.object({
  id: z.string().min(1).max(64),
  rawText: z.string().trim().min(1, 'Ingredient text is required').max(LIMITS.ingredientText),
  quantity: QuantitySchema,
  unit: NullableText(40),
  name: z.string().trim().max(LIMITS.ingredientText),
  preparation: NullableText(LIMITS.ingredientText),
  packageSize: NullableText(40),
  secondary: z.object({ quantity: QuantitySchema, unit: z.string().max(40).nullable() }).nullable().default(null),
  group: NullableText(LIMITS.group),
  needsReview: z.boolean(),
});

export const StepSchema = z.object({
  id: z.string().min(1).max(64),
  text: z.string().trim().min(1, 'Step text is required').max(LIMITS.stepText),
  group: NullableText(LIMITS.group),
});

export const SourceTypeSchema = z.enum(['url', 'pasted', 'manual']);
export const CategorySchema = z.enum(CATEGORIES);

export const RecipeInputSchema = z.object({
  title: z.string().trim().min(1, 'Give the recipe a title').max(LIMITS.title),
  description: NullableText(LIMITS.description),
  baseServings: z.number().int().positive().max(MAX_YIELD).nullable(),
  yieldUnit: NullableText(40),
  originalYield: NullableText(120),
  prepMinutes: Minutes,
  cookMinutes: Minutes,
  totalMinutes: Minutes,
  ingredients: z.array(IngredientSchema).max(LIMITS.ingredients),
  steps: z.array(StepSchema).max(LIMITS.steps),
  category: CategorySchema,
  tags: z
    .array(z.string().trim().toLowerCase().min(1).max(LIMITS.tag))
    .max(LIMITS.tags)
    .transform((tags) => [...new Set(tags)]),
  notes: NullableText(LIMITS.notes),
  imageUrl: HttpUrl.nullable(),
  favorite: z.boolean(),
  sourceType: SourceTypeSchema,
  sourceUrl: HttpUrl.nullable(),
  sourceAuthor: NullableText(200),
  sourceName: NullableText(200),
});

export const RecipeSchema = RecipeInputSchema.extend({
  id: z.string().min(1).max(64),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastCookedAt: z.string().nullable(),
});

/** PATCH accepts any subset of fields plus a server-side "mark cooked" action. */
export const RecipePatchSchema = RecipeInputSchema.partial().extend({
  markCooked: z.boolean().optional(),
  clearCooked: z.boolean().optional(),
});

export const RECIPE_SORTS = ['recent', 'cooked', 'alpha', 'time'] as const;
export type RecipeSort = (typeof RECIPE_SORTS)[number];

export const ListQuerySchema = z.object({
  q: z.string().max(200).optional(),
  category: CategorySchema.optional(),
  tag: z.string().max(LIMITS.tag).optional(),
  favorite: z.enum(['1', 'true']).optional(),
  sort: z.enum(RECIPE_SORTS).optional(),
});

export const BACKUP_FORMAT = 'mise-cookbook';
export const BACKUP_VERSION = 1;

export const BackupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.string(),
  recipes: z.array(z.unknown()).max(10_000),
});

export const ImportUrlRequestSchema = z.object({ url: z.string().trim().min(1, 'Paste a link').max(LIMITS.url) });
export const ImportTextRequestSchema = z.object({ text: z.string().min(1, 'Paste a recipe').max(100_000) });

export type RecipeInput = z.output<typeof RecipeInputSchema>;
export type Recipe = z.output<typeof RecipeSchema>;
export type RecipePatch = z.input<typeof RecipePatchSchema>;
export type Step = z.output<typeof StepSchema>;
export type SourceType = z.output<typeof SourceTypeSchema>;

export type RecipeSummary = Pick<
  Recipe,
  | 'id' | 'title' | 'description' | 'category' | 'tags' | 'imageUrl' | 'favorite' | 'baseServings' | 'yieldUnit'
  | 'prepMinutes' | 'cookMinutes' | 'totalMinutes' | 'createdAt' | 'updatedAt' | 'lastCookedAt' | 'sourceName'
>;

export type ImportWarning = { field?: string; message: string };
export type DraftCandidate = { draft: RecipeInput; warnings: ImportWarning[] };
export type ImportResult = {
  candidates: DraftCandidate[];
  duplicateOf?: { id: string; title: string } | null;
};

export type ApiError = { error: { code: string; message: string; fields?: Record<string, string> } };
