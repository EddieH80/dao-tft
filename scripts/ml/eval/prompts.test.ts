import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildPrompt, promptPreamble } from "../../../src/assistant/prompt";
import { Deduper } from "../dedupe";
import { DATA_SNAPSHOTS, DATA_VERSION } from "../generate";
import { serialize } from "../labels";
import { REAL_TEST_FILES } from "../real-test";
import { loadSnapshot } from "../snapshots";
import { buildVocab } from "../vocab";
import { exportTrainPrompts, trainPromptRows } from "./prompts";

// Set 18 fixtures: names from the Set 18 archive data v2 was made with.
const lexicon = buildVocab(loadSnapshot(DATA_SNAPSHOTS.v2)).lexicon;

describe("trainPromptRows", () => {
  const label = { gold: 26, set: [{ name: "soraka" }] };
  const example = { id: "train-x", text: "I have soraka, 26 gold", label, target: serialize(label) };

  it("holds the app's own final user turn and the canonical target", () => {
    const { rows, normalized } = trainPromptRows([example], lexicon);
    const messages = buildPrompt(example.text, lexicon);
    expect(rows).toEqual([{ id: "train-x", user: messages.at(-1)!.content, target: '{"gold":26,"set":[{"name":"soraka"}]}' }]);
    expect(normalized).toEqual([]);
    // Preamble plus this user turn is exactly what the app sends.
    expect([...promptPreamble(lexicon), { role: "user", content: rows[0].user }]).toEqual(messages);
  });

  it("builds an earlier prompt version on request, with the same user turn", () => {
    const v1 = trainPromptRows([example], lexicon, "prompt-v1").rows;
    const messages = buildPrompt(example.text, lexicon, "prompt-v1");
    expect([...promptPreamble(lexicon, "prompt-v1"), { role: "user", content: v1[0].user }]).toEqual(messages);
    expect(v1[0].user).toBe(trainPromptRows([example], lexicon).rows[0].user);
  });

  it("trains on the label as the schema reads it, and reports the change", () => {
    const spaced = { set: [{ name: "soraka " }] };
    const { rows, normalized } = trainPromptRows([{ ...example, label: spaced, target: serialize(spaced) }], lexicon);
    expect(rows[0].target).toBe('{"set":[{"name":"soraka"}]}');
    expect(normalized).toEqual(["train-x"]);
  });

  it("refuses a target that isn't the canonical label", () => {
    expect(() => trainPromptRows([{ ...example, target: '{"set":[{"name":"soraka"}],"gold":26}' }], lexicon)).toThrow(/canonical/);
  });
});

describe("exportTrainPrompts", () => {
  const ROOT = resolve(__dirname, "../../..");
  const train = resolve(ROOT, "ml-data", DATA_VERSION, "train.jsonl");
  it.skipIf(!existsSync(train))("leaves out every generated row whose text matches a real test example", () => {
    const real = new Deduper();
    for (const f of Object.values(REAL_TEST_FILES).filter((f) => existsSync(resolve(ROOT, f)))) {
      for (const line of readFileSync(resolve(ROOT, f), "utf8").split("\n")) if (line.trim()) real.add(JSON.parse(line).text);
    }
    const generated = new Map(
      readFileSync(train, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as { id: string; text: string })
        .map((r) => [r.id, r.text]),
    );
    const { header, rows } = exportTrainPrompts();
    for (const r of rows) expect(real.check(generated.get(r.id)!), r.id).toBeNull();
    for (const id of header.decontaminated!.removedIds) expect(real.check(generated.get(id)!), id).not.toBeNull();
    expect(rows.length + header.decontaminated!.removedIds.length).toBe(generated.size);
    // Checks 20,000 train rows against every real file: about 5 s with batch 2, so not the default limit.
  }, 30_000);
});
