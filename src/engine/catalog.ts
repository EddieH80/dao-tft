import type {
  Galaxy,
  Snapshot,
  SnapshotItem,
  SnapshotRadiant,
  SnapshotTrait,
  SnapshotUncraftable,
  SnapshotUnit,
  UntrackedAugment,
} from "@/data/schema";
import type { ComponentBag, ComponentId } from "./types";

/** Anything a player can hold that is not a component. */
export type HoldableItem = Pick<SnapshotItem, "id" | "name" | "icon"> & {
  kind: SnapshotItem["kind"] | SnapshotUncraftable["kind"] | "radiant";
  components?: SnapshotItem["components"];
};

/** Lookup tables over a Community Dragon snapshot. */
export class Catalog {
  readonly componentIds: ComponentId[];
  readonly holdables: HoldableItem[];
  private readonly holdableById: Map<string, HoldableItem>;
  private readonly items: Map<string, SnapshotItem>;
  private readonly radiants: Map<string, SnapshotRadiant>;
  private readonly units: Map<string, SnapshotUnit>;
  private readonly traits: Map<string, SnapshotTrait>;
  private readonly componentNames: Map<string, string>;
  private readonly componentIcons: Map<string, string>;
  /** The item two components make, keyed by the pair in either order. */
  private readonly recipes: Map<string, string>;
  private readonly augmentNames: Map<string, string>;
  private readonly augmentIcons: Map<string, string>;

  private readonly galaxyNames: Map<string, string>;
  private readonly untracked: Map<string, string>;

  /**
   * `galaxies` is Set 19's hand-kept list (src/data/galaxies.json); other sets have none.
   * `untrackedAugments` (src/data/untracked-augments.json) are augments the app ignores, like Blind Box.
   */
  constructor(
    readonly snapshot: Snapshot,
    readonly galaxies: readonly Galaxy[] = [],
    untrackedAugments: readonly UntrackedAugment[] = [],
  ) {
    this.untracked = new Map(untrackedAugments.map((a) => [a.id, a.reason]));
    this.galaxyNames = new Map(galaxies.map((g) => [g.id, g.name]));
    this.componentIds = snapshot.components.map((c) => c.id);
    this.items = new Map(snapshot.items.map((i) => [i.id, i]));
    this.radiants = new Map((snapshot.radiants ?? []).map((r) => [r.id, r]));
    const radiants = (snapshot.radiants ?? []).map((r) => ({ id: r.id, name: r.name, icon: r.icon, kind: "radiant" as const }));
    this.holdables = [...snapshot.items, ...snapshot.uncraftables, ...radiants].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    this.holdableById = new Map(this.holdables.map((h) => [h.id, h]));
    this.units = new Map(snapshot.units.map((u) => [u.id, u]));
    this.traits = new Map(snapshot.traits.map((t) => [t.name, t]));
    this.componentNames = new Map(snapshot.components.map((c) => [c.id, c.name]));
    this.componentIcons = new Map(snapshot.components.map((c) => [c.id, c.icon]));
    this.recipes = new Map(snapshot.items.map((i) => [recipeKey(...i.components), i.id]));
    this.augmentNames = new Map(snapshot.augments.map((a) => [a.id, a.name]));
    // Augments without art point at a shared TFT-logo placeholder; drop it so Icon shows letters instead.
    this.augmentIcons = new Map(
      snapshot.augments.map((a) => [a.id, /\/missing-t\d\.png$/.test(a.icon) ? "" : a.icon]),
    );
  }

  hasItem(id: string): boolean {
    return this.items.has(id);
  }
  /**
   * The completed item a held item counts as: a Radiant item's base item, otherwise the id itself.
   * For now a Radiant item is worth exactly its base item to the engine (the player will tune it later).
   */
  baseItem(id: string): string {
    return this.radiants.get(id)?.base ?? id;
  }
  isRadiant(id: string): boolean {
    return this.radiants.has(id);
  }
  hasUnit(id: string): boolean {
    return this.units.has(id);
  }
  hasAugment(id: string): boolean {
    return this.augmentNames.has(id);
  }
  /** What to enter instead of an augment the app doesn't track (Blind Box), or null if it is tracked. */
  untrackedReason(id: string): string | null {
    return this.untracked.get(id) ?? null;
  }
  hasGalaxy(id: string): boolean {
    return this.galaxyNames.has(id);
  }
  galaxyName(id: string): string {
    return this.galaxyNames.get(id) ?? id;
  }

  item(id: string): SnapshotItem {
    const item = this.items.get(id);
    if (!item) throw new Error(`Unknown item "${id}"`);
    return item;
  }
  unit(id: string): SnapshotUnit {
    const unit = this.units.get(id);
    if (!unit) throw new Error(`Unknown unit "${id}"`);
    return unit;
  }
  /** A completed item, artifact or emblem; undefined if the id is unknown. */
  holdable(id: string): HoldableItem | undefined {
    return this.holdableById.get(id);
  }
  /** Traits of a unit, or none if the id is unknown (comps may reference retired units). */
  traitsOf(id: string): string[] {
    return this.units.get(id)?.traits ?? [];
  }
  /** Trait by display name, which is how units reference their traits. */
  trait(name: string): SnapshotTrait | undefined {
    return this.traits.get(name);
  }
  /** The completed item (or emblem) two components craft into, or null if no item uses that pair. */
  craft(a: ComponentId, b: ComponentId): string | null {
    return this.recipes.get(recipeKey(a, b)) ?? null;
  }
  componentName(id: ComponentId): string {
    return this.componentNames.get(id) ?? id;
  }
  componentIcon(id: ComponentId): string {
    return this.componentIcons.get(id) ?? "";
  }
  augmentName(id: string): string {
    return this.augmentNames.get(id) ?? id;
  }
  augmentIcon(id: string): string {
    return this.augmentIcons.get(id) ?? "";
  }
}

export function bagSize(bag: ComponentBag): number {
  let n = 0;
  for (const k in bag) n += bag[k];
  return n;
}

export function withComponent(bag: ComponentBag, id: ComponentId, delta = 1): ComponentBag {
  return { ...bag, [id]: Math.max(0, (bag[id] ?? 0) + delta) };
}

const recipeKey = (a: ComponentId, b: ComponentId) => (a < b ? `${a}+${b}` : `${b}+${a}`);
