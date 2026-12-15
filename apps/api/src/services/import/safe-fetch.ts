import { lookup as dnsLookup } from 'node:dns/promises';
import type { LookupAddress } from 'node:dns';
import { isIP } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import type { Readable } from 'node:stream';
import ipaddr from 'ipaddr.js';
import { Agent, request } from 'undici';

/**
 * A deliberately narrow HTTP client for user-initiated recipe imports.
 *
 * - Only public http(s) URLs on approved ports, without credentials.
 * - Every hostname is resolved by our own lookup, every address is checked, and the socket
 *   connects to exactly the address we checked (no DNS-rebinding window).
 * - Redirects are never followed automatically; each hop is revalidated.
 * - Timeouts, size limits (after decompression), and content-type checks.
 * - No cookies, credentials or internal headers are ever sent.
 */

export class ImportError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 422,
  ) {
    super(message);
  }
}

export type ResolveFn = (hostname: string) => Promise<LookupAddress[]>;

export type SafeFetchOptions = {
  timeoutMs: number;
  maxBytes: number;
  maxRedirects?: number;
  allowedPorts?: number[];
  resolve?: ResolveFn;
  isAllowedAddress?: (address: string) => boolean;
  userAgent?: string;
};

export type FetchedPage = { url: string; status: number; contentType: string; body: string };

const BLOCKED_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.intranet', '.lan', '.home', '.corp', '.home.arpa', '.localdomain'];
export const USER_AGENT = 'MiseCookbook/0.1 (+personal recipe import; one page per user request)';

/** Only globally routable unicast addresses are allowed. IPv4-mapped IPv6 is checked as IPv4. */
export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  let addr = ipaddr.parse(address);
  if (addr.kind() === 'ipv6' && (addr as ipaddr.IPv6).isIPv4MappedAddress()) addr = (addr as ipaddr.IPv6).toIPv4Address();
  if (addr.range() !== 'unicast') return false;
  if (addr.kind() === 'ipv4') {
    const [a, b] = (addr as ipaddr.IPv4).octets;
    // Extra belt-and-braces for ranges some ipaddr versions classify loosely.
    if (a === 0 || a === 127 || a === 10 || (a === 100 && b! >= 64 && b! <= 127) || (a === 169 && b === 254) || (a === 172 && b! >= 16 && b! <= 31) || (a === 192 && b === 168) || a! >= 224) return false;
  } else {
    const parts = (addr as ipaddr.IPv6).parts;
    // Global unicast is 2000::/3; anything else (ULA, link-local, NAT64, 6to4 relays…) is refused.
    if ((parts[0]! & 0xe000) !== 0x2000) return false;
    if (parts[0] === 0x2002 || (parts[0] === 0x2001 && parts[1] === 0)) return false; // 6to4, Teredo
  }
  return true;
}

export function validateUrl(raw: string, allowedPorts: number[] = [80, 443]): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ImportError('invalid_url', 'That doesn’t look like a web address. Paste the full link, starting with https://', 400);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ImportError('invalid_url', 'Only http and https links can be imported.', 400);
  }
  if (url.username || url.password) throw new ImportError('blocked_url', 'Links containing usernames or passwords can’t be imported.', 400);
  const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
  if (!allowedPorts.includes(port)) throw new ImportError('blocked_url', 'That link uses a port that isn’t allowed for imports.', 400);

  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.$/, '');
  if (!host) throw new ImportError('invalid_url', 'That link has no host name.', 400);
  if (isIP(host)) {
    if (!isPublicAddress(host)) throw new ImportError('blocked_url', 'That address is private or reserved and can’t be imported.', 400);
  } else {
    if (host === 'localhost' || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s)) || !host.includes('.')) {
      throw new ImportError('blocked_url', 'Only public websites can be imported.', 400);
    }
    if (/^[\d.]+$/.test(host) || /^0x/i.test(host)) {
      // Unusual numeric hostnames (e.g. "2130706433", "0x7f.1") that resolvers may treat as IPs
      throw new ImportError('blocked_url', 'That address is not allowed.', 400);
    }
  }
  url.hash = '';
  return url;
}

const defaultResolve: ResolveFn = (hostname) => dnsLookup(hostname, { all: true, verbatim: true });

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

