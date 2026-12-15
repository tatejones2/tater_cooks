import { parseHumanDuration } from './duration';
import { newId } from './ids';
import { type Ingredient, parseIngredientLine } from './ingredient';
import type { DraftCandidate, ImportWarning, RecipeInput, Step } from './schemas';
import { parseYield } from './yield';

/**
 * Deterministic parser for recipes pasted from an AI assistant, a note or an email.
 * Handles Markdown headings, bold labels, numbered/bulleted lists, tables, Unicode fractions
 * and plain text. It never invents data: anything it cannot place is left for review, and the
 * caller keeps the raw text so nothing is lost.
 */

type Section = 'preamble' | 'ingredients' | 'directions' | 'notes' | 'skip' | 'unknown';

type Line =
  | { type: 'blank' }
  | { type: 'heading'; level: number; text: string }
  | { type: 'item'; text: string; ordered: boolean; indent: number }
  | { type: 'table'; cells: string[] }
  | { type: 'text'; text: string };

type Builder = {
  title: string | null;
  titleLevel: number;
  titleInferred: boolean;
  description: string[];
  meta: { yield?: unknown; prep?: number | null; cook?: number | null; total?: number | null };
  ingredients: Ingredient[];
  steps: Step[];
  notes: string[];
  section: Section;
  ingredientGroup: string | null;
  stepGroup: string | null;
  tableHeader: string[] | null;
  pendingStepGroup: boolean;
  sawStructure: boolean;
  looseLines: string[];
};

