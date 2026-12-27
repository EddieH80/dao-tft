import { z } from "zod";

export const TIERS = ["S", "A", "B", "C"] as const;
export const TierSchema = z.enum(TIERS);
export type Tier = z.infer<typeof TierSchema>;

const Id = z.string().min(1);

/**
 * How a comp is played: reroll a 1-, 2- or 3-cost carry at a low level, level
 * fast to 8 or 9 for 4- and 5-costs.
 */
export const COMP_STYLES = ["reroll-1", "reroll-2", "reroll-3", "fast-8", "fast-9"] as const;
export type CompStyle = (typeof COMP_STYLES)[number];
export const isReroll = (comp: { style: CompStyle }) => comp.style.startsWith("reroll");
/** The cost of unit a reroll comp three-stars, or null for a comp that does not reroll. */
export const rerollCost = (comp: { style: CompStyle }) => Number(comp.style.match(/^reroll-(\d)$/)?.[1]) || null;

/** Most augments one comp may list (PRD open question 2 started at 5; one shared file makes 10 maintainable). */
export const MAX_COMP_AUGMENTS = 10;

/**
 * How much an augment lifts a comp's score, by how much the comp wants it.
 * An `unplayable` augment adds nothing; it rules the comp out instead.
 */
export const AUGMENT_STRENGTH_BONUS = { core: 0.3, strong: 0.2, good: 0.1, avoid: -0.1, unplayable: 0 } as const;
export type AugmentStrength = keyof typeof AUGMENT_STRENGTH_BONUS;
const STRENGTHS = Object.keys(AUGMENT_STRENGTH_BONUS) as [AugmentStrength, ...AugmentStrength[]];

/** The strength a merged augment modifier came from. */
export function augmentStrength(mod: { bonus: number; unplayable: boolean }): AugmentStrength {
  if (mod.unplayable) return "unplayable";
  return STRENGTHS.find((s) => s !== "unplayable" && AUGMENT_STRENGTH_BONUS[s] === mod.bonus) ?? "good";
}

/** One completed item the comp wants, and the unit that should hold it. */
export const TargetItemSchema = z.object({
  item: Id,
  unit: Id,
  /** 3 = core BiS, 2 = strong alternative, 1 = flex. */
  weight: z.number().int().min(1).max(3),
});

export const CompSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  tier: TierSchema,
  /** How the comp is played; reroll comps need their carries on the board early. */
  style: z.enum(COMP_STYLES),
  summary: z.string().min(1),
  playWhen: z.array(z.string().min(1)).min(1),
  carries: z.array(Id).min(1),
  frontline: z.array(Id),
  endBoard: z.array(Id).min(1),
  targetItems: z.array(TargetItemSchema).min(1).max(14),
  opener: z.object({ units: z.array(Id).min(1), note: z.string() }),
  slams: z.array(z.object({ item: Id, unit: Id, note: z.string() })),
  stages: z.array(z.object({ stage: z.string().min(1), tip: z.string().min(1) })).min(1),
  /** Filled from src/data/comp-augments.json when the data loads; comp files leave it out. */
  augmentModifiers: z
    .array(
      z.object({
        augment: Id,
        bonus: z.number().min(-0.4).max(0.4),
        note: z.string(),
        /** Taking this augment rules the comp out, whatever its items. */
        unplayable: z.boolean().default(false),
      }),
    )
    .default([]),
  /**
   * TFT Academy's recommended augments, written by scripts/fetch-tftacademy.ts.
   * Used as "good" picks until the comp gets its own entry in comp-augments.json.
   */
  academyAugments: z.array(Id).max(MAX_COMP_AUGMENTS).optional(),
  frontlineAlternatives: z.array(Id),
  /** Artifacts and emblems the comp is built around; holding one pushes the player toward it. */
  keyItems: z.array(z.object({ item: Id, unit: Id })).default([]),
});

export type TargetItem = z.infer<typeof TargetItemSchema>;
export type Comp = z.infer<typeof CompSchema>;

export const AUGMENT_TIERS = ["silver", "gold", "prismatic"] as const;
export type AugmentTier = (typeof AUGMENT_TIERS)[number];

/** Hand-checked list of augments offered at one selection (see src/data/augments-*.json). */
export const StageAugmentsSchema = z.object({
  patch: z.string().min(1),
  source: z.string().url(),
  checkedAt: z.string(),
  note: z.string(),
  augments: z.array(z.object({ id: Id, tier: z.enum(AUGMENT_TIERS) })).min(1),
});
export type StageAugments = z.infer<typeof StageAugmentsSchema>;

