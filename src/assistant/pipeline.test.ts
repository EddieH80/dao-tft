import { describe, expect, it } from "vitest";
import { catalog } from "@/data";
import { quickStateOf, initial } from "@/store/useGame";
import { MAX_ENTRIES, assistantCtx, historyStep, resolveEntry, useConversation, type Entry } from "./conversation";
import { labelWithout, exampleRow } from "./example";
import { messagesFor } from "./messages";
import { answer, engineFailed, type Ask } from "./pipeline";

const [u1] = catalog.snapshot.units.filter((u) => u.cost === 1).map((u) => u.name.toLowerCase());
const reply = (text: string): Ask => async () => ({ text, ms: 5 });
const ctx = assistantCtx;

describe("answer: routing, the model and its fallbacks", () => {
  it("sends command-only lines to the quick bar without asking the model", async () => {
    let asked = false;
    const r = await answer("n 38", { ctx, model: { ask: async () => ((asked = true), { text: "{}", ms: 0 }) } });
    expect(r).toEqual({ kind: "quick", text: "n 38", reason: "command" });
    expect(asked).toBe(false);
  });

  it("uses the quick bar while the model is off or loading", async () => {
    expect(await answer("took a bow", { ctx, model: { off: "loading" } })).toMatchObject({ kind: "quick", reason: "loading" });
    expect(await answer("took a bow", { ctx, model: { off: "off" } })).toMatchObject({ kind: "quick", reason: "off" });
  });

  it("asks with the app's prompt and plans a valid reply", async () => {
    let sent: unknown;
    const r = await answer("  took a bow, 38 gold ", {
      ctx,
      model: { ask: async (m) => ((sent = m), { text: '{"gold":38,"add":[{"name":"bow"}]}', ms: 7 }) },
    });
    expect(sent).toEqual(messagesFor("took a bow, 38 gold", ctx.lexicon));
    expect(r).toMatchObject({ kind: "model", text: "took a bow, 38 gold", update: { gold: 38 }, ms: 7 });
    expect(r.kind === "model" && r.plan.operations.map((o) => o.kind)).toEqual(["mention", "gold"]);
  });

  it("falls back on an invalid reply, an error (asking for a restart) and a timeout (aborting the ask)", async () => {
    expect(await answer("took a bow", { ctx, model: { ask: reply("{gold:38}") } })).toMatchObject({ reason: "invalid" });
    const failed = await answer("took a bow", { ctx, model: { ask: async () => Promise.reject(new Error("device lost")) } });
    expect(failed).toMatchObject({ reason: "failed" });
    expect(engineFailed(failed)).toBe(true);

    let aborted = false;
    const slow: Ask = (_, signal) =>
      new Promise((_, reject) => signal.addEventListener("abort", () => ((aborted = true), reject(new DOMException("Aborted", "AbortError")))));
    const r = await answer("took a bow", { ctx, model: { ask: slow }, timeoutMs: 20 });
    expect(r).toMatchObject({ kind: "quick", reason: "timeout" });
    expect(aborted).toBe(true);
    expect(engineFailed(r)).toBe(false);
  });
});

const entryFor = async (text: string, raw: string, extra: Partial<Entry> = {}): Promise<Entry> => ({
  id: 1,
  text,
  reply: await answer(text, { ctx, model: { ask: reply(raw) } }),
  status: "open",
  dropped: [],
  choices: {},
  ...extra,
});
const start = quickStateOf(initial);

