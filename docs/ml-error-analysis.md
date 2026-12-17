# Error analysis: `llama-3.2-1b-ft-v1`

Written 2026-11-24 (step 6 in `docs/ml-plan.md`). It covers the fine-tune's failures on both test sets, a
fix for each category, and the next round of changes proposed for the player's approval. **Nothing
proposed here has been run yet.**

## Data and method

- **Predictions.** The 2026-11-22 Colab run: merged bf16 model, prompt-v1, greedy decoding, T4.
  Copied from the run directory into `ml-data/predictions/llama-3.2-1b-ft-v1.{real,synthetic-v1}.jsonl`.
  An older real-set file from 2026-11-20 was superseded by this run and isn't used.
- **Scores.** Scorer v1, in `ml-evals/results/real/llama-3.2-1b-ft-v1.scorer-v1.20261124T061022.json`
  and `ml-evals/results/synthetic-v1/llama-3.2-1b-ft-v1.scorer-v1.20261124T061022.json`.
- **A failure** is any row that isn't an exact match after name normalization.
- **Synthetic categories** come from a regex over the text plus a diff of which fields are wrong
  (definitions in the appendix). One row can have several tags (2.1 on average), so tag counts add up
  to more than the number of failures.
  - Every synthetic phrasing belongs to one template pool (`scripts/ml/templates.ts`), so each tag
    names the held-out phrasing involved.
- **Real-set categories** were assigned by hand, one per row.
- **Real set kept separate.** The real set was read for this analysis at the player's request. Its
  failures are reported here but don't feed the generator (see "Real-only categories" below).

## Headline

| Test set | n | Exact | Schema-valid | Micro P | Micro R | Micro F1 |
|---|---|---|---|---|---|---|
| real (confirmed) | 162 | **52.5%** | **91.4%** | **64.5%** | 70.4% | 67.3% |
| synthetic-v1 | 2000 | 59.6% | 91.2% | 87.7% | 77.2% | 82.1% |
| `quickbar`, real | 162 | 24.7% | 100% | 36.7% | 4.6% | 8.1% |
| `llama-3.2-1b-prompted`, real | 162 | 19.8% | 88.3% | 19.9% | 30.8% | 24.2% |

**Pass bar (decision log, 2026-11-22):**

| Bar | Threshold | ft-v1 | Result |
|---|---|---|---|
| 1. Real exact match | ≥ 35% | 52.5% | Pass |
| 2. Real micro precision | ≥ 36.7% | 64.5% | Pass |
| 3. Schema-valid, both sets | ≥ 95% | 91.4% / 91.2% | **Fail** |
| 4. Browser median ≤ 2 s | — | not measured | — |

So ft-v1 misses the bar. Under the decision log, the next step isn't more training. Two cheaper options
come first: schema-constrained decoding, and extending the quick bar. Synthetic exact match (59.6%) is
far above `quickbar`'s 17.9%, so there is no sign of a pipeline bug.

**Training record** (`training.json`, `train_log.jsonl`): 1,234 steps in 6.7 h, peak 7.73 GiB.

| Step | 0 | 250 | 500 | 750 | 1000 | 1234 |
|---|---|---|---|---|---|---|
| Val loss | 0.334 | 0.0040 | 0.0068 | 0.0007 | 0.0006 | 0.0004 |

The validation rows come from the train split's template pool, so a near-zero loss shows that the model
memorized the train phrasings. It says nothing about phrasings the model hasn't seen.

## The main finding: unseen phrasing

All 809 synthetic failures but 12 (quick-bar lines) involve at least one test-pool phrasing. The
train pools are very small: 2–4 forms per slot (for example, level is only `level N`, `lvl N`, `I'm N`
and `hit N`). ft-v1 learned those strings, not the idea behind them.

Failure rate of synthetic test rows containing each held-out form:

