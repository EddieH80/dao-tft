import { describe, expect, it } from "vitest";
import { StageAugmentsSchema } from "@/data/schema";
// Frozen Set 18 data (see fixtures.ts).
import { aliases, augments21, augments32, augments42, catalog, economyModel } from "./fixtures";
import {
  QuickLexicon,
  advanceRound,
  applyCompletion,
  augmentProblem,
  normalize,
  quickCompletions,
  runQuick,
  type QuickContext,
  type QuickState,
} from "./quick";

const pool = (stage: string, json: unknown) => ({
  stage,
  augments: new Set(StageAugmentsSchema.parse(json).augments.map((a) => a.id)),
});
const ctx: QuickContext = {
  catalog,
  lexicon: new QuickLexicon(catalog, aliases),
  model: economyModel,
  augmentRounds: [pool("2-1", augments21), pool("3-2", augments32), pool("4-2", augments42)],
};
const start: QuickState = {
  components: {},
  items: [],
  board: [],
  stars: {},
  augments: [],
  level: 4,
  gold: null,
  goldEstimated: false,
  hp: null,
  stage: null,
};
const run = (input: string, state: Partial<QuickState> = {}) => runQuick(input, { ...start, ...state }, ctx);

describe("quick bar", () => {
  it("reads gold, level, HP and round in one line", () => {
    const r = run("52 l7 h64 4-2");
    expect(r.ok).toBe(true);
    expect(r.state).toMatchObject({ gold: 52, level: 7, hp: 64, stage: "4-2" });
    expect(run("g30 lv6 hp80 30g").state).toMatchObject({ gold: 30, level: 6, hp: 80 });
  });

  it("rejects out-of-range numbers and rounds that do not exist", () => {
    expect(run("250").ok).toBe(true);
    expect(run("251").ok).toBe(false);
    expect(run("l11").ok).toBe(false);
    expect(run("h101").ok).toBe(false);
    expect(run("9-9").ok).toBe(false);
  });

  it("matches names however they are typed, over several words, and by prefix", () => {
    const r = run("kha'zix KHAZIX rek sai master yi");
    expect(r.state.board).toEqual(["DA_18_KhaZix", "DA_18_RekSai", "DA_18_MasterYi_AD"]);
    expect(r.steps.map((s) => s.ok)).toEqual([true, false, true, true]); // the second Kha'Zix is already on the board
    expect(run("tear of the goddess infinity edge guinsoo").state).toMatchObject({
      components: { TearOfTheGoddess: 1 },
      items: ["DA_InfinityEdge", "DA_GuinsoosRageblade"],
    });
  });

  it("knows the shorthand players type", () => {
    expect(run("bf bf glove rod").state.components).toEqual({ BFSword: 2, SparringGloves: 1, NeedlesslyLargeRod: 1 });
    expect(run("ie").state.items).toEqual(["DA_InfinityEdge"]);
    expect(run("lunar spat").state.items).toEqual(["DA_18_EmblemLunar"]);
  });

  it("tells same-name augments apart by champion or tier words, including + upgrades", () => {
    const id = (typed: string) => ctx.lexicon.exact(normalize(typed)).map((e) => e.id);
    expect(id("Beast Within")).toHaveLength(2);
    expect(id("sivir beast within")).toEqual(["DA_18_PrimalAugment_Sivir"]);
    expect(id("Nidalee Beast Within+")).toEqual(["DA_18_PrimalAugmentPlus_Nidalee"]);
    expect(id("tons of stats")).toHaveLength(2);
    expect(id("prismatic tons of stats")).toEqual(["DA_TonsOfStatsII"]);
    expect(id("tons of stats I")).toEqual(["DA_TonsOfStatsI"]);
  });

  it("uses up the components of an item it can craft, unless told not to", () => {
    const held = { components: { BFSword: 1, SparringGloves: 1, RecurveBow: 1 } };
    const crafted = run("ie", held);
    expect(crafted.state.components).toEqual({ RecurveBow: 1 });
    expect(crafted.steps[0].text).toMatch(/uses/);
    expect(run("+ie", held).state.components).toEqual(held.components);
    // Missing a component: it came from elsewhere, so nothing is used up.
    expect(run("ie", { components: { BFSword: 1 } }).state.components).toEqual({ BFSword: 1 });
    // Two of the same component.
    expect(run("deathblade", { components: { BFSword: 2 } }).state.components).toEqual({});
  });

  it("removes with a minus and says when there is nothing to remove", () => {
    expect(run("-bf", { components: { BFSword: 2 } }).state.components).toEqual({ BFSword: 1 });
    expect(run("-bf").ok).toBe(false);
    expect(run("-ie", { items: ["DA_InfinityEdge", "DA_InfinityEdge"] }).state.items).toEqual(["DA_InfinityEdge"]);
  });

  it("refuses a unit when the board is full, and drops units when the level falls", () => {
    const full = { level: 2, board: ["DA_18_Akali", "DA_18_Camille"] };
    expect(run("leona", full).ok).toBe(false);
    const down = run("l3", { level: 4, board: ["DA_18_Akali", "DA_18_Camille", "DA_18_Leona", "DA_18_Ornn"] });
    expect(down.state.board).toHaveLength(3);
    expect(down.steps[0].text).toMatch(/drops Ornn/);
  });

  it("gives one extra board slot per Tactician's item, and takes it back when the item goes", () => {
    const board = ["DA_18_Akali", "DA_18_Camille", "DA_18_Leona"];
    const crowned = { level: 3, board, items: ["DA_TacticiansCrown"] };
    const four = run("ornn", crowned);
    expect(four.ok).toBe(true);
    expect(four.state.board).toHaveLength(4);
    expect(run("ornn", { level: 3, board }).ok).toBe(false);

    const both = { level: 3, board: [...board, "DA_18_Ornn"], items: ["DA_TacticiansCape", "DA_TacticiansShield"] };
    expect(run("leblanc", both).state.board).toHaveLength(5);

    const lost = run("-tactician's crown", { ...crowned, board: [...board, "DA_18_Ornn"] });
    expect(lost.state.items).toEqual([]);
    expect(lost.state.board).toEqual(board);
    expect(lost.steps[0].text).toMatch(/drops Ornn/);
    // Levelling down still counts the crown.
    expect(run("l2", { ...crowned, level: 4, board: [...board, "DA_18_Ornn"] }).state.board).toEqual(board);
  });

  it("crafts Tactician's items from Spatulas and Frying Pans", () => {
    const r = run("tactician's crown", { components: { Spatula: 2 } });
    expect(r.state.items).toEqual(["DA_TacticiansCrown"]);
    expect(r.state.components).toEqual({});
  });

  it("fills augment picks in order and removes later picks with an earlier one", () => {
    const r = run("caretakers ally pandoras bench");
    expect(r.state.augments).toEqual(["DA_18_CaretakersAlly", "DA_PandorasBench"]);
    expect(r.steps[1].text).toMatch(/3-2 augment/);
    expect(run("-caretakers ally", { augments: r.state.augments }).state.augments).toEqual([]);
  });

  it("only takes an augment the next selection can offer, skipping one it can't", () => {
    // No Scout No Pivot is a 2-1 augment only.
    expect(run("no scout no pivot").state.augments).toEqual(["DA_NoScoutNoPivot"]);
    // Skipped, not an error, so the rest of a line still applies (player's call, 2026-12-23).
    const late = run("no scout no pivot", { augments: ["DA_18_CaretakersAlly"] });
    expect(late.ok).toBe(false);
    expect(late.steps[0]).toEqual({ text: "NO SCOUT NO PIVOT isn't offered at 3-2, so it's skipped", ok: true, skipped: true });
    expect(late.state.augments).toEqual(["DA_18_CaretakersAlly"]);
    const withGold = run("no scout no pivot 30", { augments: ["DA_18_CaretakersAlly"] });
    expect(withGold.ok).toBe(true);
    expect(withGold.state.gold).toBe(30);
    expect(withGold.state.augments).toEqual(["DA_18_CaretakersAlly"]);
    expect(augmentProblem({ augments: ["DA_18_CaretakersAlly"] }, "DA_NoScoutNoPivot", ctx)).toMatch(/3-2/);
    expect(augmentProblem({ augments: [] }, "DA_NoScoutNoPivot", ctx)).toBeNull();
  });

  it("picks the base augment over its upgrades, and flags real ambiguity", () => {
    expect(run("heroic grab").state.augments).toEqual(["DA_HeroicGrabBag"]);
    const vague = run("beast within");
    expect(vague.ok).toBe(false);
    expect(vague.steps[0].text).toMatch(/could be/);
  });

  it("flags words it does not know and changes nothing for them", () => {
    const r = run("38 zzzz");
    expect(r.ok).toBe(false);
    expect(r.steps.map((s) => s.ok)).toEqual([true, false]);
  });

  it("treats a lone u as undo", () => {
    expect(run("u").undo).toBe(true);
    expect(run("undo").undo).toBe(true);
  });
});

