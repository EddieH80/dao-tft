# Hand-written comps

One JSON file per comp, in `CompSchema`'s shape (`src/data/schema.ts`). There are none for Set 19
yet: the Set 18 comps were removed with the move, so every comp comes from TFT Academy's tier list
(`comps-tftacademy.json`, `npm run fetch-comps`).

To write one by hand:

1. Start from its entry in `comps-tftacademy.json` and save it here as `<slug>.json`, without
   `academyAugments`.
2. Import it in `src/data/index.ts` and add it to `raw`.
3. Add its TFT Academy title to `COVERED` in `scripts/fetch-tftacademy.ts`, so the fetched copy is
   skipped (its artifacts and emblems are still merged in).
4. Optionally list its augment picks in `src/data/comp-augments.json`.

Unit, item and augment ids must exist in `snapshot.json`; the build fails otherwise.

List each unit once, Rakan included. He takes one slot and puts two extra copies of himself on the
board; Dao TFT ignores the copies, so a comp with Rakan lists him once in `endBoard`, once in
`carries` or `frontline`, and gives his items once. `npm run fetch-comps` does the same with TFT
Academy guides that list all three.