| Form | Rows | Failed | Rate |
|---|---|---|---|
| `playing X` (board) | 53 | 53 | 100% |
| `my team is X` (board) | 63 | 63 | 100% |
| `name **` (stars) | 57 | 57 | 100% |
| `X is contested` (distractor) | 33 | 32 | 97% |
| `thinking fast 9` (distractor) | 14 | 13 | 93% |
| `N now` (level) | 161 | 142 | 88% |
| `N*` / `*N` (stars) | 104 | 87 | 84% |
| `grabbed X for S` (augment at) | 89 | 74 | 83% |
| `used X` (remove) | 44 | 36 | 82% |
| `fielded X` (add unit) | 101 | 81 | 80% |
| `N-star` | 105 | 83 | 79% |
| `stage N round M` | 139 | 103 | 74% |
| `picked X on S` (augment at) | 86 | 63 | 73% |
| `went N` (level) | 165 | 113 | 68% |
| `pair of X` (count) | 59 | 39 | 66% |
| `the S augment is X` | 76 | 43 | 57% |
| `at S` (stage) | 127 | 69 | 54% |
| `holding X` (set) | 454 | 201 | 44% |
| `$N` / `gN` / `gold: N` | 244 / 239 / 257 | 107 / 105 / 133 | 44% / 44% / 52% |
| `I am N` / `lv N` (level) | 183 / 153 | 59 / 54 | 32% / 35% |
| `on to the next round` | 71 | 7 | 10% |
| all rows | 2000 | 809 | 40% |

**One genuine conflict, not just a gap.** In train, `on S` is a **stage** (`stage.on`) and the
augment form is `took X at S`. In test, `picked X on S` and `grabbed X for S` link an augment's `at`,
and `at S` is a stage. Both prepositions do both jobs, and only the verb before them decides
(contract rules 18–19). ft-v1 applies the train meaning: `picked X on 3-2` gives `stage: "3-2"` and an
`add` with no `at`.

## Synthetic test set: categories (809 failures)

"Only" counts the rows where this is the sole tag. "Invalid" counts the rows whose output also failed
the schema.

| Tag | Category | Rows | Only | Invalid |
|---|---|---|---|---|
| A1 | Level cue: `went N`, `N now`, `I am N`, `lv N` | 248 | 90 | 62 |
| A2 | Stage cue: `stage N round M` | 69 | 4 | 59 |
| A3 | Stage cue: `at S`, `it's S` | 36 | 5 | 19 |
| A4 | HP/gold cue: `N health`, `hN`, `hp: N`, `$N`, `gN`, `gold: N` | 144 | 10 | 104 |
| B1 | Board frame: `playing`, `my team is` | 116 | 46 | 39 |
| B2 | Set frame: `holding`, `I'm holding` | 121 | 12 | 47 |
| B3 | Unit add: `fielded`, `put in` | 118 | 14 | 19 |
| B4 | Remove: `used`, `gave away`, `benched` | 66 | 10 | 16 |
| B5 | Craft: `crafted`, `finished`, `out of A + B` | 70 | 10 | 12 |
| B6 | Add: `grabbed`, `gained` | 137 | 0 | 28 |
| B7 | Bare list joined by `&`, `/` or `plus` | 63 | 4 | 15 |
| C1 | Augment selection: `picked X on S`, `grabbed X for S`, `the S augment is X` | 133 | 47 | 32 |
| D1 | Stars/count: `N*`, `**`, `N-star`, `pair of`, `a couple`, `Nx`, `xN` | 183 | 1 | 66 |
| E1 | Joiner or closer kept inside a name | 71 | 2 | 6 |
| F1 | Distractor labeled: contested, `should I slam X?`, `thinking fast 9`, `is this good?` | 71 | 28 | 0 |
| G1 | Clear: `no X yet`, `empty board` | 7 | 0 | 6 |
| G2 | Next: `on to the next round` | 6 | 3 | 3 |
| H1 | Correction: `no wait` | 27 | 0 | 11 |
| Q | Quick-bar line | 12 | 12 | 0 |
| — | No tag | 8 | — | — |

