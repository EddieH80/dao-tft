"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { catalog } from "@/data";
import { extraSlots } from "@/engine/board";
import type { SnapshotUnit } from "@/data/schema";
import { useGame } from "@/store/useGame";
import { SectionHeading } from "./EconomyPicker";
import { HexBoard } from "./HexBoard";
import { ItemBench } from "./ItemBench";
import { Icon } from "./Icon";

/** Every unit cost in the set, ascending: 1 to 5, plus Set 19's 7-cost unlockables. */
const COSTS = [...new Set(catalog.snapshot.units.map((u) => u.cost))].sort((a, b) => a - b);
/** Matches listed for a typed search, as in the completed items search. */
const MAX_RESULTS = 8;

/** The board: the unit search above it, then units on the hex board with the items and traits beside them. */
export function BoardEditor() {
  const board = useGame((s) => s.board);
  const level = useGame((s) => s.level);
  const extra = useGame((s) => extraSlots(s.items));
  const toggle = useGame((s) => s.toggleUnit);
  const stars = useGame((s) => s.stars);
  const setStars = useGame((s) => s.setStars);
  const positions = useGame((s) => s.positions);
  const moveUnit = useGame((s) => s.moveUnit);
  const size = level + extra;
  const full = board.length >= size;
  const skip = useGame((s) => s.skipBoard);

  return (
    <section aria-labelledby="board-heading">
      <SectionHeading
        id="board-heading"
        aside={
          <p
            className={`text-xs ${full ? "text-gold-bright" : "text-muted"}`}
            title={
              extra > 0 ? `Level ${level} + ${extra} from Tactician's ${extra === 1 ? "item" : "items"}` : undefined
            }
          >
            {board.length}/{size} units
            {extra > 0 && <span className="block">+{extra} from Tactician&apos;s</span>}
          </p>
        }
      >
        Board
      </SectionHeading>
      <UnitSearch board={board} full={full} onToggle={toggle} />
      <HexBoard
        board={board}
        stars={stars}
        positions={positions}
        onStars={setStars}
        onRemove={toggle}
        onMove={moveUnit}
        aside={(fitHeight) => <ItemBench fitHeight={fitHeight} />}
      />
      {board.length > 0 && (
        <p className="-mt-1 mb-3 text-xs text-muted">
          Click a unit to step its star level (1 → 2 → 3), drag it to another hex to move it, or off the board (or ×) to
          remove it. A 2- or 3-star carry pulls toward its reroll comp.
        </p>
      )}

      {board.length === 0 && (
        <button onClick={skip} className="mt-3 text-sm text-muted underline decoration-line hover:text-gold-bright">
          I have no units yet — continue
        </button>
      )}
    </section>
  );
}

/**
 * The unit search, laid out like the completed items search: cost tabs beside the search box. Typing lists up
 * to eight matches (within the picked cost); picking a cost with nothing typed lists all of that cost. The list
 * floats over the board, so searching never moves it; clicking the open cost tab again closes it. Clicking a unit adds it, or removes it if it is on the
 * board; Enter adds the first match not on the board.
 */
function UnitSearch({ board, full, onToggle }: { board: string[]; full: boolean; onToggle: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [cost, setCost] = useState<number | "all">("all");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // A press anywhere outside the search closes its list.
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const q = query.trim().toLowerCase();
  const results = useMemo<SnapshotUnit[]>(() => {
    const inCost = catalog.snapshot.units.filter((u) => cost === "all" || u.cost === cost);
    if (!q) return cost === "all" ? [] : [...inCost].sort((a, b) => a.name.localeCompare(b.name));
    return inCost
      .filter((u) => u.name.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)) ||
          a.cost - b.cost ||
          a.name.localeCompare(b.name),
      )
      .slice(0, MAX_RESULTS);
  }, [q, cost]);
  const showing = open && (q !== "" || cost !== "all");

  const pick = (id: string) => {
    onToggle(id);
    setQuery("");
  };

  return (
    <div ref={rootRef} className="relative mb-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Unit cost">
          {(["all", ...COSTS] as const).map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={cost === c}
              // Clicking the open cost again closes its list; any other cost opens (or switches) it.
              onClick={() => {
                if (cost === c && showing) return setOpen(false);
                setCost(c);
                setOpen(true);
              }}
              className={`rounded-md border px-2 py-0.5 text-xs ${
                cost === c ? "border-gold bg-panel-2 text-gold-bright" : "border-line text-muted hover:border-muted"
              }`}
            >
              {c === "all" ? "All" : `${c}-cost`}
            </button>
          ))}
        </div>
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            const first = results.find((u) => !board.includes(u.id));
            if (e.key === "Enter" && first && !full) pick(first.id);
            if (e.key === "Escape") {
              setQuery("");
              setOpen(false);
            }
          }}
          placeholder="Search units, e.g. Jinx, Ahri, Sett"
          aria-label="Search units"
          className="min-w-48 flex-1 rounded-md border border-line bg-ink px-3 py-1.5 text-sm placeholder:text-muted"
        />
      </div>

      {showing && (
        <ul
          aria-label="Units"
          className="absolute inset-x-0 top-full z-40 mt-1 grid max-h-72 grid-cols-1 gap-1 overflow-y-auto rounded-lg border border-gold/40 bg-panel p-2 shadow-lg shadow-black/40 sm:grid-cols-2 lg:grid-cols-4"
        >
          {results.length ? (
            results.map((u) => {
              const on = board.includes(u.id);
              return (
                <li key={u.id}>
                  <button
                    type="button"
                    disabled={!on && full}
                    onClick={() => pick(u.id)}
                    aria-pressed={on}
                    title={on ? `Remove ${u.name}` : full ? "The board is full" : `Add ${u.name}`}
                    className={`flex w-full items-center gap-2 rounded-md border px-1.5 py-1 text-left text-sm ${
                      on ? "border-gold bg-panel-2" : "border-line enabled:hover:border-gold disabled:opacity-40"
                    }`}
                  >
                    <Icon src={u.icon} label={u.name} size={26} rounded="full" />
                    <span className="min-w-0 flex-1 truncate">{u.name}</span>
                    <span className="rounded border border-line px-1 text-[10px] uppercase tracking-wide text-muted">
                      {u.cost}-cost
                    </span>
                  </button>
                </li>
              );
            })
          ) : (
            <li className="col-span-full text-sm text-muted">No match.</li>
          )}
        </ul>
      )}
    </div>
  );
}
