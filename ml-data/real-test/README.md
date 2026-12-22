# Real-world test set

Messages a player actually typed mid-match, each with its label under
`docs/ml-state-contract.md`. This is the only test set not written by the
generator, so it is the honest measure of the model.

**Evaluation only.** Never used for training, for tuning the generator's
templates, or as prompt examples (see the Project rules in `docs/ml-plan.md`).

## Files

| File | Test-set name | What it is |
|---|---|---|
| `examples.jsonl` | `real` | The first batch (ids `r0001`…). Read for error analysis on 2026-11-24 and 2026-12-20, so its scores slightly overstate how well later fixes generalize |
| `batch-2.jsonl` | `real-2` | A fresh batch typed after that (ids `r2001`…), to measure data v2 without that bias |

Each is scored and reported on its own. No id or text may appear in two files.

Each file is pinned to the game data it was typed against (`REAL_TEST_SNAPSHOTS` in
`scripts/ml/real-test.ts`, an archive in `ml-data/snapshots/`). Both are pinned to Set 18
(`set18-2026-11-14`). The checker, prompt export and scorer read names from the pin, so a Set 18 file
keeps working after the app moves to Set 19. **If the app's data changes to a new set before batch 2 is
typed**, archive it (`npm run ml:archive-snapshot -- --id <id>`) and repin `real-2` first. Never repin a
file once it has confirmed rows.

## Typing batch 2

1. **Don't look at `examples.jsonl`, the contract's examples or the generator's templates first.**
   The point is phrasing nobody has tuned against.
2. Type 50–100 messages into `batch-2.txt` in this folder, one per line, exactly as you'd type them
   mid-game: your own slang, typos, shorthand, quick-bar syntax, questions, whatever comes naturally.
   Imagining a spread of game moments helps (early, mid, late; after a carousel; after rolling;
   picking an augment), but don't write to fill categories.
3. Tell Claude. It converts the lines to `batch-2.jsonl` with `draft` labels and deletes `batch-2.txt`.
4. Review each label and change `draft` to `confirmed` (or fix it first). Then
   `npm run ml:check-real` checks both files.

## Format

`examples.jsonl`: one JSON object per line.

```json
{"id":"r0001","text":"lvl 6 32g 2 bows and a sword","label":{"level":6,"gold":32,"set":[{"name":"bows","count":2},{"name":"sword"}]},"status":"confirmed"}
{"id":"r0002","text":"jinx 2 lol","label":{"set":[{"name":"jinx","stars":2}]},"status":"draft","note":"Jinx isn't in Set 18"}
```

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | `r` plus four digits, unique across every real file, never reused |
| `text` | yes | Exactly what was typed: typos, case and punctuation kept |
| `label` | yes | The contract label (`StateUpdateSchema`); `{}` when there is nothing to update |
| `status` | yes | `draft` (proposed, not yet checked) or `confirmed` (checked by the player) |
| `note` | no | Why a label is what it is, or what's unusual |

Only `confirmed` examples count in evals. Claude may write `draft` labels but
never sets `confirmed`; the player does.

## Checking

```
npm run ml:check-real          # every real file
npm run ml:check-real -- --file ml-data/real-test/batch-2.jsonl
```

**Errors** fail the check and must be fixed:

- the JSON or a field is malformed;
- the label fails the contract schema;
- an id or text repeats, within a file or across real files;
- a name isn't copied verbatim from the text (rule 1).

**Warnings** are worth a look, but can be right:

- a name that doesn't resolve (fine for a typo, rule 4) or is ambiguous;
- a number or stage in the label that isn't in the text;
- a star level on a non-unit, `at` on a non-augment, a count on an augment;
- an augment that isn't offered at its `at` selection;
- a level that's unlikely for the stage, a board bigger than the level allows, more than 3 augments;
- the same thing in two lists, or text that nearly repeats another example;
- text that matches generated synthetic data (`ml-data/v1/` and the current data version), exactly or nearly.