### Examples (two per category)

**A1 Level cue.**
- `test-000142` "$16; went 6". Gold `{"level":6,"gold":16}`. Output `{"gold":16,"next":true}`.
- `test-000118` "deathblade & lw & hunter emblem; gold: 51; 9 now". The gold label has `level: 9`; the
  output has `next: true` and no level.

**A2 `stage N round M`.**
- `test-000059` "stage 4 round 7. picked Hard Commit". Output `stage: "7"`, which is invalid.
- `test-000260` "… lv 7. stage 5 round 4. g11". Output `stage: "4-5"`, with the numbers reversed.

**A3 `at S` / `it's S`.**
- `test-000802` "at 3-2; tear & sword & nlr & db; …". The stage is dropped.
- `test-000144` "at 2-3. should I slam titans resolve?". Output: `titans resolve` added with
  `at: "2-3"`, which is invalid.

**A4 HP/gold cue.**
- `test-000365` "83 health; it's 2-2; no items yet". Output `gold: 83` where the label is `hp: 83`.
- `test-000206` "the 2-1 augment is deadlier blades. $5. stage 6 round 7". `$5` is dropped.

**B1 Board frame.**
- `test-000043` "g55. playing sett / brambleback / ezreal plus lv 9". Output: the three units as
  `craft`, with no `clear: ["board"]`.
- `test-000109` "playing Varus 2-star / murk / 2* Kayle; hp: 73". The `set` is right, but
  `clear: ["board"]` is missing.

**B2 `holding`.**
- `test-000107` "gold: 46 plus holding tear tbh". Output: `add` tear, where the label is `set`.
- `test-000304` "h80 plus holding Needlessly Large Rod / bv". Output: `add` instead of `set`.

**B3 `fielded` / `put in`.**
- `test-000448` "fielded morgana". Output `craft` morgana, the quick-bar default for a plain name.
- `test-000178` "79 health; fielded cinderling; put in elise". Output: cinderling as `craft`, elise
  as `add`.

**B4 `used` / `gave away` / `benched`.**
- `test-000712` "picked kingslayer; used Tear Of The Goddess". Output: the tear is added, not
  removed.
- `test-000766` "uh benched azir. gold: 99. used spat; lv 7". Output: spat is added.

**B5 `crafted` / `finished`.**
- `test-000037` "crafted gargoyle stoneplate out of vest + negatron cloak". Output: negatron cloak is
  also added. A recipe's components shouldn't be labeled (rule 10).
- `test-000446` "I am 8 plus crafted strikers flail out of giants belt + gloves". Output: gloves is
  added.

**B6 `grabbed` / `gained`.** This tag never occurs alone; it always comes with another error.
- `test-000082` "gained flora fatalis spat; put in varus". Output: varus as `set`.
- `test-000079` "… finished titans resolve; fielded Lillia; grabbed infinity force atm". Output:
  titans resolve as `remove`.

**B7 Bare list with `&`, `/` or `plus`.**
- `test-001550` "at 3-3. bf / defender spat / gunblade plus $85". Output: `add` instead of `set`.
- `test-000291` "recurve bow plus g2 plus stage 4 round 1". Output: `add`, plus a spurious
  `next: true`.

**C1 Augment selection.**
- `test-000071` "picked pandora's items i on 3-2 plus grabbed sword overflow for 4-2". Output:
  `stage: "3-2"`, and both augments have no `at`.
- `test-000146` "picked pandora's bench on 3-2; h47; gold: 1". Output: `stage: "3-2"`, and the
  augment has no `at`.

**D1 Stars/count.**
- `test-001136` "at 7-7. 2-star nida. $1". The stars are right, but the frame is `add` instead of
  `set`.
- `test-000005` "… my team is rek sai ** & 2-star yorick & krug 2*". Output: the name `"rek sai **"`
  and `clear: ["team"]`, which is invalid.

**E1 Joiner or closer kept in a name.**
- `test-000415` "update: picked late game scaling plus hp: 63". Output: the name
  `"late game scaling plus"`.
