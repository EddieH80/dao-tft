/**
 * Exports the app's prompt (src/assistant/prompt.ts) for every example of a test set, so a
 * Python run (predict_hf.py) sends the model exactly what the app would. Format in
 * ml-evals/README.md: the preamble (system message and example turns) is stored once in the
 * header, and each row holds the final user turn.
 *
 * It also exports the train split the same way, with each row's target, for the fine-tune
 * (scripts/ml/train/finetune.py), so training sees exactly the prompt the app sends.
 *
 * Usage: npm run ml:prompts                          (current prompt version: train split and both test sets)
 *        npm run ml:prompts -- --prompt prompt-v1    (an earlier version, to reproduce its runs)
 * Writes ml-data/prompts/<promptVersion>/<testSet>.jsonl, train.synthetic-<dataVersion>.jsonl and (data v2 on)
 * val.synthetic-<dataVersion>.jsonl, plus the
 * contract's JSON Schema, ml-data/prompts/state-update.schema.json, for constrained decoding (it doesn't
 * depend on the prompt). All gitignored: regenerable. prompt-v1 exports made before prompt-v2 existed
 * were written flat to ml-data/prompts/; ft-v1 and the base model's runs used those.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { StateUpdateSchema, type StateUpdate } from "../../../src/assistant/contract";
import { stateUpdateJsonSchema } from "../../../src/assistant/json-schema";
import {
  PROMPT_VERSION,
  PROMPT_VERSIONS,
  buildPrompt,
  findCandidates,
  promptPreamble,
  type ChatMessage,
  type PromptVersion,
} from "../../../src/assistant/prompt";
import { normalize, type QuickLexicon } from "../../../src/engine/quick";
import { Deduper } from "../dedupe";
import { DATA_SNAPSHOTS, DATA_VERSION } from "../generate";
import { REAL_TEST_FILES } from "../real-test";
import { serialize } from "../labels";
import { loadSnapshot } from "../snapshots";
import { buildVocab } from "../vocab";
import { gitInfo } from "./predictions";
import { ROOT, availableRealTestSets, availableSyntheticTestSets, loadTestSet, sha256, snapshotInfo, testSetVocab, type TestSetKey } from "./testsets";

/** The contract as a JSON Schema, written next to the prompts (src/assistant/json-schema.ts). */
export const SCHEMA_FILE = "state-update.schema.json";

export interface PromptsHeader {
  prompts: 1;
  promptVersion: string;
  testSet: string;
  testSetSha256: string;
  /** The archived game data the names in the prompts were found with (the test set's pin). Absent before 2026-12-22. */
  snapshot?: ReturnType<typeof snapshotInfo>;
  /** WebLLM's conv_template for the base model; predict_hf.py renders the messages with it. */
  chatTemplate: "llama-3_1";
  createdAt: string;
  git: { commit: string; dirty: boolean };
  /** The messages before each row's user turn: the system message and the example turns. */
  preamble: ChatMessage[];
}

export interface PromptRow {
  id: string;
  /** The final user turn: the names found in the message, then the message. */
  user: string;
}

export interface PromptStats {
  examples: number;
  /** Labeled names (normalized) that appear among the message's candidates. */
  candidateRecall: number;
  meanCandidates: number;
  /** Of the whole prompt, preamble included. */
  maxChars: number;
}

export function exportPrompts(
  test: TestSetKey,
  version: PromptVersion = PROMPT_VERSION,
): { header: PromptsHeader; rows: PromptRow[]; stats: PromptStats } {
  const testSet = loadTestSet(test);
  // Candidate names come from the snapshot the test set was made with, so a Set 18 test set keeps
  // its "Names in the message" hints after src/data moves to a new set.
  const lexicon = testSetVocab(test).lexicon;
  const preamble = promptPreamble(lexicon, version);
  let gold = 0;
  let hit = 0;
  let candidates = 0;
  let maxChars = 0;
  const rows = testSet.examples.map((ex) => {
    const messages = buildPrompt(ex.text, lexicon, version);
    const last = messages.at(-1)!;
    if (messages.length !== preamble.length + 1 || last.role !== "user") throw new Error("unexpected prompt shape");
    // Stats only: the label never reaches the prompt.
    const typed = new Set(findCandidates(ex.text, lexicon).map((c) => normalize(c.typed)));
    candidates += typed.size;
    const names = new Set(
      [ex.label.set, ex.label.remove, ex.label.add, ex.label.craft].flatMap((l) => l ?? []).map((m) => normalize(m.name)),
    );
    gold += names.size;
    for (const n of names) if (typed.has(n)) hit++;
    maxChars = Math.max(maxChars, messages.reduce((n, m) => n + m.content.length, 0));
    return { id: ex.id, user: last.content };
  });
  return {
    header: {
      prompts: 1,
      promptVersion: version,
      testSet: testSet.name,
      testSetSha256: testSet.sha256,
      snapshot: snapshotInfo(testSet.snapshot),
      chatTemplate: "llama-3_1",
      createdAt: new Date().toISOString(),
      git: gitInfo(),
      preamble,
    },
    rows,
    stats: { examples: rows.length, candidateRecall: gold ? hit / gold : 1, meanCandidates: candidates / rows.length, maxChars },
  };
}

