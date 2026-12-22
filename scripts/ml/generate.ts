/**
 * Generates the synthetic training and test sets for the assistant model
 * (docs/ml-plan.md step 3): player-style messages paired with the exact label
 * docs/ml-state-contract.md gives them, validated with the app's own schema.
 *
 * Usage: npm run ml:data [-- --seed 1 --train 20000 --val 1000 --out ml-data]
 * Writes <out>/<DATA_VERSION>/{train,val}.jsonl, manifest.json, stats.json and stats.md.
 *
 * The synthetic test set is data v1's test split, frozen (ml-data/v1/test.jsonl, docs/ml-plan.md
 * 2026-12-20). From data v2 on, the generator makes train and val only, and never repeats a test
 * text, exactly or nearly. It needs the v1 test file to be present.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { StateUpdateSchema } from "../../src/assistant/contract";
import { augmentStages, catalog, patch } from "../../src/data";
import { Deduper, type DupKind } from "./dedupe";
import { serialize } from "./labels";
import { makeExample, type Example } from "./render";
import { Rng } from "./rng";
import { sampleGame } from "./sample";
import { splitStats, statsMarkdown, type SplitStats } from "./stats";
import { currentMatchesSnapshot } from "./snapshots";
import type { Pool } from "./templates";
import { buildVocab } from "./vocab";

/**
 * Bump when the generator's output changes for the same seed, so old and new sets aren't mixed.
 * Also bump it when src/data changes (a refresh or a new set): a data version is tied to one
 * snapshot, below.
 */
export const DATA_VERSION = "v2";
/**
 * The game data (an archive in ml-data/snapshots/) each data version was generated from. Train
 * and val prompts read names from it, so re-exporting an old version after src/data moves on still
 * matches its messages. A new version gets a new archive first (npm run ml:archive-snapshot).
 */
export const DATA_SNAPSHOTS: Record<string, string> = {
  v1: "set18-2026-11-14",
  v2: "set18-2026-11-14",
};
/** The frozen synthetic test split (scripts/ml/eval/testsets.ts reads the same file). */
const FROZEN_TEST = "ml-data/v1/test.jsonl";

const ROOT = resolve(__dirname, "../..");

export interface Record_ extends Example {
  id: string;
  /** The training target: the label as compact JSON in contract key order. */
  target: string;
}

export interface Generated {
  train: Record_[];
  val: Record_[];
  test: Record_[];
  removed: Record<Pool, Record<DupKind | "acrossSplits", number>>;
  attempts: Record<Pool, number>;
  stats: Partial<Record<Pool, SplitStats>>;
}

/** Each split has its own random stream, so changing one size never changes another split. */
export const splitSeed = (seed: number, pool: Pool) =>
  pool === "train"
    ? seed
    : pool === "test"
      ? Math.imul(seed ^ 0x5bd1e995, 2654435761) >>> 0
      : Math.imul(seed ^ 0x27d4eb2f, 2246822519) >>> 0;

const POOLS = ["train", "val", "test"] as const;

/**
 * Generates the requested splits, in the order train, val, test. A later split never repeats an
 * earlier split's text, and no split repeats a text in `exclude` (the frozen test set).
 */
export function generate(opts: { seed: number; train?: number; val?: number; test?: number; exclude?: Deduper }): Generated {
  const v = buildVocab();
  const zero = () => ({ exact: 0, near: 0, acrossSplits: 0 });
  const kept: Record<Pool, Deduper> = { train: new Deduper(), val: new Deduper(), test: new Deduper() };
  const removed: Generated["removed"] = { train: zero(), val: zero(), test: zero() };
  const attempts: Generated["attempts"] = { train: 0, val: 0, test: 0 };
  const out: Record<Pool, Record_[]> = { train: [], val: [], test: [] };

  for (const [i, pool] of POOLS.entries()) {
    const target = opts[pool] ?? 0;
    if (!target) continue;
    const rng = new Rng(splitSeed(opts.seed, pool));
    const earlier = POOLS.slice(0, i).map((p) => kept[p]);
    const limit = target * 50;
    while (out[pool].length < target) {
      if (++attempts[pool] > limit) throw new Error(`Only ${out[pool].length} distinct ${pool} examples in ${limit} tries`);
      const ex = makeExample(rng, pool, v, sampleGame(rng, v));
      const parsed = StateUpdateSchema.safeParse(ex.label);
      if (!parsed.success) {
        throw new Error(`Invalid label for "${ex.text}": ${JSON.stringify(ex.label)}\n${parsed.error.message}`);
      }
      // The schema trims names, so an untrimmed one would train a form the app never sees.
      if (serialize(parsed.data) !== serialize(ex.label)) {
        throw new Error(`Label for "${ex.text}" changes under the schema: ${JSON.stringify(ex.label)}`);
      }
      // No split repeats an earlier split's text or the frozen test set's, exactly or nearly.
      if (earlier.some((d) => d.check(ex.text)) || opts.exclude?.check(ex.text)) {
        removed[pool].acrossSplits++;
        continue;
      }
      const dup = kept[pool].check(ex.text);
      if (dup) {
        removed[pool][dup]++;
        continue;
      }
      kept[pool].add(ex.text);
      const n = String(out[pool].length + 1).padStart(6, "0");
      out[pool].push({ id: `${pool}-${n}`, ...ex, target: serialize(ex.label) });
    }
  }
  const stats: Generated["stats"] = {};
  for (const pool of POOLS) if (out[pool].length) stats[pool] = splitStats(out[pool], v);
  return { ...out, removed, attempts, stats };
}

