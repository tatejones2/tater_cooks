import { type DraftCandidate, type ImportResult, type RecipeInput } from '@mise/shared';
import { AlertTriangle, ChevronDown, ClipboardPaste, Copy, Link2, Loader2, PencilLine, Sparkles } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ConfirmDialog } from '../../components/Dialog';
import { useToast } from '../../components/Toast';
import { ApiError, api } from '../../lib/api';
import { BROWSER_STORAGE } from '../../lib/runtime';
import { useDocumentTitle } from '../../lib/hooks';
import { useCreateRecipe } from '../../lib/queries';
import { PageHeader } from '../recipes/RecipeEditorPages';
import { RecipeForm } from '../recipes/RecipeForm';
import styles from './ImportPage.module.css';

type Mode = 'url' | 'text';
const DRAFT_KEY = 'mise:import-text';

/**
 * Import from a link or pasted text. Both paths produce an unsaved draft that the cook reviews
 * in the same editor before anything is saved.
 */
export function ImportPage() {
  useDocumentTitle('Import a recipe');
  const [params, setParams] = useSearchParams();
  const defaultMode: Mode = BROWSER_STORAGE ? 'text' : 'url';
  const requested = params.get('mode');
  const mode: Mode = requested === 'text' || requested === 'url' ? requested : defaultMode;
  const [url, setUrl] = useState('');
  const [text, setText] = useState(() => sessionStorage.getItem(DRAFT_KEY) ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; code: string } | null>(null);
  const [result, setResult] = useState<(ImportResult & { source: Mode; raw: string }) | null>(null);
  const [chosen, setChosen] = useState<DraftCandidate | null>(null);
  const abort = useRef<AbortController | null>(null);
  const urlId = useId();
  const textId = useId();
  const errId = useId();

  useEffect(() => {
    try {
      if (text) sessionStorage.setItem(DRAFT_KEY, text);
      else sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
  }, [text]);
  useEffect(() => () => abort.current?.abort(), []);

  const setMode = (m: Mode) => {
    setError(null);
    setParams(m === defaultMode ? {} : { mode: m }, { replace: true });
  };

  const handle = (res: ImportResult, source: Mode, raw: string) => {
    setResult({ ...res, source, raw });
    setChosen(res.candidates.length === 1 ? res.candidates[0]! : null);
    window.scrollTo({ top: 0 });
  };

  const fetchUrl = async () => {
    if (!url.trim()) {
      setError({ message: 'Paste a link to a recipe page.', code: 'empty' });
      return;
    }
    setBusy(true);
    setError(null);
    abort.current = new AbortController();
    try {
      handle(await api.importUrl(url.trim(), abort.current.signal), 'url', url.trim());
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError(err instanceof ApiError ? { message: err.message, code: err.code } : { message: 'Something went wrong. Try again.', code: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const parseText = async () => {
    if (!text.trim()) {
      setError({ message: 'Paste the recipe text first.', code: 'empty' });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      handle(await api.importText(text), 'text', text);
    } catch (err) {
      setError(err instanceof ApiError ? { message: err.message, code: err.code } : { message: 'Something went wrong. Try again.', code: 'error' });
    } finally {
      setBusy(false);
    }
  };

  if (result && chosen) {
    return (
      <Review
        candidate={chosen}
        result={result}
        onBack={() => {
          setChosen(null);
          if (result.candidates.length === 1) setResult(null);
        }}
        onSaved={() => {
          if (result.source === 'text') {
            setText('');
            sessionStorage.removeItem(DRAFT_KEY);
          }
        }}
      />
    );
  }

  if (result && result.candidates.length > 1) {
    return <ChooseCandidate result={result} onChoose={setChosen} onBack={() => setResult(null)} />;
  }

  return (
    <div className={`container ${styles.page}`}>
      <PageHeader eyebrow="Add a recipe" title="Import a recipe" back="/" />

      <div className={styles.tabs} role="tablist" aria-label="Import method">
        <button type="button" role="tab" id="tab-url" aria-selected={mode === 'url'} aria-controls="panel-url" className={styles.tab} onClick={() => setMode('url')} tabIndex={mode === 'url' ? 0 : -1} onKeyDown={(e) => e.key === 'ArrowRight' && (setMode('text'), document.getElementById('tab-text')?.focus())}>
          <Link2 size={18} aria-hidden /> From a link
        </button>
        <button type="button" role="tab" id="tab-text" aria-selected={mode === 'text'} aria-controls="panel-text" className={styles.tab} onClick={() => setMode('text')} tabIndex={mode === 'text' ? 0 : -1} onKeyDown={(e) => e.key === 'ArrowLeft' && (setMode('url'), document.getElementById('tab-url')?.focus())}>
          <ClipboardPaste size={18} aria-hidden /> Paste text
        </button>
      </div>

      {mode === 'url' ? (
        BROWSER_STORAGE ? (
          <section id="panel-url" role="tabpanel" aria-labelledby="tab-url" className={styles.panel}>
            <div className="notice" role="note">
              <div>
                <strong>Link import needs the Tater Cooks server.</strong> This copy of Tater Cooks runs entirely in your browser, so it can’t fetch other websites. Open the recipe page, copy the recipe, and paste it instead — or run Tater Cooks on your own computer to import links directly.
              </div>
            </div>
            <div>
              <button type="button" className="btn btn-primary" onClick={() => setMode('text')}>
                Paste recipe text instead
              </button>
            </div>
          </section>
        ) : (
        <section id="panel-url" role="tabpanel" aria-labelledby="tab-url" className={styles.panel}>
          <form
            className={styles.form}
            onSubmit={(e) => {
              e.preventDefault();
              void fetchUrl();
            }}
          >
            <div className="field">
              <label htmlFor={urlId} className="label">
                Recipe page link
              </label>
              <div className={styles.urlRow}>
                <input id={urlId} className="input" type="url" inputMode="url" placeholder="https://www.example.com/best-chili" value={url} onChange={(e) => setUrl(e.target.value)} aria-invalid={!!error} aria-describedby={error ? errId : `${urlId}-hint`} autoFocus disabled={busy} />
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? <Loader2 size={18} className={styles.spin} aria-hidden /> : <Sparkles size={18} aria-hidden />} {busy ? 'Reading page…' : 'Import'}
                </button>
              </div>
              <p id={`${urlId}-hint`} className="hint">
                Your server fetches this one page and looks for the recipe. You’ll review everything before it’s saved.
              </p>
            </div>
            {busy && (
              <div className={styles.loading} role="status">
                <span className={styles.loadingBar} />
                <span>Fetching the page and finding the recipe…</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    abort.current?.abort();
                    setBusy(false);
                  }}
                >
                  Cancel
                </button>
              </div>
            )}
          </form>
        </section>
        )
      ) : (
        <section id="panel-text" role="tabpanel" aria-labelledby="tab-text" className={styles.panel}>
          <form
            className={styles.form}
            onSubmit={(e) => {
              e.preventDefault();
              void parseText();
            }}
          >
            <div className="field">
              <label htmlFor={textId} className="label">
                Recipe text
              </label>
              <p id={`${textId}-hint`} className="hint">
                Paste a recipe from ChatGPT, Claude, a note or an email. Markdown, lists, tables and fractions all work, and extra chat commentary is ignored. Parsing happens on your own server; nothing is sent to an AI service.
              </p>
              <textarea
                id={textId}
                className={`textarea ${styles.textarea}`}
                rows={16}
                value={text}
                onChange={(e) => setText(e.target.value)}
                aria-invalid={!!error}
                aria-describedby={`${textId}-hint${error ? ` ${errId}` : ''}`}
                placeholder={'## Lemon Garlic Chicken\nServes 4\n\n### Ingredients\n- 1 ½ lb chicken thighs\n- 4 cloves garlic, minced\n\n### Instructions\n1. Season the chicken…'}
                autoFocus
                spellCheck={false}
              />
            </div>
            <div className={styles.formActions}>
              {text && (
                <button type="button" className="btn btn-ghost" onClick={() => setText('')}>
                  Clear
                </button>
              )}
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? <Loader2 size={18} className={styles.spin} aria-hidden /> : <Sparkles size={18} aria-hidden />} Read recipe
              </button>
            </div>
          </form>
        </section>
      )}

      {error && error.code !== 'empty' && (
        <div id={errId} className={`notice notice-danger ${styles.error}`} role="alert">
          <AlertTriangle size={18} aria-hidden />
          <div className={styles.errorBody}>
            <p>
              <strong>{error.message}</strong>
            </p>
            <div className={styles.errorActions}>
              {mode === 'url' && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMode('text')}>
                  <ClipboardPaste size={16} aria-hidden /> Paste the recipe instead
                </button>
              )}
              <Link to="/recipes/new" className="btn btn-ghost btn-sm">
                <PencilLine size={16} aria-hidden /> Enter it by hand
              </Link>
            </div>
          </div>
        </div>
      )}
      {error && error.code === 'empty' && (
        <p id={errId} className={`error-text ${styles.error}`} role="alert">
          {error.message}
        </p>
      )}
    </div>
  );
}

