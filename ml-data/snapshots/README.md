# Game-data archives

Frozen copies of the game data each test set was made with, so the test sets keep their own set's
names after `src/data/` refreshes or moves to a new set (`docs/ml-plan.md`, decision log 2026-12-22).

Each folder holds the files names are read from (`snapshot.json`, `aliases.json`,
`augments-2-1.json`, `augments-3-2.json`, `augments-4-2.json`) and a `manifest.json` with their sha256
and the commit they were copied at. `scripts/ml/snapshots.ts` refuses a folder whose files don't
match its manifest.

| Archive | Set | Snapshot fetched | Pinned by |
|---|---|---|---|
| `set18-2026-11-14` | 18 | 2026-11-05 | test sets `synthetic-v1`, `real`, `real-2`; data `v1`, `v2` |

- **Never edit an archive.** A new set or data refresh gets a new folder:
  `npm run ml:archive-snapshot -- --id <id>` copies the current `src/data/` files.
- Pins: `SYNTHETIC_TEST_SNAPSHOT` in `scripts/ml/eval/testsets.ts`, `REAL_TEST_SNAPSHOTS` in
  `scripts/ml/real-test.ts`, `DATA_SNAPSHOTS` in `scripts/ml/generate.ts`. Set a pin before making
  the set or data version; never change it after.
- Moving to a new set (planned for Set 19 on its own branch): archive the new data, bump
  `DATA_VERSION` and pin it to the new archive, and leave the existing pins alone. The steps are in
  `docs/ml-plan.md` (decision log 2026-12-22).
- `set18-2026-11-14` is byte-identical to the `src/data/` files every result up to 2026-12-22 used:
  `snapshot.json` last changed 2026-11-05 and `aliases.json` 2026-11-14, and data v1's manifest records
  the same snapshot sha256.
