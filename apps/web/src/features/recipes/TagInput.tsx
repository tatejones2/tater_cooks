import { LIMITS } from '@mise/shared';
import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { useTags } from '../../lib/queries';
import styles from './TagInput.module.css';

export function TagInput({ value, onChange, id }: { value: string[]; onChange: (tags: string[]) => void; id: string }) {
  const [text, setText] = useState('');
  const listId = useId();
  const known = useTags().data ?? [];

  const add = (raw: string) => {
    const parts = raw
      .split(',')
      .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
      .filter((t) => t && t.length <= LIMITS.tag);
    const next = [...new Set([...value, ...parts])].slice(0, LIMITS.tags);
    if (next.length !== value.length) onChange(next);
    setText('');
  };

  return (
    <div className={styles.wrap}>
      {value.length > 0 && (
        <ul className={styles.tags} role="list" aria-label="Tags">
          {value.map((t) => (
            <li key={t} className={styles.tag}>
              {t}
              <button type="button" className={styles.remove} onClick={() => onChange(value.filter((x) => x !== t))} aria-label={`Remove tag ${t}`}>
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        id={id}
        className="input"
        value={text}
        list={listId}
        placeholder={value.length ? 'Add another tag' : 'e.g. chicken, grill, meal prep'}
        aria-describedby={`${id}-hint`}
        onChange={(e) => {
          if (e.target.value.endsWith(',')) add(e.target.value);
          else setText(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (text.trim()) add(text);
          } else if (e.key === 'Backspace' && !text && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => text.trim() && add(text)}
      />
      <datalist id={listId}>
        {known.filter((k) => !value.includes(k.tag)).map((k) => (
          <option key={k.tag} value={k.tag} />
        ))}
      </datalist>
      <p id={`${id}-hint`} className="hint">
        Press Enter or type a comma to add a tag.
      </p>
    </div>
  );
}
