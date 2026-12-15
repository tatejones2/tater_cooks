import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gzipSync } from 'node:zlib';
import { type ImportError, createSafeFetcher, isPublicAddress, validateUrl } from '../src/services/import/safe-fetch';
import { startSite } from './helpers';

describe('isPublicAddress', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.100.100.200', '0.0.0.0', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fe80::1', 'fd00:ec2::254', 'fc00::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::1', 'ff02::1', 'not-an-ip',
  ])('blocks %s', (ip) => expect(isPublicAddress(ip)).toBe(false));

  it.each(['93.184.216.34', '1.1.1.1', '2606:4700:4700::1111', '::ffff:93.184.216.34'])('allows %s', (ip) => expect(isPublicAddress(ip)).toBe(true));
});

describe('validateUrl', () => {
  const blocked = (url: string) => {
    try {
      validateUrl(url);
      return 'allowed';
    } catch (err) {
      return (err as ImportError).code;
    }
  };
  it('rejects unsafe or unsupported URLs', () => {
    expect(blocked('ftp://example.com/x')).toBe('invalid_url');
    expect(blocked('file:///etc/passwd')).toBe('invalid_url');
    expect(blocked('javascript:alert(1)')).toBe('invalid_url');
    expect(blocked('not a url')).toBe('invalid_url');
    expect(blocked('https://user:pass@example.com/')).toBe('blocked_url');
    expect(blocked('http://localhost/')).toBe('blocked_url');
    expect(blocked('http://foo.localhost/')).toBe('blocked_url');
    expect(blocked('http://printer.local/')).toBe('blocked_url');
    expect(blocked('http://metadata.google.internal/')).toBe('blocked_url');
    expect(blocked('http://intranet/')).toBe('blocked_url');
    expect(blocked('http://127.0.0.1/')).toBe('blocked_url');
    expect(blocked('http://2130706433/')).toBe('blocked_url');
    expect(blocked('http://0x7f000001/')).toBe('blocked_url');
    expect(blocked('http://[::1]/')).toBe('blocked_url');
    expect(blocked('http://[::ffff:169.254.169.254]/')).toBe('blocked_url');
    expect(blocked('http://169.254.169.254/latest/meta-data/')).toBe('blocked_url');
    expect(blocked('https://example.com:22/')).toBe('blocked_url');
    expect(blocked('https://example.com:8080/')).toBe('blocked_url');
  });
  it('accepts public http(s) URLs on standard ports', () => {
    expect(blocked('https://example.com/recipe')).toBe('allowed');
    expect(blocked('http://example.com:80/recipe')).toBe('allowed');
    expect(blocked('https://93.184.216.34/recipe')).toBe('allowed');
  });
});

