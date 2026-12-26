"use client";

import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { catalog, COMPONENT_ORDER } from "@/data";
import { benchSlots, slotId, slotKind } from "@/engine/bench";
import { useGame } from "@/store/useGame";
import { Icon } from "./Icon";

/** How far (px) the pointer moves before a press on a slot becomes a drag rather than a click. */
const DRAG_START = 6;
/** At most this many slots, like the item bench beside the board in-game. */
const MAX_SLOTS = 20;
/** At most this many columns; held items past what they fit are counted under the bench. */
const MAX_COLUMNS = 3;
/**
 * Slots to a column until the board's height is known, and on a narrow panel, where the bench is under the
 * board: seven, so three columns hold all 20.
 */
const DEFAULT_PER_COLUMN = Math.ceil(MAX_SLOTS / MAX_COLUMNS);
/** Slot size: 2.0625rem (33px), with a 28px icon, and the gap between slots (gap-1.5). */
const SLOT_REM = 2.0625;
const GAP_REM = 0.375;

type Slot = { kind: "item" | "component"; id: string; name: string; icon: string };

/**
 * Everything the player holds, at a glance, in the order the player arranged it (new things go at the end:
 * completed items, artifacts, emblems and Radiant items first, then components). It sits on the board, left of the traits, upright: hidden while nothing is held, it grows a slot
 * at a time down a column as they're picked, and starts a new column once another slot would make it taller
 * than `fitHeight` (the board beside it), so it never pushes the page down. It stops at three columns or 20
 * slots, whichever comes first, and counts the rest. Click a slot to remove that one. Drag a component onto
 * another to craft the item the two make; drag anything else onto any slot to swap the two, as units swap on
 * the board.
 */
