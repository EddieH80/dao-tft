"use client";

import { useMemo, useState } from "react";
import { augmentStages, catalog, comps, engine } from "@/data";
import { AUGMENT_STRENGTH_BONUS, type AugmentTier } from "@/data/schema";
import type { Recommendation } from "@/engine/types";
import { useGame, useScout } from "@/store/useGame";
import { collapseOnBarClick, useFloating } from "./floating";
import { Icon } from "./Icon";
import { CollapsibleGroup, TagPill } from "./ui";

/** Augments some comp is built around or strongly wants; highlighted and listed first. */
const relevant = new Set(
  comps.flatMap((c) =>
    c.augmentModifiers.filter((m) => m.bonus >= AUGMENT_STRENGTH_BONUS.strong).map((m) => m.augment),
  ),
);

const TIERS: AugmentTier[] = ["silver", "gold", "prismatic"];
const TIER_DOT: Record<AugmentTier, string> = {
  silver: "bg-slate-300",
  gold: "bg-amber-400",
  prismatic: "bg-fuchsia-400",
};

/** Comps an augment rules out, named before the rest are counted. */
const RULED_OUT_SHOWN = 3;

const nameCounts = new Map<string, number>();
for (const a of catalog.snapshot.augments) nameCounts.set(a.name, (nameCounts.get(a.name) ?? 0) + 1);

/** Some augments share a name (Beast Within for Nidalee and for Sivir); tell them apart. */
function augmentLabel(id: string): string {
  const name = catalog.augmentName(id);
  return (nameCounts.get(name) ?? 0) > 1 ? `${name} (${id.split("_").pop()})` : name;
}

/**
 * The augments, docked at the top left like the augment icons beside the board in-game. Collapsed, it's a
 * rail of the three selections; expanded, the pickers. It sits outside the flowchart, so augments can be
 * set at any point, and the recommendations follow them.
 */
