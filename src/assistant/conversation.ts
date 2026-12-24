"use client";
/**
 * The widget's conversation: one entry per message, kept in memory for the visit (not across a full
 * reload), so it survives switching between the Guided and Quick pages.
 *
 * An open entry is reduced against the game state every time it is shown or applied (`resolveEntry`),
 * never against the state when the message was sent. Applying is one undo step.
 */
import { create } from "zustand";
import { aliases, augmentStages, catalog, economyModel } from "@/data";
import { QuickLexicon, runQuick, type QuickContext, type QuickState } from "@/engine/quick";
import { reduceReply, type ChipTone, type ReplyChip } from "./apply";
import type { Reply } from "./pipeline";

export const assistantCtx: QuickContext = {
  catalog,
  lexicon: new QuickLexicon(catalog, aliases),
  model: economyModel,
  augmentRounds: augmentStages.map((s) => ({ stage: s.stage, augments: new Set(s.augments.map((a) => a.id)) })),
};

/** Messages kept in the chat; older ones (with their replies) drop off the top. */
export const MAX_ENTRIES = 5;

export type EntryStatus = "thinking" | "open" | "applied" | "dismissed";

export interface Entry {
  id: number;
  text: string;
  reply: Reply | null;
  status: EntryStatus;
  dropped: string[];
  choices: Record<string, string>;
  /** The chips as they were applied, so an applied entry doesn't change with later edits. */
  appliedChips?: ReplyChip[];
}

/** What an entry would do to `state` right now. */
export interface Resolved {
  chips: ReplyChip[];
  canApply: boolean;
  /** Nothing understood: the reply was empty. */
  empty: boolean;
  action: { kind: "state"; state: QuickState } | { kind: "undo" } | { kind: "newGame" } | null;
}

export function resolveEntry(entry: Entry, state: QuickState, ctx: QuickContext = assistantCtx): Resolved {
  const reply = entry.reply;
  if (!reply) return { chips: [], canApply: false, empty: false, action: null };
  if (reply.kind === "quick") {
    const r = runQuick(reply.text, state, ctx);
    const chips = r.steps.map((s, i): ReplyChip => {
      const tone: ChipTone = s.skipped ? "skipped" : s.ok ? "ok" : "error";
      return { id: `q${i}`, text: s.text, tone };
    });
    return { chips, canApply: r.ok, empty: false, action: r.undo ? { kind: "undo" } : { kind: "state", state: r.state } };
  }
  const result = reduceReply(reply.plan, state, ctx, new Set(entry.dropped), new Map(Object.entries(entry.choices)));
  if (result.command === "undo")
    return { chips: [{ id: "undo", text: "Undo the last change", tone: "ok" }], canApply: true, empty: false, action: { kind: "undo" } };
  if (result.command === "newGame")
    return {
      chips: [{ id: "newGame", text: "Start a new game: clears everything (Undo brings it back)", tone: "ok", destructive: true }],
      canApply: true,
      empty: false,
      action: { kind: "newGame" },
    };
  return {
    chips: result.chips,
    canApply: result.canApply,
    empty: reply.plan.operations.length === 0,
    action: { kind: "state", state: result.state },
  };
}

/**
 * Up / Down through the visible messages, like a shell's history. `at` is the recalled message's index
 * in `count` messages, or null for the box being typed in. Up stops at the oldest visible message; Down
 * past the newest returns to the box (null).
 */
export function historyStep(count: number, at: number | null, dir: "up" | "down"): number | null {
  if (count === 0) return null;
  const i = at === null ? count : Math.min(at, count - 1);
  if (dir === "up") return Math.max(0, i - 1);
  return at === null || i + 1 >= count ? null : i + 1;
}

interface Conversation {
  entries: Entry[];
  add: (text: string) => number;
  answer: (id: number, reply: Reply) => void;
  toggleDrop: (id: number, chipId: string) => void;
  choose: (id: number, key: string, value: string) => void;
  close: (id: number, status: "applied" | "dismissed", appliedChips?: ReplyChip[]) => void;
}

let nextId = 1;

export const useConversation = create<Conversation>()((set) => {
  const update = (id: number, fn: (e: Entry) => Entry) =>
    set((s) => ({ entries: s.entries.map((e) => (e.id === id ? fn(e) : e)) }));
  return {
    entries: [],
    add: (text) => {
      const id = nextId++;
      const entry: Entry = { id, text, reply: null, status: "thinking", dropped: [], choices: {} };
      set((s) => ({ entries: [...s.entries, entry].slice(-MAX_ENTRIES) }));
      return id;
    },
    answer: (id, reply) => update(id, (e) => ({ ...e, reply, status: "open" })),
    toggleDrop: (id, chipId) =>
      update(id, (e) => ({
        ...e,
        dropped: e.dropped.includes(chipId) ? e.dropped.filter((d) => d !== chipId) : [...e.dropped, chipId],
      })),
    choose: (id, key, value) => update(id, (e) => ({ ...e, choices: { ...e.choices, [key]: value } })),
    close: (id, status, appliedChips) => update(id, (e) => ({ ...e, status, appliedChips })),
  };
});