export function ItemBench({ fitHeight = null }: { fitHeight?: number | null }) {
  const components = useGame((s) => s.components);
  const items = useGame((s) => s.items);
  const removeItem = useGame((s) => s.removeItem);
  const removeComponent = useGame((s) => s.removeComponent);
  const benchOrder = useGame((s) => s.benchOrder);
  const dropOnBench = useGame((s) => s.dropOnBench);

  const held: Slot[] = benchSlots(items, components, benchOrder, COMPONENT_ORDER).map((slot): Slot => {
    const id = slotId(slot);
    if (slotKind(slot) === "component") {
      return { kind: "component", id, name: catalog.componentName(id), icon: catalog.componentIcon(id) };
    }
    const h = catalog.holdable(id);
    return { kind: "item", id, name: h?.name ?? id, icon: h?.icon ?? "" };
  });
  const visible = held.length > 0;

  // The header and padding around the slots, and the root font size the slots are sized in, measured.
  const sectionRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [frame, setFrame] = useState<{ chrome: number; rem: number } | null>(null);
  useEffect(() => {
    const section = sectionRef.current;
    const list = listRef.current;
    if (!section || !list) return;
    const observer = new ResizeObserver(() => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const chrome = section.getBoundingClientRect().height - list.getBoundingClientRect().height;
      setFrame((f) => (f && f.chrome === chrome && f.rem === rem ? f : { chrome, rem }));
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, [visible]);

  // Dragging a slot (mouse, pen or touch) onto another crafts two components, or swaps anything else. The
  // dragged slot follows the pointer; the slot under it previews the crafted item, or is ringed for a swap.
  const start = useRef<{ slot: number; id: string; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ slot: number; dx: number; dy: number; over: number | null } | null>(null);

  if (!visible) return null;

  // As many slots as fit in the board's height; at least one, so a very short board still shows them.
  const perColumn =
    fitHeight !== null && frame
      ? Math.max(1, Math.floor((fitHeight - frame.chrome + GAP_REM * frame.rem) / ((SLOT_REM + GAP_REM) * frame.rem)))
      : DEFAULT_PER_COLUMN;
  // Three columns at most: what doesn't fit is counted, not shown.
  const shown = held.slice(0, Math.min(MAX_SLOTS, MAX_COLUMNS * perColumn));
  const hidden = held.length - shown.length;
  const slot = `${SLOT_REM}rem`;

  /** The slot under the pointer, other than the one being dragged. */
  const slotAt = (list: HTMLElement, x: number, y: number, from: number): number | null => {
    for (const el of document.elementsFromPoint(x, y)) {
      const li = el.closest<HTMLElement>("[data-slot]");
      if (!li || !list.contains(li)) continue;
      const i = Number(li.dataset.slot);
      if (i !== from && shown[i]) return i;
    }
    return null;
  };
  const remove = (slot: Slot) => (slot.kind === "item" ? removeItem(slot.id) : removeComponent(slot.id));
  const end = () => {
    start.current = null;
    setDrag(null);
  };
  const dragProps = {
    onPointerDown: (e: PointerEvent<HTMLUListElement>) => {
      const li = (e.target as HTMLElement).closest<HTMLElement>("[data-slot]");
      const i = Number(li?.dataset.slot);
      if (e.button !== 0 || !li || !shown[i]) return;
      li.setPointerCapture(e.pointerId);
      start.current = { slot: i, id: shown[i].id, x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e: PointerEvent<HTMLUListElement>) => {
      const s = start.current;
      if (!s) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (!drag && Math.hypot(dx, dy) < DRAG_START) return;
      setDrag({ slot: s.slot, dx, dy, over: slotAt(e.currentTarget, e.clientX, e.clientY, s.slot) });
    },
    // A press that never became a drag is a click: it removes the slot. Handled here rather than by the
    // button's click, which some browsers send to the capturing slot instead of the button.
    onPointerUp: () => {
      const s = start.current;
      if (drag) {
        if (drag.over !== null) dropOnBench(drag.slot, drag.over);
      } else if (s && shown[s.slot]) {
        remove(shown[s.slot]);
      }
      end();
    },
    onPointerCancel: end,
    // The icons are images; the browser's own image dragging would cancel the pointer drag.
    onDragStart: (e: MouseEvent) => e.preventDefault(),
  };
  const dragging = drag ? shown[drag.slot] : null;
  const target = drag && drag.over !== null ? shown[drag.over] : null;
  // Two components craft; anything else swaps.
  const crafts = dragging?.kind === "component" && target?.kind === "component";
  const result = crafts ? catalog.craft(dragging.id, target.id) : null;
  const resultItem = result ? catalog.holdable(result) : undefined;

  return (
    <section
      ref={sectionRef}
      aria-label="Your items"
      title="Click an item to remove it. Drag a component onto another to craft them, or anything else to swap"
      className="animate-pop w-fit shrink-0 rounded-lg border border-gold/40 bg-panel p-2"
    >
      <h4 className="mb-2 text-center text-[10px] leading-tight">
        <span className="block font-semibold tracking-wider text-gold uppercase">Your items</span>
        <span className="text-muted">{held.length} held</span>
      </h4>
      {/* Down a column first, as many to a column as the board's height allows. */}
      <ul
        ref={listRef}
        {...dragProps}
        className="grid justify-center gap-1.5"
        style={{
          gridAutoFlow: "column",
          gridTemplateRows: `repeat(${Math.min(shown.length, perColumn)}, ${slot})`,
          gridAutoColumns: slot,
        }}
      >
        {shown.map((slot, i) => {
          const moving = drag?.slot === i ? drag : null;
          // The slot a drop would craft into shows the item it would make.
          const preview = drag?.over === i && resultItem ? resultItem : null;
          const swapTarget = drag?.over === i && !crafts;
          const component = slot.kind === "component";
          return (
            <li
              key={i}
              data-slot={i}
              // The preview sits above the dragged component, slightly enlarged, so the item being crafted is what shows.
              className={preview ? "relative z-30 scale-110" : moving ? "relative z-20" : undefined}
              style={moving ? { transform: `translate(${moving.dx}px, ${moving.dy}px)` } : undefined}
            >
              <button
                type="button"
                // Pointer clicks remove the slot on pointerup; this is the keyboard's (Enter or Space, detail 0).
                onClick={(e) => e.detail === 0 && remove(slot)}
                title={
                  preview
                    ? `${dragging!.name} + ${slot.name} → ${preview.name}`
                    : swapTarget
                      ? `Swap ${dragging!.name} and ${slot.name}`
                      : component
                        ? `${slot.name} · click to remove, drag onto another component to craft or anywhere to move`
                        : `${slot.name} · click to remove, drag to move`
                }
                aria-label={`Remove ${slot.name}`}
                className={`flex h-full w-full items-center justify-center rounded-md border bg-panel-2 ${
                  preview
                    ? "border-gold-bright ring-2 ring-gold/70"
                    : swapTarget
                      ? "border-gold-bright ring-2 ring-gold/40 brightness-110"
                      : moving
                        ? "border-gold opacity-70"
                        : `hover:border-bad ${component ? "border-line" : "border-gold"}`
                } touch-none select-none ${moving ? "cursor-grabbing" : "cursor-grab"}`}
              >
                <Icon src={preview?.icon ?? slot.icon} label={preview?.name ?? slot.name} size={28} />
              </button>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && <p className="mt-2 text-center text-[10px] text-muted">+{hidden} more</p>}
    </section>
  );
}
