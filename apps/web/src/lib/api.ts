import type { ImportResult, Recipe, RecipeInput, RecipePatch, RecipeSort, RecipeSummary, RestorePreview } from '@mise/shared';
import { ApiError } from './api-error';
import { localApi } from './local-api';
import { BASENAME, BROWSER_STORAGE } from './runtime';

export { ApiError };

export const UNAUTHORIZED_EVENT = 'mise:unauthorized';

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (method !== 'GET') headers['x-mise-request'] = '1';
  if (body !== undefined) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(BASENAME === '/' ? path : BASENAME + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin', signal });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, 'network', 'Couldn’t reach your cookbook server. Check your connection and try again.');
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as { error?: { code: string; message: string; fields?: Record<string, string> } } | null;
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/')) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    const e = data?.error;
    throw new ApiError(res.status, e?.code ?? 'error', e?.message ?? `Request failed (${res.status})`, e?.fields ?? {}, data);
  }
  return data as T;
}

export type ListParams = { q?: string; category?: string; tag?: string; favorite?: boolean; sort?: RecipeSort };

export type { RestorePreview };

const serverApi = {
  session: () => request<{ authenticated: boolean; mode: 'password' | 'proxy' | 'none' }>('GET', '/api/auth/session'),
  login: (password: string) => request<{ authenticated: boolean }>('POST', '/api/auth/login', { password }),
  logout: () => request<{ authenticated: boolean }>('POST', '/api/auth/logout'),

  listRecipes: (params: ListParams, signal?: AbortSignal) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.category) qs.set('category', params.category);
    if (params.tag) qs.set('tag', params.tag);
    if (params.favorite) qs.set('favorite', '1');
    if (params.sort) qs.set('sort', params.sort);
    const s = qs.toString();
    return request<{ recipes: RecipeSummary[] }>('GET', `/api/recipes${s ? `?${s}` : ''}`, undefined, signal);
  },
  tags: () => request<{ tags: { tag: string; count: number }[] }>('GET', '/api/tags'),
  getRecipe: (id: string) => request<{ recipe: Recipe }>('GET', `/api/recipes/${encodeURIComponent(id)}`),
  createRecipe: (input: RecipeInput, opts: { allowDuplicate?: boolean } = {}) =>
    request<{ recipe: Recipe }>('POST', '/api/recipes', { ...input, ...(opts.allowDuplicate ? { allowDuplicate: true } : {}) }),
  updateRecipe: (id: string, patch: RecipePatch) => request<{ recipe: Recipe }>('PATCH', `/api/recipes/${encodeURIComponent(id)}`, patch),
  deleteRecipe: (id: string) => request<void>('DELETE', `/api/recipes/${encodeURIComponent(id)}`),

  importUrl: (url: string, signal?: AbortSignal) => request<ImportResult>('POST', '/api/import/url', { url }, signal),
  importText: (text: string) => request<ImportResult>('POST', '/api/import/text', { text }),

  previewRestore: (backup: unknown) => request<{ preview: RestorePreview }>('POST', '/api/restore?mode=preview', backup),
  applyRestore: (backup: unknown, strategy: 'skip-existing' | 'replace-existing') =>
    request<{ result: { added: number; replaced: number; skipped: number } }>('POST', `/api/restore?mode=apply&strategy=${strategy}`, backup),

  /** Server mode downloads through a plain link so the browser streams the file. */
  exportUrl: `${BASENAME === '/' ? '' : BASENAME}/api/export` as string | null,
  exportBackup: async (): Promise<Blob> => {
    throw new ApiError(400, 'unsupported', 'Use the download link.');
  },
  addSamples: async (): Promise<{ added: number }> => {
    throw new ApiError(400, 'unsupported', 'Run `npm run seed` on the server to add sample recipes.');
  },
};

export type Api = typeof serverApi;

/** The app talks to the Tater Cooks server, or (in the static GitHub Pages build) to IndexedDB in this browser. */
export const api: Api = BROWSER_STORAGE ? localApi : serverApi;
