/**
 * Phrasings, split into pools that share no template, so held-out sets measure whether the
 * model generalizes to phrasing it never saw:
 * - `train`: what the model is trained on;
 * - `val` (data v2): held out from training, for choosing a checkpoint. A slot with no val form
 *   falls back to its train forms, so a val row always has some held-out phrasing but may not be
 *   held out everywhere;
 * - `test`: held-out forms for the synthetic test sets. Data v1's forms made synthetic-v1 (Set 18,
 *   frozen since data v2, docs/ml-plan.md 2026-12-20): never edit them. Forms for the data v2
 *   features were added for synthetic-v2 (Set 19, data v3, 2026-12-22), written from the contract
 *   rules, never from a real-world test example. Train and val never use a test form.
 * A few forms have only one way to be written (a bare list of names, a quick-bar stage or sign);
 * those are marked "both" and listed in SHARED_TEMPLATES.
 *
 * Every phrasing follows the labeling rules in docs/ml-state-contract.md section 5. Data v2's
 * train and val forms were written from those rules and ordinary paraphrase, never by copying a
 * test-pool form or a real-world test example.
 */

export type Pool = "train" | "val" | "test";

export interface Template<F> {
  id: string;
  pool: Pool | "both";
  /**
   * Has a word that is neither a quick-bar command nor a name ("gold", "got", "and"), so a
   * message containing it is plain language, not a quick-bar line (rule 22).
   */
  word: boolean;
  f: F;
  /** Relative odds of being picked (default 1). */
  w?: number;
}

const t = <F>(id: string, pool: Template<F>["pool"], word: boolean, f: F, w?: number): Template<F> => ({
  id,
  pool,
  word,
  f,
  w,
});

/**
 * The templates a split may use. Val falls back to train for a slot with no val form; train and
 * test never fall back.
 */
export const inPool = <F>(ts: readonly Template<F>[], pool: Pool): Template<F>[] => {
  const own = ts.filter((x) => x.pool === pool || x.pool === "both");
  if (pool === "val" && !ts.some((x) => x.pool === "val")) return ts.filter((x) => x.pool === "train" || x.pool === "both");
  return own;
};

/** Template ids that may appear in both splits, because the form has no other spelling. */
export const SHARED_TEMPLATES = ["set.bare", "q.gold.bare", "q.stage", "q.name", "q.add", "q.remove", "q.stars"];

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six"];
/** "a bow", "an ie": by the first letter, which is close enough for names. */
export const withArticle = (name: string) => `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;

// ---- Scalars (rules 15-18, 20) ----

type Num = (n: number) => string;

export const LEVEL: Template<Num>[] = [
  t("level.word", "train", true, (n) => `level ${n}`),
  t("level.lvl", "train", true, (n) => `lvl ${n}`),
  t("level.im", "train", true, (n) => `I'm ${n}`),
  t("level.hit", "train", true, (n) => `hit ${n}`),
  t("level.leveled-to", "train", true, (n) => `leveled to ${n}`),
  t("level.leveled-up-to", "train", true, (n) => `leveled up to ${n}`),
  t("level.im-level", "train", true, (n) => `I'm level ${n}`),
  t("level.im-lvl", "train", true, (n) => `I'm lvl ${n}`),
  t("level.at-level", "train", true, (n) => `at level ${n}`),
  t("level.my-level-is", "train", true, (n) => `my level is ${n}`),
  t("level.reached", "train", true, (n) => `reached level ${n}`),
  t("level.l", "train", false, (n) => `l${n}`),
  t("level.got-to", "val", true, (n) => `got to level ${n}`),
  t("level.n-level", "val", true, (n) => `${n} level`),
  t("level.lv", "test", true, (n) => `lv ${n}`),
  t("level.iam", "test", true, (n) => `I am ${n}`),
  t("level.went", "test", true, (n) => `went ${n}`),
  t("level.now", "test", true, (n) => `${n} now`),
];

export const GOLD: Template<Num>[] = [
  t("gold.suffix-word", "train", true, (n) => `${n} gold`),
  t("gold.suffix-g", "train", false, (n) => `${n}g`),
  t("gold.prefix-word", "train", true, (n) => `gold ${n}`),
  t("gold.left", "train", true, (n) => `${n} gold left`),
  t("gold.have", "train", true, (n) => `have ${n} gold`),
  t("gold.at", "train", true, (n) => `at ${n} gold`),
  t("gold.with", "train", true, (n) => `with ${n} gold`),
  t("gold.space-g", "train", true, (n) => `${n} g`),
  t("gold.i-have", "train", true, (n) => `I have ${n} gold`),
  t("gold.banked", "val", true, (n) => `${n} gold banked`),
  t("gold.sitting-on", "val", true, (n) => `sitting on ${n} gold`),
  t("gold.dollar", "test", true, (n) => `$${n}`),
  t("gold.prefix-g", "test", false, (n) => `g${n}`),
  t("gold.colon", "test", true, (n) => `gold: ${n}`),
];

export const HP: Template<Num>[] = [
  t("hp.suffix", "train", true, (n) => `${n} hp`),
  t("hp.prefix", "train", true, (n) => `hp ${n}`),
  t("hp.health-prefix", "train", true, (n) => `health ${n}`),
  t("hp.left", "train", true, (n) => `${n} hp left`),
  t("hp.at", "train", true, (n) => `at ${n} hp`),
  t("hp.im-at", "train", true, (n) => `I'm at ${n} hp`),
  t("hp.caps", "train", true, (n) => `${n} HP`),
  t("hp.is", "train", true, (n) => `hp is ${n}`),
  t("hp.remaining", "val", true, (n) => `${n} HP remaining`),
  t("hp.hp-at", "val", true, (n) => `hp at ${n}`),
  t("hp.health", "test", true, (n) => `${n} health`),
  t("hp.h", "test", false, (n) => `h${n}`),
  t("hp.colon", "test", true, (n) => `hp: ${n}`),
];

