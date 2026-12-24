/**
 * Turns a model's predictions file into the app path's (routed.ts): command-only lines and invalid replies
 * go to the quick bar. Recorded runs have no per-message time, so no timeout applies here; the dev eval
 * page (`/dev/eval`) applies it with the times it measures.
 *
 * Usage: npm run ml:route -- ml-data/predictions/<system>.<testSet>.jsonl
 * Writes ml-data/predictions/<system>-routed.<testSet>.jsonl, ready for npm run ml:score.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { formatPredictions, gitInfo, parsePredictions, type Predictions } from "./predictions";
import { countSources, routedOutput, sourcesNote } from "./routed";
import { REAL_TEST_SETS, ROOT, SYNTHETIC_KEYS, loadTestSet, testSetVocab, type TestSetKey } from "./testsets";

/** The loader's key for a test-set name ("synthetic-v2" → "synthetic-2"). */
export function testSetKey(name: string): TestSetKey {
  const synthetic = Object.entries(SYNTHETIC_KEYS).find(([, v]) => v === name);
  if (synthetic) return synthetic[0] as TestSetKey;
  if ((REAL_TEST_SETS as string[]).includes(name)) return name as TestSetKey;
  throw new Error(`Unknown test set ${name}`);
}

export function routePredictions(p: Predictions): Predictions {
  const key = testSetKey(p.header.testSet);
  const testSet = loadTestSet(key);
  if (testSet.sha256 !== p.header.testSetSha256) throw new Error(`${p.header.testSet} changed since these predictions were made`);
  // The names the test set was made with, as the quickbar baseline uses.
  const lexicon = testSetVocab(key).lexicon;
  const outputs = new Map(p.rows.map((r) => [r.id, r.output]));
  const routed = testSet.examples.map((ex) => {
    const out = outputs.get(ex.id);
    if (out === undefined) throw new Error(`No prediction for ${ex.id}`);
    return { id: ex.id, ...routedOutput(ex.text, out, lexicon) };
  });
  return {
    header: {
      ...p.header,
      system: `${p.header.system}-routed`,
      createdAt: new Date().toISOString(),
      git: gitInfo(),
      notes: `App path from ${p.header.system} (${sourcesNote(countSources(routed))}; no timeout: no per-message times). Model run notes: ${p.header.notes ?? "none"}`,
    },
    rows: routed.map(({ id, output }) => ({ id, output })),
  };
}

function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: npm run ml:route -- ml-data/predictions/<system>.<testSet>.jsonl");
  const routed = routePredictions(parsePredictions(readFileSync(file, "utf8")));
  const out = resolve(dirname(resolve(file)), `${routed.header.system}.${routed.header.testSet}.jsonl`);
  writeFileSync(out, formatPredictions(routed));
  console.log(`${relative(ROOT, out)}: ${routed.header.notes?.split(";")[0]}`);
}

if (require.main === module) main();
