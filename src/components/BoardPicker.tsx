"use client";

import { useMemo, useState } from "react";
import { catalog } from "@/data";
import { extraSlots } from "@/engine/board";
import { useGame } from "@/store/useGame";
import { SectionHeading } from "./EconomyPicker";
import { HexBoard } from "./HexBoard";
import { ItemBench } from "./ItemBench";
import { Icon } from "./Icon";
import { CollapsibleGroup } from "./ui";

/** Every unit cost in the set, ascending: 1 to 5, plus Set 19's 7-cost unlockables. */
const COSTS = [...new Set(catalog.snapshot.units.map((u) => u.cost))].sort((a, b) => a - b);

/** The board: units on the hex board with their traits, and the unit search to add them. */
export function BoardEditor() {
  const [filter, setFilter] = useState("");
  const [openCosts, setOpenCosts] = useState<Set<number>>(new Set());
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

  const options = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return catalog.snapshot.units.filter((u) => !q || u.name.toLowerCase().includes(q));
  }, [filter]);

  const groups = useMemo(
    () => COSTS.map((cost) => ({ cost, units: options.filter((u) => u.cost === cost) })),
    [options],
  );
  const searching = filter.trim() !== "";

  const pick = (id: string) => {
    toggle(id);
    setFilter("");
  };

  const toggleCost = (cost: number) =>
    setOpenCosts((s) => {
      const next = new Set(s);
      if (!next.delete(cost)) next.add(cost);
      return next;
    });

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
          Click a unit to step its star level (1 → 2 → 3), drag it to another hex to move it; × removes it. A 2- or
          3-star carry pulls toward its reroll comp.
        </p>
      )}

      <input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        onKeyDown={(e) => {
          // Enter adds the first match that is not already on the board.
          const first = groups.flatMap((g) => g.units).find((u) => !board.includes(u.id));
          if (e.key === "Enter" && first && !full) pick(first.id);
          if (e.key === "Escape") setFilter("");
        }}
        placeholder="Search units"
        aria-label="Search units"
        className="mb-2 w-full rounded-md border border-line bg-ink px-3 py-1.5 text-sm placeholder:text-muted"
      />
      <div className="max-h-96 space-y-1.5 overflow-y-auto">
        {groups.map(({ cost, units }) =>
          searching && !units.length ? null : (
            <CollapsibleGroup
              key={cost}
              title={`${cost}-cost`}
              count={units.length}
              open={searching || openCosts.has(cost)}
              onToggle={() => toggleCost(cost)}
            >
              <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5">
                {units.map((u) => {
                  const on = board.includes(u.id);
                  return (
                    <li key={u.id}>
                      <button
                        disabled={!on && full}
                        onClick={() => pick(u.id)}
                        aria-pressed={on}
                        className={`flex w-full items-center gap-2 rounded-md border px-1.5 py-1 text-left text-sm ${
                          on ? "border-gold bg-panel-2" : "border-line enabled:hover:border-muted disabled:opacity-40"
                        }`}
                      >
                        <Icon src={u.icon} label={u.name} size={26} rounded="full" />
                        <span className="min-w-0 flex-1 truncate">{u.name}</span>
                        <span className="text-xs text-muted">{u.cost}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </CollapsibleGroup>
          ),
        )}
        {searching && !options.length && <p className="text-sm text-muted">No match.</p>}
      </div>

      {board.length === 0 && (
        <button onClick={skip} className="mt-3 text-sm text-muted underline decoration-line hover:text-gold-bright">
          I have no units yet — continue
        </button>
      )}
    </section>
  );
}
