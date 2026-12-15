import { MAX_PEOPLE, MAX_YIELD } from '@mise/shared';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import styles from './ServingControl.module.css';

/**
 * Stepper + editable count for the number of servings (or yield units like "cookies").
 * Only positive whole numbers are accepted; invalid input is explained and never applied.
 */
export function ServingControl({
  value,
  base,
  yieldUnit,
  onChange,
}: {
  value: number;
  base: number;
  yieldUnit: string | null;
  onChange: (n: number) => void;
}) {
  const id = useId();
  const errId = useId();
  const [text, setText] = useState(String(value));
  const [error, setError] = useState<string | null>(null);
  const max = yieldUnit ? MAX_YIELD : MAX_PEOPLE;
  const label = yieldUnit ? capitalize(yieldUnit) : 'Servings';

  useEffect(() => {
    setText(String(value));
    setError(null);
  }, [value]);

  const commit = (raw: string) => {
    const t = raw.trim();
    if (!/^\d+$/.test(t)) {
      setError(`Enter a whole number from 1 to ${max}.`);
      return;
    }
    const n = Number(t);
    if (n < 1 || n > max) {
      setError(`Enter a whole number from 1 to ${max}.`);
      return;
    }
    setError(null);
    onChange(n);
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.row}>
        <label htmlFor={id} className={styles.label}>
          {label}
        </label>
        <div className={styles.stepper} role="group" aria-label={`Adjust ${label.toLowerCase()}`}>
          <button type="button" className={styles.step} onClick={() => onChange(Math.max(1, value - 1))} disabled={value <= 1} aria-label={`Fewer ${label.toLowerCase()}`}>
            <Minus size={18} aria-hidden />
          </button>
          <input
            id={id}
            className={`${styles.input} tabular`}
            inputMode="numeric"
            pattern="[0-9]*"
            value={text}
            aria-invalid={!!error}
            aria-describedby={error ? errId : undefined}
            onChange={(e) => {
              setText(e.target.value);
              // Valid whole numbers apply immediately; anything else is explained and never applied.
              if (e.target.value.trim()) commit(e.target.value);
              else setError(null);
            }}
            onBlur={() => {
              if (error) {
                setText(String(value));
                setError(null);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit(text);
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                onChange(Math.min(max, value + 1));
              }
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                onChange(Math.max(1, value - 1));
              }
            }}
          />
          <button type="button" className={styles.step} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`More ${label.toLowerCase()}`}>
            <Plus size={18} aria-hidden />
          </button>
        </div>
        {value !== base && (
          <button type="button" className={`btn btn-ghost btn-sm ${styles.reset}`} onClick={() => onChange(base)}>
            <RotateCcw size={14} aria-hidden /> Original ({base})
          </button>
        )}
      </div>
      {error && (
        <p id={errId} className="error-text" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
