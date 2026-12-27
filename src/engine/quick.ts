import type { Aliases, EconomyModel } from "@/data/schema";
import { fitBoard, starsOn, teamSize } from "./board";
import type { Catalog } from "./catalog";
import { isCarousel, nextStage, roundIncome, stageIndex, stageLabels } from "./economy";
import type { AugmentId, ComponentBag, ItemId, StarLevel, UnitId } from "./types";

/**
 * The quick bar: one line of text updates the whole game state, so a player
 * alt-tabbing out of a game can type `n 38 h71 ie` instead of using five inputs.
 *
 * - `52`, `g52`, `52g`: gold. `l7`, `lv7`: level. `h64`, `hp64`: HP. `4-2`: stage.
 * - `n` / `next`: next round (stage +1, gold plus income, marked as an estimate).
 * - A name or alias adds a unit, component, item or augment, or sets the galaxy; `-name` removes it.
 *   A crafted item uses up its two components when both are held; `+name` adds it without.
 * - `jinx2`: a unit at a star level (1-3), added or, if it is on the board, upgraded.
 * - `u` / `undo` on its own undoes the last change.
 * - Tab completes the name being typed (`quickCompletions`).
 */

/** The parts of the game state the quick bar reads and writes. */
/** A win or loss streak of `count` rounds. */
export interface Streak {
  kind: "win" | "loss";
  count: number;
}
export const MAX_STREAK = 20;

/** The streak after a player combat: one longer if it continues, else a new streak of 1. */
export function streakAfter(streak: Streak | undefined, combat: "won" | "lost"): Streak {
  const kind = combat === "won" ? "win" : "loss";
  return streak?.kind === kind ? { kind, count: Math.min(MAX_STREAK, streak.count + 1) } : { kind, count: 1 };
}

export interface QuickState {
  components: ComponentBag;
  items: ItemId[];
  board: UnitId[];
  stars: Record<UnitId, StarLevel>;
  augments: AugmentId[];
  level: number;
  gold: number | null;
  /** Gold was projected by `next round` rather than typed, so it may be off. */
  goldEstimated: boolean;
  hp: number | null;
  stage: string | null;
  /** Set 19's galaxy for this game (src/data/galaxies.json), once named; absent or null before. */
  galaxy?: string | null;
  /** The current streak, which adds streak gold to a round's income; absent counts as none. */
  streak?: Streak;
}

export interface QuickContext {
  catalog: Catalog;
  lexicon: QuickLexicon;
  model: EconomyModel;
  /** The augment selections in order ("2-1", "3-2", "4-2"), each with the augment ids it can offer. */
  augmentRounds: AugmentRound[];
}

export interface AugmentRound {
  stage: string;
  augments: ReadonlySet<AugmentId>;
}

/** Why the next augment selection cannot take `id`, or null if it can. */
export function augmentProblem(s: Pick<QuickState, "augments">, id: AugmentId, ctx: QuickContext): string | null {
  const name = ctx.catalog.augmentName(id);
  if (s.augments.includes(id)) return `${name} is already taken`;
  const round = ctx.augmentRounds[s.augments.length];
  if (!round) return `All ${ctx.augmentRounds.length} augments are picked`;
  if (!round.augments.has(id)) return `${name} is not offered at ${round.stage}`;
  return null;
}

/** One chip in the preview: what a word will do, or why it can't. */
export interface QuickStep {
  text: string;
  ok: boolean;
  /** Understood but skipped: it changes nothing and doesn't block the rest (an untracked augment, or one not offered). */
  skipped?: boolean;
}

export interface QuickResult {
  state: QuickState;
  steps: QuickStep[];
  /** Every word was understood (or skipped) and something can be applied. */
  ok: boolean;
  /** The line asks to undo the last change instead. */
  undo: boolean;
}

export const MIN_LEVEL = 2;
export const MAX_LEVEL = 10;
const MAX_GOLD = 250; // arbitrary: more is possible but very unlikely
const MAX_HP = 100;
/** Longest name, in words, that the bar tries to match ("Tear Of The Goddess"). */
const MAX_WORDS = 4;
/** Shorter prefixes match too much to be useful. */
const MIN_PREFIX = 2;

