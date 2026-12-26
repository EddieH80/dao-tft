/**
 * Builds a snapshot (src/data/schema.ts `Snapshot`) and the three augment pools from tactics.tools,
 * for a set Community Dragon doesn't have yet (Set 19 on 2026-12-22). Pure functions only;
 * scripts/fetch-tactics-set.ts does the fetching and writing.
 *
 * Sources, all public:
 * - `ap.tft.tools/static/s<set>/data.js`: units, traits, items (with recipes and tags) and augments
 *   (with tier and the selections that offer them), as one JSON object.
 * - `tactics.tools/info/units`: each unit's cost and traits, which data.js doesn't have.
 * - `tactics.tools/info/traits`: each trait's breakpoints, which data.js doesn't have either.
 *
 * Checked against known data on 2026-12-22: Set 19's recipes agree with Set 18's for all 39 items
 * the sets share; tiers (rank 1/2/3) agree with the hand-checked Set 18 pools; and an augment's
 * `picks` matches which of 2-1 / 3-2 / 4-2 the augments page shows as offered.
 */
import type {
  AugmentTier,
  Snapshot,
  SnapshotItem,
  SnapshotRadiant,
  SnapshotTrait,
  SnapshotUncraftable,
  SnapshotUnit,
} from "../src/data/schema";

export const TACTICS_PAGES = { units: "https://tactics.tools/info/units", traits: "https://tactics.tools/info/traits" };
export const dataUrl = (set: number) => `https://ap.tft.tools/static/s${set}/data.js`;
const ASSETS = "https://ap.tft.tools";
export const SELECTIONS = ["2-1", "3-2", "4-2"] as const;

export interface TacticsData {
  units: Record<string, { name: string }>;
  traits: Record<string, { name: string }>;
  items: Record<string, { id: number; name: string; from: number[]; tags: string[] }>;
  augments: Record<string, { name: string; rank: number; picks: boolean[] | null }>;
}

/** A unit card on the units page. */
export interface UnitCard {
  /** Lowercase, as in the card's link. */
  id: string;
  name: string;
  cost: number;
  traits: string[];
}

const COMPONENT_PREFIX = "DA_Component_";
const TIER_BY_RANK: Record<number, AugmentTier> = { 1: "silver", 2: "gold", 3: "prismatic" };

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();

/** The JSON object inside data.js (`window.dataNN = JSON.parse(\`…\`)`). */
export function parseDataJs(js: string): TacticsData {
  const m = /JSON\.parse\(`([\s\S]*)`\)/.exec(js);
  if (!m) throw new Error("data.js: no JSON.parse(`…`) payload; the format may have changed");
  const data = JSON.parse(m[1]) as TacticsData;
  for (const key of ["units", "traits", "items", "augments"] as const) {
    if (!data[key] || !Object.keys(data[key]).length) throw new Error(`data.js: "${key}" is missing or empty`);
  }
  return data;
}

/** Unit cards from the units page: cost and trait names per unit. */
export function parseUnitCards(html: string, set: number): UnitCard[] {
  const cards: UnitCard[] = [];
  // Each card is one link to the unit's page; its name, cost and trait icons are inside it.
  const re = new RegExp(`<a[^>]*href="/info/set-${set}0/units/(da_[a-z0-9_]+)"[^>]*>([\\s\\S]*?)</a>`, "g");
  for (const [, id, body] of html.matchAll(re)) {
    const head = /font-semibold[^>]*>([^<]+)<div[^>]*>(\d+)</.exec(body);
    if (!head) continue;
    const traits = [...body.matchAll(/<img alt="([^"]+?) \d+"/g)].map((t) => decode(t[1]));
    cards.push({ id, name: decode(head[1]), cost: Number(head[2]), traits });
  }
  return cards;
}

/** The tier markers in one trait card: unit counts ("(3) …"), or star-level totals ("(3★) …"). */
export interface TraitMarkers {
  counts: number[];
  /** The tiers are total star levels, not unit counts (Set 19's K/DA). */
  starLevels: boolean;
}

/**
 * Tier markers per trait id (lowercase) from the traits page, in the order shown. A count is
 * written "(3) …", sometimes without its "(" ("3) …", Set 19's Beach Pop). A tier repeated
 * immediately is counted once.
 */
