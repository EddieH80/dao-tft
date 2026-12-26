import { describe, expect, it } from "vitest";
import { catalog, comps } from "@/data";
import { knownOnly } from "./savedGame";

// Live Set 19 data against a game saved while the app was on Set 18.
describe("knownOnly", () => {
  const slugs = new Set(comps.map((c) => c.slug));
  const component = catalog.componentIds[0];
  const item = catalog.holdables[0].id;
  const augment = catalog.snapshot.augments[0].id;

  it("drops Set 18 units, items, augments and comps from a saved game, and keeps Set 19 ones", () => {
    const saved = {
      components: { [component]: 2, TFT18_Gone: 1 },
      items: [item, "DA_Item18_Gone"],
      board: ["DA_Gromp18_AP", "DA_Lillia19"],
      stars: { DA_Gromp18_AP: 2 as const, DA_Lillia19: 3 as const },
      augments: [augment, "da_set18_gone", augment],
      opponents: [comps[0].slug, "veigar-reroll", null],
      level: 7,
    };
    expect(knownOnly(saved, catalog, slugs)).toEqual({
      components: { [component]: 2 },
      items: [item],
      board: ["DA_Lillia19"],
      stars: { DA_Lillia19: 3 },
      augments: [augment],
      opponents: [comps[0].slug, null, null],
      level: 7,
    });
  });

  it("keeps a known galaxy and drops an unknown one", () => {
    expect(knownOnly({ galaxy: "galaxy-golden-gala" }, catalog, slugs)).toEqual({ galaxy: "galaxy-golden-gala" });
    expect(knownOnly({ galaxy: "galaxy-gone" }, catalog, slugs)).toEqual({ galaxy: null });
  });

  it("leaves a save with nothing unknown as it was, and copes with missing fields", () => {
    const saved = { board: ["DA_Neeko19"], stars: {}, augments: [augment] };
    expect(knownOnly(saved, catalog, slugs)).toEqual(saved);
    expect(knownOnly({}, catalog, slugs)).toEqual({});
  });

  it("keeps a saved streak within 0-20 and drops a malformed one, so the store's default takes over", () => {
    const keep = { streak: { kind: "loss" as const, count: 20 } };
    expect(knownOnly(keep, catalog, slugs)).toEqual(keep);
    for (const streak of [
      { kind: "loss" as const, count: 21 },
      { kind: "win" as const, count: -1 },
      { kind: "win" as const, count: 2.5 },
      { kind: "draw" as unknown as "win", count: 3 },
    ]) {
      expect(knownOnly({ streak }, catalog, slugs)).toEqual({});
    }
  });

  it("keeps hexes for units still on the board and drops the rest", () => {
    const saved = {
      board: ["DA_Gromp18_AP", "DA_Lillia19", "DA_Neeko19"],
      positions: { DA_Gromp18_AP: 3, DA_Lillia19: 9, DA_Neeko19: 28 },
    };
    expect(knownOnly(saved, catalog, slugs)).toEqual({
      board: ["DA_Lillia19", "DA_Neeko19"],
      stars: {},
      positions: { DA_Lillia19: 9 },
    });
  });
});