export function AugmentDock() {
  const open = useFloating((s) => s.open.augments);
  const show = useFloating((s) => s.show);
  const hide = useFloating((s) => s.hide);
  const augments = useGame((s) => s.augments);
  const tucked = useFloating((s) => s.augmentsTucked);
  const setTucked = useFloating((s) => s.setAugmentsTucked);
  // Which selection's search to focus on opening: the one clicked, or the next open one.
  const [focus, setFocus] = useState(0);

  const expand = (selection: number) => {
    setFocus(Math.min(selection, augments.length, augmentStages.length - 1));
    show("augments");
  };
  const collapse = () => hide("augments");

  if (!open && tucked) {
    // Tucked: a slim tab on the left edge, so the rail covers nothing while scrolling. A click brings the rail back.
    return (
      <button
        type="button"
        onClick={() => setTucked(false)}
        aria-label={`Show the augments rail (${augments.length} of ${augmentStages.length} picked)`}
        title="Show augments"
        className="group fixed top-20 left-0 z-30 flex cursor-pointer flex-col items-center gap-1.5 rounded-r-md border border-l-0 border-gold/40 bg-panel/95 px-1 py-2 shadow-lg shadow-black/40 hover:border-gold print:hidden"
      >
        <span className="rotate-180 text-[10px] font-semibold text-gold uppercase [writing-mode:vertical-rl]">
          Augments
        </span>
        <span className="text-[10px] text-muted">
          {augments.length}/{augmentStages.length}
        </span>
        <span aria-hidden className="text-sm leading-none text-muted group-hover:text-gold-bright">
          ›
        </span>
      </button>
    );
  }

  if (!open) {
    const summary = augmentStages
      .map((pool, i) => `${pool.stage} ${augments[i] ? augmentLabel(augments[i]) : "not picked"}`)
      .join(", ");
    return (
      <div className="fixed top-20 left-3 z-30 print:hidden">
        {/* The whole rail is one button. A click on a slot focuses that round's search; anywhere else, the next open one. */}
        <button
          type="button"
          onClick={(e) => {
            const slot = (e.target as HTMLElement).closest<HTMLElement>("[data-slot]")?.dataset.slot;
            expand(slot === undefined ? augments.length : Number(slot));
          }}
          aria-label={`Open augments (${summary})`}
          title="Open augments"
          className="group flex cursor-pointer flex-col items-center gap-[7px] rounded-lg border border-gold/40 bg-panel/95 p-[7px] shadow-lg shadow-black/40 hover:border-gold"
        >
          <span className="text-[10px] font-semibold tracking-normal text-gold uppercase">Augments</span>
          {augmentStages.map((pool, i) => {
            const picked = augments[i];
            const locked = i > augments.length;
            return (
              <span
                key={pool.stage}
                data-slot={i}
                title={picked ? `${pool.stage}: ${augmentLabel(picked)}` : `${pool.stage}: pick your augment`}
                className="flex w-16 flex-col items-center gap-0.5"
              >
                <span
                  className={`flex h-[45px] w-[45px] items-center justify-center rounded-md border text-[11px] font-semibold ${
                    picked
                      ? "border-gold bg-panel-2"
                      : `border-dashed border-line text-muted hover:border-gold hover:text-gold-bright ${locked ? "opacity-50" : ""}`
                  }`}
                >
                  {picked ? (
                    <Icon src={catalog.augmentIcon(picked)} label={augmentLabel(picked)} size={38} />
                  ) : (
                    pool.stage
                  )}
                </span>
                {/* The name, up to two lines; the full name is in the tooltip. */}
                {picked && (
                  <span className="line-clamp-2 w-full text-center text-[9px] leading-tight text-gold-bright">
                    {augmentLabel(picked)}
                  </span>
                )}
              </span>
            );
          })}
          <span aria-hidden className="text-base leading-none text-muted group-hover:text-gold-bright">
            ›
          </span>
        </button>
        {/* Tucks the rail away to the left edge, out of the page's way. */}
        <button
          type="button"
          onClick={() => setTucked(true)}
          aria-label="Tuck the augments rail away"
          title="Tuck away"
          className="absolute top-1/2 -right-3 flex h-8 w-3 -translate-y-1/2 items-center justify-center rounded-r-md border border-l-0 border-gold/40 bg-panel text-xs leading-none text-muted hover:border-gold hover:text-gold-bright"
        >
          ‹
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="Augments"
      onKeyDown={(e) => e.key === "Escape" && collapse()}
      className="fixed inset-x-0 top-14 bottom-0 z-40 flex flex-col border-line bg-panel shadow-2xl shadow-black/50 sm:inset-x-auto sm:top-20 sm:bottom-20 sm:left-3 sm:w-[360px] sm:rounded-lg sm:border print:hidden"
    >
      <header
        onClick={collapseOnBarClick(collapse)}
        title="Click to collapse"
        className="flex cursor-pointer items-center gap-2 border-b border-line px-3 py-2"
      >
        <h2 className="text-sm font-semibold tracking-wider text-gold uppercase">Augments</h2>
        <span className="text-xs text-muted">
          {augments.length}/{augmentStages.length}
        </span>
        <button
          type="button"
          onClick={collapse}
          className="ml-auto rounded px-2 py-0.5 text-lg leading-none text-muted hover:text-gold-bright"
          aria-label="Collapse the augments"
          title="Collapse (Esc)"
        >
          ‹
        </button>
      </header>
      <p className="px-3 pt-2 text-xs text-muted">
        Click the augment you took at each selection, in order. The recommendations follow them.
      </p>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pt-2 pb-3">
        {augmentStages.map((pool, i) => (
          <StagePanel key={pool.stage} selection={i} autoFocus={i === focus} />
        ))}
      </div>
    </section>
  );
}

function StagePanel({ selection, autoFocus }: { selection: number; autoFocus: boolean }) {
  const [filter, setFilter] = useState("");
  const [openTiers, setOpenTiers] = useState<Set<AugmentTier>>(new Set());
  const components = useGame((s) => s.components);
  const items = useGame((s) => s.items);
  const board = useGame((s) => s.board);
  const stars = useGame((s) => s.stars);
  const augments = useGame((s) => s.augments);
  const level = useGame((s) => s.level);
  const gold = useGame((s) => s.gold);
  const hp = useGame((s) => s.hp);
  const stage = useGame((s) => s.stage);
  const scout = useScout();
  const pick = useGame((s) => s.pickAugment);

  const pool = augmentStages[selection];
  const locked = selection > augments.length;
  const picked = augments[selection];

  const options = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return pool.augments
      .filter(
        (a) =>
          a.id === picked ||
          (!augments.includes(a.id) && (!q || augmentLabel(a.id).toLowerCase().includes(q))),
      )
      .sort(
        (a, b) =>
          Number(relevant.has(b.id)) - Number(relevant.has(a.id)) ||
          augmentLabel(a.id).localeCompare(augmentLabel(b.id)),
      );
  }, [pool, filter, augments, picked]);

  const groups = useMemo(
    () => TIERS.map((tier) => ({ tier, augments: options.filter((a) => a.tier === tier) })),
    [options],
  );
  const searching = filter.trim() !== "";

  const choose = (id: string) => {
    pick(selection, id);
    setFilter("");
  };

  const toggleTier = (tier: AugmentTier) =>
    setOpenTiers((s) => {
      const next = new Set(s);
      if (!next.delete(tier)) next.add(tier);
      return next;
    });

  // How this pick moved the ranking, compared with the picks before it.
  const outcome = useMemo(() => {
    if (!picked) return null;
    const before = { components, items, board, stars, augments: augments.slice(0, selection), scout, level, gold, hp, stage };
    return engine.adviseAugments(before, [picked])[0];
  }, [picked, selection, components, items, board, stars, augments, scout, level, gold, hp, stage]);

  return (
    <div className={`min-w-0 rounded-lg border p-3 ${picked ? "border-gold/60" : "border-line"} ${locked ? "opacity-50" : ""}`}>
      <h3 className="mb-2 flex items-center justify-between gap-2 text-sm font-semibold">
        <span>{pool.stage} augment</span>
        {picked && (
          <span className="flex min-w-0 items-center gap-1.5 text-xs font-normal text-gold">
            <Icon src={catalog.augmentIcon(picked)} label={augmentLabel(picked)} size={18} />
            <span className="truncate">{augmentLabel(picked)}</span>
          </span>
        )}
      </h3>

      {locked ? (
        <p className="text-xs text-muted">Pick your {augmentStages[selection - 1].stage} augment first.</p>
      ) : (
        <>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              // Enter takes the first match, skipping the augment already picked here.
              const first = groups.flatMap((g) => g.augments).find((a) => a.id !== picked);
              if (e.key === "Enter" && first) choose(first.id);
              // Esc clears a search first; with none, it collapses the panel.
              if (e.key === "Escape" && filter) {
                e.stopPropagation();
                setFilter("");
              }
            }}
            placeholder="Search augments you are offered"
            autoFocus={autoFocus}
            aria-label={`Search ${pool.stage} augments`}
            className="mb-2 w-full rounded-md border border-line bg-ink px-3 py-1.5 text-sm placeholder:text-muted"
          />
          <div className="space-y-1.5">
            {groups.map(({ tier, augments: tierAugments }) =>
              searching && !tierAugments.length ? null : (
                <CollapsibleGroup
                  key={tier}
                  title={`${tier[0].toUpperCase()}${tier.slice(1)}`}
                  count={tierAugments.length}
                  open={searching || openTiers.has(tier)}
                  onToggle={() => toggleTier(tier)}
                  marker={<span className={`h-1.5 w-1.5 rounded-full ${TIER_DOT[tier]}`} aria-hidden />}
                >
                  <ul className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                    {tierAugments.map((a) => {
                      const on = a.id === picked;
                      return (
                        <li key={a.id}>
                          <button
                            onClick={() => choose(a.id)}
                            aria-pressed={on}
                            title={`${a.tier[0].toUpperCase()}${a.tier.slice(1)} augment`}
                            className={`flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-xs ${
                              on
                                ? "border-gold bg-gold text-ink"
                                : relevant.has(a.id)
                                  ? "border-line text-gold-bright hover:border-gold"
                                  : "border-line text-muted hover:border-muted"
                            }`}
                          >
                            <Icon src={catalog.augmentIcon(a.id)} label={augmentLabel(a.id)} size={20} rounded="full" />
                            {augmentLabel(a.id)}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </CollapsibleGroup>
              ),
            )}
            {searching && !options.length && <p className="text-xs text-muted">No match.</p>}
          </div>
        </>
      )}

      {outcome && <Outcome ranking={outcome.ranking} topChanged={outcome.topChanged} />}
    </div>
  );
}

function Outcome({ ranking, topChanged }: { ranking: Recommendation[]; topChanged: boolean }) {
  const tagged = ranking.slice(0, 3).filter((r) => r.tags.length);
  const boosted = ranking.filter((r) => r.augmentBonus > 0).map((r) => r.comp.name);
  const ruledOut = ranking.filter((r) => r.unplayable.length).map((r) => r.comp.name);
  return (
    <div className="mt-3 border-t border-line pt-2 text-xs text-muted">
      <p>
        Best comp is <span className="text-gold-bright">{ranking[0].comp.name}</span>
        {topChanged ? " (this changed your top pick)" : ""}.
      </p>
      {tagged.length > 0 && (
        <ul className="mt-1 space-y-1">
          {tagged.map((r) => (
            <li key={r.comp.slug} className="flex flex-wrap items-center gap-2 text-gold-bright">
              {r.tags.map((t) => (
                <TagPill key={t} tag={t} />
              ))}
              <span>{r.comp.name}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1">
        {boosted.length > 0 ? `Your augments boost ${boosted.join(", ")}.` : "No curated comp is moved by your augments."}
      </p>
      {ruledOut.length > 0 && (
        <p className="mt-1 text-bad">
          They rule out {ruledOut.length} comp{ruledOut.length === 1 ? "" : "s"}: {ruledOut.slice(0, RULED_OUT_SHOWN).join(", ")}
          {ruledOut.length > RULED_OUT_SHOWN ? ` and ${ruledOut.length - RULED_OUT_SHOWN} more` : ""}.
        </p>
      )}
    </div>
  );
}
