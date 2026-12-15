/**
 * Static hosts such as GitHub Pages let browsers cache index.html (10 minutes there), so a visitor can keep seeing the
 * previous release after a deploy. We compare the entry script this page is running with the one the server serves now.
 */
const ENTRY = /\/assets\/index-[\w-]+\.js/;
const GUARD_KEY = 'mise:reloaded-for';

function runningEntry(): string | null {
  for (const s of document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]')) {
    const m = s.src.match(ENTRY);
    if (m) return m[0];
  }
  return null;
}

/** Fetches index.html past the HTTP cache. `cache: 'reload'` also refreshes the cached copy, so a reload then gets it. */
async function servedEntry(): Promise<string | null> {
  try {
    const res = await fetch(import.meta.env.BASE_URL, { cache: 'reload', headers: { accept: 'text/html' } });
    if (!res.ok) return null;
    return (await res.text()).match(ENTRY)?.[0] ?? null;
  } catch {
    return null;
  }
}

export async function newerVersionAvailable(): Promise<string | null> {
  const running = runningEntry();
  if (!running) return null; // dev server, tests
  const served = await servedEntry();
  return served && served !== running ? served : null;
}

/** On startup: if a newer release is live, reload once into it (guarded so a lagging CDN can't cause a loop). */
export async function reloadIfOutdated(): Promise<void> {
  const latest = await newerVersionAvailable();
  if (!latest) return;
  try {
    if (sessionStorage.getItem(GUARD_KEY) === latest) return;
    sessionStorage.setItem(GUARD_KEY, latest);
  } catch {
    return;
  }
  window.location.reload();
}

/** While open: check when the tab becomes visible again, at most every 5 minutes. */
export function watchForUpdates(onUpdate: () => void): () => void {
  let last = Date.now();
  let notified = false;
  const check = async () => {
    if (notified || document.visibilityState !== 'visible' || Date.now() - last < 5 * 60_000) return;
    last = Date.now();
    if (await newerVersionAvailable()) {
      notified = true;
      onUpdate();
    }
  };
  document.addEventListener('visibilitychange', check);
  return () => document.removeEventListener('visibilitychange', check);
}
