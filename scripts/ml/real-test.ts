/**
 * Checks the hand-written real-world test sets (ml-data/real-test/): labels against the
 * contract schema, plus warnings for anything suspicious. See ml-data/real-test/README.md.
 *
 * Usage: npm run ml:check-real                 (every real file that exists)
 *        npm run ml:check-real -- --file path/to/file.jsonl
 */
import { existsSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { z } from "zod";
import { StateUpdateSchema, type Mention, type StateUpdate } from "../../src/assistant/contract";
import { normalize } from "../../src/engine/quick";
import { Deduper } from "./dedupe";
import { DATA_VERSION } from "./generate";
import { loadSnapshot } from "./snapshots";
import type { Kind, Selection, Vocab } from "./vocab";
import { buildVocab } from "./vocab";

const ROOT = resolve(__dirname, "../..");
/**
 * The real-world test sets, by test-set name. Each is scored and reported on its own (Project rules).
 * `real-2` was typed after `real` had been read for error analysis, so it measures fixes without that bias.
 */
export const REAL_TEST_FILES = {
  real: "ml-data/real-test/examples.jsonl",
  "real-2": "ml-data/real-test/batch-2.jsonl",
} as const;
export type RealTestName = keyof typeof REAL_TEST_FILES;
export const REAL_TEST_FILE = REAL_TEST_FILES.real;
/**
 * The game data each real file was typed against (an archive in ml-data/snapshots/), so it is
 * checked, prompted and scored with that set's names even after src/data moves on. Set a new
 * file's pin before typing it; never change a pin once the file has confirmed rows.
 */
export const REAL_TEST_SNAPSHOTS: Record<RealTestName, string> = {
  real: "set18-2026-11-14",
  // Typed in Set 19 terms (docs/ml-plan.md, decision log 2026-12-22). Repinned before any row existed,
  // then again to the archive with galaxies (2026-12-22b), still before any row, and to 2026-12-23
  // (trait names resolve to emblems) while every row was still a draft.
  "real-2": "set19-2026-12-23",
};

/** Names from the archive a real file is pinned to. */
export function realTestVocab(name: RealTestName): Vocab {
  return buildVocab(loadSnapshot(REAL_TEST_SNAPSHOTS[name]));
}

export const RealExampleSchema = z.strictObject({
  id: z.string().regex(/^r\d{4}$/, 'an id like "r0001"'),
  text: z.string().min(1),
  label: z.unknown(),
  status: z.enum(["draft", "confirmed"]),
  note: z.string().min(1).optional(),
});
export type RealExample = z.infer<typeof RealExampleSchema> & { label: StateUpdate };

export interface Issue {
  line: number;
  id: string | null;
  level: "error" | "warning";
  message: string;
}

export interface CheckResult {
  examples: RealExample[];
  issues: Issue[];
}

/** Levels a player is likely to be at on each stage; outside these is suspicious, not impossible. */
const LIKELY_LEVEL: Record<number, [number, number]> = {
  2: [2, 6],
  3: [4, 8],
  4: [5, 9],
  5: [6, 10],
  6: [7, 10],
  7: [7, 10],
};
const LISTS = ["set", "remove", "add", "craft"] as const;
/** A question mark, or a message that opens like a question (rule 21). Test it on lowercased text. */
export const QUESTION = /\?|^\s*(what|which|how|why|when|where|who|should|can|could|would|do|does|is|are)\b/;
const NUMBER =(n: number) => new RegExp(`(?<!\\d)${n}(?!\\d)`);

/** An id's kind and display name, from the whole catalog (the generator's vocab leaves some names out). */
function kindOf(v: Vocab, id: string): { kind: Kind; name: string } {
  const { catalog } = v;
  if (catalog.componentIds.includes(id)) return { kind: "component", name: catalog.componentName(id) };
  const held = catalog.holdable(id);
  if (held) return { kind: "item", name: held.name };
  if (catalog.hasUnit(id)) return { kind: "unit", name: catalog.unit(id).name };
  return { kind: "augment", name: catalog.augmentName(id) };
}

/** What a typed name resolves to: one id, several (ambiguous), or nothing. */
function resolveDetail(v: Vocab, name: string): { id: string } | { ambiguous: string[] } | null {
  const key = normalize(name);
  const exact = v.lexicon.exact(key);
  if (exact.length > 1) return { ambiguous: exact.map((e) => e.name) };
  if (exact.length === 1) return { id: exact[0].id };
  for (const cut of [1, 2]) {
    if (key.length > cut + 1 && key.endsWith(cut === 1 ? "s" : "es")) {
      const found = v.lexicon.exact(key.slice(0, -cut));
      if (found.length === 1) return { id: found[0].id };
    }
  }
  const prefix = v.lexicon.prefix(key);
  if (prefix.length === 1) return { id: prefix[0].id };
  return prefix.length > 1 ? { ambiguous: prefix.map((e) => e.name) } : null;
}

/** Warnings about one valid label, judged against its text. */
function labelWarnings(v: Vocab, text: string, label: StateUpdate): string[] {
  const out: string[] = [];
  const lower = text.toLowerCase();

  for (const key of ["level", "gold", "hp"] as const) {
    const n = label[key];
    if (n !== undefined && !NUMBER(n).test(text)) out.push(`${key} ${n} isn't in the text`);
  }
  if (label.goldChange !== undefined) {
    const n = label.goldChange;
    if (!NUMBER(Math.abs(n)).test(text)) out.push(`goldChange ${n} isn't in the text (fine if it sums several amounts)`);
    if (n > 0 && !/\bsold\b|\bsell|\borb|\bfrom\b/i.test(text)) {
      out.push(`goldChange ${n} is a gain, but the text doesn't sell anything or name a source (rule 16b)`);
    }
    if (n < 0 && !/\b(roll|rolled|rolling|bought|buy|spent|spend|used)\b/i.test(text)) {
      out.push(`goldChange ${n} is a cost, but the text doesn't roll or buy anything (rule 16b)`);
    }
  }
  if (label.hpChange !== undefined && !NUMBER(Math.abs(label.hpChange)).test(text)) {
    out.push(`hpChange ${label.hpChange} isn't in the text`);
  }
  if (label.newGame && !/new game/i.test(text)) out.push(`newGame is set, but the text doesn't say "new game" (rule 26)`);
  if (label.stage) {
    const [s, r] = label.stage.split("-");
    // "stage 3 neutrals" is round 3-7, the stage's neutral round (rule 18).
    const neutrals = r === "7" && new RegExp(`stage\\s*${s}\\s*neutrals?\\b`, "i").test(text);
    if (!text.includes(label.stage) && !neutrals && !new RegExp(`stage\\s*${s}\\s*round\\s*${r}`, "i").test(text)) {
      out.push(`stage ${label.stage} isn't in the text`);
    }
  }
  if (label.next && !/(^|\s)(n|next)(\s|$)|next round/i.test(text)) out.push(`next is set, but the text has no "n", "next" or "next round"`);
  if (label.undo && !/(^|[,.;!]\s*)(u|undo)\s*[.!]?\s*$|undo (the|my) last|undo to the (past|last|previous)/i.test(text)) {
    out.push(`undo is only for "u" / "undo" as a command, or undo of the last entry or round (rule 25)`);
  }

  const stage = label.stage ? Number(label.stage[0]) : null;
  if (label.level !== undefined && stage !== null) {
    const [lo, hi] = LIKELY_LEVEL[stage];
    if (label.level < lo || label.level > hi) out.push(`level ${label.level} is unlikely at ${label.stage}`);
  }

  const seen = new Map<string, string>();
  const ats: string[] = [];
  let augments = 0;
  let units = 0;
  for (const list of LISTS) {
    for (const m of (label[list] ?? []) as Mention[]) {
      const where = `"${m.name}" in ${list}`;
      const r = resolveDetail(v, m.name);
      if (!r) {
        out.push(`${where} doesn't resolve; the app will suggest a match or drop it (fine if typed that way, rule 4)`);
        continue;
      }
      if ("ambiguous" in r) {
        out.push(`${where} could be ${r.ambiguous.slice(0, 4).join(", ")}${r.ambiguous.length > 4 ? "…" : ""}`);
        continue;
      }
      const { kind, name } = kindOf(v, r.id);
      if (seen.has(r.id) && seen.get(r.id) !== list) out.push(`${name} is in both ${seen.get(r.id)} and ${list}`);
      seen.set(r.id, list);
      if (m.stars && kind !== "unit") out.push(`${where} has a star level, but ${name} isn't a unit`);
      if (m.count && kind === "augment") out.push(`${where} has a count, but ${name} is an augment`);
      if (m.count && kind === "unit") out.push(`${where}: a count on a unit is ignored when applied (A5)`);
      if (m.at) {
        if (kind !== "augment") out.push(`${where} has at ${m.at}, but ${name} isn't an augment`);
        else if (!v.pools[m.at as Selection].includes(r.id)) out.push(`${name} isn't offered at ${m.at}: the app skips it (fine if typed that way)`);
        ats.push(m.at);
      }
      if (list === "craft" && kind !== "item") out.push(`${where}: crafting a non-item is a plain add, right only in a quick-bar line`);
      if (kind === "augment" && list !== "remove") augments++;
      if (kind === "unit" && (list === "set" || list === "add")) units++;
    }
  }
  if (new Set(ats).size < ats.length) out.push("two augments share one selection (at)");
  if (augments > 3) out.push(`${augments} augments named; a game has at most 3`);
  if (label.clear?.includes("board") && label.level !== undefined && units > label.level + 2) {
    out.push(`the board has ${units} units at level ${label.level}`);
  }
  if (units > 12) out.push(`${units} units named`);
  if (QUESTION.test(lower) && Object.keys(label).length) out.push("the text asks a question: label only statements outside it (rule 21)");
  return out;
}

/** Errors about a label's names not being copied from the text (rule 1). */
function nameErrors(text: string, label: StateUpdate): string[] {
  const out: string[] = [];
  for (const list of LISTS) {
    for (const m of (label[list] ?? []) as Mention[]) {
      if (text.includes(m.name)) continue;
      const hint = text.toLowerCase().includes(m.name.toLowerCase()) ? " (the case differs; copy it as typed)" : "";
      out.push(`"${m.name}" in ${list} isn't copied from the text${hint}`);
    }
  }
  return out;
}

/**
 * Synthetic texts to warn about, when the generated data is present: the current data version's
 * splits, plus v1's, whose test split stays the synthetic test set.
 */
export function syntheticTexts(dirs = [...new Set(["v1", DATA_VERSION])].map((d) => resolve(ROOT, "ml-data", d))): Deduper | null {
  const files = dirs.flatMap((dir) => ["train.jsonl", "val.jsonl", "test.jsonl"].map((f) => resolve(dir, f))).filter(existsSync);
  if (!files.length) return null;
  const d = new Deduper();
  for (const f of files) {
    for (const line of readFileSync(f, "utf8").split("\n")) if (line) d.add((JSON.parse(line) as { text: string }).text);
  }
  return d;
}

/** Ids and texts of the other real files, which a file must not repeat. */
export interface OtherReal {
  ids: Set<string>;
  texts: Deduper;
}

/** The ids and texts of every real file except `skip` (a path relative to the repo root). */
export function otherRealExamples(skip: string): OtherReal {
  const out: OtherReal = { ids: new Set(), texts: new Deduper() };
  for (const f of Object.values(REAL_TEST_FILES)) {
    const path = resolve(ROOT, f);
    if (resolve(ROOT, skip) === path || !existsSync(path)) continue;
    for (const line of readFileSync(path, "utf8").split("\n")) {
      if (!line.trim()) continue;
      const r = JSON.parse(line) as { id?: string; text?: string };
      if (r.id) out.ids.add(r.id);
      if (r.text) out.texts.add(r.text);
    }
  }
  return out;
}

export function checkRealExamples(
  content: string,
  v: Vocab,
  synthetic: Deduper | null = null,
  other: OtherReal | null = null,
): CheckResult {
  const examples: RealExample[] = [];
  const issues: Issue[] = [];
  const ids = new Set<string>();
  const texts = new Deduper();

  content.split("\n").forEach((raw, i) => {
    const line = i + 1;
    if (!raw.trim()) return;
    const issue = (level: Issue["level"], message: string, id: string | null = null) => issues.push({ line, id, level, message });
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch (e) {
      issue("error", `not valid JSON: ${(e as Error).message}`);
      return;
    }
    const row = RealExampleSchema.safeParse(json);
    const id = (json as { id?: unknown })?.id;
    if (!row.success) {
      issue("error", row.error.issues.map((x) => `${x.path.join(".") || "line"}: ${x.message}`).join("; "), typeof id === "string" ? id : null);
      return;
    }
    const ex = row.data;
    const err = (m: string) => issue("error", m, ex.id);
    const warn = (m: string) => issue("warning", m, ex.id);

    if (ids.has(ex.id)) err(`id ${ex.id} is used twice`);
    if (other?.ids.has(ex.id)) err(`id ${ex.id} is already used in another real file`);
    ids.add(ex.id);
    const otherDup = other?.texts.check(ex.text);
    if (otherDup === "exact") err("the same text is in another real file");
    else if (otherDup === "near") warn("nearly the same text is in another real file");
    const dup = texts.check(ex.text);
    if (dup === "exact") err("the same text is in another example");
    else if (dup === "near") warn("nearly the same text as another example");
    texts.add(ex.text);
    const synth = synthetic?.check(ex.text);
    if (synth) warn(`${synth === "exact" ? "the same text is" : "nearly the same text is"} in the synthetic data`);

    const label = StateUpdateSchema.safeParse(ex.label);
    if (!label.success) {
      err(`label fails the contract schema: ${label.error.issues.map((x) => `${x.path.join(".") || "label"}: ${x.message}`).join("; ")}`);
      return;
    }
    nameErrors(ex.text, label.data).forEach(err);
    labelWarnings(v, ex.text, label.data).forEach(warn);
    examples.push({ ...ex, label: label.data });
  });
  return { examples, issues };
}

function checkFile(file: string, v: Vocab, synthetic: Deduper | null): number {
  console.log(`== ${relative(ROOT, file)}`);
  const { examples, issues } = checkRealExamples(readFileSync(file, "utf8"), v, synthetic, otherRealExamples(relative(ROOT, file)));
  const byLine = new Map<number, Issue[]>();
  for (const x of issues) byLine.set(x.line, [...(byLine.get(x.line) ?? []), x]);
  const lines = readFileSync(file, "utf8").split("\n");
  for (const [line, xs] of byLine) {
    const text = (() => {
      try {
        return JSON.stringify((JSON.parse(lines[line - 1]) as { text?: string }).text ?? "");
      } catch {
        return "";
      }
    })();
    console.log(`line ${line} ${xs[0].id ?? ""} ${text}`);
    for (const x of xs) console.log(`  ${x.level === "error" ? "ERROR" : "warn "} ${x.message}`);
  }
  const errors = issues.filter((x) => x.level === "error").length;
  const confirmed = examples.filter((e) => e.status === "confirmed").length;
  console.log(
    `${examples.length} examples with a schema-valid label (${confirmed} confirmed, ${examples.length - confirmed} draft), ` +
      `${errors} errors, ${issues.length - errors} warnings`,
  );
  return errors;
}

/** The pinned names for a known real file; the current src/data names for any other path. */
function vocabFor(file: string): Vocab {
  const name = (Object.keys(REAL_TEST_FILES) as RealTestName[]).find((k) => resolve(ROOT, REAL_TEST_FILES[k]) === file);
  return name ? realTestVocab(name) : buildVocab();
}

function main() {
  const i = process.argv.indexOf("--file");
  const files =
    i < 0 ? Object.values(REAL_TEST_FILES).map((f) => resolve(ROOT, f)).filter(existsSync) : [resolve(ROOT, process.argv[i + 1])];
  const synthetic = syntheticTexts();
  let errors = 0;
  for (const f of files) {
    const v = vocabFor(f);
    console.log(`(names from ${v.dataId === "current" ? "the current src/data" : `ml-data/snapshots/${v.dataId}`})`);
    errors += checkFile(f, v, synthetic);
  }
  if (errors) process.exit(1);
}

if (require.main === module) main();
