import { pickAugmentAt } from "@/engine/augments";
import { bagSize } from "@/engine/catalog";
import { stageIndex } from "@/engine/economy";
import {
  changeStep,
  goldStep,
  hpStep,
  levelStep,
  nextStep,
  stageStep,
  type Entry,
  type QuickContext,
  type QuickState,
  type QuickStepResult,
} from "@/engine/quick";
import type { AugmentId, StarLevel } from "@/engine/types";
import { AUGMENT_SELECTIONS, CATEGORIES, LIMITS, StateUpdateSchema, type Mention, type StateUpdate } from "./contract";
import { numberFlags, type NumberPath } from "./numbers";
import { resolveName, resolveWithNumber, type Resolution } from "./resolve";

/**
 * A model reply, applied the quick bar's way (docs/ml-state-contract.md, section 2).
 *
 * Two stages, so a reply can wait in preview while the game changes:
 * - `planReply` turns a validated reply into operations, with names resolved and numbers checked. It
 *   doesn't look at the game state.
 * - `reduceReply` runs the operations against the state **at the time it is called**, in the contract's
 *   fixed order, through the quick bar's own steps, and returns one chip per operation. The preview calls
 *   it on every state change, and applying calls it once more, so edits made while a reply waits count.
 *
 * The player can drop any chip (`dropped`) and answer the ones that ask (`choices`). Valid output isn't
 * correct output: constrained decoding makes nearly every reply valid, so nothing here can tell a
 * wrong-but-valid reply from a right one. The preview, with the player reading it, is the only defense.
 */

export type ListName = "set" | "remove" | "add" | "craft";

export type Operation = { id: string; check?: string } & (
  | { kind: "level"; value: number }
  | { kind: "next" }
  | { kind: "clear"; category: (typeof CATEGORIES)[number] }
  | { kind: "mention"; list: ListName; mention: Mention; resolution: Resolution }
  | { kind: "stage"; value: string }
  | { kind: "gold"; value: number }
  | { kind: "goldChange"; value: number }
  | { kind: "hp"; value: number }
  | { kind: "hpChange"; value: number }
);

/** An operation before it gets its id (Omit distributed over the union). */
type NewOperation = Operation extends infer O ? (O extends Operation ? Omit<O, "id"> : never) : never;

export interface Plan {
  /** A reply that is a whole command: undo the last change, or start a new game. */
  command: "undo" | "newGame" | null;
  operations: Operation[];
}

/**
 * - ok: applies. error: can't apply, and blocks applying until the player drops it.
 * - skipped: understood, changes nothing, doesn't block. ask: needs the player's pick; until then it
 *   changes nothing and doesn't block. check: applies, but a number in it isn't in the message.
 */
export type ChipTone = "ok" | "error" | "skipped" | "ask" | "check";

export interface ReplyChip {
  id: string;
  text: string;
  tone: ChipTone;
  /** Clears or removes something the player has: shown more prominently than an addition. */
  destructive?: boolean;
  /** Dropped by the player: shown struck through, not applied. */
  dropped?: boolean;
  /** For an ask chip: what the player can pick. The picked `value` goes into `choices` under `choiceKey`. */
  options?: { label: string; value: string }[];
  choiceKey?: string;
}

export interface ReplyResult {
  command: Plan["command"];
  state: QuickState;
  chips: ReplyChip[];
  /** Something would change and no error chip is left (a command reply applies by itself). */
  canApply: boolean;
}

