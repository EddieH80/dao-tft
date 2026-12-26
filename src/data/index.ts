import { Catalog } from "@/engine/catalog";
import aliasesJson from "./aliases.json";
import { TftEngine } from "@/engine/router";
import augments21Json from "./augments-2-1.json";
import augments32Json from "./augments-3-2.json";
import augments42Json from "./augments-4-2.json";
import { applyCompAugments } from "./compAugments";
import compAugmentsJson from "./comp-augments.json";
import compsTftAcademy from "./comps-tftacademy.json";
import economyJson from "./economy.json";
import galaxiesJson from "./galaxies.json";
import galaxyRulesJson from "./galaxy-rules.json";
import { resolveGalaxyEffects, validateGalaxyRules } from "@/engine/galaxies";
import itemStatsJson from "./item-stats.json";
import untrackedAugmentsJson from "./untracked-augments.json";
import {
  AliasesSchema,
  CompAugmentsSchema,
  CompSchema,
  EconomyModelSchema,
  GalaxiesSchema,
  GalaxyRulesSchema,
  ItemStatsSchema,
  StageAugmentsSchema,
  UntrackedAugmentsSchema,
  type Comp,
  type Snapshot,
} from "./schema";
import snapshotJson from "./snapshot.json";
import { validateAliases, validateComps } from "./validate";

export const snapshot = snapshotJson as Snapshot;
/** Set 19's galaxies, hand-kept; a list for another set fails the build. */
export const galaxies = GalaxiesSchema.parse(galaxiesJson);
if (galaxies.set !== snapshot.set) throw new Error(`galaxies.json is for set ${galaxies.set}, the snapshot is set ${snapshot.set}`);
/** Augments the app ignores (Blind Box): kept out of the selection pools, and naming one changes nothing. */
export const untrackedAugments = UntrackedAugmentsSchema.parse(untrackedAugmentsJson);
if (untrackedAugments.set !== snapshot.set) {
  throw new Error(`untracked-augments.json is for set ${untrackedAugments.set}, the snapshot is set ${snapshot.set}`);
}
const unknownUntracked = untrackedAugments.augments.filter((a) => !snapshot.augments.some((s) => s.id === a.id));
if (unknownUntracked.length) {
  throw new Error(`Unknown untracked augments: ${unknownUntracked.map((a) => a.id).join(", ")}`);
}
export const catalog = new Catalog(snapshot, galaxies.galaxies, untrackedAugments.augments);

/** Components in the order the pickers and the bench show them: snapshot order, Spatula and Chain Vest swapped. */
export const COMPONENT_ORDER = (() => {
  const ids = [...catalog.componentIds];
  const a = ids.indexOf("Spatula");
  const b = ids.indexOf("ChainVest");
  if (a >= 0 && b >= 0) [ids[a], ids[b]] = [ids[b], ids[a]];
  return ids;
})();

// Parsing here means a malformed comp fails `next build` instead of reaching a player.
// Hand-written comps (src/data/comps/*.json) go here. None yet for Set 19: the Set 18 ones were
// removed with the move, and TFT Academy's tier list fills in until comps are written by hand.
const raw: unknown[] = [];
// Converted from TFT Academy's tier list by scripts/fetch-tftacademy.ts.
raw.push(...compsTftAcademy.comps);
const curatedKeyItems: Record<string, Comp["keyItems"]> = compsTftAcademy.curatedKeyItems;
const parsed: Comp[] = raw.map((c) => {
  const comp = CompSchema.parse(c);
  const extra = curatedKeyItems[comp.slug] ?? [];
  return extra.length ? { ...comp, keyItems: [...comp.keyItems, ...extra] } : comp;
});

// Augment picks live in one hand-edited file so they are easy to update each patch.
const ownLists = raw.filter((c) => "augmentModifiers" in (c as object)).map((c) => (c as Comp).slug);
const withAugments = applyCompAugments(parsed, CompAugmentsSchema.parse(compAugmentsJson), catalog, ownLists);
export const comps: Comp[] = withAugments.comps;

/** Quick bar shorthand, hand-edited. */
export const aliases = AliasesSchema.parse(aliasesJson);

const problems = [...withAugments.problems, ...validateComps(comps, catalog), ...validateAliases(aliases, catalog)];
if (problems.length) throw new Error(`Invalid comp data:\n${problems.join("\n")}`);

/**
 * The three augment selections as the game offers them, untracked augments included. The ML
 * scripts read these (scripts/ml/snapshots.ts), so they match the archives; the app uses
 * `augmentStages`.
 */
export const gameAugmentStages = (
  [
    ["2-1", augments21Json],
    ["3-2", augments32Json],
    ["4-2", augments42Json],
  ] as const
).map(([stage, json]) => {
  const pool = StageAugmentsSchema.parse(json);
  const unknown = pool.augments.filter((a) => !catalog.hasAugment(a.id)).map((a) => a.id);
  if (unknown.length) throw new Error(`Unknown ${stage} augments: ${unknown.join(", ")}`);
  return { stage, ...pool };
});

/**
 * The three augment selections, in the order they are offered, without untracked augments
 * (Blind Box), so pickers, completions, the quick bar and the engine never offer them.
 */
export const augmentStages = gameAugmentStages.map((s) => ({
  ...s,
  augments: s.augments.filter((a) => catalog.untrackedReason(a.id) === null),
}));

export const itemStats = ItemStatsSchema.parse(itemStatsJson);
export const economyModel = EconomyModelSchema.parse(economyJson);

/** How each galaxy shifts recommendations: hand-edited, checked against the galaxy list and units. */
export const galaxyRules = GalaxyRulesSchema.parse(galaxyRulesJson);
const galaxyProblems = validateGalaxyRules(galaxyRules, catalog);
if (galaxyProblems.length) throw new Error(`Invalid galaxy rules:\n${galaxyProblems.join("\n")}`);
// Hero augments are offered at 2-1; their tier there says which galaxies touch a comp built on one.
const heroTiers = new Map(augmentStages[0].augments.map((a) => [a.id, a.tier]));
export const galaxyEffects = resolveGalaxyEffects(galaxyRules, comps, catalog, heroTiers);

export const engine = new TftEngine(catalog, comps, itemStats, economyModel, galaxyEffects);

/** The patch the comps, and so the recommendations, are for: TFT Academy's tier list, refreshed daily. */
export const patch = compsTftAcademy.patch;

export const compBySlug = (slug: string) => comps.find((c) => c.slug === slug);