const CompAugmentEntry = z.object({ augment: Id, strength: z.enum(STRENGTHS), note: z.string().min(1).optional() });

/** Hand-edited augments each comp wants (see src/data/comp-augments.json). */
export const CompAugmentsSchema = z.object({
  patch: z.string().min(1),
  checkedAt: z.string(),
  sources: z.array(z.string().url()).min(1),
  note: z.string(),
  comps: z.record(z.string(), z.array(CompAugmentEntry).max(MAX_COMP_AUGMENTS)),
  /**
   * Augments that affect every comp matching `when`, so a broad effect (No Scout
   * No Pivot ruling out level 8-9 comps) is written once. A comp that lists the
   * same augment itself keeps its own entry.
   */
  rules: z
    .array(
      CompAugmentEntry.extend({ when: z.object({ styles: z.array(z.enum(COMP_STYLES)).min(1) }), note: z.string().min(1) }),
    )
    .default([]),
});
export type CompAugments = z.infer<typeof CompAugmentsSchema>;

const StageLabel = z.string().regex(/^[2-7]-[1-7]$/, "a stage like 4-2");

/** Hand-edited estimates of TFT's economy (see src/data/economy.json). */
export const EconomyModelSchema = z.object({
  patch: z.string().min(1),
  checkedAt: z.string(),
  sources: z.array(z.string().url()).min(1),
  note: z.string(),
  xpToLevel: z.record(z.string(), z.number().int().positive()),
  passiveXp: z.number().int().nonnegative(),
  /** Share of the next level's XP the player is assumed to have banked already. */
  bankedXpShare: z.number().min(0).max(1),
  buyXp: z.object({ gold: z.number().int().positive(), xp: z.number().int().positive() }),
  income: z.object({
    base: z.number().int().nonnegative(),
    interestPer: z.number().int().positive(),
    interestMax: z.number().int().nonnegative(),
    /** Base income for leaving these rounds instead of `base` (2-1 pays 4). */
    baseAt: z.record(z.string(), z.number().int().nonnegative()),
    /** Win or loss streak gold per round: the highest tier whose `from` the streak has reached (none below the first). */
    streak: z.array(z.object({ from: z.number().int().positive(), gold: z.number().int().nonnegative() })),
    /** Gold for winning a player combat. */
    combatWin: z.number().int().nonnegative(),
  }),
  rounds: z.object({
    perStage: z.number().int().positive(),
    carousel: z.number().int().positive(),
    pve: z.number().int().positive(),
  }),
  lossDamage: z.record(z.string(), z.number().nonnegative()),
  /** Base damage a lost player combat deals, by stage, before the damage for the units it was lost by. */
  stageDamage: z.record(z.string(), z.number().int().nonnegative()),
  lossRate: z.number().min(0).max(1),
  styles: z.record(
    z.enum(COMP_STYLES),
    z.object({
      label: z.string().min(1),
      rollLevel: z.number().int().min(2).max(10),
      rollGold: z.number().int().nonnegative(),
      ideal: StageLabel,
      deadline: StageLabel,
    }),
  ),
});
export type EconomyModel = z.infer<typeof EconomyModelSchema>;

/** Item stats from tactics.tools (see scripts/fetch-tactics-items.ts). */
export const ItemStatsSchema = z.object({
  source: z.string().url(),
  statsUpdated: z.string(),
  fetchedAt: z.string(),
  /** Artifact or emblem id -> units it lifts most; `delta` is the change in average placement (negative is better). */
  holders: z.record(z.string(), z.array(z.object({ unit: Id, delta: z.number().max(0) }))),
  /** Unit id -> its most-built completed items. */
  topItems: z.record(z.string(), z.array(Id)),
});
export type ItemStats = z.infer<typeof ItemStatsSchema>;

export interface SnapshotItem {
  id: string;
  name: string;
  kind: "item" | "emblem";
  components: [string, string];
  icon: string;
}
/** An artifact or emblem that can be held but has no recipe. */
export interface SnapshotUncraftable {
  id: string;
  name: string;
  kind: "artifact" | "emblem";
  icon: string;
}
/**
 * A Radiant item: an upgraded completed item, held but never crafted. For now the engine values it
 * exactly like its `base` item; the player plans to tune that later.
 */
