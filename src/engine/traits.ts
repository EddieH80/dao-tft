import type { Catalog } from "./catalog";
import type { StarLevel, UnitId } from "./types";

export type TraitStyle = "bronze" | "silver" | "gold" | "prismatic";

/**
 * Bronze at the 1st threshold, silver at the 2nd, gold from the 3rd on. A trait
 * with more than 3 thresholds goes prismatic at its last one.
 */
export function traitStyle(count: number, breakpoints: number[]): TraitStyle | null {
  const reached = breakpoints.filter((b) => count >= b).length;
  if (!reached) return null;
  if (breakpoints.length > 3 && reached === breakpoints.length) return "prismatic";
  return reached === 1 ? "bronze" : reached === 2 ? "silver" : "gold";
}

/**
 * Each trait on the board and its level: one per unit, or for a trait that counts stars
 * (Set 19's K/DA) the unit's star level, so a 2-star and a 1-star make 3, as does one 3-star.
 */
export function traitCounts(catalog: Catalog, board: UnitId[], stars: Record<UnitId, StarLevel>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const id of board) {
    for (const t of catalog.traitsOf(id)) {
      const add = catalog.trait(t)?.countsStars ? (stars[id] ?? 1) : 1;
      counts.set(t, (counts.get(t) ?? 0) + add);
    }
  }
  return counts;
}