export type EntryType = "component" | "item" | "unit" | "augment" | "galaxy";
export interface Entry {
  type: EntryType;
  id: string;
  name: string;
  key: string;
}

/** Lowercase letters, digits and "+", so "Kha'Zix", "khazix" and "KHA ZIX" all match. */
export const normalize = (s: string) =>
  s
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9+]/g, "");

/** Every name the quick bar can match, with the hand-edited aliases. */
export class QuickLexicon {
  private readonly entries: Entry[];
  private readonly byKey = new Map<string, Entry[]>();
  private readonly aliases = new Map<string, Entry>();

  constructor(catalog: Catalog, aliases: Aliases) {
    const entry = (type: EntryType, id: string, name: string): Entry => ({ type, id, name, key: normalize(name) });
    const snapshot = catalog.snapshot;
    this.entries = [
      ...snapshot.components.map((c) => entry("component", c.id, c.name)),
      ...catalog.holdables.map((h) => entry("item", h.id, h.name)),
      ...snapshot.units.map((u) => entry("unit", u.id, u.name)),
      ...snapshot.augments.map((a) => entry("augment", a.id, a.name)),
      ...catalog.galaxies.map((g) => entry("galaxy", g.id, g.name)),
    ];
    // An untracked augment's tiers share a name ("Blind Box"); one entry is enough, since naming any changes nothing.
    this.entries = this.entries.filter(
      (e, i, all) =>
        e.type !== "augment" ||
        catalog.untrackedReason(e.id) === null ||
        all.findIndex((o) => o.type === "augment" && o.key === e.key && catalog.untrackedReason(o.id) !== null) === i,
    );
    for (const e of this.entries) this.byKey.set(e.key, [...(this.byKey.get(e.key) ?? []), e]);
    const byId = new Map(this.entries.map((e) => [e.id, e]));
    for (const [alias, id] of Object.entries(aliases.aliases)) {
      const e = byId.get(id);
      if (e) this.aliases.set(alias, e);
    }
  }

  /** Alias or full-name matches for a normalized key. */
  exact(key: string): Entry[] {
    const alias = this.aliases.get(key);
    return alias ? [alias] : (this.byKey.get(key) ?? []);
  }

  /** Every alias key and full-name key with what it names, aliases first. For the assistant's prompt builder. */
  keys(): { key: string; entry: Entry; alias: boolean }[] {
    return [
      ...[...this.aliases].map(([key, entry]) => ({ key, entry, alias: true })),
      ...this.entries.map((entry) => ({ key: entry.key, entry, alias: false })),
    ];
  }

  /**
   * Names starting with `key`. When one match is the start of all the others
   * ("Heroic Grab Bag" and its "+" and "++" upgrades), that one wins.
   */
  prefix(key: string): Entry[] {
    if (key.length < MIN_PREFIX) return [];
    const found = this.entries.filter((e) => e.key.startsWith(key));
    const shortest = found.reduce<Entry | undefined>((a, e) => (!a || e.key.length < a.key.length ? e : a), undefined);
    if (shortest && found.every((e) => e.key.startsWith(shortest.key)) && this.byKey.get(shortest.key)!.length === 1) {
      return [shortest];
    }
    return found;
  }

  /** Names a partly typed key could finish as, shortest first, without repeats. */
  completions(key: string): CompletionOption[] {
    if (key.length < MIN_PREFIX || this.exact(key).length) return [];
    const found = this.entries
      .filter((e) => e.key.startsWith(key) && e.key !== key)
      .sort((a, b) => a.key.length - b.key.length || a.name.localeCompare(b.name));
    const byName = new Map<string, CompletionOption>();
    for (const { name, type, id } of found) if (!byName.has(name)) byName.set(name, { name, type, id });
    return [...byName.values()];
  }
}

export interface CompletionOption {
  name: string;
  type: EntryType;
  id: string;
}

export interface QuickCompletion {
  /** Where in the line the partly typed name starts; Tab replaces from here to the end. */
  start: number;
  options: CompletionOption[];
  /** A star level typed after the partial name, kept after the completed one. */
  suffix: string;
}

