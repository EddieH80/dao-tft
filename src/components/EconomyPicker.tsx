"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import { economyModel, engine } from "@/data";
import { COMP_STYLES } from "@/data/schema";
import { economyStages, stageLabels, type Verdict } from "@/engine/economy";
import { LEVELS, MAX_STREAK, canUndoEconomy, useGame, type StreakKind } from "@/store/useGame";

/** Level, stage, gold, HP and streak, round and combat buttons, and which comp styles that economy can reach. */
export function EconomyControls() {
  const board = useGame((s) => s.board);
  const stars = useGame((s) => s.stars);
  const level = useGame((s) => s.level);
  const setLevel = useGame((s) => s.setLevel);
  const gold = useGame((s) => s.gold);
  const goldEstimated = useGame((s) => s.goldEstimated);
  const hp = useGame((s) => s.hp);
  const stage = useGame((s) => s.stage);
  const setGold = useGame((s) => s.setGold);
  const setHp = useGame((s) => s.setHp);
  const setStage = useGame((s) => s.setStage);
  const nextRound = useGame((s) => s.nextRound);
  const streak = useGame((s) => s.streak);
  const toggleStreakKind = useGame((s) => s.toggleStreakKind);
  const setStreakCount = useGame((s) => s.setStreakCount);
  const combat = useGame((s) => s.combat);
  const canUndo = useGame(canUndoEconomy);
  const undoEconomy = useGame((s) => s.undoEconomy);
  const last = stage === LAST_STAGE;
  const outlooks = useMemo(
    () => engine.styleOutlooks({ level, gold, hp, stage }, board, stars),
    [level, gold, hp, stage, board, stars],
  );

  return (
    <section aria-labelledby="economy-heading">
      <SectionHeading id="economy-heading">Economy</SectionHeading>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Level</span>
            <div role="radiogroup" aria-label="Player level" className="flex flex-wrap gap-1">
              {LEVELS.map((l) => (
                <button
                  key={l}
                  role="radio"
                  aria-checked={level === l}
                  onClick={() => setLevel(l)}
                  className={`h-7 w-7 rounded-md border text-xs font-semibold ${
                    level === l
                      ? "border-gold bg-panel-2 text-gold-bright"
                      : "border-line text-muted hover:border-muted"
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <StageField value={stage} onChange={setStage} />
            <NumberField label="Gold" value={gold} onChange={setGold} max={200} estimated={goldEstimated} />
            <NumberField label="HP" value={hp} onChange={setHp} max={100} />
            <StreakField
              kind={streak.kind}
              count={streak.count}
              onToggle={toggleStreakKind}
              onChange={setStreakCount}
            />
          </div>
        </div>
        {/* Everything that moves the game on a round, together, with the undo for it. */}
        <div
          role="group"
          aria-labelledby="advance-round-heading"
          className="flex flex-col gap-1.5 rounded-lg border border-line bg-panel-2/40 px-2 py-1.5 sm:ml-auto"
        >
          <span id="advance-round-heading" className="text-[10px] font-semibold tracking-wider text-gold uppercase">
            Advance round
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={nextRound}
              disabled={last}
              title={`Move to the next round (past the carousel) and add a round's income: 5 base gold (4 moving on from 2-1), interest (1 per 10 gold, up to 5) and streak gold (1 for a 2-4 streak, 2 for 5, 3 for 6+). The gold is marked ~ as an estimate until you correct it.`}
              className="rounded-md border border-gold/60 px-2.5 py-1 text-xs font-semibold text-gold-bright hover:bg-panel-2 disabled:opacity-40"
            >
              Next round →
            </button>
            <button
              type="button"
              onClick={undoEconomy}
              disabled={!canUndo}
              title={
                canUndo
                  ? "Undo the last round (Next round, Won or Lost combat), or whatever economy change came after it: a gold, HP, stage, level or streak edit."
                  : "Nothing to undo here: the last change was to the board, items, augments or opponents (use u in the quick bar for that)."
              }
              className="rounded-md border border-line px-2.5 py-1 text-xs font-semibold text-muted hover:border-muted hover:bg-panel-2 disabled:opacity-40"
            >
              ↶ Undo last round
            </button>
            <button
              type="button"
              onClick={() => combat("won")}
              disabled={last}
              title="After a player combat you won: the win streak grows by 1 (or a new one starts at 1), +1 gold for the win, then the next round with its income and streak gold."
              className="rounded-md border border-streak-win/60 px-2.5 py-1 text-xs font-semibold text-streak-win hover:bg-panel-2 disabled:opacity-40"
            >
              Won combat
            </button>
            <button
              type="button"
              onClick={() => combat("lost")}
              disabled={last}
              title="After a player combat you lost: the stage's base damage comes off your HP (2 in stage 2, 6 in 3, 7 in 4, 10 in 5, 12 in 6, 17 in 7; the damage for the units you lost by isn't known, so correct HP if you know it), the loss streak grows by 1 (or a new one starts at 1), then the next round with its income and streak gold."
              className="rounded-md border border-streak-loss/60 px-2.5 py-1 text-xs font-semibold text-streak-loss hover:bg-panel-2 disabled:opacity-40"
            >
              Lost combat
            </button>
          </div>
        </div>
      </div>
      {outlooks.size > 0 ? (
        <p className="text-xs text-muted" aria-live="polite">
          At this economy:{" "}
          {VERDICTS.map(({ verdict, label, style }) => {
            const styles = COMP_STYLES.filter((s) => outlooks.get(s)?.verdict === verdict);
            if (!styles.length) return null;
            return (
              <span key={verdict} className="mr-2">
                <span className={style}>{label}</span> {styles.map((s) => economyModel.styles[s].label).join(", ")}.
              </span>
            );
          })}
        </p>
      ) : (
        <p className="text-xs text-muted">
          Add your {[stage === null && "stage", gold === null && "gold"].filter(Boolean).join(" and ")} to see which
          comp styles (reroll, fast 8, fast 9…) you can reach.
        </p>
      )}
    </section>
  );
}

/** A small heading for one part of the Economy & Board panel, with anything else on its line to the right. */
export function SectionHeading({ id, children, aside }: { id: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline gap-3">
      <h3 id={id} className="text-xs font-semibold uppercase tracking-wider text-gold">
        {children}
      </h3>
      {aside && <div className="ml-auto text-right">{aside}</div>}
    </div>
  );
}

/** Every round from 2-1 to 7-7, in order, without the carousels (2-4, 3-4, ...), which don't count for the economy. */
const STAGE_LIST = economyStages(economyModel);
/** Every round, carousels included: a carousel set elsewhere (the quick bar) still shows, unmarked. */
const ALL_STAGES = stageLabels(economyModel);
const STAGES = new Set(STAGE_LIST);
const FIRST_STAGE = "2-1";
const LAST_STAGE = STAGE_LIST.at(-1)!;

/**
 * A round typed as "3-2", or stepped a round at a time with − and +. Only a real round
 * from 2-1 to the last stage is saved; anything else stays in the box, marked, until it
 * is fixed or cleared.
 */
function StageField({ value, onChange }: { value: string | null; onChange: (stage: string | null) => void }) {
  const id = useId();
  const [draft, setDraft] = useState(value ?? "");
  // The stage also changes from elsewhere ("next round", the quick bar); show it when it does.
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setDraft(value ?? "");
  }
  const text = draft.trim();
  // A typed carousel isn't saved (it doesn't count for the economy), but one set elsewhere shows as it is.
  const invalid = text !== "" && !STAGES.has(text) && text !== value;
  // Steps from the saved round, between the rounds offered; with none yet, + starts at the first round.
  // From a carousel set elsewhere, − and + go to the rounds either side of it.
  const offered = value !== null && STAGES.has(value);
  const before =
    value === null ? 0 : STAGE_LIST.filter((s) => ALL_STAGES.indexOf(s) < ALL_STAGES.indexOf(value)).length;
  const at = value === null ? -1 : offered ? before : before - 0.5;
  const step = (by: number) => {
    if (at === -1 && by < 0) return;
    const target = by > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1;
    const next = STAGE_LIST[Math.max(0, Math.min(STAGE_LIST.length - 1, target))];
    setDraft(next);
    onChange(next);
  };

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-muted">
        Stage
      </label>
      <div
        className={`flex items-stretch overflow-hidden rounded-md border bg-ink focus-within:border-gold ${
          invalid ? "border-bad" : "border-line"
        }`}
      >
        <Stepper label="Previous round" onClick={() => step(-1)} disabled={at <= 0}>
          −
        </Stepper>
        <input
          id={id}
          value={draft}
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            const t = next.trim();
            if (t === "") onChange(null);
            else if (STAGES.has(t)) onChange(t);
          }}
          onKeyDown={(e) => {
            // Like the number fields, the arrow keys stand in for the − and + buttons.
            const by = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
            if (!by) return;
            e.preventDefault();
            step(by);
          }}
          onBlur={() => !invalid && setDraft(value ?? "")}
          placeholder="3-2"
          maxLength={3}
          autoComplete="off"
          aria-invalid={invalid}
          aria-describedby={invalid ? "stage-error" : undefined}
          className="w-10 bg-transparent py-1 text-center text-sm outline-none placeholder:text-muted"
        />
        <Stepper label="Next round" onClick={() => step(1)} disabled={at >= STAGE_LIST.length - 1}>
          +
        </Stepper>
      </div>
      {invalid && (
        <span id="stage-error" className="text-xs text-bad">
          A round like 3-2, from {FIRST_STAGE} to {LAST_STAGE}; carousels (3-4) don&apos;t count
        </span>
      )}
    </div>
  );
}

