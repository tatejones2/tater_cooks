import { isIP } from 'node:net';
import { fileURLToPath } from 'node:url';

export type AuthMode = 'password' | 'proxy' | 'none';

export type Config = {
  host: string;
  port: number;
  production: boolean;
  databasePath: string;
  webDist: string | null;
  authMode: AuthMode;
  passwordHash: string | null;
  proxyUserHeader: string;
  sessionTtlDays: number;
  cookieSecure: boolean;
  respectRobots: boolean;
  importTimeoutMs: number;
  importMaxBytes: number;
  logLevel: string;
};

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value == null || value === '') return fallback;
  return /^(1|true|yes|on)$/i.test(value);
}

function int(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = value ? Number.parseInt(value, 10) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function isLoopbackHost(host: string): boolean {
  if (host === 'localhost') return true;
  if (isIP(host) === 4) return host.startsWith('127.');
  return host === '::1';
}

export class ConfigError extends Error {}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const host = env.HOST || '127.0.0.1';
  const passwordHash = env.APP_PASSWORD_HASH?.trim() || null;
  let authMode = (env.AUTH_MODE?.trim().toLowerCase() || '') as AuthMode | '';

  if (!authMode) authMode = passwordHash ? 'password' : !production && isLoopbackHost(host) ? 'none' : 'password';
  if (!['password', 'proxy', 'none'].includes(authMode)) throw new ConfigError(`AUTH_MODE must be password, proxy or none (got "${authMode}")`);
  if (authMode === 'password' && !passwordHash) {
    throw new ConfigError('APP_PASSWORD_HASH is required. Generate one with: npm run hash-password --workspace @mise/api');
  }
  if (authMode === 'none' && !isLoopbackHost(host)) {
    throw new ConfigError('AUTH_MODE=none is only allowed when HOST is a loopback address (127.0.0.1, ::1 or localhost).');
  }
  if (authMode === 'proxy' && !isLoopbackHost(host) && !bool(env.PROXY_ALLOW_NON_LOOPBACK, false)) {
    throw new ConfigError('AUTH_MODE=proxy trusts a header from your reverse proxy, so the app must listen on a loopback address. Set PROXY_ALLOW_NON_LOOPBACK=true only if the network is otherwise isolated.');
  }

  const webDist = env.WEB_DIST === '' ? null : env.WEB_DIST || (production ? `${repoRoot}apps/web/dist` : null);

  return {
    host,
    port: int(env.PORT, 3000, 1, 65535),
    production,
    databasePath: env.DATABASE_PATH || `${repoRoot}data/mise.db`,
    webDist,
    authMode,
    passwordHash,
    proxyUserHeader: (env.PROXY_USER_HEADER || 'remote-user').toLowerCase(),
    sessionTtlDays: int(env.SESSION_TTL_DAYS, 30, 1, 365),
    cookieSecure: bool(env.COOKIE_SECURE, production),
    respectRobots: bool(env.RESPECT_ROBOTS, true),
    importTimeoutMs: int(env.IMPORT_TIMEOUT_MS, 10_000, 1000, 60_000),
    importMaxBytes: int(env.IMPORT_MAX_BYTES, 5 * 1024 * 1024, 64 * 1024, 20 * 1024 * 1024),
    logLevel: env.LOG_LEVEL || (production ? 'info' : 'info'),
  };
}