/**
 * Header of a training prompts file: like a test prompts file, but for a generated split. `train`
 * is trained on; `val` (data v2) is held out and only scored, to choose a checkpoint.
 */
export interface TrainPromptsHeader {
  prompts: 1;
  promptVersion: string;
  split: "train" | "val";
  dataVersion: string;
  /** Of ml-data/<dataVersion>/<split>.jsonl (named trainSha256 for both splits, as data v1 wrote it). */
  trainSha256: string;
  /** The generator's manifest (seed, snapshot, contract hashes, generator commit). */
  manifest: unknown;
  /** The archived game data the candidate names came from (the data version's pin). Absent before 2026-12-22. */
  snapshot?: ReturnType<typeof snapshotInfo>;
  /**
   * Generated rows left out because their text matches a real-world test example, exactly or nearly
   * (data v2 on). The generator never reads the real set (Project rules), so it can produce one by
   * chance; training on it would inflate that example's score.
   */
  decontaminated?: { removedIds: string[]; realFiles: string[] };
  chatTemplate: "llama-3_1";
  createdAt: string;
  git: { commit: string; dirty: boolean };
  preamble: ChatMessage[];
}

export interface TrainPromptRow extends PromptRow {
  /** The assistant's reply to train on: the label as compact JSON in contract key order. */
  target: string;
}

/**
 * The app's prompt for each training example, with its target. Built by the same buildPrompt the
 * app calls at runtime, so training sees exactly what production sends (docs/ml-plan.md step 6).
 */
export function trainPromptRows(
  examples: readonly { id: string; text: string; label: StateUpdate; target: string }[],
  lexicon: QuickLexicon,
  version: PromptVersion = PROMPT_VERSION,
): { rows: TrainPromptRow[]; normalized: string[] } {
  const preamble = promptPreamble(lexicon, version);
  const normalized: string[] = [];
  const rows = examples.map((ex) => {
    const messages = buildPrompt(ex.text, lexicon, version);
    const last = messages.at(-1)!;
    if (messages.length !== preamble.length + 1 || last.role !== "user") throw new Error("unexpected prompt shape");
    if (ex.target !== serialize(ex.label)) throw new Error(`${ex.id}: target isn't the canonical label`);
    // Train on the label as the app's schema reads it (it trims names), so the model never learns
    // a form the scorer and app would change. Data v1 has one such row (a name with a trailing space).
    const target = serialize(StateUpdateSchema.parse(ex.label));
    if (target !== ex.target) normalized.push(ex.id);
    return { id: ex.id, user: last.content, target };
  });
  return { rows, normalized };
}