/** `link`: the stage is joined by "on"/"at", so it goes first in the message (rule 19). */
type StageF = { render: (stage: string) => string; link: boolean };
export const STAGE: Template<StageF>[] = [
  t("stage.bare", "train", false, { render: (s) => s, link: false }),
  t("stage.on", "train", true, { render: (s) => `on ${s}`, link: true }),
  t("stage.word", "train", true, { render: (s) => `stage ${s}`, link: false }),
  // "at S" also marks the stage in train, so the verb, not the preposition, decides `at` (rule 19).
  t("stage.were-at", "train", true, { render: (s) => `we're at ${s}`, link: true }),
  t("stage.im-at", "train", true, { render: (s) => `I'm at ${s}`, link: true }),
  t("stage.currently-on", "train", true, { render: (s) => `currently on ${s}`, link: true }),
  t("stage.round-word", "train", true, { render: (s) => `round ${s}`, link: false }),
  t("stage.currently", "train", true, { render: (s) => `currently ${s}`, link: false }),
  t("stage.is", "val", true, { render: (s) => `stage is ${s}`, link: false }),
  t("stage.right-now", "val", true, { render: (s) => `${s} right now`, link: false }),
  t("stage.its", "test", true, { render: (s) => `it's ${s}`, link: false }),
  t("stage.at", "test", true, { render: (s) => `at ${s}`, link: true }),
  t("stage.round", "test", true, { render: (s) => `stage ${s.split("-")[0]} round ${s.split("-")[1]}`, link: false }),
];

/** A value said twice; the label keeps the second (rule 20). `cue` renders the first value. */
type CorrectionF = (first: string, second: number) => string;
export const CORRECTION: Template<CorrectionF>[] = [
  t("fix.actually", "train", true, (first, b) => `${first}, actually ${b}`),
  t("fix.i-mean", "train", true, (first, b) => `${first} I mean ${b}`),
  t("fix.sorry", "train", true, (first, b) => `${first}, sorry ${b}`),
  t("fix.make-that", "train", true, (first, b) => `${first}, make that ${b}`),
  t("fix.or-rather", "train", true, (first, b) => `${first} or rather ${b}`),
  t("fix.oops", "val", true, (first, b) => `${first} oops ${b}`),
  t("fix.nowait", "test", true, (first, b) => `${first} no wait ${b}`),
];

// ---- Numbers on names (rules 6-8) ----

/** Renders a count; returns the text and the name as it appears (the label's `name`). */
type CountF = (one: string, many: string | null, n: number) => { text: string; name: string } | null;
export const COUNT: Template<CountF>[] = [
  t("count.digit", "train", false, (one, many, n) => ({ text: `${n} ${many ?? one}`, name: many ?? one })),
  t("count.word", "train", true, (one, many, n) =>
    NUMBER_WORDS[n] ? { text: `${NUMBER_WORDS[n]} ${many ?? one}`, name: many ?? one } : null,
  ),
  t("count.x-after", "train", false, (one, _, n) => ({ text: `${one} x${n}`, name: one })),
  t("count.repeat", "train", false, (one, _, n) => (n === 2 && !one.includes(" ") ? { text: `${one} ${one}`, name: one } : null)),
  t("count.x-before-word", "val", false, (one, _, n) => ({ text: `${n} x ${one}`, name: one })),
  t("count.nx-before", "test", false, (one, _, n) => ({ text: `${n}x ${one}`, name: one })),
  t("count.xn-before", "test", false, (one, _, n) => ({ text: `x${n} ${one}`, name: one })),
  t("count.pair", "test", true, (_, many, n) => (n === 2 && many ? { text: `pair of ${many}`, name: many } : null)),
  t("count.couple", "test", true, (_, many, n) => (n === 2 && many ? { text: `a couple ${many}`, name: many } : null)),
];
/** Count templates that start with a number or x, so they can't follow a name after a bare space. */
export const COUNT_STARTS_TIGHT = new Set(["count.digit", "count.word", "count.nx-before", "count.xn-before", "count.x-before-word"]);

/** One copy with an article or "one": no count (rule 6). Used in lists of events and holdings. */
type ArticleF = (name: string) => string;
export const ARTICLE: Template<ArticleF>[] = [
  t("article.a", "train", true, (n) => withArticle(n)),
  t("article.one", "val", true, (n) => `one ${n}`),
  t("article.single", "test", true, (n) => `a single ${n}`),
];

/** A vague amount: the mention is left out (rule 6, A33). */
export const VAGUE: Template<(many: string) => string>[] = [
  t("vague.some", "train", true, (m) => `some ${m}`),
  t("vague.a-few", "train", true, (m) => `a few ${m}`),
  t("vague.several", "train", true, (m) => `several ${m}`),
  t("vague.a-bunch", "val", true, (m) => `a bunch of ${m}`),
  t("vague.a-handful", "test", true, (m) => `a handful of ${m}`),
  t("vague.lots", "test", true, (m) => `lots of ${m}`),
];

type StarsF = (name: string, stars: number) => string;
export const STARS: Template<StarsF>[] = [
  t("stars.after", "train", false, (n, k) => `${n} ${k}`),
  t("stars.before-word", "train", true, (n, k) => `${k} star ${n}`),
  t("stars.after-word", "train", true, (n, k) => `${n} ${k} star`),
  t("stars.after-stars", "train", true, (n, k) => `${n} ${k} stars`),
  t("stars.before-number-word", "train", true, (n, k) => `${NUMBER_WORDS[k]} star ${n}`),
  t("stars.after-number-word", "train", true, (n, k) => `${n} ${NUMBER_WORDS[k]} star`),
  t("stars.at-stars", "train", true, (n, k) => `${n} at ${k} stars`),
  t("stars.val-at", "val", true, (n, k) => `${n} at ${k} star`),
  t("stars.val-before-stars", "val", true, (n, k) => `${k} stars ${n}`),
  t("stars.after-asterisk", "test", false, (n, k) => `${n} ${k}*`),
  t("stars.before-asterisk", "test", false, (n, k) => `${k}* ${n}`),
  t("stars.asterisks", "test", false, (n, k) => `${n} ${"*".repeat(k)}`),
  t("stars.before-dash", "test", true, (n, k) => `${k}-star ${n}`),
  t("stars.after-dash", "test", true, (n, k) => `${n} ${k}-star`),
];
export const STARS_START_TIGHT = new Set([
  "stars.before-word",
  "stars.before-asterisk",
  "stars.before-dash",
  "stars.before-number-word",
  "stars.val-before-stars",
]);

