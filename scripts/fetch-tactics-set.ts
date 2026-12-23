/**
 * Pulls a TFT set's metadata from tactics.tools, for a set Community Dragon doesn't have yet, and
 * writes the snapshot and the three augment pools in the same formats fetch-cdragon.ts and the
 * hand-kept pools use. The parsing and checks are in scripts/tactics-set.ts.
 *
 * Usage: npm run fetch-tactics-set                      (writes src/data/)
 *        npm run fetch-tactics-set -- --out some/dir   (writes there instead, to preview)
 *
 * Writing src/data/ replaces Set 18 with Set 19. The hand-kept files (comps, aliases.json,
 * comp-augments.json) still name Set 18 ids, so the data then fails its checks until they are
 * rewritten for the new set.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { TACTICS_PAGES, buildSnapshot, dataUrl, parseDataJs, parsePatch, parseTraitMarkers, parseUnitCards } from "./tactics-set";
import { writeData } from "./write-data";

const SET = 19;
const HEADERS = { "User-Agent": "Mozilla/5.0 (dao-tft data refresh)" };

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return res.text();
}

async function main() {
  const i = process.argv.indexOf("--out");
  const out = resolve(__dirname, "..", i < 0 ? "src/data" : process.argv[i + 1]);
  const [js, unitsHtml, traitsHtml] = await Promise.all([get(dataUrl(SET)), get(TACTICS_PAGES.units), get(TACTICS_PAGES.traits)]);
  const today = new Date().toISOString().slice(0, 10);
  const { snapshot, pools, dropped, notes } = buildSnapshot(parseDataJs(js), parseUnitCards(unitsHtml, SET), parseTraitMarkers(traitsHtml, SET), {
    set: SET,
    source: dataUrl(SET),
    fetchedAt: today,
  });
  const patch = parsePatch(unitsHtml);
  if (!patch?.startsWith(`${SET}.`)) throw new Error(`The units page's patch is ${patch}, not a Set ${SET} patch`);

  mkdirSync(out, { recursive: true });
  writeData(resolve(out, "snapshot.json"), snapshot as unknown as { fetchedAt: string } & Record<string, unknown>);
  for (const pool of pools) {
    const file = {
      patch,
      source: "https://tactics.tools/info/augments",
      checkedAt: today,
      note: `Augments that can be offered at the ${pool.stage} selection (from tactics.tools; npm run fetch-tactics-set).`,
      augments: pool.augments,
    };
    writeFileSync(resolve(out, `augments-${pool.stage}.json`), JSON.stringify(file, null, 2) + "\n");
  }
  const s = snapshot;
  console.log(
    `Wrote Set ${SET} (patch ${patch}) to ${out}: ${s.components.length} components, ${s.items.length} items, ` +
      `${s.uncraftables.length} uncraftables, ${s.units.length} units, ${s.traits.length} traits, ${s.augments.length} augments; ` +
      `pools ${pools.map((p) => `${p.stage} ${p.augments.length}`).join(", ")}`,
  );
  if (dropped.units.length) console.log(`Left out units: ${dropped.units.join(", ")}`);
  for (const n of notes) console.log(`Trait note: ${n}`);
  if (dropped.augments.length) console.log(`Left out augments no selection offers: ${dropped.augments.join(", ")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
