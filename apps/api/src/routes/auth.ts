import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Config } from '../config';
import { SESSION_COOKIE, type SessionStore, isAuthenticated } from '../security/auth';
import { verifyPassword } from '../security/password';

const LoginBody = z.object({ password: z.string().min(1).max(500) });

export async function authRoutes(app: FastifyInstance, { config, sessions }: { config: Config; sessions: SessionStore }) {
  app.get('/api/auth/session', async (req) => ({
    authenticated: isAuthenticated(req, config, sessions),
    mode: config.authMode,
  }));

  app.post('/api/auth/login', { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } }, async (req, reply) => {
    if (config.authMode !== 'password' || !config.passwordHash) {
      return reply.code(400).send({ error: { code: 'not_supported', message: 'Password sign-in is not enabled.' } });
    }
    const { password } = LoginBody.parse(req.body);
    if (!(await verifyPassword(password, config.passwordHash))) {
      return reply.code(401).send({ error: { code: 'invalid_credentials', message: 'That password isn’t right.' } });
    }
    const { token, expiresAt } = sessions.create();
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: 'strict',
      path: '/',
      expires: expiresAt,
    });
    return { authenticated: true };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    sessions.destroy(req.cookies[SESSION_COOKIE]);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { authenticated: false };
  });
}
