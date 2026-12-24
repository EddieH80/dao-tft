import { describe, expect, it } from "vitest";
import { aliases, augmentStages, catalog, economyModel } from "@/data";
import { QuickLexicon, type QuickContext, type QuickState } from "@/engine/quick";
import { quickStateOf, initial } from "@/store/useGame";
import { parseReply, planReply, reduceReply, type Plan } from "./apply";
import type { StateUpdate } from "./contract";

const ctx: QuickContext = {
  catalog,
  lexicon: new QuickLexicon(catalog, aliases),
  model: economyModel,
  augmentRounds: augmentStages.map((s) => ({ stage: s.stage, augments: new Set(s.augments.map((a) => a.id)) })),
};
const start: QuickState = quickStateOf(initial); // level 3, 10 gold, 100 HP, 2-1
// By default the message is the reply's own JSON, so every number in it counts as written; the number
// check has its own tests.
const run = (update: StateUpdate, state: QuickState = start, text?: string, dropped?: Set<string>, choices?: Map<string, string>) =>
  reduceReply(planReply(update, text ?? JSON.stringify(update), ctx), state, ctx, dropped, choices);
const texts = (r: ReturnType<typeof run>) => r.chips.map((c) => `${c.tone}: ${c.text}`);

// Names from the current data, so the tests follow a data refresh.
const [u1, u2, u3] = catalog.snapshot.units.filter((u) => u.cost === 1).map((u) => u.name);
const name = (id: string) => catalog.augmentName(id);
const ids = (i: number) => augmentStages[i].augments.map((a) => a.id);
const at21 = name(ids(0)[0]);
const only32 = name(ids(1).find((id) => !ids(0).includes(id))!);

describe("parseReply", () => {
  it("keeps a valid update and refuses bad JSON or a schema failure", () => {
    expect(parseReply('{"gold":38}')).toEqual({ gold: 38 });
    expect(parseReply("{gold:38}")).toBeNull();
    expect(parseReply('{"gold":900}')).toBeNull();
  });
});

