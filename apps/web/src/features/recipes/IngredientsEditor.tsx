import {
  type ParsedIngredientFields,
  formatIngredient,
  formatQuantity,
  ingredientToText,
  parseIngredientLine,
  parseQuantityText,
  unitInfoFor,
} from '@mise/shared';
import { CircleAlert, CircleCheck, CircleMinus, Heading, Plus, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { type Control, type FieldErrors, type UseFormRegister, type UseFormSetValue, useFieldArray, useWatch } from 'react-hook-form';
import { type FormValues, type IngredientRow, blankIngredient } from './formModel';
import { DragHandle, RowControls, useDragReorder } from './RowControls';
import styles from './RowEditor.module.css';

type Props = {
  control: Control<FormValues>;
  register: UseFormRegister<FormValues>;
  setValue: UseFormSetValue<FormValues>;
  errors: FieldErrors<FormValues>;
  announce: (msg: string) => void;
};

export function IngredientsEditor({ control, register, setValue, errors, announce }: Props) {
  const { fields, append, insert, remove, move, update } = useFieldArray({ control, name: 'ingredients', keyName: 'key' });
  const rows = useWatch({ control, name: 'ingredients' }) as IngredientRow[];
  const itemCount = rows.filter((r) => r.kind === 'item').length;

  const focusRow = (index: number) => requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-ingredient-input="${index}"]`)?.focus());
  const doMove = (from: number, to: number) => {
    if (to < 0 || to >= fields.length) return;
    move(from, to);
    announce(`Moved to position ${to + 1} of ${fields.length}`);
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-move-${to > from ? 'down' : 'up'}="${to}"]:not(:disabled)`)?.focus());
  };
  const drag = useDragReorder(doMove);

  return (
    <div className={styles.editor}>
      <ol className={styles.rows} role="list">
        {fields.map((field, index) => {
          const row = rows[index] ?? (field as unknown as IngredientRow);
          const error = errors.ingredients?.[index]?.text?.message;
          const label = row.kind === 'heading' ? `section ${row.text || index + 1}` : `ingredient ${row.text || index + 1}`;
          return (
            <li key={field.key} data-row className={`${styles.row} ${row.kind === 'heading' ? styles.headingRow : ''} ${drag.over === index ? styles.dropTarget : ''}`} {...drag.rowProps(index)}>
              <DragHandle {...drag.handleProps(index)} />
              {row.kind === 'heading' ? (
                <div className={styles.main}>
                  <label className="visually-hidden" htmlFor={`ing-${field.key}`}>
                    Section name
                  </label>
                  <input id={`ing-${field.key}`} className={`input ${styles.headingInput}`} placeholder="Section name, e.g. For the sauce" data-ingredient-input={index} {...register(`ingredients.${index}.text`)} />
                </div>
              ) : (
                <IngredientItem
                  index={index}
                  fieldKey={field.key}
                  row={row}
                  error={error}
                  register={register}
                  setValue={setValue}
                  onEnter={() => {
                    insert(index + 1, blankIngredient());
                    focusRow(index + 1);
                  }}
                  onPasteLines={(lines) => {
                    const [first, ...rest] = lines;
                    update(index, { ...row, text: first!, parsed: parseIngredientLine(first!) });
                    rest.forEach((line, k) => insert(index + 1 + k, { ...blankIngredient(), text: line, parsed: parseIngredientLine(line) }));
                    announce(`Added ${lines.length} ingredients`);
                  }}
                />
              )}
              <RowControls
                index={index}
                count={fields.length}
                label={label}
                onMove={doMove}
                onRemove={() => {
                  remove(index);
                  announce(`Removed ${label}`);
                  if (fields.length === 1) append(blankIngredient());
                }}
              />
            </li>
          );
        })}
      </ol>
      <div className={styles.add}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            append(blankIngredient());
            focusRow(fields.length);
          }}
        >
          <Plus size={16} aria-hidden /> Add ingredient
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            append({ ...blankIngredient(), kind: 'heading' });
            focusRow(fields.length);
          }}
        >
          <Heading size={16} aria-hidden /> Add section
        </button>
        <span className="hint">
          {itemCount} {itemCount === 1 ? 'ingredient' : 'ingredients'} · Tip: paste a whole list into one line to add them all
        </span>
      </div>
    </div>
  );
}

