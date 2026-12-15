import { existsSync } from 'node:fs';
import { join } from 'node:path';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import type { Config } from './config';
import { type Db, openDatabase } from './db/index';
import { authRoutes } from './routes/auth';
import { backupRoutes } from './routes/backup';
import { importRoutes } from './routes/import';
import { recipeRoutes } from './routes/recipes';
import { SessionStore, registerAuthGuard } from './security/auth';
import { createSafeFetcher } from './services/import/safe-fetch';
import { RecipeRepository } from './services/recipes/repository';

export type AppDeps = { db?: Db; fetcher?: ReturnType<typeof createSafeFetcher>; logger?: boolean };

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: http: data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export async function buildApp(config: Config, deps: AppDeps = {}): Promise<FastifyInstance> {
  const app = Fastify({
    trustProxy: config.production ? 'loopback' : false,
    bodyLimit: 1024 * 1024,
    logger:
      deps.logger === false
        ? false
        : {
            level: config.logLevel,
            // Log method and path only: never query strings, bodies, cookies or headers.
            serializers: {
              req: (req) => ({ method: req.method, path: req.url.split('?')[0] }),
              res: (res) => ({ statusCode: res.statusCode }),
            },
          },
  });

  const db = deps.db ?? openDatabase(config.databasePath);
  const repo = new RecipeRepository(db);
  const sessions = new SessionStore(db, config.sessionTtlDays);
  const fetcher = deps.fetcher ?? createSafeFetcher({ timeoutMs: config.importTimeoutMs, maxBytes: config.importMaxBytes });

  app.addHook('onClose', async () => {
    await fetcher.close();
    if (!deps.db) db.close();
  });

  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  app.addHook('onSend', async (req, reply, payload) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'no-referrer');
    reply.header('x-frame-options', 'DENY');
    reply.header('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    reply.header('cross-origin-opener-policy', 'same-origin');
    reply.header('content-security-policy', CSP);
    if (config.cookieSecure) reply.header('strict-transport-security', 'max-age=31536000');
    if (req.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
    return payload;
  });

  registerAuthGuard(app, config, sessions);

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ZodError) {
      const fields: Record<string, string> = {};
      for (const issue of err.issues) fields[issue.path.join('.') || '_'] ??= issue.message;
      const first = err.issues[0];
      return reply.code(400).send({ error: { code: 'validation', message: first ? first.message : 'Invalid request', fields } });
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) req.log.error({ err: { message: (err as Error).message, stack: (err as Error).stack } }, 'request failed');
    const code = status === 429 ? 'rate_limited' : status === 413 ? 'too_large' : status >= 500 ? 'server_error' : 'bad_request';
    const message =
      status === 429 ? 'Too many requests. Please wait a moment and try again.' : status >= 500 ? 'Something went wrong on the server.' : (err as Error).message;
    return reply.code(status).send({ error: { code, message } });
  });

  app.get('/api/health', async () => ({ ok: true }));
  await app.register(authRoutes, { config, sessions });
  await app.register(recipeRoutes, { repo });
  await app.register(importRoutes, { repo, fetcher, respectRobots: config.respectRobots });
  await app.register(backupRoutes, { db, repo });

  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/') || !config.webDist || !['GET', 'HEAD'].includes(req.method)) {
      return reply.code(404).send({ error: { code: 'not_found', message: 'Not found.' } });
    }
    // SPA fallback
    reply.header('cache-control', 'no-cache');
    return reply.sendFile('index.html');
  });

  if (config.webDist) {
    if (!existsSync(join(config.webDist, 'index.html'))) {
      app.log.warn(`WEB_DIST (${config.webDist}) has no index.html; run "npm run build" first.`);
    }
    await app.register(fastifyStatic, {
      root: config.webDist,
      wildcard: false,
      index: ['index.html'],
      setHeaders: (res, path) => {
        if (/[\\/]assets[\\/]/.test(path)) res.header('cache-control', 'public, max-age=31536000, immutable');
        else res.header('cache-control', 'no-cache');
      },
    });
  }

  return app;
}
