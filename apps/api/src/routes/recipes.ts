import { ListQuerySchema, RecipeInputSchema, RecipePatchSchema } from '@mise/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { RecipeRepository } from '../services/recipes/repository';

const IdParams = z.object({ id: z.string().min(1).max(64) });
const CreateBody = RecipeInputSchema.extend({ allowDuplicate: z.boolean().optional() });

export async function recipeRoutes(app: FastifyInstance, { repo }: { repo: RecipeRepository }) {
  app.get('/api/recipes', async (req) => {
    const q = ListQuerySchema.parse(req.query);
    return { recipes: repo.list({ q: q.q, category: q.category, tag: q.tag, favorite: !!q.favorite, sort: q.sort }) };
  });

  app.get('/api/tags', async () => ({ tags: repo.tags() }));

  app.post('/api/recipes', async (req, reply) => {
    const { allowDuplicate, ...input } = CreateBody.parse(req.body);
    if (input.sourceUrl && !allowDuplicate) {
      const existing = repo.findBySource(input.sourceUrl);
      if (existing) {
        return reply.code(409).send({ error: { code: 'duplicate', message: `You already saved this recipe as “${existing.title}”.`, existing } });
      }
    }
    return reply.code(201).send({ recipe: repo.create(input) });
  });

  app.get('/api/recipes/:id', async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    const recipe = repo.get(id);
    if (!recipe) return reply.code(404).send({ error: { code: 'not_found', message: 'Recipe not found.' } });
    return { recipe };
  });

  app.patch('/api/recipes/:id', async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    const patch = RecipePatchSchema.parse(req.body);
    const recipe = repo.update(id, patch);
    if (!recipe) return reply.code(404).send({ error: { code: 'not_found', message: 'Recipe not found.' } });
    return { recipe };
  });

  app.delete('/api/recipes/:id', async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    if (!repo.delete(id)) return reply.code(404).send({ error: { code: 'not_found', message: 'Recipe not found.' } });
    return reply.code(204).send();
  });
}