// ---- Lists and verbs (rules 9-14) ----

type Frame = (list: string) => string;

/** `set`: what the player holds. */
export const SET_FRAME: Template<Frame>[] = [
  t("set.bare", "both", false, (l) => l),
  t("set.i-have", "train", true, (l) => `I have ${l}`),
  t("set.ive-got", "train", true, (l) => `I've got ${l}`),
  t("set.have", "train", true, (l) => `have ${l}`),
  t("set.currently-have", "train", true, (l) => `currently have ${l}`),
  t("set.i-have-got", "train", true, (l) => `I have got ${l}`),
  t("set.sitting-on", "train", true, (l) => `sitting on ${l}`),
  t("set.ive", "train", true, (l) => `I've ${l}`),
  t("set.still-have", "val", true, (l) => `still have ${l}`),
  t("set.im-holding", "test", true, (l) => `I'm holding ${l}`),
  t("set.holding", "test", true, (l) => `holding ${l}`),
];

/** The whole board: `clear: ["board"]` plus `set` (rule 13). */
export const BOARD_FRAME: Template<Frame>[] = [
  t("board.my-board", "train", true, (l) => `my board is ${l}`),
  t("board.colon", "train", true, (l) => `board: ${l}`),
  t("board.my-colon", "train", true, (l) => `my board: ${l}`),
  t("board.running", "train", true, (l) => `running ${l}`),
  t("board.my-comp", "train", true, (l) => `my comp is ${l}`),
  t("board.lineup", "train", true, (l) => `my lineup is ${l}`),
  t("board.units-are", "train", true, (l) => `my units are ${l}`),
  t("board.current", "val", true, (l) => `current board is ${l}`),
  t("board.is", "val", true, (l) => `board is ${l}`),
  t("board.playing", "test", true, (l) => `playing ${l}`),
  t("board.my-team", "test", true, (l) => `my team is ${l}`),
];

/** Some units on the board, not the whole board: `set` only, no `clear` (rule 13 lists the full-board frames). */
export const PARTIAL_BOARD: Template<Frame>[] = [
  t("partial.on-my-board", "train", true, (l) => `${l} on my board`),
  t("partial.have-on-board", "train", true, (l) => `have ${l} on board`),
  t("partial.also", "train", true, (l) => `also have ${l} on the board`),
  t("partial.in-my-comp", "val", true, (l) => `${l} in my comp`),
  t("partial.fielded-on", "test", true, (l) => `${l} on the field`),
  t("partial.on-board-rn", "test", true, (l) => `${l} on board rn`),
];

/** Every augment: `clear: ["augments"]` plus `set`. */
export const AUGMENTS_FRAME: Template<Frame>[] = [
  t("augs.my-augments", "train", true, (l) => `my augments are ${l}`),
  t("augs.colon", "train", true, (l) => `augments: ${l}`),
  t("augs.my-augs", "train", true, (l) => `my augs are ${l}`),
  t("augs.are", "val", true, (l) => `augments are ${l}`),
  t("augs.picked-so-far", "test", true, (l) => `my augments so far are ${l}`),
  t("augs.my-augments-colon", "test", true, (l) => `my augments: ${l}`),
];

/** Gaining components, items or units. */
export const ADD: Template<Frame>[] = [
  t("add.got", "train", true, (l) => `got ${l}`),
  t("add.just-got", "train", true, (l) => `just got ${l}`),
  t("add.hit", "train", true, (l) => `hit ${l}`),
  t("add.picked-up", "train", true, (l) => `picked up ${l}`),
  t("add.took", "train", true, (l) => `took ${l}`),
  t("add.i-got", "train", true, (l) => `I got ${l}`),
  t("add.just-hit", "train", true, (l) => `just hit ${l}`),
  t("add.snagged", "train", true, (l) => `snagged ${l}`),
  t("add.got-myself", "train", true, (l) => `got myself ${l}`),
  t("add.found", "val", true, (l) => `found ${l}`),
  t("add.scored", "val", true, (l) => `scored ${l}`),
  t("add.grabbed", "test", true, (l) => `grabbed ${l}`),
  t("add.gained", "test", true, (l) => `gained ${l}`),
];

export const ADD_UNIT: Template<Frame>[] = [
  t("add-unit.bought", "train", true, (l) => `bought ${l}`),
  t("add-unit.added", "train", true, (l) => `added ${l}`),
  t("add-unit.added-to-board", "train", true, (l) => `added ${l} to the board`),
  t("add-unit.threw-in", "train", true, (l) => `threw in ${l}`),
  t("add-unit.bought-a", "train", true, (l) => `just bought ${l}`),
  t("add-unit.slotted", "val", true, (l) => `slotted in ${l}`),
  t("add-unit.brought-in", "val", true, (l) => `brought in ${l}`),
  t("add-unit.fielded", "test", true, (l) => `fielded ${l}`),
  t("add-unit.put-in", "test", true, (l) => `put in ${l}`),
];

/** "2-starred jinx" → add with stars (rule 9). */
export const STARRED: Template<StarsF>[] = [
  t("starred.verb", "train", true, (n, k) => `${k}-starred ${n}`),
  t("starred.verb-space", "train", true, (n, k) => `${k} starred ${n}`),
  t("starred.got-to", "train", true, (n, k) => `got ${n} to ${k} star`),
  t("starred.upgraded", "val", true, (n, k) => `upgraded ${n} to ${k} star`),
  t("starred.went", "test", true, (n, k) => `${n} went ${k} star`),
  t("starred.three-starred", "test", true, (n, k) => `just ${k}-starred ${n}`),
];

