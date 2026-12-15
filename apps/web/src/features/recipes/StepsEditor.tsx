import { Heading, Plus } from 'lucide-react';
import { type Control, type FieldErrors, type UseFormRegister, useFieldArray, useWatch } from 'react-hook-form';
import { type FormValues, type StepRow, blankStep } from './formModel';
import { DragHandle, RowControls, useDragReorder } from './RowControls';
import styles from './RowEditor.module.css';

export function StepsEditor({
  control,
  register,
  errors,
  announce,
}: {
  control: Control<FormValues>;
  register: UseFormRegister<FormValues>;
  errors: FieldErrors<FormValues>;
  announce: (msg: string) => void;
}) {
  const { fields, append, insert, remove, move } = useFieldArray({ control, name: 'steps', keyName: 'key' });
  const rows = useWatch({ control, name: 'steps' }) as StepRow[];
  const focusRow = (index: number) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-step-input="${index}"]`)?.focus());
  const doMove = (from: number, to: number) => {
    if (to < 0 || to >= fields.length) return;
    move(from, to);
    announce(`Moved to position ${to + 1} of ${fields.length}`);
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-move-${to > from ? 'down' : 'up'}="${to}"]:not(:disabled)`)?.focus());
  };
  const drag = useDragReorder(doMove);
  let stepNumber = 0;

  return (
    <div className={styles.editor}>
      <ol className={styles.rows} role="list">
        {fields.map((field, index) => {
          const row = rows[index] ?? (field as unknown as StepRow);
          const isHeading = row.kind === 'heading';
          if (!isHeading) stepNumber++;
          const error = errors.steps?.[index]?.text?.message;
          const id = `step-${field.key}`;
          const label = isHeading ? `section ${row.text || ''}`.trim() : `step ${stepNumber}`;
          return (
            <li key={field.key} data-row className={`${styles.row} ${isHeading ? styles.headingRow : ''} ${drag.over === index ? styles.dropTarget : ''}`} {...drag.rowProps(index)}>
              <DragHandle {...drag.handleProps(index)} />
              <div className={styles.main}>
                {isHeading ? (
                  <>
                    <label className="visually-hidden" htmlFor={id}>
                      Section name
                    </label>
                    <input id={id} className={`input ${styles.headingInput}`} placeholder="Section name, e.g. Make the sauce" data-step-input={index} {...register(`steps.${index}.text`)} />
                  </>
                ) : (
                  <div className={styles.stepRow}>
                    <span className={`${styles.stepNum} tabular`} aria-hidden>
                      {stepNumber}
                    </span>
                    <label className="visually-hidden" htmlFor={id}>
                      Step {stepNumber}
                    </label>
                    <textarea
                      id={id}
                      className={`textarea ${styles.stepInput}`}
                      rows={2}
                      placeholder="Describe this step"
                      data-step-input={index}
                      aria-invalid={!!error}
                      {...register(`steps.${index}.text`)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                          e.preventDefault();
                          insert(index + 1, blankStep());
                          focusRow(index + 1);
                        }
                      }}
                    />
                  </div>
                )}
                {error && <p className="error-text">{error}</p>}
              </div>
              <RowControls
                index={index}
                count={fields.length}
                label={label}
                onMove={doMove}
                onRemove={() => {
                  remove(index);
                  announce(`Removed ${label}`);
                  if (fields.length === 1) append(blankStep());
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
            append(blankStep());
            focusRow(fields.length);
          }}
        >
          <Plus size={16} aria-hidden /> Add step
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            append({ ...blankStep(), kind: 'heading' });
            focusRow(fields.length);
          }}
        >
          <Heading size={16} aria-hidden /> Add section
        </button>
        <span className="hint">Ctrl/⌘ + Enter adds the next step</span>
      </div>
    </div>
  );
}
