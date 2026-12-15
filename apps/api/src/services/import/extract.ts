import { type Cheerio, type CheerioAPI, load } from 'cheerio';
import type { AnyNode, Element } from 'domhandler';
import {
  type DraftCandidate,
  type ImportWarning,
  type Ingredient,
  type RecipeInput,
  type Step,
  LIMITS,
  isHttpUrl,
  mapCategory,
  newId,
  parseIngredientLine,
  parseIsoDuration,
  parseYield,
  parseHumanDuration,
} from '@mise/shared';

/**
 * Extract recipe drafts from an HTML page. Order of preference:
 *   1. Schema.org Recipe JSON-LD (arrays, @graph, nested objects, multiple blocks, type arrays)
 *   2. Microdata / RDFa
 *   3. Conservative reading of recognisable "Ingredients" / "Instructions" sections
 * All output is plain text. Missing fields stay missing.
 */

export type ExtractResult = { method: 'json-ld' | 'microdata' | 'dom'; candidates: DraftCandidate[] } | null;

type Json = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

/** Turn a possibly-HTML string into plain text, preserving line breaks from <br>, <p> and <li>. */
export function plainText(value: unknown, keepLines = false): string {
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string') return '';
  let s = value;
  if (/[<&]/.test(s)) {
    s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|div|h\d)>/gi, '\n');
    s = load(`<div>${s}</div>`, null, false)('div').text();
    // Some sites double-encode entities
    if (/&(?:#\d+|#x[\da-f]+|[a-z]+);/i.test(s)) s = load(`<div>${s.replace(/</g, '&lt;')}</div>`, null, false)('div').text();
  }
  s = s.replace(/[\u00a0\u2009\u202f]/g, ' ').replace(/[\u200B\u200C\uFEFF]/g, '');
  return keepLines
    ? s.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')
    : s.replace(/\s+/g, ' ').trim();
}

function asArray<T>(v: T | T[] | null | undefined): T[] {
  return v == null ? [] : Array.isArray(v) ? v : [v];
}

function nameOf(v: unknown): string {
  if (typeof v === 'string') return plainText(v);
  if (v && typeof v === 'object') return plainText((v as Json).name);
  return '';
}

function absoluteHttpUrl(value: string, base: string): string | null {
  try {
    const u = new URL(value, base).toString();
    return isHttpUrl(u) && u.length <= LIMITS.url ? u : null;
  } catch {
    return null;
  }
}

function imageFrom(v: unknown, base: string): string | null {
  for (const item of asArray(v as unknown)) {
    if (typeof item === 'string') {
      const u = absoluteHttpUrl(item, base);
      if (u) return u;
    } else if (item && typeof item === 'object') {
      const o = item as Json;
      const u = typeof o.url === 'string' ? absoluteHttpUrl(o.url, base) : typeof o.contentUrl === 'string' ? absoluteHttpUrl(o.contentUrl, base) : null;
      if (u) return u;
    }
  }
  return null;
}

function tagsFrom(...values: unknown[]): string[] {
  const out = new Set<string>();
  for (const v of values) {
    for (const item of asArray(v)) {
      const text = plainText(item);
      for (const part of text.split(',')) {
        const tag = part.trim().toLowerCase();
        if (tag && tag.length <= LIMITS.tag && !/^https?:/.test(tag)) out.add(tag);
      }
    }
  }
  return [...out].slice(0, 12);
}

// ---------------------------------------------------------------------------
// Instructions
// ---------------------------------------------------------------------------

function typesOf(node: Json): string[] {
  return asArray(node['@type'] as string | string[]).filter((t): t is string => typeof t === 'string').map((t) => t.replace(/^.*[/:#]/, ''));
}

function splitInstructionText(text: string): string[] {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length > 1) return lines.map((l) => l.replace(/^(?:step\s*)?\d{1,2}[.):]\s+/i, ''));
  // One long string with inline numbering: "1. Do this. 2. Do that."
  const single = lines[0] ?? '';
  const parts = single.split(/(?:^|\s)(?:step\s*)?\d{1,2}[.)]\s+(?=[A-Z])/).map((p) => p.trim()).filter(Boolean);
  return parts.length >= 2 ? parts : single ? [single] : [];
}

