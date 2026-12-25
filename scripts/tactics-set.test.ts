import { describe, expect, it } from "vitest";
import { buildSnapshot, parseDataJs, parsePatch, parseTraitMarkers, parseUnitCards, type TacticsData, type UnitCard } from "./tactics-set";

// Inputs shaped like tactics.tools' markup and data.js (2026-12-22), trimmed to what the parsers read.
const unitCard = (id: string, name: string, cost: number, traits: string[]) =>
  `<a class="no-webkit-preview" href="/info/set-190/units/${id}"><div class="relative"><div class="flex font-montserrat font-semibold rounded-[3px] css-7wiopk">${name}<div class="flex items-end text-[16px]">${cost}<img alt="gold" src="g.png"/></div></div>` +
  `<img alt="${name}" src="face.jpg"/>` +
  traits.map((t, i) => `<div class="flex"><img alt="${t} ${i}" class="aspect-square" src="t.svg"/><div>${t}</div></div>`).join("") +
  `</div></a>`;
const traitCard = (id: string, tiers: string[]) =>
  `<a class="no-webkit-preview" href="/info/set-190/traits/${id}"><h3>${id}</h3></a><div>` +
  tiers.map((t) => `<div><span class=""><span>${t}</span></span></div>`).join("") +
  `</div>`;

const COMPONENTS = ["BFSword", "RecurveBow", "NeedlesslyLargeRod", "TearOfTheGoddess", "ChainVest", "NegatronCloak", "GiantsBelt", "SparringGloves", "Spatula", "FryingPan"];

function data(over: Partial<TacticsData> = {}): TacticsData {
  return {
    units: { DA_Elise19: { name: "Elise" }, DA_AkaliKDA19: { name: "Akali" }, DA_Akali_TrueDamage19: { name: "Akali" }, DA_Sona19: { name: "Sona" } },
    traits: {
      DA_IonicSpark19: { name: "Ionic Spark" },
      DA_KDA19: { name: "K/DA" },
      DA_TrueDamage19: { name: "True Damage" },
      DA_Sona19_UniqueTrait: { name: "Composer" },
      DA_Frontman19: { name: "R&amp;B" },
    },
    items: {
      ...Object.fromEntries(COMPONENTS.map((c, i) => [`DA_Component_${c}`, { id: i, name: c, from: [], tags: ["Component"] }])),
      DA_InfinityEdge: { id: 20, name: "Infinity Edge", from: [8, 1], tags: ["Craftable"] },
      DA_KDA19_Emblem: { id: 21, name: "K/DA Emblem", from: [9, 3], tags: ["CraftableEmblem"] },
      DA_TacticiansCrown: { id: 22, name: "Tacticians Crown", from: [9, 9], tags: ["Other"] },
      DA_Jazz19_Emblem: { id: 23, name: "Jazz Emblem", from: [], tags: ["ElusiveEmblem"] },
      DA_Artifact_VoidGauntlet: { id: 24, name: "Void Gauntlet", from: [], tags: ["Artifact"] },
      // Names can differ in case from their base item's (tactics.tools has "Hand Of Justice", "Radiant Hand of Justice").
      DA_InfinityEdgeRadiant: { id: 25, name: "Radiant Infinity edge", from: [], tags: ["Radiant"] },
      DA_Reforger: { id: 26, name: "Reforger", from: [], tags: ["Consumable"] },
      DA_RadiantLuckyItemChest: { id: 27, name: "Radiant Lucky Item Chest", from: [], tags: ["Radiant"] },
    },
    augments: {
      da_19_aimhigh: { name: "Aim High", rank: 2, picks: [false, false, true] },
      da_cheatcode: { name: "Cheat Code", rank: 3, picks: [true, true, false] },
      da_familyheirlooms: { name: "Family Heirlooms", rank: 1, picks: [false, false, false] },
    },
    ...over,
  };
}
const cards: UnitCard[] = [
  { id: "da_elise19", name: "Elise", cost: 1, traits: ["Ionic Spark", "R&B"] },
  { id: "da_akalikda19", name: "Akali", cost: 5, traits: ["K/DA"] },
  { id: "da_akali_truedamage19", name: "Akali", cost: 5, traits: ["True Damage"] },
  { id: "da_sona19", name: "Sona", cost: 7, traits: ["Composer"] },
];
const markers = parseTraitMarkers(
  traitCard("da_ionicspark19", ["(3) 100", "(5) 225", "(5) 225 again", "(7) 400"]) +
    traitCard("da_kda19", ["(3&lt;img id=&quot;icon.Star&quot;/&gt;) POP/STARS", "(5&lt;img id=&quot;icon.Star&quot;/&gt;) DRUM GO DUM"]) +
    traitCard("da_truedamage19", ["3) A-side", "5) more", "3) B-side", "5) more"]) +
    traitCard("da_frontman19", ["(2) a", "(4) b"]),
  19,
);
const opts = { set: 19, source: "test", fetchedAt: "2026-12-22" };

