import { starsOn } from "@/engine/board";
import type { Catalog } from "@/engine/catalog";
import { positionsOn } from "@/engine/hexes";
import { MAX_STREAK, type Streak } from "@/engine/quick";
import type { GameState } from "@/engine/types";

type Saved = Pick<GameState, "components" | "items" | "board" | "stars" | "augments" | "galaxy"> & {
  opponents: (string | null)[];
  streak: Streak;
  positions: Record<string, number>;
  benchOrder: string[];
};

/**
 * A game saved in the browser, with whatever the current data no longer has taken out: a save from
 * an older set (Set 18 units after the move to Set 19) or patch would otherwise crash the app.
 * A game saved before galaxies existed has none, and gets null from the store's defaults.
 * Augments are kept up to the first unknown one, since each pick sits at its selection's index.
 */
export function knownOnly<T extends Partial<Saved>>(saved: T, catalog: Catalog, compSlugs: Set<string>): T {
  const out = { ...saved };
  const components = new Set(catalog.componentIds);
  if (saved.components) {
    out.components = Object.fromEntries(Object.entries(saved.components).filter(([id]) => components.has(id)));
  }
  if (saved.items) out.items = saved.items.filter((id) => catalog.holdable(id));
  if (saved.board) {
    out.board = saved.board.filter((id) => catalog.hasUnit(id));
    out.stars = starsOn(out.board, saved.stars ?? {});
  }
  // Hexes for units no longer on the board, or not a hex, are dropped; those units fill free hexes.
  if (saved.positions) out.positions = positionsOn(out.board ?? [], saved.positions);
  // The bench order only arranges what is held, so stale entries are harmless; anything not a string goes.
  if (saved.benchOrder) {
    out.benchOrder = Array.isArray(saved.benchOrder) ? saved.benchOrder.filter((e) => typeof e === "string") : [];
  }
  if (saved.augments) {
    const unknown = saved.augments.findIndex((id) => !catalog.hasAugment(id));
    out.augments = unknown < 0 ? saved.augments : saved.augments.slice(0, unknown);
  }
  if (saved.galaxy && !catalog.hasGalaxy(saved.galaxy)) out.galaxy = null;
  // A game saved before the streak tracker has none, and gets the store's default; a malformed one is dropped.
  if (saved.streak) {
    const { kind, count } = saved.streak;
    const ok = (kind === "win" || kind === "loss") && Number.isInteger(count) && count >= 0 && count <= MAX_STREAK;
    if (!ok) delete out.streak;
  }
  if (saved.opponents) out.opponents = saved.opponents.map((slug) => (slug && compSlugs.has(slug) ? slug : null));
  return out;
}
