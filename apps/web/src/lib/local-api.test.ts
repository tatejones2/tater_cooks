import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type RecipeInput, sampleRecipes } from '@mise/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from './api-error';
import { localApi as api } from './local-api';

const fixture = (name: string) => readFileSync(resolve(__dirname, '../../../../tests/fixtures/pasted', name), 'utf8');

function recipe(overrides: Partial<RecipeInput> = {}): RecipeInput {
  return { ...sampleRecipes()[1]!, tags: [], ...overrides };
}

async function expectApiError(p: Promise<unknown>, status: number, code: string) {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(ApiError);
  expect((err as ApiError).status).toBe(status);
  expect((err as ApiError).code).toBe(code);
  return err as ApiError;
}

// One IndexedDB for the whole file, so tests build on each other in order.
describe('browser-only API (GitHub Pages build)', () => {
  let pancakeId = '';

  it('creates, reads and lists recipes', async () => {
    const { recipe: created } = await api.createRecipe(recipe({ title: 'Pancakes', tags: ['weekend'], sourceUrl: 'https://www.example.com/pancakes/?utm_source=x' }));
    pancakeId = created.id;
    expect(created.createdAt).toBeTruthy();
    expect((await api.getRecipe(created.id)).recipe.title).toBe('Pancakes');
    await api.createRecipe(recipe({ title: 'apple tart', category: 'desserts', totalMinutes: 20, prepMinutes: null, cookMinutes: null }));
    const { recipes } = await api.listRecipes({ sort: 'alpha' });
    expect(recipes.map((r) => r.title)).toEqual(['apple tart', 'Pancakes']);
  });

  it('searches every term across title and ingredients, and filters by category, tag and favorite', async () => {
    expect((await api.listRecipes({ q: 'pancakes buttermilk' })).recipes.map((r) => r.title)).toEqual(['Pancakes']);
    expect((await api.listRecipes({ q: 'pancakes caviar' })).recipes).toEqual([]);
    expect((await api.listRecipes({ category: 'desserts' })).recipes.map((r) => r.title)).toEqual(['apple tart']);
    expect((await api.listRecipes({ tag: 'Weekend' })).recipes.map((r) => r.title)).toEqual(['Pancakes']);
    expect((await api.listRecipes({ favorite: true })).recipes).toEqual([]);
    expect((await api.tags()).tags).toEqual([{ tag: 'weekend', count: 1 }]);
  });

  it('refuses a duplicate source URL unless asked, like the server (409 with the existing recipe)', async () => {
    const err = await expectApiError(api.createRecipe(recipe({ title: 'Again', sourceUrl: 'http://example.com/pancakes' })), 409, 'duplicate');
    expect((err.body as { error: { existing: { id: string } } }).error.existing.id).toBe(pancakeId);
    await api.createRecipe(recipe({ title: 'Again', sourceUrl: 'http://example.com/pancakes' }), { allowDuplicate: true });
  });

  it('validates input with the shared schema and reports field errors', async () => {
    const err = await expectApiError(api.createRecipe(recipe({ title: '' })), 400, 'validation');
    expect(Object.keys(err.fields)).toContain('title');
  });

  it('patches, marks cooked and sorts by recently cooked', async () => {
    const { recipe: updated } = await api.updateRecipe(pancakeId, { favorite: true, markCooked: true });
    expect(updated.favorite).toBe(true);
    expect(updated.lastCookedAt).toBeTruthy();
    expect((await api.listRecipes({ sort: 'cooked' })).recipes[0]!.id).toBe(pancakeId);
    expect((await api.updateRecipe(pancakeId, { clearCooked: true })).recipe.lastCookedAt).toBeNull();
    await expectApiError(api.updateRecipe('missing', { favorite: true }), 404, 'not_found');
  });

  it('exports a backup that restores into a cookbook, previewing first and never deleting', async () => {
    const blob = await api.exportBackup();
    const backup = JSON.parse(await blob.text());
    expect(backup).toMatchObject({ format: 'mise-cookbook', version: 1 });
    expect(backup.recipes).toHaveLength(3);

    await api.deleteRecipe(pancakeId);
    await expectApiError(api.getRecipe(pancakeId), 404, 'not_found');
    const extra = (await api.createRecipe(recipe({ title: 'Not in backup' }))).recipe;

    expect((await api.previewRestore(backup)).preview).toMatchObject({ total: 3, newRecipes: 1, existing: 2 });
    expect((await api.applyRestore(backup, 'skip-existing')).result).toEqual({ added: 1, replaced: 0, skipped: 2 });
    expect((await api.getRecipe(pancakeId)).recipe.favorite).toBe(true);
    expect((await api.getRecipe(extra.id)).recipe.title).toBe('Not in backup');
  });

  it('rejects broken backups without changing anything', async () => {
    await expectApiError(api.previewRestore({ hello: 'world' }), 400, 'invalid_backup');
    const before = (await api.listRecipes({})).recipes.length;
    const bad = { format: 'mise-cookbook', version: 1, recipes: [{ id: 'x', title: 'Broken' }] };
    await expectApiError(api.applyRestore(bad, 'replace-existing'), 400, 'invalid_backup');
    expect((await api.listRecipes({})).recipes).toHaveLength(before);
  });

  it('imports pasted AI text with the shared parser, and explains that link import needs the server', async () => {
    const res = await api.importText(fixture('chatgpt-chicken.md'));
    expect(res.candidates[0]!.draft.title).toBe('Lemon Garlic Chicken');
    await expectApiError(api.importUrl('https://example.com/recipe'), 501, 'url_import_unavailable');
  });

  it('adds the sample recipes once', async () => {
    const { added } = await api.addSamples();
    expect(added).toBeGreaterThan(3);
    expect((await api.addSamples()).added).toBe(0);
  });
});