describe('createSafeFetcher against a controlled site', () => {
  let site: Awaited<ReturnType<typeof startSite>>;
  let fetcher: ReturnType<typeof createSafeFetcher>;
  let rebindFetcher: ReturnType<typeof createSafeFetcher>;

  beforeAll(async () => {
    site = await startSite({
      '/ok': () => ({ body: '<h1>hello</h1>' }),
      '/gzip': () => ({ headers: { 'content-encoding': 'gzip' }, body: gzipSync(Buffer.from('<p>zipped</p>')) }),
      '/bomb': () => ({ headers: { 'content-encoding': 'gzip' }, body: gzipSync(Buffer.alloc(5 * 1024 * 1024, 'a')) }),
      '/big': () => ({ body: 'x'.repeat(300_000) }),
      '/image': () => ({ headers: { 'content-type': 'image/png' }, body: 'png' }),
      '/to-metadata': () => ({ status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } }),
      '/to-private-name': () => ({ status: 301, headers: { location: 'http://evil.test/ok' } }),
      '/to-ok': () => ({ status: 302, headers: { location: '/ok' } }),
      '/loop': () => ({ status: 302, headers: { location: '/loop' } }),
      '/forbidden': () => ({ status: 403 }),
      '/slow': () => new Promise((resolve) => setTimeout(() => resolve({ body: 'late' }), 1500)),
      '/headers': () => ({ body: 'ok' }),
    });
    const port = site.port;
    // "recipes.test" is an allowed public site served locally; "evil.test" resolves to a private address.
    const resolve = async (host: string) => {
      if (host === 'recipes.test') return [{ address: '127.0.0.1', family: 4 }];
      if (host === 'evil.test') return [{ address: '10.0.0.5', family: 4 }];
      if (host === 'mixed.test') return [{ address: '127.0.0.1', family: 4 }, { address: '192.168.0.10', family: 4 }];
      throw Object.assign(new Error('nx'), { code: 'ENOTFOUND' });
    };
    const isAllowedAddress = (ip: string) => ip === '127.0.0.1' || isPublicAddress(ip);
    fetcher = createSafeFetcher({ timeoutMs: 1000, maxBytes: 200_000, allowedPorts: [80, 443, port], resolve, isAllowedAddress });
    // DNS rebinding: first lookup public, later private. Our connection-time lookup is the only lookup.
    let calls = 0;
    rebindFetcher = createSafeFetcher({
      timeoutMs: 1000, maxBytes: 200_000, allowedPorts: [port], isAllowedAddress,
      resolve: async () => (calls++ === 0 ? [{ address: '127.0.0.1', family: 4 }] : [{ address: '169.254.169.254', family: 4 }]),
    });
  });
  afterAll(async () => {
    await fetcher.close();
    await rebindFetcher.close().catch(() => {});
    site.server.close();
  });
  const url = (path: string, host = 'recipes.test') => `http://${host}:${site.port}${path}`;
  const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e: ImportError) => e.code);

  it('fetches an allowed page', async () => {
    const page = await fetcher.fetchPage(url('/ok'));
    expect(page.body).toBe('<h1>hello</h1>');
  });
  it('decompresses gzip', async () => {
    expect((await fetcher.fetchPage(url('/gzip'))).body).toBe('<p>zipped</p>');
  });
  it('enforces the size limit after decompression', async () => {
    expect(await code(fetcher.fetchPage(url('/bomb')))).toBe('too_large');
    expect(await code(fetcher.fetchPage(url('/big')))).toBe('too_large');
  });
  it('rejects non-HTML content', async () => {
    expect(await code(fetcher.fetchPage(url('/image')))).toBe('not_html');
  });
  it('follows safe redirects and revalidates each hop', async () => {
    expect((await fetcher.fetchPage(url('/to-ok'))).url).toBe(url('/ok'));
    expect(await code(fetcher.fetchPage(url('/to-metadata')))).toBe('blocked_url');
    expect(await code(fetcher.fetchPage(url('/to-private-name')))).toBe('blocked_url');
    expect(await code(fetcher.fetchPage(url('/loop')))).toBe('fetch_failed');
  });
  it('blocks hostnames resolving to private addresses, even if only one address is private', async () => {
    expect(await code(fetcher.fetchPage(url('/ok', 'evil.test')))).toBe('blocked_url');
    expect(await code(fetcher.fetchPage(url('/ok', 'mixed.test')))).toBe('blocked_url');
    const before = site.hits.length;
    await code(fetcher.fetchPage(url('/ok', 'evil.test')));
    expect(site.hits.length).toBe(before);
  });
  it('uses one validated lookup per connection, defeating DNS rebinding', async () => {
    expect(await code(rebindFetcher.fetchPage(url('/ok', 'rebind.test')))).toBe('ok');
    // A new connection would re-resolve to the metadata address and must be refused
    await rebindFetcher.close();
    const fresh = createSafeFetcher({ timeoutMs: 1000, maxBytes: 1000, allowedPorts: [site.port], resolve: async () => [{ address: '169.254.169.254', family: 4 }] });
    expect(await code(fresh.fetchPage(url('/ok', 'rebind.test')))).toBe('blocked_url');
    await fresh.close();
  });
  it('maps HTTP errors and timeouts to friendly codes', async () => {
    expect(await code(fetcher.fetchPage(url('/forbidden')))).toBe('access_denied');
    expect(await code(fetcher.fetchPage(url('/missing')))).toBe('not_found');
    expect(await code(fetcher.fetchPage(url('/slow')))).toBe('timeout');
    expect(await code(fetcher.fetchPage(url('/ok', 'nowhere.test')))).toBe('not_found');
  });
});
