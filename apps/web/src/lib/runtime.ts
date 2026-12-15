/**
 * Build-time switch. `VITE_MISE_STORAGE=browser` produces a static build (e.g. for GitHub Pages) that keeps every
 * recipe in this browser's IndexedDB instead of talking to the Tater Cooks server. Nothing is shared between visitors.
 */
export const BROWSER_STORAGE = import.meta.env.VITE_MISE_STORAGE === 'browser';

/** The path the app is served from ('/' normally, '/tater_cooks/' on GitHub Pages), without a trailing slash for the router. */
export const BASENAME = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';