function ChooseCandidate({ result, onChoose, onBack }: { result: ImportResult & { source: Mode }; onChoose: (c: DraftCandidate) => void; onBack: () => void }) {
  const [selected, setSelected] = useState(0);
  const combined = useMemo<DraftCandidate>(() => combineCandidates(result.candidates), [result.candidates]);
  return (
    <div className={`container ${styles.page}`}>
      <PageHeader eyebrow="Import" title={`We found ${result.candidates.length} recipes`} back="/import" backLabel="Start over" />
      <p className={styles.lead}>Choose the one to import. Nothing is merged unless you ask for it.</p>
      <fieldset className={styles.choices}>
        <legend className="visually-hidden">Recipe to import</legend>
        {result.candidates.map((c, i) => (
          <label key={i} className={styles.choice}>
            <input type="radio" name="candidate" checked={selected === i} onChange={() => setSelected(i)} />
            <span>
              <strong>{c.draft.title || `Recipe ${i + 1}`}</strong>
              <span className="muted tabular">
                {' '}
                · {c.draft.ingredients.length} ingredients · {c.draft.steps.length} steps
              </span>
            </span>
          </label>
        ))}
        <label className={styles.choice}>
          <input type="radio" name="candidate" checked={selected === -1} onChange={() => setSelected(-1)} />
          <span>
            <strong>Import all as one recipe</strong>
            <span className="muted"> · each kept as its own section</span>
          </span>
        </label>
      </fieldset>
      <div className={styles.formActions}>
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          Back
        </button>
        <button type="button" className="btn btn-primary" onClick={() => onChoose(selected === -1 ? combined : result.candidates[selected]!)}>
          Continue to review
        </button>
      </div>
    </div>
  );
}