function flattenInstructions(node: unknown, group: string | null, steps: Step[], tips: string[], depth = 0): void {
  if (depth > 10 || node == null) return;
  if (typeof node === 'string') {
    for (const text of splitInstructionText(plainText(node, true))) steps.push({ id: newId(), text, group });
    return;
  }
  if (Array.isArray(node)) {
    for (const n of node) flattenInstructions(n, group, steps, tips, depth + 1);
    return;
  }
  if (typeof node !== 'object') return;
  const o = node as Json;
  const types = typesOf(o);
  if (types.includes('HowToSection')) {
    const name = plainText(o.name) || group;
    flattenInstructions(o.itemListElement ?? o.steps ?? o.step, name, steps, tips, depth + 1);
    return;
  }
  if (types.includes('HowToTip')) {
    const t = plainText(o.text ?? o.name);
    if (t) tips.push(t);
    return;
  }
  if (o.itemListElement && !o.text) {
    flattenInstructions(o.itemListElement, group, steps, tips, depth + 1);
    return;
  }
  const text = plainText(o.text ?? o.description ?? o.name, true);
  if (text) for (const t of splitInstructionText(text)) steps.push({ id: newId(), text: t, group });
  if (o.itemListElement && o.text) flattenInstructions(o.itemListElement, group, steps, tips, depth + 1);
}

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------

type PageMeta = { url: string; canonical: string; siteName: string | null };

function ingredientsFrom(values: unknown): Ingredient[] {
  const lines: string[] = [];
  for (const v of asArray(values)) {
    const text = plainText(v, true);
    for (const line of text.split('\n')) if (line.trim()) lines.push(line.trim().slice(0, LIMITS.ingredientText));
  }
  return lines.slice(0, LIMITS.ingredients).map((line) => ({ id: newId(), group: null, ...parseIngredientLine(line) }));
}

function buildDraft(
  fields: {
    name: unknown; description?: unknown; author?: unknown; yield?: unknown; prep?: unknown; cook?: unknown; total?: unknown;
    ingredients: unknown; instructions: unknown; category?: unknown; cuisine?: unknown; keywords?: unknown; image?: unknown;
  },
  page: PageMeta,
): DraftCandidate {
  const warnings: ImportWarning[] = [];
  const steps: Step[] = [];
  const tips: string[] = [];
  flattenInstructions(fields.instructions, null, steps, tips);
  const ingredients = ingredientsFrom(fields.ingredients);
  const y = parseYield(fields.yield ?? null);
  const time = (v: unknown) => (typeof v === 'string' ? parseIsoDuration(v) ?? (/\d/.test(v) && !/^P/i.test(v) ? parseHumanDuration(v) : null) : null);

  const categories = asArray(fields.category).map((c) => plainText(c)).filter(Boolean);
  const category = categories.map(mapCategory).find(Boolean) ?? 'uncategorized';
  const title = plainText(fields.name).slice(0, LIMITS.title);
  const authors = asArray(fields.author).map(nameOf).filter(Boolean);

  if (!title) warnings.push({ field: 'title', message: 'The page had no recipe title. Please add one.' });
  if (y.warning) warnings.push({ field: 'baseServings', message: y.warning });
  else if (!y.baseServings) warnings.push({ field: 'baseServings', message: 'The page didn’t list servings. Set them to enable scaling.' });
  if (!ingredients.length) warnings.push({ field: 'ingredients', message: 'No ingredients were found on the page.' });
  if (!steps.length) warnings.push({ field: 'steps', message: 'No directions were found on the page.' });
  const review = ingredients.filter((i) => i.needsReview).length;
  if (review) warnings.push({ field: 'ingredients', message: `${review} ingredient line${review === 1 ? '' : 's'} couldn’t be read confidently and won’t scale until reviewed.` });

  const draft: RecipeInput = {
    title,
    description: plainText(fields.description).slice(0, LIMITS.description) || null,
    baseServings: y.baseServings,
    yieldUnit: y.yieldUnit,
    originalYield: y.originalYield,
    prepMinutes: time(fields.prep),
    cookMinutes: time(fields.cook),
    totalMinutes: time(fields.total),
    ingredients,
    steps: steps.slice(0, LIMITS.steps).map((s) => ({ ...s, text: s.text.slice(0, LIMITS.stepText) })),
    category,
    tags: tagsFrom(categories.filter((c) => !mapCategory(c)), fields.cuisine, fields.keywords),
    notes: tips.length ? tips.map((t) => `- ${t}`).join('\n') : null,
    imageUrl: imageFrom(fields.image, page.url),
    favorite: false,
    sourceType: 'url',
    sourceUrl: page.canonical,
    sourceAuthor: authors.join(', ').slice(0, 200) || null,
    sourceName: page.siteName,
  };
  return { draft, warnings };
}

// ---------------------------------------------------------------------------
// JSON-LD
// ---------------------------------------------------------------------------

function parseJsonLoose(text: string): unknown {
  const cleaned = text.replace(/^\s*<!--/, '').replace(/-->\s*$/, '').replace(/^\s*\/\/<!\[CDATA\[/, '').replace(/\/\/\]\]>\s*$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // Unescaped control characters inside strings are a common publishing bug
    try {
      return JSON.parse(cleaned.replace(/[\u0000-\u001f]+/g, ' '));
    } catch {
      return null;
    }
  }
}

