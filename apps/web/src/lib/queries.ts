import { type Recipe, type RecipeInput, type RecipePatch, type RecipeSummary, newId } from '@mise/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ListParams, api } from './api';

export const keys = {
  recipes: ['recipes'] as const,
  list: (p: ListParams) => ['recipes', 'list', p] as const,
  recipe: (id: string) => ['recipes', 'detail', id] as const,
  tags: ['tags'] as const,
  session: ['session'] as const,
};

export function useRecipeList(params: ListParams) {
  return useQuery<RecipeSummary[]>({
    queryKey: keys.list(params),
    queryFn: ({ signal }) => api.listRecipes(params, signal).then((r) => r.recipes),
    placeholderData: keepPreviousData,
  });
}

export function useTags() {
  return useQuery({ queryKey: keys.tags, queryFn: () => api.tags().then((r) => r.tags), staleTime: 30_000 });
}

export function useRecipe(id: string | undefined) {
  return useQuery({
    queryKey: keys.recipe(id ?? ''),
    queryFn: () => api.getRecipe(id!).then((r) => r.recipe),
    enabled: !!id,
  });
}

function useInvalidateAll() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: keys.recipes }), qc.invalidateQueries({ queryKey: keys.tags })]);
}

export function useCreateRecipe() {
  const invalidate = useInvalidateAll();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ input, allowDuplicate }: { input: RecipeInput; allowDuplicate?: boolean }) => api.createRecipe(input, { allowDuplicate }).then((r) => r.recipe),
    onSuccess: (recipe) => {
      qc.setQueryData(keys.recipe(recipe.id), recipe);
      void invalidate();
    },
  });
}

export function useUpdateRecipe() {
  const invalidate = useInvalidateAll();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: RecipePatch }) => api.updateRecipe(id, patch).then((r) => r.recipe),
    onSuccess: (recipe) => {
      qc.setQueryData(keys.recipe(recipe.id), recipe);
      void invalidate();
    },
  });
}

/** Optimistic favorite toggle across list and detail caches. */
export function useToggleFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, favorite }: { id: string; favorite: boolean }) => api.updateRecipe(id, { favorite }).then((r) => r.recipe),
    onMutate: async ({ id, favorite }) => {
      await qc.cancelQueries({ queryKey: keys.recipes });
      const lists = qc.getQueriesData<RecipeSummary[]>({ queryKey: ['recipes', 'list'] });
      const detail = qc.getQueryData<Recipe>(keys.recipe(id));
      for (const [key, data] of lists) if (data) qc.setQueryData(key, data.map((r) => (r.id === id ? { ...r, favorite } : r)));
      if (detail) qc.setQueryData(keys.recipe(id), { ...detail, favorite });
      return { lists, detail };
    },
    onError: (_e, { id }, ctx) => {
      for (const [key, data] of ctx?.lists ?? []) qc.setQueryData(key, data);
      if (ctx?.detail) qc.setQueryData(keys.recipe(id), ctx.detail);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.recipes }),
  });
}

export function useDeleteRecipe() {
  const qc = useQueryClient();
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (id: string) => api.deleteRecipe(id),
    onSuccess: (_d, id) => {
      qc.removeQueries({ queryKey: keys.recipe(id) });
      void invalidate();
    },
  });
}

/** Duplicate = fetch the full recipe, then create a copy with fresh ids and no source link (so it isn't flagged as a duplicate). */
export function useDuplicateRecipe() {
  const create = useCreateRecipe();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const recipe = qc.getQueryData<Recipe>(keys.recipe(id)) ?? (await api.getRecipe(id)).recipe;
      const { id: _id, createdAt: _c, updatedAt: _u, lastCookedAt: _l, ...input } = recipe;
      return create.mutateAsync({
        input: {
          ...input,
          title: `${recipe.title} (copy)`.slice(0, 200),
          favorite: false,
          ingredients: input.ingredients.map((i) => ({ ...i, id: newId() })),
          steps: input.steps.map((s) => ({ ...s, id: newId() })),
        },
        allowDuplicate: true,
      });
    },
  });
}
