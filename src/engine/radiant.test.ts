import { describe, expect, it } from "vitest";
import type { Snapshot } from "@/data/schema";
import { claimHeld } from "./allocate";
import { Catalog } from "./catalog";
import { ITEM, TEST_COMPS, catalog as plainCatalog, economyModel, emptyState } from "./fixtures";
import { TftEngine } from "./router";

// The frozen Set 18 archive has no Radiant items, so the test adds two on top of it (the archive isn't edited).
const RADIANT_IE = "DA_InfinityEdgeRadiant";
const RADIANT_GS = "DA_GiantSlayer_Radiant";
const snapshot: Snapshot = {
  ...plainCatalog.snapshot,
  radiants: [
    { id: RADIANT_IE, name: "Radiant Infinity Edge", base: ITEM.infinityEdge, icon: "" },
    { id: RADIANT_GS, name: "Radiant Giant Slayer", base: ITEM.giantSlayer, icon: "" },
  ],
};
const catalog = new Catalog(snapshot);
const engine = new TftEngine(catalog, TEST_COMPS, undefined, economyModel);

const rankOf = (items: string[]) =>
  engine.rank({ ...emptyState(), items }).map((r) => [r.comp.slug, r.score, r.coverage, r.allocation.value]);

describe("Radiant items", () => {
  it("are holdable, listed as radiants, and count as their base item", () => {
    expect(catalog.holdable(RADIANT_IE)).toMatchObject({ name: "Radiant Infinity Edge", kind: "radiant" });
    expect(catalog.baseItem(RADIANT_IE)).toBe(ITEM.infinityEdge);
    expect(catalog.baseItem(ITEM.infinityEdge)).toBe(ITEM.infinityEdge);
    expect(catalog.isRadiant(RADIANT_IE)).toBe(true);
  });

  it("rank exactly like their base items for now (the player will tune their value later)", () => {
    expect(rankOf([RADIANT_IE, RADIANT_GS])).toEqual(rankOf([ITEM.infinityEdge, ITEM.giantSlayer]));
    expect(rankOf([RADIANT_IE, ITEM.warmogs])).toEqual(rankOf([ITEM.infinityEdge, ITEM.warmogs]));
  });

  it("fill their base item's slot and say so, so the card can name the Radiant one", () => {
    const sniper = engine.rank({ ...emptyState(), items: [RADIANT_IE] }).find((r) => r.comp.slug === "ad-sniper")!;
    expect(sniper.allocation.built).toEqual([
      expect.objectContaining({ item: ITEM.infinityEdge, held: true, heldAs: RADIANT_IE, uses: [] }),
    ]);
  });

  it("leave a plain copy to be claimed first, and an unclaimed one counts as its base item", () => {
    const targets = [
      { item: ITEM.infinityEdge, unit: "u", weight: 3, components: ["BFSword", "SparringGloves"] as [string, string] },
    ];
    const baseOf = (id: string) => catalog.baseItem(id);
    const { claimed, spare } = claimHeld(targets, [RADIANT_IE, ITEM.infinityEdge], baseOf);
    expect(claimed).toEqual([expect.not.objectContaining({ heldAs: expect.anything() })]);
    expect(spare).toEqual([ITEM.infinityEdge]);
  });
});