/**
 * Names the last words of the line could finish as. The longest run of
 * trailing words that starts a name wins, so "tear of" offers Tear Of The
 * Goddess. A star level typed after the name ("kha2") stays on the end and
 * limits the options to units. Nothing is offered after a space or a full name.
 * `accept` drops options the line could not take, like an augment the next
 * selection does not offer.
 */
export function quickCompletions(
  input: string,
  lexicon: QuickLexicon,
  limit = 3,
  accept: (option: CompletionOption) => boolean = () => true,
): QuickCompletion | null {
  if (!input || /\s$/.test(input)) return null;
  const last = input.slice(input.search(/\S+$/));
  const { stars } = splitStars(last);
  const suffix = stars === null ? "" : String(stars);
  const line = input.slice(0, input.length - suffix.length);
  const words = [...line.matchAll(/\S+/g)];
  for (let n = Math.min(MAX_WORDS, words.length); n >= 1; n--) {
    const span = words.slice(-n);
    const raw = span[0][0];
    // A leading "-" or "+" is the remove / keep-components sign, not part of the name.
    const sign = raw.length > 1 && (raw[0] === "-" || raw[0] === "+") ? 1 : 0;
    const typed = line.slice(span[0].index + sign);
    const named = lexicon.completions(normalize(typed)).filter((o) => !suffix || o.type === "unit");
    if (!named.length) continue;
    // The longest run that starts a name decides, even when the line cannot take any of them.
    const options = named.filter(accept).slice(0, limit);
    return options.length ? { start: span[0].index + sign, options, suffix } : null;
  }
  return null;
}

/** The line with its partly typed name replaced by `name`. */
export function applyCompletion(input: string, completion: QuickCompletion, name: string): string {
  return `${input.slice(0, completion.start)}${name}${completion.suffix}`;
}

/** What one word or name in a quick-bar line does, before it's applied to a state. */
export type QuickAction =
  | { kind: "gold" | "level" | "hp"; value: number }
  | { kind: "stage"; value: string }
  | { kind: "next" }
  | {
      kind: "add" | "remove";
      entry: Entry;
      keepComponents: boolean;
      stars: StarLevel | null;
      /** The name as typed, without its sign or star digit: "kha zix" in "-kha zix2". */
      typed: string;
    }
  | { kind: "error"; text: string };
type Action = QuickAction;

/** Reads one command word, or returns null if the word is not a command. */
function command(word: string): Action | null {
  let m: RegExpMatchArray | null;
  if ((m = word.match(/^g?(\d+)g?$/))) return { kind: "gold", value: Number(m[1]) };
  if ((m = word.match(/^(?:l|lv|lvl)(\d+)$/))) return { kind: "level", value: Number(m[1]) };
  if ((m = word.match(/^(?:h|hp)(\d+)$/) ?? word.match(/^(\d+)hp$/))) return { kind: "hp", value: Number(m[1]) };
  if (/^\d-\d$/.test(word)) return { kind: "stage", value: word };
  if (word === "n" || word === "next") return { kind: "next" };
  return null;
}

/** Whether a word is a quick-bar command (`52`, `g52`, `l7`, `h64`, `4-2`, `n`), not a name. */
export const isQuickCommand = (word: string) => command(word.toLowerCase()) !== null;

export { starsOn };

/**
 * A 1, 2 or 3 straight after a name's last letter is a star level: "jinx2",
 * "kha zix3". Commands keep their digits, so "l2" is still level 2.
 */
function splitStars(word: string): { word: string; stars: StarLevel | null } {
  const sign = word.length > 1 && (word[0] === "-" || word[0] === "+") ? 1 : 0;
  const m = word.match(/^(.*[^\d])([123])$/);
  if (!m || command(word.slice(sign).toLowerCase())) return { word, stars: null };
  return { word: m[1], stars: Number(m[2]) as StarLevel };
}

/**
 * Splits a line into actions, matching the longest run of words that names something.
 * Exported for the assistant's eval baseline (scripts/ml/eval/quickbar.ts).
 */
