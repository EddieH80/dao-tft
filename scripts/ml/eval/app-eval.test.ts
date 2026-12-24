import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { aliases, catalog } from "../../../src/data";
import { messagesFor } from "../../../src/assistant/messages";
import { QuickLexicon } from "../../../src/engine/quick";
import { evalPredictions, messageText, parityCount, parsePromptsFile } from "./app-eval";
import { routedOutput } from "./routed";
import { ROOT } from "./testsets";

const lexicon = new QuickLexicon(catalog, aliases);

describe("messageText", () => {
  it("takes the message after the names block, or the whole turn without one", () => {
    expect(messageText('Names in the message:\n"bow" = Recurve Bow (component)\nMessage: took a bow')).toBe("took a bow");
    expect(messageText("Message: n 38")).toBe("n 38");
    expect(() => messageText("no message")).toThrow();
  });
});

describe("routedOutput: the app path per message", () => {
  it("sends command lines to the quick bar, and slow or invalid replies back to it", () => {
    expect(routedOutput("n 38", '{"gold":1}', lexicon)).toEqual({ output: '{"next":true,"gold":38}', source: "command" });
    expect(routedOutput("38 gold", '{"gold":38}', lexicon, 3500)).toMatchObject({ source: "timeout" });
    expect(routedOutput("38 gold", "{gold", lexicon)).toMatchObject({ source: "invalid" });
    expect(routedOutput("38 gold", '{"gold":38}', lexicon, 200)).toEqual({ output: '{"gold":38}', source: "model" });
  });
});

describe("evalPredictions", () => {
  it("writes the model-only and the routed files with the header's test set", () => {
    const header = { prompts: 1, promptVersion: "prompt-v2", testSet: "real-2", testSetSha256: "a".repeat(64), preamble: [] } as never;
    const { model, routed, sources } = evalPredictions(
      header,
      [
        { id: "r1", text: "n 38", raw: "{}", ms: 100 },
        { id: "r2", text: "38 gold", raw: '{"gold":38}', ms: 300 },
      ],
      { system: "x-app-json", lexicon, notes: "test", createdAt: "2026-12-24T00:00:00Z" },
    );
    expect(model.header).toMatchObject({ system: "x-app-json", testSet: "real-2" });
    expect(model.rows).toEqual([{ id: "r1", output: "{}" }, { id: "r2", output: '{"gold":38}' }]);
    expect(routed.header.system).toBe("x-app-json-routed");
    expect(routed.rows[0].output).toBe('{"next":true,"gold":38}');
    expect(sources).toEqual({ command: 1, model: 1, timeout: 0, invalid: 0 });
  });
});

// The exported prompts are gitignored (npm run ml:prompts), so this runs locally only.
const realTwo = resolve(ROOT, "ml-data/prompts/prompt-v2/real-2.jsonl");
describe.skipIf(!existsSync(realTwo))("the real-2 prompts file (local)", () => {
  it("reads back every row, and the app's prompt matches the export when it is pinned to the current data", () => {
    const { header, rows } = parsePromptsFile(readFileSync(realTwo, "utf8"));
    expect(header.testSet).toBe("real-2");
    expect(rows.length).toBeGreaterThan(0);
    if (header.snapshot?.set === catalog.snapshot.set && header.snapshot.fetchedAt === catalog.snapshot.fetchedAt)
      expect(parityCount(rows, (t) => messagesFor(t, lexicon))).toBe(rows.length);
  });
});