describe("next round", () => {
  it("starts at 2-1 and moves one round on", () => {
    expect(advanceRound(start, economyModel).stage).toBe("2-1");
    expect(advanceRound({ ...start, stage: "3-2" }, economyModel).stage).toBe("3-3");
  });

  it("adds a round's income and marks gold as an estimate", () => {
    const next = advanceRound({ ...start, stage: "3-2", gold: 34 }, economyModel);
    expect(next).toMatchObject({ gold: 42, goldEstimated: true });
    expect(run("n 50", { stage: "3-2", gold: 34 }).state).toMatchObject({ stage: "3-3", gold: 50, goldEstimated: false });
  });

  it("skips the carousel, which doesn't count for the economy, and pays nothing without a known gold", () => {
    expect(advanceRound({ ...start, stage: "3-3", gold: 34 }, economyModel)).toMatchObject({ stage: "3-5", gold: 42 });
    expect(advanceRound({ ...start, stage: "3-2" }, economyModel).gold).toBeNull();
  });

  it("pays 4 base gold moving on from 2-1, and 5 from 2-2 on", () => {
    expect(advanceRound({ ...start, stage: "2-1", gold: 10 }, economyModel)).toMatchObject({ stage: "2-2", gold: 15 });
    expect(advanceRound({ ...start, stage: "2-2", gold: 10 }, economyModel)).toMatchObject({ stage: "2-3", gold: 16 });
  });

  it("adds streak gold for the current streak, which a plain next round leaves as it is", () => {
    const next = advanceRound({ ...start, stage: "3-2", gold: 34, streak: { kind: "loss", count: 3 } }, economyModel);
    expect(next).toMatchObject({ gold: 43, streak: { kind: "loss", count: 3 } });
    expect(advanceRound({ ...start, stage: "3-2", gold: 34 }, economyModel)).not.toHaveProperty("streak");
  });

  it("after a won combat: the win streak grows (or starts at 1), +1 gold, then the income pays the new streak", () => {
    const on = { ...start, stage: "3-2", gold: 34, streak: { kind: "win" as const, count: 4 } };
    // 34 + 5 base + 3 interest + 2 for a 5-streak + 1 for the win.
    expect(advanceRound(on, economyModel, "won")).toMatchObject({ stage: "3-3", gold: 45, streak: { kind: "win", count: 5 } });
    const off = { ...on, streak: { kind: "loss" as const, count: 6 } };
    expect(advanceRound(off, economyModel, "won")).toMatchObject({ gold: 43, streak: { kind: "win", count: 1 } });
    expect(advanceRound({ ...on, streak: undefined }, economyModel, "won").streak).toEqual({ kind: "win", count: 1 });
  });

  it("after a lost combat: the loss streak grows (or starts at 1), with no win gold, and stops at 20", () => {
    const on = { ...start, stage: "3-2", gold: 34, streak: { kind: "loss" as const, count: 1 } };
    expect(advanceRound(on, economyModel, "lost")).toMatchObject({ gold: 43, streak: { kind: "loss", count: 2 } });
    const off = { ...on, streak: { kind: "win" as const, count: 3 } };
    expect(advanceRound(off, economyModel, "lost")).toMatchObject({ gold: 42, streak: { kind: "loss", count: 1 } });
    expect(advanceRound({ ...on, streak: { kind: "loss", count: 20 } }, economyModel, "lost").streak).toEqual({
      kind: "loss",
      count: 20,
    });
  });

  it("after a lost combat: takes the stage's base damage off HP, never below 0; a win or next round doesn't", () => {
    const at = (stage: string, hp: number | null) => ({ ...start, stage, gold: 10, hp });
    // The damage is for the stage the combat was in, not the one it moves on to (3-7 → 4-1 still takes stage 3's 6).
    expect(advanceRound(at("2-5", 80), economyModel, "lost").hp).toBe(78);
    expect(advanceRound(at("3-7", 80), economyModel, "lost")).toMatchObject({ stage: "4-1", hp: 74 });
    expect(advanceRound(at("4-2", 80), economyModel, "lost").hp).toBe(73);
    expect(advanceRound(at("5-1", 80), economyModel, "lost").hp).toBe(70);
    expect(advanceRound(at("6-1", 80), economyModel, "lost").hp).toBe(68);
    expect(advanceRound(at("7-1", 80), economyModel, "lost").hp).toBe(63);
    expect(advanceRound(at("6-1", 5), economyModel, "lost").hp).toBe(0);
    expect(advanceRound(at("4-2", null), economyModel, "lost").hp).toBeNull();
    expect(advanceRound(at("4-2", 80), economyModel, "won").hp).toBe(80);
    expect(advanceRound(at("4-2", 80), economyModel).hp).toBe(80);
  });

  it("sets a unit's star level with a trailing 1, 2 or 3, adding or upgrading it", () => {
    const added = run("kha zix2 ahri");
    expect(added.ok).toBe(true);
    expect(added.state.board).toEqual(["DA_18_KhaZix", "DA_18_Ahri"]);
    expect(added.state.stars).toEqual({ DA_18_KhaZix: 2 });

    const upgraded = run("khazix3", added.state);
    expect(upgraded.ok).toBe(true);
    expect(upgraded.state.stars).toEqual({ DA_18_KhaZix: 3 });
    expect(run("khazix1", upgraded.state).state.stars).toEqual({});
    expect(run("khazix3", upgraded.state).ok).toBe(false);
  });

  it("forgets a unit's star level when it leaves the board", () => {
    const state = { board: ["DA_18_KhaZix", "DA_18_Ahri"], stars: { DA_18_KhaZix: 3 as const, DA_18_Ahri: 2 as const } };
    expect(run("-khazix", state).state.stars).toEqual({ DA_18_Ahri: 2 });
    expect(run("l2", { ...state, board: ["DA_18_Ahri", "DA_18_RekSai", "DA_18_KhaZix"] }).state.stars).toEqual({
      DA_18_Ahri: 2,
    });
  });

  it("rejects a star level on anything but a unit being added", () => {
    expect(run("bf2").ok).toBe(false);
    expect(run("-khazix2", { board: ["DA_18_KhaZix"] }).ok).toBe(false);
    expect(run("khazix4").ok).toBe(false);
  });

  it("leaves the digits of commands alone", () => {
    expect(run("l2 h3 g2 3-2").state).toMatchObject({ level: 2, hp: 3, gold: 2, stage: "3-2" });
    expect(run("rek2").state).toMatchObject({ board: ["DA_18_RekSai"], stars: { DA_18_RekSai: 2 } });
  });
});

