import type { ComponentBag, ComponentId, ItemId } from "./types";

/**
 * One slot on the item bench: a held completed item (or artifact, emblem, Radiant item), or one copy of a held
 * component. As a string, `i:<item id>` or `c:<component id>`, which is how the bench's order is saved.
 */
export type BenchSlot = `i:${ItemId}` | `c:${ComponentId}`;

export const itemSlot = (id: ItemId): BenchSlot => `i:${id}`;
export const componentSlot = (id: ComponentId): BenchSlot => `c:${id}`;
export const slotKind = (slot: BenchSlot) => (slot.startsWith("i:") ? ("item" as const) : ("component" as const));
export const slotId = (slot: BenchSlot) => slot.slice(2);

/**
 * The bench in order: the saved `order` where it still matches what is held, then anything held that it
 * doesn't cover (picked since, or never moved), completed items first, components in `componentOrder`.
 * Order entries for things no longer held are skipped, so selling or crafting never needs to edit it.
 */
export function benchSlots(
  items: ItemId[],
  components: ComponentBag,
  order: string[],
  componentOrder: ComponentId[],
): BenchSlot[] {
  const fresh: BenchSlot[] = [
    ...items.map(itemSlot),
    ...componentOrder.flatMap((id) => Array<BenchSlot>(components[id] ?? 0).fill(componentSlot(id))),
  ];
  const left = new Map<string, number>();
  for (const slot of fresh) left.set(slot, (left.get(slot) ?? 0) + 1);
  const out: BenchSlot[] = [];
  for (const slot of [...order, ...fresh]) {
    const n = left.get(slot) ?? 0;
    if (n > 0) {
      left.set(slot, n - 1);
      out.push(slot as BenchSlot);
    }
  }
  return out;
}

/** The bench after dragging slot `from` onto slot `to`: the two trade places. Null if nothing moves. */
export function swapSlots(slots: BenchSlot[], from: number, to: number): BenchSlot[] | null {
  if (from === to || !slots[from] || !slots[to] || slots[from] === slots[to]) return null;
  const next = [...slots];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/**
 * Crafting component slot `from` onto component slot `to` into `item`: the item takes the target's slot and
 * the dragged component's slot closes up. Null unless both are components.
 */
export function craftSlots(slots: BenchSlot[], from: number, to: number, item: ItemId): BenchSlot[] | null {
  if (from === to || slotKind(slots[from] ?? "i:") !== "component" || slotKind(slots[to] ?? "i:") !== "component") {
    return null;
  }
  const next = [...slots];
  next[to] = itemSlot(item);
  next.splice(from, 1);
  return next;
}
