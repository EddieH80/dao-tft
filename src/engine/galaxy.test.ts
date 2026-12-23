import { describe, expect, it } from "vitest";
// Live Set 19 data: galaxies exist only there (src/data/galaxies.json).
import {
  aliases,
  augmentStages,
  catalog,
  comps,
  economyModel,
  engine,
  galaxies,
  galaxyEffects,
  galaxyRules,
} from "@/data";
import { validateGalaxyRules } from "./galaxies";
import { isRuledOut } from "./router";
import type { GameState } from "./types";
import { validateAliases } from "@/data/validate";
import { QuickLexicon, normalize, runQuick, type QuickContext, type QuickState } from "./quick";

const ctx: QuickContext = {
  catalog,
  lexicon: new QuickLexicon(catalog, aliases),
  model: economyModel,
  augmentRounds: augmentStages.map((s) => ({
    stage: s.stage,
    augments: new Set(s.augments.map((a) => a.id)),
  })),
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

describe("galaxies", () => {
  it("are all in the catalog, and each name resolves to its galaxy alone", () => {
    expect(galaxies.galaxies).toHaveLength(25);
    for (const g of galaxies.galaxies) {
      expect(catalog.hasGalaxy(g.id)).toBe(true);
      expect(ctx.lexicon.exact(normalize(g.name)).map((e) => [e.type, e.id])).toEqual([["galaxy", g.id]]);
    }
  });

  it("are set by naming one in the quick bar, replacing an earlier one", () => {
    const r = run("golden gala");
    expect(r.ok).toBe(true);
    expect(r.state.galaxy).toBe("galaxy-golden-gala");
    expect(r.steps.map((s) => s.text)).toEqual(["Galaxy: Golden Gala"]);
    expect(run("gwen's gifts 30", { galaxy: "galaxy-golden-gala" }).state).toMatchObject({
      galaxy: "galaxy-gwens-gifts",
      gold: 30,
    });
  });

  it("are removed with -name, and Gwen's Gifts doesn't read as the unit Gwen", () => {
    expect(run("-golden gala", { galaxy: "galaxy-golden-gala" }).state.galaxy).toBeNull();
    expect(run("-golden gala").ok).toBe(false);
    expect(run("gwens gifts").state).toMatchObject({
      galaxy: "galaxy-gwens-gifts",
      board: [],
    });
  });

  it("can be alias targets", () => {
    expect(validateAliases({ aliases: { gala: "galaxy-golden-gala" } } as never, catalog)).toEqual([]);
  });
});

describe("galaxy rules (src/data/galaxy-rules.json)", () => {
  const effect = (galaxy: string, slug: string) => galaxyEffects.get(galaxy)?.get(slug);
  const slugs = (pred: (c: (typeof comps)[number]) => boolean) => comps.filter(pred).map((c) => c.slug);
  const heroComps = slugs((c) => (c.academyAugments ?? []).some((a) => /_heroaugment$/i.test(a)));

  it("list every galaxy, and only known galaxies and units", () => {
    expect(validateGalaxyRules(galaxyRules, catalog)).toEqual([]);
    expect(validateGalaxyRules({ ...galaxyRules, galaxies: {} }, catalog)).toHaveLength(25);
  });

  it("favor a style with the strength they name, and leave other comps alone", () => {
    for (const c of comps) {
      const e = effect("galaxy-cheaper-levels", c.slug);
      if (c.style === "fast-8" || c.style === "fast-9") expect(e?.bonus, c.slug).toBe(galaxyRules.strengths.favored);
      else expect(e, c.slug).toBeUndefined();
    }
    expect(effect("galaxy-2-cost-start", slugs((c) => c.style === "reroll-2")[0])?.bonus).toBe(
      galaxyRules.strengths.slight,
    );
    expect(galaxyEffects.get("galaxy-golden-gala")?.size).toBe(0);
  });

  it("give a comp matching two rules of one galaxy the bonus once (Reroll Subscription: reroll, or Seraphine)", () => {
    const seraphine = slugs((c) => c.endBoard.includes("DA_Seraphine19_Indie"));
    expect(seraphine.length).toBeGreaterThan(0);
    for (const slug of [...seraphine, ...slugs((c) => c.style.startsWith("reroll"))]) {
      expect(effect("galaxy-reroll-subscription", slug)?.bonus, slug).toBe(galaxyRules.strengths.favored);
      expect(effect("galaxy-reroll-subscription", slug)?.notes, slug).toHaveLength(1);
    }
  });

  it("rule out hero augment comps by tier: Augment Crescendo's gold ones, all of them for Prismatic Opener", () => {
    expect(heroComps).toHaveLength(7);
    const tierOf = (slug: string) => {
      const id = comps.find((c) => c.slug === slug)!.academyAugments!.find((a) => /_heroaugment$/i.test(a))!;
      return augmentStages[0].augments.find((a) => a.id === id)!.tier;
    };
    for (const slug of heroComps) {
      expect(effect("galaxy-prismatic-opener", slug)?.unplayable, slug).toHaveLength(1);
      const crescendo = effect("galaxy-augment-crescendo", slug)!;
      if (tierOf(slug) === "gold") expect(crescendo.unplayable, slug).toHaveLength(1);
      else expect(crescendo.bonus, slug).toBe(galaxyRules.strengths.tiny);
      expect(effect("galaxy-golden-prelude", slug)?.bonus ?? 0, slug).toBe(
        tierOf(slug) === "gold" ? galaxyRules.strengths.tiny : 0,
      );
    }
  });

  it("favor emblem comps under Emblem Ensemble", () => {
    const emblem = slugs((c) => c.keyItems.some((k) => catalog.holdable(k.item)?.kind === "emblem"));
    expect([...galaxyEffects.get("galaxy-emblem-ensemble")!.keys()].sort()).toEqual(emblem.sort());
  });

  it("move the ranking: a galaxy's bonus is added to the score, and a ruled-out comp drops to the bottom", () => {
    const state: GameState = {
      components: {},
      items: [],
      board: [],
      stars: {},
      augments: [],
      scout: { contested: {} },
      level: 4,
      gold: null,
      hp: null,
      stage: null,
    };
    const plain = new Map(engine.rank(state).map((r) => [r.comp.slug, r]));
    const fast = engine.rank({ ...state, galaxy: "galaxy-cheaper-levels" });
    for (const r of fast) expect(r.score - plain.get(r.comp.slug)!.score, r.comp.slug).toBeCloseTo(r.galaxyBonus);
    const opener = engine.rank({ ...state, galaxy: "galaxy-prismatic-opener" });
    const out = opener.filter(isRuledOut).map((r) => r.comp.slug);
    expect(out.sort()).toEqual([...heroComps].sort());
    expect(opener.slice(-out.length).every(isRuledOut)).toBe(true);
  });
});

describe("trait names (Emblem Ensemble)", () => {
  it("a bare trait name is its emblem", () => {
    const r = run("beach pop choreographer heartsteel");
    expect(r.ok).toBe(true);
    expect(r.state.items.map((id) => catalog.holdables.find((h) => h.id === id)?.name)).toEqual([
      "Beach Pop Emblem",
      "Choreographer Emblem",
      "Heartsteel Emblem",
    ]);
  });

  it("a trait name that is another thing's full name keeps meaning that thing", () => {
    expect(run("ionic spark").state.items.map((id) => catalog.holdables.find((h) => h.id === id)?.name)).toEqual([
      "Ionic Spark",
    ]);
    expect(run("superstar").state.galaxy).toBe("galaxy-superstar");
  });
});
