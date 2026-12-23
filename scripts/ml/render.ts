/**
 * Turns a sampled game state into one player message and its label. Every piece
 * of text is rendered together with what it contributes to the label, so the
 * label can only contain what the text says.
 */
import type { Mention, StateUpdate } from "../../src/assistant/contract";
import { LabelBuilder, type Category, type ListKey } from "./labels";
import type { Rng } from "./rng";
import type { GameSample } from "./sample";
import * as T from "./templates";
import { inPool, type Pool, type Template } from "./templates";
import { pluralize, resolveName, type Entity, type Selection, type Surface, type Vocab } from "./vocab";

export type Mode = "plain" | "quick" | "undo";

export interface Example {
  text: string;
  label: StateUpdate;
  meta: { mode: Mode; scenario: string; templates: string[]; typos: number };
}

/** A clause of a plain message. */
export interface Piece {
  text: string;
  /** Has a plain-language word (rule 22). */
  word: boolean;
  /** Must open the message: a stage joined by "on"/"at" (rule 19). */
  first: boolean;
  /**
   * A list with no frame ("bow, sword"). It goes before any verb, so "got X, bow" can't read as
   * having got the bow too.
   */
  bare?: boolean;
  /** Goes at the end: a question or aside. */
  last?: boolean;
  templates: string[];
  typos: number;
  apply: (b: LabelBuilder) => void;
}

interface Ctx {
  rng: Rng;
  pool: Pool;
  v: Vocab;
  /** Entity ids already named in this message, so none is named twice. */
  used: Set<string>;
  /** The test pool uses the data v2 features too (synthetic-v2, data v3 on); synthetic-v1's didn't. */
  newerTest: boolean;
  /**
   * The player's 2026-12-23 contract calls (data v3 on): a stage tied to a non-augment is labeled
   * (rule 19), and a pair of a unit isn't a count (rule 7). Off, the generator reproduces data v2.
   */
  newerRules: boolean;
}

const TYPO_RATE = { plain: 0.04, quick: 0.03 };

const pickT = <F>(c: Ctx, ts: readonly Template<F>[]) =>
  c.rng.weighted(inPool(ts, c.pool).map((x) => [x, x.w ?? 1] as const));

/**
 * One plausible slip on a name: a dropped, swapped or doubled letter (never the first, and never a
 * one-letter word, whose loss left a trailing space in data v1: "makeshift armor " in train-012836).
 */
export function typo(rng: Rng, text: string): string {
  const alone = (i: number) => !/[a-z]/i.test(text[i - 1] ?? "") && !/[a-z]/i.test(text[i + 1] ?? "");
  const letters = [...text].map((ch, i) => (/[a-z]/i.test(ch) && !alone(i) ? i : -1)).filter((i) => i > 0);
  if (letters.length < 4) return text;
  const i = rng.pick(letters);
  const op = rng.pick(["drop", "swap", "double"] as const);
  const drop = text.slice(0, i) + text.slice(i + 1);
  if (op === "double") return text.slice(0, i) + text[i] + text.slice(i);
  if (op === "swap" && /[a-z]/i.test(text[i + 1] ?? "") && text[i] !== text[i + 1]) {
    return text.slice(0, i) + text[i + 1] + text[i] + text.slice(i + 2);
  }
  return drop;
}

/** A quick-bar-only token in plain text ("32g", "h40") turns it into a quick-bar line unless a word is present. */
export const hasQuickOnlyToken = (text: string) =>
  text.split(/[\s,;.&/]+/).some((w) => /^(?:g\d+|\d+g|(?:l|lv|lvl)\d+|(?:h|hp)\d+|\d+hp)$/i.test(w));

interface Name {
  one: string;
  many: string | null;
  typo: boolean;
}

function chooseName(c: Ctx, e: Entity, opts: { plural?: boolean; quick?: boolean } = {}): Name {
  let surfaces = e.surfaces.filter((s) => !opts.quick || s.quickSafe);
  if (!surfaces.length) throw new Error(`No quick-safe name for ${e.id}`);
  if (opts.plural && surfaces.some((s) => s.plural)) surfaces = surfaces.filter((s) => s.plural);
  const weight = (s: Surface) => (s.source === "alias" ? 4 : s.source === "prefix" ? 1.2 : s.text === e.name ? 1.5 : 3);
  const s = c.rng.weighted(surfaces.map((x) => [x, weight(x)] as const));
  if (!c.rng.chance(opts.quick ? TYPO_RATE.quick : TYPO_RATE.plain)) return { one: s.text, many: s.plural, typo: false };
  const one = typo(c.rng, s.text);
  return { one, many: s.plural ? pluralize(one) : null, typo: one !== s.text };
}

/** A name with its count or star level, rendered. */
interface Rendered {
  text: string;
  mention: Mention;
  /** Starts with a number or "x2": can't follow a name after a bare space. */
  tight: boolean;
  /** Ends with a number or star marker: can't be followed by a name after a bare space. */
  endsNumber: boolean;
  word: boolean;
  templates: string[];
  typos: number;
  /** Said but left out of the label (a vague amount). */
  vague?: boolean;
}

/**
 * The data v2 features. Train and val always use them; the test pool only for synthetic-v2 (data v3
 * on), whose test forms were written for them. Synthetic-v1's test split predates them.
 */
const v2 = (c: Ctx) => c.pool !== "test" || c.newerTest;

