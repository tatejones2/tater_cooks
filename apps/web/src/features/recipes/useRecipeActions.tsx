import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ConfirmDialog } from '../../components/Dialog';
import { useToast } from '../../components/Toast';
import { useDeleteRecipe, useDuplicateRecipe, useToggleFavorite } from '../../lib/queries';

/** Shared favorite / duplicate / delete actions with confirmation and feedback. */
export function useRecipeActions() {
  const toast = useToast();
  const navigate = useNavigate();
  const toggleFavorite = useToggleFavorite();
  const duplicate = useDuplicateRecipe();
  const del = useDeleteRecipe();
  const [pendingDelete, setPendingDelete] = useState<{ id: string; title: string; after?: () => void } | null>(null);

  return {
    toggleFavorite: (id: string, favorite: boolean, title: string) =>
      toggleFavorite.mutate(
        { id, favorite },
        {
          onSuccess: () => toast.show(favorite ? `Added “${title}” to favorites` : `Removed “${title}” from favorites`, { tone: 'info', duration: 2500 }),
          onError: () => toast.show('Couldn’t update favorites. Try again.', { tone: 'error' }),
        },
      ),
    duplicate: (id: string) =>
      duplicate.mutate(id, {
        onSuccess: (copy) => toast.show(`Made a copy: “${copy.title}”`, { action: { label: 'Open', onClick: () => navigate(`/recipes/${copy.id}`) } }),
        onError: () => toast.show('Couldn’t duplicate that recipe.', { tone: 'error' }),
      }),
    requestDelete: (id: string, title: string, after?: () => void) => setPendingDelete({ id, title, after }),
    dialog: (
      <ConfirmDialog
        open={!!pendingDelete}
        title="Delete this recipe?"
        message={
          <>
            <strong>{pendingDelete?.title}</strong> will be removed from your cookbook. This can’t be undone. If you want a safety net, download a backup in Settings first.
          </>
        }
        confirmLabel="Delete recipe"
        busy={del.isPending}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          const { id, title, after } = pendingDelete;
          del.mutate(id, {
            onSuccess: () => {
              setPendingDelete(null);
              toast.show(`Deleted “${title}”`);
              after?.();
            },
            onError: () => toast.show('Couldn’t delete that recipe.', { tone: 'error' }),
          });
        }}
      />
    ),
  };
}