- `test-001216` "at 3-7; Sparring Gloves. went 6; g5; h76". Output: the scalars are right, plus
  `add: [{name: "went 6"}]`.

**F1 Distractor labeled.**
- `test-000046` "thinking fast 9". Gold `{}`. Output `{"level":9}`.
- `test-000089` "malp is contested atm". Gold `{}`. Output: `set` malp.

**G1/G2 Clear and next forms.**
- `test-000025` "update: went 7; 93 health; empty board". Output `{"health":93,…}`: an invented key,
  and the level is dropped.
- `test-000479` "hey on to the next round atm". Gold `{"next":true}`. Output `{}`.

**H1 `no wait`.** This tag always comes with another error.
- `test-000277` "2x vest & belt & Frying Pan; 7 now; $40 no wait 44; stage 3 round 2 tbh". The gold
  value is right; the stage is `"3 round"`.
- `test-000156` "at 2-7. holding cloak. no items yet. g2 no wait 4". The gold value is right; the
  stage is attached to the cloak as `at: "2-7"`.

**Q Quick-bar line.** The model is exact on 96% of these.
- `test-000032` "71 lv3 -spear of shojin epoch 73hp 2-5". The leading bare number (gold 71) is
  dropped.
- `test-000124` "17g 3-4 lv6 60hp next". The bare stage is dropped.

### Schema-invalid outputs (176 synthetic)

| Symptom | Rows | Typical cause |
|---|---|---|
| Stage value not `N-M` | 52 | `stage N round M` (A2) |
| Invented key (`health`, `field`, `for`, `round`, `bench`) | 42 | The held-out cue word is copied as a key |
| Invented `clear` category (`team`) | 36 | `my team is` (B1) |
| Broken JSON | 36 | `{"name":"sparring gloves","pair"}`, `{"gold":6,"hp":76,"went 6"}`, a truncated mention list |
| `at` value not a selection, or `at` on a non-augment | 9 | `at S` read as the augment `at` |
| Other | 1 | `"add": 20` |

These outputs are the unseen-phrasing errors above, written in a form the schema rejects.

## Real-world test set: categories (77 failures)

| Tag | Category | Rows | Invalid | Synthetic counterpart | Listed before results? |
|---|---|---|---|---|---|
| R1 | `goldChange` never output | 20 | 2 | none; data v1 has no `goldChange` | Yes (open questions: rule 16b, A28b–f) |
| R2 | Question or hypothetical labeled | 6 | 0 | F1 (partly) | No |
| R3 | Item/unit source labeled (carousel, orb, augment) | 7 | 0 | none | No |
| R4 | Slam onto a unit, or components labeled | 6 | 0 | B5 (components) | No |
| R5 | Reforge, or an augment that changes an item | 5 | 0 | none | No |
| R6 | Out-of-range or partial values (stars 4, hp 2000, `stage 1`) | 9 | 8 | none | Yes (A24 out-of-range stars, A21 "I'm at N") |
| R7 | Full vs partial board | 5 | 1 | B1 | Partly (B1 is a test-pool form) |
| R8 | Lists: stars, counts, set vs craft | 5 | 1 | D1, B7 | Partly (A5 count on a unit) |
| R9 | Augment `at` (`X on S`) | 3 | 0 | C1 | Yes (same conflict) |
| R10 | Held-out cue: `went N`, undo phrasing | 3 | 0 | A1 | Yes (undo of the last entry, rule 25) |
| R11 | A non-update statement labeled | 7 | 2 | F1 | Partly (A33 vague amounts) |
| — | Other (`r0028`, a quick-bar line with a reforge) | 1 | 0 | — | — |

### Examples (two per category)

**R1 `goldChange`.**
- `r0060` "sold alistar 2 for 5 gold". Output `gold: 5`, which would overwrite the stored total.
  The label is `goldChange: 5`.
