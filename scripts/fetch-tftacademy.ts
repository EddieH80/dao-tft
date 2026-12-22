/**
 * Pulls the comps on TFT Academy's tier list and writes them, converted to our
 * comp format, to src/data/comps-tftacademy.json. Guide ids are matched to the
 * snapshot's ids ignoring case (TFT Academy writes `DA_19_AimHigh`, the Set 19
 * snapshot from tactics.tools `da_19_aimhigh`). Units, items and augments the
 * snapshot does not know are dropped, so run `npm run fetch-data` first after a
 * patch. Comps already covered by a hand-written comp in src/data/comps are
 * skipped (see COVERED), but their artifacts and emblems are kept in
 * `curatedKeyItems` and merged into the hand-written comp.
 *
 * Augment picks live in the hand-edited src/data/comp-augments.json. Each
 * converted comp also gets TFT Academy's picks in `academyAugments`, which the
 * app uses until the comp has its own entry there, so a comp new to the tier
 * list works right away. This script lists the augments TFT Academy recommends
 * that the file does not have yet, and the entries for comps that have left
 * the tier list, so the file can be tidied by hand.
 *
 * Usage: npm run fetch-comps
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MAX_COMP_AUGMENTS, type Comp, type CompAugments, type Snapshot } from "../src/data/schema";
import { writeData } from "./write-data";

const PAGE = "https://tftacademy.com/tierlist/comps";
// SvelteKit serves the page's load data here; the flags ask for every node. It carries the patch.
const DATA = `${PAGE}/__data.json?x-sveltekit-invalidated=1111`;
/** The guides, which the page fetches while rendering (since Set 19; __data.json no longer has them). */
const guidesUrl = (set: number) => `https://tftacademy.com/api/tierlist/comps?set=${set}`;

/**
 * TFT Academy titles that a hand-written comp in src/data/comps already covers, and which one.
 * Empty since the move to Set 19: the Set 18 comps were removed. Add a title here when you write
 * its comp by hand.
 */
const COVERED: Record<string, string> = {};

/** Guides past this display index are archived and not shown on the tier list. */
const ARCHIVED_FROM = 1000;
/** Board hexes 0-13 are the two front rows. */
const BACK_ROW_FROM = 14;
const MAX_TARGET_ITEMS = 14;
/** A back-row unit holding this many items counts as a second carry. */
const CARRY_ITEMS = 3;

interface GuideUnit {
  apiName: string;
  items: string[];
  boardIndex?: number;
}
interface Guide {
  maxCap: GuideUnit[];
  title: string;
  tier: string;
  style: string;
  isPublic: boolean;
  displayIndex: number;
  mainChampion: { apiName: string } | null;
  finalComp: GuideUnit[];
  earlyComp: GuideUnit[];
  /** One unit per alternate build (the API, since Set 19), or groups of them (the old page data). */
  altBuilds: (GuideUnit | GuideUnit[])[];
  augments: { apiName: string; disabled: boolean }[];
  augmentsTip: string;
  tips: { stage: string; tip: string }[];
}

/** Rebuilds a value serialised by SvelteKit's `devalue`: a flat array where objects point at indices. */
function unflatten(values: unknown[]): unknown {
  const hydrate = (i: number): unknown => {
    if (i < 0) return undefined; // devalue's sentinels for undefined, NaN and friends
    const v = values[i];
    if (Array.isArray(v)) {
      if (typeof v[0] === "string") return v[1]; // Date, Set and the like; only Dates appear here
      return v.map((x) => hydrate(x as number));
    }
    if (v && typeof v === "object") {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, hydrate(x as number)]));
    }
    return v;
  };
  return hydrate(0);
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/'/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const firstSentence = (s: string) => (s.match(/^.*?[.!?](\s|$)/)?.[0] ?? s).trim();

