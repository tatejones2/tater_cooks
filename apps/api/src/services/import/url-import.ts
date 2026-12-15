import type { ImportResult } from '@mise/shared';
import type { RecipeRepository } from '../recipes/repository';
import { extractRecipe } from './extract';
import { isAllowedByRobots, parseRobots } from './robots';
import { ImportError, type createSafeFetcher } from './safe-fetch';

type Fetcher = ReturnType<typeof createSafeFetcher>;

/** Limits concurrent outbound imports so one user can't tie up the server. */
export class Semaphore {
  private active = 0;
  constructor(private readonly max: number) {}
  tryAcquire(): (() => void) | null {
    if (this.active >= this.max) return null;
    this.active++;
    let released = false;
    return () => {
      if (!released) {
        released = true;
        this.active--;
      }
    };
  }
}

export async function importFromUrl(
  rawUrl: string,
  deps: { fetcher: Fetcher; repo: RecipeRepository; respectRobots: boolean; agentToken?: string },
): Promise<ImportResult> {
  const { fetcher, repo } = deps;
  const target = new URL(rawUrl.trim().match(/^https?:\/\//i) ? rawUrl.trim() : `https://${rawUrl.trim()}`);

  if (deps.respectRobots) {
    try {
      const robots = await fetcher.fetchPage(new URL('/robots.txt', target).toString(), 'text', { maxBytes: 512 * 1024, timeoutMs: 4000 });
      const rules = parseRobots(robots.body, deps.agentToken ?? 'MiseCookbook');
      if (!isAllowedByRobots(rules, target.pathname + target.search)) {
        throw new ImportError('robots_disallowed', 'This site asks automated tools not to read that page. Copy the recipe from your browser and paste it instead.');
      }
    } catch (err) {
      // Missing or unreachable robots.txt means no restrictions were published. Blocked addresses still stop here.
      if (err instanceof ImportError && ['robots_disallowed', 'blocked_url', 'invalid_url'].includes(err.code)) throw err;
    }
  }

  const page = await fetcher.fetchPage(target.toString(), 'html');
  const result = extractRecipe(page.body, page.url);
  if (!result) {
    throw new ImportError('no_recipe', 'No recipe was found on that page. You can paste the recipe text instead, or enter it by hand.');
  }
  const duplicateOf = repo.findBySource(result.candidates[0]?.draft.sourceUrl) ?? repo.findBySource(page.url) ?? repo.findBySource(target.toString());
  return { candidates: result.candidates, duplicateOf };
}
