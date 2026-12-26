import { useMemo } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { catalog, compBySlug, COMPONENT_ORDER, comps, economyModel } from "@/data";
import { pickAugmentAt } from "@/engine/augments";
import { fitBoard, starsOn, teamSize } from "@/engine/board";
import { benchSlots, craftSlots, slotId, slotKind, swapSlots } from "@/engine/bench";
import { moveUnit, positionsOn } from "@/engine/hexes";
import { MAX_STREAK, advanceRound, type QuickState, type Streak } from "@/engine/quick";
import { scoutFromOpponents } from "@/engine/scout";
import { knownOnly } from "./savedGame";
import type { AugmentId, ComponentId, GameState, ItemId, ScoutState, StarLevel, UnitId } from "@/engine/types";

export const OPPONENTS = 7;
const compSlugs = new Set(comps.map((c) => c.slug));
export const LEVELS = [2, 3, 4, 5, 6, 7, 8, 9, 10];
/** Changes that can be undone. */
const HISTORY = 30;
/** Keystrokes in one field this close together undo as one change. */
const COALESCE_MS = 1000;
export { MAX_STREAK };
export type StreakKind = Streak["kind"];

/** Everything about the game in progress: what is saved, and what undo restores. */
interface Game extends Omit<GameState, "scout"> {
  /** Comp slug each opponent is playing, or null if unknown. */
  opponents: (string | null)[];
  /** The flow moves on without a board / augment when the player says they have none yet. */
  boardSkipped: boolean;
  augmentSkipped: boolean;
  /** Gold was projected by "next round" rather than entered, so it may be off. */
  goldEstimated: boolean;
  /** The game's galaxy (Set 19), or null until named. */
  galaxy: string | null;
  /** The current win or loss streak, 0 to MAX_STREAK rounds. It adds streak gold to each round's income. */
  streak: Streak;
  /** The hex each unit was dragged to on the board view (display only; units without one fill free hexes). */
  positions: Record<UnitId, number>;
  /**
   * The item bench's order as the player arranged it (`i:<item>` / `c:<component>` per slot). Entries for
   * things no longer held are skipped, and anything new goes after them (see `benchSlots`).
   */
  benchOrder: string[];
}

interface GameStore extends Game {
  history: Game[];
  /** Player level, plus one per held Tactician's item, caps how many units can be on the board. */
  setLevel: (level: number) => void;
  setGold: (gold: number | null) => void;
  setHp: (hp: number | null) => void;
  setStage: (stage: string | null) => void;
  setGalaxy: (galaxy: string | null) => void;
  /** Switches between a win and a loss streak, keeping the count. */
  toggleStreakKind: () => void;
  setStreakCount: (count: number) => void;
  addComponent: (id: ComponentId) => void;
  removeComponent: (id: ComponentId) => void;
  addItem: (id: ItemId) => void;
  /**
   * Drops bench slot `from` onto slot `to`. Component onto component crafts the item they make (both used up,
   * the item in the target's slot); anything else swaps the two slots.
   */
  dropOnBench: (from: number, to: number) => void;
  removeItem: (id: ItemId) => void;
  toggleUnit: (id: UnitId) => void;
  /** Star level of a unit already on the board. */
  setStars: (id: UnitId, stars: StarLevel) => void;
  /** Drags a board unit to a hex: it moves there, or swaps with the unit standing on it. */
  moveUnit: (id: UnitId, hex: number) => void;
  skipBoard: () => void;
  skipAugment: () => void;
  /**
   * Select or deselect the augment for one selection (0 = 2-1, 1 = 3-2, 2 = 4-2).
   * Selections fill in order, so `augments[i]` is always the pick at selection i.
   */
  pickAugment: (selection: number, id: AugmentId) => void;
  setOpponent: (index: number, slug: string | null) => void;
  /** Applies a state worked out by the quick bar (`runQuick`). */
  apply: (next: QuickState) => void;
  /** Moves to the next round, adding a round's income (base, interest, streak gold) to gold as an estimate. */
  nextRound: () => void;
  /** After a player combat: the streak moves on, then the next round with its income (and a win's gold). */
  combat: (result: "won" | "lost") => void;
  undo: () => void;
  /** Undoes the last change only if it touched nothing outside the economy controls (see `canUndoEconomy`). */
  undoEconomy: () => void;
  reset: () => void;
}