const PLAY_WHEN: Record<string, string> = {
  "1-Cost Reroll": "You find early copies of {carry} and can slow roll at level 5 or 6",
  "2-Cost Reroll": "You find early copies of {carry} and can slow roll at level 6",
  "3-Cost Reroll": "You find early copies of {carry} and can slow roll at level 7",
  "4-Cost Fast 8": "You can reach level 8 on time with enough gold to roll for {carry}",
  "Fast 9": "You have the economy to reach level 9 and find {carry}",
};

/** TFT Academy's guide styles, as our comp styles. */
const STYLES: Record<string, Comp["style"]> = {
  "1-Cost Reroll": "reroll-1",
  "2-Cost Reroll": "reroll-2",
  "3-Cost Reroll": "reroll-3",
  "4-Cost Fast 8": "fast-8",
  "Fast 9": "fast-9",
  // Losing early is how the comp saves gold, not a plan of its own: it still rolls at level 8.
  "Lose Streak": "fast-8",
};

/** A new style must be mapped by hand rather than guessed, since it decides which economies can play the comp. */
function compStyle(guide: Guide): Comp["style"] {
  const style = STYLES[guide.style?.trim()];
  if (!style) throw new Error(`Unknown TFT Academy style "${guide.style}" on "${guide.title}"; add it to STYLES`);
  return style;
}

/** Artifacts and emblems the guide builds anywhere: final board, alternate builds or level 10 cap. */
function keyItems(guide: Guide, snapshot: Snapshot): Comp["keyItems"] {
  const units = new Set(snapshot.units.map((u) => u.id));
  const special = new Set([
    ...snapshot.uncraftables.map((u) => u.id),
    ...snapshot.items.filter((i) => i.kind === "emblem").map((i) => i.id),
  ]);
  const found: Comp["keyItems"] = [];
  for (const u of [...guide.finalComp, ...guide.maxCap, ...guide.altBuilds.flat()]) {
    if (!units.has(u.apiName)) continue;
    for (const item of u.items) {
      if (special.has(item) && !found.some((k) => k.item === item)) found.push({ item, unit: u.apiName });
    }
  }
  return found;
}

/** Comp augments are hand-edited in src/data/comp-augments.json, not converted. */
type ConvertedComp = Omit<Comp, "augmentModifiers">;

