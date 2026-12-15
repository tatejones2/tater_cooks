import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type RecipeInput, newId, parseIngredientLine } from '@mise/shared';
import { buildApp } from '../src/app';
import { openDatabase } from '../src/db/index';
import { hashPassword } from '../src/security/password';
import { createSafeFetcher, isPublicAddress } from '../src/services/import/safe-fetch';
import { fixture, startSite, testConfig } from './helpers';

const H = { 'x-mise-request': '1', 'content-type': 'application/json' };
/** For requests without a body */
const M = { 'x-mise-request': '1' };

function recipe(overrides: Partial<RecipeInput> = {}): RecipeInput {
  return {
    title: 'Test Soup',
    description: 'A soup for tests',
    baseServings: 4,
    yieldUnit: null,
    originalYield: null,
    prepMinutes: 10,
    cookMinutes: 20,
    totalMinutes: null,
    ingredients: ['2 cups stock', '1 onion, diced', 'Salt to taste'].map((l) => ({ id: newId(), group: null, ...parseIngredientLine(l) })),
    steps: [{ id: newId(), text: 'Simmer everything for 20 minutes.', group: null }],
    category: 'lunch',
    tags: ['soup', 'Quick'],
    notes: 'Family favourite',
    imageUrl: null,
    favorite: false,
    sourceType: 'manual',
    sourceUrl: null,
    sourceAuthor: null,
    sourceName: null,
    ...overrides,
  };
}

describe('password-protected API', () => {
  let app: FastifyInstance;
  let cookie = '';
  beforeAll(async () => {
    app = await buildApp(testConfig({ authMode: 'password', passwordHash: await hashPassword('correct horse battery') }), { db: openDatabase(':memory:'), logger: false });
  });
  afterAll(() => app.close());

  it('rejects unauthenticated requests', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/recipes' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/export' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/import/url', headers: H, payload: { url: 'https://example.com' } })).statusCode).toBe(401);
    const session = await app.inject({ method: 'GET', url: '/api/auth/session' });
    expect(session.json()).toEqual({ authenticated: false, mode: 'password' });
  });

  it('rejects a wrong password and accepts the right one with a hardened cookie', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', headers: H, payload: { password: 'nope' } })).statusCode).toBe(401);
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', headers: H, payload: { password: 'correct horse battery' } });
    expect(res.statusCode).toBe(200);
    const set = String(res.headers['set-cookie']);
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/SameSite=Strict/);
    cookie = set.split(';')[0]!;
    expect((await app.inject({ method: 'GET', url: '/api/recipes', headers: { cookie } })).statusCode).toBe(200);
  });

  it('requires the CSRF header and same origin for mutations even when signed in', async () => {
    const noHeader = await app.inject({ method: 'POST', url: '/api/recipes', headers: { cookie, 'content-type': 'application/json' }, payload: recipe() });
    expect(noHeader.statusCode).toBe(403);
    const crossOrigin = await app.inject({ method: 'POST', url: '/api/recipes', headers: { ...H, cookie, origin: 'https://evil.example' }, payload: recipe() });
    expect(crossOrigin.statusCode).toBe(403);
  });

  it('logs out', async () => {
    await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { ...M, cookie } });
    expect((await app.inject({ method: 'GET', url: '/api/recipes', headers: { cookie } })).statusCode).toBe(401);
  });
});

