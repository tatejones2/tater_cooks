import {
  CATEGORY_LABELS,
  ONE,
  type Recipe,
  factorIsOne,
  findTimers,
  formatMinutes,
  scaleFactor,
  stepMentionsQuantity,
} from '@mise/shared';
import { ArrowLeft, CalendarCheck, ChefHat, Copy, ExternalLink, Heart, Info, MoreHorizontal, Pencil, Printer, RotateCcw, Timer, Trash2 } from 'lucide-react';
import { Fragment, useEffect, useId, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Menu } from '../../components/Menu';
import { RecipeImage } from '../../components/RecipeImage';
import { useToast } from '../../components/Toast';
import { ApiError } from '../../lib/api';
import { formatDate, useDocumentTitle } from '../../lib/hooks';
import { loadChecked, saveChecked, usePreferences } from '../../lib/preferences';
import { useRecipe, useUpdateRecipe } from '../../lib/queries';
import { CookingMode } from '../cooking-mode/CookingMode';
import { useTimers } from '../cooking-mode/timers';
import { IngredientList } from '../scaling/IngredientList';
import { ServingControl } from '../scaling/ServingControl';
import styles from './RecipeDetailPage.module.css';
import { useRecipeActions } from './useRecipeActions';

export function RecipeDetailPage() {
  const { id } = useParams();
  const query = useRecipe(id);
  useDocumentTitle(query.data?.title);

  if (query.isPending) return <DetailSkeleton />;
  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className={`container ${styles.missing}`}>
        <h1>{notFound ? 'Recipe not found' : 'Couldn’t load this recipe'}</h1>
        <p className="muted">{notFound ? 'It may have been deleted.' : query.error.message}</p>
        <Link to="/" className="btn btn-primary">
          Back to cookbook
        </Link>
      </div>
    );
  }
  return <RecipeView key={query.data.id} recipe={query.data} />;
}

