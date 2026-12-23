/**
 * Generates the synthetic training and test sets for the assistant model
 * (docs/ml-plan.md step 3): player-style messages paired with the exact label
 * docs/ml-state-contract.md gives them, validated with the app's own schema.
 *
 * Usage: npm run ml:data [-- --seed 1 --train 20000 --val 1000 --test 2000 --out ml-data]
 * Writes <out>/<DATA_VERSION>/{train,val}.jsonl, manifest.json, stats.json and stats.md.
 *
 * The synthetic test sets are frozen files (FROZEN_TESTS): synthetic-v1 is data v1's Set 18 test
 * split (docs/ml-plan.md 2026-12-20); synthetic-v2 is Set 19's, made once by data v3 (2026-12-22).
 * A data version that owns a test set writes it on its first run (--test, default 2000) and reads
 * it back after; train and val never repeat any frozen test text, exactly or nearly.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { StateUpdateSchema } from "../../src/assistant/contract";
import { Deduper, type DupKind } from "./dedupe";
import { serialize } from "./labels";
import { makeExample, type Example } from "./render";
import { Rng } from "./rng";
import { sampleGame } from "./sample";
import { splitStats, statsMarkdown, type SplitStats } from "./stats";
import { loadSnapshot, snapshotManifest, type GameData } from "./snapshots";
import type { Pool } from "./templates";
import { buildVocab } from "./vocab";

/**
 * Bump when the generator's output changes for the same seed, so old and new sets aren't mixed.
 * A data version is generated from one archived snapshot (below), never from the live src/data,
 * so it can be regenerated exactly after the app's data moves on. Data for a new set is a new
 * version with a new archive.
 */
export const DATA_VERSION = "v3";
/**
 * The game data (an archive in ml-data/snapshots/) each data version is generated from. The
 * generator and the train and val prompt export read names from it, so regenerating or
 * re-exporting a version after src/data moves on gives the same result. A new version gets a new
 * archive first (npm run ml:archive-snapshot).
 */
export const DATA_SNAPSHOTS: Record<string, string> = {
  v1: "set18-2026-11-14",
  v2: "set18-2026-11-14",
  // Set 19, with galaxies (docs/ml-plan.md, decision log 2026-12-22).
  v3: "set19-2026-12-23",
};

/**
 * The frozen synthetic test sets, by name (scripts/ml/eval/testsets.ts scores against them). Each is
 * made once by the data version that owns it, from that version's archive, and never regenerated.
 * synthetic-v1's test split predates the data v2 features; synthetic-v2's uses them (`newerTest`).
 */
export const FROZEN_TESTS = {
  "synthetic-v1": { file: "ml-data/v1/test.jsonl", snapshot: "set18-2026-11-14", madeBy: "v1", newerTest: false },
  "synthetic-v2": { file: "ml-data/v3/test.jsonl", snapshot: "set19-2026-12-23", madeBy: "v3", newerTest: true },
} as const;
export type FrozenTestName = keyof typeof FROZEN_TESTS;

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
export function generate(opts: {
  seed: number;
  train?: number;
  val?: number;
  test?: number;
  exclude?: Deduper;
  /** Defaults to the current data version's archive (DATA_SNAPSHOTS). */
  data?: GameData;
  /** The test split uses the data v2 features too (synthetic-v2). */
  newerTest?: boolean;
  /** The 2026-12-23 contract calls (rule 19 stage, rule 7 pairs): data v3 on. Off reproduces data v2. */
  newerRules?: boolean;
}): Generated {
  const v = buildVocab(opts.data ?? loadSnapshot(DATA_SNAPSHOTS[DATA_VERSION]));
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
      const ex = makeExample(rng, pool, v, sampleGame(rng, v), opts.newerTest, opts.newerRules);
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

/** Adds a frozen test file's texts to `texts`; returns its record for the manifest. */
function addFrozenTexts(file: string, texts: Deduper): { file: string; sha256: string; examples: number } {
  const lines = readFileSync(resolve(ROOT, file), "utf8").split("\n").filter(Boolean);
  for (const line of lines) texts.add((JSON.parse(line) as { text: string }).text);
  return { file, sha256: sha256(file), examples: lines.length };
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
  const pin = DATA_SNAPSHOTS[DATA_VERSION];
  if (!pin) throw new Error(`DATA_VERSION ${DATA_VERSION} has no entry in DATA_SNAPSHOTS`);
  const data = loadSnapshot(pin);
  const archive = snapshotManifest(pin);
  const seed = arg("seed", 1);
  const sizes = { train: arg("train", 20000), val: arg("val", 1000) };
  const dir = resolve(ROOT, arg("out", "ml-data"), DATA_VERSION);
  const started = Date.now();

  // Every frozen test set's texts are kept out of train and val. One this version owns is made
  // first, on its first run, so later runs (which read it back) give the same train and val.
  const exclude = new Deduper();
  const frozen: { name: FrozenTestName; file: string; sha256: string; examples: number; createdNow: boolean }[] = [];
  for (const [name, t] of Object.entries(FROZEN_TESTS) as [FrozenTestName, (typeof FROZEN_TESTS)[FrozenTestName]][]) {
    const path = resolve(ROOT, t.file);
    let createdNow = false;
    if (!existsSync(path)) {
      if (t.madeBy !== DATA_VERSION) throw new Error(`${t.file} (${name}) is missing: restore it first; train and val must not repeat its texts.`);
      if (t.snapshot !== pin) throw new Error(`${name} is pinned to ${t.snapshot}, but data ${DATA_VERSION} is ${pin}`);
      const g = generate({ seed, test: arg("test", 2000), exclude, data, newerTest: t.newerTest, newerRules: true });
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, g.test.map((r) => JSON.stringify(r)).join("\n") + "\n", { flag: "wx" });
      writeFileSync(resolve(dirname(path), "test.stats.md"), statsMarkdown(g.stats));
      createdNow = true;
      console.log(`Wrote ${g.test.length} ${name} test examples to ${t.file} (frozen from now on)`);
    }
    frozen.push({ name, ...addFrozenTexts(t.file, exclude), createdNow });
  }
  // Data v3 is the first version with the 2026-12-23 contract calls.
  const g = generate({ seed, ...sizes, exclude, data, newerRules: true });

  mkdirSync(dir, { recursive: true });
  for (const pool of ["train", "val"] as const) {
    writeFileSync(resolve(dir, `${pool}.jsonl`), g[pool].map((r) => JSON.stringify(r)).join("\n") + "\n");
  }
  const snapshot = data.catalog.snapshot;
  const manifest = {
    dataVersion: DATA_VERSION,
    generator: "scripts/ml/generate.ts",
    command: `npm run ml:data -- --seed ${seed} --train ${sizes.train} --val ${sizes.val}`,
    seed,
    splitSeeds: { train: splitSeed(seed, "train"), val: splitSeed(seed, "val") },
    counts: { train: g.train.length, val: g.val.length },
    frozenTests: frozen,
    attempts: g.attempts,
    removedDuplicates: g.removed,
    snapshot: {
      set: snapshot.set,
      fetchedAt: snapshot.fetchedAt,
      source: snapshot.source,
      sha256: archive.files["snapshot.json"],
      archive: pin,
    },
    aliasesSha256: archive.files["aliases.json"],
    galaxiesSha256: archive.files["galaxies.json"] ?? null,
    augmentPoolsPatch: data.augmentStages[0].patch,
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
