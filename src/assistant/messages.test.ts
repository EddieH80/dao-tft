import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { aliases, catalog } from "@/data";
import { QuickLexicon } from "@/engine/quick";
import { SYNTHETIC_KEYS, loadTestSet, type TestSetKey } from "../../scripts/ml/eval/testsets";
import { messagesFor } from "./messages";
import { MODEL } from "./model";
import { buildPrompt, PROMPT_VERSION, SYSTEM_PROMPT_V2 } from "./prompt";

/**
 * Prompt parity (docs/ml-plan.md, decision log 2026-12-23): what the app sends must be what the model
 * was trained and scored on. ft-v3's first browser run was invalid because it read the prompt-v1 file;
 * this is the app-side guard against that kind of drift.
 */
const lexicon = new QuickLexicon(catalog, aliases);
const ROOT = resolve(__dirname, "../..");
const PROMPTS_DIR = resolve(ROOT, "ml-data/prompts", MODEL.promptVersion);
const appSnapshotSha = createHash("sha256").update(readFileSync(resolve(ROOT, "src/data/snapshot.json"))).digest("hex");

describe("messagesFor (runs in CI)", () => {
  it("sends the pinned model's prompt version: one system line, then the user turn", () => {
    const m = messagesFor("level 6, 32 gold, two bows", lexicon);
    expect(MODEL.promptVersion).toBe(PROMPT_VERSION);
    expect(m).toEqual(buildPrompt("level 6, 32 gold, two bows", lexicon, PROMPT_VERSION));
    expect(m[0]).toEqual({ role: "system", content: SYSTEM_PROMPT_V2 });
    expect(m).toHaveLength(2);
    expect(m[1].content.endsWith("Message: level 6, 32 gold, two bows")).toBe(true);
  });
});

/**
 * Byte for byte against the export, for every test file made with the app's current game data. The
 * export is gitignored (`npm run ml:prompts` writes it), so this runs where it exists, as the other
 * data-dependent tests do, and is skipped in CI.
 */
const files = ["real-2", "synthetic-v2", "real", "synthetic-v1"]
  .map((name) => resolve(PROMPTS_DIR, `${name}.jsonl`))
  .filter((f) => existsSync(f))
  .map((f) => {
    const [header, ...rows] = readFileSync(f, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    return { header, rows: rows as { id: string; user: string }[] };
  })
  .filter(({ header }) => header.snapshot?.snapshotSha256 === appSnapshotSha);

describe.skipIf(files.length === 0)("messagesFor matches the ml:prompts export (local, where the export exists)", () => {
  for (const { header, rows } of files) {
    it(`${header.testSet}: all ${rows.length} rows`, () => {
      expect(header.promptVersion).toBe(MODEL.promptVersion);
      // A synthetic file's header names the frozen set ("synthetic-v2"); the loader takes its eval key.
      const key = (Object.entries(SYNTHETIC_KEYS).find(([, name]) => name === header.testSet)?.[0] ?? header.testSet) as TestSetKey;
      const texts = new Map(loadTestSet(key).examples.map((e) => [e.id, e.text]));
      const diffs: string[] = [];
      for (const row of rows) {
        const got = JSON.stringify(messagesFor(texts.get(row.id)!, lexicon));
        const want = JSON.stringify([...header.preamble, { role: "user", content: row.user }]);
        if (got !== want) diffs.push(`${row.id}:\n  app    ${got}\n  export ${want}`);
      }
      expect(diffs.slice(0, 5).join("\n"), `${diffs.length} rows differ`).toBe("");
    });
  }
});
