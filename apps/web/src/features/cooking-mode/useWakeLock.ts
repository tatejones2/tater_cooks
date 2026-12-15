import { useCallback, useEffect, useRef, useState } from 'react';

type Sentinel = { release: () => Promise<void>; addEventListener: (t: 'release', cb: () => void) => void };

/** Screen Wake Lock, only when explicitly requested; re-acquired when the tab becomes visible again. */
export function useWakeLock() {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wanted = useRef(false);
  const sentinel = useRef<Sentinel | null>(null);

  const acquire = useCallback(async () => {
    if (!supported) return;
    try {
      const s = (await (navigator as Navigator & { wakeLock: { request: (t: 'screen') => Promise<Sentinel> } }).wakeLock.request('screen')) as Sentinel;
      sentinel.current = s;
      setActive(true);
      setError(null);
      s.addEventListener('release', () => setActive(false));
    } catch {
      setError('Your device didn’t allow keeping the screen on (it may be in battery-saver mode).');
      setActive(false);
    }
  }, [supported]);

  const release = useCallback(async () => {
    wanted.current = false;
    await sentinel.current?.release().catch(() => {});
    sentinel.current = null;
    setActive(false);
  }, []);

  const request = useCallback(async () => {
    wanted.current = true;
    await acquire();
  }, [acquire]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && wanted.current && !sentinel.current) void acquire();
      if (document.visibilityState === 'hidden') sentinel.current = null;
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel.current?.release().catch(() => {});
    };
  }, [acquire]);

  return { supported, active, error, request, release };
}