const VERDICTS: { verdict: Verdict; label: string; style: string }[] = [
  { verdict: "realistic", label: "Realistic:", style: "text-good" },
  { verdict: "stretch", label: "Stretch:", style: "text-warn" },
  { verdict: "unrealistic", label: "Not realistic:", style: "text-bad" },
];

/** A whole-number input where empty means "not given". */
function NumberField({
  label,
  value,
  onChange,
  max,
  estimated = false,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  max: number;
  /** The value was projected by "next round", not entered. */
  estimated?: boolean;
}) {
  const id = useId();
  const set = (n: number) => onChange(Math.max(0, Math.min(max, Math.round(n))));
  const step = (by: number) => set((value ?? 0) + by);
  return (
    <div
      className="flex items-center gap-2"
      title={estimated ? "Estimated from last round's income; correct it" : undefined}
    >
      <label htmlFor={id} className="text-muted">
        {label}
        {estimated && <span className="text-warn"> ~</span>}
      </label>
      <div className="flex items-stretch overflow-hidden rounded-md border border-line bg-ink focus-within:border-gold">
        <Stepper label={`Decrease ${label}`} onClick={() => step(-1)} disabled={value === 0}>
          −
        </Stepper>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          max={max}
          value={value ?? ""}
          onChange={(e) => {
            const n = e.target.valueAsNumber;
            if (Number.isNaN(n)) onChange(null);
            else set(n);
          }}
          placeholder="—"
          className="w-10 appearance-none bg-transparent py-1 text-center text-sm outline-none placeholder:text-muted [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none [-moz-appearance:textfield]"
        />
        <Stepper label={`Increase ${label}`} onClick={() => step(1)} disabled={value === max}>
          +
        </Stepper>
      </div>
    </div>
  );
}

