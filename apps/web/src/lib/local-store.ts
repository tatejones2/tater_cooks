import type { Recipe } from '@mise/shared';

/** Minimal IndexedDB wrapper: one object store of full recipes, keyed by id. */
const DB_NAME = 'mise-cookbook';
const STORE = 'recipes';

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser can’t store recipes (IndexedDB is unavailable, which can happen in private browsing).'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Couldn’t open browser storage.'));
    req.onblocked = () => reject(new Error('Browser storage is busy in another tab. Close other Tater Cooks tabs and try again.'));
  });
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Couldn’t save to browser storage.'));
    tx.onabort = () => reject(tx.error ?? new Error('Saving to browser storage was cancelled (the device may be out of space).'));
  });
}

export async function getAll(): Promise<Recipe[]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result as Recipe[]);
    req.onerror = () => reject(req.error);
  });
}

export async function get(id: string): Promise<Recipe | null> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
    req.onsuccess = () => resolve((req.result as Recipe | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

/** Write several recipes in one transaction: all or nothing. */
export async function putMany(recipes: Recipe[]): Promise<void> {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  for (const r of recipes) store.put(r);
  await done(tx);
}

export async function remove(id: string): Promise<void> {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).delete(id);
  await done(tx);
}

/** Ask the browser not to evict our data under storage pressure. Best effort. */
export function requestPersistence(): void {
  void navigator.storage?.persist?.().catch(() => undefined);
}