export function parseQuick(input: string, lexicon: QuickLexicon): Action[] {
  const tokens = input
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => ({ ...splitStars(w), typed: w }));
  const words = tokens.map((t) => t.word);
  const actions: Action[] = [];
  let i = 0;
  while (i < words.length) {
    const raw = words[i];
    const sign = raw.length > 1 && (raw[0] === "-" || raw[0] === "+") ? raw[0] : "";
    const first = raw.slice(sign.length);
    const cmd = sign ? null : command(first.toLowerCase());
    if (cmd) {
      actions.push(cmd);
      i++;
      continue;
    }

    // A name can run up to, but not past, a word with a star level.
    const starAt = tokens.findIndex((t, k) => k >= i && t.stars !== null);
    const reach = Math.min(MAX_WORDS, words.length - i, starAt < 0 ? Infinity : starAt - i + 1);
    const spans = Array.from({ length: reach }, (_, n) => n + 1).reverse();
    const keyOf = (n: number) => normalize([first, ...words.slice(i + 1, i + n)].join(""));
    const text = (n: number) => [first, ...words.slice(i + 1, i + n)].join(" ");
    const name = (e: Entry) => e.name;
    let matched = false;
    // A full name or alias over the most words wins; failing that, the longest prefix.
    for (const lookup of [(k: string) => lexicon.exact(k), (k: string) => lexicon.prefix(k)]) {
      for (const n of spans) {
        const found = lookup(keyOf(n));
        if (!found.length) continue;
        actions.push(
          found.length === 1
            ? {
                kind: sign === "-" ? "remove" : "add",
                entry: found[0],
                keepComponents: sign === "+",
                stars: tokens[i + n - 1].stars,
                typed: text(n),
              }
            : {
                kind: "error",
                text: `"${text(n)}" could be ${found.slice(0, 3).map(name).join(", ")}${found.length > 3 ? "…" : ""}`,
              },
        );
        i += n;
        matched = true;
        break;
      }
      if (matched) break;
    }
    if (!matched) {
      actions.push({ kind: "error", text: `Unknown "${tokens[i].typed}"` });
      i++;
    }
  }
  return actions;
}

/**
 * The round after this one (past the carousel: 3-3 to 3-5), and gold plus a round's income (base, 4 when
 * moving on from 2-1, interest and streak gold), flagged as an estimate. After a player `combat`, the streak moves first (streakAfter), so the income
 * pays the new streak, and a win adds its gold. A loss takes the stage's base damage off HP (`stageDamage`, for the
 * stage the combat was in): the units it was lost by aren't known, so that's the least it could have cost.
 */
export function advanceRound(state: QuickState, model: EconomyModel, combat?: "won" | "lost"): QuickState {
  const stage = nextStage(state.stage, model);
  const streak = combat ? streakAfter(state.streak, combat) : state.streak;
  const paid = state.stage !== null && state.gold !== null && !isCarousel(stageIndex(stage, model), model);
  const won = combat === "won" && state.gold !== null ? model.income.combatWin : 0;
  const income = paid ? roundIncome(state.gold!, model, streak?.count ?? 0, state.stage!) : 0;
  const gold = state.gold === null ? null : Math.min(MAX_GOLD, state.gold + income + won);
  const hp = combat === "lost" ? hpAfterLoss(state, model) : state.hp;
  return {
    ...state,
    stage,
    gold,
    hp,
    goldEstimated: state.goldEstimated || paid || won > 0,
    ...(streak && { streak }),
  };
}

/** HP after losing a combat at the state's stage: its base damage off, down to 0. Unknown HP or stage stays as is. */
function hpAfterLoss(state: QuickState, model: EconomyModel): number | null {
  if (state.hp === null || state.stage === null) return state.hp;
  const damage = model.stageDamage[state.stage.split("-")[0]] ?? 0;
  return Math.max(0, state.hp - damage);
}

/**
 * What one action does to a state: the new state and its chip text, a skip (understood, changes
 * nothing, doesn't block the rest), or the reason it can't (a string, shown as a red chip).
 *
 * The steps below are the quick bar's per-action reducer. `runQuick` applies them word by word, and the
 * assistant applies a model reply through the same steps (docs/ml-state-contract.md, section 2).
 */