describe("reduceReply: the contract's mapping onto the quick bar", () => {
  it("applies scalars through the quick bar's steps, in the contract's order", () => {
    const r = run({ level: 6, gold: 38, hp: 70, stage: "3-2" });
    expect(texts(r)).toEqual(["ok: Level 6", "ok: Round 3-2", "ok: Gold 38", "ok: HP 70"]);
    expect(r.state).toMatchObject({ level: 6, gold: 38, hp: 70, stage: "3-2" });
    expect(r.canApply).toBe(true);
  });

  it("set and add keep components; craft uses them, as the quick bar's plain name", () => {
    const recipe = catalog.item(ctx.lexicon.exact("ie")[0].id).components.map((c) => catalog.componentName(c));
    const held = run({ set: recipe.map((name) => ({ name })) }).state;
    expect(Object.values(held.components).reduce((a, b) => a + b, 0)).toBe(2);
    const made = run({ craft: [{ name: "ie" }] }, held);
    expect(made.chips[0].text).toMatch(/Infinity Edge \(uses/);
    expect(Object.keys(made.state.components)).toHaveLength(0);
    const given = run({ add: [{ name: "ie" }] }, held);
    expect(given.state.components).toEqual(held.components);
    expect(given.state.items).toHaveLength(1);
  });

  it("shows a count as one chip", () => {
    expect(texts(run({ set: [{ name: "bow", count: 2 }, { name: "belt" }] }))).toEqual(["ok: + Recurve Bow ×2", "ok: + Giant's Belt"]);
  });

  it("a clear shows the replacement, and is destructive", () => {
    const board = run({ level: 6, set: [{ name: u1 }, { name: u2 }] }).state;
    const r = run({ clear: ["board"], set: [{ name: u3, stars: 2 }] }, board);
    expect(r.chips[0]).toMatchObject({ text: "Board: 2 units → 1 unit", tone: "ok", destructive: true });
    expect(r.state.board).toHaveLength(1);
  });

  it("skips a clear whose new names are all unknown, so nothing is wiped", () => {
    const board = run({ level: 6, set: [{ name: u1 }] }).state;
    const r = run({ clear: ["board"], set: [{ name: "shooga booga zzz" }] }, board);
    expect(r.chips[0].tone).toBe("skipped");
    expect(r.state.board).toEqual(board.board);
    expect(r.canApply).toBe(false);
  });

  it("a clear with nothing to replace it still clears: 'no components'", () => {
    const held = run({ set: [{ name: "bow" }] }).state;
    const r = run({ clear: ["components"] }, held);
    expect(r.chips[0].text).toBe("Components: 1 component → 0 components");
    expect(r.state.components).toEqual({});
  });

  it("keeps the round when the message names an earlier one, and sets it when none is stored", () => {
    const later = { ...start, stage: "3-2" };
    expect(texts(run({ stage: "2-1" }, later))).toEqual(["skipped: Round 2-1 is before 3-2, so the round stays"]);
    expect(run({ stage: "2-5" }, { ...start, stage: null }).state.stage).toBe("2-5");
    expect(run({ stage: "4-1" }, later).state.stage).toBe("4-1");
  });

  it("adds gold and HP changes to what's stored, clamped", () => {
    const r = run({ goldChange: -14, hpChange: -15 }, { ...start, gold: 40, hp: 64 });
    expect(texts(r)).toEqual(["ok: Gold 40 → 26", "ok: HP 64 → 49"]);
    expect(run({ goldChange: -30 }, { ...start, gold: 12 }).state.gold).toBe(0);
    expect(run({ goldChange: 5 }, { ...start, gold: null }).chips[0].tone).toBe("skipped");
  });

  it("a removal of something not held is a neutral no-op", () => {
    const r = run({ remove: [{ name: "bow" }] });
    expect(r.chips[0]).toMatchObject({ tone: "skipped", destructive: true });
    expect(r.canApply).toBe(false);
  });

  it("a unit already on the board is a no-op in any list; with new stars it upgrades", () => {
    const board = run({ set: [{ name: u1 }] }).state;
    expect(run({ set: [{ name: u1 }] }, board).chips[0].tone).toBe("skipped");
    expect(run({ add: [{ name: u1, stars: 1 }] }, board).chips[0]).toMatchObject({ tone: "skipped", text: `${u1} is already 1★` });
    const up = run({ set: [{ name: u1, stars: 2 }] }, board);
    expect(up.chips[0].tone).toBe("ok");
    expect(Object.values(up.state.stars)).toContain(2);
  });

  it("stars on a non-unit is an error that blocks applying until dropped", () => {
    const r = run({ gold: 20, set: [{ name: "bow", stars: 2 }] });
    expect(r.chips.map((c) => [c.id, c.tone])).toEqual([["0:mention", "error"], ["1:gold", "ok"]]);
    expect(r.canApply).toBe(false);
    const fixed = run({ gold: 20, set: [{ name: "bow", stars: 2 }] }, start, undefined, new Set([r.chips[0].id]));
    expect(fixed.chips[0]).toMatchObject({ dropped: true });
    expect(fixed.canApply).toBe(true);
    expect(fixed.state.components).toEqual({});
  });

  it("at on a non-augment is ignored: the item applies, amber", () => {
    const r = run({ set: [{ name: "ie", at: "2-1" }] }, start, "an ie on draven on 2-1");
    expect(r.chips[0]).toMatchObject({ tone: "check" });
    expect(r.chips[0].text).toMatch(/ignored "2-1"/);
    expect(r.state.items).toHaveLength(1);
    expect(r.canApply).toBe(true);
  });

  it("reads a number after a numbered augment's name as part of the name", () => {
    const numbered = catalog.snapshot.augments.find((a) => / II$/.test(a.name) && !catalog.untrackedReason(a.id) && ids(0).includes(a.id));
    if (!numbered) return; // no such augment at 2-1 in this set
    const base = numbered.name.replace(/ II$/, "");
    const r = run({ add: [{ name: base, stars: 2 }] });
    expect(r.chips[0].text).toContain(numbered.name);
  });
});

describe("reduceReply: augments", () => {
  it("takes an augment at the next open selection that offers it", () => {
    const r = run({ add: [{ name: at21 }] });
    expect(r.chips[0].text).toBe(`+ ${at21} (2-1 augment)`);
  });

  it("with at: skips a selection that can't offer it, and one past the next open pick, without blocking", () => {
    expect(run({ add: [{ name: only32, at: "2-1" }] }).chips[0].tone).toBe("skipped");
    const early = run({ gold: 5, add: [{ name: only32, at: "3-2" }] });
    expect(early.chips[0]).toMatchObject({ tone: "skipped", text: `${only32} not added: add your 2-1 augment first` });
    expect(early.canApply).toBe(true);
    const one = run({ add: [{ name: at21 }] }).state;
    expect(run({ add: [{ name: only32, at: "3-2" }] }, one).chips[0].text).toBe(`+ ${only32} (3-2 augment)`);
  });

  it("an untracked augment changes nothing", () => {
    const r = run({ add: [{ name: "blind box", at: "2-1" }] });
    expect(r.chips[0].tone).toBe("skipped");
    expect(r.chips[0].text).toMatch(/isn't tracked/);
  });

  it("a count on an augment is an error", () => {
    expect(run({ set: [{ name: at21, count: 2 }] }).chips[0].tone).toBe("error");
  });
});

describe("reduceReply: names it can't place only ask", () => {
  it("an unknown name with close spellings asks; picking one applies it", () => {
    const typo = `${u1.slice(0, -1)}${u1.at(-1) === "x" ? "y" : "x"}`; // one letter off
    const r = run({ set: [{ name: typo }] });
    if (r.chips[0].tone !== "ask") return; // a short name gets no typo budget
    expect(r.state.board).toEqual(start.board);
    expect(r.canApply).toBe(false);
    const pick = r.chips[0].options![0];
    const chosen = run({ set: [{ name: typo }] }, start, "", undefined, new Map([[r.chips[0].choiceKey!, pick.value]]));
    expect(chosen.chips[0].tone).toBe("ok");
  });

  it("a phrase that names nothing is dropped with a notice, never matched", () => {
    const r = run({ set: [{ name: "qqq phrase" }, { name: "bow" }] });
    expect(r.chips[0]).toMatchObject({ tone: "skipped", text: 'Unknown "qqq phrase", not added' });
    expect(r.canApply).toBe(true);
  });

  it("a phrase sharing a word with a name only suggests it ('sett opener' → Sett?)", () => {
    const r = run({ set: [{ name: `${u1.toLowerCase()} opener` }] });
    expect(r.chips[0].tone).toBe("ask");
    expect(r.chips[0].options!.map((o) => o.label)).toContain(u1);
    expect(r.state.board).toEqual(start.board);
  });

  it("a phrase that is only the start of an augment's name asks instead of picking it", () => {
    const aug = catalog.snapshot.augments.find((a) => !catalog.untrackedReason(a.id) && a.name.split(" ").length >= 2 && ctx.lexicon.prefix(a.name.split(" ")[0].toLowerCase()).length === 1 && !ctx.lexicon.exact(a.name.split(" ")[0].toLowerCase()).length)!;
    const phrase = aug.name.split(" ")[0].toLowerCase(); // "frontline" for Frontline Foundation
    const r = run({ set: [{ name: phrase }] });
    expect(r.chips[0]).toMatchObject({ tone: "ask", options: [{ label: aug.name, value: aug.id }] });
    expect(r.state.augments).toEqual([]);
  });

  it("shorthand for a unit applies, as in the quick bar", () => {
    const unit = catalog.snapshot.units.find((u) => u.name.length >= 6 && ctx.lexicon.prefix(u.name.slice(0, 4).toLowerCase()).length === 1)!;
    expect(run({ set: [{ name: unit.name.slice(0, 4) }] }).chips[0].text).toBe(`+ ${unit.name}`);
  });

  it("an ambiguous name lists the options", () => {
    const r = run({ add: [{ name: "tons of stats" }] });
    expect(r.chips[0].tone).toBe("ask");
    expect(r.chips[0].options!.length).toBeGreaterThan(1);
  });
});

describe("reduceReply: preview and apply", () => {
  it("is worked out against the state it is given, so edits made while it waits count", () => {
    const plan: Plan = planReply({ set: [{ name: u1 }] }, "", ctx);
    expect(reduceReply(plan, start, ctx).chips[0].tone).toBe("ok");
    const meanwhile = run({ set: [{ name: u1 }] }).state;
    expect(reduceReply(plan, meanwhile, ctx).chips[0].tone).toBe("skipped");
  });

  it("a dropped chip isn't applied and the rest still are", () => {
    const plan = planReply({ gold: 30, hp: 50 }, "", ctx);
    const r = reduceReply(plan, start, ctx, new Set([plan.operations[0].id]));
    expect(r.state).toMatchObject({ gold: start.gold, hp: 50 });
  });

  it("flags numbers the message doesn't have, without dropping them", () => {
    const r = run({ gold: 83, level: 6 }, start, "level 6 and 38 gold");
    expect(r.chips.map((c) => c.tone)).toEqual(["ok", "check"]);
    expect(r.chips[1].text).toMatch(/check: 83 isn't in your message/);
    expect(r.state.gold).toBe(83);
    expect(r.canApply).toBe(true);
  });

  it("undo and new game are commands, not chips", () => {
    expect(run({ undo: true })).toMatchObject({ command: "undo", chips: [] });
    expect(run({ newGame: true })).toMatchObject({ command: "newGame", chips: [] });
  });

  it("an empty reply changes nothing and can't be applied", () => {
    expect(run({})).toMatchObject({ chips: [], canApply: false });
  });
});