function RecipeView({ recipe }: { recipe: Recipe }) {
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const { fractionStyle } = usePreferences();
  const update = useUpdateRecipe();
  const actions = useRecipeActions();
  const timers = useTimers();
  const backTo = (location.state as { from?: string } | null)?.from ?? '/';

  // Servings always start at the recipe's base each time it is opened.
  const base = recipe.baseServings;
  const [servings, setServings] = useState<number | null>(base);
  const factor = base && servings ? scaleFactor(servings, base) : ONE;
  const scaled = !factorIsOne(factor);
  const [checked, setChecked] = useState<Set<string>>(() => loadChecked(recipe.id));
  const [cooking, setCooking] = useState(false);
  const [liveMsg, setLiveMsg] = useState('');

  useEffect(() => saveChecked(recipe.id, checked), [recipe.id, checked]);
  // Drop checks for ingredients that no longer exist after an edit
  useEffect(() => {
    const ids = new Set(recipe.ingredients.map((i) => i.id));
    setChecked((c) => (([...c].every((x) => ids.has(x)) ? c : new Set([...c].filter((x) => ids.has(x))))));
  }, [recipe.ingredients]);

  const toggle = (iid: string) =>
    setChecked((c) => {
      const next = new Set(c);
      if (next.has(iid)) next.delete(iid);
      else next.add(iid);
      return next;
    });

  const changeServings = (n: number) => {
    setServings(n);
    setLiveMsg(n === base ? `Back to the original ${n}` : `Ingredients scaled for ${n} ${recipe.yieldUnit ?? (n === 1 ? 'serving' : 'servings')}`);
  };

  const servingsLabel = base && servings ? `${recipe.yieldUnit ? `Makes ${servings} ${recipe.yieldUnit}` : `For ${servings} ${servings === 1 ? 'serving' : 'servings'}`}${scaled ? ` (scaled from ${base})` : ''}` : null;
  const times = [
    ['Prep', recipe.prepMinutes],
    ['Cook', recipe.cookMinutes],
    ['Total', recipe.totalMinutes],
  ].filter(([, m]) => m) as [string, number][];
  const lastCooked = formatDate(recipe.lastCookedAt);
  const sourceHost = useMemo(() => {
    try {
      return recipe.sourceUrl ? new URL(recipe.sourceUrl).hostname.replace(/^www\./, '') : null;
    } catch {
      return null;
    }
  }, [recipe.sourceUrl]);

  let stepNo = 0;
  const stepGroups = useMemo(() => {
    const groups: { name: string | null; steps: Recipe['steps'] }[] = [];
    for (const s of recipe.steps) {
      const last = groups[groups.length - 1];
      if (last && last.name === s.group) last.steps.push(s);
      else groups.push({ name: s.group, steps: [s] });
    }
    return groups;
  }, [recipe.steps]);

  return (
    <article className={styles.page}>
      <div className="visually-hidden" role="status" aria-live="polite">
        {liveMsg}
      </div>
      <div className={`container ${styles.topbar} no-print`}>
        <Link to={backTo} className={`btn btn-ghost btn-sm ${styles.back}`}>
          <ArrowLeft size={16} aria-hidden /> Cookbook
        </Link>
      </div>

      <header className={`container ${styles.header}`}>
        <div className={styles.headText}>
          <span className="eyebrow">{CATEGORY_LABELS[recipe.category]}</span>
          <h1 className={styles.title}>{recipe.title}</h1>
          {recipe.description && <p className={styles.description}>{recipe.description}</p>}

          <dl className={`${styles.meta} tabular`}>
            {times.map(([label, m]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{formatMinutes(m)}</dd>
              </div>
            ))}
            {base && (
              <div>
                <dt>{recipe.yieldUnit ? 'Makes' : 'Serves'}</dt>
                <dd>
                  {base}
                  {recipe.yieldUnit ? ` ${recipe.yieldUnit}` : ''}
                </dd>
              </div>
            )}
          </dl>

          {(recipe.sourceUrl || recipe.sourceName || recipe.sourceAuthor) && (
            <p className={styles.source}>
              {recipe.sourceType === 'pasted' && !recipe.sourceUrl ? 'Imported from ' : 'From '}
              {recipe.sourceUrl ? (
                <a href={recipe.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className={styles.sourceLink}>
                  {recipe.sourceName ?? sourceHost}
                  <ExternalLink size={13} aria-hidden />
                  <span className="visually-hidden"> (opens in a new tab)</span>
                </a>
              ) : (
                <span>{recipe.sourceName ?? 'a pasted recipe'}</span>
              )}
              {recipe.sourceAuthor && <span className="muted"> · by {recipe.sourceAuthor}</span>}
            </p>
          )}

          <div className={`${styles.actions} no-print`}>
            <button type="button" className="btn btn-primary" onClick={() => setCooking(true)} disabled={!recipe.steps.length}>
              <ChefHat size={18} aria-hidden /> Start cooking
            </button>
            <button
              type="button"
              className={`btn btn-secondary ${recipe.favorite ? styles.favOn : ''}`}
              aria-pressed={recipe.favorite}
              onClick={() => actions.toggleFavorite(recipe.id, !recipe.favorite, recipe.title)}
            >
              <Heart size={18} aria-hidden fill={recipe.favorite ? 'currentColor' : 'none'} /> {recipe.favorite ? 'Favorited' : 'Favorite'}
            </button>
            <Link to={`/recipes/${recipe.id}/edit`} state={{ from: backTo }} className="btn btn-secondary">
              <Pencil size={16} aria-hidden /> Edit
            </Link>
            <Menu
              label="More recipe actions"
              icon={<MoreHorizontal size={20} aria-hidden />}
              buttonClassName="btn btn-secondary btn-icon"
              align="end"
              items={[
                {
                  label: 'Mark as cooked today',
                  icon: <CalendarCheck size={16} aria-hidden />,
                  onSelect: () =>
                    update.mutate({ id: recipe.id, patch: { markCooked: true } }, { onSuccess: () => toast.show('Marked as cooked today'), onError: () => toast.show('Couldn’t save that.', { tone: 'error' }) }),
                },
                { label: 'Print', icon: <Printer size={16} aria-hidden />, onSelect: () => window.print() },
                { label: 'Duplicate', icon: <Copy size={16} aria-hidden />, onSelect: () => actions.duplicate(recipe.id) },
                { label: 'Delete', icon: <Trash2 size={16} aria-hidden />, tone: 'danger', onSelect: () => actions.requestDelete(recipe.id, recipe.title, () => navigate(backTo)) },
              ]}
            />
          </div>
          {lastCooked && (
            <p className={`${styles.lastCooked} no-print`}>
              <CalendarCheck size={14} aria-hidden /> Last cooked {lastCooked}
            </p>
          )}
        </div>
        <div className={styles.photo}>
          <RecipeImage src={recipe.imageUrl} seed={recipe.id} alt={recipe.imageUrl ? `Photo of ${recipe.title}` : ''} className={styles.photoImg} eager sizes="(min-width: 960px) 560px, 100vw" />
        </div>
      </header>

      <nav className={`container ${styles.jump} no-print`} aria-label="Jump to section">
        <a href="#ingredients">Ingredients</a>
        <a href="#directions">Directions</a>
        {recipe.notes && <a href="#notes">Notes</a>}
      </nav>

      <div className={`container ${styles.body}`}>
        <section id="ingredients" className={styles.ingredients} aria-labelledby="ingredients-heading">
          <div className={styles.panel}>
            <div className={styles.panelHead}>
              <h2 id="ingredients-heading">Ingredients</h2>
              {checked.size > 0 && (
                <button type="button" className="btn btn-ghost btn-sm no-print" onClick={() => setChecked(new Set())}>
                  <RotateCcw size={14} aria-hidden /> Reset checks
                </button>
              )}
            </div>
            <div className="no-print">
              {base && servings ? (
                <ServingControl value={servings} base={base} yieldUnit={recipe.yieldUnit} onChange={changeServings} />
              ) : (
                <SetServings recipe={recipe} />
              )}
            </div>
            {servingsLabel && <p className="print-only">{servingsLabel}</p>}
            {scaled && (
              <p className={`${styles.scaleNote} no-print`}>
                <Info size={14} aria-hidden /> Amounts are scaled. Seasoning, pan size and cooking times may need adjusting; the directions still describe the original {base} {recipe.yieldUnit ?? (base === 1 ? 'serving' : 'servings')}.
              </p>
            )}
            {recipe.ingredients.length ? (
              <IngredientList ingredients={recipe.ingredients} factor={factor} fractionStyle={fractionStyle} checked={checked} onToggle={toggle} />
            ) : (
              <p className="muted">No ingredients listed.</p>
            )}
          </div>
        </section>

        <section id="directions" className={styles.directions} aria-labelledby="directions-heading">
          <h2 id="directions-heading">Directions</h2>
          {recipe.steps.length === 0 && <p className="muted">No directions yet.</p>}
          {stepGroups.map((g, gi) => (
            <Fragment key={gi}>
              {g.name && <h3 className={styles.stepGroup}>{g.name}</h3>}
              <ol className={styles.steps} start={stepNo + 1}>
                {g.steps.map((s) => {
                  stepNo++;
                  const n = stepNo;
                  const found = findTimers(s.text);
                  return (
                    <li key={s.id} className={styles.step}>
                      <span className={`${styles.stepNum} tabular`} aria-hidden>
                        {n}
                      </span>
                      <div className={styles.stepBody}>
                        <p>{s.text}</p>
                        {scaled && stepMentionsQuantity(s.text) && (
                          <p className={styles.stepNote}>
                            <Info size={13} aria-hidden /> Amounts in this step are for the original {base} {recipe.yieldUnit ?? (base === 1 ? 'serving' : 'servings')}.
                          </p>
                        )}
                        {found.length > 0 && (
                          <div className={`${styles.timers} no-print`}>
                            {found.map((t) => (
                              <button key={t.index} type="button" className={`btn btn-sm btn-secondary ${styles.timerBtn}`} onClick={() => timers.start(`${recipe.title}: ${t.label}`, t.seconds)} aria-label={`Start a ${t.label} timer for step ${n}`}>
                                <Timer size={14} aria-hidden /> {t.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </Fragment>
          ))}

          <NotesSection recipe={recipe} />
        </section>
      </div>

      {cooking && (
        <CookingMode recipe={recipe} factor={factor} servingsLabel={servingsLabel} fractionStyle={fractionStyle} checked={checked} onToggle={toggle} onClose={() => setCooking(false)} />
      )}
      {actions.dialog}
    </article>
  );
}

/** For recipes with unknown servings: scaling stays off until the cook confirms a base. */
function SetServings({ recipe }: { recipe: Recipe }) {
  const id = useId();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const update = useUpdateRecipe();
  const toast = useToast();
  return (
    <form
      className={styles.setServings}
      onSubmit={(e) => {
        e.preventDefault();
        if (!/^\d+$/.test(value.trim()) || Number(value) < 1 || Number(value) > 100) {
          setError('Enter a whole number from 1 to 100.');
          return;
        }
        setError(null);
        update.mutate({ id: recipe.id, patch: { baseServings: Number(value) } }, { onSuccess: () => toast.show('Servings saved. Scaling is on.') });
      }}
    >
      <p className={styles.setServingsText}>
        <Info size={16} aria-hidden /> Servings aren’t known{recipe.originalYield ? ` (the source said “${recipe.originalYield}”)` : ''}. Set how many this recipe serves to turn on scaling.
      </p>
      <div className={styles.setServingsRow}>
        <label htmlFor={id} className="visually-hidden">
          Base servings
        </label>
        <input id={id} className="input tabular" inputMode="numeric" placeholder="e.g. 4" value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={!!error} style={{ maxWidth: 120 }} />
        <button type="submit" className="btn btn-secondary" disabled={update.isPending}>
          Save servings
        </button>
      </div>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function NotesSection({ recipe }: { recipe: Recipe }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(recipe.notes ?? '');
  const update = useUpdateRecipe();
  const toast = useToast();
  const id = useId();
  return (
    <section id="notes" className={styles.notes} aria-labelledby={`${id}-h`}>
      <div className={styles.notesHead}>
        <h2 id={`${id}-h`}>Notes</h2>
        {!editing && (
          <button type="button" className="btn btn-ghost btn-sm no-print" onClick={() => setEditing(true)}>
            <Pencil size={14} aria-hidden /> {recipe.notes ? 'Edit notes' : 'Add a note'}
          </button>
        )}
      </div>
      {editing ? (
        <form
          className={styles.notesForm}
          onSubmit={(e) => {
            e.preventDefault();
            update.mutate(
              { id: recipe.id, patch: { notes: text } },
              {
                onSuccess: () => {
                  setEditing(false);
                  toast.show('Notes saved');
                },
                onError: (err) => toast.show(err.message, { tone: 'error' }),
              },
            );
          }}
        >
          <label htmlFor={id} className="visually-hidden">
            Personal notes
          </label>
          <textarea id={id} className="textarea" rows={5} value={text} onChange={(e) => setText(e.target.value)} autoFocus placeholder="What worked, what you’d change next time…" />
          <div className={styles.notesActions}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setText(recipe.notes ?? '');
                setEditing(false);
              }}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={update.isPending}>
              Save notes
            </button>
          </div>
        </form>
      ) : recipe.notes ? (
        <p className={styles.notesText}>{recipe.notes}</p>
      ) : (
        <p className="muted">No notes yet. Keep track of tweaks and timings here.</p>
      )}
    </section>
  );
}

function DetailSkeleton() {
  return (
    <div className={`container ${styles.skeletonWrap}`} aria-busy="true" aria-label="Loading recipe">
      <div className={styles.skelLine} style={{ width: 120 }} />
      <div className={styles.skelLine} style={{ width: '60%', height: 48 }} />
      <div className={styles.skelLine} style={{ width: '40%' }} />
    </div>
  );
}