export type QuickStepResult = { state: QuickState; text: string } | { skipped: string } | string;

/** `52`, `g52`: sets gold, no longer an estimate. */
export function goldStep(s: QuickState, value: number): QuickStepResult {
  if (value > MAX_GOLD) return `Gold ${value} is more than ${MAX_GOLD}`;
  return { state: { ...s, gold: value, goldEstimated: false }, text: `Gold ${value}` };
}

/** `h64`: sets HP. */
export function hpStep(s: QuickState, value: number): QuickStepResult {
  if (value > MAX_HP) return `HP ${value} is more than ${MAX_HP}`;
  return { state: { ...s, hp: value }, text: `HP ${value}` };
}

/** `l7`: sets the level, dropping the last-added units if the board no longer fits. */
export function levelStep(s: QuickState, value: number, catalog: Catalog): QuickStepResult {
  if (value < MIN_LEVEL || value > MAX_LEVEL) return `Level ${value} is not ${MIN_LEVEL}-${MAX_LEVEL}`;
  const { board, stars, dropped } = fitBoard(s.board, s.stars, value, s.items);
  return { state: { ...s, level: value, board, stars }, text: `Level ${value}` + droppedNote(dropped, catalog) };
}

/** `4-2`: sets the round, which must be one the economy model knows. */
export function stageStep(s: QuickState, value: string, model: EconomyModel): QuickStepResult {
  if (!stageLabels(model).includes(value)) return `No round ${value}`;
  return { state: { ...s, stage: value }, text: `Round ${value}` };
}

/** `n`: the next round, with gold projected (`advanceRound`). */
export function nextStep(s: QuickState, model: EconomyModel): QuickStepResult {
  const state = advanceRound(s, model);
  return { state, text: `Next round: ${state.stage}` + (state.gold !== null ? `, ~${state.gold} gold` : "") };
}

/** Works out what `input` does to `state`, word by word, without changing anything. */
export function runQuick(input: string, state: QuickState, ctx: QuickContext): QuickResult {
  const line = input.trim().toLowerCase();
  if (line === "u" || line === "undo") return { state, steps: [{ text: "Undo", ok: true }], ok: true, undo: true };

  const { catalog, model } = ctx;
  const steps: QuickStep[] = [];
  let s: QuickState = { ...state };
  const record = (r: QuickStepResult) => {
    if (typeof r === "string") steps.push({ text: r, ok: false });
    else if ("skipped" in r) steps.push({ text: r.skipped, ok: true, skipped: true });
    else {
      s = r.state;
      steps.push({ text: r.text, ok: true });
    }
  };

  for (const a of parseQuick(input, ctx.lexicon)) {
    switch (a.kind) {
      case "error":
        record(a.text);
        break;
      case "gold":
        record(goldStep(s, a.value));
        break;
      case "hp":
        record(hpStep(s, a.value));
        break;
      case "level":
        record(levelStep(s, a.value, catalog));
        break;
      case "stage":
        record(stageStep(s, a.value, model));
        break;
      case "next":
        record(nextStep(s, model));
        break;
      case "add":
      case "remove":
        record(changeStep(s, a.kind, a.entry, a.keepComponents, a.stars, ctx));
        break;
    }
  }
  return { state: s, steps, ok: steps.some((x) => !x.skipped) && steps.every((x) => x.ok), undo: false };
}

/**
 * Adds or removes one named thing; a string is the reason it can't. `skipped` is a thing that is
 * understood but changes nothing, without blocking the rest of the line: an augment the app doesn't
 * track (Blind Box), or one the next selection can't offer (player's call, 2026-12-23).
 */