/** JSON text from the model to a valid update, or null (the caller then falls back to the quick bar). */
export function parseReply(raw: string): StateUpdate | null {
  try {
    const parsed = StateUpdateSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const LISTS: ListName[] = ["set", "remove", "add", "craft"];

/** The contract's order: level → next → clear → set → remove → add → craft → stage → gold → hp. */
export function planReply(update: StateUpdate, text: string, ctx: Pick<QuickContext, "lexicon">): Plan {
  if (update.undo) return { command: "undo", operations: [] };
  if (update.newGame) return { command: "newGame", operations: [] };

  const flags = numberFlags(text, update);
  const flagFor = (match: (p: NumberPath) => boolean) => {
    const notes = flags.filter((f) => match(f.path)).map((f) => f.note);
    return notes.length ? notes.join("; ") : undefined;
  };
  const scalarCheck = (field: string) => flagFor((p) => p.field === field && !("index" in p));

  const ops: Operation[] = [];
  const push = (op: NewOperation) => ops.push({ ...op, id: `${ops.length}:${op.kind}` } as Operation);

  if (update.level !== undefined) push({ kind: "level", value: update.level, check: scalarCheck("level") });
  if (update.next) push({ kind: "next" });
  for (const category of update.clear ?? []) push({ kind: "clear", category });
  for (const list of LISTS) {
    update[list]?.forEach((mention, index) =>
      push({
        kind: "mention",
        list,
        mention,
        resolution: resolveName(mention.name, ctx.lexicon),
        check: flagFor((p) => p.field === list && "index" in p && p.index === index),
      }),
    );
  }
  if (update.stage !== undefined) push({ kind: "stage", value: update.stage, check: scalarCheck("stage") });
  if (update.gold !== undefined) push({ kind: "gold", value: update.gold, check: scalarCheck("gold") });
  if (update.goldChange !== undefined) push({ kind: "goldChange", value: update.goldChange, check: scalarCheck("goldChange") });
  if (update.hp !== undefined) push({ kind: "hp", value: update.hp, check: scalarCheck("hp") });
  if (update.hpChange !== undefined) push({ kind: "hpChange", value: update.hpChange, check: scalarCheck("hpChange") });
  return { command: null, operations: ops };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const selectionName = (i: number) => AUGMENT_SELECTIONS[i];

/** How much of a category a state holds, for a clear chip's "before → after". */
function amount(s: QuickState, category: (typeof CATEGORIES)[number]): string {
  switch (category) {
    case "board":
      return `${s.board.length} unit${s.board.length === 1 ? "" : "s"}`;
    case "components":
      return `${bagSize(s.components)} component${bagSize(s.components) === 1 ? "" : "s"}`;
    case "items":
      return `${s.items.length} item${s.items.length === 1 ? "" : "s"}`;
    case "augments":
      return `${s.augments.length} augment${s.augments.length === 1 ? "" : "s"}`;
  }
}

const CATEGORY_LABEL = { board: "Board", components: "Components", items: "Items", augments: "Augments" } as const;
const KIND_CATEGORY = { unit: "board", component: "components", item: "items", augment: "augments" } as const;

export function reduceReply(
  plan: Plan,
  state: QuickState,
  ctx: QuickContext,
  dropped: ReadonlySet<string> = new Set(),
  choices: ReadonlyMap<string, string> = new Map(),
): ReplyResult {
  if (plan.command) return { command: plan.command, state, chips: [], canApply: true };

  const { catalog, model, lexicon } = ctx;
  let s: QuickState = { ...state };
  const chips: ReplyChip[] = [];
  // An applied chip whose numbers aren't in the message turns amber, with the reason.
  const chip = (op: Operation, text: string, tone: ChipTone, extra: Partial<ReplyChip> = {}) => {
    const flagged = tone === "ok" && op.check !== undefined;
    chips.push({ id: op.id, text: flagged ? `${text} (check: ${op.check})` : text, tone: flagged ? "check" : tone, ...extra });
  };
  /** Records a quick-bar step's result; `asSkip` turns its refusal into a neutral chip (a tolerance). */
  const record = (op: Operation, r: QuickStepResult, extra: Partial<ReplyChip> = {}, asSkip = false) => {
    if (typeof r === "string") chip(op, r, asSkip ? "skipped" : "error", extra);
    else if ("skipped" in r) chip(op, r.skipped, "skipped", extra);
    else {
      s = r.state;
      chip(op, r.text, "ok", extra);
    }
  };
  const byId = new Map(lexicon.keys().map((k) => [k.entry.id, k.entry]));

  // A clear is skipped when the list it would be replaced with is all unknown or dropped names, so
  // "my augments are shooga booga" doesn't wipe the stored augments (contract section 4, step 6).
  const setOps = plan.operations.filter((o): o is Extract<Operation, { kind: "mention" }> => o.kind === "mention" && o.list === "set");
  const entryOf = (op: Extract<Operation, { kind: "mention" }>): Entry | null => {
    const choice = choices.get(op.id);
    if (choice) return byId.get(choice) ?? null;
    return op.resolution.kind === "found" ? op.resolution.entry : null;
  };
  const clearSkipped = (category: (typeof CATEGORIES)[number]) => {
    const live = setOps.filter((o) => !dropped.has(o.id));
    const unresolved = setOps.some((o) => dropped.has(o.id) || !entryOf(o));
    const kept = live.some((o) => {
      const e = entryOf(o);
      return e && e.type !== "galaxy" && KIND_CATEGORY[e.type] === category;
    });
    return unresolved && !kept;
  };
  const clears: { op: Operation; category: (typeof CATEGORIES)[number]; before: string; index: number }[] = [];

  for (const op of plan.operations) {
    if (dropped.has(op.id)) {
      chips.push({ id: op.id, text: describe(op), tone: "skipped", dropped: true });
      continue;
    }
    switch (op.kind) {
      case "level":
        record(op, levelStep(s, op.value, catalog));
        break;
      case "next":
        record(op, nextStep(s, model));
        break;
      case "clear": {
        if (clearSkipped(op.category)) {
          chip(op, `${CATEGORY_LABEL[op.category]} kept: none of the new names were added`, "skipped");
          break;
        }
        clears.push({ op, category: op.category, before: amount(s, op.category), index: chips.length });
        if (op.category === "board") s = { ...s, board: [], stars: {} };
        else if (op.category === "components") s = { ...s, components: {} };
        else if (op.category === "items") s = { ...s, items: [] };
        else s = { ...s, augments: [] };
        chip(op, CATEGORY_LABEL[op.category], "ok", { destructive: true }); // text filled in below
        break;
      }
      case "mention":
        applyMention(op);
        break;
      case "stage": {
        if (s.stage !== null && stageIndex(op.value, model) < stageIndex(s.stage, model)) {
          chip(op, `Round ${op.value} is before ${s.stage}, so the round stays`, "skipped");
          break;
        }
        record(op, stageStep(s, op.value, model));
        break;
      }
      case "gold":
        record(op, goldStep(s, op.value));
        break;
      case "goldChange": {
        if (s.gold === null) {
          chip(op, `Gold ${signed(op.value)} skipped: no gold stored yet`, "skipped");
          break;
        }
        const gold = clamp(s.gold + op.value, 0, LIMITS.maxGold);
        chip(op, `Gold ${s.gold} → ${gold}`, "ok");
        s = { ...s, gold };
        break;
      }
      case "hp":
        record(op, hpStep(s, op.value));
        break;
      case "hpChange": {
        if (s.hp === null) {
          chip(op, `HP ${signed(op.value)} skipped: no HP stored yet`, "skipped");
          break;
        }
        const hp = clamp(s.hp + op.value, 0, LIMITS.maxHp);
        chip(op, `HP ${s.hp} → ${hp}`, "ok");
        s = { ...s, hp };
        break;
      }
    }
  }

  // A clear shows what it is replaced with: "Board: 7 units → 5 units".
  for (const c of clears) chips[c.index] = { ...chips[c.index], text: `${CATEGORY_LABEL[c.category]}: ${c.before} → ${amount(s, c.category)}` };

  const live = chips.filter((c) => !c.dropped);
  const canApply = live.some((c) => c.tone === "ok" || c.tone === "check") && !live.some((c) => c.tone === "error");
  return { command: null, state: s, chips, canApply };

  function applyMention(op: Extract<Operation, { kind: "mention" }>) {
    const m = op.mention;
    const choice = choices.get(op.id);
    let entry: Entry | null = choice ? (byId.get(choice) ?? null) : null;
    if (!entry) {
      if (op.resolution.kind === "ambiguous") {
        const options = op.resolution.options.map((e) => ({ label: e.name, value: e.id }));
        return chip(op, `"${m.name}" could be ${op.resolution.options.slice(0, 3).map((e) => e.name).join(", ")}`, "ask", { options, choiceKey: op.id });
      }
      if (op.resolution.kind === "unknown") {
        const options = op.resolution.suggestions.map((e) => ({ label: e.name, value: e.id }));
        return options.length
          ? chip(op, `Unknown "${m.name}". Did you mean ${options.map((o) => o.label).join(", ")}?`, "ask", { options, choiceKey: op.id })
          : chip(op, `Unknown "${m.name}", not added`, "skipped");
      }
      entry = op.resolution.entry;
      // A copied phrase can be the start of an augment or galaxy name ("frontline" → Frontline
      // Foundation), and picking one fills a selection, so those ask instead of applying. Shorthand for
      // units and items ("renek", "bramble") applies, as in the quick bar.
      if (op.resolution.byPrefix && (entry.type === "augment" || entry.type === "galaxy"))
        return chip(op, `Did you mean ${entry.name} for "${m.name}"?`, "ask", { options: [{ label: entry.name, value: entry.id }], choiceKey: op.id });
    }

    let stars: StarLevel | null = m.stars ?? null;
    if (stars !== null && entry.type !== "unit") {
      // A number after a name that isn't a unit may be part of the name ("glass cannon 2").
      const numbered = resolveWithNumber(m.name, stars, lexicon);
      if (numbered && numbered.type !== "unit") {
        entry = numbered;
        stars = null;
      } else return chip(op, `Only units have a star level (${entry.name})`, "error");
    }
    // `at` on something that isn't an augment (ft-v3 puts one on items: "an ie on draven" → ie at 2-1): the
    // thing still applies, the `at` is ignored, and the chip turns amber so the player looks at it.
    const ignoredAt = m.at !== undefined && entry.type !== "augment" ? `ignored "${m.at}": only augments are taken at a round` : null;
    if (m.count !== undefined && entry.type === "augment") return chip(op, `An augment can't have a count (${entry.name})`, "error");

    if (op.list === "remove") {
      // Stars don't matter for a removal; removing what isn't held is a no-op, not an error.
      const times = entry.type === "component" || entry.type === "item" ? (m.count ?? 1) : 1;
      return repeat(op, times, (st) => changeStep(st, "remove", entry!, false, null, ctx), true, { destructive: true });
    }

    if (entry.type === "unit") {
      // A count on a unit is ignored: copies aren't tracked (contract section 2, tolerances).
      // A unit already on the board at these stars (or with none asked) is a no-op in any list.
      if (s.board.includes(entry.id) && (stars === null || (s.stars[entry.id] ?? 1) === stars))
        return chip(op, stars === null ? `${entry.name} is already on your board` : `${entry.name} is already ${stars}★`, "skipped");
      record(op, changeStep(s, "add", entry, false, stars, ctx));
      return markIgnoredAt();
    }

    if (entry.type === "augment") return applyAugment(op, entry);

    if (entry.type === "galaxy") {
      if (s.galaxy === entry.id) return chip(op, `${entry.name} is already the galaxy`, "skipped");
      record(op, changeStep(s, "add", entry, false, null, ctx));
      return markIgnoredAt();
    }

    // Components and items: set and add never use up components; craft does, as the quick bar's plain name.
    const keepComponents = op.list !== "craft";
    repeat(op, m.count ?? 1, (st) => changeStep(st, "add", entry!, keepComponents, null, ctx), false);
    return markIgnoredAt();

    /** Turns the chip just recorded amber when an `at` was ignored. */
    function markIgnoredAt() {
      const last = chips[chips.length - 1];
      if (!ignoredAt || last?.id !== op.id || last.tone !== "ok") return;
      chips[chips.length - 1] = { ...last, tone: "check", text: `${last.text} (check: ${ignoredAt})` };
    }
  }

  /** Runs a step `times` times as one chip ("+ B.F. Sword ×2"). */
  function repeat(op: Operation, times: number, step: (st: QuickState) => QuickStepResult, asSkip: boolean, extra: Partial<ReplyChip> = {}) {
    let st = s;
    let first: QuickStepResult | null = null;
    for (let i = 0; i < times; i++) {
      const r = step(st);
      if (typeof r === "string" || "skipped" in r) {
        if (i === 0) return record(op, r, extra, asSkip);
        // Fewer than asked: apply what worked, and say so.
        s = st;
        return chip(op, `${(first as { text: string }).text} ×${i} (${typeof r === "string" ? r : r.skipped})`, "ok", extra);
      }
      first ??= r;
      st = r.state;
    }
    s = st;
    chip(op, times > 1 ? `${(first as { text: string }).text} ×${times}` : (first as { text: string }).text, "ok", extra);
  }

  function applyAugment(op: Extract<Operation, { kind: "mention" }>, entry: Entry) {
    const id = entry.id as AugmentId;
    const untracked = catalog.untrackedReason(id);
    if (untracked) return chip(op, `${entry.name} isn't tracked. ${untracked}`, "skipped");
    const offers = (i: number) => ctx.augmentRounds[i]?.augments.has(id) ?? false;
    const taken = s.augments.indexOf(id);
    const chosen = choices.get(roundKey(op.id));
    const at = op.mention.at !== undefined ? AUGMENT_SELECTIONS.indexOf(op.mention.at) : chosen !== undefined ? Number(chosen) : null;

    if (at !== null) {
      if (taken === at) return chip(op, `${entry.name} is already your ${selectionName(at)} augment`, "skipped");
      if (!offers(at)) return chip(op, `${entry.name} isn't offered at ${selectionName(at)}, so it's skipped`, "skipped");
      if (taken >= 0) return chip(op, `${entry.name} is already your ${selectionName(taken)} augment`, op.list === "set" ? "skipped" : "error");
      const augments = pickAugmentAt(s.augments, at, id);
      // A pick past the next open selection: the earlier pick isn't recorded. Skipped with a note rather
      // than blocking the whole reply; the player can add the earlier augment and send it again.
      if (!augments) return chip(op, `${entry.name} not added: add your ${selectionName(s.augments.length)} augment first`, "skipped");
      const replaced = s.augments[at];
      s = { ...s, augments };
      return chip(op, `+ ${entry.name} (${selectionName(at)} augment${replaced ? `, replaces ${catalog.augmentName(replaced)}` : ""})`, "ok");
    }

    if (taken >= 0) return chip(op, `${entry.name} is already your ${selectionName(taken)} augment`, op.list === "set" ? "skipped" : "error");
    const next = s.augments.length;
    if (next < AUGMENT_SELECTIONS.length && offers(next)) return record(op, changeStep(s, "add", entry, false, null, ctx));
    // Not offered at the next open selection: ask which round it was taken at, among the filled ones
    // that offer it (replacing that pick), instead of guessing (contract section 2, `set` semantics).
    const rounds = AUGMENT_SELECTIONS.map((_, i) => i).filter((i) => i < next && offers(i));
    if (!rounds.length)
      return chip(op, next >= AUGMENT_SELECTIONS.length ? `All ${AUGMENT_SELECTIONS.length} augments are picked` : `${entry.name} isn't offered at ${selectionName(next)}, so it's skipped`, "skipped");
    return chip(op, `Which round was ${entry.name} taken at?`, "ask", {
      options: rounds.map((i) => ({ label: `${selectionName(i)} (replaces ${catalog.augmentName(s.augments[i])})`, value: String(i) })),
      choiceKey: roundKey(op.id),
    });
  }
}

/** Where the answer to "which round was it taken at?" is kept, apart from a name choice for the same chip. */
const roundKey = (opId: string) => `${opId}:round`;

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** A dropped chip's text: what the operation would have done, as the model said it. */
function describe(op: Operation): string {
  switch (op.kind) {
    case "level":
      return `Level ${op.value}`;
    case "next":
      return "Next round";
    case "clear":
      return `Clear ${op.category}`;
    case "mention": {
      const m = op.mention;
      const verb = { set: "", remove: "− ", add: "+ ", craft: "+ " }[op.list];
      return `${verb}${m.name}${m.count ? ` ×${m.count}` : ""}${m.stars ? ` ${m.stars}★` : ""}${m.at ? ` (${m.at})` : ""}`;
    }
    case "stage":
      return `Round ${op.value}`;
    case "gold":
      return `Gold ${op.value}`;
    case "goldChange":
      return `Gold ${signed(op.value)}`;
    case "hp":
      return `HP ${op.value}`;
    case "hpChange":
      return `HP ${signed(op.value)}`;
  }
}