const STREAK_LABEL: Record<StreakKind, { text: string; style: string }> = {
  win: { text: "Win streak", style: "border-streak-win/60 text-streak-win" },
  loss: { text: "Loss streak", style: "border-streak-loss/60 text-streak-loss" },
};

/**
 * The current streak: a button that switches between a win and a loss streak, and its length in rounds,
 * 0 to MAX_STREAK, with − and + like the other fields.
 */
function StreakField({
  kind,
  count,
  onToggle,
  onChange,
}: {
  kind: StreakKind;
  count: number;
  onToggle: () => void;
  onChange: (count: number) => void;
}) {
  const id = useId();
  const label = STREAK_LABEL[kind];
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onToggle}
        aria-label={`${label.text}; switch to a ${kind === "win" ? "loss" : "win"} streak`}
        title={`Switch to a ${kind === "win" ? "loss" : "win"} streak`}
        className={`h-7 rounded-md border px-2 text-xs font-semibold hover:bg-panel-2 ${label.style}`}
      >
        {label.text}
      </button>
      <div className="flex items-stretch overflow-hidden rounded-md border border-line bg-ink focus-within:border-gold">
        <Stepper label="Shorter streak" onClick={() => onChange(count - 1)} disabled={count === 0}>
          −
        </Stepper>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          max={MAX_STREAK}
          value={count}
          onChange={(e) => {
            const n = e.target.valueAsNumber;
            onChange(Number.isNaN(n) ? 0 : n);
          }}
          aria-label={`${label.text} length, 0 to ${MAX_STREAK} rounds`}
          className="w-10 appearance-none bg-transparent py-1 text-center text-sm outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none [-moz-appearance:textfield]"
        />
        <Stepper label="Longer streak" onClick={() => onChange(count + 1)} disabled={count === MAX_STREAK}>
          +
        </Stepper>
      </div>
    </div>
  );
}

/** A − or + button beside a number input; the arrow keys already step it from the keyboard. */
function Stepper({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="w-6 bg-panel-2 text-sm leading-none text-muted enabled:hover:text-gold-bright disabled:opacity-40"
    >
      {children}
    </button>
  );
}
