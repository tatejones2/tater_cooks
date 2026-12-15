import { newId } from './ids';
import { BackupSchema, type Recipe, type RecipeInput, RecipeSchema } from './schemas';

const TRACKING_PARAMS = /^(utm_\w+|fbclid|gclid|mc_cid|mc_eid|ref|ref_src|_ga|igshid|yclid|msclkid)$/i;

/** Normalise a recipe URL for duplicate detection: host without www, path without trailing slash, no tracking params. */
export function sourceKey(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const params = [...u.searchParams.entries()].filter(([k]) => !TRACKING_PARAMS.test(k)).sort(([a], [b]) => a.localeCompare(b));
    const query = params.length ? '?' + new URLSearchParams(params).toString() : '';
    const path = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.hostname.toLowerCase().replace(/^www\./, '')}${path.toLowerCase()}${query}`;
  } catch {
    return null;
  }
}

/** Lower-cased text the collection search matches against. */
export function recipeSearchText(r: RecipeInput): string {
  return [r.title, ...r.tags, ...r.ingredients.map((i) => `${i.name} ${i.rawText}`)].join(' \n ').toLowerCase();
}

/** Make sure every ingredient and step has a unique, stable id. */
export function withStableIds(input: RecipeInput): RecipeInput {
  const seen = new Set<string>();
  const fix = <T extends { id: string }>(item: T): T => {
    const id = item.id && !seen.has(item.id) ? item.id : newId();
    seen.add(id);
    return { ...item, id };
  };
  return { ...input, ingredients: input.ingredients.map(fix), steps: input.steps.map(fix) };
}

export function stripMeta(r: Recipe): RecipeInput {
  const { id: _id, createdAt: _c, updatedAt: _u, lastCookedAt: _l, ...rest } = r;
  return rest;
}

/** Total time shown on cards and used for the "time" sort. */
export function displayTime(r: Pick<Recipe, 'totalMinutes' | 'prepMinutes' | 'cookMinutes'>): number | null {
  if (r.totalMinutes != null) return r.totalMinutes;
  return r.prepMinutes != null && r.cookMinutes != null ? r.prepMinutes + r.cookMinutes : null;
}

export type RestorePreview = {
  total: number;
  valid: number;
  newRecipes: number;
  existing: number;
  invalid: { index: number; title: string | null; message: string }[];
};

export class BackupError extends Error {
  constructor(message: string, public readonly preview?: RestorePreview) {
    super(message);
  }
}

/** Validate a backup file. Throws BackupError if it isn't a Tater Cooks backup at all; per-recipe problems are reported in `invalid`. */
export function validateBackup(data: unknown): { recipes: Recipe[]; invalid: RestorePreview['invalid']; total: number } {
  const parsed = BackupSchema.safeParse(data);
  if (!parsed.success) throw new BackupError('This file isn’t a Tater Cooks backup (or is from an unsupported version).');
  const recipes: Recipe[] = [];
  const invalid: RestorePreview['invalid'] = [];
  const seen = new Set<string>();
  parsed.data.recipes.forEach((raw, index) => {
    const r = RecipeSchema.safeParse(raw);
    const title = raw && typeof raw === 'object' && typeof (raw as { title?: unknown }).title === 'string' ? (raw as { title: string }).title : null;
    if (!r.success) {
      const issue = r.error.issues[0];
      invalid.push({ index, title, message: issue ? `${issue.path.join('.') || 'recipe'}: ${issue.message}` : 'Invalid recipe' });
    } else if (seen.has(r.data.id)) {
      invalid.push({ index, title, message: 'Duplicate recipe id in backup' });
    } else {
      seen.add(r.data.id);
      recipes.push(r.data);
    }
  });
  return { recipes, invalid, total: parsed.data.recipes.length };
}