describe("tab completion", () => {
  const complete = (input: string) => {
    const c = quickCompletions(input, ctx.lexicon);
    return c && applyCompletion(input, c, c.options[0].name);
  };

  it("finishes the last word with the first suggestion", () => {
    expect(complete("52 kha")).toBe("52 Kha'Zix");
    expect(complete("bf rek")).toBe("bf Rek'Sai");
  });

  it("finishes a name spread over several words", () => {
    expect(complete("tear of")).toBe("Tear Of The Goddess");
  });

  it("keeps a remove or keep-components sign", () => {
    expect(complete("-rek")).toBe("-Rek'Sai");
    expect(complete("+infinity")).toBe("+Infinity Edge");
  });

  it("offers shorter names first, without repeats", () => {
    const options = quickCompletions("heroic", ctx.lexicon, 5)!.options.map((o) => o.name);
    expect(new Set(options).size).toBe(options.length);
    const lengths = options.map((o) => normalize(o).length);
    expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
  });

  it("keeps a star level typed after the partial name, and offers only units for it", () => {
    expect(complete("kha2")).toBe("Kha'Zix2");
    expect(complete("52 rek3")).toBe("52 Rek'Sai3");
    const options = quickCompletions("ra2", ctx.lexicon, Infinity)?.options ?? [];
    expect(options.every((o) => o.type === "unit")).toBe(true);
  });

  it("drops options the line cannot take", () => {
    const taken = { augments: ["DA_18_CaretakersAlly"] };
    const accept = (o: { type: string; id: string }) => o.type !== "augment" || !augmentProblem(taken, o.id, ctx);
    const names = (input: string, ok?: typeof accept) =>
      (quickCompletions(input, ctx.lexicon, Infinity, ok)?.options ?? []).map((o) => o.name);
    expect(names("no scout")).toContain("NO SCOUT NO PIVOT");
    expect(names("no scout", accept)).not.toContain("NO SCOUT NO PIVOT");
    // Not "Scuttlecrab" for the last word alone.
    expect(quickCompletions("no sc", ctx.lexicon, 3, accept)).toBeNull();
  });

  it("offers nothing after a space, a full name, or a single letter", () => {
    expect(quickCompletions("kha ", ctx.lexicon)).toBeNull();
    expect(quickCompletions("khazix2", ctx.lexicon)).toBeNull();
    expect(quickCompletions("ahri", ctx.lexicon)).toBeNull();
    expect(quickCompletions("ie", ctx.lexicon)).toBeNull();
    expect(quickCompletions("k", ctx.lexicon)).toBeNull();
    expect(quickCompletions("", ctx.lexicon)).toBeNull();
  });
});