function renderMention(c: Ctx, e: Entity, opts: { count?: number; stars?: number; article?: boolean } = {}): Rendered {
  c.used.add(e.id);
  const stars = e.kind === "unit" ? (opts.stars ?? 1) : 1;
  const count = opts.count ?? 1;
  const name = chooseName(c, e, { plural: count > 1 });
  const base = { typos: name.typo ? 1 : 0 };
  if (stars > 1) {
    const tpl = pickT(c, T.STARS);
    const text = tpl.f(name.one, stars);
    return {
      ...base,
      text,
      mention: { name: name.one, stars: stars as 2 | 3 },
      tight: T.STARS_START_TIGHT.has(tpl.id),
      endsNumber: /[\d*]$|stars?$/.test(text),
      word: tpl.word,
      templates: [tpl.id],
    };
  }
  if (count > 1) {
    // A pair of a unit is copies, maybe on the bench, so it isn't a count (rule 7, player's call 2026-12-23).
    const options = inPool(T.COUNT, c.pool)
      .filter((tpl) => !(c.newerRules && e.kind === "unit" && tpl.id === "count.pair"))
      .map((tpl) => ({ tpl, out: tpl.f(name.one, name.many, count) }))
      .filter((o) => o.out !== null);
    const { tpl, out } = c.rng.pick(options);
    return {
      ...base,
      text: out!.text,
      mention: { name: out!.name, count },
      tight: T.COUNT_STARTS_TIGHT.has(tpl.id),
      endsNumber: /\d$/.test(out!.text),
      word: tpl.word,
      templates: [tpl.id],
    };
  }
  // "a bow", "one bow": a single copy, no count (rule 6).
  // Not before a plural-looking name ("a gloves").
  if (opts.article && v2(c) && !/s$/i.test(name.one) && c.rng.chance(0.3)) {
    const tpl = pickT(c, T.ARTICLE);
    // Several words: never joined to a neighbour by a bare space.
    return { ...base, text: tpl.f(name.one), mention: { name: name.one }, tight: true, endsNumber: true, word: true, templates: [tpl.id] };
  }
  return { ...base, text: name.one, mention: { name: name.one }, tight: false, endsNumber: false, word: false, templates: [] };
}

/** A mention said with a vague amount ("some bows"): rendered, never labeled (rule 6, A33). */
function vagueMention(c: Ctx, e: Entity): Rendered | null {
  const name = chooseName(c, e, { plural: true });
  if (!name.many) return null;
  c.used.add(e.id);
  const tpl = pickT(c, T.VAGUE);
  return { text: tpl.f(name.many), mention: { name: name.many }, tight: true, endsNumber: true, word: true, templates: [tpl.id], typos: 0, vague: true };
}

/** Names joined into one list; a bare space never separates a name from a number. */
function joinList(c: Ctx, items: Rendered[]): { text: string; word: boolean; templates: string[] } {
  const oneWords = items.every((r) => !r.mention.name.includes(" "));
  const join = pickT(c, T.LIST_JOIN.filter((j) => j.f !== " " || oneWords));
  let text = items[0].text;
  for (let i = 1; i < items.length; i++) {
    const sep = join.f === " " && (items[i].tight || items[i - 1].endsNumber) ? ", " : join.f;
    text += sep + items[i].text;
  }
  return {
    text,
    word: (items.length > 1 && join.word) || items.some((r) => r.word),
    templates: [...(items.length > 1 ? [join.id] : []), ...items.flatMap((r) => r.templates)],
  };
}

function listPiece(c: Ctx, frame: Template<(l: string) => string>, list: ListKey, items: Rendered[], clear?: Category): Piece {
  const joined = joinList(c, items);
  return {
    text: frame.f(joined.text),
    word: frame.word || joined.word,
    first: false,
    bare: frame.id === "set.bare",
    templates: [frame.id, ...joined.templates],
    typos: items.reduce((n, r) => n + r.typos, 0),
    apply: (b) => {
      if (clear) b.clear(clear);
      for (const r of items) if (!r.vague) b.mention(list, r.mention);
    },
  };
}

function simplePiece(text: string, word: boolean, templates: string[], apply: Piece["apply"], first = false): Piece {
  return { text, word, first, templates, typos: 0, apply };
}

// ---- Scalars ----

const clampLevel = (n: number) => Math.min(10, Math.max(2, n));

/** How often a train or val scalar is said out of range, and so left out (rules 15–18). */
const OUT_OF_RANGE = 0.03;
const skip = () => {};

function levelPiece(c: Ctx, level: number): Piece {
  const tpl = pickT(c, T.LEVEL);
  if (v2(c) && c.rng.chance(OUT_OF_RANGE)) {
    const n = c.rng.chance(0.2) ? 1 : c.rng.int(11, 20);
    return simplePiece(tpl.f(n), tpl.word, [tpl.id, "range.level"], skip);
  }
  if (c.rng.chance(0.05)) {
    const wrong = clampLevel(level + c.rng.pick([-1, 1]));
    if (wrong !== level) {
      const fix = pickT(c, T.CORRECTION);
      return simplePiece(fix.f(tpl.f(wrong), level), true, [tpl.id, fix.id], (b) => b.scalar("level", level));
    }
  }
  return simplePiece(tpl.f(level), tpl.word, [tpl.id], (b) => b.scalar("level", level));
}

function goldPiece(c: Ctx, gold: number): Piece {
  const tpl = pickT(c, T.GOLD);
  if (v2(c) && c.rng.chance(OUT_OF_RANGE)) return simplePiece(tpl.f(c.rng.int(251, 999)), tpl.word, [tpl.id, "range.gold"], skip);
  if (c.rng.chance(0.05)) {
    const wrong = Math.max(0, gold + c.rng.pick([-4, -2, 2, 4, 10]));
    const fix = pickT(c, T.CORRECTION);
    return simplePiece(fix.f(tpl.f(wrong), gold), true, [tpl.id, fix.id], (b) => b.scalar("gold", gold));
  }
  return simplePiece(tpl.f(gold), tpl.word, [tpl.id], (b) => b.scalar("gold", gold));
}

function hpPiece(c: Ctx, hp: number): Piece {
  const tpl = pickT(c, T.HP);
  if (v2(c) && c.rng.chance(OUT_OF_RANGE)) return simplePiece(tpl.f(c.rng.int(101, 400)), tpl.word, [tpl.id, "range.hp"], skip);
  return simplePiece(tpl.f(hp), tpl.word, [tpl.id], (b) => b.scalar("hp", hp));
}

function stagePiece(c: Ctx, stage: string): Piece {
  if (v2(c) && c.rng.chance(OUT_OF_RANGE)) {
    const tpl = pickT(c, T.BAD_STAGE);
    const [st, r] = stage.split("-").map(Number);
    return simplePiece(tpl.f(st, r), tpl.word, [tpl.id], skip);
  }
  const tpl = pickT(c, T.STAGE);
  return simplePiece(tpl.f.render(stage), tpl.word, [tpl.id], (b) => b.scalar("stage", stage), tpl.f.link);
}