- `r0066` "rolled 10 gold". Output `gold: 10`. The label is `goldChange: -10`.

**R2 Questions.**
- `r0023` "what are the best items for master yi given that I have a guinsso and edge of night".
  Output: `set` with both items. The label is `{}`.
- `r0087` "Given that my components are sword, bow, glove, should I play an AD carry from here?".
  Output: `clear` components plus `set`.

**R3 Sources.**
- `r0050` "took a ashe with a glove form the carousel". Output: ashe added, plus the name
  `"glove form the carousel"`.
- `r0079` "got 2 master yis from a blue orb". Gold `{}`. Output: `add` master yis ×2.

**R4 Slam onto a unit, or components.**
- `r0107` "slammed chain on teemo". Gold `{}`. Output: `craft` with the name `"chain on teemo"`.
- `r0018` "used sword and bow to make giant slayer". Output: sword and bow are also added.

**R5 Reforge.**
- `r0109` "reforged my tear into a sword". Output: `craft` with tear and `"reforged into a sword"`.
- `r0115` "don't have a chain anymore because pandora's items changed it into a belt". The remove
  is right; the belt `add` and the augment `set` are missing.

**R6 Out-of-range or partial values.**
- `r0138` "I'm at 45". Gold `{}`. Output `level: 45`, which is invalid.
- `r0145` "i just got an azir 4". Output `stars: 4`, which is invalid.

**R7 Full vs partial board.**
- `r0120` "my team is just an akali 2 camille 2* and leona 1, it's ass". Output `clear: ["team"]`,
  which is invalid.
- `r0147` "master yi and rengar 2 are on my board right now". Output: adds `clear: ["board"]` to a
  partial list.

**R8 Lists.**
- `r0004` "8 veigars sword belt". Output: `gold: 8` and everything as `craft`. The label is
  `set` with veigars ×8.
- `r0005` "Akali 2 Camille 2 blighting jewel". Output: `craft` instead of `set`.

**R9 Augment `at`.**
- `r0044` "I took verticality 4 on 4-2". Output: `stage: "4-2"` and the name `"verticality 4"`.
- `r0125` "i got gold tons of stats on 4-2 as my final augment". Output: `stage: "4-2"`, with no
  `at`.

**R10 Held-out cue.**
- `r0057` "I went 8". Gold `{"level":8}`. Output `{}`.
- `r0099` "undo the last entry i made". Gold `{"undo":true}`. Output `{}`.

**R11 Non-update statements.**
- `r0010` "30 gold 2-1 full open". Output: adds `craft` with the name `"full open"`.
- `r0154` "i'm 8 xp off of going 9". Gold `{}`. Output `{"level":8,"xp":9}`, which is invalid.

Real schema-valid is 91.4% (14 invalid outputs):
- 9 out-of-range or partial values: 8 in R6, plus `r0155`'s `level: 1` (R8);
- 3 invented keys: `xp` and `roll` from gold changes (R1), and `xp` in `r0154` (R11);
- 2 invented `clear` categories: `team` (`r0120`) and `sentinels` (`r0149`).

## Fixes per category

| Category | Fix | Kind |
|---|---|---|
| A1–A4, B1–B7, D1, E1, G, H | Widen every train pool with new phrasings, never test-pool ones (proposal 2) | Generator |
| C1, R9 | In train, also link augments with `on S` (e.g. `took X on S`) and also mark a stage with `at S` (e.g. `ok at S`), so the verb decides, not the preposition (proposal 2) | Generator |
| Schema-invalid (all) | Constrained decoding with the app's schema (proposal 1) | Decoding |
| F1 | More distractor templates in train: questions and contested remarks that name units and items (proposal 2) | Generator |
| Q | Quick-bar lines are exact 96% of the time; the misses drop a bare number or stage. Upweight quick-bar lines that have a bare number or stage | Generator |
| R1 | Generate `goldChange` from rule 16b (proposal 3) | Generator (gap listed before results) |
| R6, R10 undo, R8 counts, R11 vague amounts | Generate A24, A21, rule 25 undo of the last entry, A5 and A33 (proposal 3) | Generator (gap listed before results) |
| R2–R5, R7 partial board, rest of R11 | Not fixed through the generator for now; the player decides (proposal 6) | — |
| Overfitting (all) | Choose the checkpoint on a held-out template pool; train for a shorter schedule (proposal 4) | Training |