function IngredientItem({
  index,
  fieldKey,
  row,
  error,
  register,
  setValue,
  onEnter,
  onPasteLines,
}: {
  index: number;
  fieldKey: string;
  row: IngredientRow;
  error?: string;
  register: UseFormRegister<FormValues>;
  setValue: UseFormSetValue<FormValues>;
  onEnter: () => void;
  onPasteLines: (lines: string[]) => void;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const text = row.text.trim();
  const parsed = text ? (row.parsed && row.parsed.rawText === text ? row.parsed : parseIngredientLine(text)) : null;
  const status = !parsed ? null : parsed.needsReview ? 'review' : parsed.quantity.kind === 'unquantified' ? 'none' : 'ok';
  const preview = parsed && status === 'ok' ? formatIngredient(parsed).text : null;
  const inputId = `ing-${fieldKey}`;
  const field = register(`ingredients.${index}.text`, {
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const t = e.target.value.trim();
      setValue(`ingredients.${index}.parsed`, t ? parseIngredientLine(t) : null);
    },
  });

  return (
    <div className={styles.main}>
      <div className={styles.inputRow}>
        <label className="visually-hidden" htmlFor={inputId}>
          Ingredient {index + 1}
        </label>
        <input
          id={inputId}
          className="input"
          placeholder="e.g. 1 1/2 cups flour, sifted"
          autoComplete="off"
          data-ingredient-input={index}
          aria-invalid={!!error}
          aria-describedby={`${inputId}-status`}
          {...field}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onEnter();
            }
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text');
            const lines = pasted.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
            if (lines.length > 1) {
              e.preventDefault();
              onPasteLines(lines);
            }
          }}
        />
        <button
          type="button"
          className={`btn btn-ghost btn-sm btn-icon ${showDetails ? styles.on : ''}`}
          aria-expanded={showDetails}
          aria-label={`Edit amount and unit for ingredient ${index + 1}`}
          onClick={() => setShowDetails((s) => !s)}
          disabled={!parsed}
        >
          <SlidersHorizontal size={16} aria-hidden />
        </button>
      </div>
      <p id={`${inputId}-status`} className={styles.status}>
        {error ? (
          <span className="error-text">{error}</span>
        ) : status === 'ok' ? (
          <span className={styles.ok}>
            <CircleCheck size={14} aria-hidden /> Scales as <strong>{preview}</strong>
          </span>
        ) : status === 'review' ? (
          <span className={styles.review}>
            <CircleAlert size={14} aria-hidden /> Couldn’t read the amount, so this line won’t scale. Rephrase it or set the amount in details.
          </span>
        ) : status === 'none' ? (
          <span className={styles.none}>
            <CircleMinus size={14} aria-hidden /> No amount, shown as written
          </span>
        ) : null}
      </p>
      {showDetails && parsed && (
        <IngredientDetails
          key={parsed.rawText}
          parsed={parsed}
          onApply={(next) => {
            const t = ingredientToText(next);
            setValue(`ingredients.${index}.text`, t, { shouldDirty: true });
            setValue(`ingredients.${index}.parsed`, { ...next, rawText: t }, { shouldDirty: true });
          }}
        />
      )}
    </div>
  );
}

function IngredientDetails({ parsed, onApply }: { parsed: ParsedIngredientFields; onApply: (p: ParsedIngredientFields) => void }) {
  const [qty, setQty] = useState(formatQuantity(parsed.quantity)?.text ?? '');
  const [unit, setUnit] = useState(parsed.unit ?? '');
  const [name, setName] = useState(parsed.name);
  const [prep, setPrep] = useState(parsed.preparation ?? '');
  const [pkg, setPkg] = useState(parsed.packageSize ?? '');
  const [error, setError] = useState<string | null>(null);
  const info = unitInfoFor(unit.trim());

  const apply = () => {
    const quantity = parseQuantityText(qty);
    if (!quantity) {
      setError('Use a number, fraction or range, e.g. 2, 1 1/2, ½ or 2-3. Leave empty for “to taste”.');
      return;
    }
    if (!name.trim()) {
      setError('The ingredient needs a name.');
      return;
    }
    setError(null);
    onApply({
      ...parsed,
      quantity,
      unit: unit.trim() || null,
      name: name.trim(),
      preparation: prep.trim() || null,
      packageSize: pkg.trim() || null,
      needsReview: false,
    });
  };

  return (
    <div
      className={styles.details}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          apply();
        }
      }}
    >
      <label className="field">
        <span className="label">Amount</span>
        <input className="input tabular" value={qty} onChange={(e) => setQty(e.target.value)} onBlur={apply} placeholder="1 1/2" inputMode="text" aria-invalid={!!error} />
      </label>
      <label className="field">
        <span className="label">Unit</span>
        <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} onBlur={apply} placeholder="cups" />
      </label>
      <label className={`field ${styles.wide}`}>
        <span className="label">Ingredient</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} onBlur={apply} placeholder="flour" />
      </label>
      <label className="field">
        <span className="label">Preparation</span>
        <input className="input" value={prep} onChange={(e) => setPrep(e.target.value)} onBlur={apply} placeholder="sifted" />
      </label>
      {(info?.kind === 'container' || pkg) && (
        <label className="field">
          <span className="label">Package size</span>
          <input className="input" value={pkg} onChange={(e) => setPkg(e.target.value)} onBlur={apply} placeholder="14 oz" />
          <span className="hint">Not multiplied when scaling</span>
        </label>
      )}
      {error && (
        <p className={`error-text ${styles.wide}`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