function scalarPieces(c: Ctx, st: GameSample, p: number): Piece[] {
  const out: Piece[] = [];
  if (c.rng.chance(p)) out.push(levelPiece(c, st.level));
  if (c.rng.chance(p)) out.push(goldPiece(c, st.gold));
  if (c.rng.chance(p * 0.6)) out.push(hpPiece(c, st.hp));
  if (c.rng.chance(p * 0.6)) out.push(stagePiece(c, st.stage));
  return out;
}

// ---- What the player holds ----

/** Entities with how many copies, in first-seen order. */
function counted(es: Entity[]): [Entity, number][] {
  const m = new Map<Entity, number>();
  for (const e of es) m.set(e, (m.get(e) ?? 0) + 1);
  return [...m];
}

const fresh = (c: Ctx, es: Entity[]) => es.filter((e) => !c.used.has(e.id));

function randomOf(c: Ctx, es: Entity[]): Entity {
  const left = fresh(c, es);
  return c.rng.pick(left.length ? left : es);
}

function heldPiece(c: Ctx, st: GameSample, kinds: { components: boolean; items: boolean }): Piece | null {
  const parts: [Entity, number][] = [];
  if (kinds.components) {
    const comps = counted(st.components).filter(([e]) => !c.used.has(e.id));
    const pool = comps.length ? comps : [[randomOf(c, c.v.byKind.component), c.rng.int(1, 2)] as [Entity, number]];
    parts.push(...c.rng.sample(pool, c.rng.int(1, Math.min(4, pool.length))));
  }
  if (kinds.items) {
    const items = counted(st.items).filter(([e]) => !c.used.has(e.id));
    const pool = items.length ? items : [[randomOf(c, completedItems(c.v)), 1] as [Entity, number]];
    parts.push(...c.rng.sample(pool, c.rng.int(1, Math.min(3, pool.length))));
  }
  if (!parts.length) return null;
  const ordered = c.rng.chance(0.3) ? c.rng.shuffle(parts) : parts;
  const items = ordered.map(([e, n]) => renderMention(c, e, { count: n, article: true }));
  if (v2(c) && c.rng.chance(0.06)) {
    const vague = vagueMention(c, randomOf(c, c.v.byKind.component));
    if (vague) items.splice(c.rng.int(0, items.length), 0, vague);
  }
  return listPiece(c, pickT(c, T.SET_FRAME), "set", items);
}

const completedItems = (v: Vocab) => v.byKind.item.filter((e) => e.sub === "item");

function boardUnits(c: Ctx, st: GameSample, min: number, max: number) {
  const left = st.board.filter((b) => !c.used.has(b.unit.id));
  return c.rng.sample(left, c.rng.int(Math.min(min, left.length), Math.min(max, left.length)));
}

/** Units without a frame: added or upgraded, the rest of the board stays (A4, A17). */
function bareUnitsPiece(c: Ctx, st: GameSample): Piece | null {
  const units = boardUnits(c, st, 1, 3);
  if (!units.length) return null;
  // "2 jinx": a count, labeled kind-free; the reducer ignores it for units (A5).
  const counted = (u: (typeof units)[number]) => v2(c) && u.stars === 1 && c.rng.chance(0.12);
  const items = units.map((u) => renderMention(c, u.unit, counted(u) ? { count: c.rng.int(2, 3) } : { stars: u.stars }));
  // Some units "on my board" are still a partial board: set, no clear (rule 13).
  const frame =
    v2(c) && c.rng.chance(0.3) ? pickT(c, T.PARTIAL_BOARD) : inPool(T.SET_FRAME, c.pool).find((t) => t.id === "set.bare")!;
  return listPiece(c, frame, "set", items);
}

/** A unit with a number after it that can't be a star level: the number is left out (rule 7, A24). */
function outOfRangeStarsPiece(c: Ctx, st: GameSample): Piece | null {
  const u = boardUnits(c, st, 1, 1)[0];
  if (!u) return null;
  const name = chooseName(c, u.unit);
  c.used.add(u.unit.id);
  return {
    text: `${name.one} ${c.rng.int(4, 9)}`,
    word: false,
    first: false,
    bare: true,
    templates: ["range.stars"],
    typos: name.typo ? 1 : 0,
    apply: (b) => b.mention("set", { name: name.one }),
  };
}

function boardPiece(c: Ctx, st: GameSample): Piece | null {
  const units = boardUnits(c, st, 3, 9);
  if (units.length < 2) return null;
  const items = units.map((u) => renderMention(c, u.unit, { stars: u.stars }));
  return listPiece(c, pickT(c, T.BOARD_FRAME), "set", items, "board");
}

// ---- Events ----

function addPiece(c: Ctx, kind: "component" | "item"): Piece {
  const e = randomOf(c, kind === "component" ? c.v.byKind.component : c.v.byKind.item);
  const count = kind === "component" && c.rng.chance(0.2) ? 2 : 1;
  return listPiece(c, pickT(c, T.ADD), "add", [renderMention(c, e, { count, article: true })]);
}

function craftPiece(c: Ctx, st: GameSample): Piece {
  const held = fresh(c, st.items).filter((e) => e.sub === "item");
  const e = held.length ? c.rng.pick(held) : randomOf(c, completedItems(c.v));
  const item = renderMention(c, e);
  const recipe = c.v.catalog.hasItem(e.id) ? c.v.catalog.item(e.id).components : null;
  // The recipe is said but not labeled (rule 10); its names are typed like any other.
  const parts = recipe
    ? (recipe.map((id) => chooseName(c, c.v.byId.get(id)!).one) as [string, string])
    : null;
  const options = inPool(T.CRAFT, c.pool)
    .map((tpl) => ({ tpl, text: tpl.f(item.text, parts) }))
    .filter((o) => o.text !== null);
  const { tpl, text } = c.rng.pick(options);
  return {
    text: text!,
    word: true,
    first: false,
    templates: [tpl.id],
    typos: item.typos,
    apply: (b) => b.mention("craft", item.mention),
  };
}