export interface SnapshotRadiant {
  id: string;
  name: string;
  /** The completed item it upgrades (a `items` id). */
  base: string;
  icon: string;
}
export interface SnapshotUnit {
  id: string;
  name: string;
  cost: number;
  traits: string[];
  icon: string;
}
export interface SnapshotTrait {
  id: string;
  name: string;
  icon: string;
  /** Unit counts at which the trait activates a new tier, ascending (star-level totals if `countsStars`). */
  breakpoints: number[];
  /**
   * The trait's level is the total star level of its units on the board, not their number
   * (Set 19's K/DA: a 2-star and a 1-star unit, or one 3-star unit, both make 3).
   */
  countsStars?: true;
}
export interface Snapshot {
  set: number;
  source: string;
  fetchedAt: string;
  components: { id: string; name: string; icon: string }[];
  items: SnapshotItem[];
  uncraftables: SnapshotUncraftable[];
  /** Absent from snapshots made before Radiant items were added (2026-12-25), such as the ML test sets' archives. */
  radiants?: SnapshotRadiant[];
  units: SnapshotUnit[];
  traits: SnapshotTrait[];
  augments: { id: string; name: string; icon: string }[];
}

/** Quick bar shorthand (src/data/aliases.json): what a player types -> a component, item, unit or augment id. */
/**
 * Set 19's galaxies: one per game, changing it for everyone. Hand-kept (no public source lists
 * them); the player gives the names. Ids are this project's own, prefixed "galaxy-".
 */
export const GalaxiesSchema = z.object({
  set: z.number().int(),
  source: z.string(),
  checkedAt: z.string(),
  galaxies: z
    .array(z.object({ id: z.string().regex(/^galaxy-[a-z0-9-]+$/), name: z.string().min(1) }))
    .refine((gs) => new Set(gs.map((g) => g.id)).size === gs.length, { message: "Repeated galaxy id" }),
});
export type Galaxies = z.infer<typeof GalaxiesSchema>;
export type Galaxy = Galaxies["galaxies"][number];

/**
 * Hand-edited: augments the app doesn't track (src/data/untracked-augments.json), such as Blind Box,
 * which would need a conditional 4th augment choice. They are left out of the selection pools, and
 * naming one changes nothing; `reason` tells the player what to enter instead.
 */
export const UntrackedAugmentsSchema = z.object({
  set: z.number().int(),
  checkedAt: z.string(),
  note: z.string(),
  augments: z
    .array(z.object({ id: z.string().min(1), reason: z.string().min(1) }))
    .refine((as) => new Set(as.map((a) => a.id)).size === as.length, { message: "Repeated augment id" }),
});
export type UntrackedAugments = z.infer<typeof UntrackedAugmentsSchema>;
export type UntrackedAugment = UntrackedAugments["augments"][number];

/** How strongly a galaxy rule moves a comp; the score each strength adds is set in the file. */
export const GALAXY_EFFECTS = ["favored", "slight", "tiny", "unplayable"] as const;
export type GalaxyEffectStrength = (typeof GALAXY_EFFECTS)[number];

/**
 * Hand-edited: how each galaxy shifts recommendations (src/data/galaxy-rules.json). Every galaxy
 * is listed, with an empty list for one that changes nothing. A rule applies to a comp when every
 * condition in `when` holds; a comp matching several of one galaxy's rules gets the strongest.
 */
export const GalaxyRulesSchema = z.object({
  set: z.number().int(),
  checkedAt: z.string(),
  source: z.string(),
  note: z.string(),
  strengths: z.object({
    favored: z.number().min(0).max(0.4),
    slight: z.number().min(0).max(0.4),
    tiny: z.number().min(0).max(0.4),
  }),
  /** Augment ids matching this pattern are hero augments ("_heroaugment$" in Set 19). */
  heroAugmentPattern: z.string().min(1),
  galaxies: z.record(
    z.string(),
    z.array(
      z.object({
        when: z
          .object({
            styles: z.array(z.enum(COMP_STYLES)).min(1).optional(),
            /** The comp's end board has one of these units. */
            units: z.array(Id).min(1).optional(),
            /** The comp is built on a hero augment of this tier (its tier at 2-1), or any. */
            heroAugment: z.enum(["silver", "gold", "any"]).optional(),
            /** The comp's key items include an emblem. */
            emblems: z.literal(true).optional(),
          })
          .refine((w) => Object.keys(w).length > 0, { message: "A rule needs at least one condition" }),
        effect: z.enum(GALAXY_EFFECTS),
        /** Shown on the comp's card. */
        note: z.string().min(1),
      }),
    ),
  ),
});
export type GalaxyRules = z.infer<typeof GalaxyRulesSchema>;

export const AliasesSchema = z.object({
  note: z.string(),
  /** Keys are in `normalize`d form (quick.ts): lowercase letters, digits and "+" (for "+" augment tiers). */
  aliases: z.record(z.string().regex(/^[a-z0-9+]+$/), z.string()),
});
export type Aliases = z.infer<typeof AliasesSchema>;
