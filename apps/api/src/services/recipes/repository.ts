import { randomUUID } from 'node:crypto';
import {
  type Recipe,
  type RecipeInput,
  type RecipeSort,
  type RecipeSummary,
  RecipeInputSchema,
  recipeSearchText as searchText,
  sourceKey,
  stripMeta,
  withStableIds,
} from '@mise/shared';
import { type Db, transaction } from '../../db/index';

type Row = {
  id: string;
  title: string;
  description: string | null;
  base_servings: number | null;
  yield_unit: string | null;
  original_yield: string | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  total_minutes: number | null;
  ingredients: string;
  steps: string;
  category: string;
  tags: string;
  notes: string | null;
  image_url: string | null;
  favorite: number;
  source_type: string;
  source_url: string | null;
  source_key: string | null;
  source_author: string | null;
  source_name: string | null;
  search_text: string;
  created_at: string;
  updated_at: string;
  last_cooked_at: string | null;
};

export { sourceKey, stripMeta };

function toRecipe(row: Row): Recipe {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    baseServings: row.base_servings,
    yieldUnit: row.yield_unit,
    originalYield: row.original_yield,
    prepMinutes: row.prep_minutes,
    cookMinutes: row.cook_minutes,
    totalMinutes: row.total_minutes,
    ingredients: JSON.parse(row.ingredients),
    steps: JSON.parse(row.steps),
    category: row.category as Recipe['category'],
    tags: JSON.parse(row.tags),
    notes: row.notes,
    imageUrl: row.image_url,
    favorite: row.favorite === 1,
    sourceType: row.source_type as Recipe['sourceType'],
    sourceUrl: row.source_url,
    sourceAuthor: row.source_author,
    sourceName: row.source_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastCookedAt: row.last_cooked_at,
  };
}

function toSummary(r: Recipe): RecipeSummary {
  const { id, title, description, category, tags, imageUrl, favorite, baseServings, yieldUnit, prepMinutes, cookMinutes, totalMinutes, createdAt, updatedAt, lastCookedAt, sourceName } = r;
  return { id, title, description, category, tags, imageUrl, favorite, baseServings, yieldUnit, prepMinutes, cookMinutes, totalMinutes, createdAt, updatedAt, lastCookedAt, sourceName };
}

function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export type ListOptions = { q?: string; category?: string; tag?: string; favorite?: boolean; sort?: RecipeSort };

export class RecipeRepository {
  constructor(private readonly db: Db) {}