function addUnitPiece(c: Ctx, st: GameSample): Piece {
  const u = c.rng.chance(0.6) && st.board.length ? c.rng.pick(st.board) : { unit: randomOf(c, c.v.byKind.unit), stars: 1 as const };
  if (c.used.has(u.unit.id)) return addPiece(c, "component");
  if (u.stars > 1 && c.rng.chance(0.5) && inPool(T.STARRED, c.pool).length) {
    const tpl = pickT(c, T.STARRED);
    const name = chooseName(c, u.unit);
    c.used.add(u.unit.id);
    return {
      text: tpl.f(name.one, u.stars),
      word: true,
      first: false,
      templates: [tpl.id],
      typos: name.typo ? 1 : 0,
      apply: (b) => b.mention("add", { name: name.one, stars: u.stars as 2 | 3 }),
    };
  }
  return listPiece(c, pickT(c, T.ADD_UNIT), "add", [renderMention(c, u.unit, { stars: u.stars })]);
}

function removePiece(c: Ctx, st: GameSample): Piece {
  if (c.rng.chance(0.55)) {
    const units = st.board.filter((b) => !c.used.has(b.unit.id));
    const u = units.length ? c.rng.pick(units).unit : randomOf(c, c.v.byKind.unit);
    return listPiece(c, pickT(c, T.REMOVE_UNIT), "remove", [renderMention(c, u)]);
  }
  const e = randomOf(c, c.rng.chance(0.7) ? c.v.byKind.component : completedItems(c.v));
  const frame = pickT(c, T.REMOVE);
  // "lost my bow" reads naturally; "no a bow" doesn't.
  const m = renderMention(c, e);
  if (v2(c) && c.rng.chance(0.25) && !/^(remove\.no|remove\.no-more)$/.test(frame.id)) m.text = `my ${m.text}`;
  return listPiece(c, frame, "remove", [m]);
}

/** Galaxies exist only in Set 19's data; Set 18 data draws no random numbers for them, so it regenerates unchanged. */
const hasGalaxies = (c: Ctx) => c.v.byKind.galaxy.length > 0;

/** The game's galaxy, said in `set` (rule 27). */
function galaxyPiece(c: Ctx): Piece {
  const m = renderMention(c, randomOf(c, c.v.byKind.galaxy));
  return listPiece(c, pickT(c, T.GALAXY), "set", [m]);
}

function augmentPiece(c: Ctx, st: GameSample, withAt: boolean): Piece {
  const taken = st.augments.filter((a) => !c.used.has(a.augment.id));
  const pick = taken.length
    ? c.rng.pick(taken)
    : (() => {
        const augment = randomOf(c, c.v.byKind.augment);
        return { augment, at: augment.selections![0] as Selection };
      })();
  const m = renderMention(c, pick.augment);
  if (!withAt) return listPiece(c, pickT(c, T.AUGMENT_ADD), "add", [m]);
  const tpl = pickT(c, T.AUGMENT_AT);
  return {
    text: tpl.f.render(m.text, pick.at),
    word: true,
    first: false,
    templates: [tpl.id],
    typos: m.typos,
    apply: (b) => b.mention(tpl.f.list, { ...m.mention, at: pick.at }),
  };
}

function eventPiece(c: Ctx, st: GameSample): Piece {
  const event = c.rng.weighted([
    ["component", 22],
    ["item", 10],
    ["craft", 18],
    ["unit", 18],
    ["remove", 14],
    ["augment", 10],
    ["augment-at", 8],
  ] as const);
  switch (event) {
    case "component":
    case "item":
      return addPiece(c, event);
    case "craft":
      return craftPiece(c, st);
    case "unit":
      return addUnitPiece(c, st);
    case "remove":
      return removePiece(c, st);
    case "augment":
      return augmentPiece(c, st, false);
    case "augment-at":
      return augmentPiece(c, st, true);
  }
}

/** Asides that talk about a field, so they're left out of a message that states it ("lvl 6, going 8 soon"). */
const DISTRACTOR_FIELD: Record<string, "level" | "gold" | "hp"> = {
  "x.going": "level",
  "x.fast9": "level",
  "x.should-level": "level",
  "x.planning": "level",
  "x.might-go": "level",
  "x.xp": "level",
  "x.relative-gold": "gold",
};

function distractorPiece(c: Ctx, said: Set<string> = new Set()): Piece {
  const tpl = pickT(
    c,
    T.DISTRACTOR.filter((t) => !said.has(DISTRACTOR_FIELD[t.id])),
  );
  const unit = randomOf(c, c.v.byKind.unit);
  const component = randomOf(c, c.v.byKind.component);
  const item = randomOf(c, completedItems(c.v));
  for (const e of [unit, component, item]) c.used.add(e.id);
  const text = tpl.f({
    unit: chooseName(c, unit).one,
    component: chooseName(c, component).one,
    item: chooseName(c, item).one,
  });
  return { ...simplePiece(text, true, [tpl.id], () => {}), last: true };
}

// ---- Data v2: gold and HP changes (rules 16b, 17b) ----

/** A thing's typed name with an article sometimes, for event clauses ("got a bow"). */
function eventName(c: Ctx, e: Entity): Rendered {
  return renderMention(c, e, { article: true });
}