export const initial: Game = {
  components: {},
  items: [],
  board: [],
  stars: {},
  level: 3,
  gold: 10,
  goldEstimated: false,
  hp: 100,
  stage: "2-1",
  galaxy: null,
  streak: { kind: "win", count: 0 },
  positions: {},
  benchOrder: [],
  boardSkipped: false,
  augmentSkipped: false,
  augments: [],
  opponents: Array<string | null>(OPPONENTS).fill(null),
};
const GAME_KEYS = Object.keys(initial) as (keyof Game)[];
const gameOf = (s: Game): Game => Object.fromEntries(GAME_KEYS.map((k) => [k, s[k]])) as unknown as Game;

/** What the economy controls set: undoing one of these never touches items, board, augments or opponents. */
const ECONOMY_KEYS = new Set<keyof Game>(["level", "gold", "goldEstimated", "hp", "stage", "streak"]);

/** The last undoable change only touched economy fields (gold, HP, stage, level, streak). */
export const canUndoEconomy = (s: GameStore): boolean => {
  const prev = s.history.at(-1);
  return prev !== undefined && GAME_KEYS.every((k) => ECONOMY_KEYS.has(k) || prev[k] === s[k]);
};

/** The quick bar's view of the game. */
export const quickStateOf = (s: Game): QuickState => ({
  components: s.components,
  items: s.items,
  board: s.board,
  stars: s.stars,
  augments: s.augments,
  level: s.level,
  gold: s.gold,
  goldEstimated: s.goldEstimated,
  hp: s.hp,
  stage: s.stage,
  galaxy: s.galaxy,
  streak: s.streak,
});

let last = { key: "", at: 0 };

