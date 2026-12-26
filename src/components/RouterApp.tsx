"use client";

import { bagSize } from "@/engine/catalog";
import { catalog } from "@/data";
import { initial, useGame } from "@/store/useGame";
import { AugmentDock } from "./AugmentPanel";
import { BoardPicker } from "./BoardPicker";
import { ComponentPicker } from "./ComponentPicker";
import { EconomyPicker } from "./EconomyPicker";
import { GalaxyPicker } from "./GalaxyPicker";
import { HeldItemsPicker } from "./HeldItemsPicker";
import { ItemBench, holdsAnything } from "./ItemBench";
import { Branch, Connector, FlowLabel, Merge, Split } from "./flow";
import { RecommendationCard } from "./RecommendationCard";
import { OpponentsWidget } from "./OpponentsWidget";
import { useRanking } from "./useRanking";

const BRANCHES = 3;
const EXTRA = 2;

/** The galaxy is the first thing a player learns, so it opens the flow, ahead of step 1; sets without galaxies skip it. */
const HAS_GALAXY = catalog.galaxies.length > 0;

export function RouterApp() {
  const { state, ranking, hits } = useRanking(BRANCHES + EXTRA);
  const { components, items, board, augments, scout, stage, gold } = state;
  const boardSkipped = useGame((s) => s.boardSkipped);

  // Each step appears once the one before it has an answer.
  // A game started from the quick bar may have no components yet, so anything entered opens the board step.
  const showBoard =
    bagSize(components) > 0 || items.length > 0 || board.length > 0 || augments.length > 0 || stage !== initial.stage || gold !== initial.gold;
  const bench = holdsAnything(components, items);
  // With the bench, step 1 is three columns: the pickers, and the bench between them at its own width.
  const benchColumns = bench ? "minmax(0, 1fr) auto minmax(0, 1fr)" : undefined;
  // Augments sit in their own panel (AugmentDock), outside the flow, so the results follow the board step.
  const showResults = showBoard && (board.length > 0 || boardSkipped);

  const extra = ranking.slice(BRANCHES, BRANCHES + EXTRA);

  const card = (i: number) => (
    <RecommendationCard
      rec={ranking[i]}
      rank={i + 1}
      ranking={ranking}
      contested={scout.contested}
      hits={hits.get(ranking[i].comp.slug) ?? []}
      taken={augments}
    />
  );

  return (
    <main className="mx-auto max-w-7xl px-4 py-8">
      <div className="mx-auto mb-6 max-w-2xl text-center">
        <h1 className="text-3xl font-semibold text-gold">What are you holding?</h1>
        <p className="mt-2 text-sm text-muted">
          {HAS_GALAXY
            ? "Start with the galaxy, then your item components and anything already built."
            : "Start with your item components and anything already built."}{" "}
          Dao TFT builds the path from there: your board, then the compositions worth playing. Your augments go in the
          panel at the top left, at any point.
        </p>
      </div>

      {HAS_GALAXY && (
        <>
          <GalaxyPicker />
          <Split n={bench ? 3 : 2} columns={benchColumns} skip={bench ? [1] : []} />
        </>
      )}

      {/* The bench between the pickers shows everything held, once something is. */}
      <Merge into={showBoard} columns={benchColumns}>
        <ComponentPicker step={1} />
        {bench && <ItemBench />}
        <HeldItemsPicker step={1} />
      </Merge>

      {showBoard && (
        <Merge into={showResults}>
          <EconomyPicker step={2} />
          <BoardPicker step={2} />
        </Merge>
      )}

      {showResults && (
        <>
          <h2 className="sr-only">Your options</h2>
          <Connector />

          <div className="min-w-0">
            <FlowLabel>Compositions you can play</FlowLabel>
            <Branch>
              {Array.from({ length: BRANCHES }, (_, i) => (
                <div key={ranking[i].comp.slug}>{card(i)}</div>
              ))}
            </Branch>

            <details className="mt-6 rounded-lg border border-line bg-panel/60 p-4">
              <summary className="cursor-pointer text-sm text-muted hover:text-gold-bright">
                {extra.length} more option{extra.length === 1 ? "" : "s"}
              </summary>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {extra.map((rec, i) => (
                  <div key={rec.comp.slug}>{card(BRANCHES + i)}</div>
                ))}
              </div>
            </details>
          </div>
        </>
      )}

      <AugmentDock />
      <OpponentsWidget />
    </main>
  );
}