/** Keep alternatives distinct: each candidate becomes a named section of ingredients and steps. */
function combineCandidates(candidates: DraftCandidate[]): DraftCandidate {
  const first = candidates[0]!.draft;
  const sectioned = (c: DraftCandidate, i: number) => c.draft.title || `Recipe ${i + 1}`;
  const draft: RecipeInput = {
    ...first,
    title: candidates.map(sectioned).join(' & ').slice(0, 200),
    ingredients: candidates.flatMap((c, i) => c.draft.ingredients.map((ing) => ({ ...ing, group: ing.group ? `${sectioned(c, i)}: ${ing.group}` : sectioned(c, i) }))),
    steps: candidates.flatMap((c, i) => c.draft.steps.map((s) => ({ ...s, group: s.group ? `${sectioned(c, i)}: ${s.group}` : sectioned(c, i) }))),
    notes: candidates.map((c) => c.draft.notes).filter(Boolean).join('\n\n') || null,
  };
  const warnings = [{ message: 'Several recipes were combined into sections. Check servings, since they may differ between recipes.' }, ...candidates.flatMap((c) => c.warnings.filter((w) => w.field !== 'title'))];
  return { draft, warnings };
}

function Review({ candidate, result, onBack, onSaved }: { candidate: DraftCandidate; result: ImportResult & { source: Mode; raw: string }; onBack: () => void; onSaved: () => void }) {
  const navigate = useNavigate();
  const create = useCreateRecipe();
  const toast = useToast();
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [dupPrompt, setDupPrompt] = useState<{ id: string; title: string } | null>(null);
  const pending = useRef<RecipeInput | null>(null);
  const duplicate = result.duplicateOf;
  const fieldWarnings = useMemo(() => {
    const out: Record<string, string> = {};
    for (const w of candidate.warnings) if (w.field && !out[w.field]) out[w.field] = w.message;
    return out;
  }, [candidate.warnings]);

  const save = async (input: RecipeInput, force = allowDuplicate) => {
    try {
      const recipe = await create.mutateAsync({ input, allowDuplicate: force });
      onSaved();
      toast.show(`Saved “${recipe.title}” to your cookbook`);
      navigate(`/recipes/${recipe.id}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'duplicate') {
        pending.current = input;
        const existing = (err.body as { error?: { existing?: { id: string; title: string } } })?.error?.existing;
        setDupPrompt(existing ?? { id: '', title: 'this recipe' });
        throw new ApiError(409, 'duplicate', 'You already have this recipe. Choose what to do.');
      }
      throw err;
    }
  };

  return (
    <div className={`container ${styles.page} ${styles.review}`}>
      <PageHeader eyebrow={result.source === 'url' ? 'Imported from a link' : 'Imported from pasted text'} title="Review before saving" back="/import" backLabel="Start over" />

      <RecipeForm
        initial={candidate.draft}
        startDirty
        fieldWarnings={fieldWarnings}
        submitLabel="Save to cookbook"
        onCancel={onBack}
        onSubmit={(input) => save(input)}
        header={
          <div className={styles.reviewHead}>
            {duplicate && !allowDuplicate && (
              <div className="notice" role="status">
                <Copy size={18} aria-hidden />
                <div className={styles.errorBody}>
                  <p>
                    You already saved this recipe as <strong>“{duplicate.title}”</strong>.
                  </p>
                  <div className={styles.errorActions}>
                    <Link to={`/recipes/${duplicate.id}`} className="btn btn-secondary btn-sm">
                      Open saved recipe
                    </Link>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAllowDuplicate(true)}>
                      Save another copy anyway
                    </button>
                  </div>
                </div>
              </div>
            )}
            {candidate.warnings.length > 0 ? (
              <div className="notice" role="status">
                <AlertTriangle size={18} aria-hidden />
                <div>
                  <p>
                    <strong>Check these before saving:</strong>
                  </p>
                  <ul className={styles.warnings}>
                    {candidate.warnings.map((w, i) => (
                      <li key={i}>{w.message}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <p className="notice notice-info" role="status">
                Everything was found. Give it a quick look, then save.
              </p>
            )}
            <details className={styles.raw}>
              <summary>
                <ChevronDown size={16} aria-hidden /> {result.source === 'url' ? 'Original link' : 'Original pasted text'}
              </summary>
              {result.source === 'url' ? (
                <p>
                  <a href={candidate.draft.sourceUrl ?? result.raw} target="_blank" rel="noopener noreferrer nofollow">
                    {candidate.draft.sourceUrl ?? result.raw}
                  </a>
                </p>
              ) : (
                <pre className={styles.rawText}>{result.raw}</pre>
              )}
            </details>
          </div>
        }
      />

      <ConfirmDialog
        open={!!dupPrompt}
        tone="primary"
        title="Already in your cookbook"
        message={
          <>
            You already have <strong>“{dupPrompt?.title}”</strong> from this source. Save another copy anyway?
          </>
        }
        confirmLabel="Save a copy"
        cancelLabel="Don’t save"
        onCancel={() => setDupPrompt(null)}
        onConfirm={() => {
          setDupPrompt(null);
          setAllowDuplicate(true);
          if (pending.current) void save(pending.current, true).catch(() => toast.show('Couldn’t save the recipe.', { tone: 'error' }));
        }}
      />
    </div>
  );
}
