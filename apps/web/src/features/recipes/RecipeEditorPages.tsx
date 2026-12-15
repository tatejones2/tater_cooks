import { type Recipe } from '@mise/shared';
import { ArrowLeft } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useToast } from '../../components/Toast';
import { useDocumentTitle } from '../../lib/hooks';
import { useCreateRecipe, useRecipe, useUpdateRecipe } from '../../lib/queries';
import { emptyRecipe } from './formModel';
import { RecipeForm } from './RecipeForm';
import styles from './RecipeEditorPages.module.css';

export function NewRecipePage() {
  useDocumentTitle('New recipe');
  const navigate = useNavigate();
  const create = useCreateRecipe();
  const toast = useToast();
  const initial = useMemo(emptyRecipe, []);
  return (
    <div className={`container ${styles.page}`}>
      <PageHeader eyebrow="Create manually" title="Write a recipe" back="/" />
      <RecipeForm
        initial={initial}
        onCancel={() => navigate(-1)}
        onSubmit={async (input) => {
          const recipe = await create.mutateAsync({ input });
          toast.show(`Saved “${recipe.title}”`);
          navigate(`/recipes/${recipe.id}`, { replace: true });
        }}
      />
    </div>
  );
}

export function EditRecipePage() {
  const { id } = useParams();
  const query = useRecipe(id);
  useDocumentTitle(query.data ? `Edit ${query.data.title}` : 'Edit recipe');
  if (query.isPending) return <div className={`container ${styles.page}`} aria-busy="true" />;
  if (query.isError) {
    return (
      <div className={`container ${styles.page}`}>
        <h1>Couldn’t load this recipe</h1>
        <p className="muted">{query.error.message}</p>
        <Link to="/" className="btn btn-primary">
          Back to cookbook
        </Link>
      </div>
    );
  }
  return <EditForm recipe={query.data} />;
}

function EditForm({ recipe }: { recipe: Recipe }) {
  const navigate = useNavigate();
  const location = useLocation();
  const update = useUpdateRecipe();
  const toast = useToast();
  const from = (location.state as { from?: string } | null)?.from;
  const { id: _i, createdAt: _c, updatedAt: _u, lastCookedAt: _l, ...input } = recipe;
  return (
    <div className={`container ${styles.page}`}>
      <PageHeader eyebrow="Edit recipe" title={recipe.title} back={`/recipes/${recipe.id}`} backLabel="Back to recipe" />
      <RecipeForm
        initial={input}
        onCancel={() => navigate(`/recipes/${recipe.id}`, { state: { from } })}
        onSubmit={async (next) => {
          await update.mutateAsync({ id: recipe.id, patch: next });
          toast.show('Changes saved');
          navigate(`/recipes/${recipe.id}`, { replace: true, state: { from } });
        }}
      />
    </div>
  );
}

export function PageHeader({ eyebrow, title, back, backLabel = 'Cookbook' }: { eyebrow: string; title: string; back: string; backLabel?: string }) {
  return (
    <div className={styles.header}>
      <Link to={back} className={`btn btn-ghost btn-sm ${styles.back}`}>
        <ArrowLeft size={16} aria-hidden /> {backLabel}
      </Link>
      <span className="eyebrow">{eyebrow}</span>
      <h1 className={styles.title}>{title}</h1>
    </div>
  );
}