describe('recipes API', () => {
  let app: FastifyInstance;
  let dir: string;
  let dbPath: string;
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'mise-test-'));
    dbPath = join(dir, 'mise.db');
    app = await buildApp(testConfig({ databasePath: dbPath }), { logger: false });
  });
  afterAll(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('creates, reads, and persists across a restart', async () => {
    const created = await app.inject({ method: 'POST', url: '/api/recipes', headers: H, payload: recipe() });
    expect(created.statusCode).toBe(201);
    const { recipe: saved } = created.json();
    expect(saved.tags).toEqual(['soup', 'quick']);
    expect(saved.ingredients[0].quantity).toEqual({ kind: 'exact', numerator: 2, denominator: 1 });

    await app.close();
    app = await buildApp(testConfig({ databasePath: dbPath }), { logger: false });
    const again = (await app.inject({ method: 'GET', url: `/api/recipes/${saved.id}` })).json().recipe;
    expect(again).toEqual(saved);
  });

  it('validates input with field-level errors', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/recipes', headers: H, payload: recipe({ title: '  ', baseServings: -1 }) });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error.code).toBe('validation');
    expect(Object.keys(body.error.fields)).toEqual(expect.arrayContaining(['title', 'baseServings']));
    const badUrl = await app.inject({ method: 'POST', url: '/api/recipes', headers: H, payload: recipe({ imageUrl: 'javascript:alert(1)' }) });
    expect(badUrl.statusCode).toBe(400);
    const badRange = recipe();
    badRange.ingredients[0]!.quantity = { kind: 'range', min: { numerator: 3, denominator: 1 }, max: { numerator: 2, denominator: 1 } };
    expect((await app.inject({ method: 'POST', url: '/api/recipes', headers: H, payload: badRange })).statusCode).toBe(400);
  });

  it('searches title, ingredients and tags case-insensitively, and filters', async () => {
    await app.inject({ method: 'POST', url: '/api/recipes', headers: H, payload: recipe({ title: 'Banana Bread', category: 'desserts', tags: ['baking'], ingredients: [{ id: newId(), group: null, ...parseIngredientLine('3 ripe bananas') }], favorite: true, totalMinutes: 70 }) });
    const titles = async (qs: string) => (await app.inject({ method: 'GET', url: `/api/recipes?${qs}` })).json().recipes.map((r: { title: string }) => r.title);
    expect(await titles('q=BANANA')).toEqual(['Banana Bread']);
    expect(await titles('q=onion')).toEqual(['Test Soup']);
    expect(await titles('q=quick')).toEqual(['Test Soup']);
    expect(await titles('q=50%25')).toEqual([]);
    expect(await titles('category=desserts')).toEqual(['Banana Bread']);
    expect(await titles('tag=baking')).toEqual(['Banana Bread']);
    expect(await titles('favorite=1')).toEqual(['Banana Bread']);
    expect(await titles('sort=alpha')).toEqual(['Banana Bread', 'Test Soup']);
    // Test Soup has prep+cook = 30 min; Banana Bread total 70
    expect(await titles('sort=time')).toEqual(['Test Soup', 'Banana Bread']);
    expect((await app.inject({ method: 'GET', url: '/api/recipes?sort=bogus' })).statusCode).toBe(400);
  });

  it('patches favorite, marks cooked, edits, and deletes', async () => {
    const id = (await app.inject({ method: 'GET', url: '/api/recipes?q=soup' })).json().recipes[0].id;
    const fav = await app.inject({ method: 'PATCH', url: `/api/recipes/${id}`, headers: H, payload: { favorite: true } });
    expect(fav.json().recipe.favorite).toBe(true);
    const cooked = await app.inject({ method: 'PATCH', url: `/api/recipes/${id}`, headers: H, payload: { markCooked: true } });
    expect(cooked.json().recipe.lastCookedAt).toBeTruthy();
    const titles = async (qs: string) => (await app.inject({ method: 'GET', url: `/api/recipes?${qs}` })).json().recipes.map((r: { title: string }) => r.title);
    expect((await titles('sort=cooked'))[0]).toBe('Test Soup');
    const edited = await app.inject({ method: 'PATCH', url: `/api/recipes/${id}`, headers: H, payload: { title: 'Better Soup', notes: '' } });
    expect(edited.json().recipe).toMatchObject({ title: 'Better Soup', notes: null, favorite: true });
    expect((await app.inject({ method: 'PATCH', url: `/api/recipes/${id}`, headers: H, payload: { title: '' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PATCH', url: '/api/recipes/missing', headers: H, payload: { favorite: true } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/api/recipes/${id}`, headers: M })).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: `/api/recipes/${id}` })).statusCode).toBe(404);
  });

  it('detects duplicate sources unless explicitly allowed', async () => {
    const src = { sourceType: 'url' as const, sourceUrl: 'https://www.recipes.test/chili/?utm_source=newsletter' };
    expect((await app.inject({ method: 'POST', url: '/api/recipes', headers: H, payload: recipe({ title: 'Chili', ...src }) })).statusCode).toBe(201);
    const dup = await app.inject({ method: 'POST', url: '/api/recipes', headers: H, payload: recipe({ title: 'Chili again', sourceType: 'url', sourceUrl: 'https://recipes.test/chili' }) });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.existing.title).toBe('Chili');
    const allowed = await app.inject({ method: 'POST', url: '/api/recipes', headers: H, payload: { ...recipe({ title: 'Chili again', ...src }), allowDuplicate: true } });
    expect(allowed.statusCode).toBe(201);
  });

  it('exports and restores, failing safely on invalid backups', async () => {
    const exported = await app.inject({ method: 'GET', url: '/api/export' });
    expect(exported.headers['content-disposition']).toMatch(/attachment; filename="tater-cooks-backup-/);
    const backup = exported.json();
    expect(backup).toMatchObject({ format: 'mise-cookbook', version: 1 });
    const count = backup.recipes.length;
    expect(count).toBeGreaterThan(1);

    // Restoring onto itself: everything already exists
    const preview = await app.inject({ method: 'POST', url: '/api/restore?mode=preview', headers: H, payload: backup });
    expect(preview.json().preview).toMatchObject({ total: count, valid: count, existing: count, newRecipes: 0, invalid: [] });

    // Delete one, then restore: it comes back with notes, tags and source intact
    const victim = backup.recipes.find((r: { sourceUrl: string | null }) => r.sourceUrl);
    await app.inject({ method: 'DELETE', url: `/api/recipes/${victim.id}`, headers: M });
    const applied = await app.inject({ method: 'POST', url: '/api/restore?mode=apply&strategy=skip-existing', headers: H, payload: backup });
    expect(applied.json().result).toEqual({ added: 1, replaced: 0, skipped: count - 1 });
    expect((await app.inject({ method: 'GET', url: `/api/recipes/${victim.id}` })).json().recipe).toEqual(victim);

    // Invalid backups change nothing
    const broken = { ...backup, recipes: [...backup.recipes, { ...backup.recipes[0], id: 'new-one', title: '' }] };
    const rejected = await app.inject({ method: 'POST', url: '/api/restore?mode=apply&strategy=replace-existing', headers: H, payload: broken });
    expect(rejected.statusCode).toBe(400);
    expect(rejected.json().preview.invalid).toHaveLength(1);
    expect((await app.inject({ method: 'GET', url: '/api/recipes' })).json().recipes).toHaveLength(count);
    expect((await app.inject({ method: 'POST', url: '/api/restore?mode=apply', headers: H, payload: { hello: 'world' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/recipes' })).json().recipes).toHaveLength(count);
  });

  it('parses pasted text without saving anything', async () => {
    const before = (await app.inject({ method: 'GET', url: '/api/recipes' })).json().recipes.length;
    const res = await app.inject({ method: 'POST', url: '/api/import/text', headers: H, payload: { text: fixture('pasted/chatgpt-chicken.md') } });
    expect(res.statusCode).toBe(200);
    expect(res.json().candidates[0].draft.title).toBe('Lemon Garlic Chicken');
    expect((await app.inject({ method: 'GET', url: '/api/recipes' })).json().recipes.length).toBe(before);
    expect((await app.inject({ method: 'POST', url: '/api/import/text', headers: H, payload: { text: '' } })).statusCode).toBe(400);
  });

  it('rejects blocked URLs with a useful message', async () => {
    for (const url of ['http://127.0.0.1/admin', 'http://169.254.169.254/latest/meta-data/', 'file:///etc/passwd', 'http://localhost:3000/api/export']) {
      const res = await app.inject({ method: 'POST', url: '/api/import/url', headers: H, payload: { url } });
      expect(res.statusCode, url).toBe(400);
      expect(res.json().error.message.length).toBeGreaterThan(10);
    }
  });
});

describe('URL import end to end against a controlled site', () => {
  let app: FastifyInstance;
  let site: Awaited<ReturnType<typeof startSite>>;
  beforeAll(async () => {
    site = await startSite({
      '/robots.txt': () => ({ headers: { 'content-type': 'text/plain' }, body: 'User-agent: *\nDisallow: /members/\n' }),
      '/smoky-black-bean-chili/': () => ({ body: fixture('html/jsonld-graph.html') }),
      '/members/secret-recipe': () => ({ body: fixture('html/jsonld-graph.html') }),
      '/about': () => ({ body: fixture('html/no-recipe.html') }),
    });
    const fetcher = createSafeFetcher({
      timeoutMs: 2000,
      maxBytes: 1_000_000,
      allowedPorts: [site.port],
      resolve: async (host) => (host === 'recipes.test' ? [{ address: '127.0.0.1', family: 4 }] : []),
      isAllowedAddress: (ip) => ip === '127.0.0.1' || isPublicAddress(ip),
    });
    app = await buildApp(testConfig(), { db: openDatabase(':memory:'), fetcher, logger: false });
  });
  afterAll(async () => {
    await app.close();
    site.server.close();
  });
  const importUrl = (path: string) => app.inject({ method: 'POST', url: '/api/import/url', headers: H, payload: { url: `http://recipes.test:${site.port}${path}` } });

  it('returns an unsaved draft with attribution and no duplicate', async () => {
    const res = await importUrl('/smoky-black-bean-chili/');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.duplicateOf).toBeNull();
    expect(body.candidates[0].draft).toMatchObject({ title: 'Smoky Black Bean Chili & Cornbread', baseServings: 6, sourceName: 'Test Kitchen', sourceAuthor: 'Ada Lovelace, Grace Hopper' });
    expect((await app.inject({ method: 'GET', url: '/api/recipes' })).json().recipes).toHaveLength(0);
  });

  it('flags a duplicate once the recipe is saved', async () => {
    const draft = (await importUrl('/smoky-black-bean-chili/')).json().candidates[0].draft;
    expect((await app.inject({ method: 'POST', url: '/api/recipes', headers: H, payload: draft })).statusCode).toBe(201);
    const again = (await importUrl('/smoky-black-bean-chili/')).json();
    expect(again.duplicateOf.title).toBe('Smoky Black Bean Chili & Cornbread');
  });

  it('respects robots.txt and explains pages with no recipe', async () => {
    const robots = await importUrl('/members/secret-recipe');
    expect(robots.json().error.code).toBe('robots_disallowed');
    const none = await importUrl('/about');
    expect(none.statusCode).toBe(422);
    expect(none.json().error).toMatchObject({ code: 'no_recipe' });
    expect(none.json().error.message).toMatch(/paste the recipe text/);
  });
});