/** `components` are the recipe's names, said but not labeled (rule 10). */
type CraftF = (item: string, components: [string, string] | null) => string | null;
export const CRAFT: Template<CraftF>[] = [
  t("craft.made", "train", true, (i) => `made ${i}`),
  t("craft.slammed", "train", true, (i) => `slammed ${i}`),
  t("craft.built", "train", true, (i) => `built ${i}`),
  t("craft.made-from", "train", true, (i, c) => (c ? `made ${i} from ${c[0]} and ${c[1]}` : null)),
  t("craft.combined", "train", true, (i) => `combined ${i}`),
  t("craft.just-slammed", "train", true, (i) => `just slammed ${i}`),
  t("craft.made-a", "train", true, (i) => `made ${withArticle(i)}`),
  t("craft.made-with", "train", true, (i, c) => (c ? `made ${i} with ${c[0]} and ${c[1]}` : null)),
  t("craft.built-from", "train", true, (i, c) => (c ? `built ${i} from ${c[0]} and ${c[1]}` : null)),
  t("craft.combined-into", "train", true, (i, c) => (c ? `combined ${c[0]} and ${c[1]} into ${i}` : null)),
  t("craft.put-together", "val", true, (i) => `put together ${i}`),
  t("craft.turned-into", "val", true, (i, c) => (c ? `turned ${c[0]} and ${c[1]} into ${i}` : null)),
  t("craft.crafted", "test", true, (i) => `crafted ${i}`),
  t("craft.finished", "test", true, (i) => `finished ${i}`),
  t("craft.out-of", "test", true, (i, c) => (c ? `crafted ${i} out of ${c[0]} + ${c[1]}` : null)),
];

export const REMOVE: Template<Frame>[] = [
  t("remove.lost", "train", true, (l) => `lost ${l}`),
  t("remove.dont-have", "train", true, (l) => `don't have ${l} anymore`),
  t("remove.removed", "train", true, (l) => `removed ${l}`),
  t("remove.no-more", "train", true, (l) => `no more ${l}`),
  t("remove.no", "train", true, (l) => `no ${l}`),
  t("remove.got-rid", "train", true, (l) => `got rid of ${l}`),
  t("remove.dont-have-plain", "train", true, (l) => `don't have ${l}`),
  t("remove.ditched", "val", true, (l) => `ditched ${l}`),
  t("remove.is-gone", "val", true, (l) => `${l} is gone`),
  t("remove.used", "test", true, (l) => `used ${l}`),
  t("remove.gave-away", "test", true, (l) => `gave away ${l}`),
];

export const REMOVE_UNIT: Template<Frame>[] = [
  t("remove-unit.sold", "train", true, (l) => `sold ${l}`),
  t("remove-unit.sold-off", "train", true, (l) => `sold off ${l}`),
  t("remove-unit.took-off", "train", true, (l) => `took ${l} off the board`),
  t("remove-unit.removed-from", "train", true, (l) => `removed ${l} from my board`),
  t("remove-unit.dumped", "val", true, (l) => `dumped ${l}`),
  t("remove-unit.benched", "test", true, (l) => `benched ${l}`),
];

/** An augment taken, without its selection. */
export const AUGMENT_ADD: Template<Frame>[] = [
  t("aug.took", "train", true, (a) => `took ${a}`),
  t("aug.got", "train", true, (a) => `got ${a}`),
  t("aug.went", "train", true, (a) => `went ${a}`),
  t("aug.chose", "train", true, (a) => `chose ${a}`),
  t("aug.took-augment", "train", true, (a) => `took the ${a} augment`),
  t("aug.selected", "val", true, (a) => `selected ${a}`),
  t("aug.locked-in", "val", true, (a) => `locked in ${a}`),
  t("aug.picked", "test", true, (a) => `picked ${a}`),
  t("aug.grabbed", "test", true, (a) => `grabbed ${a}`),
];

/**
 * The game's galaxy (Set 19, rule 27): a galaxy name goes in `set`, like any held thing; the app
 * resolves it and stores it as the galaxy. Only data with galaxies (data v3 on) uses these.
 */
export const GALAXY: Template<Frame>[] = [
  t("galaxy.the-galaxy-is", "train", true, (g) => `the galaxy is ${g}`),
  t("galaxy.galaxy-is", "train", true, (g) => `galaxy is ${g}`),
  t("galaxy.colon", "train", true, (g) => `galaxy: ${g}`),
  t("galaxy.n-galaxy", "train", true, (g) => `${g} galaxy`),
  t("galaxy.its-a-game", "train", true, (g) => `it's a ${g} game`),
  t("galaxy.this-game", "train", true, (g) => `${g} this game`),
  t("galaxy.galaxys", "train", true, (g) => `galaxy's ${g}`),
  t("galaxy.we-got", "train", true, (g) => `we got ${g} this game`),
  t("galaxy.in-a", "train", true, (g) => `in a ${g} lobby`),
  t("galaxy.this-galaxy-is", "val", true, (g) => `this galaxy is ${g}`),
  t("galaxy.playing", "val", true, (g) => `playing ${g} galaxy`),
  t("galaxy.galaxy-this-game", "test", true, (g) => `galaxy this game is ${g}`),
  t("galaxy.is-the-galaxy", "test", true, (g) => `${g} is the galaxy`),
];

/** An augment with its selection (rule 19). */
type AugAtF = { render: (augment: string, selection: string) => string; list: "add" | "set" };
export const AUGMENT_AT: Template<AugAtF>[] = [
  t("aug-at.took-at", "train", true, { render: (a, s) => `took ${a} at ${s}`, list: "add" }),
  t("aug-at.my-was", "train", true, { render: (a, s) => `my ${s} was ${a}`, list: "set" }),
  // "on S" also links an augment in train, so the verb, not the preposition, decides (rule 19).
  t("aug-at.took-on", "train", true, { render: (a, s) => `took ${a} on ${s}`, list: "add" }),
  t("aug-at.got-at", "train", true, { render: (a, s) => `got ${a} at ${s}`, list: "add" }),
  t("aug-at.got-on", "train", true, { render: (a, s) => `got ${a} on ${s}`, list: "add" }),
  t("aug-at.went-at", "train", true, { render: (a, s) => `went ${a} at ${s}`, list: "add" }),
  t("aug-at.chose-at", "train", true, { render: (a, s) => `chose ${a} at ${s}`, list: "add" }),
  t("aug-at.my-augment-was", "train", true, { render: (a, s) => `my ${s} augment was ${a}`, list: "set" }),
  t("aug-at.selected-on", "val", true, { render: (a, s) => `selected ${a} on ${s}`, list: "add" }),
  t("aug-at.pick-was", "val", true, { render: (a, s) => `my ${s} pick was ${a}`, list: "set" }),
  t("aug-at.picked-on", "test", true, { render: (a, s) => `picked ${a} on ${s}`, list: "add" }),
  t("aug-at.the-is", "test", true, { render: (a, s) => `the ${s} augment is ${a}`, list: "set" }),
  t("aug-at.for", "test", true, { render: (a, s) => `grabbed ${a} for ${s}`, list: "add" }),
];

