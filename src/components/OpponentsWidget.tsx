"use client";

import { comps } from "@/data";
import { OPPONENTS, useGame } from "@/store/useGame";
import { Combobox } from "./Combobox";
import { collapseOnBarClick, useFloating } from "./floating";

const COMP_OPTIONS = [...comps]
  .sort((a, b) => a.name.localeCompare(b.name))
  .map((c) => ({ value: c.slug, label: c.name }));

/**
 * Opponents' comps, in a window that floats bottom-left on the Guided page, so scouting is at hand from
 * the first round. Contested comps rank lower, and the cards behind the window re-rank as you go.
 */
export function OpponentsWidget() {
  const open = useFloating((s) => s.open.opponents);
  const show = useFloating((s) => s.show);
  const hide = useFloating((s) => s.hide);
  const scouted = useGame((s) => s.opponents.filter(Boolean).length);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => show("opponents")}
        className="fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-full border border-gold bg-panel px-4 py-2.5 text-sm font-semibold text-gold-bright shadow-lg shadow-black/40 hover:bg-panel-2 print:hidden"
        aria-label={`Open opponents (${scouted} of ${OPPONENTS} set)`}
      >
        Opponents
        <span className={`text-xs font-normal ${scouted ? "text-gold-bright" : "text-muted"}`}>
          {scouted}/{OPPONENTS}
        </span>
      </button>
    );
  }

  return (
    <section
      aria-label="Opponent compositions"
      onKeyDown={(e) => e.key === "Escape" && hide("opponents")}
      className="fixed inset-x-0 top-14 bottom-0 z-40 flex flex-col border-line bg-panel shadow-2xl shadow-black/50 sm:inset-x-auto sm:top-auto sm:bottom-4 sm:left-4 sm:w-[340px] sm:rounded-lg sm:border print:hidden"
    >
      <header
        onClick={collapseOnBarClick(() => hide("opponents"))}
        title="Click to collapse"
        className="flex cursor-pointer items-center gap-2 border-b border-line px-3 py-2"
      >
        <h2 className="text-sm font-semibold tracking-wider text-gold uppercase">Opponents</h2>
        <span className="text-xs text-muted">
          {scouted}/{OPPONENTS} set
        </span>
        <button
          type="button"
          onClick={() => hide("opponents")}
          className="ml-auto rounded px-2 py-0.5 text-lg leading-none text-muted hover:text-gold-bright"
          aria-label="Collapse the opponents"
          title="Collapse (Esc)"
        >
          –
        </button>
      </header>
      <p className="px-3 pt-2 text-xs text-muted">What each opponent is playing. Contested comps rank lower.</p>
      <OpponentList />
    </section>
  );
}

function OpponentList() {
  const opponents = useGame((s) => s.opponents);
  const setOpponent = useGame((s) => s.setOpponent);
  return (
    <ul className="space-y-2 overflow-y-auto px-3 pt-2 pb-3 sm:overflow-visible">
      {opponents.map((slug, i) => (
        <li key={i} className="flex items-center gap-2">
          <label htmlFor={`opponent-${i}`} className="w-20 shrink-0 text-sm text-muted">
            Opponent {i + 1}
          </label>
          <Combobox
            id={`opponent-${i}`}
            options={COMP_OPTIONS}
            value={slug}
            onChange={(next) => setOpponent(i, next)}
            emptyLabel="Unknown"
            dropUp
          />
        </li>
      ))}
    </ul>
  );
}
