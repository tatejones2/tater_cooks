import { CATEGORY_LABELS, type RecipeSummary, displayTotalMinutes, formatMinutes, yieldLabel } from '@mise/shared';
import { Copy, Heart, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Menu } from '../../components/Menu';
import { RecipeImage } from '../../components/RecipeImage';
import styles from './RecipeCard.module.css';

export function RecipeCard({
  recipe,
  returnTo,
  onFavorite,
  onDuplicate,
  onDelete,
}: {
  recipe: RecipeSummary;
  returnTo?: string;
  onFavorite: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const time = formatMinutes(displayTotalMinutes(recipe));
  const servings = yieldLabel(recipe.baseServings, recipe.yieldUnit);
  const meta = [time, servings].filter(Boolean);
  const from = returnTo ?? location.pathname + location.search;

  return (
    <article className={styles.card}>
      <div className={styles.media}>
        <RecipeImage src={recipe.imageUrl} seed={recipe.id} alt="" className={styles.image} sizes="(min-width: 1100px) 400px, (min-width: 720px) 50vw, 100vw" />
        <button
          type="button"
          className={`${styles.fav} ${recipe.favorite ? styles.favOn : ''}`}
          aria-pressed={recipe.favorite}
          aria-label={recipe.favorite ? `Remove ${recipe.title} from favorites` : `Add ${recipe.title} to favorites`}
          onClick={onFavorite}
        >
          <Heart size={18} aria-hidden fill={recipe.favorite ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className={styles.body}>
        <div className={styles.topline}>
          <span className="eyebrow">{CATEGORY_LABELS[recipe.category]}</span>
          <Menu
            label={`More actions for ${recipe.title}`}
            icon={<MoreHorizontal size={18} aria-hidden />}
            buttonClassName={`btn btn-ghost btn-sm btn-icon ${styles.more}`}
            items={[
              { label: 'Edit', icon: <Pencil size={16} aria-hidden />, onSelect: () => navigate(`/recipes/${recipe.id}/edit`, { state: { from } }) },
              { label: 'Duplicate', icon: <Copy size={16} aria-hidden />, onSelect: onDuplicate },
              { label: 'Delete', icon: <Trash2 size={16} aria-hidden />, onSelect: onDelete, tone: 'danger' },
            ]}
          />
        </div>
        <h3 className={styles.title}>
          <Link to={`/recipes/${recipe.id}`} state={{ from }} className={styles.link}>
            {recipe.title}
          </Link>
        </h3>
        {meta.length > 0 && <p className={`${styles.meta} tabular`}>{meta.join(' · ')}</p>}
      </div>
    </article>
  );
}