type ClearF = { render: () => string; category: "components" | "items" | "board" | "augments" };
export const CLEAR: Template<ClearF>[] = [
  t("clear.components", "train", true, { render: () => "no components", category: "components" }),
  t("clear.items", "train", true, { render: () => "no items", category: "items" }),
  t("clear.augments", "train", true, { render: () => "no augments", category: "augments" }),
  t("clear.zero-components", "train", true, { render: () => "zero components", category: "components" }),
  t("clear.0-items", "train", true, { render: () => "0 items", category: "items" }),
  t("clear.no-augs", "train", true, { render: () => "no augs", category: "augments" }),
  t("clear.board-is-empty", "train", true, { render: () => "board is empty", category: "board" }),
  t("clear.nothing-on-board", "train", true, { render: () => "nothing on my board", category: "board" }),
  t("clear.out-of-components", "train", true, { render: () => "out of components", category: "components" }),
  t("clear.no-completed", "train", true, { render: () => "no completed items", category: "items" }),
  t("clear.no-components-at-all", "val", true, { render: () => "no components at all", category: "components" }),
  t("clear.no-units", "val", true, { render: () => "no units on board", category: "board" }),
  t("clear.components-yet", "test", true, { render: () => "no components yet", category: "components" }),
  t("clear.items-yet", "test", true, { render: () => "no items yet", category: "items" }),
  t("clear.board", "test", true, { render: () => "empty board", category: "board" }),
];

export const NEXT: Template<() => string>[] = [
  t("next.round", "train", true, () => "next round"),
  t("next.moving", "train", true, () => "moving to next round"),
  t("next.new-round", "train", true, () => "new round"),
  t("next.heading", "train", true, () => "heading into next round"),
  t("next.starting", "val", true, () => "starting next round"),
  t("next.on-to", "test", true, () => "on to the next round"),
];

// ---- Text with nothing to label (rule 21, deferred table) ----

type DistractorF = (ctx: { unit: string; component: string; item: string }) => string;
export const DISTRACTOR: Template<DistractorF>[] = [
  t("x.roll", "train", true, () => "should I roll?"),
  t("x.what-play", "train", true, () => "what do I play"),
  t("x.going", "train", true, () => "going 8 soon"),
  t("x.contested", "train", true, (c) => `2 people on ${c.unit}`),
  t("x.if-hit", "train", true, (c) => `if I hit a ${c.component}`),
  t("x.relative-gold", "train", true, () => "+10 gold"),
  // Questions that name holdings: nothing inside a question is labeled (rule 21).
  t("x.what-build", "train", true, (c) => `what should I build with ${c.component}?`),
  t("x.can-make", "train", true, (c) => `can I make ${c.item}`),
  t("x.what-carry", "train", true, (c) => `who should hold ${c.item}`),
  t("x.how-play", "train", true, (c) => `how do I play ${c.unit}`),
  t("x.is-good", "train", true, (c) => `is ${c.unit} good this patch?`),
  t("x.which", "train", true, (c) => `which item for ${c.unit}`),
  // Plans and wishes (rule 21).
  t("x.rolling-at", "train", true, () => "rolling at 4-1"),
  t("x.planning", "train", true, () => "planning to go 8 next"),
  t("x.hoping", "train", true, (c) => `hoping to hit ${c.unit}`),
  t("x.need", "train", true, (c) => `need ${withArticle(c.component)}`),
  t("x.want", "train", true, (c) => `want to slam ${c.item} soon`),
  // Deferred things: streaks, xp, bench units, opponents, flow flags, loose undo.
  t("x.streak", "train", true, () => "on a 4 win streak"),
  t("x.loss-streak", "train", true, () => "3 loss streak"),
  t("x.xp", "train", true, () => "6 xp to next level"),
  t("x.bench", "train", true, (c) => `${c.unit} on bench`),
  t("x.someone-on", "train", true, (c) => `someone else is on ${c.unit}`),
  t("x.no-augment-yet", "train", true, () => "no augment yet"),
  t("x.scratch", "train", true, () => "scratch that"),
  t("x.undo-thing", "train", true, (c) => `undo the ${c.component}`),
  t("x.rolled-times", "train", true, () => "rolled 3 times"),
  t("x.xp-twice", "train", true, () => "bought xp twice"),
  t("x.worth-it", "val", true, (c) => `is ${c.item} worth it?`),
  t("x.everyone-on", "val", true, (c) => `everyone is on ${c.unit}`),
  t("x.might-go", "val", true, () => "might go 9 later"),
  t("x.statement-question", "train", true, () => "what should I do now?"),
  t("x.good", "test", true, () => "is this good?"),
  t("x.fast9", "test", true, () => "thinking fast 9"),
  t("x.unit-contested", "test", true, (c) => `${c.unit} is contested`),
  t("x.should-slam", "test", true, (c) => `should I slam ${c.item}?`),
  t("x.should-level", "test", true, () => "should I level?"),
];

// ---- Glue ----

export const OPENER: Template<string>[] = [
  t("open.ok", "train", true, "ok "),
  t("open.so", "train", true, "so "),
  t("open.alright", "train", true, "alright "),
  t("open.yo", "train", true, "yo "),
  t("open.um", "train", true, "um "),
  t("open.okay", "train", true, "okay "),
  t("open.status", "train", true, "status: "),
  t("open.btw", "train", true, "btw "),
  t("open.hmm", "val", true, "hmm "),
  t("open.well", "val", true, "well "),
  t("open.hey", "test", true, "hey "),
  t("open.uh", "test", true, "uh "),
  t("open.update", "test", true, "update: "),
];

