import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config';
import type { Db } from '../db/index';

export const SESSION_COOKIE = 'mise_session';
export const CSRF_HEADER = 'x-mise-request';

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export class SessionStore {
  constructor(private readonly db: Db, private readonly ttlDays: number) {}

  create(): { token: string; expiresAt: Date } {
    const token = randomBytes(32).toString('base64url');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.ttlDays * 86_400_000);
    this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now.toISOString());
    this.db.prepare('INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)').run(hashToken(token), now.toISOString(), expiresAt.toISOString());
    return { token, expiresAt };
  }

  isValid(token: string | undefined): boolean {
    if (!token || token.length > 200) return false;
    const row = this.db.prepare('SELECT expires_at FROM sessions WHERE token_hash = ?').get(hashToken(token)) as { expires_at: string } | undefined;
    return !!row && new Date(row.expires_at) > new Date();
  }

  destroy(token: string | undefined): void {
    if (token) this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
  }
}

export function isAuthenticated(req: FastifyRequest, config: Config, sessions: SessionStore): boolean {
  if (config.authMode === 'none') return true;
  if (config.authMode === 'proxy') {
    const user = req.headers[config.proxyUserHeader];
    return typeof user === 'string' && user.trim().length > 0;
  }
  return sessions.isValid(req.cookies[SESSION_COOKIE]);
}

/**
 * Protect every /api route except the auth endpoints and health check, and require a custom
 * header plus a same-origin Origin on every state-changing request (CSRF defence for cookie auth:
 * browsers can't add custom headers cross-site without a CORS preflight, which we never grant).
 */
export function registerAuthGuard(app: FastifyInstance, config: Config, sessions: SessionStore) {
  app.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
    const path = req.url.split('?')[0]!;
    if (!path.startsWith('/api/')) return;

    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (req.headers[CSRF_HEADER] !== '1') {
        return reply.code(403).send({ error: { code: 'csrf', message: 'Missing request header.' } });
      }
      const origin = req.headers.origin;
      if (origin) {
        const host = req.headers['x-forwarded-host'] ?? req.headers.host;
        let originHost: string | null = null;
        try {
          originHost = new URL(origin).host;
        } catch {
          /* invalid origin */
        }
        if (!originHost || originHost !== host) {
          return reply.code(403).send({ error: { code: 'csrf', message: 'Cross-origin request refused.' } });
        }
      }
    }

    if (path === '/api/health' || path.startsWith('/api/auth/')) return;
    if (!isAuthenticated(req, config, sessions)) {
      return reply.code(401).send({ error: { code: 'unauthorized', message: 'Please sign in.' } });
    }
  });
}