export function createSafeFetcher(opts: SafeFetchOptions) {
  const allowedPorts = opts.allowedPorts ?? [80, 443];
  const isAllowed = opts.isAllowedAddress ?? isPublicAddress;
  const resolve = opts.resolve ?? defaultResolve;
  const maxRedirects = opts.maxRedirects ?? 5;

  // The connection-time lookup: resolve, require *every* address to be allowed, and hand the socket only those.
  const guardedLookup = (hostname: string, options: { all?: boolean } | number, callback: LookupCallback) => {
    resolve(hostname)
      .then((addresses) => {
        if (!addresses.length) throw Object.assign(new Error('No addresses'), { code: 'ENOTFOUND' });
        if (addresses.some((a) => !isAllowed(a.address))) {
          throw Object.assign(new Error('Resolved to a blocked address'), { code: 'EBLOCKED' });
        }
        if (typeof options === 'object' && options.all) callback(null, addresses);
        else callback(null, addresses[0]!.address, addresses[0]!.family);
      })
      .catch((err: NodeJS.ErrnoException) => callback(err, '', 0));
  };

  const dispatcher = new Agent({
    connect: { lookup: guardedLookup as never, timeout: Math.min(opts.timeoutMs, 8000) },
    headersTimeout: opts.timeoutMs,
    bodyTimeout: opts.timeoutMs,
    connections: 4,
    pipelining: 0,
  });

  async function fetchOnce(url: URL, signal: AbortSignal, accept: string) {
    try {
      return await request(url, {
        method: 'GET',
        dispatcher,
        signal,
        headers: {
          'user-agent': opts.userAgent ?? USER_AGENT,
          accept,
          'accept-language': 'en;q=0.9, *;q=0.5',
          'accept-encoding': 'gzip, deflate, br',
        },
      });
    } catch (err) {
      throw translateError(err);
    }
  }

  async function readBody(body: Readable & AsyncIterable<Buffer>, encoding: string | undefined, maxBytes: number): Promise<Buffer> {
    let stream: AsyncIterable<Buffer> = body;
    const enc = (encoding ?? '').toLowerCase().trim();
    if (enc === 'gzip' || enc === 'x-gzip') stream = body.pipe(createGunzip());
    else if (enc === 'deflate') stream = body.pipe(createInflate());
    else if (enc === 'br') stream = body.pipe(createBrotliDecompress());
    else if (enc && enc !== 'identity') {
      body.destroy();
      throw new ImportError('fetch_failed', 'The site sent the page in an unsupported encoding.');
    }
    const chunks: Buffer[] = [];
    let total = 0;
    try {
      for await (const chunk of stream) {
        total += chunk.length;
        if (total > maxBytes) {
          body.destroy();
          throw new ImportError('too_large', 'That page is too large to import. Try pasting the recipe text instead.', 413);
        }
        chunks.push(chunk);
      }
    } catch (err) {
      if (err instanceof ImportError) throw err;
      throw translateError(err);
    }
    return Buffer.concat(chunks);
  }

  /**
   * Fetch a page. `kind` controls accepted content types: html pages or a plain-text robots file.
   */
  async function fetchPage(rawUrl: string, kind: 'html' | 'text' = 'html', limits: { maxBytes?: number; timeoutMs?: number } = {}): Promise<FetchedPage> {
    const signal = AbortSignal.timeout(limits.timeoutMs ?? opts.timeoutMs);
    const maxBytes = limits.maxBytes ?? opts.maxBytes;
    let url = validateUrl(rawUrl, allowedPorts);
    const accept = kind === 'html' ? 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1' : 'text/plain,*/*;q=0.1';

    for (let hop = 0; hop <= maxRedirects; hop++) {
      const res = await fetchOnce(url, signal, accept);
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.body.destroy();
        if (hop === maxRedirects) throw new ImportError('fetch_failed', 'That link redirects too many times.');
        const location = Array.isArray(res.headers.location) ? res.headers.location[0]! : res.headers.location;
        let next: URL;
        try {
          next = new URL(location, url);
        } catch {
          throw new ImportError('fetch_failed', 'The site redirected to an invalid address.');
        }
        url = validateUrl(next.toString(), allowedPorts); // revalidate every hop
        continue;
      }
      const contentType = String(res.headers['content-type'] ?? '').toLowerCase();
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.body.destroy();
        throw httpStatusError(res.statusCode);
      }
      const declaredLength = Number(res.headers['content-length']);
      if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
        res.body.destroy();
        throw new ImportError('too_large', 'That page is too large to import. Try pasting the recipe text instead.', 413);
      }
      if (kind === 'html' && contentType && !/text\/html|application\/xhtml\+xml/.test(contentType)) {
        res.body.destroy();
        throw new ImportError('not_html', 'That link isn’t a web page (it may be an image or a download). Paste the recipe text instead.');
      }
      const encodingHeader = res.headers['content-encoding'];
      const buffer = await readBody(res.body as never, Array.isArray(encodingHeader) ? encodingHeader[0] : encodingHeader, maxBytes);
      return { url: url.toString(), status: res.statusCode, contentType, body: decodeText(buffer, contentType) };
    }
    throw new ImportError('fetch_failed', 'That link redirects too many times.');
  }

  return { fetchPage, close: () => dispatcher.close() };
}

function httpStatusError(status: number): ImportError {
  if (status === 401 || status === 403) {
    return new ImportError('access_denied', 'The site refused the request (it may require a login, a subscription or block automated access). Copy the recipe text from your browser and paste it instead.');
  }
  if (status === 404 || status === 410) return new ImportError('not_found', 'That page wasn’t found. Check the link.');
  if (status === 429) return new ImportError('rate_limited', 'The site is limiting requests right now. Try again later, or paste the recipe text.');
  return new ImportError('http_error', `The site responded with an error (${status}). Try again later, or paste the recipe text.`);
}

function translateError(err: unknown): ImportError {
  if (err instanceof ImportError) return err;
  const e = err as NodeJS.ErrnoException & { cause?: unknown; name?: string };
  const cause = (e.cause ?? {}) as NodeJS.ErrnoException;
  const code = e.code === 'EBLOCKED' || cause.code === 'EBLOCKED' ? 'EBLOCKED' : e.code ?? cause.code;
  if (code === 'EBLOCKED') return new ImportError('blocked_url', 'That website resolves to a private or reserved address.', 400);
  if (e.name === 'TimeoutError' || e.name === 'AbortError' || code === 'UND_ERR_HEADERS_TIMEOUT' || code === 'UND_ERR_BODY_TIMEOUT' || code === 'UND_ERR_CONNECT_TIMEOUT') {
    return new ImportError('timeout', 'The site took too long to respond. Try again, or paste the recipe text.', 504);
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return new ImportError('not_found', 'That website couldn’t be found. Check the link.');
  return new ImportError('fetch_failed', 'Couldn’t download that page. Check the link, or paste the recipe text instead.', 502);
}

function decodeText(buffer: Buffer, contentType: string): string {
  let charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1];
  if (!charset) {
    const head = buffer.subarray(0, 4096).toString('latin1');
    charset = /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1];
  }
  try {
    return new TextDecoder(charset || 'utf-8').decode(buffer);
  } catch {
    return new TextDecoder('utf-8').decode(buffer);
  }
}
