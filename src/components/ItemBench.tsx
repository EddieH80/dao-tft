"use client";

import { catalog } from "@/data";
import { useGame } from "@/store/useGame";
import { COMPONENT_ORDER } from "./ComponentPicker";
import { Icon } from "./Icon";

/** At most this many slots, ten to a column, like the item bench beside the board in-game. */
const MAX_SLOTS = 20;
const PER_COLUMN = 10;

type Slot = { kind: "item" | "component"; id: string; name: string; icon: string };

/**
 * Everything the player holds, at a glance: completed items, artifacts, emblems and Radiant items first, then
 * components. It sits between the two item pickers, upright: hidden while nothing is held, it grows a slot at
 * a time down a column as they're picked, starts a second column after ten, and stops at 20. Click a slot to
 * remove that one.
 */
export function ItemBench() {
  const components = useGame((s) => s.components);
  const items = useGame((s) => s.items);
  const removeItem = useGame((s) => s.removeItem);
  const removeComponent = useGame((s) => s.removeComponent);

  const held: Slot[] = [
    ...items.map((id): Slot => {
      const h = catalog.holdable(id);
      return { kind: "item", id, name: h?.name ?? id, icon: h?.icon ?? "" };
    }),
    ...COMPONENT_ORDER.flatMap((id) =>
      Array.from({ length: components[id] ?? 0 }, (): Slot => ({
        kind: "component",
        id,
        name: catalog.componentName(id),
        icon: catalog.componentIcon(id),
      })),
    ),
  ];
  const shown = held.slice(0, MAX_SLOTS);
  const hidden = held.length - shown.length;
  // Hidden until something is held; the flow (RouterApp) checks the same with `holdsAnything`.
  if (!shown.length) return null;

  return (
    <section
      aria-label="Your items"
      title="Click an item to remove it"
      className="animate-pop mx-auto w-fit rounded-xl border border-gold/40 bg-panel p-2.5 shadow-lg shadow-black/30"
    >
      <h2 className="mb-2 text-center text-[10px] leading-tight">
        <span className="block font-semibold tracking-wider text-gold uppercase">Your items</span>
        <span className="text-muted">{held.length} held</span>
      </h2>
      {/* Down a column first, ten to a column. */}
      <ul
        className="grid justify-center gap-1.5"
        style={{
          gridAutoFlow: "column",
          gridTemplateRows: `repeat(${Math.min(shown.length, PER_COLUMN)}, 2.75rem)`,
          gridAutoColumns: "2.75rem",
        }}
      >
        {shown.map((slot, i) => {
          return (
            <li key={i}>
              <button
                type="button"
                onClick={() => (slot.kind === "item" ? removeItem(slot.id) : removeComponent(slot.id))}
                title={`${slot.name} · click to remove`}
                aria-label={`Remove ${slot.name}`}
                className={`flex h-11 w-11 items-center justify-center rounded-md border bg-panel-2 hover:border-bad ${
                  slot.kind === "item" ? "border-gold" : "border-line"
                }`}
              >
                <Icon src={slot.icon} label={slot.name} size={38} />
              </button>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && <p className="mt-2 text-center text-[10px] text-muted">+{hidden} more</p>}
    </section>
  );
}

/** Whether the bench shows: anything held, component or item. */
export const holdsAnything = (components: Record<string, number>, items: string[]) =>
  items.length > 0 || Object.values(components).some((n) => n > 0);