**Contract.** No rule needs to change. Rules 7, 13, 15–19 and 21 already define every held-out form
above. The gap is in what training shows the model, not in the rules.

prompt-v1's system message lists only train forms:
- `clear` names "my board is" and "board:";
- `at` names "took X at 2-1" and "my 2-1 was X".

Listing the contract's full cue lists there (a prompt-v2) would put test-pool forms into the prompt
and void synthetic-v1 as a held-out measure. So it isn't proposed now.

## Proposed next round, ranked by expected impact

For the player's approval. None of this is implemented.

**1. Schema-constrained decoding (no training).** *Approved 2026-11-25. Built and checked on CPU;
the Colab runs are pending (`docs/ml-plan.md`).* Expected: schema-valid near 100%; directly targets
bar 3.
- The decision log requires this comparison before more training.
- Generate a JSON schema from `StateUpdateSchema`. Decode ft-v1 and the base model with xgrammar
  through the Hugging Face logits-processor integration, in `predict_hf.py` behind a flag. WebLLM's
  `response_format` uses the same engine in the browser.
- New systems `llama-3.2-1b-ft-v1-json` and `llama-3.2-1b-prompted-json`, in the harness format.
- What it fixes: the 176 synthetic and 14 real invalid outputs become valid. Some of those will
  still be wrong, so exact match rises less than schema-valid does.
- To check first:
  - whether xgrammar enforces `pattern` (stage `N-M`), integer `minimum`/`maximum` and enums the
    same way in Python and WebLLM 0.2.88;
  - how out-of-range text such as "hp 2000" behaves when only in-range values can be generated.
- Cost: about 6 min (real) plus 77 min (synthetic) of T4 predictions per model, going by ft-v1's
  times.

**2. Data v2: widen the train template pools.** Expected: the largest gain on synthetic. Targets
about 98% of synthetic failures (A–H), and plausibly the real set's unseen phrasings too.
- Go from 2–4 forms per slot to about 8–12, for every scalar cue, frame, verb, star and count form,
  joiner, opener, closer and distractor. Write them from the contract's rules and ordinary
  paraphrase. **Never copy a test-pool form.**
- Give both prepositions both roles in train (C1).
- Add a third pool, `val`, of forms seen by neither train nor test, for choosing checkpoints.
- **Freeze synthetic-v1's test pool** so ft-v1 and ft-v2 compare on the same held-out forms.
- Add a generator test that no train or val rendering equals any test-pool rendering, on top of the
  existing template-id check.
- Risk: these failures were read from synthetic-v1. New train forms designed near them would let the
  synthetic score overstate generalization. The val pool and the untouched real set are the checks
  on that.

**3. Data v2: fill coverage gaps that were listed before any results.** All are in the plan's open
questions from 2026-11-19, before any fine-tune result. Expected exposure on the real set: R1 alone is
20 rows, or 12.3 points of exact match; up to 12 more (R6's 9, two undo rows and `r0004`'s count).
- `goldChange` (rule 16b, A28b–f), `hpChange` (17b), `newGame` (26), and undo of the last entry
  (25);
- out-of-range values (A24), "I'm at N" (A21), vague amounts (A33), a count on a unit (A5), and
  "no X" (A19);
- upweight undo, which has one row per split now.
- Phrasings are written from the contract, not from real-set texts.
- Fix the `train-012836` trailing-space bug in the same data version.

**4. Training changes** (`finetune.config.json`). Expected: smaller than 2–3, but it makes them
measurable and cuts the run from 6.7 h.
- Choose the checkpoint by greedy exact match on about 256 val-pool rows, every 250 steps, not by
  train-pool loss.
