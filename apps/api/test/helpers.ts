import { readFileSync } from 'node:fs';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { type Config, loadConfig } from '../src/config';

export const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`../../../tests/fixtures/${name}`, import.meta.url)), 'utf8');

export function testConfig(overrides: Partial<Config> = {}): Config {
  return { ...loadConfig({ AUTH_MODE: 'none', HOST: '127.0.0.1', DATABASE_PATH: ':memory:', NODE_ENV: 'test' }), webDist: null, ...overrides };
}

export type Route = (req: { url: string }) => { status?: number; headers?: Record<string, string>; body?: string | Buffer } | Promise<{ status?: number; headers?: Record<string, string>; body?: string | Buffer }>;

/** A local HTTP server standing in for remote recipe websites. */
export async function startSite(routes: Record<string, Route>): Promise<{ server: Server; port: number; hits: string[] }> {
  const hits: string[] = [];
  const server = createServer(async (req, res) => {
    hits.push(req.url ?? '');
    const handler = routes[req.url ?? ''] ?? routes['*'];
    if (!handler) {
      res.writeHead(404).end('not found');
      return;
    }
    const out = await handler({ url: req.url ?? '' });
    res.writeHead(out.status ?? 200, { 'content-type': 'text/html; charset=utf-8', ...out.headers });
    res.end(out.body ?? '');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, port: (server.address() as AddressInfo).port, hits };
}