function goldChangePiece(c: Ctx, st: GameSample): Piece {
  const kind = c.rng.weighted([
    ["sale", 28],
    ["gain", 14],
    ["spend", 30],
    ["buy", 10],
    ["xp-level", 8],
    ["roll-to", 10],
  ] as const);
  const piece = (tpl: Template<unknown>, text: string, apply: Piece["apply"], typos = 0): Piece => ({
    text,
    word: true,
    first: false,
    templates: [tpl.id],
    typos,
    apply,
  });
  switch (kind) {
    case "sale": {
      const board = boardUnits(c, st, 1, c.rng.chance(0.25) ? 2 : 1).map((u) => u.unit);
      const units = board.length ? board : [randomOf(c, c.v.byKind.unit)];
      const items = units.map((u) => renderMention(c, u));
      const n = c.rng.int(1, 3) * units.length + c.rng.int(0, 6);
      const joined = joinList(c, items);
      const tpl = pickT(c, T.SALE);
      return piece(tpl, tpl.f(joined.text, n), (b) => {
        for (const r of items) b.mention("remove", r.mention);
        b.change("goldChange", n);
      }, items.reduce((k, r) => k + r.typos, 0));
    }
    case "gain": {
      const tpl = pickT(c, T.GOLD_GAIN);
      const n = c.rng.int(1, 20);
      return piece(tpl, tpl.f(n), (b) => b.change("goldChange", n));
    }
    case "spend": {
      const tpl = pickT(c, T.GOLD_SPEND);
      const n = c.rng.weighted([
        [c.rng.int(2, 20), 40],
        [c.rng.int(20, 60), 45],
        [c.rng.int(60, 120), 15],
      ] as const);
      return piece(tpl, tpl.f(n), (b) => b.change("goldChange", -n));
    }
    case "buy": {
      const u = randomOf(c, c.v.byKind.unit);
      const m = eventName(c, u);
      const n = u.cost ?? c.rng.int(1, 5);
      const tpl = pickT(c, T.BUY_FOR);
      return piece(tpl, tpl.f(m.text, n), (b) => {
        b.mention("add", m.mention);
        b.change("goldChange", -n);
      }, m.typos);
    }
    case "xp-level": {
      const tpl = pickT(c, T.XP_LEVEL);
      const n = 4 * c.rng.int(1, 10);
      const level = Math.min(10, st.level + 1);
      return piece(tpl, tpl.f(n, level), (b) => {
        b.change("goldChange", -n);
        b.scalar("level", level);
      });
    }
    case "roll-to": {
      const tpl = pickT(c, T.ROLL_TO);
      const n = c.rng.int(0, 50);
      return piece(tpl, tpl.f(n), (b) => b.scalar("gold", n));
    }
  }
}

function hpChangePiece(c: Ctx): Piece {
  const tpl = pickT(c, T.HP_CHANGE);
  const n = tpl.f.sign < 0 ? c.rng.int(2, 30) : c.rng.int(1, 12);
  return simplePiece(tpl.f.render(n), true, [tpl.id], (b) => b.change("hpChange", tpl.f.sign * n));
}

// ---- Data v2: the contract audit (rules 7, 11, 14, 14b, 19, 21, 25) ----

const sources = (c: Ctx) => (c.pool === "val" ? T.SOURCES_VAL : c.pool === "test" ? T.SOURCES_TEST : T.SOURCES_TRAIN);

function holdable(c: Ctx): Entity {
  return randomOf(c, c.rng.chance(0.55) ? c.v.byKind.component : completedItems(c.v));
}

function sourcePiece(c: Ctx, st: GameSample): Piece {
  const kind = c.rng.weighted([
    ["thing", 40],
    ["unit", 20],
    ["carry", 15],
    ["augment", 15],
    ["at-stage", 10],
  ] as const);
  const piece = (id: string, text: string, apply: Piece["apply"], typos = 0): Piece => ({
    text,
    word: true,
    first: false,
    templates: [id],
    typos,
    apply,
  });
  switch (kind) {
    case "thing": {
      const m = eventName(c, holdable(c));
      const tpl = pickT(c, T.FROM_SOURCE);
      return piece(tpl.id, tpl.f(m.text, c.rng.pick(sources(c))), (b) => b.mention("add", m.mention), m.typos);
    }
    case "unit": {
      const u = randomOf(c, c.v.byKind.unit);
      c.used.add(u.id);
      const name = chooseName(c, u).one;
      const text = c.rng.chance(0.3) ? `2 ${name}` : withArticle(c, name);
      const tpl = pickT(c, T.UNIT_FROM_SOURCE);
      return piece(tpl.id, tpl.f(text, c.rng.pick(sources(c).filter((s) => /orb|carousel/.test(s)))), skip);
    }
    case "carry": {
      const u = randomOf(c, c.v.byKind.unit);
      c.used.add(u.id);
      const m = eventName(c, holdable(c));
      const tpl = pickT(c, T.CAROUSEL_CARRY);
      return piece(tpl.id, tpl.f(withArticle(c, chooseName(c, u).one), m.text), (b) => b.mention("add", m.mention), m.typos);
    }
    case "augment": {
      const pick = st.augments.find((a) => !c.used.has(a.augment.id));
      if (!pick) return sourcePiece(c, { ...st, augments: [] });
      const thing = eventName(c, holdable(c));
      const aug = renderMention(c, pick.augment);
      const tpl = pickT(c, T.FROM_AUGMENT);
      return piece(tpl.id, tpl.f.render(thing.text, aug.text, pick.at), (b) => {
        b.mention("add", thing.mention);
        b.mention("set", tpl.f.linked ? { ...aug.mention, at: pick.at } : aug.mention);
      }, thing.typos + aug.typos);
    }
    case "at-stage": {
      const m = eventName(c, holdable(c));
      const tpl = pickT(c, T.AT_NON_AUGMENT);
      // The stage is the game's own, so it agrees with any other stage in the message (rule 19).
      return piece(tpl.id, tpl.f(m.text, st.stage), (b) => {
        b.mention("add", m.mention);
        if (c.newerRules) b.scalar("stage", st.stage);
      }, m.typos);
    }
  }
}

/** "a" or "an" before a name; the article template id isn't recorded (it's glue, like "the"). */
const withArticle = (_c: Ctx, name: string) => T.withArticle(name);

function holderPiece(c: Ctx, st: GameSample): Piece {
  const item = renderMention(c, randomOf(c, completedItems(c.v)));
  const u = st.board.find((b) => !c.used.has(b.unit.id)) ?? { unit: randomOf(c, c.v.byKind.unit), stars: 1 as const };
  // With a star level the holder is board information, so it's labeled (rule 14).
  const starred = c.rng.chance(0.35) ? Math.max(2, u.stars) : 1;
  let holder: { text: string; mention: Mention | null; typos: number };
  if (starred > 1) holder = renderMention(c, u.unit, { stars: starred });
  else {
    c.used.add(u.unit.id);
    const name = chooseName(c, u.unit);
    holder = { text: name.one, mention: null, typos: name.typo ? 1 : 0 };
  }
  const tpl = pickT(c, T.HOLDER);
  return {
    text: tpl.f(item.text, holder.text),
    word: true,
    first: false,
    templates: [tpl.id],
    typos: item.typos + holder.typos,
    apply: (b) => {
      if (holder.mention) b.mention("set", holder.mention);
      b.mention("craft", item.mention);
    },
  };
}

