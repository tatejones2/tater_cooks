import type { FractionStyle } from '@mise/shared';
import { useSyncExternalStore } from 'react';

/** UI preferences live in localStorage; recipes never do. */
type Prefs = { fractionStyle: FractionStyle };
const KEY = 'mise:prefs';
const DEFAULTS: Prefs = { fractionStyle: 'unicode' };
const listeners = new Set<() => void>();

function read(): Prefs {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>) };
  } catch {
    return DEFAULTS;
  }
}

let cache = typeof localStorage === 'undefined' ? DEFAULTS : read();

export function setPreference<K extends keyof Prefs>(key: K, value: Prefs[K]) {
  cache = { ...cache, [key]: value };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* storage may be unavailable (private mode) */
  }
  listeners.forEach((l) => l());
}

export function usePreferences(): Prefs {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => cache,
    () => DEFAULTS,
  );
}

/** Per-recipe ingredient checklist, kept locally so it survives a refresh while cooking. */
export function loadChecked(recipeId: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(`mise:checked:${recipeId}`) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

export function saveChecked(recipeId: string, ids: Set<string>) {
  try {
    if (ids.size) localStorage.setItem(`mise:checked:${recipeId}`, JSON.stringify([...ids]));
    else localStorage.removeItem(`mise:checked:${recipeId}`);
  } catch {
    /* ignore */
  }
}