export function changeStep(
  s: QuickState,
  kind: "add" | "remove",
  e: Entry,
  keepComponents: boolean,
  stars: StarLevel | null,
  ctx: QuickContext,
): QuickStepResult {
  const { catalog } = ctx;
  const add = kind === "add";
  if (stars !== null && e.type !== "unit") return `Only units have a star level (${e.name})`;
  if (stars !== null && !add) return `Remove ${e.name} without a star level`;
  switch (e.type) {
    case "component": {
      const have = s.components[e.id] ?? 0;
      if (!add && !have) return `No ${e.name} to remove`;
      const components = { ...s.components, [e.id]: have + (add ? 1 : -1) };
      if (!components[e.id]) delete components[e.id];
      return { state: { ...s, components }, text: `${add ? "+" : "−"} ${e.name}` };
    }
    case "item": {
      if (!add) {
        const i = s.items.lastIndexOf(e.id);
        if (i < 0) return `No ${e.name} to remove`;
        const items = s.items.filter((_, j) => j !== i);
        // Losing a Tactician's item loses its board slot.
        const { board, stars, dropped } = fitBoard(s.board, s.stars, s.level, items);
        return { state: { ...s, items, board, stars }, text: `− ${e.name}` + droppedNote(dropped, catalog) };
      }
      const recipe = catalog.hasItem(e.id) ? catalog.item(e.id).components : null;
      const left = { ...s.components };
      for (const c of recipe ?? []) left[c] = (left[c] ?? 0) - 1;
      const crafts = !keepComponents && !!recipe && recipe.every((c) => left[c] >= 0);
      if (!crafts) return { state: { ...s, items: [...s.items, e.id] }, text: `+ ${e.name}` };
      for (const c of recipe) if (!left[c]) delete left[c];
      return {
        state: { ...s, components: left, items: [...s.items, e.id] },
        text: `+ ${e.name} (uses ${recipe.map((c) => catalog.componentName(c)).join(" + ")})`,
      };
    }
    case "unit": {
      if (!add) {
        if (!s.board.includes(e.id)) return `${e.name} is not on your board`;
        const board = s.board.filter((u) => u !== e.id);
        return { state: { ...s, board, stars: starsOn(board, s.stars) }, text: `− ${e.name}` };
      }
      const label = stars ? `${e.name} ${stars}★` : e.name;
      const withStars = { ...s.stars, [e.id]: stars ?? 1 };
      if (s.board.includes(e.id)) {
        // Naming a board unit with a star level upgrades it.
        if (stars === null) return `${e.name} is already on your board`;
        if ((s.stars[e.id] ?? 1) === stars) return `${e.name} is already ${stars}★`;
        return { state: { ...s, stars: starsOn(s.board, withStars) }, text: label };
      }
      const size = teamSize(s.level, s.items);
      if (s.board.length >= size) return `Board is full at ${size} units (level ${s.level})`;
      const board = [...s.board, e.id];
      return { state: { ...s, board, stars: starsOn(board, withStars) }, text: `+ ${label}` };
    }
    case "augment": {
      const untracked = catalog.untrackedReason(e.id);
      if (untracked) return { skipped: `${e.name} isn't tracked. ${untracked}` };
      const at = s.augments.indexOf(e.id);
      if (!add) {
        if (at < 0) return `${e.name} is not one of your augments`;
        // Later picks depended on this one, as in the augment panel.
        return { state: { ...s, augments: s.augments.slice(0, at) }, text: `− ${e.name}` };
      }
      const round = ctx.augmentRounds[s.augments.length];
      if (round && !s.augments.includes(e.id) && !round.augments.has(e.id)) {
        return { skipped: `${e.name} isn't offered at ${round.stage}, so it's skipped` };
      }
      const problem = augmentProblem(s, e.id, ctx);
      if (problem) return problem;
      return {
        state: { ...s, augments: [...s.augments, e.id] },
        text: `+ ${e.name} (${ctx.augmentRounds[s.augments.length].stage} augment)`,
      };
    }
    case "galaxy": {
      // A game has one galaxy: naming one sets it, replacing any earlier one.
      if (!add) {
        if (s.galaxy !== e.id) return `${e.name} is not this game's galaxy`;
        return { state: { ...s, galaxy: null }, text: `− ${e.name} (galaxy)` };
      }
      if (s.galaxy === e.id) return `${e.name} is already the galaxy`;
      return { state: { ...s, galaxy: e.id }, text: `Galaxy: ${e.name}` };
    }
  }
}

function droppedNote(dropped: UnitId[], catalog: Catalog): string {
  return dropped.length ? ` (drops ${dropped.map((u) => catalog.unit(u).name).join(", ")})` : "";
}
