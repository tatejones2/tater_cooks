import { type FractionStyle, type Ingredient, type Rational, factorIsOne, formatIngredient } from '@mise/shared';
import { Check, CircleAlert } from 'lucide-react';
import { Fragment, useMemo } from 'react';
import styles from './IngredientList.module.css';

type Group = { name: string | null; items: Ingredient[] };

export function groupIngredients(ingredients: Ingredient[]): Group[] {
  const groups: Group[] = [];
  for (const ing of ingredients) {
    const last = groups[groups.length - 1];
    if (last && last.name === ing.group) last.items.push(ing);
    else groups.push({ name: ing.group, items: [ing] });
  }
  return groups;
}

/**
 * Ingredient checklist. Quantities are always computed from the stored canonical amounts, so
 * returning to the original servings restores the exact original display.
 */
export function IngredientList({
  ingredients,
  factor,
  fractionStyle,
  checked,
  onToggle,
  size = 'md',
}: {
  ingredients: Ingredient[];
  factor: Rational;
  fractionStyle: FractionStyle;
  checked?: Set<string>;
  onToggle?: (id: string) => void;
  size?: 'md' | 'lg';
}) {
  const groups = useMemo(() => groupIngredients(ingredients), [ingredients]);
  const scaled = !factorIsOne(factor);
  const factorKey = `${factor.numerator}/${factor.denominator}`;

  return (
    <div className={`${styles.list} ${styles[size]}`}>
      {groups.map((group, gi) => (
        <Fragment key={`${group.name ?? ''}-${gi}`}>
          {group.name && <h3 className={styles.group}>{group.name}</h3>}
          <ul className={styles.items} role="list">
            {group.items.map((ing) => {
              const d = formatIngredient(ing, factor, { style: fractionStyle });
              const isChecked = checked?.has(ing.id) ?? false;
              const note =
                scaled && ing.needsReview
                  ? 'Not scaled — check this amount by hand'
                  : scaled && d.fractionalCount
                    ? /\beggs?\b/i.test(ing.name)
                      ? 'Partial egg: whisk it, then measure out the fraction'
                      : 'Partial amount'
                    : null;
              const content = (
                <>
                  <span className={styles.text}>
                    {d.amount && (
                      <strong key={factorKey} className={`${styles.amount} tabular ${scaled ? styles.flash : ''}`} title={d.approximate ? 'Rounded to a practical kitchen measure' : undefined}>
                        {d.amount}
                      </strong>
                    )}{' '}
                    {d.label}
                    {note && (
                      <span className={styles.note}>
                        <CircleAlert size={13} aria-hidden /> {note}
                      </span>
                    )}
                  </span>
                </>
              );
              return (
                <li key={ing.id} className={`${styles.item} ${isChecked ? styles.checked : ''}`}>
                  {onToggle ? (
                    <label className={styles.check}>
                      <input type="checkbox" className={styles.box} checked={isChecked} onChange={() => onToggle(ing.id)} />
                      <span className={styles.tick} aria-hidden>
                        <Check size={14} strokeWidth={3} />
                      </span>
                      {content}
                    </label>
                  ) : (
                    <div className={styles.check}>
                      <span className={styles.bullet} aria-hidden />
                      {content}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Fragment>
      ))}
    </div>
  );
}