export function exportTrainPrompts(
  version: PromptVersion = PROMPT_VERSION,
  split: "train" | "val" = "train",
): { header: TrainPromptsHeader; rows: TrainPromptRow[]; normalized: string[] } {
  const dataDir = resolve(ROOT, "ml-data", DATA_VERSION);
  const content = readFileSync(resolve(dataDir, `${split}.jsonl`), "utf8");
  const all = content
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { id: string; text: string; label: StateUpdate; target: string });
  const real = realTexts();
  const examples = all.filter((ex) => !real.texts.check(ex.text));
  const removedIds = all.filter((ex) => real.texts.check(ex.text)).map((ex) => ex.id);
  // Names from the snapshot this data version was generated from, not the live src/data.
  const manifest = JSON.parse(readFileSync(resolve(dataDir, "manifest.json"), "utf8")) as { snapshot: { sha256: string } };
  const snapshot = snapshotInfo(DATA_SNAPSHOTS[DATA_VERSION]);
  if (manifest.snapshot.sha256 !== snapshot.snapshotSha256) {
    throw new Error(`data ${DATA_VERSION} was generated from snapshot ${manifest.snapshot.sha256.slice(0, 12)}, not ${snapshot.id}'s`);
  }
  const lexicon = buildVocab(loadSnapshot(snapshot.id)).lexicon;
  return {
    header: {
      prompts: 1,
      promptVersion: version,
      split,
      dataVersion: DATA_VERSION,
      trainSha256: sha256(content),
      manifest,
      snapshot,
      decontaminated: { removedIds, realFiles: real.files },
      chatTemplate: "llama-3_1",
      createdAt: new Date().toISOString(),
      git: gitInfo(),
      preamble: promptPreamble(lexicon, version),
    },
    ...trainPromptRows(examples, lexicon, version),
  };
}

/** Texts of every real-world test file, to keep out of training. */
function realTexts(): { texts: Deduper; files: string[] } {
  const texts = new Deduper();
  const files = Object.values(REAL_TEST_FILES).filter((f) => existsSync(resolve(ROOT, f)));
  for (const f of files) {
    for (const line of readFileSync(resolve(ROOT, f), "utf8").split("\n")) if (line.trim()) texts.add((JSON.parse(line) as { text: string }).text);
  }
  return { texts, files };
}

function promptArg(argv: string[]): PromptVersion {
  const i = argv.indexOf("--prompt");
  if (i === -1) return PROMPT_VERSION;
  const v = argv[i + 1];
  if (!(PROMPT_VERSIONS as readonly string[]).includes(v)) throw new Error(`--prompt: one of ${PROMPT_VERSIONS.join(", ")}`);
  return v as PromptVersion;
}

function main() {
  const version = promptArg(process.argv.slice(2));
  const base = resolve(ROOT, "ml-data", "prompts");
  const dir = resolve(base, version);
  mkdirSync(dir, { recursive: true });
  // Data v1 has no val split; from v2 on, val is exported next to train.
  for (const split of ["train", "val"] as const) {
    if (!existsSync(resolve(ROOT, "ml-data", DATA_VERSION, `${split}.jsonl`))) continue;
    const { header, rows, normalized } = exportTrainPrompts(version, split);
    const path = resolve(dir, `${split}.synthetic-${DATA_VERSION}.jsonl`);
    writeFileSync(path, [header, ...rows].map((r) => JSON.stringify(r)).join("\n") + "\n");
    const removed = header.decontaminated?.removedIds ?? [];
    console.log(
      `Wrote ${rows.length} ${split} prompts to ${relative(ROOT, path)} (${version}, data ${DATA_VERSION}); ` +
        `${normalized.length} targets normalized by the schema${normalized.length ? `: ${normalized.join(", ")}` : ""}; ` +
        `${removed.length} left out for matching a real test example${removed.length ? `: ${removed.join(", ")}` : ""}`,
    );
  }
  {
    // For schema-constrained decoding (predict_hf.py --json-schema): uploaded with the prompts.
    const path = resolve(base, SCHEMA_FILE);
    const content = JSON.stringify(stateUpdateJsonSchema(), null, 2) + "\n";
    writeFileSync(path, content);
    console.log(`Wrote ${relative(ROOT, path)} (sha256 ${sha256(content).slice(0, 12)})`);
  }
  // A real file with no confirmed rows yet (a new batch being labeled) is skipped, as is a synthetic
  // test set not generated yet.
  for (const test of [...availableSyntheticTestSets(), ...availableRealTestSets()]) {
    const { header, rows, stats } = exportPrompts(test, version);
    const path = resolve(dir, `${header.testSet}.jsonl`);
    writeFileSync(path, [header, ...rows].map((r) => JSON.stringify(r)).join("\n") + "\n");
    const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
    console.log(
      `Wrote ${rows.length} prompts to ${relative(ROOT, path)} (${version}): candidate recall ${pct(stats.candidateRecall)}, ` +
        `${stats.meanCandidates.toFixed(2)} candidates per message, longest prompt ${stats.maxChars} chars` +
        (header.git.dirty ? " (working tree dirty: commit, then re-export for a clean header)" : ""),
    );
  }
}

if (require.main === module) main();