const CHATTER_RE =
  /^(?:sure|certainly|absolutely|of course|okay|ok|great(?: question)?|perfect|here(?:'|’)s|here is|here are|below is|i(?:'|’)ve|i have|i hope|hope (?:you|this)|enjoy|let me know|would you like|feel free|happy cooking|bon app[ée]tit|if you(?:'d| would)? like|want me to|do you want|need any|have fun)\b/i;
const INGREDIENT_HEADING_RE = /^(?:ingredients?|what you(?:'|’)?ll need|you(?:'|’)?ll need|you will need|shopping list)\b(.*)$/i;
const DIRECTION_HEADING_RE = /^(?:instructions?|directions?|method|steps|preparation|prep(?:aration)? steps|how to make(?: it)?|procedure|cooking instructions)\b(.*)$/i;
const NOTES_HEADING_RE = /^(?:notes?|tips?|chef(?:'|’)?s notes?|cook(?:'|’)?s notes?|variations?|storage|to store|serving suggestions?|to serve|make[- ]ahead|substitutions?|equipment|optional add-?ins?)\b/i;
const SKIP_HEADING_RE = /^(?:nutrition(?:al)?(?: info(?:rmation)?| facts)?|macros|calories)\b/i;
const META_LINE_RE = /^(?:serves|servings?|yield|yields|makes|portions?|feeds|prep(?:aration)?(?: time)?|cook(?:ing)? time|bake time|baking time|total(?: time)?|time|active time|ready in|difficulty|cuisine|course)\s*[:\-–]/i;

function stripInline(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,:;!?]|$)/g, '$1$2')
    .replace(/(^|[\s(])_([^_\s][^_]*?)_(?=[\s).,:;!?]|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Remove decorative emoji and trailing colons from a heading. */
function cleanHeading(text: string): string {
  return stripInline(text)
    .replace(/[\p{Extended_Pictographic}️‍]/gu, '')
    .replace(/^[\s:–—-]+|[\s:–—-]+$/g, '')
    .trim();
}

function classify(raw: string): Line {
  const line = raw.replace(/\t/g, '    ').replace(/[\u00a0\u2009\u202f]/g, ' ').replace(/[\u200B\u200C\uFEFF]/g, '');
  if (!line.trim()) return { type: 'blank' };
  const indent = line.length - line.trimStart().length;
  const t = line.trim();

  let m = /^(#{1,6})\s+(.*?)\s*#*$/.exec(t);
  if (m) return { type: 'heading', level: m[1]!.length, text: cleanHeading(m[2]!) };

  if (/^\|.*\|$/.test(t) || (t.includes('|') && /^\|/.test(t))) {
    if (/^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(t)) return { type: 'blank' };
    const cells = t.replace(/^\||\|$/g, '').split('|').map((c) => stripInline(c));
    return { type: 'table', cells };
  }

  if (/^(?:-{3,}|\*{3,}|_{3,}|={3,})$/.test(t)) return { type: 'blank' };

  // A line that is only bold/underlined text acts as a heading: "**Ingredients**", "__For the sauce:__"
  m = /^(?:\*\*|__)(.+?)(?:\*\*|__)\s*:?\s*$/.exec(t);
  if (m && !/(?:\*\*|__)/.test(m[1]!)) return { type: 'heading', level: 4, text: cleanHeading(m[1]!) };

  m = /^(?:[-*+•·▪◦‣]|\d{1,3}[.)]|\(\d{1,3}\)|step\s*\d{1,3}\s*[:.)-]?)\s+(.*)$/i.exec(t);
  if (m) {
    const ordered = /^(?:\d|\(|step)/i.test(t);
    return { type: 'item', text: stripInline(m[1]!), ordered, indent };
  }
  // "Step 1" on its own line acts as a marker; treat the next line as the step
  if (/^step\s*\d{1,3}\s*[:.)]?$/i.test(t)) return { type: 'blank' };

  const text = stripInline(t);
  // Short line ending in ":" with no sentence before it: a label heading ("For the dressing:")
  if (/:$/.test(text) && text.length <= 60 && !/[.!?]\s/.test(text) && !META_LINE_RE.test(text)) {
    return { type: 'heading', level: 5, text: cleanHeading(text) };
  }
  // A bare section keyword on its own line
  if (text.length <= 40 && (INGREDIENT_HEADING_RE.test(text) || DIRECTION_HEADING_RE.test(text) || NOTES_HEADING_RE.test(text) || SKIP_HEADING_RE.test(text))) {
    const kw = cleanHeading(text);
    if (/^[\p{L}\s'’]+$/u.test(kw) && kw.split(/\s+/).length <= 4) return { type: 'heading', level: 4, text: kw };
  }
  return { type: 'text', text };
}

function newBuilder(): Builder {
  return {
    title: null,
    titleLevel: 2,
    titleInferred: false,
    description: [],
    meta: {},
    ingredients: [],
    steps: [],
    notes: [],
    section: 'preamble',
    ingredientGroup: null,
    stepGroup: null,
    tableHeader: null,
    pendingStepGroup: false,
    sawStructure: false,
    looseLines: [],
  };
}

function parseMeta(b: Builder, text: string): boolean {
  const pieces = text.split(/\s*[|•·]\s*|\s{3,}/).filter(Boolean);
  let matched = false;
  for (const piece of pieces) {
    const m = /^([^:\-–]+?)\s*[:\-–]\s*(.+)$/.exec(piece.trim());
    if (!m) {
      const bare = /^(serves|makes|feeds|yields?)\s+(.+)$/i.exec(piece.trim());
      if (bare && /\d/.test(bare[2]!)) {
        b.meta.yield ??= piece.trim();
        matched = true;
      }
      continue;
    }
    const key = m[1]!.toLowerCase().trim();
    const value = m[2]!.trim();
    if (/^(?:serves|servings?|yields?|makes|portions?|feeds)$/.test(key)) {
      b.meta.yield ??= /^(?:serves|feeds)$/.test(key) ? `${value}` : key.startsWith('make') || key.startsWith('yield') ? value : value;
      matched = true;
    } else if (/^prep/.test(key)) {
      b.meta.prep ??= parseHumanDuration(value);
      matched = true;
    } else if (/^(?:cook|bake|baking)/.test(key)) {
      b.meta.cook ??= parseHumanDuration(value);
      matched = true;
    } else if (/^(?:total|time|ready in)/.test(key)) {
      b.meta.total ??= parseHumanDuration(value);
      matched = true;
    } else if (/^(?:active time|difficulty|cuisine|course)$/.test(key)) {
      matched = true;
    }
  }
  return matched;
}

function isChatter(text: string): boolean {
  return CHATTER_RE.test(text.trim());
}

function inferTitleFromChatter(text: string): string | null {
  const m = /recipe (?:for|of)\s+(?:an?\s+|the\s+|my\s+|some\s+)?(?:(?:delicious|easy|simple|quick|classic|tasty|healthy|homemade)\s+)*(.+?)(?:\s+that\b.*|\s+which\b.*|\s+you\b.*)?[.!:]*$/i.exec(text);
  if (!m) return null;
  const title = m[1]!.replace(/[\p{Extended_Pictographic}️]/gu, '').trim();
  if (!title || title.length > 80) return null;
  return title[0]!.toUpperCase() + title.slice(1);
}

function addIngredient(b: Builder, text: string) {
  const t = text.trim();
  if (!t) return;
  const parsed = parseIngredientLine(t);
  b.ingredients.push({ id: newId(), group: b.ingredientGroup, ...parsed });
}

function addStep(b: Builder, text: string) {
  const t = text.replace(/^step\s*\d+\s*[:.)-]\s*/i, '').trim();
  if (!t) return;
  b.steps.push({ id: newId(), text: t, group: b.stepGroup });
}

function tableRowToIngredient(b: Builder, cells: string[]): string | null {
  const header = b.tableHeader;
  const nonEmpty = cells.filter(Boolean);
  if (!nonEmpty.length) return null;
  if (header) {
    const amountIdx = header.findIndex((h) => /amount|quantity|qty|measure/i.test(h));
    const unitIdx = header.findIndex((h) => /^unit/i.test(h));
    const nameIdx = header.findIndex((h) => /ingredient|item|name/i.test(h));
    const noteIdx = header.findIndex((h) => /note|prep/i.test(h));
    if (nameIdx >= 0) {
      const parts = [amountIdx >= 0 ? cells[amountIdx] : '', unitIdx >= 0 ? cells[unitIdx] : '', cells[nameIdx]].filter(Boolean);
      const note = noteIdx >= 0 ? cells[noteIdx] : '';
      return parts.join(' ') + (note ? `, ${note}` : '');
    }
  }
  return nonEmpty.join(' ');
}

const HEADER_WORDS = /^(?:ingredients?|items?|amount|quantity|qty|measure|unit|notes?|prep(?:aration)?|name|step|instructions?|directions?|details?|info|value|time)$/i;

function finalize(b: Builder, index: number): DraftCandidate {
  const warnings: ImportWarning[] = [];
  const y = parseYield(b.meta.yield ?? null);
  if (y.warning) warnings.push({ field: 'baseServings', message: y.warning });
  else if (!y.baseServings) warnings.push({ field: 'baseServings', message: 'No servings found. Set them to enable scaling.' });

  let title = b.title;
  if (!title) {
    title = '';
    warnings.push({ field: 'title', message: 'No title found. Please add one.' });
  } else if (b.titleInferred) {
    warnings.push({ field: 'title', message: 'Title was inferred from the surrounding text. Check it.' });
  }
  if (!b.ingredients.length) warnings.push({ field: 'ingredients', message: 'No ingredients were recognised.' });
  if (!b.steps.length) warnings.push({ field: 'steps', message: 'No directions were recognised.' });
  const review = b.ingredients.filter((i) => i.needsReview).length;
  if (review) warnings.push({ field: 'ingredients', message: `${review} ingredient line${review === 1 ? '' : 's'} could not be read confidently and won't scale until reviewed.` });
  if (!b.sawStructure && (b.ingredients.length || b.steps.length)) {
    warnings.push({ message: 'No section headings were found, so ingredients and steps were separated by guesswork. Review both lists.' });
  }

  const draft: RecipeInput = {
    title,
    description: b.description.join(' ').trim() || null,
    baseServings: y.baseServings,
    yieldUnit: y.yieldUnit,
    originalYield: y.originalYield,
    prepMinutes: b.meta.prep ?? null,
    cookMinutes: b.meta.cook ?? null,
    totalMinutes: b.meta.total ?? null,
    ingredients: b.ingredients,
    steps: b.steps,
    category: 'uncategorized',
    tags: [],
    notes: b.notes.join('\n').trim() || null,
    imageUrl: null,
    favorite: false,
    sourceType: 'pasted',
    sourceUrl: null,
    sourceAuthor: null,
    sourceName: null,
  };
  void index;
  return { draft, warnings };
}

/** Does a heading at `level` begin a new recipe, i.e. is an ingredients section coming before the next peer heading? */
function upcomingIngredients(lines: Line[], from: number, level: number): boolean {
  for (let j = from + 1; j < lines.length; j++) {
    const l = lines[j]!;
    if (l.type !== 'heading') continue;
    if (INGREDIENT_HEADING_RE.test(l.text)) return true;
    if (DIRECTION_HEADING_RE.test(l.text)) return false;
    if (l.level <= level) return false;
  }
  return false;
}

export function parseRecipeText(input: string): DraftCandidate[] {
  const lines = input.replace(/\r\n?/g, '\n').split('\n').map(classify);
  const recipes: Builder[] = [];
  let b = newBuilder();

  const hasContent = (x: Builder) => x.ingredients.length > 0 || x.steps.length > 0;
  const startNew = () => {
    recipes.push(b);
    b = newBuilder();
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.type === 'blank') {
      b.pendingStepGroup = false;
      continue;
    }

    if (line.type === 'heading') {
      const text = line.text;
      if (!text) continue;
      const ing = INGREDIENT_HEADING_RE.exec(text);
      if (ing) {
        if (b.ingredients.length && b.steps.length) startNew();
        b.section = 'ingredients';
        b.sawStructure = true;
        const suffix = ing[1]!.replace(/^[\s:–—-]*(?:for\s+)?/i, '').replace(/[):]+$/, '').replace(/^\(/, '').trim();
        b.ingredientGroup = suffix ? suffix[0]!.toUpperCase() + suffix.slice(1) : null;
        b.tableHeader = null;
        continue;
      }
      const dir = DIRECTION_HEADING_RE.exec(text);
      if (dir) {
        b.section = 'directions';
        b.sawStructure = true;
        const suffix = dir[1]!.replace(/^[\s:–—-]*(?:for\s+)?/i, '').replace(/[):]+$/, '').replace(/^\(/, '').trim();
        b.stepGroup = suffix ? suffix[0]!.toUpperCase() + suffix.slice(1) : null;
        continue;
      }
      if (NOTES_HEADING_RE.test(text)) {
        b.section = 'notes';
        if (!/^notes?$/i.test(text)) b.notes.push(text + ':');
        continue;
      }
      if (SKIP_HEADING_RE.test(text)) {
        b.section = 'skip';
        continue;
      }
      // A non-keyword heading at the title's level after a complete recipe starts the next recipe.
      if (hasContent(b) && b.title && line.level <= Math.min(b.titleLevel, 3) && upcomingIngredients(lines, i, line.level)) {
        startNew();
      }
      if (b.section === 'ingredients') {
        b.ingredientGroup = text;
        continue;
      }
      if (b.section === 'directions') {
        b.stepGroup = text;
        continue;
      }
      if (b.section === 'notes' || b.section === 'skip') {
        if (line.level <= 3 && !hasContent(b)) {
          // fall through: likely a title after preamble notes
        } else {
          if (b.section === 'notes') b.notes.push(text);
          continue;
        }
      }
      if (isChatter(text)) {
        if (!b.title && !hasContent(b)) {
          const inferred = inferTitleFromChatter(text);
          if (inferred) {
            b.title = inferred;
            b.titleInferred = true;
          }
        }
        continue;
      }
      if ((!b.title || b.titleInferred) && !hasContent(b)) {
        b.title = text;
        b.titleInferred = false;
        b.titleLevel = line.level;
        b.section = 'preamble';
        continue;
      }
      if (!hasContent(b)) {
        // Second heading before any ingredients ("Overview", "Why this works"): treat as description context.
        b.section = 'preamble';
        continue;
      }
      b.section = 'unknown';
      continue;
    }

    if (line.type === 'table') {
      const cells = line.cells;
      const isHeader = cells.every((c) => !c || HEADER_WORDS.test(c));
      if (isHeader) {
        b.tableHeader = cells;
        continue;
      }
      if (b.section === 'ingredients') {
        const text = tableRowToIngredient(b, cells);
        if (text) addIngredient(b, text);
      } else if (b.section === 'directions') {
        addStep(b, cells.filter(Boolean).slice(-1)[0] ?? '');
      } else if (cells.length >= 2) {
        if (!parseMeta(b, `${cells[0]}: ${cells.slice(1).join(' ')}`) && b.section === 'notes') b.notes.push(cells.filter(Boolean).join(' — '));
      }
      continue;
    }

    const text = line.text;
    switch (b.section) {
      case 'preamble':
      case 'unknown': {
        if (parseMeta(b, text) && (META_LINE_RE.test(text) || /^(?:serves|makes|feeds)\s+\d/i.test(text))) continue;
        if (isChatter(text)) {
          if (!b.title && !hasContent(b)) {
            const inferred = inferTitleFromChatter(text);
            if (inferred) {
              b.title = inferred;
              b.titleInferred = true;
            }
          }
          continue;
        }
        if (b.section === 'unknown' && hasContent(b)) {
          b.looseLines.push(text);
          continue;
        }
        if (!b.title && line.type === 'text' && text.length <= 80 && !/[.!?]$/.test(text)) {
          b.title = text.replace(/[\p{Extended_Pictographic}️]/gu, '').trim();
          b.titleLevel = 2;
          continue;
        }
        if (line.type === 'item') {
          b.looseLines.push(text);
          continue;
        }
        b.description.push(text);
        break;
      }
      case 'ingredients': {
        if (line.type === 'text' && isChatter(text)) continue;
        if (line.type === 'text' && META_LINE_RE.test(text) && parseMeta(b, text)) continue;
        addIngredient(b, text);
        break;
      }
      case 'directions': {
        if (line.type === 'text' && isChatter(text)) continue;
        if (line.type === 'item' && line.ordered && line.indent < 2 && /:$/.test(text) && text.length <= 70) {
          // "1. **Make the sauce:**" followed by indented bullets → a section of steps
          const next = lines.slice(i + 1).find((l) => l.type !== 'blank');
          if (next && next.type === 'item' && next.indent >= 2) {
            b.stepGroup = text.replace(/:$/, '').trim();
            b.pendingStepGroup = true;
            continue;
          }
        }
        if (line.type === 'item' && line.indent >= 2 && !b.pendingStepGroup && b.steps.length && !b.stepGroup) {
          // Sub-bullet detail of the previous numbered step
          const prev = b.steps[b.steps.length - 1]!;
          prev.text = `${prev.text.replace(/:$/, ':')} ${text}`.trim();
          continue;
        }
        addStep(b, text);
        break;
      }
      case 'notes': {
        if (isChatter(text)) continue;
        b.notes.push(line.type === 'item' ? `- ${text}` : text);
        break;
      }
      case 'skip':
        break;
    }
  }
  recipes.push(b);

  // Unstructured paste: sort loose lines into ingredients and steps by shape.
  for (const r of recipes) {
    if (!r.sawStructure && !r.ingredients.length && !r.steps.length) {
      const pool = [...r.looseLines, ...r.description];
      r.description = [];
      for (const text of pool) {
        const parsed = parseIngredientLine(text);
        const looksLikeIngredient = !parsed.needsReview && parsed.quantity.kind !== 'unquantified' && text.length <= 90 && !/[.!?]$/.test(text);
        if (looksLikeIngredient && !r.steps.length) addIngredient(r, text);
        else if (text.length > 25 || /[.!?]$/.test(text)) addStep(r, text);
        else if (!r.steps.length) addIngredient(r, text);
        else addStep(r, text);
      }
    } else if (r.looseLines.length) {
      // Lines after the last recognised section that are not chat commentary go to notes.
      r.notes.push(...r.looseLines);
    }
  }

  const meaningful = recipes.filter((r) => r.ingredients.length || r.steps.length || r.title);
  const list = meaningful.length ? meaningful : recipes.slice(0, 1);
  // Single-recipe metadata given once at the top (e.g. "Serves 4" before the first recipe heading)
  return list.map((r, idx) => finalize(r, idx));
}
