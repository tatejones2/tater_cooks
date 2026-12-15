import { type FractionStyle, type Rational, type Recipe, findTimers } from '@mise/shared';
import { ArrowLeft, ArrowRight, ListChecks, Sun, SunDim, Timer, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { IngredientList } from '../scaling/IngredientList';
import styles from './CookingMode.module.css';
import { useTimers } from './timers';
import { useWakeLock } from './useWakeLock';

/**
 * Full-screen, step-by-step cooking view with large type. Uses a native modal <dialog> so focus
 * is contained, and Escape exits. Arrow keys move between steps.
 */
export function CookingMode({
  recipe,
  factor,
  servingsLabel,
  fractionStyle,
  checked,
  onToggle,
  onClose,
}: {
  recipe: Recipe;
  factor: Rational;
  servingsLabel: string | null;
  fractionStyle: FractionStyle;
  checked: Set<string>;
  onToggle: (id: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const [showIngredients, setShowIngredients] = useState(false);
  const wake = useWakeLock();
  const { start } = useTimers();
  const steps = recipe.steps;
  const step = steps[index];
  const total = steps.length;

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal?.();
    return () => {
      void wake.release();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(total - 1, i + 1));
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [total]);

  const timers = step ? findTimers(step.text) : [];

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-label={`Cooking mode: ${recipe.title}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className={styles.shell}>
        <header className={styles.top}>
          <div className={styles.titleWrap}>
            <span className="eyebrow">Cooking</span>
            <h2 className={styles.title}>{recipe.title}</h2>
          </div>
          <div className={styles.topActions}>
            <button type="button" className={`btn btn-secondary btn-sm ${showIngredients ? styles.on : ''}`} aria-pressed={showIngredients} onClick={() => setShowIngredients((s) => !s)}>
              <ListChecks size={16} aria-hidden /> Ingredients
            </button>
            {wake.supported ? (
              <button type="button" className={`btn btn-secondary btn-sm ${wake.active ? styles.on : ''}`} aria-pressed={wake.active} onClick={() => (wake.active ? wake.release() : wake.request())}>
                {wake.active ? <Sun size={16} aria-hidden /> : <SunDim size={16} aria-hidden />} {wake.active ? 'Screen stays on' : 'Keep screen on'}
              </button>
            ) : null}
            <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
              <X size={16} aria-hidden /> Exit
            </button>
          </div>
        </header>
        {wake.error && (
          <p className={`notice ${styles.wakeNote}`} role="status">
            {wake.error}
          </p>
        )}
        {!wake.supported && <p className={`hint ${styles.wakeNote}`}>Tip: this browser can’t keep the screen awake automatically, so you may want to adjust your display sleep setting.</p>}

        <div className={`${styles.body} ${showIngredients ? styles.withSide : ''}`}>
          {showIngredients && (
            <aside className={styles.side} aria-label="Ingredients">
              {servingsLabel && <p className={styles.servings}>{servingsLabel}</p>}
              <IngredientList ingredients={recipe.ingredients} factor={factor} fractionStyle={fractionStyle} checked={checked} onToggle={onToggle} size="lg" />
            </aside>
          )}
          <section className={styles.stage} aria-live="polite">
            {total === 0 ? (
              <p className={styles.stepText}>This recipe has no directions yet.</p>
            ) : (
              <>
                <p className={`${styles.counter} tabular`}>
                  Step {index + 1} <span className="muted">of {total}</span>
                  {step?.group && <span className={styles.group}> · {step.group}</span>}
                </p>
                <p className={styles.stepText}>{step?.text}</p>
                {timers.length > 0 && (
                  <div className={styles.timers}>
                    {timers.map((t) => (
                      <button key={t.index} type="button" className="btn btn-secondary" onClick={() => start(`${recipe.title}: ${t.label}`, t.seconds)}>
                        <Timer size={18} aria-hidden /> Start {t.label} timer
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        <footer className={styles.bottom}>
          <div className={styles.progress} role="progressbar" aria-label="Recipe progress" aria-valuemin={1} aria-valuemax={Math.max(1, total)} aria-valuenow={index + 1}>
            <span style={{ width: `${total ? ((index + 1) / total) * 100 : 0}%` }} />
          </div>
          <div className={styles.nav}>
            <button type="button" className="btn btn-secondary" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0}>
              <ArrowLeft size={20} aria-hidden /> Previous
            </button>
            {index < total - 1 ? (
              <button type="button" className="btn btn-primary" onClick={() => setIndex((i) => Math.min(total - 1, i + 1))}>
                Next step <ArrowRight size={20} aria-hidden />
              </button>
            ) : (
              <button type="button" className="btn btn-accent" onClick={onClose}>
                Finish
              </button>
            )}
          </div>
        </footer>
      </div>
    </dialog>
  );
}