export const CLOSER: Template<string>[] = [
  t("close.rn", "train", true, " rn"),
  t("close.lol", "train", true, " lol"),
  t("close.lmao", "train", true, " lmao"),
  t("close.i-think", "train", true, " i think"),
  t("close.right-now", "train", true, " right now"),
  t("close.currently", "train", true, " currently"),
  t("close.fr", "val", true, " fr"),
  t("close.ngl", "val", true, " ngl"),
  t("close.atm", "test", true, " atm"),
  t("close.tbh", "test", true, " tbh"),
];

/** Between clauses. */
export const CLAUSE_JOIN: Template<string>[] = [
  t("join.comma", "train", false, ", ", 3),
  t("join.and", "train", true, " and "),
  t("join.also", "train", true, " also "),
  t("join.comma-also", "train", true, ", also "),
  t("join.dash", "train", false, " - "),
  t("join.comma-and", "train", true, ", and "),
  t("join.and-also", "val", true, " and also "),
  t("join.and-then", "val", true, " and then "),
  t("join.comma-then", "val", true, ", then "),
  t("join.semicolon", "test", false, "; ", 2),
  t("join.plus", "test", true, " plus "),
  t("join.period", "test", false, ". "),
];

/**
 * Between names in one list. A bare space is only used between one-word names, and never next to
 * a number (it would read as stars or a count).
 */
export const LIST_JOIN: Template<string>[] = [
  t("list.comma", "train", false, ", ", 3),
  t("list.space", "train", false, " ", 1.5),
  t("list.and", "train", true, " and "),
  t("list.tight-comma", "train", false, ","),
  t("list.comma-and", "train", true, ", and "),
  t("list.as-well-as", "val", true, " as well as "),
  t("list.along-with", "val", true, " along with "),
  t("list.amp", "test", false, " & ", 2),
  t("list.slash", "test", false, " / "),
];

// ---- Quick-bar lines (rules 22-25) ----

export const Q_LEVEL: Template<Num>[] = [
  t("q.level.l", "train", false, (n) => `l${n}`),
  t("q.level.lvl", "train", false, (n) => `lvl${n}`),
  t("q.level.lv", "test", false, (n) => `lv${n}`),
];
/** `bare` is the only gold form that isn't quick-bar-only. */
export const Q_GOLD: Template<Num>[] = [
  t("q.gold.bare", "both", false, (n) => `${n}`),
  t("q.gold.g", "train", false, (n) => `g${n}`),
  t("q.gold.suffix", "test", false, (n) => `${n}g`),
];
export const Q_HP: Template<Num>[] = [
  t("q.hp.h", "train", false, (n) => `h${n}`),
  t("q.hp.hp", "test", false, (n) => `hp${n}`),
  t("q.hp.suffix", "test", false, (n) => `${n}hp`),
];
export const Q_NEXT: Template<string>[] = [t("q.next.n", "train", false, "n"), t("q.next.next", "test", false, "next")];
export const Q_UNDO: Template<string>[] = [t("q.undo.u", "train", false, "u"), t("q.undo.undo", "test", false, "undo")];

// ---- Data v2: coverage gaps listed before any fine-tune result (docs/ml-error-analysis.md proposal 3) ----

/** A sale with its price: remove the units, goldChange +N (rule 16b). */
type SaleF = (units: string, n: number) => string;
export const SALE: Template<SaleF>[] = [
  t("sale.for", "train", true, (u, n) => `sold ${u} for ${n}`),
  t("sale.for-gold", "train", true, (u, n) => `sold ${u} for ${n} gold`),
  t("sale.for-g", "train", true, (u, n) => `sold ${u} for ${n}g`),
  t("sale.got-for", "train", true, (u, n) => `got ${n} gold for selling ${u}`),
  t("sale.cashed", "val", true, (u, n) => `cashed out ${u} for ${n}`),
  t("sale.sold-off", "test", true, (u, n) => `sold off ${u} for ${n} gold`),
  t("sale.dumped", "test", true, (u, n) => `dumped ${u} for ${n}`),
];

/** Gold in from a source that isn't a tracked unit: goldChange +N only (rule 16b, A28e). */
export const GOLD_GAIN: Template<Num>[] = [
  t("gain.bench", "train", true, (n) => `sold my bench for ${n}`),
  t("gain.bench-gold", "train", true, (n) => `sold bench for ${n} gold`),
  t("gain.orb", "train", true, (n) => `${n} gold from an orb`),
  t("gain.got-orb", "train", true, (n) => `got ${n} gold from an orb`),
  t("gain.orb-gave", "train", true, (n) => `orb gave me ${n} gold`),
  t("gain.val-bench", "val", true, (n) => `sold my whole bench for ${n}`),
  t("gain.val-orb", "val", true, (n) => `${n} gold out of an orb`),
  t("gain.test-bench", "test", true, (n) => `cleared my bench for ${n} gold`),
  t("gain.test-orb", "test", true, (n) => `orb dropped ${n} gold`),
];

/** Gold spent: goldChange −N (rule 16b, A28c). */
export const GOLD_SPEND: Template<Num>[] = [
  t("spend.rolled", "train", true, (n) => `rolled ${n}`),
  t("spend.rolled-gold", "train", true, (n) => `rolled ${n} gold`),
  t("spend.spent-rolling", "train", true, (n) => `spent ${n} rolling`),
  t("spend.on-rolls", "train", true, (n) => `spent ${n} on rolls`),
  t("spend.on-xp", "train", true, (n) => `spent ${n} on xp`),
  t("spend.xp-for", "train", true, (n) => `bought xp for ${n}`),
  t("spend.present", "train", true, (n) => `spend ${n} in rolls`),
  t("spend.rolled-away", "train", true, (n) => `rolled away ${n} gold`),
  t("spend.val-rerolled", "val", true, (n) => `rerolled ${n}`),
  t("spend.val-into-xp", "val", true, (n) => `put ${n} into xp`),
  t("spend.test-burned", "test", true, (n) => `burned ${n} on rerolls`),
  t("spend.test-levels", "test", true, (n) => `used ${n} gold on levels`),
];

