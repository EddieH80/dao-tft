import type { Comp, GalaxyEffectStrength, GalaxyRules } from "@/data/schema";
import type { Catalog } from "./catalog";

/** What the game's galaxy does to one comp. */
export interface GalaxyEffect {
  bonus: number;
  notes: string[];
  /** Why the galaxy rules the comp out; empty while it is playable. */
  unplayable: string[];
}

export const NO_GALAXY_EFFECT: GalaxyEffect = {
  bonus: 0,
  notes: [],
  unplayable: [],
};

/** Galaxy id -> comp slug -> its effect. A comp a galaxy doesn't touch has no entry. */
export type GalaxyEffects = ReadonlyMap<string, ReadonlyMap<string, GalaxyEffect>>;

/**
 * Every galaxy's effect on every comp, worked out once from the hand-edited rules
 * (src/data/galaxy-rules.json). `heroTiers` gives each hero augment's tier at 2-1.
 */
export function resolveGalaxyEffects(
  rules: GalaxyRules,
  comps: Comp[],
  catalog: Catalog,
  heroTiers: ReadonlyMap<string, string>,
): GalaxyEffects {
  const hero = new RegExp(rules.heroAugmentPattern, "i");
  const heroTierOf = (comp: Comp): string | null => {
    const ids = [...comp.augmentModifiers.map((m) => m.augment), ...(comp.academyAugments ?? [])];
    const id = ids.find((a) => hero.test(a));
    return id ? (heroTiers.get(id) ?? null) : null;
  };
  const strength = (effect: GalaxyEffectStrength) => (effect === "unplayable" ? 0 : rules.strengths[effect]);
  const usesEmblems = (comp: Comp) => comp.keyItems.some((k) => catalog.holdable(k.item)?.kind === "emblem");

  const out = new Map<string, Map<string, GalaxyEffect>>();
  for (const [galaxy, list] of Object.entries(rules.galaxies)) {
    const byComp = new Map<string, GalaxyEffect>();
    for (const comp of comps) {
      const tier = heroTierOf(comp);
      const matching = list.filter(({ when }) => {
        if (when.styles && !when.styles.includes(comp.style)) return false;
        if (when.units && !when.units.some((u) => comp.endBoard.includes(u))) return false;
        if (when.heroAugment && (tier === null || (when.heroAugment !== "any" && when.heroAugment !== tier)))
          return false;
        if (when.emblems && !usesEmblems(comp)) return false;
        return true;
      });
      if (!matching.length) continue;
      const ruledOut = matching.filter((r) => r.effect === "unplayable");
      if (ruledOut.length) {
        byComp.set(comp.slug, {
          bonus: 0,
          notes: [],
          unplayable: ruledOut.map((r) => r.note),
        });
        continue;
      }
      // The strongest rule wins; matching two rules of one galaxy doesn't count twice.
      const best = matching.reduce((a, r) => (strength(r.effect) > strength(a.effect) ? r : a));
      byComp.set(comp.slug, {
        bonus: strength(best.effect),
        notes: [best.note],
        unplayable: [],
      });
    }
    out.set(galaxy, byComp);
  }
  return out;
}

/** Problems that would make the rules wrong for this data: unknown or missing galaxies, unknown units. */
export function validateGalaxyRules(rules: GalaxyRules, catalog: Catalog): string[] {
  const problems: string[] = [];
  for (const id of Object.keys(rules.galaxies)) {
    if (!catalog.hasGalaxy(id)) problems.push(`galaxy-rules.json: unknown galaxy "${id}"`);
  }
  for (const g of catalog.galaxies) {
    if (!(g.id in rules.galaxies))
      problems.push(`galaxy-rules.json: ${g.name} (${g.id}) isn't listed; use [] for no effect`);
  }
  for (const [id, list] of Object.entries(rules.galaxies)) {
    for (const r of list) {
      for (const u of r.when.units ?? [])
        if (!catalog.hasUnit(u)) problems.push(`galaxy-rules.json: ${id}: unknown unit "${u}"`);
    }
  }
  try {
    new RegExp(rules.heroAugmentPattern);
  } catch {
    problems.push(`galaxy-rules.json: heroAugmentPattern isn't a valid regular expression`);
  }
  return problems;
}