function reforgePiece(c: Ctx, st: GameSample): Piece {
  const kind = c.rng.weighted([
    ["reforge", 50],
    ["augment", 25],
    ["used-up", 25],
  ] as const);
  if (kind === "used-up") {
    const item = randomOf(c, completedItems(c.v).filter((e) => c.v.catalog.hasItem(e.id)));
    const recipe = c.v.catalog.item(item.id).components;
    const comp = c.v.byId.get(recipe[0])!;
    c.used.add(comp.id);
    const from = chooseName(c, comp).one;
    const to = renderMention(c, item);
    const tpl = pickT(c, T.USED_UP);
    return { text: tpl.f(from, to.text), word: true, first: false, templates: [tpl.id], typos: to.typos, apply: (b) => b.mention("craft", to.mention) };
  }
  const components = c.rng.chance(0.5);
  const pool = components ? c.v.byKind.component : completedItems(c.v);
  const from = renderMention(c, randomOf(c, pool));
  const to = eventName(c, randomOf(c, pool));
  const swap = (b: LabelBuilder) => {
    b.mention("remove", from.mention);
    b.mention("add", to.mention);
  };
  const pick = kind === "augment" ? st.augments.find((a) => !c.used.has(a.augment.id)) : undefined;
  if (pick) {
    const aug = renderMention(c, pick.augment);
    const tpl = pickT(c, T.AUGMENT_SWAP);
    return {
      text: tpl.f(aug.text, from.text, to.text),
      word: true,
      first: false,
      templates: [tpl.id],
      typos: from.typos + to.typos + aug.typos,
      apply: (b) => {
        b.mention("set", aug.mention);
        swap(b);
      },
    };
  }
  const tpl = pickT(c, T.REFORGE);
  return { text: tpl.f(from.text, to.text), word: true, first: false, templates: [tpl.id], typos: from.typos + to.typos, apply: swap };
}

const KEYBOARD = "qwertyuiopasdfghjklzxcvbnm";

/** Keyboard mash: not a name, so nothing is labeled (rule 4). */
function gibberish(c: Ctx): string {
  for (let tries = 0; tries < 20; tries++) {
    const word = () => Array.from({ length: c.rng.int(4, 9) }, () => KEYBOARD[c.rng.int(0, 18)]).join("");
    const text = c.rng.chance(0.3) ? `${word()} ${word()}` : word();
    if (text.split(" ").every((w) => resolveName(c.v.lexicon, w) === null)) return text;
  }
  return "asdfgh";
}

/** Small statements the contract leaves out: "I'm at 45", "jinx 4", "3.2", a story with "next round" (rules 7, 15, 18, 25). */
function leftOutPiece(c: Ctx, st: GameSample): Piece | null {
  const kind = c.rng.weighted([
    ["at-number", 35],
    ["stars", 30],
    ["story", 20],
    ["gibberish", 15],
  ] as const);
  switch (kind) {
    case "at-number": {
      const tpl = pickT(c, T.AT_NUMBER);
      return simplePiece(tpl.f(c.rng.int(11, 99)), true, [tpl.id], skip);
    }
    case "stars":
      return outOfRangeStarsPiece(c, st);
    case "story": {
      const tpl = pickT(c, T.STORY_NEXT);
      return { ...simplePiece(tpl.f, true, [tpl.id], skip), last: true };
    }
    case "gibberish":
      return { ...simplePiece(gibberish(c), true, ["gibberish"], skip), last: true };
  }
}

// ---- Messages ----

/** Joins clauses, adds glue, and builds the label in the order things were said. */
export function assemble(c: Ctx, pieces: Piece[]): { text: string; label: StateUpdate; templates: string[]; typos: number } {
  const ordered = [
    ...pieces.filter((p) => p.first),
    ...c.rng.shuffle(pieces.filter((p) => p.bare)),
    ...c.rng.shuffle(pieces.filter((p) => !p.first && !p.bare && !p.last)),
    ...pieces.filter((p) => p.last),
  ];
  const joins = ordered.slice(1).map(() => pickT(c, T.CLAUSE_JOIN));
  for (let i = 1; i < joins.length; i++) if (c.rng.chance(0.75)) joins[i] = joins[0];
  // "on 3-2 and bow" reads oddly; a frameless list follows punctuation.
  // Val has no punctuation join of its own, so it borrows train's here.
  const punct = (pool: Pool) => inPool(T.CLAUSE_JOIN, pool).filter((j) => !j.word);
  const plainJoins = punct(c.pool).length ? punct(c.pool) : punct("train");
  for (let i = 0; i < joins.length; i++) if (ordered[i + 1].bare && joins[i].word) joins[i] = c.rng.pick(plainJoins);
  let opener = c.rng.chance(0.15) ? pickT(c, T.OPENER) : null;
  const closer = c.rng.chance(0.1) ? pickT(c, T.CLOSER) : null;

  const body = () => ordered.map((p, i) => (i ? joins[i - 1].f : "") + p.text).join("");
  // A quick-bar-only token needs a plain word somewhere, or the message is a quick-bar line (rule 22).
  const hasWord = () => ordered.some((p) => p.word) || joins.some((j) => j.word) || !!opener || !!closer;
  if (hasQuickOnlyToken(body()) && !hasWord()) {
    const at = joins.findIndex((_, i) => !ordered[i + 1].bare);
    if (at >= 0) joins[at] = inPool(T.CLAUSE_JOIN, c.pool).find((j) => j.word)!;
    else opener = pickT(c, T.OPENER);
  }

  const text = `${opener?.f ?? ""}${body()}${closer?.f ?? ""}`.replace(/\s+/g, " ").trim();
  const b = new LabelBuilder();
  for (const p of ordered) p.apply(b);
  const glue = [opener?.id, closer?.id, ...joins.map((j) => j.id)].filter((x): x is string => !!x);
  return {
    text,
    label: b.build(),
    templates: [...ordered.flatMap((p) => p.templates), ...glue],
    typos: ordered.reduce((n, p) => n + p.typos, 0),
  };
}

type Scenario =
  | "snapshot"
  | "events"
  | "mixed"
  | "board"
  | "augments"
  | "clear"
  | "next"
  | "distractor"
  // Data v2, train and val only:
  | "gold-change"
  | "hp-change"
  | "sources"
  | "holder"
  | "reforge"
  | "left-out"
  // Data with galaxies (Set 19, data v3 on), every split:
  | "galaxy";

