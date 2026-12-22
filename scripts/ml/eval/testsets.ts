/**
 * The test sets the eval harness scores against (docs/ml-plan.md step 4): the synthetic test
 * split, and the confirmed rows of each hand-written real-world file. They are always reported
 * apart (Project rules).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { StateUpdate } from "../../../src/assistant/contract";
import { REAL_TEST_FILES, checkRealExamples, type RealTestName } from "../real-test";
import { buildVocab } from "../vocab";

export const ROOT = resolve(__dirname, "../../..");

export interface TestExample {
  id: string;
  text: string;
  label: StateUpdate;
  /** Generator metadata, synthetic rows only. */
  meta?: { mode?: string; scenario?: string };
}

export interface TestSet {
  /** "synthetic-v1", "real" or "real-2". */
  name: string;
  /** Of the file the examples were read from, so predictions for another version can't be scored against it. */
  sha256: string;
  examples: TestExample[];
}

export type TestSetKey = "synthetic" | RealTestName;
export const REAL_TEST_SETS = Object.keys(REAL_TEST_FILES) as RealTestName[];

/**
 * The synthetic test set stays data v1's test split, frozen (docs/ml-plan.md, 2026-11-24 and
 * 2026-12-20), so every fine-tune is compared on the same held-out phrasings. Later data versions
 * add only train and val splits.
 */
export const SYNTHETIC_TEST_VERSION = "v1";
export const SYNTHETIC_TEST_NAME = `synthetic-${SYNTHETIC_TEST_VERSION}`;

export const sha256 = (content: string) => createHash("sha256").update(content).digest("hex");

export function syntheticTestFile(): string {
  return resolve(ROOT, "ml-data", SYNTHETIC_TEST_VERSION, "test.jsonl");
}

export function loadTestSet(key: TestSetKey): TestSet {
  if (key === "synthetic") {
    const content = readFileSync(syntheticTestFile(), "utf8");
    const examples = content
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const r = JSON.parse(line) as TestExample;
        return { id: r.id, text: r.text, label: r.label, meta: r.meta };
      });
    return { name: SYNTHETIC_TEST_NAME, sha256: sha256(content), examples };
  }
  const file = REAL_TEST_FILES[key];
  const content = readFileSync(resolve(ROOT, file), "utf8");
  const { examples, issues } = checkRealExamples(content, buildVocab());
  const errors = issues.filter((i) => i.level === "error");
  if (errors.length) throw new Error(`${file} has ${errors.length} errors; run npm run ml:check-real`);
  // Only confirmed examples count (Project rules).
  const confirmed = examples.filter((e) => e.status === "confirmed").map(({ id, text, label }) => ({ id, text, label }));
  return { name: key, sha256: sha256(content), examples: confirmed };
}

/** Real test sets whose file exists and has at least one confirmed example. */
export function availableRealTestSets(): RealTestName[] {
  return REAL_TEST_SETS.filter((k) => existsSync(resolve(ROOT, REAL_TEST_FILES[k])) && loadTestSet(k).examples.length > 0);
}