describe("resolveEntry: what an open reply would do now", () => {
  it("reduces against the state it is given, not the state at send time", async () => {
    const e = await entryFor(`got ${u1}`, `{"add":[{"name":"${u1}"}]}`);
    const fresh = resolveEntry(e, start);
    expect(fresh.chips.map((c) => c.tone)).toEqual(["ok"]);
    if (fresh.action?.kind !== "state") throw new Error("expected a state");
    // Once the unit is on the board (applied elsewhere), the same reply is a no-op.
    const later = resolveEntry(e, fresh.action.state);
    expect(later.chips.map((c) => c.tone)).toEqual(["skipped"]);
    expect(later.canApply).toBe(false);
  });

  it("honours dropped chips", async () => {
    const e = await entryFor("38 gold lost 8 hp", '{"gold":38,"hpChange":-8}');
    const r = resolveEntry({ ...e, dropped: ["1:hpChange"] }, start);
    expect(r.chips.find((c) => c.id === "1:hpChange")?.dropped).toBe(true);
    expect(r.action).toMatchObject({ kind: "state", state: { gold: 38, hp: 100 } });
  });

  it("says when the reply was empty", async () => {
    expect(resolveEntry(await entryFor("what should I play", "{}"), start)).toMatchObject({ empty: true, canApply: false });
  });

  it("turns undo and new-game replies into those actions, new game marked destructive", async () => {
    expect(resolveEntry(await entryFor("scratch that please", '{"undo":true}'), start).action).toEqual({ kind: "undo" });
    const ng = resolveEntry(await entryFor("new game please", '{"newGame":true}'), start);
    expect(ng.action).toEqual({ kind: "newGame" });
    expect(ng.chips[0].destructive).toBe(true);
  });

  it("shows a quick-bar reply as the quick bar's own chips", async () => {
    const e: Entry = { id: 2, text: "n 38", reply: { kind: "quick", text: "n 38", reason: "command" }, status: "open", dropped: [], choices: {} };
    const r = resolveEntry(e, start);
    expect(r.canApply).toBe(true);
    expect(r.action).toMatchObject({ kind: "state", state: { gold: 38 } });
  });
});

describe("Copy as example", () => {
  it("labels the reply without dropped chips, in schema order, as a draft", async () => {
    const e = await entryFor("38 gold lost 8 hp bow", '{"gold":38,"hpChange":-8,"add":[{"name":"bow"}]}');
    if (e.reply?.kind !== "model") throw new Error("expected a model reply");
    const dropped = new Set([e.reply.plan.operations.find((o) => o.kind === "hpChange")!.id]);
    expect(labelWithout(e.reply.plan, dropped)).toEqual({ add: [{ name: "bow" }], gold: 38 });
    const row = exampleRow(e.text, e.reply.plan, dropped, { modelId: "m@1", set: 19, fetchedAt: "2026-12-22", date: "2026-12-24" });
    expect(row).toMatchObject({ text: "38 gold lost 8 hp bow", status: "draft" });
    expect(row.note).toContain("m@1");
    expect(Object.keys(row)).toEqual(["text", "label", "status", "note"]);
  });

  it("keeps whole-command replies", async () => {
    const e = await entryFor("undo that", '{"undo":true}');
    if (e.reply?.kind !== "model") throw new Error("expected a model reply");
    expect(labelWithout(e.reply.plan, new Set())).toEqual({ undo: true });
  });
});

describe("the conversation", () => {
  it("keeps only the newest five messages", () => {
    const { add } = useConversation.getState();
    for (let i = 1; i <= 7; i++) add(`message ${i}`);
    expect(MAX_ENTRIES).toBe(5);
    expect(useConversation.getState().entries.map((e) => e.text)).toEqual(["message 3", "message 4", "message 5", "message 6", "message 7"]);
  });
});

describe("Up / Down recall", () => {
  it("walks up to the oldest visible message and stops there", () => {
    expect(historyStep(3, null, "up")).toBe(2);
    expect(historyStep(3, 2, "up")).toBe(1);
    expect(historyStep(3, 1, "up")).toBe(0);
    expect(historyStep(3, 0, "up")).toBe(0);
  });

  it("walks back down, then to the box being typed in", () => {
    expect(historyStep(3, 0, "down")).toBe(1);
    expect(historyStep(3, 2, "down")).toBeNull();
    expect(historyStep(3, null, "down")).toBeNull();
  });

  it("copes with no messages and with messages dropping off while browsing", () => {
    expect(historyStep(0, null, "up")).toBeNull();
    expect(historyStep(2, 4, "up")).toBe(0);
  });
});