function collectRecipes(node: unknown, out: Json[], depth = 0): void {
  if (depth > 12 || node == null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const n of node) collectRecipes(n, out, depth + 1);
    return;
  }
  const o = node as Json;
  if (typesOf(o).some((t) => t.toLowerCase() === 'recipe')) out.push(o);
  for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item', 'hasPart', 'subjectOf', 'about']) {
    if (o[key] && typeof o[key] === 'object') collectRecipes(o[key], out, depth + 1);
  }
}

function scoreRecipe(r: Json): number {
  return (asArray(r.recipeIngredient ?? r.ingredients).length ? 2 : 0) + (r.recipeInstructions ? 2 : 0) + (r.name ? 1 : 0);
}

function extractJsonLd($: CheerioAPI, page: PageMeta): DraftCandidate[] {
  const found: Json[] = [];
  $('script[type="application/ld+json" i]').each((_, el) => {
    const data = parseJsonLoose($(el).text());
    if (data) collectRecipes(data, found);
  });
  const unique = new Map<string, Json>();
  for (const r of found) {
    const key = String(r['@id'] ?? '') || plainText(r.name) || String(unique.size);
    const existing = unique.get(key);
    if (!existing || scoreRecipe(r) > scoreRecipe(existing)) unique.set(key, r);
  }
  const recipes = [...unique.values()].sort((a, b) => scoreRecipe(b) - scoreRecipe(a));
  if (!recipes.length) return [];
  const plausible = recipes.filter((r) => scoreRecipe(r) >= 4);
  const chosen = plausible.length > 1 ? plausible : [recipes[0]!];
  return chosen.map((r) =>
    buildDraft(
      {
        name: r.name ?? r.headline,
        description: r.description,
        author: r.author,
        yield: r.recipeYield ?? r.yield,
        prep: r.prepTime,
        cook: r.cookTime,
        total: r.totalTime,
        ingredients: r.recipeIngredient ?? r.ingredients,
        instructions: r.recipeInstructions,
        category: r.recipeCategory,
        cuisine: r.recipeCuisine,
        keywords: r.keywords,
        image: r.image,
      },
      page,
    ),
  );
}

// ---------------------------------------------------------------------------
// Microdata / RDFa
// ---------------------------------------------------------------------------

function extractMicrodata($: CheerioAPI, page: PageMeta): DraftCandidate[] {
  const scopes = $('[itemscope][itemtype*="schema.org/Recipe" i], [typeof~="Recipe"], [typeof*="schema:Recipe"]').toArray();
  return scopes.map((scopeEl) => {
    const scope = $(scopeEl);
    const attr = scope.is('[itemscope]') ? 'itemprop' : 'property';
    const props = (name: string): Cheerio<Element> =>
      scope.find(`[${attr}~="${name}"], [${attr}~="schema:${name}"]`).filter((_, el) => {
        // Ignore properties that belong to a nested item (e.g. a review)
        const owner = $(el).parent().closest('[itemscope], [typeof]');
        return owner.length === 0 || owner[0] === scopeEl || $(owner[0]!).is('[itemtype*="HowTo" i], [typeof*="HowTo"]');
      });
    const value = (el: Cheerio<AnyNode>): string => {
      const e = el as Cheerio<Element>;
      return e.attr('content') ?? e.attr('datetime') ?? (e.is('img') ? e.attr('src') : undefined) ?? (e.is('a, link') ? e.attr('href') : undefined) ?? plainText(e.html() ?? '', true);
    };
    const first = (name: string) => {
      const el = props(name).first();
      return el.length ? value(el) : undefined;
    };
    const all = (name: string) => props(name).toArray().map((el) => value($(el)));

    const instructionEls = props('recipeInstructions').toArray();
    const instructions: string[] = [];
    for (const el of instructionEls) {
      const $el = $(el);
      const lis = $el.find('li');
      if (lis.length) lis.each((_, li) => void instructions.push(plainText($(li).html() ?? '', true)));
      else {
        const text = $el.find(`[${attr}~="text"]`).first();
        instructions.push(text.length ? value(text) : value($el));
      }
    }
    return buildDraft(
      {
        name: first('name'),
        description: first('description'),
        author: props('author').toArray().map((el) => {
          const n = $(el).find(`[${attr}~="name"]`).first();
          return n.length ? value(n) : value($(el));
        }),
        yield: first('recipeYield') ?? first('yield'),
        prep: first('prepTime'),
        cook: first('cookTime'),
        total: first('totalTime'),
        ingredients: all('recipeIngredient').concat(all('ingredients')),
        instructions,
        category: all('recipeCategory'),
        cuisine: all('recipeCuisine'),
        keywords: first('keywords'),
        image: first('image'),
      },
      page,
    );
  });
}

