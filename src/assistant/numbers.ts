import type { StateUpdate } from "./contract";

/**
 * Numbers in a model reply that the player's message doesn't support: shown as amber "check this"
 * chips, never dropped (docs/ml-plan.md, decision log 2026-12-23). Constrained decoding keeps every reply
 * valid, so it can turn "hp 2000" into hp 2, or invent "tear ×19"; this catches some of that.
 *
 * Measured offline before any UI (experiment log 2026-12-23): tuned on synthetic-v2 only, then run on the
 * real sets unchanged: 0 false alarms on synthetic-v2, real and real-2; it caught 4 of 16 and 7 of 28 wrong
 * numbers on the real sets. It can't see a real number put in the wrong field.
 *
 * What counts as support:
 * - any number written in digits anywhere ("h64" → 64, "zyra2" → 2, "4-2" → 4 and 2), or as a word
 *   ("two", "pair", "couple");
 * - for a gold or HP change, also the sum or difference of two such numbers;
 * - for a count, also how many times the name is written ("tear tear" → 2);
 * - for a stage or `at`, "N-M", "stage N round M", or "stage N … neutral(s)" for N-7.
 */

const WORDS: Record<string, number> = Object.fromEntries(
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty"
    .split(" ")
    .map((w, i) => [w, i]),
);
Object.assign(WORDS, { pair: 2, couple: 2, double: 2, triple: 3, thirty: 30, forty: 40, fifty: 50, sixty: 60 });

/** Where a flagged number sits in the reply. */
export type NumberPath =
  | { field: "level" | "gold" | "hp" | "goldChange" | "hpChange" | "stage" }
  | { field: "set" | "add" | "remove" | "craft"; index: number; attr: "count" | "stars" | "at" };

export interface NumberFlag {
  path: NumberPath;
  value: number | string;
  note: string;
}

function numbersIn(text: string): Set<number> {
  const t = text.toLowerCase();
  const out = new Set<number>((t.match(/\d+/g) ?? []).map(Number));
  for (const w of t.match(/[a-z]+/g) ?? []) if (w in WORDS) out.add(WORDS[w]);
  return out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** How many times a name is written out in the message: "tear tear" → 2. */
const repeats = (text: string, name: string) =>
  (text.toLowerCase().match(new RegExp(`(?<![a-z])${escape(name.toLowerCase())}(?![a-z])`, "g")) ?? []).length;

function stageSupported(text: string, stage: string): boolean {
  const t = text.toLowerCase();
  const [s, r] = stage.split("-");
  if (new RegExp(`(?<!\\d)${s}\\s*-\\s*${r}(?!\\d)`).test(t)) return true;
  if (new RegExp(`stage\\s*${s}\\s*,?\\s*round\\s*${r}\\b`).test(t)) return true;
  return r === "7" && new RegExp(`stage\\s*${s}\\b[^.]*neutral`).test(t);
}

export function numberFlags(text: string, update: StateUpdate): NumberFlag[] {
  const nums = numbersIn(text);
  const flags: NumberFlag[] = [];
  const missing = (v: number | string) => `${v} isn't in your message`;
  for (const field of ["level", "gold", "hp"] as const) {
    const v = update[field];
    if (v !== undefined && !nums.has(v)) flags.push({ path: { field }, value: v, note: missing(v) });
  }
  const list = [...nums];
  for (const field of ["goldChange", "hpChange"] as const) {
    const v = update[field];
    if (v === undefined) continue;
    const a = Math.abs(v);
    const ok = nums.has(a) || list.some((x, i) => list.some((y, j) => j > i && (x + y === a || Math.abs(x - y) === a)));
    if (!ok) flags.push({ path: { field }, value: v, note: missing(a) });
  }
  if (update.stage !== undefined && !stageSupported(text, update.stage))
    flags.push({ path: { field: "stage" }, value: update.stage, note: missing(update.stage) });
  for (const field of ["set", "add", "remove", "craft"] as const) {
    update[field]?.forEach((m, index) => {
      if (m.count !== undefined && repeats(text, m.name) !== m.count && !nums.has(m.count))
        flags.push({ path: { field, index, attr: "count" }, value: m.count, note: missing(m.count) });
      if (m.stars !== undefined && !nums.has(m.stars))
        flags.push({ path: { field, index, attr: "stars" }, value: m.stars, note: missing(m.stars) });
      if (m.at !== undefined && !stageSupported(text, m.at))
        flags.push({ path: { field, index, attr: "at" }, value: m.at, note: missing(m.at) });
    });
  }
  return flags;
}
