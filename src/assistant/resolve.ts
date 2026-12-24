import { normalize, type Entry, type QuickLexicon } from "@/engine/quick";
import { editDistance } from "./prompt";

/**
 * Names to ids for a model reply (docs/ml-state-contract.md, section 4). The model copies the player's
 * words; this finds what they name in the current snapshot:
 *
 * 1. `normalize`, then an exact alias or full name;
 * 2. a trailing 1–3 read as a roman numeral ("glass cannon 2" → Glass Cannon II);
 * 3. a plural: without "s", then without "es" ("bows");
 * 4. a unique prefix ("kha" → Kha'Zix).
 *
 * The order matches the data generator's `resolveName` (scripts/ml/vocab.ts), checked by resolve.test.ts.
 * With no match, the closest names are only **suggested**, never substituted: the model copies phrases
 * like "frontline" or "sett opener" as names, and a fuzzy match must not quietly turn one into a unit.
 * A prefix match is reported as such: the reducer asks before applying one that lands on an augment or a
 * galaxy (apply.ts), since those names are phrases of common words ("frontline" → Frontline Foundation).
 */

export type Resolution =
  /** `byPrefix`: matched only as the start of a longer name ("kha" → Kha'Zix, "frontline" → Frontline Foundation). */
  | { kind: "found"; entry: Entry; byPrefix?: boolean }
  | { kind: "ambiguous"; options: Entry[] }
  | { kind: "unknown"; suggestions: Entry[] };

const ROMAN = ["", "i", "ii", "iii"];

/** "glasscannon2" → "glasscannonii", "x1+" → "xi+"; null without a trailing 1–3. */
export function romanKey(key: string): string | null {
  const m = /^(.*[a-z])([1-3])(\+?)$/.exec(key);
  return m ? `${m[1]}${ROMAN[Number(m[2])]}${m[3]}` : null;
}

const found = (entries: Entry[]): Resolution | null =>
  entries.length === 0 ? null : entries.length === 1 ? { kind: "found", entry: entries[0] } : { kind: "ambiguous", options: unique(entries) };

/** One option per name: an untracked augment's tiers, or the same name from two kinds, read alike. */
const unique = (entries: Entry[]) => entries.filter((e, i) => entries.findIndex((o) => o.id === e.id) === i);

export function resolveName(name: string, lexicon: QuickLexicon): Resolution {
  const key = normalize(name);
  if (!key) return { kind: "unknown", suggestions: [] };
  const exact = found(lexicon.exact(key));
  if (exact) return exact;
  const roman = romanKey(key);
  const byNumeral = roman ? found(lexicon.exact(roman)) : null;
  if (byNumeral) return byNumeral;
  for (const cut of [1, 2]) {
    if (key.length > cut + 1 && key.endsWith(cut === 1 ? "s" : "es")) {
      const plural = found(lexicon.exact(key.slice(0, -cut)));
      if (plural) return plural;
    }
  }
  const prefix = found(lexicon.prefix(key));
  if (prefix) return prefix.kind === "found" ? { ...prefix, byPrefix: true } : prefix;
  return { kind: "unknown", suggestions: suggest(name, lexicon) };
}

/**
 * A name with a number after it that isn't a unit, so the number can't be stars: the number may be part
 * of the name ("glass cannon" + 2 → Glass Cannon II). Tries the digit, then the numeral, exact only.
 */
export function resolveWithNumber(name: string, n: number, lexicon: QuickLexicon): Entry | null {
  const key = normalize(name);
  for (const k of [`${key}${n}`, `${key}${ROMAN[n] ?? ""}`]) {
    const r = found(lexicon.exact(k));
    if (r?.kind === "found") return r.entry;
  }
  return null;
}

const MAX_SUGGESTIONS = 3;
/** Words too common to suggest a name by ("the", "of" and short ones are skipped by length too). */
const COMMON = new Set(["the", "of", "and", "with", "emblem", "item", "orb"]);

/**
 * Close current names for an unknown one: by spelling (one edit for 5–7 letters, two from 8, on the whole
 * key), then by a shared word of 4+ letters ("kraken slayer" → Kraken's Fury). Distinct names only.
 */
export function suggest(name: string, lexicon: QuickLexicon): Entry[] {
  const key = normalize(name);
  const budget = key.length >= 8 ? 2 : key.length >= 5 ? 1 : 0;
  const out: Entry[] = [];
  const add = (e: Entry) => {
    if (out.length < MAX_SUGGESTIONS && !out.some((o) => o.name === e.name)) out.push(e);
  };
  const keys = lexicon.keys();
  if (budget) {
    const close = keys
      .map((k) => ({ ...k, d: editDistance(key, k.key, budget) }))
      .filter((k) => k.d <= budget)
      .sort((a, b) => a.d - b.d || Number(b.alias) - Number(a.alias) || a.entry.name.localeCompare(b.entry.name));
    close.forEach((k) => add(k.entry));
  }
  const words = name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !COMMON.has(w));
  if (words.length) {
    const byWord = keys
      .filter((k) => !k.alias)
      .filter((k) => k.entry.name.toLowerCase().split(/[^a-z0-9]+/).some((w) => words.some((x) => normalize(w) === normalize(x) || normalize(w).replace(/s$/, "") === x)))
      .sort((a, b) => a.entry.name.localeCompare(b.entry.name));
    byWord.forEach((k) => add(k.entry));
  }
  return out;
}