// ---------------------------------------------------------------------------
// DOM fallback
// ---------------------------------------------------------------------------

function listAfterHeading($: CheerioAPI, re: RegExp): { items: string[]; groups: (string | null)[] } {
  const headings = $('h1, h2, h3, h4, h5, h6, strong, b, p, dt')
    .filter((_, el) => {
      const t = plainText($(el).text());
      return t.length <= 40 && re.test(t);
    })
    .toArray();
  for (const h of headings) {
    // Walk forward through siblings (and the heading's ancestors' siblings) to the next list
    let node: Cheerio<AnyNode> = $(h);
    for (let climb = 0; climb < 3 && node.length; climb++) {
      const list = node.nextAll('ul, ol').first();
      const nested = node.nextAll().find('ul, ol').first();
      const target = list.length ? list : nested;
      if (target.length) {
        const items = target.find('li').toArray().map((li) => plainText($(li).text())).filter((t) => t && t.length <= 500);
        if (items.length >= 2) return { items, groups: items.map(() => null) };
      }
      node = node.parent();
    }
  }
  return { items: [], groups: [] };
}

function extractFromDom($: CheerioAPI, page: PageMeta): DraftCandidate[] {
  const ing = listAfterHeading($, /^ingredients?\s*:?$/i);
  const steps = listAfterHeading($, /^(?:instructions?|directions?|method|steps|preparation)\s*:?$/i);
  if (!ing.items.length || !steps.items.length) return [];
  const title = $('meta[property="og:title"]').attr('content') ?? $('h1').first().text() ?? $('title').text();
  const candidate = buildDraft(
    {
      name: title,
      description: $('meta[name="description"]').attr('content'),
      ingredients: ing.items,
      instructions: steps.items,
      image: $('meta[property="og:image"]').attr('content'),
    },
    page,
  );
  candidate.warnings.unshift({ message: 'This page has no structured recipe data, so ingredients and steps were read from the page layout. Check them carefully.' });
  if (candidate.draft.imageUrl) candidate.warnings.push({ field: 'imageUrl', message: 'The photo is the page’s preview image. Check it shows this recipe.' });
  return [candidate];
}

// ---------------------------------------------------------------------------
// Ingredient groups from common recipe-card plugins (JSON-LD carries no groups)
// ---------------------------------------------------------------------------

function applyPluginGroups($: CheerioAPI, candidate: DraftCandidate): void {
  const groups = $('.wprm-recipe-ingredient-group, .tasty-recipes-ingredients-body h4 + ul, .mv-create-ingredients ul').toArray();
  if (groups.length < 2) return;
  const plan: { name: string | null; count: number }[] = groups.map((g) => {
    const $g = $(g);
    const name = plainText($g.find('.wprm-recipe-group-name').first().text() || $g.prev('h4, h3').first().text()) || null;
    return { name, count: $g.find('li').length || ($g.is('ul') ? $g.children('li').length : 0) };
  });
  const total = plan.reduce((n, g) => n + g.count, 0);
  if (total !== candidate.draft.ingredients.length || !plan.some((g) => g.name)) return;
  let i = 0;
  for (const g of plan) for (let k = 0; k < g.count; k++) candidate.draft.ingredients[i++]!.group = g.name;
}

// ---------------------------------------------------------------------------

export function extractRecipe(html: string, pageUrl: string): ExtractResult {
  const $ = load(html, { xml: false });
  // Never execute anything: we only read text. Drop scripts we don't need to avoid confusion.
  const canonicalHref = $('link[rel="canonical"]').attr('href') ?? $('meta[property="og:url"]').attr('content');
  const canonical = (canonicalHref && absoluteHttpUrl(canonicalHref, pageUrl)) || pageUrl;
  let siteName: string | null = plainText($('meta[property="og:site_name"]').attr('content')) || null;
  if (!siteName) {
    try {
      siteName = new URL(pageUrl).hostname.replace(/^www\./, '');
    } catch {
      siteName = null;
    }
  }
  const page: PageMeta = { url: pageUrl, canonical, siteName: siteName?.slice(0, 200) ?? null };

  const jsonLd = extractJsonLd($, page);
  if (jsonLd.length) {
    if (jsonLd.length === 1) applyPluginGroups($, jsonLd[0]!);
    return { method: 'json-ld', candidates: jsonLd };
  }
  const micro = extractMicrodata($, page).filter((c) => c.draft.ingredients.length || c.draft.steps.length);
  if (micro.length) return { method: 'microdata', candidates: micro };
  const dom = extractFromDom($, page);
  if (dom.length) return { method: 'dom', candidates: dom };
  return null;
}