function plainPieces(c: Ctx, st: GameSample, scenario: Scenario): Piece[] {
  const pieces: Piece[] = [];
  const add = (p: Piece | null) => p && pieces.push(p);
  switch (scenario) {
    case "snapshot":
      pieces.push(...scalarPieces(c, st, 0.6));
      if (c.rng.chance(0.8)) add(heldPiece(c, st, { components: c.rng.chance(0.85), items: c.rng.chance(0.4) }));
      if (c.rng.chance(0.12)) add(bareUnitsPiece(c, st));
      if (c.rng.chance(0.08) && st.augments.length) add(augmentPiece(c, st, false));
      if (hasGalaxies(c) && c.rng.chance(0.05)) add(galaxyPiece(c));
      break;
    case "events":
      pieces.push(...scalarPieces(c, st, 0.25));
      for (let i = c.rng.int(1, 3); i > 0; i--) add(eventPiece(c, st));
      break;
    case "mixed":
      pieces.push(...scalarPieces(c, st, 0.45));
      add(heldPiece(c, st, { components: true, items: c.rng.chance(0.3) }));
      for (let i = c.rng.int(1, 2); i > 0; i--) add(eventPiece(c, st));
      break;
    case "board":
      pieces.push(...scalarPieces(c, st, 0.35));
      add(boardPiece(c, st));
      break;
    case "augments": {
      pieces.push(...scalarPieces(c, st, 0.35));
      const all = inPool(T.AUGMENTS_FRAME, c.pool);
      if (all.length && st.augments.length > 1 && c.rng.chance(0.3)) {
        const items = st.augments.map((a) => renderMention(c, a.augment));
        add(listPiece(c, c.rng.pick(all), "set", items, "augments"));
      } else {
        for (let i = Math.max(1, c.rng.int(1, st.augments.length)); i > 0; i--) add(augmentPiece(c, st, true));
      }
      break;
    }
    case "clear": {
      const tpl = pickT(c, T.CLEAR);
      add(simplePiece(tpl.f.render(), true, [tpl.id], (b) => b.clear(tpl.f.category)));
      pieces.push(...scalarPieces(c, st, 0.4));
      // Something held in a different category: "no items, 2 bows".
      if (tpl.f.category === "components" && c.rng.chance(0.4)) add(heldPiece(c, st, { components: false, items: true }));
      if (tpl.f.category === "items" && c.rng.chance(0.4)) add(heldPiece(c, st, { components: true, items: false }));
      break;
    }
    case "next": {
      const tpl = pickT(c, T.NEXT);
      add(simplePiece(tpl.f(), true, [tpl.id], (b) => b.scalar("next", true)));
      if (c.rng.chance(0.5)) add(goldPiece(c, st.gold));
      if (c.rng.chance(0.3)) add(hpPiece(c, st.hp));
      break;
    }
    case "distractor":
      add(distractorPiece(c));
      return pieces;
    case "gold-change":
      pieces.push(...scalarPieces(c, st, 0.2));
      add(goldChangePiece(c, st));
      if (c.rng.chance(0.2)) add(goldChangePiece(c, st));
      if (c.rng.chance(0.2)) add(eventPiece(c, st));
      break;
    case "hp-change":
      pieces.push(...scalarPieces(c, st, 0.25));
      add(hpChangePiece(c));
      if (c.rng.chance(0.15)) add(eventPiece(c, st));
      break;
    case "sources":
      pieces.push(...scalarPieces(c, st, 0.2));
      add(sourcePiece(c, st));
      if (c.rng.chance(0.25)) add(eventPiece(c, st));
      break;
    case "holder":
      pieces.push(...scalarPieces(c, st, 0.2));
      add(holderPiece(c, st));
      break;
    case "reforge":
      pieces.push(...scalarPieces(c, st, 0.2));
      add(reforgePiece(c, st));
      break;
    case "galaxy":
      add(galaxyPiece(c));
      if (c.rng.chance(0.5)) pieces.unshift(...scalarPieces(c, st, 0.4));
      if (c.rng.chance(0.3)) add(heldPiece(c, st, { components: true, items: false }));
      break;
    case "left-out":
      add(leftOutPiece(c, st));
      if (c.rng.chance(0.5)) pieces.push(...scalarPieces(c, st, 0.4));
      if (!pieces.length) return pieces;
      break;
  }
  if (!pieces.length) add(levelPiece(c, st.level));
  if (c.rng.chance(v2(c) ? 0.1 : 0.06)) {
    const b = new LabelBuilder();
    for (const p of pieces) p.apply(b);
    add(distractorPiece(c, new Set(Object.keys(b.build()))));
  }
  return pieces;
}

// ---- Quick-bar lines ----

interface Token {
  text: string;
  /** A quick-bar-only token (rule 22). */
  quickOnly: boolean;
  template: string;
  typo: boolean;
  apply: (b: LabelBuilder) => void;
}

function quickName(c: Ctx, st: GameSample): Token[] {
  const kind = c.rng.weighted([
    ["component", 40],
    ["item", 30],
    ["unit", 22],
    ["augment", 8],
  ] as const);
  const es = kind === "unit" ? c.v.byKind.unit : kind === "item" ? completedItems(c.v) : c.v.byKind[kind];
  const e = randomOf(
    c,
    es.filter((x) => x.surfaces.some((s) => s.quickSafe)),
  );
  c.used.add(e.id);
  const name = chooseName(c, e, { quick: true });
  const op = c.rng.weighted([
    ["plain", 65],
    ["add", 15],
    ["remove", 15],
    ["repeat", kind === "component" ? 8 : 0],
  ] as const);
  const typoed = name.typo;
  if (op === "repeat") {
    return [
      { text: name.one, quickOnly: false, template: "q.name", typo: typoed, apply: (b) => b.mention("craft", { name: name.one }) },
      { text: name.one, quickOnly: false, template: "q.name", typo: false, apply: (b) => b.mention("craft", { name: name.one }) },
    ];
  }
  if (op === "add") {
    return [{ text: `+${name.one}`, quickOnly: true, template: "q.add", typo: typoed, apply: (b) => b.mention("add", { name: name.one }) }];
  }
  if (op === "remove") {
    return [{ text: `-${name.one}`, quickOnly: true, template: "q.remove", typo: typoed, apply: (b) => b.mention("remove", { name: name.one }) }];
  }
  const stars = kind === "unit" ? (st.board.find((u) => u.unit === e)?.stars ?? (c.rng.chance(0.3) ? 2 : 1)) : 1;
  if (stars > 1) {
    return [
      {
        text: `${name.one}${stars}`,
        quickOnly: true,
        template: "q.stars",
        typo: typoed,
        apply: (b) => b.mention("craft", { name: name.one, stars: stars as 2 | 3 }),
      },
    ];
  }
  return [{ text: name.one, quickOnly: false, template: "q.name", typo: typoed, apply: (b) => b.mention("craft", { name: name.one }) }];
}

