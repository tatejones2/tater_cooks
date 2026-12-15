import { zodResolver } from '@hookform/resolvers/zod';
import { CATEGORIES, CATEGORY_LABELS, type RecipeInput } from '@mise/shared';
import { CircleAlert, Save } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useBeforeUnload, useBlocker } from 'react-router';
import { ConfirmDialog } from '../../components/Dialog';
import { RecipeImage } from '../../components/RecipeImage';
import { ApiError } from '../../lib/api';
import { type FormValues, FormSchema, fromFormValues, toFormValues } from './formModel';
import { IngredientsEditor } from './IngredientsEditor';
import styles from './RecipeForm.module.css';
import { StepsEditor } from './StepsEditor';
import { TagInput } from './TagInput';

export type RecipeFormHandle = { submitting: boolean };

/**
 * The single editor used for manual creation, editing, and reviewing imported drafts.
 * Never saves on its own: the cook always presses Save.
 */
export function RecipeForm({
  initial,
  onSubmit,
  onCancel,
  submitLabel = 'Save recipe',
  header,
  fieldWarnings = {},
  startDirty = false,
}: {
  initial: RecipeInput;
  onSubmit: (input: RecipeInput) => Promise<void>;
  onCancel: () => void;
  submitLabel?: string;
  header?: ReactNode;
  fieldWarnings?: Record<string, string>;
  startDirty?: boolean;
}) {
  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    watch,
    formState: { errors, isDirty, isSubmitting, submitCount },
  } = useForm<FormValues>({ resolver: zodResolver(FormSchema), defaultValues: toFormValues(initial), mode: 'onTouched' });
  const [announcement, setAnnouncement] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const saved = useRef(false);
  const ids = { title: useId(), desc: useId(), category: useId(), tags: useId(), image: useId(), servings: useId(), yieldUnit: useId(), prep: useId(), cook: useId(), total: useId(), notes: useId(), sourceUrl: useId(), sourceName: useId(), sourceAuthor: useId() };
  const dirtyRef = useRef(false);
  dirtyRef.current = isDirty || startDirty;
  const hasChanges = () => dirtyRef.current && !saved.current;

  // Guard against losing work: in-app navigation and tab close/refresh. Refs keep this current
  // even when navigation happens before the next render (e.g. right after a successful save).
  const blocker = useBlocker(({ currentLocation, nextLocation }) => hasChanges() && currentLocation.pathname !== nextLocation.pathname);
  useBeforeUnload((e) => {
    if (hasChanges()) e.preventDefault();
  });

  useEffect(() => {
    if (submitCount > 0 && Object.keys(errors).length) {
      const first = document.querySelector<HTMLElement>('[aria-invalid="true"]');
      first?.focus();
      setAnnouncement('Please fix the highlighted fields.');
    }
  }, [submitCount, errors]);

  const submit = handleSubmit(async (values) => {
    setSubmitError(null);
    const input = fromFormValues(values, initial);
    if (!input.ingredients.length && !input.steps.length) {
      setSubmitError('Add at least one ingredient or step.');
      return;
    }
    try {
      saved.current = true;
      await onSubmit(input);
    } catch (err) {
      saved.current = false;
      if (err instanceof ApiError) {
        for (const [path, message] of Object.entries(err.fields)) {
          if (path in values) setError(path as keyof FormValues, { message });
        }
        setSubmitError(err.message);
      } else {
        setSubmitError('Something went wrong while saving. Your changes are still here. Try again.');
      }
    }
  });

  const imageUrl = watch('imageUrl');
  const yieldUnit = watch('yieldUnit');
  const err = (name: keyof FormValues) => (errors[name]?.message as string | undefined) ?? undefined;
  const describe = (id: string, name: keyof FormValues, hint = false) => [hint ? `${id}-hint` : '', err(name) || fieldWarnings[name] ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  const FieldError = ({ id, name }: { id: string; name: keyof FormValues }) =>
    err(name) ? (
      <p id={`${id}-error`} className="error-text">
        <CircleAlert size={14} aria-hidden /> {err(name)}
      </p>
    ) : fieldWarnings[name] ? (
      <p id={`${id}-error`} className={styles.warn}>
        <CircleAlert size={14} aria-hidden /> {fieldWarnings[name]}
      </p>
    ) : null;

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <div className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </div>
      {header}

      <section className={styles.section} aria-labelledby="sec-basics">
        <div className={styles.sectionHead}>
          <h2 id="sec-basics">The basics</h2>
        </div>
        <div className={styles.grid}>
          <div className={`field ${styles.full}`}>
            <label htmlFor={ids.title} className="label">
              Title <span aria-hidden className={styles.req}>*</span>
            </label>
            <input id={ids.title} className={`input ${styles.titleInput}`} aria-invalid={!!err('title')} aria-required aria-describedby={describe(ids.title, 'title')} {...register('title')} />
            <FieldError id={ids.title} name="title" />
          </div>
          <div className={`field ${styles.full}`}>
            <label htmlFor={ids.desc} className="label">
              Description <span className="hint">(optional)</span>
            </label>
            <textarea id={ids.desc} className="textarea" rows={2} {...register('description')} />
          </div>
          <div className="field">
            <label htmlFor={ids.category} className="label">
              Category
            </label>
            <select id={ids.category} className="select" {...register('category')}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={ids.tags} className="label">
              Tags
            </label>
            <Controller control={control} name="tags" render={({ field }) => <TagInput id={ids.tags} value={field.value} onChange={field.onChange} />} />
            <FieldError id={ids.tags} name="tags" />
          </div>
          <div className={`field ${styles.full}`}>
            <label htmlFor={ids.image} className="label">
              Photo link <span className="hint">(optional)</span>
            </label>
            <div className={styles.imageRow}>
              <div className={styles.imagePreview}>
                <RecipeImage key={imageUrl} src={!err('imageUrl') && /^https?:\/\//.test(imageUrl) ? imageUrl : null} seed={initial.title || 'new'} alt="Photo preview" className={styles.imageThumb} />
              </div>
              <div className="field" style={{ flex: 1 }}>
                <input id={ids.image} className="input" type="url" inputMode="url" placeholder="https://…" aria-invalid={!!err('imageUrl')} aria-describedby={describe(ids.image, 'imageUrl', true)} {...register('imageUrl')} />
                <p id={`${ids.image}-hint`} className="hint">
                  Paste the address of a photo of this dish. Leave empty to use a pattern.
                </p>
                <FieldError id={ids.image} name="imageUrl" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="sec-yield">
        <div className={styles.sectionHead}>
          <h2 id="sec-yield">Servings &amp; time</h2>
          <p className="hint">Base servings make scaling possible. Leave anything you don’t know empty.</p>
        </div>
        <div className={styles.grid4}>
          <div className="field">
            <label htmlFor={ids.servings} className="label">
              {yieldUnit.trim() ? `Makes (${yieldUnit.trim()})` : 'Serves'}
            </label>
            <input id={ids.servings} className="input tabular" inputMode="numeric" aria-invalid={!!err('baseServings')} aria-describedby={describe(ids.servings, 'baseServings')} {...register('baseServings')} />
            <FieldError id={ids.servings} name="baseServings" />
          </div>
          <div className="field">
            <label htmlFor={ids.yieldUnit} className="label">
              Yield unit <span className="hint">(optional)</span>
            </label>
            <input id={ids.yieldUnit} className="input" placeholder="people" aria-describedby={`${ids.yieldUnit}-hint`} {...register('yieldUnit')} />
            <p id={`${ids.yieldUnit}-hint`} className="hint">
              For recipes that make “cookies”, “loaves”, …
            </p>
          </div>
          <div className="field">
            <label htmlFor={ids.prep} className="label">
              Prep (min)
            </label>
            <input id={ids.prep} className="input tabular" inputMode="numeric" aria-invalid={!!err('prepMinutes')} aria-describedby={describe(ids.prep, 'prepMinutes')} {...register('prepMinutes')} />
            <FieldError id={ids.prep} name="prepMinutes" />
          </div>
          <div className="field">
            <label htmlFor={ids.cook} className="label">
              Cook (min)
            </label>
            <input id={ids.cook} className="input tabular" inputMode="numeric" aria-invalid={!!err('cookMinutes')} aria-describedby={describe(ids.cook, 'cookMinutes')} {...register('cookMinutes')} />
            <FieldError id={ids.cook} name="cookMinutes" />
          </div>
          <div className="field">
            <label htmlFor={ids.total} className="label">
              Total (min)
            </label>
            <input id={ids.total} className="input tabular" inputMode="numeric" aria-invalid={!!err('totalMinutes')} aria-describedby={describe(ids.total, 'totalMinutes')} {...register('totalMinutes')} />
            <FieldError id={ids.total} name="totalMinutes" />
          </div>
        </div>
        {initial.originalYield && <p className="hint">Original yield: “{initial.originalYield}”</p>}
      </section>

      <section className={styles.section} aria-labelledby="sec-ingredients">
        <div className={styles.sectionHead}>
          <h2 id="sec-ingredients">Ingredients</h2>
          <p className="hint">One per line, written the way you’d say it: “2 cups flour”, “1 (14 oz) can tomatoes”, “salt to taste”.</p>
          {fieldWarnings.ingredients && (
            <p className={styles.warn}>
              <CircleAlert size={14} aria-hidden /> {fieldWarnings.ingredients}
            </p>
          )}
        </div>
        <IngredientsEditor control={control} register={register} setValue={setValue} errors={errors} announce={setAnnouncement} />
      </section>

      <section className={styles.section} aria-labelledby="sec-steps">
        <div className={styles.sectionHead}>
          <h2 id="sec-steps">Directions</h2>
          {fieldWarnings.steps && (
            <p className={styles.warn}>
              <CircleAlert size={14} aria-hidden /> {fieldWarnings.steps}
            </p>
          )}
        </div>
        <StepsEditor control={control} register={register} errors={errors} announce={setAnnouncement} />
      </section>

      <section className={styles.section} aria-labelledby="sec-notes">
        <div className={styles.sectionHead}>
          <h2 id="sec-notes">Notes</h2>
        </div>
        <div className="field">
          <label htmlFor={ids.notes} className="visually-hidden">
            Notes
          </label>
          <textarea id={ids.notes} className="textarea" rows={4} placeholder="Substitutions, timing tips, who loved it…" {...register('notes')} />
        </div>
      </section>

      <section className={styles.section} aria-labelledby="sec-source">
        <div className={styles.sectionHead}>
          <h2 id="sec-source">Source</h2>
          <p className="hint">Credit where it came from.</p>
        </div>
        <div className={styles.grid}>
          <div className={`field ${styles.full}`}>
            <label htmlFor={ids.sourceUrl} className="label">
              Original link
            </label>
            <input id={ids.sourceUrl} className="input" type="url" inputMode="url" placeholder="https://…" aria-invalid={!!err('sourceUrl')} aria-describedby={describe(ids.sourceUrl, 'sourceUrl')} {...register('sourceUrl')} />
            <FieldError id={ids.sourceUrl} name="sourceUrl" />
          </div>
          <div className="field">
            <label htmlFor={ids.sourceName} className="label">
              Website or book
            </label>
            <input id={ids.sourceName} className="input" {...register('sourceName')} />
          </div>
          <div className="field">
            <label htmlFor={ids.sourceAuthor} className="label">
              Author
            </label>
            <input id={ids.sourceAuthor} className="input" {...register('sourceAuthor')} />
          </div>
        </div>
      </section>

      <div className={styles.footer}>
        {submitError && (
          <p className={`notice notice-danger ${styles.submitError}`} role="alert">
            <CircleAlert size={16} aria-hidden /> {submitError}
          </p>
        )}
        <div className={styles.footerActions}>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
            <Save size={18} aria-hidden /> {isSubmitting ? 'Saving…' : submitLabel}
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        message="Your changes to this recipe haven’t been saved."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => blocker.reset?.()}
      />
    </form>
  );
}
