import { Component, type ReactNode, Suspense, lazy, useEffect, useState } from 'react';
import { useMediaQuery, useReducedMotion } from '../../lib/hooks';
import styles from './HomeScene.module.css';
import { StillLifeSvg } from './StillLifeSvg';

const StillLife3D = lazy(() => import('./StillLife3D'));

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

class SceneBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * Decorative homepage motif. Always renders the static illustration first; on capable desktops
 * (and only without reduced motion) the 3D version loads after the page is idle and fades in.
 */
export function HomeScene() {
  const desktop = useMediaQuery('(min-width: 960px)');
  const reduced = useReducedMotion();
  const [load3d, setLoad3d] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!desktop || reduced || !webglAvailable()) {
      setLoad3d(false);
      return;
    }
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 300));
    const cancel = window.cancelIdleCallback ?? window.clearTimeout;
    const handle = idle(() => setLoad3d(true), { timeout: 2000 } as never);
    return () => cancel(handle as number);
  }, [desktop, reduced]);

  return (
    <div className={styles.scene} aria-hidden>
      <StillLifeSvg className={`${styles.svg} ${ready ? styles.hidden : ''}`} />
      {load3d && (
        <SceneBoundary fallback={null}>
          <Suspense fallback={null}>
            <div className={`${styles.canvas} ${ready ? styles.shown : ''}`}>
              <StillLife3D onReady={() => setReady(true)} />
            </div>
          </Suspense>
        </SceneBoundary>
      )}
    </div>
  );
}