function quickLine(c: Ctx, st: GameSample): Example {
  const tokens: Token[] = [];
  const scalar = (tpl: Template<(n: number) => string>, key: "level" | "gold" | "hp", n: number) =>
    tokens.push({ text: tpl.f(n), quickOnly: tpl.id !== "q.gold.bare", template: tpl.id, typo: false, apply: (b) => b.scalar(key, n) });
  if (c.rng.chance(0.4)) scalar(pickT(c, T.Q_LEVEL), "level", st.level);
  if (c.rng.chance(0.55)) {
    // 1-3 right after a name would read as stars (rule 23), so small gold always has its cue.
    const forms = inPool(T.Q_GOLD, c.pool).filter((t) => st.gold > 3 || t.id !== "q.gold.bare");
    scalar(c.rng.pick(forms), "gold", st.gold);
  }
  if (c.rng.chance(0.2)) scalar(pickT(c, T.Q_HP), "hp", st.hp);
  if (c.rng.chance(0.2)) tokens.push({ text: st.stage, quickOnly: false, template: "q.stage", typo: false, apply: (b) => b.scalar("stage", st.stage) });
  if (c.rng.chance(0.15)) {
    const tpl = pickT(c, T.Q_NEXT);
    tokens.push({ text: tpl.f, quickOnly: true, template: tpl.id, typo: false, apply: (b) => b.scalar("next", true) });
  }
  const names = c.rng.weighted([
    [0, 15],
    [1, 35],
    [2, 30],
    [3, 15],
    [4, 5],
  ] as const);
  for (let i = 0; i < names; i++) tokens.push(...quickName(c, st));

  const single = tokens.length === 1 && tokens[0].template === "q.gold.bare";
  if (!tokens.length || (!single && !tokens.some((t) => t.quickOnly))) scalar(pickT(c, T.Q_LEVEL), "level", st.level);

  // Repeated names stay next to each other ("bow bow").
  const groups: Token[][] = [];
  for (const t of tokens) {
    const last = groups.at(-1);
    if (last && t.template === "q.name" && last[0].text === t.text) last.push(t);
    else groups.push([t]);
  }
  const ordered = c.rng.shuffle(groups).flat();
  const b = new LabelBuilder();
  for (const t of ordered) t.apply(b);
  return {
    text: ordered.map((t) => t.text).join(" "),
    label: b.build(),
    meta: { mode: "quick", scenario: "quick", templates: ordered.map((t) => t.template), typos: ordered.filter((t) => t.typo).length },
  };
}

/** One generated example for a split, from a sampled game state. */
export function makeExample(
  rng: Rng,
  pool: Pool,
  v: Vocab,
  st: GameSample,
  newerTest = false,
  newerRules = false,
): Example {
  const c: Ctx = { rng, pool, v, used: new Set(), newerTest, newerRules };
  const newer = v2(c);
  const mode = rng.weighted([
    ["plain", newer ? 80 : 82],
    ["quick", newer ? 16 : 17],
    ["undo", newer ? 3 : 1],
    ["new-game", newer ? 1 : 0],
  ] as const);
  // Glue around a phrase that must stand alone ("ok new game lol"): it adds nothing to the label.
  const glued = (tpl: Template<string>) => {
    const opener = rng.chance(0.4) ? pickT(c, T.OPENER) : null;
    const closer = rng.chance(0.3) ? pickT(c, T.CLOSER) : null;
    const text = `${opener?.f ?? ""}${tpl.f}${closer?.f ?? ""}`.replace(/\s+/g, " ").trim();
    return { text, templates: [tpl.id, ...(opener ? [opener.id] : []), ...(closer ? [closer.id] : [])] };
  };
  if (mode === "new-game") {
    const g = glued(pickT(c, T.NEW_GAME));
    return { text: g.text, label: { newGame: true }, meta: { mode: "plain", scenario: "new-game", templates: g.templates, typos: 0 } };
  }
  if (mode === "undo") {
    // Undo of the last entry, or "undo" after an explanation, is still one undo (rule 25). A lone
    // "u" / "undo" stays bare: that's the quick-bar command.
    if (newer && rng.chance(0.6)) {
      const g = glued(pickT(c, T.UNDO_ENTRY));
      return { text: g.text, label: { undo: true }, meta: { mode, scenario: "undo", templates: g.templates, typos: 0 } };
    }
    const tpl = pickT(c, T.Q_UNDO);
    return { text: tpl.f, label: { undo: true }, meta: { mode, scenario: "undo", templates: [tpl.id], typos: 0 } };
  }
  if (mode === "quick") return quickLine(c, st);
  const scenario = rng.weighted([
    ["snapshot", 34],
    ["events", 26],
    ["mixed", 14],
    ["board", 6],
    ["augments", 7],
    ["clear", 4],
    ["next", 5],
    ["distractor", newer ? 7 : 4],
    ["gold-change", newer ? 8 : 0],
    ["hp-change", newer ? 3 : 0],
    ["sources", newer ? 4 : 0],
    ["holder", newer ? 2 : 0],
    ["reforge", newer ? 2 : 0],
    ["left-out", newer ? 3 : 0],
    ["galaxy", hasGalaxies(c) ? 3 : 0],
  ] as const);
  const out = assemble(c, plainPieces(c, st, scenario));
  return { text: out.text, label: out.label, meta: { mode, scenario, templates: out.templates, typos: out.typos } };
}
