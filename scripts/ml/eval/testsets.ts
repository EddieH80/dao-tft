/**
 * The test sets the eval harness scores against (docs/ml-plan.md step 4): the synthetic test
 * split, and the confirmed rows of each hand-written real-world file. They are always reported
 * apart (Project rules).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { StateUpdate } from "../../../src/assistant/contract";
import { REAL_TEST_FILES, REAL_TEST_SNAPSHOTS, checkRealExamples, type RealTestName } from "../real-test";
import { FROZEN_TESTS, type FrozenTestName } from "../generate";
import { loadSnapshot, snapshotManifest } from "../snapshots";
import { buildVocab, type Vocab } from "../vocab";

export const ROOT = resolve(__dirname, "../../..");

export interface TestExample {
  id: string;
  text: string;
  label: StateUpdate;
  /** Generator metadata, synthetic rows only. */
  meta?: { mode?: string; scenario?: string };
}

export interface TestSet {
  /** "synthetic-v1", "synthetic-v2", "real" or "real-2". */
  name: string;
  /** Of the file the examples were read from, so predictions for another version can't be scored against it. */
  sha256: string;
  /** The archived game data it was made with (ml-data/snapshots/); prompts, baselines and categories use its names. */
  snapshot: string;
  examples: TestExample[];
}

/** The synthetic test sets: "synthetic" is synthetic-v1 (Set 18), "synthetic-2" is synthetic-v2 (Set 19). */
export const SYNTHETIC_KEYS = { synthetic: "synthetic-v1", "synthetic-2": "synthetic-v2" } as const satisfies Record<
  string,
  FrozenTestName
>;
export type SyntheticKey = keyof typeof SYNTHETIC_KEYS;
export type TestSetKey = SyntheticKey | RealTestName;
export const REAL_TEST_SETS = Object.keys(REAL_TEST_FILES) as RealTestName[];
export const SYNTHETIC_TEST_SETS = Object.keys(SYNTHETIC_KEYS) as SyntheticKey[];
export const isSynthetic = (key: TestSetKey): key is SyntheticKey => key in SYNTHETIC_KEYS;

/**
 * synthetic-v1 stays data v1's test split, frozen (docs/ml-plan.md, 2026-11-24 and 2026-12-20), so
 * every Set 18 fine-tune is compared on the same held-out phrasings. synthetic-v2 is Set 19's, made
 * once by data v3 (2026-12-22). Both files are listed in FROZEN_TESTS (generate.ts).
 */
export const SYNTHETIC_TEST_VERSION = "v1";
export const SYNTHETIC_TEST_NAME = `synthetic-${SYNTHETIC_TEST_VERSION}`;
/** The game data data v1 was generated from (its manifest's snapshot sha256 matches this archive's). */
export const SYNTHETIC_TEST_SNAPSHOT = FROZEN_TESTS["synthetic-v1"].snapshot;

/** The archive a test set is pinned to. */
export function testSetSnapshot(key: TestSetKey): string {
  return isSynthetic(key) ? FROZEN_TESTS[SYNTHETIC_KEYS[key]].snapshot : REAL_TEST_SNAPSHOTS[key];
}

/** Names from the archive a test set is pinned to, never the current src/data. */
export function testSetVocab(key: TestSetKey): Vocab {
  return buildVocab(loadSnapshot(testSetSnapshot(key)));
}

/** Which data a file was made with, for its header. */
export function snapshotInfo(id: string): { id: string; set: number; fetchedAt: string; snapshotSha256: string } {
  const m = snapshotManifest(id);
  return { id, set: m.set, fetchedAt: m.fetchedAt, snapshotSha256: m.files["snapshot.json"] };
}

export const sha256 = (content: string) => createHash("sha256").update(content).digest("hex");

export function syntheticTestFile(key: SyntheticKey = "synthetic"): string {
  return resolve(ROOT, FROZEN_TESTS[SYNTHETIC_KEYS[key]].file);
}

export function loadTestSet(key: TestSetKey): TestSet {
  if (isSynthetic(key)) {
    const content = readFileSync(syntheticTestFile(key), "utf8");
    const examples = content
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const r = JSON.parse(line) as TestExample;
        return { id: r.id, text: r.text, label: r.label, meta: r.meta };
      });
    return { name: SYNTHETIC_KEYS[key], sha256: sha256(content), snapshot: testSetSnapshot(key), examples };
  }
  const file = REAL_TEST_FILES[key];
  const content = readFileSync(resolve(ROOT, file), "utf8");
  const { examples, issues } = checkRealExamples(content, testSetVocab(key));
  const errors = issues.filter((i) => i.level === "error");
  if (errors.length) throw new Error(`${file} has ${errors.length} errors; run npm run ml:check-real`);
  // Only confirmed examples count (Project rules).
  const confirmed = examples.filter((e) => e.status === "confirmed").map(({ id, text, label }) => ({ id, text, label }));
  return { name: key, sha256: sha256(content), snapshot: REAL_TEST_SNAPSHOTS[key], examples: confirmed };
}

/** Synthetic test sets whose frozen file exists (synthetic-v2 appears once data v3 is generated). */
export function availableSyntheticTestSets(): SyntheticKey[] {
  return SYNTHETIC_TEST_SETS.filter((k) => existsSync(syntheticTestFile(k)));
}

/** Real test sets whose file exists and has at least one confirmed example. */
export function availableRealTestSets(): RealTestName[] {
  return REAL_TEST_SETS.filter((k) => existsSync(resolve(ROOT, REAL_TEST_FILES[k])) && loadTestSet(k).examples.length > 0);
}
