/**
 * Browser-only backend for the static (GitHub Pages) build. It mirrors the server's routes and error shapes,
 * using the same shared validation, duplicate detection and text-import code, and stores recipes in IndexedDB.
 */
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  BackupError,
  type ImportResult,
  ImportTextRequestSchema,
  type Recipe,
  type RecipeInput,
  RecipeInputSchema,
  RecipePatchSchema,
  type RecipeSort,
  type RecipeSummary,
  type RestorePreview,
  displayTime,
  newId,
  parseRecipeText,
  recipeSearchText,
  sampleRecipes,
  sourceKey,
  stripMeta,
  validateBackup,
  withStableIds,
} from '@mise/shared';
import { ZodError } from 'zod';
import type { Api, ListParams } from './api';
import { ApiError } from './api-error';
import * as store from './local-store';

function uuid(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : newId();
}

/** Same 400 shape the server sends for schema errors. */
function validationError(err: ZodError): ApiError {
  const fields: Record<string, string> = {};
  for (const issue of err.issues) fields[issue.path.join('.') || '_'] ??= issue.message;
  const message = err.issues[0]?.message ?? 'Invalid request';
  return new ApiError(400, 'validation', message, fields, { error: { code: 'validation', message, fields } });
}

async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof ZodError) throw validationError(err);
    throw new ApiError(500, 'storage', err instanceof Error ? err.message : 'Couldn’t use browser storage.');
  }
}

const notFound = () => new ApiError(404, 'not_found', 'Recipe not found.');

function toSummary(r: Recipe): RecipeSummary {
  const { id, title, description, category, tags, imageUrl, favorite, baseServings, yieldUnit, prepMinutes, cookMinutes, totalMinutes, createdAt, updatedAt, lastCookedAt, sourceName } = r;
  return { id, title, description, category, tags, imageUrl, favorite, baseServings, yieldUnit, prepMinutes, cookMinutes, totalMinutes, createdAt, updatedAt, lastCookedAt, sourceName };
}

const byTitle = (a: Recipe, b: Recipe) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
const desc = (a: string | null, b: string | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? 1 : -1);

const SORTS: Record<RecipeSort, (a: Recipe, b: Recipe) => number> = {
  recent: (a, b) => desc(a.createdAt, b.createdAt),
  cooked: (a, b) => desc(a.lastCookedAt, b.lastCookedAt) || desc(a.createdAt, b.createdAt),
  alpha: byTitle,
  time: (a, b) => {
    const ta = displayTime(a);
    const tb = displayTime(b);
    if (ta !== tb) return ta === null ? 1 : tb === null ? -1 : ta - tb;
    return byTitle(a, b);
  },
};

function build(input: RecipeInput, meta: Partial<Pick<Recipe, 'id' | 'createdAt' | 'updatedAt' | 'lastCookedAt'>> = {}): Recipe {
  const now = new Date().toISOString();
  return {
    ...withStableIds(input),
    id: meta.id ?? uuid(),
    createdAt: meta.createdAt ?? now,
    updatedAt: meta.updatedAt ?? now,
    lastCookedAt: meta.lastCookedAt ?? null,
  };
}

async function findBySource(url: string | null | undefined): Promise<{ id: string; title: string } | null> {
  const key = sourceKey(url);
  if (!key) return null;
  const match = (await store.getAll()).find((r) => sourceKey(r.sourceUrl) === key);
  return match ? { id: match.id, title: match.title } : null;
}

async function preview(data: unknown): Promise<RestorePreview> {
  const { recipes, invalid, total } = validateBackup(data);
  const ids = new Set((await store.getAll()).map((r) => r.id));
  const existing = recipes.filter((r) => ids.has(r.id)).length;
  return { total, valid: recipes.length, newRecipes: recipes.length - existing, existing, invalid };
}

function backupError(err: unknown): never {
  if (err instanceof BackupError) {
    throw new ApiError(400, 'invalid_backup', err.message, {}, { error: { code: 'invalid_backup', message: err.message }, preview: err.preview ?? null });
  }
  throw err;
}

store.requestPersistence();