  list(opts: ListOptions = {}): RecipeSummary[] {
    const where: string[] = [];
    const params: (string | number)[] = [];
    for (const term of (opts.q ?? '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8)) {
      where.push("search_text LIKE ? ESCAPE '\\'");
      params.push(`%${escapeLike(term)}%`);
    }
    if (opts.category) {
      where.push('category = ?');
      params.push(opts.category);
    }
    if (opts.tag) {
      where.push('EXISTS (SELECT 1 FROM json_each(recipes.tags) WHERE json_each.value = ?)');
      params.push(opts.tag.toLowerCase());
    }
    if (opts.favorite) where.push('favorite = 1');

    const order: Record<RecipeSort, string> = {
      recent: 'created_at DESC',
      cooked: 'last_cooked_at IS NULL, last_cooked_at DESC, created_at DESC',
      alpha: 'title COLLATE NOCASE ASC',
      time: `display_time IS NULL, display_time ASC, title COLLATE NOCASE ASC`,
    };
    const sql = `
      SELECT *, COALESCE(total_minutes, CASE WHEN prep_minutes IS NOT NULL AND cook_minutes IS NOT NULL THEN prep_minutes + cook_minutes END) AS display_time
      FROM recipes ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY ${order[opts.sort ?? 'recent']}`;
    return (this.db.prepare(sql).all(...params) as Row[]).map((row) => toSummary(toRecipe(row)));
  }

  tags(): { tag: string; count: number }[] {
    return this.db
      .prepare('SELECT json_each.value AS tag, COUNT(*) AS count FROM recipes, json_each(recipes.tags) GROUP BY json_each.value ORDER BY count DESC, tag ASC')
      .all() as { tag: string; count: number }[];
  }

  get(id: string): Recipe | null {
    const row = this.db.prepare('SELECT * FROM recipes WHERE id = ?').get(id) as Row | undefined;
    return row ? toRecipe(row) : null;
  }

  all(): Recipe[] {
    return (this.db.prepare('SELECT * FROM recipes ORDER BY created_at ASC').all() as Row[]).map(toRecipe);
  }

  count(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM recipes').get() as { n: number }).n;
  }

  findBySource(url: string | null | undefined): { id: string; title: string } | null {
    const key = sourceKey(url);
    if (!key) return null;
    return (this.db.prepare('SELECT id, title FROM recipes WHERE source_key = ? LIMIT 1').get(key) as { id: string; title: string } | undefined) ?? null;
  }

  create(input: RecipeInput, meta: { id?: string; createdAt?: string; updatedAt?: string; lastCookedAt?: string | null } = {}): Recipe {
    const r = withStableIds(input);
    const now = new Date().toISOString();
    const id = meta.id ?? randomUUID();
    this.db
      .prepare(
        `INSERT INTO recipes (id, title, description, base_servings, yield_unit, original_yield, prep_minutes, cook_minutes, total_minutes,
          ingredients, steps, category, tags, notes, image_url, favorite, source_type, source_url, source_key, source_author, source_name,
          search_text, created_at, updated_at, last_cooked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id, r.title, r.description, r.baseServings, r.yieldUnit, r.originalYield, r.prepMinutes, r.cookMinutes, r.totalMinutes,
        JSON.stringify(r.ingredients), JSON.stringify(r.steps), r.category, JSON.stringify(r.tags), r.notes, r.imageUrl,
        r.favorite ? 1 : 0, r.sourceType, r.sourceUrl, sourceKey(r.sourceUrl), r.sourceAuthor, r.sourceName,
        searchText(r), meta.createdAt ?? now, meta.updatedAt ?? now, meta.lastCookedAt ?? null,
      );
    return this.get(id)!;
  }

  update(id: string, patch: Partial<RecipeInput> & { markCooked?: boolean; clearCooked?: boolean }): Recipe | null {
    return transaction(this.db, () => {
      const current = this.get(id);
      if (!current) return null;
      const { markCooked, clearCooked, ...fields } = patch;
      const merged = RecipeInputSchema.parse({ ...stripMeta(current), ...fields });
      const r = withStableIds(merged);
      const lastCookedAt = markCooked ? new Date().toISOString() : clearCooked ? null : current.lastCookedAt;
      this.db
        .prepare(
          `UPDATE recipes SET title = ?, description = ?, base_servings = ?, yield_unit = ?, original_yield = ?, prep_minutes = ?,
            cook_minutes = ?, total_minutes = ?, ingredients = ?, steps = ?, category = ?, tags = ?, notes = ?, image_url = ?,
            favorite = ?, source_type = ?, source_url = ?, source_key = ?, source_author = ?, source_name = ?, search_text = ?,
            updated_at = ?, last_cooked_at = ?
           WHERE id = ?`,
        )
        .run(
          r.title, r.description, r.baseServings, r.yieldUnit, r.originalYield, r.prepMinutes, r.cookMinutes, r.totalMinutes,
          JSON.stringify(r.ingredients), JSON.stringify(r.steps), r.category, JSON.stringify(r.tags), r.notes, r.imageUrl,
          r.favorite ? 1 : 0, r.sourceType, r.sourceUrl, sourceKey(r.sourceUrl), r.sourceAuthor, r.sourceName, searchText(r),
          new Date().toISOString(), lastCookedAt, id,
        );
      return this.get(id);
    });
  }

  delete(id: string): boolean {
    return Number(this.db.prepare('DELETE FROM recipes WHERE id = ?').run(id).changes) > 0;
  }

  /** Insert or replace a full recipe (used by restore), keeping its id and timestamps. */
  upsertFull(recipe: Recipe): void {
    this.db.prepare('DELETE FROM recipes WHERE id = ?').run(recipe.id);
    this.create(stripMeta(recipe), { id: recipe.id, createdAt: recipe.createdAt, updatedAt: recipe.updatedAt, lastCookedAt: recipe.lastCookedAt });
  }
}
