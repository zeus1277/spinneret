import { silkFor } from "./silkExamples";
import type { HelpPage } from "./index";

/** One heading of one Help page: what search looks through. */
export type Section = {
  pageId: string;
  pageTitle: string;
  pageSection: HelpPage["section"];
  heading: string;
  anchor: string;
  /** Extra words for this section, from a `<!-- keywords: a, b -->` line under its heading. */
  keywords: string[];
  /** Property and member names: **bold** and `code` in the section. */
  names: string[];
  /** Names this section defines: list items that start with **name** or `signature` (reference pages). */
  defs: string[];
  text: string;
  lines: string[];
};

export type SearchResult = {
  pageId: string;
  pageTitle: string;
  pageSection: HelpPage["section"];
  heading: string;
  anchor: string;
  score: number;
  snippet: string;
  /** Words to highlight on the page. */
  terms: string[];
};

/** Heading text → the id used for scrolling to it. */
export function slug(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Groups of words that mean the same thing to someone searching. */
const SYNONYMS: string[][] = [
  ["pause", "paused", "freeze", "processmode", "whenpaused", "pausable", "unpause"],
  ["restart", "reload", "reloadscene", "retry", "respawn", "reset"],
  ["save", "savedata", "load", "persist", "progress", "store"],
  ["score", "points", "highscore", "best"],
  ["jump", "jumping", "hop"],
  ["camera", "camera2d", "camera3d", "view", "follow"],
  ["enemy", "enemies", "monster", "foe"],
  ["shoot", "shooting", "bullet", "bullets", "projectile", "fire", "gun"],
  ["health", "hp", "lives", "damage", "hurt", "hit"],
  ["music", "song", "soundtrack"],
  ["sound", "sounds", "audio", "sfx", "audioplayer"],
  ["move", "movement", "walk", "velocity", "moveandslide"],
  ["menu", "menus", "title", "button"],
  ["level", "levels", "scene", "scenes", "changescene", "stage"],
  ["spawn", "instantiate", "create"],
  ["animation", "animations", "animate", "animationplayer", "animationtree", "animatedsprite2d"],
  ["timer", "delay", "cooldown", "wait", "countdown"],
  ["random", "randomly", "chance"],
  ["collision", "collide", "collisions", "physics", "body"],
  ["platform", "platforms", "staticbody2d"],
  ["mouse", "click", "pointer", "cursor"],
  ["gamepad", "controller", "joystick"],
  ["particle", "particles", "sparks", "effect", "explosion", "dust", "particles2d"],
  ["tile", "tiles", "tilemap", "tileset", "tilemaplayer"],
  ["ui", "hud", "label", "interface"],
  ["die", "death", "dead", "gameover"],
  ["key", "keys", "keyboard", "input", "action", "actions"],
  ["coin", "coins", "collect", "collectible", "pickup"],
  ["text", "label", "dialogue", "dialog"],
];

const word = (s: string) => s.toLowerCase().match(/[a-z0-9_]+/g) ?? [];

/** Crude stemming so "pausing", "paused" and "pauses" find "pause". */
function stem(w: string): string {
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("es")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s")) return w.slice(0, -1);
  return w;
}
const same = (a: string, b: string) => a === b || stem(a) === stem(b) || stem(a) === b || a === stem(b) || (stem(a).length > 3 && b.startsWith(stem(a)) && b.length - stem(a).length <= 3);

export function indexSections(pages: HelpPage[]): Section[] {
  const out: Section[] = [];
  for (const p of pages) {
    let cur: Section | null = null;
    let inCode = false;
    const start = (heading: string) => {
      cur = { pageId: p.id, pageTitle: p.title, pageSection: p.section, heading, anchor: slug(heading), keywords: [], names: [], defs: [], text: "", lines: [] };
      out.push(cur);
    };
    // Each TypeScript example's Silk version is searched too.
    const body = p.body.replace(/```ts\n([\s\S]*?)```/g, (all, code: string) => {
      const silk = silkFor(code);
      return silk ? `${all}\n\`\`\`silk\n${silk}\`\`\`` : all;
    });
    for (const line of body.split("\n")) {
      if (/^```/.test(line)) inCode = !inCode;
      const h = !inCode && line.match(/^#{1,4}\s+(.+)$/);
      if (h) {
        start(h[1].trim());
        continue;
      }
      if (!cur) start(p.title);
      const sec = cur!;
      const kw = line.match(/^<!--\s*keywords:\s*(.*?)\s*-->$/);
      if (kw) {
        sec.keywords.push(...kw[1].split(",").map((k) => k.trim().toLowerCase()).filter(Boolean));
        continue;
      }
      for (const m of line.matchAll(/\*\*([^*]+)\*\*|`([^`]+)`/g)) sec.names.push((m[1] ?? m[2]).toLowerCase());
      const def = !inCode && line.match(/^\s*-\s+(?:\*\*([^*]+)\*\*|`([^`]+)`)/);
      if (def) sec.defs.push((def[1] ?? def[2]).toLowerCase());
      if (inCode) for (const m of line.matchAll(/\b(?:Game|Input|SaveData)\.(\w+)/g)) sec.names.push(m[0].toLowerCase());
      sec.text += line + "\n";
      if (line.trim() && !/^```/.test(line)) sec.lines.push(line);
    }
  }
  return out;
}

/** The word itself (weight 1) plus words that mean the same (weight 0.6). */
function expand(term: string): { w: string; weight: number }[] {
  const out = [{ w: term, weight: 1 }];
  for (const group of SYNONYMS) if (group.some((g) => same(term, g))) for (const g of group) if (g !== term) out.push({ w: g, weight: 0.6 });
  return out;
}

function scoreTerm(sec: Section, term: string): { score: number; hit: string | null } {
  let best = 0;
  let hit: string | null = null;
  const headWords = word(sec.heading);
  const isRecipe = sec.pageSection === "How do I…" && /^how do i/i.test(sec.heading);
  for (const { w, weight } of expand(term)) {
    let s = 0;
    if (headWords.some((h) => same(w, h))) s = Math.max(s, isRecipe ? 60 : 40);
    if (sec.keywords.some((k) => word(k).some((x) => same(w, x)))) s = Math.max(s, 35);
    if (sec.names.some((n) => word(n).some((x) => same(w, x)))) s = Math.max(s, 25);
    const textWords = word(sec.text);
    const count = textWords.filter((x) => same(w, x)).length;
    if (count) s = Math.max(s, Math.min(15, 3 + count * 2));
    // A bonus for being on a page about it, but only for sections that matched themselves.
    if (s > 0 && word(sec.pageTitle).some((x) => same(w, x))) s += 5;
    // Asking for an exact API name (isActionJustPressed, processMode) should land on its reference entry.
    if ((sec.pageSection === "Nodes" || sec.pageSection === "Scripting API") && weight === 1 && sec.defs.some((n) => same(w, word(n.replace(/^(game|input|savedata|signal)\./, ""))[0] ?? ""))) s += 40;
    if (s * weight > best) {
      best = s * weight;
      hit = w;
    }
  }
  return { score: best, hit };
}

/** Sections matching every word of the query, best first. */
export function searchSections(index: Section[], query: string): SearchResult[] {
  const terms = word(query);
  if (!terms.length) return [];
  const results: SearchResult[] = [];
  for (const sec of index) {
    let total = 0;
    const hits: string[] = [];
    let ok = true;
    for (const t of terms) {
      const { score, hit } = scoreTerm(sec, t);
      if (!score) {
        ok = false;
        break;
      }
      total += score;
      if (hit) hits.push(hit);
    }
    if (!ok) continue;
    if (sec.pageSection === "How do I…") total += 10;
    results.push({
      pageId: sec.pageId,
      pageTitle: sec.pageTitle,
      pageSection: sec.pageSection,
      heading: sec.heading,
      anchor: sec.anchor,
      score: total,
      snippet: snippetFor(sec, [...terms, ...hits]),
      terms: [...new Set([...terms, ...hits])],
    });
  }
  return results.sort((a, b) => b.score - a.score || a.pageTitle.localeCompare(b.pageTitle));
}

function snippetFor(sec: Section, terms: string[]): string {
  const clean = (l: string) => l.replace(/[#*`>]/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/^\s*-\s*/, "").trim();
  const line = sec.lines.find((l) => word(l).some((w) => terms.some((t) => same(t, w)))) ?? sec.lines[0] ?? "";
  const c = clean(line);
  return c.length > 150 ? c.slice(0, 147) + "…" : c;
}

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      // swapped letters count as one mistake
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/** "Did you mean …?": the query with misspelled words swapped for the closest word Help knows, or null. */
export function suggest(index: Section[], query: string): string | null {
  const terms = word(query);
  if (!terms.length || searchSections(index, query).length) return null;
  const vocab = new Map<string, number>();
  for (const s of index) for (const w of word(s.heading + " " + s.keywords.join(" ") + " " + s.text)) if (w.length > 2) vocab.set(w, (vocab.get(w) ?? 0) + 1);
  for (const g of SYNONYMS) for (const w of g) vocab.set(w, (vocab.get(w) ?? 0) + 1);
  let changed = false;
  const fixed = terms.map((t) => {
    if (index.some((s) => scoreTerm(s, t).score > 0)) return t;
    let best: string | null = null;
    let bestD = t.length <= 4 ? 1 : 2;
    let bestN = 0;
    for (const [w, n] of vocab) {
      const dist = distance(t, w);
      if (dist < bestD || (dist === bestD && best && n > bestN) || (dist <= bestD && !best)) {
        if (dist > bestD) continue;
        best = w;
        bestD = dist;
        bestN = n;
      }
    }
    if (best) changed = true;
    return best ?? t;
  });
  if (!changed) return null;
  const q = fixed.join(" ");
  return searchSections(index, q).length ? q : null;
}