function convert(guide: Guide, snapshot: Snapshot): ConvertedComp {
  const units = new Map(snapshot.units.map((u) => [u.id, u]));
  const items = new Map(snapshot.items.map((i) => [i.id, i]));
  const name = (id: string) => units.get(id)!.name;

  // Summons such as Elderwood's trees are not shop units.
  const board = guide.finalComp.filter((u) => units.has(u.apiName));
  const endBoard = [...new Set(board.map((u) => u.apiName))];
  const mostItems = [...board].sort((a, b) => b.items.length - a.items.length)[0].apiName;
  const main = guide.mainChampion && endBoard.includes(guide.mainChampion.apiName) ? guide.mainChampion.apiName : mostItems;

  const isBack = (u: GuideUnit) => (u.boardIndex ?? BACK_ROW_FROM) >= BACK_ROW_FROM;
  const carries = [
    ...new Set([main, ...board.filter((u) => u.apiName !== main && isBack(u) && u.items.length >= CARRY_ITEMS).map((u) => u.apiName)]),
  ];
  const frontline = [...new Set(board.filter((u) => !isBack(u) && !carries.includes(u.apiName)).map((u) => u.apiName))];

  // The main carry's build is core; everyone else's, and alternate carry builds, flex.
  const targetItems: Comp["targetItems"] = [];
  const addItem = (item: string, unit: string, weight: number) => {
    if (!items.has(item) || targetItems.some((t) => t.item === item && t.unit === unit)) return;
    targetItems.push({ item, unit, weight });
  };
  board.filter((u) => u.apiName === main).forEach((u) => u.items.forEach((i) => addItem(i, main, 3)));
  board.filter((u) => u.apiName !== main).forEach((u) => u.items.forEach((i) => addItem(i, u.apiName, 2)));
  guide.altBuilds
    .flat()
    .filter((u) => endBoard.includes(u.apiName))
    .forEach((u) => u.items.forEach((i) => addItem(i, u.apiName, 1)));

  const names = carries.map(name);
  const carryNames = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  const tank = board.find((u) => !isBack(u) && !carries.includes(u.apiName) && u.items.length >= 2);
  const situational = guide.tier === "X";
  const mainBuild = targetItems.filter((t) => t.unit === main && items.get(t.item)!.kind === "item");

  const playWhen = [(PLAY_WHEN[guide.style] ?? "Your board and items point toward {carry}").replace("{carry}", name(main))];
  if (mainBuild.length) playWhen.push(`You have components for ${items.get(mainBuild[0].item)!.name}`);
  if (situational && guide.augmentsTip) playWhen.push(`Situational: ${firstSentence(guide.augmentsTip)}`);

  const opener = guide.earlyComp.map((u) => u.apiName).filter((id) => units.has(id));
  const stage2 = guide.tips.find((t) => t.stage === "Stage 2")?.tip;

  return {
    slug: slugify(guide.title),
    name: guide.title.trim(),
    tier: situational ? "C" : (guide.tier as Comp["tier"]),
    style: compStyle(guide),
    summary:
      `${guide.style ? `A ${guide.style} comp` : "A comp"} carried by ${carryNames}` +
      (tank ? `, with ${name(tank.apiName)} tanking.` : "."),
    playWhen,
    carries,
    frontline,
    endBoard,
    targetItems: targetItems.slice(0, MAX_TARGET_ITEMS),
    opener: { units: opener.length ? opener : [main], note: stage2 ? firstSentence(stage2) : "" },
    slams: [],
    stages: guide.tips.filter((t) => t.tip.trim()).map((t) => ({ stage: t.stage, tip: t.tip.trim() })),
    frontlineAlternatives: [],
    keyItems: keyItems(guide, snapshot),
    academyAugments: academyAugments(guide, snapshot),
  };
}

/** The augments the guide recommends that the snapshot knows, in its order. */
function academyAugments(guide: Guide, snapshot: Snapshot): string[] {
  const known = new Set(snapshot.augments.map((a) => a.id));
  const ids = guide.augments.filter((a) => !a.disabled && known.has(a.apiName)).map((a) => a.apiName);
  return [...new Set(ids)].slice(0, MAX_COMP_AUGMENTS);
}

/** Rewrites a guide's unit, item and augment ids to the snapshot's spelling, ignoring case. Unknown ids are kept. */
function toSnapshotIds(guide: Guide, snapshot: Snapshot): Guide {
  const ids = new Map<string, string>();
  for (const list of [snapshot.components, snapshot.items, snapshot.uncraftables, snapshot.units, snapshot.augments]) {
    for (const { id } of list) ids.set(id.toLowerCase(), id);
  }
  const fix = (id: string) => ids.get(id.toLowerCase()) ?? id;
  const unit = (u: GuideUnit): GuideUnit => ({ ...u, apiName: fix(u.apiName), items: u.items.map(fix) });
  // Rakan fills one slot but puts two extra copies of himself on the board, and guides list all three
  // (Set 19's Sona Max Cap). Dao TFT treats every unit as one slot, so only a unit's first entry counts.
  const board = (list: GuideUnit[]) =>
    list.map(unit).filter((u, i, all) => all.findIndex((v) => v.apiName === u.apiName) === i);
  return {
    ...guide,
    mainChampion: guide.mainChampion && { apiName: fix(guide.mainChampion.apiName) },
    finalComp: board(guide.finalComp),
    earlyComp: board(guide.earlyComp),
    maxCap: board(guide.maxCap),
    altBuilds: guide.altBuilds.map((b) => (Array.isArray(b) ? b.map(unit) : unit(b))),
    augments: guide.augments.map((a) => ({ ...a, apiName: fix(a.apiName) })),
  };
}