export const localApi: Api = {
  session: async () => ({ authenticated: true, mode: 'none' as const }),
  login: async () => ({ authenticated: true }),
  logout: async () => ({ authenticated: true }),

  listRecipes: (params: ListParams) =>
    guard(async () => {
      const terms = (params.q ?? '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
      const tag = params.tag?.toLowerCase();
      const recipes = (await store.getAll())
        .filter((r) => {
          if (params.category && r.category !== params.category) return false;
          if (tag && !r.tags.includes(tag)) return false;
          if (params.favorite && !r.favorite) return false;
          if (terms.length) {
            const text = recipeSearchText(r);
            return terms.every((t) => text.includes(t));
          }
          return true;
        })
        .sort(SORTS[params.sort ?? 'recent']);
      return { recipes: recipes.map(toSummary) };
    }),

  tags: () =>
    guard(async () => {
      const counts = new Map<string, number>();
      for (const r of await store.getAll()) for (const t of r.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
      const tags = [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : 1));
      return { tags };
    }),

  getRecipe: (id: string) =>
    guard(async () => {
      const recipe = await store.get(id);
      if (!recipe) throw notFound();
      return { recipe };
    }),

  createRecipe: (input: RecipeInput, opts: { allowDuplicate?: boolean } = {}) =>
    guard(async () => {
      const parsed = RecipeInputSchema.parse(input);
      if (parsed.sourceUrl && !opts.allowDuplicate) {
        const existing = await findBySource(parsed.sourceUrl);
        if (existing) {
          const message = `You already saved this recipe as “${existing.title}”.`;
          throw new ApiError(409, 'duplicate', message, {}, { error: { code: 'duplicate', message, existing } });
        }
      }
      const recipe = build(parsed);
      await store.putMany([recipe]);
      return { recipe };
    }),

  updateRecipe: (id, patch) =>
    guard(async () => {
      const { markCooked, clearCooked, ...fields } = RecipePatchSchema.parse(patch);
      const current = await store.get(id);
      if (!current) throw notFound();
      const merged = RecipeInputSchema.parse({ ...stripMeta(current), ...fields });
      const recipe = build(merged, {
        id,
        createdAt: current.createdAt,
        lastCookedAt: markCooked ? new Date().toISOString() : clearCooked ? null : current.lastCookedAt,
      });
      await store.putMany([recipe]);
      return { recipe };
    }),

  deleteRecipe: (id: string) =>
    guard(async () => {
      if (!(await store.get(id))) throw notFound();
      await store.remove(id);
    }),

  importUrl: async () => {
    throw new ApiError(
      501,
      'url_import_unavailable',
      'Importing from a link needs the Tater Cooks server, and this copy runs entirely in your browser. Open the recipe page, copy the recipe, and paste it here instead.',
    );
  },

  importText: (text: string) =>
    guard(async (): Promise<ImportResult> => {
      const req = ImportTextRequestSchema.parse({ text });
      return { candidates: parseRecipeText(req.text), duplicateOf: null };
    }),

  previewRestore: (backup: unknown) =>
    guard(async () => {
      try {
        return { preview: await preview(backup) };
      } catch (err) {
        return backupError(err);
      }
    }),

  applyRestore: (backup: unknown, strategy) =>
    guard(async () => {
      let validated: ReturnType<typeof validateBackup>;
      try {
        validated = validateBackup(backup);
        if (validated.invalid.length) {
          const p = await preview(backup);
          const n = validated.invalid.length;
          throw new BackupError(`${n} recipe${n === 1 ? '' : 's'} in the backup are invalid, so nothing was restored.`, p);
        }
      } catch (err) {
        return backupError(err);
      }
      const ids = new Set((await store.getAll()).map((r) => r.id));
      const writes: Recipe[] = [];
      let added = 0;
      let replaced = 0;
      let skipped = 0;
      for (const r of validated.recipes) {
        const exists = ids.has(r.id);
        if (exists && strategy === 'skip-existing') {
          skipped++;
          continue;
        }
        writes.push(build(stripMeta(r), { id: r.id, createdAt: r.createdAt, updatedAt: r.updatedAt, lastCookedAt: r.lastCookedAt }));
        if (exists) replaced++;
        else added++;
      }
      await store.putMany(writes);
      return { result: { added, replaced, skipped } };
    }),

  exportUrl: null,
  exportBackup: () =>
    guard(async () => {
      const recipes = (await store.getAll()).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
      const data = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), recipes };
      return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    }),

  addSamples: () =>
    guard(async () => {
      const titles = new Set((await store.getAll()).map((r) => r.title));
      const fresh = sampleRecipes('Sample recipe. Delete it whenever you like.').filter((r) => !titles.has(r.title));
      const base = Date.now();
      // Stagger timestamps so "recently added" keeps the samples in a stable order.
      await store.putMany(fresh.map((r, i) => build(RecipeInputSchema.parse(r), { createdAt: new Date(base - i * 1000).toISOString(), updatedAt: new Date(base - i * 1000).toISOString() })));
      return { added: fresh.length };
    }),
};
