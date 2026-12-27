"use client";

/* eslint-disable @next/next/no-img-element -- remote CDN icons; next/image optimisation adds nothing here */
import {
  useEffect,
  useMemo,
  useRef,
  type Ref,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { catalog, snapshot } from "@/data";
import { HEX_COLS as COLS, HEX_ROWS as ROWS, placeUnits } from "@/engine/hexes";
import type { TraitStyle } from "@/engine/traits";
import type { StarLevel, UnitId } from "@/engine/types";
import { boardTraits, type BoardTrait } from "./BoardTraits";

/** How far (px) the pointer moves before a press on a unit becomes a drag rather than a click. */
const DRAG_START = 6;

/** A pointy-top hexagon. */
const HEX = "polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)";

/*
 * Sizes are percentages of the grid's width, so the board scales with its panel. A row is
 * 7 hexes and 6 gaps, plus half a hex and a gap on shifted rows: 7.5 W + 6.5 G = 100.
 * Rows overlap by a quarter of a hex's height (H = W · 2/√3), less a gap's worth.
 */
const GAP = 1;
const W = (100 - 6.5 * GAP) / 7.5;
const H = (W * 2) / Math.sqrt(3);
const ROW_OVERLAP = H / 4 - GAP * 0.866;

/** Border colour by unit cost, as in the shop. */
const COST_COLOR: Record<number, string> = {
  1: "#9aa4af",
  2: "#1bc660",
  3: "#2f8fe8",
  4: "#b84dff",
  5: "#f5b942",
};
const costColor = (cost: number) => COST_COLOR[cost] ?? "#ff6b6b";

/** Trait badge fill by the style the trait reaches on the board. */
const BADGE_FILL: Record<TraitStyle, string> = {
  bronze: "#a0683f",
  silver: "#8d99a8",
  gold: "#c9a13b",
  prismatic: "linear-gradient(135deg, #6fd3ff, #e98bff, #ffd36b)",
};

/**
 * The in-game board, 4 rows of 7 hexes with every other row shifted half a hex right, and the
 * board's traits beside it. Units stand where they were dragged, or fill free hexes in the order added
 * (the engine doesn't use positions). Clicking a unit steps its star level 1 → 2 → 3 → 1, dragging it
 * moves it (onto another unit, the two swap), dragging it off the board removes it, and so does the ×.
 */
export function HexBoard({
  board,
  stars,
  positions,
  onStars,
  onRemove,
  onMove,
  aside,
}: {
  board: UnitId[];
  stars: Record<UnitId, StarLevel>;
  positions: Record<UnitId, number>;
  onStars: (id: UnitId, stars: StarLevel) => void;
  onRemove: (id: UnitId) => void;
  onMove: (id: UnitId, hex: number) => void;
  /**
   * Shown left of the traits (the item bench), given the height in px it may fill without making the board
   * area taller: the taller of the hex board and the traits list. Null until measured, and when the layout
   * stacks (the bench is then under the board).
   */
  aside?: (fitHeight: number | null) => ReactNode;
}) {
  const hexes = useMemo(() => placeUnits(board, positions), [board, positions]);
  /*
   * Pointer dragging (mouse, pen and touch alike) of units between hexes, handled once on the board and
   * delegated by `data-unit` / `data-hex`. The pressed unit follows the pointer; the hex under it is the
   * target, found by hit-testing so the clipped hex shapes count. A press that doesn't travel DRAG_START px
   * stays a click.
   */
  const start = useRef<{ id: UnitId; hex: number; x: number; y: number } | null>(null);
  /** Set when a drag ends, so the click that follows the pointerup doesn't also step the stars. */
  const dragged = useRef(false);
  const [drag, setDrag] = useState<DragState>(null);

  const hexAt = (board: HTMLElement, x: number, y: number, from: number): number | null => {
    for (const el of document.elementsFromPoint(x, y)) {
      const slot = el.closest<HTMLElement>("[data-hex]");
      if (!slot || !board.contains(slot)) continue;
      const hex = Number(slot.dataset.hex);
      if (hex !== from) return hex;
    }
    return null;
  };

  const end = () => {
    start.current = null;
    setDrag(null);
  };

  /** Outside the hexes themselves: the box around the rows, not the grid, which stretches beside the traits. */
  const offBoard = (grid: HTMLElement, x: number, y: number) => {
    const rows = [...grid.children].map((r) => r.getBoundingClientRect());
    if (!rows.length) return false;
    const box = grid.getBoundingClientRect();
    const top = Math.min(...rows.map((r) => r.top));
    const bottom = Math.max(...rows.map((r) => r.bottom));
    return x < box.left || x > box.right || y < top || y > bottom;
  };

  const boardProps = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const unit = (e.target as HTMLElement).closest<HTMLElement>("[data-unit]");
      const slot = unit?.closest<HTMLElement>("[data-hex]");
      if (e.button !== 0 || !unit || !slot) return;
      unit.setPointerCapture(e.pointerId);
      start.current = { id: unit.dataset.unit!, hex: Number(slot.dataset.hex), x: e.clientX, y: e.clientY };
      dragged.current = false;
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const s = start.current;
      if (!s) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (!drag && Math.hypot(dx, dy) < DRAG_START) return;
      const over = hexAt(e.currentTarget, e.clientX, e.clientY, s.hex);
      const off = over === null && offBoard(e.currentTarget, e.clientX, e.clientY);
      setDrag({ id: s.id, dx, dy, over, off });
    },
    // Dropped on a hex it moves (or swaps); dropped off the board it leaves the team; between hexes, nothing.
    onPointerUp: () => {
      if (drag) {
        dragged.current = true;
        if (drag.over !== null) onMove(drag.id, drag.over);
        else if (drag.off) onRemove(drag.id);
      }
      end();
    },
    onPointerCancel: end,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Escape" && drag) end();
    },
    // The click that ends a drag isn't a star change.
    onClickCapture: (e: MouseEvent) => {
      if (!dragged.current) return;
      dragged.current = false;
      e.stopPropagation();
    },
  };

  const traits = useMemo(() => boardTraits(board, stars), [board, stars]);
  const byName = useMemo(() => new Map(traits.map((t) => [t.name, t])), [traits]);

  // The room beside the board: the hex rows' own height (not the grid's, which stretches to the tallest
  // neighbour, the bench included) or the traits list's, whichever is taller.
  const gridRef = useRef<HTMLDivElement>(null);
  const traitsRef = useRef<HTMLElement>(null);
  const [fitHeight, setFitHeight] = useState<number | null>(null);
  useEffect(() => {
    const grid = gridRef.current;
    const list = traitsRef.current;
    if (!grid || !list) return;
    const measure = () => {
      const box = grid.getBoundingClientRect();
      const traitsBox = list.getBoundingClientRect();
      // Stacked (a narrow panel), the bench sits under the board, not beside it: no height to fit.
      if (traitsBox.top >= box.bottom - 1) return setFitHeight(null);
      const rows = grid.lastElementChild?.getBoundingClientRect();
      const hexes = rows ? rows.bottom - box.top : 0;
      setFitHeight(Math.round(Math.max(hexes, traitsBox.height)));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  return (
    // The items and traits sit left of the board when the panel is wide, as in-game, and under it otherwise.
    // On a wide panel the board takes all the room the items and traits leave.
    <div className="@container/board mb-3 rounded-lg border border-line bg-panel-2/60 p-3">
      <div className="flex flex-col gap-4 @2xl/board:flex-row">
        <div className="order-last flex w-full min-w-0 items-start gap-4 @2xl/board:order-first @2xl/board:w-auto @2xl/board:shrink-0">
          {aside?.(fitHeight)}
          <TraitList ref={traitsRef} traits={traits} />
        </div>
        <div
          ref={gridRef}
          {...boardProps}
          className="@container min-w-0 pt-[1.5%] @2xl/board:flex-1"
          role="list"
          aria-label="Board"
        >
          {Array.from({ length: ROWS }, (_, row) => (
            <div
              key={row}
              className="flex"
              style={{
                gap: `${GAP}cqw`,
                marginLeft: row % 2 ? `${(W + GAP) / 2}cqw` : undefined,
                marginTop: row ? `${-ROW_OVERLAP}cqw` : undefined,
              }}
            >
              {Array.from({ length: COLS }, (_, col) => {
                const hex = row * COLS + col;
                const id = hexes[hex];
                const target = drag?.over === hex;
                return id ? (
                  <UnitHex
                    key={id}
                    id={id}
                    hex={hex}
                    stars={stars[id] ?? 1}
                    traits={byName}
                    onStars={onStars}
                    onRemove={onRemove}
                    moving={drag?.id === id ? drag : null}
                    target={target}
                  />
                ) : (
                  <EmptyHex key={hex} hex={hex} target={target} />
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const hexSize = { width: `${W}cqw`, height: `${H}cqw` };

function EmptyHex({ hex, target }: { hex: number; target: boolean }) {
  return (
    <div
      aria-hidden
      data-hex={hex}
      className={`shrink-0 ${target ? "bg-gold/50" : "bg-ink"}`}
      style={{ ...hexSize, clipPath: HEX }}
    />
  );
}

/** A unit being dragged: its offset, the hex under it, and whether it is off the board (a drop removes it). */
type DragState = { id: UnitId; dx: number; dy: number; over: number | null; off: boolean } | null;

function UnitHex({
  id,
  stars,
  traits,
  hex,
  onStars,
  onRemove,
  moving,
  target,
}: {
  id: UnitId;
  hex: number;
  stars: StarLevel;
  traits: Map<string, BoardTrait>;
  onStars: (id: UnitId, stars: StarLevel) => void;
  onRemove: (id: UnitId) => void;
  moving: DragState;
  target: boolean;
}) {
  const u = catalog.unit(id);
  const next = ((stars % 3) + 1) as StarLevel;
  return (
    <div
      role="listitem"
      data-hex={hex}
      className={`group relative shrink-0 ${
        moving
          ? // Off the board, the unit dims to grey with a red glow: letting go removes it.
            `pointer-events-none z-20 ${moving.off ? "opacity-70 grayscale drop-shadow-[0_0_8px_#d9626b]" : "opacity-60"}`
          : ""
      } ${
        // The unit a drop would swap with glows gold, visible through the half-transparent dragged unit.
        target ? "z-10 brightness-110 drop-shadow-[0_0_6px_#f0c060] [&>button]:!bg-[#f0c060]" : ""
      }`}
      style={{ ...hexSize, transform: moving ? `translate(${moving.dx}px, ${moving.dy}px) scale(1.08)` : undefined }}
    >
      <button
        type="button"
        data-unit={id}
        onClick={() => onStars(id, next)}
        aria-label={`${u.name}, ${stars}-star. Set ${next}-star`}
        title={`${u.name} (${u.cost}-cost, ${stars}-star): click for ${next}-star, drag to move, drag off the board to remove`}
        className={`absolute inset-0 touch-none select-none hover:brightness-110 ${moving ? "cursor-grabbing" : "cursor-grab"}`}
        style={{ clipPath: HEX, background: costColor(u.cost) }}
      >
        <span className="absolute inset-[4%] overflow-hidden bg-panel-2" style={{ clipPath: HEX }}>
          {u.icon && (
            <img
              src={u.icon}
              alt=""
              loading="lazy"
              draggable={false}
              className="h-full w-full object-cover"
              onError={(e) => (e.currentTarget.style.display = "none")}
            />
          )}
          {stars > 1 && (
            <span
              aria-hidden
              className={`absolute inset-x-0 top-[22%] text-center leading-none tracking-tighter drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)] ${
                stars === 3 ? "text-amber-300" : "text-slate-200"
              }`}
              style={{ fontSize: `${W * 0.2}cqw` }}
            >
              {"★".repeat(stars)}
            </span>
          )}
          <span
            className="absolute inset-x-0 bottom-[24%] truncate px-[6%] text-center font-semibold leading-none text-white [text-shadow:0_1px_2px_#000,0_0_3px_#000]"
            style={{ fontSize: `${W * 0.17}cqw` }}
          >
            {u.name}
          </span>
        </span>
      </button>

      {/* Trait badges straddle the top edge, outside the hex's clip. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 flex justify-center"
        style={{ top: `${-W * 0.12}cqw`, gap: `${W * 0.03}cqw` }}
      >
        {u.traits.map((name) => (
          <TraitBadge key={name} trait={traits.get(name)} name={name} size={W * 0.28} />
        ))}
      </span>

      <button
        type="button"
        onClick={() => onRemove(id)}
        aria-label={`Remove ${u.name}`}
        title={`Remove ${u.name}`}
        className="absolute right-[2%] top-[20%] flex h-5 w-5 items-center justify-center rounded-full border border-line bg-ink text-xs text-muted opacity-0 hover:text-bad focus:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
      >
        ×
      </button>
    </div>
  );
}

/** A trait's icon on a small hexagon, filled by the style it reaches (dark when inactive). */
function TraitBadge({
  trait,
  name,
  size,
  unit = "cqw",
}: {
  trait?: BoardTrait;
  name: string;
  size: number;
  unit?: string;
}) {
  const icon = trait?.icon ?? catalog.trait(name)?.icon ?? "";
  const fill = trait?.style ? BADGE_FILL[trait.style] : "#151b29";
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{
        width: `${size}${unit}`,
        height: `${(size * 2) / Math.sqrt(3)}${unit}`,
        clipPath: HEX,
        background: "#3b4661",
      }}
    >
      <span
        className="absolute inset-[10%] flex items-center justify-center"
        style={{ clipPath: HEX, background: fill }}
      >
        {icon && <img src={icon} alt="" className="h-[60%] w-[60%] object-contain" />}
      </span>
    </span>
  );
}

/**
 * The next breakpoint at or above the trait's level, or its top one once past it,
 * so "1/2 Bodyguard" needs one more and "2/2 Slayer" has a tier.
 */
const target = (t: BoardTrait) => t.breakpoints.find((b) => b >= t.count) ?? t.breakpoints.at(-1) ?? t.count;

/** Trait badges in the list are 1.92rem wide; a pointy-top hexagon is 2/√3 times as tall as it is wide. */
const LIST_BADGE = 1.92;
const LIST_BADGE_HEIGHT = (LIST_BADGE * 2) / Math.sqrt(3);

/**
 * Every trait in the set at a two-digit level, the widest any label can be. The traits column is sized to
 * these, not to the board's own traits, so adding or removing units never changes the board's size.
 */
const SIZER_TRAITS: BoardTrait[] = snapshot.traits.map((t) => {
  const count = Math.max(10, ...t.breakpoints);
  return { name: t.name, icon: "", count, breakpoints: [count], countsStars: !!t.countsStars, style: null };
});

/** Traits listed at a time; the rest are a click of "+" away. */
const TRAITS_PER_PAGE = 8;

/**
 * The board's traits, eight at a time (highest style first). With more, a "+" button under the list shows
 * the next eight, and from the last page goes back to the first.
 */
function TraitList({ traits, ref }: { traits: BoardTrait[]; ref: Ref<HTMLElement> }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(traits.length / TRAITS_PER_PAGE));
  // Fewer traits than when the page was picked (a unit removed) can leave it past the end.
  const at = page % pages;
  const shown = traits.slice(at * TRAITS_PER_PAGE, (at + 1) * TRAITS_PER_PAGE);
  const next = (at + 1) % pages;
  const nextLabel =
    next === 0
      ? `Back to the first ${TRAITS_PER_PAGE} traits`
      : `Show traits ${next * TRAITS_PER_PAGE + 1}-${Math.min(traits.length, (next + 1) * TRAITS_PER_PAGE)} of ${traits.length}`;
  // A short last page is padded with empty rows, so the list (and the + button under it) keeps its height.
  const padding = pages > 1 ? TRAITS_PER_PAGE - shown.length : 0;
  return (
    <div ref={ref as Ref<HTMLDivElement>} className="min-w-0 flex-1 @2xl/board:w-max @2xl/board:flex-none">
      {/*
       * Sizes the column to the widest trait in the set, so neither paging nor adding units moves the board.
       * It has no height and isn't seen or read; only its width counts.
       */}
      <div aria-hidden className="invisible h-0 overflow-hidden">
        {SIZER_TRAITS.map((t) => (
          <div key={t.name} className="flex items-center gap-1.5 whitespace-nowrap text-[0.4375rem]">
            <span className="shrink-0" style={{ width: `${LIST_BADGE}rem` }} />
            <TraitLabel trait={t} />
          </div>
        ))}
      </div>
      {!traits.length && <p className="text-[0.375rem] text-muted">Traits show here as you add units.</p>}
      {traits.length > 0 && (
        <ul
          aria-label="Board traits"
          className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-1.5 @md/board:grid-cols-3 @2xl/board:flex @2xl/board:flex-col"
        >
          {shown.map((t) => (
            <li
              key={t.name}
              className={`flex min-w-0 items-center gap-1.5 text-[0.4375rem] ${t.style ? "" : "text-muted"}`}
              title={`${t.name}: ${t.count}${t.countsStars ? " stars" : ""} (breakpoints ${t.breakpoints.join(" / ")})${
                t.style ? `, ${t.style}` : ", inactive"
              }`}
            >
              <TraitBadge trait={t} name={t.name} size={LIST_BADGE} unit="rem" />
              <TraitLabel trait={t} />
            </li>
          ))}
          {Array.from({ length: padding }, (_, i) => (
            <li key={`pad-${i}`} aria-hidden className="invisible" style={{ height: `${LIST_BADGE_HEIGHT}rem` }} />
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="mt-1.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPage(next)}
            aria-label={nextLabel}
            title={nextLabel}
            className="flex h-[1.92rem] w-[1.92rem] items-center justify-center rounded-full border border-line text-base font-semibold leading-none text-muted hover:border-gold hover:text-gold-bright"
          >
            +
          </button>
          <span className="text-[0.4375rem] tabular-nums text-muted" aria-live="polite">
            {at + 1}/{pages}
          </span>
        </div>
      )}
    </div>
  );
}

/** "2/3 Heartsteel": the trait's level over its next breakpoint, then its name. */
function TraitLabel({ trait: t }: { trait: BoardTrait }) {
  return (
    <span className="min-w-0 truncate">
      <span className={t.style ? "font-semibold" : ""}>
        {t.count}/{target(t)}
      </span>{" "}
      {t.name}
      {t.countsStars && <span aria-label=" (stars)">★</span>}
    </span>
  );
}