export const useGame = create<GameStore>()(
  persist<GameStore, [], [], Game>(
    (set) => {
      /**
       * Every change goes through here so it can be undone. A change that returns
       * the state unchanged records nothing; repeats of one `coalesce` key in quick
       * succession (typing "52" into the gold field) undo together.
       */
      const change = (fn: (s: GameStore) => Partial<Game> | GameStore, coalesce = "") =>
        set((s) => {
          const patch = fn(s);
          if (patch === s) return s;
          const now = Date.now();
          const merge = coalesce !== "" && last.key === coalesce && now - last.at < COALESCE_MS;
          last = { key: coalesce, at: now };
          return merge ? patch : { ...patch, history: [...s.history, gameOf(s)].slice(-HISTORY) };
        });

      return {
        ...initial,
        history: [],
        addComponent: (id) => change((s) => ({ components: { ...s.components, [id]: (s.components[id] ?? 0) + 1 } })),
        removeComponent: (id) =>
          change((s) => {
            if (!s.components[id]) return s;
            const next = { ...s.components, [id]: s.components[id] - 1 };
            if (!next[id]) delete next[id];
            return { components: next };
          }),
        addItem: (id) => change((s) => ({ items: [...s.items, id] })),
        dropOnBench: (from, to) =>
          change((s) => {
            const slots = benchSlots(s.items, s.components, s.benchOrder, COMPONENT_ORDER);
            const [a, b] = [slots[from], slots[to]];
            if (!a || !b || from === to) return s;
            if (slotKind(a) === "component" && slotKind(b) === "component") {
              const item = catalog.craft(slotId(a), slotId(b));
              const crafted = item && craftSlots(slots, from, to, item);
              if (!crafted) return s;
              const components = { ...s.components };
              for (const id of [slotId(a), slotId(b)]) {
                components[id] -= 1;
                if (!components[id]) delete components[id];
              }
              return { components, items: [...s.items, item], benchOrder: crafted };
            }
            const swapped = swapSlots(slots, from, to);
            return swapped ? { benchOrder: swapped } : s;
          }),
        removeItem: (id) =>
          change((s) => {
            const i = s.items.lastIndexOf(id);
            if (i < 0) return s;
            const items = s.items.filter((_, j) => j !== i);
            // Losing a Tactician's item loses its board slot.
            const { board, stars } = fitBoard(s.board, s.stars, s.level, items);
            return { items, board, stars };
          }),
        setLevel: (level) =>
          change((s) => {
            if (s.level === level) return s;
            const { board, stars } = fitBoard(s.board, s.stars, level, s.items);
            return { level, board, stars };
          }),
        setGold: (gold) => change((s) => (s.gold === gold ? s : { gold, goldEstimated: false }), "gold"),
        setHp: (hp) => change((s) => (s.hp === hp ? s : { hp }), "hp"),
        setStage: (stage) => change((s) => (s.stage === stage ? s : { stage })),
        setGalaxy: (galaxy) => change((s) => (s.galaxy === galaxy ? s : { galaxy })),
        toggleStreakKind: () =>
          change((s) => ({ streak: { ...s.streak, kind: s.streak.kind === "win" ? "loss" : "win" } })),
        setStreakCount: (count) =>
          change((s) => {
            const next = Math.max(0, Math.min(MAX_STREAK, Math.round(count)));
            return s.streak.count === next ? s : { streak: { ...s.streak, count: next } };
          }, "streak"),
        toggleUnit: (id) =>
          change((s) => {
            if (s.board.includes(id)) {
              const board = s.board.filter((u) => u !== id);
              return { board, stars: starsOn(board, s.stars), positions: positionsOn(board, s.positions) };
            }
            return s.board.length < teamSize(s.level, s.items) ? { board: [...s.board, id] } : s;
          }),
        setStars: (id, stars) =>
          change((s) =>
            !s.board.includes(id) || (s.stars[id] ?? 1) === stars
              ? s
              : { stars: starsOn(s.board, { ...s.stars, [id]: stars }) },
          ),
        moveUnit: (id, hex) =>
          change((s) => {
            const positions = moveUnit(s.board, s.positions, id, hex);
            return positions ? { positions } : s;
          }),
        skipBoard: () => change((s) => (s.boardSkipped ? s : { boardSkipped: true })),
        skipAugment: () => change((s) => (s.augmentSkipped ? s : { augmentSkipped: true })),
        pickAugment: (selection, id) =>
          change((s) => {
            const augments = pickAugmentAt(s.augments, selection, id);
            return augments ? { augments } : s;
          }),
        setOpponent: (index, slug) =>
          change((s) => ({ opponents: s.opponents.map((o, i) => (i === index ? slug : o)) })),
        apply: (next) => change(() => next),
        nextRound: () => change((s) => advanceRound(quickStateOf(s), economyModel)),
        combat: (result) => change((s) => advanceRound(quickStateOf(s), economyModel, result)),
        undo: () =>
          set((s) => {
            if (!s.history.length) return s;
            last = { key: "", at: 0 };
            return { ...s.history.at(-1)!, history: s.history.slice(0, -1) };
          }),
        undoEconomy: () =>
          set((s) => {
            if (!canUndoEconomy(s)) return s;
            last = { key: "", at: 0 };
            return { ...s.history.at(-1)!, history: s.history.slice(0, -1) };
          }),
        reset: () => change(() => initial),
      };
    },
    {
      name: "dao-tft-game",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => gameOf(s),
      // A save from an older set or patch can name units, items, augments or comps that are gone.
      merge: (saved, current) => ({ ...current, ...knownOnly((saved ?? {}) as Partial<Game>, catalog, compSlugs) }),
      // Rehydrated in RouterApp after mount, so the static HTML matches the first render.
      skipHydration: true,
    },
  ),
);

/** Units the lobby is contesting, from the comps picked for each opponent. */
export function useScout(): ScoutState {
  const opponents = useGame((s) => s.opponents);
  return useMemo(() => scoutFromOpponents(opponents.map((slug) => (slug ? compBySlug(slug) : undefined))), [opponents]);
}
