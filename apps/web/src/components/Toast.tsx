import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react';
import styles from './Toast.module.css';

type Tone = 'success' | 'info' | 'error';
type Toast = { id: number; message: string; tone: Tone; action?: { label: string; onClick: () => void } };
type Ctx = { show: (message: string, opts?: { tone?: Tone; action?: Toast['action']; duration?: number }) => void };

const ToastContext = createContext<Ctx | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const show = useCallback<Ctx['show']>(
    (message, opts = {}) => {
      const id = nextId.current++;
      setToasts((t) => [...t.slice(-2), { id, message, tone: opts.tone ?? 'success', action: opts.action }]);
      window.setTimeout(() => dismiss(id), opts.duration ?? (opts.action ? 7000 : 4000));
    },
    [dismiss],
  );
  const value = useMemo(() => ({ show }), [show]);
  const Icon = { success: CheckCircle2, info: Info, error: TriangleAlert };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className={styles.region} role="status" aria-live="polite" aria-atomic="false" data-toasts>
        {toasts.map((t) => {
          const I = Icon[t.tone];
          return (
            <div key={t.id} className={`${styles.toast} ${styles[t.tone]}`}>
              <I size={18} aria-hidden />
              <span className={styles.message}>{t.message}</span>
              {t.action && (
                <button
                  type="button"
                  className={styles.action}
                  onClick={() => {
                    t.action!.onClick();
                    dismiss(t.id);
                  }}
                >
                  {t.action.label}
                </button>
              )}
              <button type="button" className={styles.close} onClick={() => dismiss(t.id)} aria-label="Dismiss notification">
                <X size={16} aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): Ctx {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