/** A unit bought with its price: add the unit, goldChange −N (rule 16b). */
export const BUY_FOR: Template<SaleF>[] = [
  t("buy.for", "train", true, (u, n) => `bought ${u} for ${n}`),
  t("buy.for-gold", "train", true, (u, n) => `bought ${u} for ${n} gold`),
  t("buy.val-paid", "val", true, (u, n) => `paid ${n} for ${u}`),
  t("buy.test-picked-up", "test", true, (u, n) => `picked up ${u} for ${n} gold`),
];

/** Buying xp up to a level: goldChange −N and the level (rules 15, 16b). */
type XpLevelF = (n: number, level: number) => string;
export const XP_LEVEL: Template<XpLevelF>[] = [
  t("xp-level.level-to", "train", true, (n, l) => `spent ${n} on xp to level to ${l}`),
  t("xp-level.go", "train", true, (n, l) => `spent ${n} on xp to go ${l}`),
  t("xp-level.bought", "train", true, (n, l) => `bought ${n} gold of xp to go ${l}`),
  t("xp-level.val", "val", true, (n, l) => `put ${n} into xp to go ${l}`),
  t("xp-level.test-levelled", "test", true, (n, l) => `used ${n} gold to level up to ${l}`),
];

/** Rolling down to a total: the total wins, the change is left out (rule 16b, A28d). */
export const ROLL_TO: Template<Num>[] = [
  t("roll-to.down", "train", true, (n) => `rolled down to ${n}`),
  t("roll-to.slow", "train", true, (n) => `slow rolled to ${n}`),
  t("roll-to.gold", "train", true, (n) => `rolled to ${n} gold`),
  t("roll-to.val", "val", true, (n) => `rolled until ${n}`),
  t("roll-to.test-left", "test", true, (n) => `rolled and have ${n} gold left`),
  t("roll-to.test-down", "test", true, (n) => `rolled it down to ${n}`),
];

/** HP lost (N > 0 → −N) or healed (+N) (rule 17b). */
type HpChangeF = { render: (n: number) => string; sign: -1 | 1 };
export const HP_CHANGE: Template<HpChangeF>[] = [
  t("hpc.lost", "train", true, { render: (n) => `lost ${n} hp`, sign: -1 }),
  t("hpc.lost-round", "train", true, { render: (n) => `lost ${n} hp last round`, sign: -1 }),
  t("hpc.damage", "train", true, { render: (n) => `took ${n} damage`, sign: -1 }),
  t("hpc.dropped", "train", true, { render: (n) => `dropped ${n} hp`, sign: -1 }),
  t("hpc.healed", "train", true, { render: (n) => `healed ${n} hp`, sign: 1 }),
  t("hpc.healed-for", "train", true, { render: (n) => `healed for ${n}`, sign: 1 }),
  t("hpc.val-hit-for", "val", true, { render: (n) => `got hit for ${n}`, sign: -1 }),
  t("hpc.val-down", "val", true, { render: (n) => `down ${n} hp`, sign: -1 }),
  t("hpc.test-lost-health", "test", true, { render: (n) => `lost ${n} health`, sign: -1 }),
  t("hpc.test-gained", "test", true, { render: (n) => `gained ${n} hp back`, sign: 1 }),
];

/** "new game" → newGame, alone (rule 26). */
export const NEW_GAME: Template<string>[] = [
  t("new.plain", "train", true, "new game"),
  t("new.starting", "train", true, "starting a new game"),
  t("new.ok", "train", true, "ok new game"),
  t("new.time", "train", true, "new game time"),
  t("new.val", "val", true, "new game starting"),
  t("new.test-lets", "test", true, "new game lets go"),
  t("new.test-another", "test", true, "another new game"),
];

/** Undo of the last entry or round, or "undo" after an explanation → {undo: true} (rule 25). */
export const UNDO_ENTRY: Template<string>[] = [
  t("undo.last-entry", "train", true, "undo the last entry"),
  t("undo.my-last", "train", true, "undo my last entry"),
  t("undo.last", "train", true, "undo last entry"),
  t("undo.round", "train", true, "undo to the last round"),
  t("undo.last-round", "train", true, "undo the last round"),
  t("undo.typed-wrong", "train", true, "typed that wrong, undo"),
  t("undo.wrong-numbers", "train", true, "wrong numbers. undo"),
  t("undo.messed", "train", true, "messed that up, u"),
  t("undo.val-previous", "val", true, "undo previous entry"),
  t("undo.val-back", "val", true, "oops wrong one, undo"),
  t("undo.test-that-entry", "test", true, "undo that last entry"),
  t("undo.test-mistyped", "test", true, "mistyped that, undo"),
];

/** "at N" alone: not level, HP or gold (rule 15, A21). */
export const AT_NUMBER: Template<Num>[] = [
  t("at-n.im-at", "train", true, (n) => `I'm at ${n}`),
  t("at-n.currently", "train", true, (n) => `currently at ${n}`),
  t("at-n.val", "val", true, (n) => `sitting at ${n}`),
  t("at-n.test", "test", true, (n) => `I'm sitting at ${n} right now`),
];

/** Stage forms the contract leaves out ("3.2", "stage 3" alone, out of range) (rule 18). */
export const BAD_STAGE: Template<(s: number, r: number) => string>[] = [
  t("bad-stage.dot", "train", false, (s, r) => `${s}.${r}`),
  t("bad-stage.alone", "train", true, (s) => `stage ${s}`),
  t("bad-stage.val", "val", true, (s, r) => `stage ${s}.${r}`),
  t("bad-stage.test", "test", true, (s) => `on stage ${s}`),
];

// ---- Data v2: the contract audit (docs/ml-plan.md, 2026-12-20) ----

/** Where something came from (rule 14b). Never labeled; "krugs" resolves to a unit but is still a source. */
export const SOURCES_TRAIN = ["carousel", "the carousel", "an orb", "a blue orb", "a gold orb", "krugs", "wolves", "minions"];
export const SOURCES_VAL = ["a loot orb", "raptors"];
export const SOURCES_TEST = ["a rainbow orb", "a purple orb"];

