import { BACKUP_FORMAT, BACKUP_VERSION, BackupError, type RestorePreview, validateBackup } from '@mise/shared';
import { type Db, transaction } from '../db/index';
import type { RecipeRepository } from './recipes/repository';

export type RestoreStrategy = 'skip-existing' | 'replace-existing';
export { BackupError, type RestorePreview };

export function exportCookbook(repo: RecipeRepository) {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), recipes: repo.all() };
}

export function previewRestore(repo: RecipeRepository, data: unknown): RestorePreview {
  const { recipes, invalid, total } = validateBackup(data);
  const existing = recipes.filter((r) => repo.get(r.id)).length;
  return { total, valid: recipes.length, newRecipes: recipes.length - existing, existing, invalid };
}

/** Restore a backup atomically. Nothing is written unless every recipe validates. Never deletes other recipes. */
export function applyRestore(db: Db, repo: RecipeRepository, data: unknown, strategy: RestoreStrategy) {
  const { recipes, invalid, total } = validateBackup(data);
  if (invalid.length) {
    const existing = recipes.filter((r) => repo.get(r.id)).length;
    throw new BackupError(`${invalid.length} recipe${invalid.length === 1 ? '' : 's'} in the backup are invalid, so nothing was restored.`, {
      total, valid: recipes.length, newRecipes: recipes.length - existing, existing, invalid,
    });
  }
  let added = 0;
  let replaced = 0;
  let skipped = 0;
  transaction(db, () => {
    for (const recipe of recipes) {
      const exists = repo.get(recipe.id);
      if (exists && strategy === 'skip-existing') {
        skipped++;
        continue;
      }
      repo.upsertFull(recipe);
      if (exists) replaced++;
      else added++;
    }
  });
  return { added, replaced, skipped };
}