export function parseTraitMarkers(html: string, set: number): Map<string, TraitMarkers> {
  const out = new Map<string, TraitMarkers>();
  const re = new RegExp(`href="/info/set-${set}0/traits/(da_[a-z0-9_]+)"`, "g");
  const starts = [...html.matchAll(re)].map((m) => ({ id: m[1], at: m.index! }));
  starts.forEach(({ id, at }, i) => {
    const card = html.slice(at, starts[i + 1]?.at ?? html.length);
    const stars = [...card.matchAll(/<span>\((\d+)&lt;img id=&quot;icon\.Star&quot;/g)].map((m) => Number(m[1]));
    // The page sometimes renders a tier twice in a row (Set 19's Heartsteel and Pentakill); keep one.
    const counts = [...card.matchAll(/<span>\(?(\d+)\) /g)].map((m) => Number(m[1])).filter((n, i, all) => n !== all[i - 1]);
    if (!out.has(id)) out.set(id, stars.length ? { counts: stars, starLevels: true } : { counts, starLevels: false });
  });
  return out;
}

export interface AugmentPool {
  stage: (typeof SELECTIONS)[number];
  augments: { id: string; tier: AugmentTier }[];
}

export interface BuildResult {
  snapshot: Snapshot;
  pools: AugmentPool[];
  /** What was left out, for the log. */
  dropped: { units: string[]; augments: string[] };
  /** Traits given no breakpoints, and why, for the log. */
  notes: string[];
}

/** Turns the three sources into a snapshot in the same shape scripts/fetch-cdragon.ts writes. */
export function buildSnapshot(
  data: TacticsData,
  cards: UnitCard[],
  markers: Map<string, TraitMarkers>,
  opts: { set: number; source: string; fetchedAt: string },
): BuildResult {
  const items = Object.entries(data.items);

  // Components, in tactics.tools' order; recipes refer to them by 1-based position.
  const componentEntries = items.filter(([, i]) => i.tags.includes("Component")).sort(([, a], [, b]) => a.id - b.id);
  const components = componentEntries.map(([key, i]) => {
    if (!key.startsWith(COMPONENT_PREFIX)) throw new Error(`Component "${key}" doesn't start with ${COMPONENT_PREFIX}`);
    return { id: key.slice(COMPONENT_PREFIX.length), name: i.name, icon: `${ASSETS}/img/items_s14/${key}.png` };
  });
  const componentAt = (n: number) => {
    const c = components[n - 1];
    if (!c) throw new Error(`Recipe refers to component ${n}; there are ${components.length}`);
    return c.id;
  };

  // Craftable items and emblems, plus Tactician's Cape/Crown/Shield (held like emblems, as in
  // fetch-cdragon.ts). Radiant items are listed apart, below; consumables aren't held items here.
  const crafted: SnapshotItem[] = items
    .filter(([, i]) => i.from.length === 2 && (i.tags.includes("Craftable") || i.tags.includes("CraftableEmblem") || i.tags.includes("Other")))
    .map(([key, i]) => ({
      id: key,
      // tactics.tools spells some as "Tacticians Crown".
      name: i.name.replace(/^Tacticians /, "Tactician's "),
      kind: i.tags.includes("Craftable") ? ("item" as const) : ("emblem" as const),
      components: i.from.map(componentAt).sort() as [string, string],
      icon: `${ASSETS}/img/items_s14/${key}.png`,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const uncraftables: SnapshotUncraftable[] = items
    .filter(([, i]) => i.from.length === 0 && (i.tags.includes("Artifact") || i.tags.includes("ElusiveEmblem")))
    .map(([key, i]) => ({
      id: key,
      name: i.name,
      kind: i.tags.includes("Artifact") ? ("artifact" as const) : ("emblem" as const),
      icon: `${ASSETS}/img/items_s14/${key}.png`,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Radiant items, each tied to the completed item it upgrades by name ("Radiant Infinity Edge"), ignoring
  // case ("Hand Of Justice" but "Radiant Hand of Justice"); the ids don't follow one pattern. One with no
  // completed item of that name (Radiant Lucky Item Chest) is left out.
  const itemByName = new Map(crafted.filter((c) => c.kind === "item").map((c) => [c.name.toLowerCase(), c.id]));
  const radiants: SnapshotRadiant[] = items
    .filter(([, i]) => i.from.length === 0 && i.tags.includes("Radiant"))
    .flatMap(([key, i]) => {
      const base = itemByName.get(i.name.replace(/^Radiant /, "").toLowerCase());
      return base ? [{ id: key, name: i.name, base, icon: `${ASSETS}/img/items_s14/${key}.png` }] : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  // Breakpoints only style the board's trait list (src/engine/traits.ts), so a trait whose unit
  // counts can't be read gets none, and is listed, rather than a guess.
  const notes: string[] = [];
  const holders = (name: string) => cards.filter((c) => c.traits.includes(name)).length;
  const traits: SnapshotTrait[] = Object.entries(data.traits)
    .map(([key, t]): SnapshotTrait => {
      const name = decode(t.name);
      const icon = `${ASSETS}/static/trait-icons/${key.toLowerCase()}_w.svg`;
      const m = markers.get(key.toLowerCase()) ?? { counts: [], starLevels: false };
      if (m.starLevels) return { id: key, name, icon, breakpoints: m.counts, countsStars: true };
      let breakpoints: number[] = m.counts;
      if (m.counts.some((n, i) => i > 0 && n <= m.counts[i - 1])) {
        notes.push(`${name}: tactics.tools lists unit counts out of order (${m.counts.join("/")}); no breakpoints`);
        breakpoints = [];
      } else if (!m.counts.length && holders(name) === 1) {
        breakpoints = [1]; // a one-unit trait, as Community Dragon lists it
      }
      return { id: key, name, icon, breakpoints };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const traitNames = new Set(traits.map((t) => t.name));
  const noted = new Set(notes.map((n) => n.slice(0, n.indexOf(":"))));

  // Units: names and ids from data.js, cost and traits from the cards. Every card is kept,
  // unlockables and Set 19's 7-costs included, so the board picker and quick bar know them all.
  const unitKey = new Map(Object.keys(data.units).map((k) => [k.toLowerCase(), k]));
  const dropped = { units: [] as string[], augments: [] as string[] };
  const shopUnits = cards.filter((c) => {
    if (c.cost >= 1) return true;
    dropped.units.push(`${c.name} (cost ${c.cost})`);
    return false;
  });
  // Two units with one name (Set 19's Akali, K/DA and True Damage) get the trait that tells them apart.
  const sameName = new Map<string, UnitCard[]>();
  for (const c of shopUnits) sameName.set(c.name, [...(sameName.get(c.name) ?? []), c]);
  const units: SnapshotUnit[] = shopUnits
    .map((c) => {
      const id = unitKey.get(c.id);
      if (!id) throw new Error(`Unit card ${c.id} isn't in data.js`);
      const twins = sameName.get(c.name)!;
      const own = twins.length > 1 ? c.traits.find((t) => twins.every((o) => o === c || !o.traits.includes(t))) : undefined;
      return {
        id,
        name: own ? `${c.name} (${own})` : c.name,
        cost: c.cost,
        traits: c.traits.filter((t) => traitNames.has(t)),
        icon: `${ASSETS}/img/s99/face/${c.id}.jpg`,
      };
    })
    .sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));

  // Augments a selection offers (`picks` is [2-1, 3-2, 4-2]). One no selection offers can't be taken.
  const augmentEntries = Object.entries(data.augments).filter(([key, a]) => {
    if (a.picks?.some(Boolean)) return true;
    dropped.augments.push(`${a.name} (${key})`);
    return false;
  });
  for (const [key, a] of augmentEntries) {
    if (!TIER_BY_RANK[a.rank]) throw new Error(`Augment ${key} has rank ${a.rank}; expected 1, 2 or 3`);
  }
  const augments = augmentEntries
    .map(([key, a]) => ({ id: key, name: a.name, icon: `${ASSETS}/img/augments/${key}${a.rank}.png` }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const pools: AugmentPool[] = SELECTIONS.map((stage, i) => ({
    stage,
    augments: augmentEntries
      .filter(([, a]) => a.picks![i])
      .map(([key, a]) => ({ id: key, tier: TIER_BY_RANK[a.rank] }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  }));

  const problems: string[] = [];
  if (components.length !== 10) problems.push(`${components.length} components, expected 10`);
  if (!crafted.length || !units.length || !augments.length) problems.push("an empty section");
  if (cards.length !== Object.keys(data.units).length) problems.push(`${cards.length} unit cards for ${Object.keys(data.units).length} units in data.js`);
  for (const u of units) {
    if (!u.traits.length) problems.push(`${u.name} has no known trait`);
  }
  for (const t of traits) {
    if (units.some((u) => u.traits.includes(t.name)) && !t.breakpoints.length && !noted.has(t.name)) {
      problems.push(`trait ${t.name} has no breakpoints`);
    }
  }
  if (new Set(units.map((u) => u.name)).size !== units.length) problems.push("two units share a name");
  if (problems.length) throw new Error(`tactics.tools data failed its checks; the format may have changed:\n${problems.join("\n")}`);

  return {
    snapshot: {
      set: opts.set,
      source: opts.source,
      fetchedAt: opts.fetchedAt,
      components,
      items: crafted,
      uncraftables,
      radiants,
      units,
      traits,
      augments,
    },
    pools,
    dropped,
    notes,
  };
}

/** The current patch, from the units page's patch-notes link ("19.2"), or null. */
export function parsePatch(html: string): string | null {
  return /href="\/info\/patch-notes\/(\d+\.\d+[a-z]?)"/.exec(html)?.[1] ?? null;
}
