import { CATEGORIES, CATEGORY_LABELS, type Category, RECIPE_SORTS, type RecipeSort } from '@mise/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { EmptyState } from '../../components/EmptyState';
import { useToast } from '../../components/Toast';
import { api } from '../../lib/api';
import { useDebouncedValue } from '../../lib/hooks';
import { BROWSER_STORAGE } from '../../lib/runtime';
import { keys, useRecipeList, useTags } from '../../lib/queries';
import styles from './CollectionView.module.css';
import { RecipeCard } from './RecipeCard';
import { useRecipeActions } from './useRecipeActions';

const SORT_LABELS: Record<RecipeSort, string> = {
  recent: 'Recently added',
  cooked: 'Recently cooked',
  alpha: 'A–Z',
  time: 'Quickest first',
};

/**
 * Searchable, filterable recipe grid. All state lives in the URL, so returning from a recipe
 * restores the same search, filters and sort.
 */
export function CollectionView({ title, favoritesOnly = false, headingId }: { title: string; favoritesOnly?: boolean; headingId?: string }) {
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const q = params.get('q') ?? '';
  const category = (params.get('category') as Category | null) ?? undefined;
  const tag = params.get('tag') ?? undefined;
  const sort = (RECIPE_SORTS as readonly string[]).includes(params.get('sort') ?? '') ? (params.get('sort') as RecipeSort) : 'recent';
  const [search, setSearch] = useState(q);
  const debounced = useDebouncedValue(search, 200);
  const [filtersOpen, setFiltersOpen] = useState(!!tag);
  const searchId = useId();
  const sortId = useId();
  const tagsId = useId();

  const update = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true, preventScrollReset: true });
  };

  useEffect(() => {
    if (debounced !== q) update({ q: debounced.trim() || undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  useEffect(() => setSearch(q), [q]);

  const list = useRecipeList({ q: q || undefined, category, tag, sort, favorite: favoritesOnly || undefined });
  const tags = useTags();
  const actions = useRecipeActions();
  const recipes = list.data ?? [];
  // Where "back to cookbook" should return: includes search text not yet flushed to the URL.
  const returnTo = useMemo(() => {
    const p = new URLSearchParams(params);
    if (search.trim()) p.set('q', search.trim());
    else p.delete('q');
    const qs = p.toString();
    return pathname + (qs ? `?${qs}` : '');
  }, [params, search, pathname]);
  const filtered = !!(q || category || tag);

  return (
    <section className={styles.section} aria-labelledby={headingId ?? 'collection-heading'}>
      <div className={styles.head}>
        <div className={styles.titleRow}>
          <h2 id={headingId ?? 'collection-heading'} className={styles.title}>
            {title}
          </h2>
          {list.data && (
            <span className={`${styles.count} tabular`} aria-live="polite">
              {recipes.length} {recipes.length === 1 ? 'recipe' : 'recipes'}
            </span>
          )}
        </div>
        <div className={styles.controls}>
          <div className={styles.search}>
            <label htmlFor={searchId} className="visually-hidden">
              Search recipes
            </label>
            <Search size={18} aria-hidden className={styles.searchIcon} />
            <input
              id={searchId}
              type="search"
              className={`input ${styles.searchInput}`}
              placeholder="Search by name, ingredient or tag"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              autoComplete="off"
            />
          </div>
          <label htmlFor={sortId} className="visually-hidden">
            Sort recipes
          </label>
          <select id={sortId} className={`select ${styles.sort}`} value={sort} onChange={(e) => update({ sort: e.target.value === 'recent' ? undefined : e.target.value })}>
            {RECIPE_SORTS.map((s) => (
              <option key={s} value={s}>
                {SORT_LABELS[s]}
              </option>
            ))}
          </select>
          <button type="button" className={`btn btn-secondary ${styles.filterBtn}`} aria-expanded={filtersOpen} aria-controls={tagsId} onClick={() => setFiltersOpen((o) => !o)}>
            <SlidersHorizontal size={16} aria-hidden /> Filter
            {tag && <span className={styles.badge}>1</span>}
          </button>
        </div>
      </div>

      <div className={styles.chips} role="group" aria-label="Category">
        <button type="button" className={styles.chip} aria-pressed={!category} onClick={() => update({ category: undefined })}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button key={c} type="button" className={styles.chip} aria-pressed={category === c} onClick={() => update({ category: category === c ? undefined : c })}>
            {CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>

      {filtersOpen && (
        <div id={tagsId} className={styles.tagPanel}>
          <p className={styles.tagLabel}>Tags</p>
          {tags.data?.length ? (
            <div className={styles.tagList} role="group" aria-label="Filter by tag">
              {tags.data.map((t) => (
                <button key={t.tag} type="button" className={`${styles.chip} ${styles.tagChip}`} aria-pressed={tag === t.tag} onClick={() => update({ tag: tag === t.tag ? undefined : t.tag })}>
                  {t.tag} <span className="muted tabular">{t.count}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="hint">Add tags like “chicken” or “meal prep” to your recipes to filter by them here.</p>
          )}
        </div>
      )}

      {filtered && (
        <div className={styles.active}>
          {q && (
            <button type="button" className={styles.activeChip} onClick={() => update({ q: undefined })} aria-label={`Clear search ${q}`}>
              “{q}” <X size={14} aria-hidden />
            </button>
          )}
          {category && (
            <button type="button" className={styles.activeChip} onClick={() => update({ category: undefined })} aria-label={`Clear category ${CATEGORY_LABELS[category]}`}>
              {CATEGORY_LABELS[category]} <X size={14} aria-hidden />
            </button>
          )}
          {tag && (
            <button type="button" className={styles.activeChip} onClick={() => update({ tag: undefined })} aria-label={`Clear tag ${tag}`}>
              #{tag} <X size={14} aria-hidden />
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setParams(new URLSearchParams(sort !== 'recent' ? { sort } : {}), { replace: true })}>
            Clear all
          </button>
        </div>
      )}

      {list.isError ? (
        <div className="notice notice-danger" role="alert">
          Couldn’t load your recipes. {list.error.message}{' '}
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => list.refetch()}>
            Try again
          </button>
        </div>
      ) : list.isPending ? (
        <div className={styles.grid} aria-busy="true" aria-label="Loading recipes">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className={styles.skeleton} />
          ))}
        </div>
      ) : recipes.length === 0 ? (
        filtered ? (
          <EmptyState title="No recipes match" action={<button type="button" className="btn btn-secondary" onClick={() => setParams(new URLSearchParams(), { replace: true })}>Clear filters</button>}>
            Nothing matched {q ? <>“{q}”</> : 'those filters'}. Try a different word, or check spelling. Search looks at titles, ingredients and tags.
          </EmptyState>
        ) : favoritesOnly ? (
          <EmptyState title="No favorites yet" action={<Link to="/" className="btn btn-secondary">Browse your cookbook</Link>}>
            Tap the heart on any recipe to keep it here for quick access.
          </EmptyState>
        ) : (
          <EmptyState
            title="Your cookbook is empty"
            action={
              <>
                <Link to="/import" className="btn btn-primary">
                  Import a recipe
                </Link>
                <Link to="/recipes/new" className="btn btn-secondary">
                  <Plus size={16} aria-hidden /> Write one
                </Link>
              </>
            }
          >
            {BROWSER_STORAGE ? (
              <>
                Paste a recipe from a website, ChatGPT or Claude, or write your own. Recipes are saved in this browser only.{' '}
                <SampleButton />
              </>
            ) : (
              'Paste a link from a recipe site, paste a recipe from ChatGPT or Claude, or write your own.'
            )}
          </EmptyState>
        )
      ) : (
        <ul className={`${styles.grid} ${list.isPlaceholderData ? styles.stale : ''}`} role="list" data-recipe-grid>
          {recipes.map((r) => (
            <li key={r.id} data-recipe-card>
              <RecipeCard
                recipe={r}
                returnTo={returnTo}
                onFavorite={() => actions.toggleFavorite(r.id, !r.favorite, r.title)}
                onDuplicate={() => actions.duplicate(r.id)}
                onDelete={() => actions.requestDelete(r.id, r.title)}
              />
            </li>
          ))}
        </ul>
      )}
      {actions.dialog}
    </section>
  );
}

/** Browser-only build: fill an empty cookbook with the sample recipes so there's something to try. */
function SampleButton() {
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const { added } = await api.addSamples();
          await Promise.all([qc.invalidateQueries({ queryKey: keys.recipes }), qc.invalidateQueries({ queryKey: keys.tags })]);
          toast.show(`Added ${added} sample recipe${added === 1 ? '' : 's'}.`);
        } catch (err) {
          toast.show(err instanceof Error ? err.message : 'Couldn’t add the samples.');
        } finally {
          setBusy(false);
        }
      }}
    >
      Add sample recipes
    </button>
  );
}