/** An item or component from a source: add it, the source isn't labeled (rule 14b). */
type SourceF = (thing: string, source: string) => string;
export const FROM_SOURCE: Template<SourceF>[] = [
  t("src.got-from", "train", true, (x, s) => `got ${x} from ${s}`),
  t("src.got-off", "train", true, (x, s) => `got ${x} off ${s}`),
  t("src.took-from", "train", true, (x, s) => `took ${x} from ${s}`),
  t("src.val-pulled", "val", true, (x, s) => `pulled ${x} from ${s}`),
  t("src.test-came-from", "test", true, (x, s) => `${x} came from ${s}`),
  t("src.test-picked", "test", true, (x, s) => `picked ${x} out of ${s}`),
];

/** A unit from a carousel or orb goes to the bench: nothing labeled (rule 14b). */
export const UNIT_FROM_SOURCE: Template<SourceF>[] = [
  t("src-unit.got", "train", true, (u, s) => `got ${u} from ${s}`),
  t("src-unit.took", "train", true, (u, s) => `took ${u} off ${s}`),
  t("src-unit.val", "val", true, (u, s) => `${u} dropped from ${s}`),
  t("src-unit.test", "test", true, (u, s) => `${s} gave me ${u}`),
];

/** A unit carrying an item from a carousel: only the item is added (rule 14b). */
type CarriedF = (unit: string, item: string) => string;
export const CAROUSEL_CARRY: Template<CarriedF>[] = [
  t("carry.with", "train", true, (u, i) => `got ${u} with ${i} from carousel`),
  t("carry.holding", "train", true, (u, i) => `took ${u} with ${i} on it off carousel`),
  t("carry.val", "val", true, (u, i) => `carousel ${u} with ${i}`),
  t("carry.test", "test", true, (u, i) => `grabbed ${u} holding ${i} on carousel`),
];

/** An augment named as the source: add the thing, set the augment (with `at` if linked) (rule 14b). */
type AugSourceF = { render: (thing: string, augment: string, selection: string | null) => string; linked: boolean };
export const FROM_AUGMENT: Template<AugSourceF>[] = [
  t("aug-src.from-my", "train", true, { render: (x, a) => `got ${x} from my ${a}`, linked: false }),
  t("aug-src.from", "train", true, { render: (x, a) => `got ${x} from ${a}`, linked: false }),
  t("aug-src.from-on", "train", true, { render: (x, a, s) => `got ${x} from my ${a} on ${s}`, linked: true }),
  t("aug-src.val", "val", true, { render: (x, a) => `${a} gave me ${x}`, linked: false }),
  t("aug-src.test", "test", true, { render: (x, a) => `${x} came from ${a}`, linked: false }),
  t("aug-src.test-at", "test", true, { render: (x, a, s) => `${a} at ${s} gave me ${x}`, linked: true }),
];

/** A stage linked to something that isn't an augment: it's the stage, labeled (rule 19, player's call 2026-12-23). */
export const AT_NON_AUGMENT: Template<SourceF>[] = [
  t("at-item.got-at", "train", true, (x, s) => `got ${x} at ${s}`),
  t("at-item.hit-on", "train", true, (x, s) => `hit ${x} on ${s}`),
  t("at-item.val", "val", true, (x, s) => `found ${x} at ${s}`),
  t("at-item.test", "test", true, (x, s) => `picked up ${x} on ${s}`),
];

/** An item slammed onto a unit: craft the item; the holder is labeled only with a star level (rule 14). */
type HolderF = (item: string, unit: string) => string;
export const HOLDER: Template<HolderF>[] = [
  t("holder.slammed-on", "train", true, (i, u) => `slammed ${i} on ${u}`),
  t("holder.made-for", "train", true, (i, u) => `made ${i} for ${u}`),
  t("holder.built-on", "train", true, (i, u) => `built ${i} on ${u}`),
  t("holder.val", "val", true, (i, u) => `put together ${i} for ${u}`),
  t("holder.test-gave", "test", true, (i, u) => `slammed ${i} onto ${u}`),
  t("holder.test-crafted", "test", true, (i, u) => `crafted ${i} for ${u}`),
];

/** Reforging, or an augment changing an item: remove one, add the other (rule 11). */
type SwapF = (from: string, to: string) => string;
export const REFORGE: Template<SwapF>[] = [
  t("reforge.into", "train", true, (a, b) => `reforged ${a} into ${b}`),
  t("reforge.my-into", "train", true, (a, b) => `reforged my ${a} into ${b}`),
  t("reforge.to", "train", true, (a, b) => `reforged ${a} to ${b}`),
  t("reforge.got-reforged", "train", true, (a, b) => `${a} got reforged into ${b}`),
  t("reforge.val", "val", true, (a, b) => `reforged ${a} for ${b}`),
  t("reforge.test-and-got", "test", true, (a, b) => `reforged ${a} and got ${b}`),
  t("reforge.test-swapped", "test", true, (a, b) => `reforged ${a}, got ${b}`),
];
type AugSwapF = (augment: string, from: string, to: string) => string;
export const AUGMENT_SWAP: Template<AugSwapF>[] = [
  t("aug-swap.turned", "train", true, (a, x, y) => `${a} turned my ${x} into ${y}`),
  t("aug-swap.changed", "train", true, (a, x, y) => `${a} changed my ${x} into ${y}`),
  t("aug-swap.val", "val", true, (a, x, y) => `my ${x} became ${y} from ${a}`),
  t("aug-swap.test", "test", true, (a, x, y) => `${a} swapped my ${x} for ${y}`),
];

/** "don't have X because I made Y": craft Y only, the craft used X (rule 11). */
export const USED_UP: Template<SwapF>[] = [
  t("used-up.because", "train", true, (x, y) => `don't have ${x} anymore because I made ${y}`),
  t("used-up.since", "train", true, (x, y) => `no ${x} since I built ${y}`),
  t("used-up.val", "val", true, (x, y) => `${x} went into ${y}`),
  t("used-up.test", "test", true, (x, y) => `used my ${x} to build ${y}`),
];

/** A "next round" inside a story: not labeled (rule 25). */
export const STORY_NEXT: Template<string>[] = [
  t("story.forgot", "train", true, "forgot to put my gold in before next round"),
  t("story.didnt", "train", true, "didn't update anything before the next round started"),
  t("story.val", "val", true, "missed entering stuff before next round"),
  t("story.test", "test", true, "never logged my items before the next round"),
];