- Shorten the schedule: loss reached 0.004 by step 250, so train about 0.4 epoch or stop early on
  val exact match.
- Everything else unchanged (LoRA r 16, learning rate 2e-4, seed 1234) so the comparison isolates
  the data.

**5. Quick-bar extension comparison.** The decision log requires this too. Scope it after 1's
results: extend the quick bar's parser to common plain-text cues (`level N`, `N gold`, `holding X`),
using only the contract and the synthetic train pool.

**6. Real-only categories (36 rows): the player's call.** R2 questions, R3 sources, R4
slam-onto-a-unit, R5 reforge, R7 partial board and the rest of R11 have no synthetic counterpart.
They weren't listed as gaps before this analysis read the real set. Fixing them in the generator now
would tune it against the real set. Options:
- (a) Leave them out of data v2. Handle them later with a contract-driven coverage audit (rule by
  rule, without the real texts), then a **new player-typed real batch** to measure the result
  without bias.
- (b) Handle some of them in app code. For example, the resolver could ignore a name followed by
  "from (the) carousel/orb".
- Recommended: (a).

**Suggested order.** Run 1 first; it's cheap and the pass-bar rule calls for it. If constrained ft-v1
clears bars 1–3, it can go on to step 7 provisionally while 2–4 (data v2 and ft-v2) are built.

## Appendix: synthetic tag definitions

For each failure, `wrong(f)` means the predicted units of field `f` differ from the gold units (the
scorer's `units()`, names normalized). An invalid output counts as `{}`.

| Tag | Text matches | And |
|---|---|---|
| A1 | `\b(lv \d\|I am \d\|went \d\|\d+ now)\b` | gold has `level`, and the prediction's level differs or is invalid |
| A2 | `stage \d+ round \d+` | stage differs or invalid |
| A3 | `\b(at\|it's) \d-\d` | gold has `stage`; stage differs or invalid |
| A4 | `\d+ health\|\bh\d+\|hp: \d\|\$\d\|\bg\d+\|gold: \d` | `wrong(gold\|hp)`, or a level the gold doesn't have, or invalid |
| B1 | `\b(playing\|my team is)\b` | gold clears `board`; prediction doesn't, or `wrong(set)`, or invalid |
| B2 | `\bholding\b` | gold has `set`; `wrong(set)` |
| B7 | ` & \| / ` or `plus` before the first clause break, and no holding/playing/team | gold has `set`; `wrong(set)` |
| B3 | `\b(fielded\|put in)\b` | `wrong(add\|craft\|set)` |
| B4 | `\b(used\|gave away\|benched)\b` | `wrong(remove)` |
| B5 | `\b(crafted\|finished)\b` | `wrong(craft\|add)` |
| B6 | `\b(grabbed\|gained)\b`, not `grabbed … for S` | `wrong(add\|craft\|set)` |
| C1 | — | a gold mention has `at`; any list wrong, stage differs, or invalid |
| D1 | `\*\|\d-star\|pair of\|a couple\|\b\d+x \|\bx\d+ ` | any list wrong |
| E1 | — | a predicted name ends in ` plus`/` atm`/` tbh`/` *`, contains ` on S`/` for S`, or starts with `went`/`plus`/`pair of`/`a couple` |
| F1 | `contested\|should I slam\|thinking fast\|should I level\|is this good` | valid, with more units than gold in some field |
| G1 | `no (components\|items) yet\|empty board` | `wrong(clear)` or invalid |
| G2 | `on to the next round` | no `next` or invalid |
| H1 | `no wait` | `wrong(gold\|hp\|level)` or invalid |
| Q | the scorer's quick-bar-line category | — |

Counts were produced by importing `score()`, `units()` and `categoriesOf()` from
`scripts/ml/eval/` and applying these rules to the scorer's mismatch list. The script isn't in the
repo; it can be added if the analysis will be repeated for ft-v2.