describe("tactics.tools parsers", () => {
  it("reads data.js's JSON payload", () => {
    const js = "window.data19 = JSON.parse(`" + JSON.stringify(data()) + "`)";
    expect(parseDataJs(js).units.DA_Elise19.name).toBe("Elise");
    expect(() => parseDataJs("window.x = {}")).toThrow(/no JSON\.parse/);
    expect(() => parseDataJs("JSON.parse(`" + JSON.stringify({ ...data(), augments: {} }) + "`)")).toThrow(/"augments" is missing or empty/);
  });

  it("reads each unit card's cost and traits, decoding entities", () => {
    const html = unitCard("da_elise19", "Elise", 1, ["Ionic Spark", "R&amp;B"]) + unitCard("da_kaisa19", "Kai&#x27;Sa", 4, ["Rock"]);
    expect(parseUnitCards(html, 19)).toEqual([
      { id: "da_elise19", name: "Elise", cost: 1, traits: ["Ionic Spark", "R&B"] },
      { id: "da_kaisa19", name: "Kai'Sa", cost: 4, traits: ["Rock"] },
    ]);
  });

  it("reads trait tiers: plain, without the opening parenthesis, repeated, or by star level", () => {
    expect(markers.get("da_ionicspark19")).toEqual({ counts: [3, 5, 7], starLevels: false });
    expect(markers.get("da_kda19")).toEqual({ counts: [3, 5], starLevels: true });
    expect(markers.get("da_truedamage19")).toEqual({ counts: [3, 5, 3, 5], starLevels: false });
  });

  it("reads the patch from the patch-notes link", () => {
    expect(parsePatch('<a href="/info/patch-notes/19.2">Patch Notes</a>')).toBe("19.2");
    expect(parsePatch("<a>none</a>")).toBeNull();
  });
});

describe("buildSnapshot", () => {
  const { snapshot, pools, dropped, notes } = buildSnapshot(data(), cards, markers, opts);

  it("maps components and recipes (1-based component positions)", () => {
    expect(snapshot.components.map((c) => c.id)).toEqual(COMPONENTS);
    expect(snapshot.items).toEqual([
      expect.objectContaining({ id: "DA_InfinityEdge", kind: "item", components: ["BFSword", "SparringGloves"] }),
      expect.objectContaining({ id: "DA_KDA19_Emblem", kind: "emblem", components: ["NeedlesslyLargeRod", "Spatula"] }),
      expect.objectContaining({ id: "DA_TacticiansCrown", name: "Tactician's Crown", kind: "emblem", components: ["Spatula", "Spatula"] }),
    ]);
  });

  it("keeps artifacts and uncraftable emblems; leaves out radiants and consumables", () => {
    expect(snapshot.uncraftables.map((u) => [u.id, u.kind])).toEqual([
      ["DA_Jazz19_Emblem", "emblem"],
      ["DA_Artifact_VoidGauntlet", "artifact"],
    ]);
  });

  it("lists radiant items apart, each tied to the completed item it upgrades (case aside); one with no such item is left out", () => {
    expect(snapshot.radiants).toEqual([
      {
        id: "DA_InfinityEdgeRadiant",
        name: "Radiant Infinity edge",
        base: "DA_InfinityEdge",
        icon: expect.stringContaining("DA_InfinityEdgeRadiant"),
      },
    ]);
  });

  it("keeps every unit, 7-costs included, and tells two units with one name apart by trait", () => {
    expect(snapshot.units.map((u) => [u.id, u.name, u.cost])).toEqual([
      ["DA_Elise19", "Elise", 1],
      ["DA_AkaliKDA19", "Akali (K/DA)", 5],
      ["DA_Akali_TrueDamage19", "Akali (True Damage)", 5],
      ["DA_Sona19", "Sona", 7],
    ]);
    expect(dropped.units).toEqual([]);
  });

  it("keeps star-level tiers as star-level breakpoints, and gives out-of-order counts none, saying why", () => {
    const bp = Object.fromEntries(snapshot.traits.map((t) => [t.name, t.breakpoints]));
    expect(bp).toEqual({ "Ionic Spark": [3, 5, 7], "K/DA": [3, 5], "True Damage": [], Composer: [1], "R&B": [2, 4] });
    expect(snapshot.traits.filter((t) => t.countsStars).map((t) => t.name)).toEqual(["K/DA"]);
    expect(notes).toEqual([expect.stringMatching(/^True Damage: .*out of order/)]);
  });

  it("builds each selection's pool from picks, with tiers from rank", () => {
    expect(pools).toEqual([
      { stage: "2-1", augments: [{ id: "da_cheatcode", tier: "prismatic" }] },
      { stage: "3-2", augments: [{ id: "da_cheatcode", tier: "prismatic" }] },
      { stage: "4-2", augments: [{ id: "da_19_aimhigh", tier: "gold" }] },
    ]);
    expect(snapshot.augments.map((a) => a.id)).toEqual(["da_19_aimhigh", "da_cheatcode"]);
    expect(dropped.augments).toEqual(["Family Heirlooms (da_familyheirlooms)"]);
  });

  it("fails loudly when the sources stop lining up", () => {
    expect(() => buildSnapshot(data(), cards.slice(1), markers, opts)).toThrow(/3 unit cards for 4 units/);
    // A trait two units share needs counts; only a one-unit trait defaults to [1].
    const shared = cards.map((c) => (c.id === "da_akalikda19" ? { ...c, traits: [...c.traits, "Ionic Spark"] } : c));
    expect(() => buildSnapshot(data(), shared, new Map(), opts)).toThrow(/trait Ionic Spark has no breakpoints/);
    const items = { ...data().items, DA_Bad: { id: 30, name: "Bad", from: [11, 1], tags: ["Craftable"] } };
    expect(() => buildSnapshot(data({ items }), cards, markers, opts)).toThrow(/component 11; there are 10/);
    expect(() => buildSnapshot(data({ augments: { da_x: { name: "X", rank: 4, picks: [true, false, false] } } }), cards, markers, opts)).toThrow(/rank 4/);
  });
});
