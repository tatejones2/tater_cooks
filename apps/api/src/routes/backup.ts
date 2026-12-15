import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index';
import { BackupError, applyRestore, exportCookbook, previewRestore } from '../services/backup';
import type { RecipeRepository } from '../services/recipes/repository';

const RestoreQuery = z.object({
  mode: z.enum(['preview', 'apply']).default('preview'),
  strategy: z.enum(['skip-existing', 'replace-existing']).default('skip-existing'),
});

export async function backupRoutes(app: FastifyInstance, { db, repo }: { db: Db; repo: RecipeRepository }) {
  app.get('/api/export', async (_req, reply) => {
    const date = new Date().toISOString().slice(0, 10);
    reply.header('content-disposition', `attachment; filename="tater-cooks-backup-${date}.json"`);
    reply.header('cache-control', 'no-store');
    return exportCookbook(repo);
  });

  app.post('/api/restore', { bodyLimit: 25 * 1024 * 1024 }, async (req, reply) => {
    const { mode, strategy } = RestoreQuery.parse(req.query);
    try {
      if (mode === 'preview') return { preview: previewRestore(repo, req.body) };
      return { result: applyRestore(db, repo, req.body, strategy) };
    } catch (err) {
      if (err instanceof BackupError) {
        return reply.code(400).send({ error: { code: 'invalid_backup', message: err.message }, preview: err.preview ?? null });
      }
      throw err;
    }
  });
}
