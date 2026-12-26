"use client";

import { catalog } from "@/data";
import { useGame } from "@/store/useGame";
import { COMPONENT_ORDER } from "./ComponentPicker";
import { Icon } from "./Icon";

/**
 * At most this many slots, five to a column, like the item bench beside the board in-game. Five keeps the
 * bench shorter than the board beside it, so a growing bench never pushes the unit search down.
 */
const MAX_SLOTS = 20;
const PER_COLUMN = 5;
/** Slot size: 2.0625rem (33px), with a 28px icon. */
const SLOT = "2.0625rem";

type Slot = { kind: "item" | "component"; id: string; name: string; icon: string };

/**
 * Everything the player holds, at a glance: completed items, artifacts, emblems and Radiant items first, then
 * components. It sits on the board, left of the traits, upright: hidden while nothing is held, it grows a slot
 * at a time down a column as they're picked, starts a new column after every five, and stops at 20 (four columns). Click a slot
 * to remove that one.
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
      className="animate-pop w-fit shrink-0 rounded-lg border border-gold/40 bg-panel p-2"
    >
      <h4 className="mb-2 text-center text-[10px] leading-tight">
        <span className="block font-semibold tracking-wider text-gold uppercase">Your items</span>
        <span className="text-muted">{held.length} held</span>
      </h4>
      {/* Down a column first, ten to a column. */}
      <ul
        className="grid justify-center gap-1.5"
        style={{
          gridAutoFlow: "column",
          gridTemplateRows: `repeat(${Math.min(shown.length, PER_COLUMN)}, ${SLOT})`,
          gridAutoColumns: SLOT,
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
                className={`flex h-full w-full items-center justify-center rounded-md border bg-panel-2 hover:border-bad ${
                  slot.kind === "item" ? "border-gold" : "border-line"
                }`}
              >
                <Icon src={slot.icon} label={slot.name} size={28} />
              </button>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && <p className="mt-2 text-center text-[10px] text-muted">+{hidden} more</p>}
    </section>
  );
}

