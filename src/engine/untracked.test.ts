import { describe, expect, it } from "vitest";
// Live Set 19 data: Blind Box is a Set 19 augment (src/data/untracked-augments.json).
import { aliases, augmentStages, catalog, economyModel, untrackedAugments } from "@/data";
import { QuickLexicon, runQuick, type QuickContext, type QuickState } from "./quick";

const ctx: QuickContext = {
  catalog,
  lexicon: new QuickLexicon(catalog, aliases),
  model: economyModel,
  augmentRounds: augmentStages.map((s) => ({ stage: s.stage, augments: new Set(s.augments.map((a) => a.id)) })),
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
  galaxy: null,
};
const run = (input: string, state: Partial<QuickState> = {}) => runQuick(input, { ...start, ...state }, ctx);

describe("untracked augments (Blind Box)", () => {
  it("are known augments and never offered at a selection", () => {
    expect(untrackedAugments.augments.length).toBeGreaterThan(0);
    for (const { id } of untrackedAugments.augments) {
      expect(catalog.hasAugment(id)).toBe(true);
      expect(catalog.untrackedReason(id)).not.toBeNull();
      for (const s of augmentStages) expect(s.augments.some((a) => a.id === id)).toBe(false);
    }
  });

  it("resolve by name without asking which tier, and change nothing", () => {
    const r = run("blind box");
    expect(r.steps).toHaveLength(1);
    expect(r.steps[0]).toMatchObject({ ok: true, skipped: true });
    expect(r.steps[0].text).toMatch(/Blind Box isn't tracked/);
    expect(r.state.augments).toEqual([]);
    // Nothing else on the line, so there is nothing to apply.
    expect(r.ok).toBe(false);
  });

  it("don't block the rest of the line", () => {
    const r = run("blind box 40 bow");
    expect(r.ok).toBe(true);
    expect(r.state.gold).toBe(40);
    expect(r.state.components).toEqual({ RecurveBow: 1 });
    expect(r.state.augments).toEqual([]);
  });
});

describe("augments a selection can't offer", () => {
  const notAt21 = "da_duplicatordeal";

  it("Duplicator Deal is a known augment that 2-1 doesn't offer", () => {
    expect(catalog.hasAugment(notAt21)).toBe(true);
    expect(augmentStages[0].augments.some((a) => a.id === notAt21)).toBe(false);
  });

  it("are skipped, and the rest of the line still applies", () => {
    const r = run("duplicator deal 30 bow");
    expect(r.ok).toBe(true);
    const skipped = r.steps.filter((s) => s.skipped);
    expect(skipped).toHaveLength(1);
    expect(skipped[0].text).toMatch(/Duplicator Deal isn't offered at 2-1/);
    expect(r.state.augments).toEqual([]);
    expect(r.state.gold).toBe(30);
    expect(r.state.components).toEqual({ RecurveBow: 1 });
  });

  it("an augment the selection offers is still taken", () => {
    const offered = augmentStages[0].augments[0].id;
    const name = catalog.augmentName(offered);
    const r = runQuick(name, start, ctx);
    if (r.ok) expect(r.state.augments).toEqual([offered]);
    else expect(r.steps.some((s) => s.skipped)).toBe(false);
  });

  it("an augment already taken is still an error, not a skip", () => {
    const offered = augmentStages[0].augments.find((a) => run(catalog.augmentName(a.id)).ok)!.id;
    const r = run(catalog.augmentName(offered), { augments: [offered] });
    expect(r.ok).toBe(false);
    expect(r.steps.some((s) => s.skipped)).toBe(false);
  });
});