async function main() {
  const headers = { "User-Agent": "Mozilla/5.0 (dao-tft data refresh)" };
  const snapshot = JSON.parse(readFileSync(resolve(__dirname, "../src/data/snapshot.json"), "utf8")) as Snapshot;
  const [pageRes, guidesRes] = await Promise.all([fetch(DATA, { headers }), fetch(guidesUrl(snapshot.set), { headers })]);
  if (!pageRes.ok) throw new Error(`TFT Academy returned ${pageRes.status}`);
  if (!guidesRes.ok) throw new Error(`TFT Academy's guides returned ${guidesRes.status}`);
  const body = (await pageRes.json()) as { nodes: ({ type: string; data?: unknown[] } | null)[] };

  let patch = "";
  for (const node of body.nodes) {
    if (node?.type !== "data" || !node.data) continue;
    patch ||= (unflatten(node.data) as { patch?: string }).patch ?? "";
  }
  if (!patch.startsWith(`${snapshot.set}.`)) throw new Error(`TFT Academy is on patch "${patch}", not Set ${snapshot.set}`);
  const guides = ((await guidesRes.json()) as { guides?: Guide[] }).guides?.map((g) => toSnapshotIds(g, snapshot));
  if (!guides?.length) throw new Error("No guides found; TFT Academy's page format may have changed");

  const live = guides
    .filter((g) => g.isPublic && g.displayIndex < ARCHIVED_FROM && g.finalComp.length)
    .sort((a, b) => a.displayIndex - b.displayIndex);
  const comps = live.filter((g) => !COVERED[g.title.trim()]).map((g) => convert(g, snapshot));
  // Hand-written comps keep their own data but pick up the guide's artifacts and emblems.
  const curatedKeyItems = Object.fromEntries(
    live.filter((g) => COVERED[g.title.trim()]).map((g) => [COVERED[g.title.trim()], keyItems(g, snapshot)]),
  );

  const out = resolve(__dirname, "../src/data/comps-tftacademy.json");
  const file = { source: PAGE, patch, fetchedAt: new Date().toISOString().slice(0, 10), comps, curatedKeyItems };
  writeData(out, file);
  console.log(`Wrote ${out}: ${comps.length} comps (${live.length - comps.length} already hand-written)`);

  reportMissingAugments(live, snapshot, patch);
}

/** Lists TFT Academy's recommended augments that src/data/comp-augments.json does not have yet. */
function reportMissingAugments(live: Guide[], snapshot: Snapshot, patch: string) {
  const path = resolve(__dirname, "../src/data/comp-augments.json");
  const listed = (JSON.parse(readFileSync(path, "utf8")) as CompAugments).comps;
  const names = new Map(snapshot.augments.map((a) => [a.id, a.name]));
  const lines: string[] = [];
  for (const guide of live) {
    const slug = COVERED[guide.title.trim()] ?? slugify(guide.title);
    const have = new Set((listed[slug] ?? []).map((e) => e.augment));
    const missing = guide.augments.filter((a) => !a.disabled && names.has(a.apiName) && !have.has(a.apiName));
    if (!listed[slug]) lines.push(`  ${slug}: not in the file yet, so it uses TFT Academy's picks`);
    if (missing.length) lines.push(`  ${slug}: ${missing.map((a) => `${a.apiName} (${names.get(a.apiName)})`).join(", ")}`);
  }
  if (!lines.length) console.log(`comp-augments.json has every augment TFT Academy recommends for ${patch}.`);
  else {
    console.log(`TFT Academy (${patch}) recommends augments comp-augments.json does not list. Add them by hand:`);
    console.log(lines.join("\n"));
  }

  const handWritten = readdirSync(resolve(__dirname, "../src/data/comps")).map((f) => f.replace(/\.json$/, ""));
  const current = new Set([...handWritten, ...live.map((g) => slugify(g.title))]);
  const unused = Object.keys(listed).filter((slug) => !current.has(slug));
  if (unused.length) {
    console.log("comp-augments.json lists comps that are no longer on the tier list. Delete them, or keep them in case they return:");
    console.log(unused.map((slug) => `  ${slug}`).join("\n"));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