/** The frozen test split's texts, to keep out of every generated split. */
export function frozenTestTexts(): { texts: Deduper; sha256: string; count: number } {
  const path = resolve(ROOT, FROZEN_TEST);
  if (!existsSync(path)) throw new Error(`${FROZEN_TEST} is missing: data v2 must not repeat its texts. Restore it first.`);
  const texts = new Deduper();
  const lines = readFileSync(path, "utf8").split("\n").filter(Boolean);
  for (const line of lines) texts.add((JSON.parse(line) as { text: string }).text);
  return { texts, sha256: sha256(FROZEN_TEST), count: lines.length };
}

const sha256 = (path: string) => createHash("sha256").update(readFileSync(resolve(ROOT, path))).digest("hex");

function git(args: string[]): string {
  try {
    return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

function arg(name: string, fallback: number): number;
function arg(name: string, fallback: string): string;
function arg(name: string, fallback: number | string) {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const value = process.argv[i + 1];
  if (typeof fallback === "number") {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) throw new Error(`--${name} needs a whole number`);
    return n;
  }
  return value;
}

function main() {
  // The generator reads the live src/data; refuse to write a version from data it isn't tied to.
  const pin = DATA_SNAPSHOTS[DATA_VERSION];
  if (!pin) throw new Error(`DATA_VERSION ${DATA_VERSION} has no entry in DATA_SNAPSHOTS`);
  if (!currentMatchesSnapshot(pin)) {
    throw new Error(
      `src/data no longer matches ${pin}, which data ${DATA_VERSION} is tied to. Archive the current data ` +
        `(npm run ml:archive-snapshot -- --id <id>), bump DATA_VERSION, and add it to DATA_SNAPSHOTS.`,
    );
  }
  const seed = arg("seed", 1);
  const sizes = { train: arg("train", 20000), val: arg("val", 1000) };
  const dir = resolve(ROOT, arg("out", "ml-data"), DATA_VERSION);
  const started = Date.now();
  const frozen = frozenTestTexts();
  const g = generate({ seed, ...sizes, exclude: frozen.texts });

  mkdirSync(dir, { recursive: true });
  for (const pool of ["train", "val"] as const) {
    writeFileSync(resolve(dir, `${pool}.jsonl`), g[pool].map((r) => JSON.stringify(r)).join("\n") + "\n");
  }
  const snapshot = catalog.snapshot;
  const manifest = {
    dataVersion: DATA_VERSION,
    generator: "scripts/ml/generate.ts",
    command: `npm run ml:data -- --seed ${seed} --train ${sizes.train} --val ${sizes.val}`,
    seed,
    splitSeeds: { train: splitSeed(seed, "train"), val: splitSeed(seed, "val") },
    counts: { train: g.train.length, val: g.val.length },
    frozenTest: { file: FROZEN_TEST, sha256: frozen.sha256, examples: frozen.count },
    attempts: g.attempts,
    removedDuplicates: g.removed,
    snapshot: {
      set: snapshot.set,
      fetchedAt: snapshot.fetchedAt,
      source: snapshot.source,
      sha256: sha256("src/data/snapshot.json"),
    },
    aliasesSha256: sha256("src/data/aliases.json"),
    augmentPoolsPatch: augmentStages[0].patch,
    compsPatch: patch,
    contract: {
      doc: "docs/ml-state-contract.md",
      docSha256: sha256("docs/ml-state-contract.md"),
      schemaSha256: sha256("src/assistant/contract.ts"),
    },
    git: { commit: git(["rev-parse", "HEAD"]), dirty: git(["status", "--porcelain"]) !== "" },
    createdAt: new Date().toISOString(),
  };
  writeFileSync(resolve(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  writeFileSync(resolve(dir, "stats.json"), JSON.stringify(g.stats, null, 2) + "\n");
  writeFileSync(resolve(dir, "stats.md"), statsMarkdown(g.stats));

  console.log(
    `Wrote ${g.train.length} train and ${g.val.length} val examples to ${dir} in ${((Date.now() - started) / 1000).toFixed(1)}s`,
  );
  console.log(`Duplicates removed: ${JSON.stringify(g.removed)}`);
}

if (require.main === module) main();
