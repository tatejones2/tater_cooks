import { ImportTextRequestSchema, ImportUrlRequestSchema, parseRecipeText } from '@mise/shared';
import type { FastifyInstance } from 'fastify';
import type { RecipeRepository } from '../services/recipes/repository';
import { ImportError, type createSafeFetcher } from '../services/import/safe-fetch';
import { Semaphore, importFromUrl } from '../services/import/url-import';

export async function importRoutes(
  app: FastifyInstance,
  deps: { repo: RecipeRepository; fetcher: ReturnType<typeof createSafeFetcher>; respectRobots: boolean },
) {
  const slots = new Semaphore(3);
  const rateLimit = { rateLimit: { max: 30, timeWindow: '1 minute' } };

  app.post('/api/import/url', { config: rateLimit }, async (req, reply) => {
    const { url } = ImportUrlRequestSchema.parse(req.body);
    const release = slots.tryAcquire();
    if (!release) return reply.code(429).send({ error: { code: 'busy', message: 'Other imports are still running. Try again in a moment.' } });
    try {
      return await importFromUrl(url, deps);
    } catch (err) {
      if (err instanceof ImportError) return reply.code(err.status).send({ error: { code: err.code, message: err.message } });
      if (err instanceof TypeError && /URL/i.test(err.message)) {
        return reply.code(400).send({ error: { code: 'invalid_url', message: 'That doesn’t look like a web address.' } });
      }
      throw err;
    } finally {
      release();
    }
  });

  app.post('/api/import/text', { config: rateLimit }, async (req) => {
    const { text } = ImportTextRequestSchema.parse(req.body);
    return { candidates: parseRecipeText(text), duplicateOf: null };
  });
}
