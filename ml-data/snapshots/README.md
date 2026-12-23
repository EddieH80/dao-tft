# Game-data archives

Frozen copies of the game data each test set was made with, so the test sets keep their own set's
names after `src/data/` refreshes or moves to a new set (`docs/ml-plan.md`, decision log 2026-12-22).

Each folder holds the files names are read from (`snapshot.json`, `aliases.json`,
`augments-2-1.json`, `augments-3-2.json`, `augments-4-2.json`, and from `set19-2026-12-22b` on
`galaxies.json`; an archive without it has no galaxies) and a `manifest.json` with their sha256
and the commit they were copied at. `scripts/ml/snapshots.ts` refuses a folder whose files don't
match its manifest.

| Archive | Set | Snapshot fetched | Pinned by |
|---|---|---|---|
| `set18-2026-11-14` | 18 | 2026-11-05 | test sets `synthetic-v1`, `real`; data `v1`, `v2`; the engine and quick-bar tests |
| `set19-2026-12-22` | 19 | 2026-12-22 (tactics.tools) | nothing now: superseded by `-22b` before batch 2 had a row |
| `set19-2026-12-22b` | 19 | 2026-12-22 (tactics.tools) | nothing now: superseded by `-23` before any model used data v3 or synthetic-v2. Adds `galaxies.json` (25 galaxies) and K/DA's star-level tiers |
| `set19-2026-12-23` | 19 | 2026-12-22 (tactics.tools) | test sets `real-2` (repinned while every row was a draft) and `synthetic-v2`; data `v3` (both regenerated). Adds bare trait names as emblem aliases (`heartsteel` → Heartsteel Emblem) |

- **Never edit an archive.** A new set or data refresh gets a new folder:
  `npm run ml:archive-snapshot -- --id <id>` copies the current `src/data/` files.
- Pins: `SYNTHETIC_TEST_SNAPSHOT` in `scripts/ml/eval/testsets.ts`, `REAL_TEST_SNAPSHOTS` in
  `scripts/ml/real-test.ts`, `DATA_SNAPSHOTS` in `scripts/ml/generate.ts`. Set a pin before making
  the set or data version; never change it after.
- Moving to a new set: archive the new data and leave the existing pins alone. A data version is
  always generated from its own archive, so new-set training data is a new `DATA_VERSION` pinned
  to the new archive. See `docs/ml-plan.md` (decision log 2026-12-22).
- `set19-2026-12-22`'s and `-22b`'s manifests say `dirty: true`: they were copied before the
  Set 19 data (and `galaxies.json`) was committed. The sha256 values pin the exact files either way.
- `set18-2026-11-14` is byte-identical to the `src/data/` files every result up to 2026-12-22 used:
  `snapshot.json` last changed 2026-11-05 and `aliases.json` 2026-11-14, and data v1's manifest records
  the same snapshot sha256.
