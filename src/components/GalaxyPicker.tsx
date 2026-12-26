"use client";

import { useId } from "react";
import { catalog } from "@/data";
import { useGame } from "@/store/useGame";
import { Combobox } from "./Combobox";

const GALAXIES = [...catalog.galaxies]
  .sort((a, b) => a.name.localeCompare(b.name))
  .map((g) => ({ value: g.id, label: g.name }));

/** The game's galaxy (Set 19), one per game. It opens the flow because it's the first thing a player learns. */
export function GalaxyPicker() {
  const id = useId();
  const galaxy = useGame((s) => s.galaxy);
  const setGalaxy = useGame((s) => s.setGalaxy);

  return (
    <div className="animate-pop relative z-10 mx-auto flex w-fit items-center gap-2 rounded-full border border-gold/40 bg-panel px-4 py-1.5 text-sm shadow-lg shadow-black/30">
      <label htmlFor={id} className="text-xs font-semibold tracking-wider text-gold uppercase">
        Galaxy
      </label>
      <Combobox id={id} options={GALAXIES} value={galaxy} onChange={setGalaxy} emptyLabel="No Encounter" className="w-56" />
    </div>
  );
}
