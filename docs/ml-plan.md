# ML plan

Where Dao TFT's on-device AI assistant stands. Claude Code reads this before every AI assistant job and updates it at the end.

## Goal

Let players describe their game in plain words ("level 6, 32 gold, two bows and a sword") and have the
app fill in the game state, then explain the engine's recommendations conversationally. Everything runs
in the player's browser, so there is no per-use cost.

## Project rules

**Core design rule:** the scoring engine is the source of truth. The model only translates: player text
into engine inputs, and engine outputs into plain explanations. It never ranks comps, picks items, or
states game facts from its own knowledge. If a feature would need the model to decide something the
engine decides, stop and raise it.

**Settled choices:**

- Model: Llama 3.2 1B Instruct (see decision log).
- Runtime: WebLLM, `q4f16_1` quantization, reusing WebLLM's prebuilt model library for the base model.
- Fine-tuning teaches behavior and output format, never game facts. Unit, item and augment names come
  from the current snapshot at runtime, because the data refreshes daily.
- The model download is opt-in, with an honest progress indicator. Never start it on page load:
  players use this site alt-tabbed out of live games.
- Inference runs in a Web Worker, never on the main thread.
- Every model output is validated with the app's zod schemas before it touches the store.
- The rule-based quick-bar parser stays as the fallback whenever the model isn't loaded, isn't
  supported, or produces invalid output. It is also the baseline in every eval.

**Project-specific never-dos:**

- Never use the real-world test set (`ml-data/real-test/`) for training, for tuning the generator's
  templates, or as prompt examples. It is evaluation only, and results on it are reported apart from
  the synthetic test set. Claude may draft its labels, but only the player marks one `confirmed`, and
  only confirmed examples count. A test fails if a generator file references it.
- Never name a published fine-tune without "Llama" at the start (Llama 3.2 license). Include "Built
  with Llama" attribution where the model is used.

## Steps

| Step | Status |
|---|---|
| 1. Export test: prove a fine-tuned Llama 3.2 1B loads in WebLLM and keeps its training | Done 2026-12-18 with ft-v1 itself instead of the canary: converted and uploaded (step 6), loaded in WebLLM 0.2.88, and 48.1% exact on real in the browser, against 19.8% for the base model (experiment log) |
| 2. Game-state contract: exactly what the model outputs | Done: `docs/ml-state-contract.md`, schema in `src/assistant/contract.ts`; no open questions |
| 3. Data: synthetic generator, plus a hand-written real-world test set | In progress: **data v2** built 2026-12-20 (`npm run ml:data`: train 20,000 and a new val split of 1,000; the synthetic test set stays v1's, frozen). Real-world set: 162 confirmed examples (`real`); a second file, `batch-2.jsonl` (`real-2`): 76 messages typed by the player, drafted by Claude and **all 76 confirmed by the player on 2026-12-23**. Batch 2 is typed in Set 19 terms on the `set-19` branch; `real-2` is pinned to `set19-2026-12-22b` (with galaxies, contract rule 27). **Data v3** (Set 19, galaxies) built 2026-12-22 with a new Set 19 test set, synthetic-v2 (decision log 2026-12-22); both regenerated 2026-12-23 under that day's contract calls, pinned to `set19-2026-12-23` |
| 4. Eval harness and rule-based baseline | Done: `scripts/ml/eval/` (`npm run ml:predict`, `ml:score`, `ml:baseline`), formats in `ml-evals/README.md`, scorer v1; baseline results in `ml-evals/results/`. From 2026-12-22 every test set is pinned to an archived game-data snapshot (`ml-data/snapshots/`), so it keeps its own set's names after the app's data moves on |
| 5. Base model with prompting | Done: prompt builder `src/assistant/prompt.ts` (prompt-v1, tested), prompt export (`npm run ml:prompts`), Colab runner `scripts/ml/eval/predict_hf.py` (cells in `ml-evals/README.md`). Done 2026-11-19: base model run on Colab and scored. Exact 19.8% on real and 8.9% on synthetic, below `quickbar`; micro F1 24.2% and 37.8% (experiment log) |
| 6. Fine-tune, error analysis, iterate | In progress (pass bar in the decision log, 2026-11-22): pipeline written (`scripts/ml/train/finetune.py` plus `finetune.config.json`; train prompts from `npm run ml:prompts`; Colab cells in `ml-evals/README.md`). ft-v1 is trained and merged on Colab. On 2026-11-23 it was converted to q4f16_1 on a Mac (`scripts/ml/train/conda_env.yml`; steps in `ml-evals/README.md`) and uploaded to Hugging Face. Scored on 2026-11-24, it **misses the pass bar**: exact 52.5% on real (bar 1 passed), precision 64.5% (bar 2 passed), but schema-valid only 91.4% on real and 91.2% on synthetic (bar 3 failed). Error analysis and the proposed next round are in `docs/ml-error-analysis.md`; the player approved them on 2026-11-25, starting with constrained decoding. That is built (`predict_hf.py --json-schema`, schema from `src/assistant/json-schema.ts`, Colab cells in `ml-evals/README.md`). Run on Colab 2026-12-17 and scored 2026-12-18: **`llama-3.2-1b-ft-v1-json` passes bars 1–3 provisionally** (real exact 52.5%, precision 59.5%, schema-valid 100% on both sets). The constrained base model stays far below it (19.1% exact on real). Bar 4 (browser speed), WebLLM loading and WebLLM's own grammar haven't run. Bar 4 then failed in the browser (step 7), so **ft-v2** (prompt-v2, about 70 tokens; otherwise ft-v1's settings) is set up: `finetune.ft-v2.config.json`, Colab cells in `ml-evals/README.md`. Trained on Colab by the player and scored locally on 2026-12-20: **`llama-3.2-1b-ft-v2-json` passes bars 1–3 provisionally** (real exact 43.8%, precision 55.0%, schema-valid 100% real and 99.95% synthetic), but below ft-v1-json's 52.5% exact on real. Converted and uploaded on the Mac, then run in the browser on real on 2026-12-20: **bar 4 passes (median 266 ms)** and bars 1–3 hold (40.1% exact, 55.8% precision, 99.4% valid). So ft-v2 passes all four bars on real in the browser; the synthetic set hasn't been run there. Accuracy round (decision log 2026-12-20): data v2 is built, and **ft-v3** (data v3 since 2026-12-23, Set 19, was data v2; plus choosing the checkpoint by val-pool exact match; otherwise ft-v2's settings) is set up: `finetune.ft-v3.config.json`, Colab cells in `ml-evals/README.md`, scored on `real`, `synthetic-v1`, `real-2` and `synthetic-v2`. Trained on Colab by the player on 2026-12-23 (step 1000 chosen) and converted and uploaded on the Mac the same day. Scored: **`ft-v3-json` passes bars 1–3** (bar 4 passed in the browser 2026-12-23: median 230 ms, 67.9% exact on real) (real exact 69.8%, precision 75.4%, schema-valid 99.4% real / 100% synthetic; real-2 25.0% exact, micro F1 79.4%; experiment log). Quick-bar comparison not started |
| 7. App integration: assistant module, then UI | In progress: browser eval page (`experiments/browser-eval/`) run on real on 2026-12-18. **Bar 4 fails on the player's Mac: median 2.44 s per message**, almost all of it prefill of the ~1,760-token prompt. Bars 1–3 hold in the browser on real (48.1% exact, 57.4% precision, 99.4% valid); synthetic not run in the browser. ft-v2 (prompt-v2) then ran in the browser on 2026-12-20: **bar 4 passes, median 266 ms** (p90 539 ms, max 1.27 s), with bars 1–3 holding on real (40.1% exact). ft-v3 in the browser on 2026-12-23: **median 230 ms, 67.9% exact on real**, 100% valid. Synthetic not run in the browser. Assistant: Phase 0 done 2026-12-23 (WebLLM from npm, pinned model, worker; browser-checked by the player); Phase 1a reducer refactor done (behavior-preserving); Phase 1b reply-to-chips path done; Phase 2 floating widget built (browser check pending); Phase 3 app-path eval done 2026-12-24 (in the browser through the app: real-2 19.7% exact, micro F1 74.6%; real 69.1% routed; replies on real byte-identical to the eval page's) |
| 8. What-if questions: the engine re-ranks a hypothetical game and the app says what changed | **Approved by the player 2026-12-24** (decision log 2026-12-24): 8a engine diff, then 8b widget; 8c "A or B?" in a later version; 8d only if needed. A `real-whatif` batch will be typed by the player. Nothing built or run yet |
| 9. Write-up and model card | Not started |

## Decision log

**2026-12-24: Step 8, what-if questions (proposed by Claude, from the player's question about using the
chatbot beyond reading the game state; approved by the player the same day, see the reply at the end).**

*What it is.* The player asks "what if I take Bodyguard Training?", "what if I hit a tear?" or "what if I go
7 now?". The app plays that change on a copy of the game, the engine ranks both games, and the widget
shows what changed: which comps rise or fall, and why, in the engine's own terms. The real game is
untouched unless the player taps "Apply to my game". This is the "explain the engine's recommendations"
half of the Goal, in the form that reuses what the model already does.

*Why this one first.* The hard part, turning words into a state change, is ft-v3's existing skill. A
what-if is a state update that isn't applied. The engine already re-ranks hypotheticals in two places
(`adviseAugments` for an augment pick, `hitNext` for the next component), so this generalises a pattern
the engine has, rather than adding a new kind of judgement.

*How it fits the Project rules.*
- The engine decides: rankings, scores and every reason come from `TftEngine.rank` on the hypothetical
  state. The model only parses the hypothetical change, as today.
- Every output is still validated with zod; the hypothetical goes through the same `planReply` and
  `reduceReply` as a real reply, on a copy of the state.
- No download needed: the quick bar can parse the change too, so what-ifs work before the model is
  installed (with the quick bar's narrower reading). The model makes them work for free-form phrasing.
- No new model output and no training in the first version: explanations are sentences built from the
  engine's own notes, so they can't state a fact the engine didn't produce.

*Phases.* Each is its own PR, and each waits for the player's go-ahead.
- **8a. Engine diff (pure, tested on the CPU).** A `whatIf(state, hypothetical)` function: rank both,
  then compare. It reports comps that entered or left the top 3, the new top comp, and comps whose fit
  grade (S/A/B/C/D) changed. For each, it reports which parts of the score moved: items newly built or
  still pending (`allocation`), augment and galaxy notes, item pull, starred carry, held items it can't
  use, the economy verdict, and anything that newly rules a comp out. Small score moves that cross no
  grade and leave the top 3 unchanged are left out, so the answer isn't a list of noise. Each change
  becomes a sentence from a template (for example "<comp> moves up to first: your <components> now build <item> for <unit>, and
  <augment> fits its frontline", with every name and reason taken from the engine's output). Tests use engine fixtures; no model, no browser.
- **8b. The widget.**
  - A message that starts with a what-if phrase ("what if", "if I", "suppose") has the phrase removed, and
    the rest is parsed as usual (model or quick bar).
  - Its reply shows as a "What if" card: the chips of the hypothetical change, then the engine's
    before-and-after and the sentences from 8a.
  - Buttons: "Apply to my game" (applies the same change, as one undo step) and "Dismiss".
  - A what-if always starts from the real game, not from an earlier what-if.
  - Up/Down recall, the 5-message cap, and dropping chips work as today; dropping a chip re-runs the
    comparison.
- **8c. "A or B?" (optional).** "Should I take <augment A> or <augment B>?" and "<unit A> or
  <unit B>?". The parsed reply lists two or more alternatives, each run as its own what-if, and the card
  compares them side by side (`adviseAugments` already does this for augment offers).
- **8d. Model-written explanations (later, gated).** Only if the player finds the template sentences
  stiff, and only where a model measurably beats them. That needs new training data and a faithfulness
  check: every unit, item, augment and number in the text must appear in the engine's facts, or the card
  falls back to the template. It's a separate decision when we get there.

*Evaluation.*
- 8a is deterministic: unit tests against engine fixtures, plus a CPU replay of every real and real-2
  message read as a what-if from a fresh game, checking that nothing throws and that the sentences
  cite only names in the engine's output.
- Phrasing: a new hand-typed batch of what-if messages from the player (`real-whatif`), labelled like
  the other real batches: Claude drafts, only the player confirms, evaluation only. It measures how
  often the phrase is detected and how often the rest parses exactly right (scorer v1, quick bar and
  ft-v3 side by side). Until then, ft-v3 hasn't seen what-if wording; removing the phrase before parsing
  is what lets it work without retraining. If it falls short, what-if phrasing joins the data v4 gaps.
- The player's browser check on each phase, recorded as pending until it happens.

*Risks.*
- Rankings can reorder on tiny score changes. The grade and top-3 filter in 8a is the guard; the
  replay will show whether it is enough.
- "What if I hit a tear" needs a component added, which the contract already has (`add`). "What if I
  go 7" is `level`. "What if I roll 30" is `goldChange`. These need no contract change. A what-if about
  something the engine doesn't model (positioning, a specific opponent) gets "the engine doesn't
  account for that" rather than an answer.
- The widget gets busier. The card shows the top changes only, with the rest under a toggle, in
  keeping with the 2026-12-24 trimming.

- **Player's reply (2026-12-24):**
  1. The step and its order are approved.
  2. A what-if is asked only with a leading phrase ("what if", "if I", "suppose"). No "Preview" button on
     replies.
  3. The card shows the new top comp plus up to 3 changes, with the rest under a toggle.
  4. "A or B?" (8c) waits for a later version, after 8b has been used.
  5. The player will type a `real-whatif` batch (around 40–60 messages) for evaluation. Claude drafts its
     labels; only the player confirms them.

**2026-12-24: Two widget hint examples echo real-2 test rows (the player's call).** The player asked for
two more examples in the empty-chat hint: "ziggs 2 kobuko 2 elise 1 annie 1 yunara 1" (nearly the units of
confirmed r2001) and "bodyguard training on 2-1, level 4 with shojin slammed on zoe 2, taric 1, renekton 1,
sett 2 with an open rod" (the pattern of r2017 and r2004). Claude flagged the Project rule that the real
set is never used as prompt examples; the player chose to add them as written. They are shown to players
only and never sent to the model, so the eval stays clean. Watch for messages that copy them coming back
through "Copy as example": they shouldn't go into training or a new real batch.

**2026-12-23: Three red chips become neutral or amber tolerances (proposed by Claude; the player
confirmed the augment, `at` and prefix rules the same day, and reopened "already on the board").** Replaying every ft-v3 reply through the reducer from a fresh game, the red
(blocking) chips were: board full (real-2 19, synthetic-v2 60), `at` on a non-augment (12, 3), a unit
already on the board at those stars (7, 0) and an augment past the next open pick (1, 68). A red chip
blocks the whole reply until dropped, which is the right cost only for a real conflict.
- **Already on the board / galaxy already set:** a neutral no-op chip in any list, not just `set`. The
  model can't see the state, so "added jinx" for a held Jinx is a restatement, not a conflict.
- **Augment past the next open pick:** skipped with "X not added: add your 2-1 augment first"; the rest of
  the reply applies.
- **`at` on a non-augment:** ignored; the mention applies with an amber `(check: ignored "2-1")` chip.
- **Board full stays red:** applying it would mean choosing which unit to drop.
- **Prefix matches to augments and galaxies are asked** ("Did you mean Frontline Foundation for
  "frontline"?"); units, items and components still apply on a unique prefix. Found by a test: an
  unknown word often prefixes a long augment name.
- Contract section 2 (tolerances) and section 4 (step 5) updated.
- **Player's reply (2026-12-23):** rules 2 and 3 and the prefix rule are fine. On "already on the board":
  players can field several copies of the same unit, so adding one that's already there shouldn't be
  refused. The app's board holds one copy per unit (`board: UnitId[]` with stars keyed by unit id), so
  this is an open question (see Open questions).

**2026-12-23: The assistant is a floating chat widget, bottom right, on the Guided and Quick pages**
(player's call, with a reference layout: a collapsible chat window in the bottom-right corner).
- **Placement.** A launcher button in the bottom-right corner opens a chat window anchored there
  (about 380 × 560 px on desktop; a full-height sheet on narrow screens). It collapses back to the
  launcher. Replaces "a panel on the Quick page".
- **Persists across Guided (`/`) and Quick (`/quick`).** It is mounted once in the root layout, which
  Next keeps mounted across client-side navigation, so the conversation, any reply waiting in preview,
  and the loaded model survive switching pages. Both pages share one game store, so an update applied
  from the widget shows on either page. Not shown on About or comp pages (Claude's default; easy to change).
- **Loading is unchanged:** opening the widget (or focusing its input) is what loads the cached model;
  the launcher itself loads nothing. Closing it keeps the model until the idle unload.
- Everything else from the design entries below holds: chip-level preview and apply, the Beta label
  and wording, command routing, fallbacks, the number check, the copy action.

**2026-12-23: Command-only lines go to the quick bar, by whitelist; the panel ships as Beta**
(player's calls; changes the 2026-11-14 "every message goes to the model" decision and contract
section 2, step 0).
- **Routing.** A line goes to the quick bar only if every token matches a whitelisted command
  pattern (contract section 2, step 0). Not "contains no resolved names": with that test a typo like
  "akli 2" would resolve nothing, be routed, and become gold 2. Lone bare numbers stay with the model
  at first (ft-v3 is exact on real's "70" and "40g"); a bare number next to another command (`n 38`,
  the quick bar's most common line) is routed. Based on the failure mode (undo and next silently
  dropped), not on the 8-vs-6 count over 12 lines, which is too small to mean much.
- **Data v4 item:** ft-v3 must learn to flag `undo` and `next`, so commands inside longer messages work.
- **What gets scored:** the app-path eval scores router plus model as one system, since that is what
  players get. Model-only figures stay as before for comparison.
- **Beta label.** The panel is labeled Beta. Its main wording: "Usually gets most details right; check
  each chip before applying." The measured figures, model id and test-set sizes sit under a details
  toggle, without false precision (76 messages is roughly ±10 points on exact match). The figures are
  stored in config next to the pinned model id, so a model swap updates both in one place.
- **"Copy this example."** Copies a complete, pinnable record shaped like a real-test row: text, the
  corrected update, the model id, the app's data snapshot and date, `status: "draft"`. Clipboard only;
  nothing is sent. Only the player marks rows confirmed. These rows are a biased sample (mostly the
  model's failures, with labels anchored on its output), so they form their own batch for error
  analysis, never mixed into a randomly typed batch used for headline numbers, and never used for
  training or generator templates.
- Work starts on `assistant-panel`, off `main` after #30.

**2026-12-23: Step 7's design, from the player's review of the plan** (player's calls).
- **The preview is the only defense against wrong output.** Constrained decoding makes replies valid
  essentially always, so the quick-bar fallback only catches errors, never a valid but wrong reply.
  Nothing in the pipeline detects those; the player's review of the chips does. Green means "resolved
  and passed the schema", not "correct", and the UI must not present it as verified.
- **Chip-level apply.** Each chip in a reply's preview can be dropped by tapping it; Enter applies the
  rest as one undo step. Destructive chips are more prominent than additive ones: `clear` shows the
  replacement ("Board: 7 units → 5"), and `newGame` needs its own confirmation inside the preview.
  Checked in code: `useGame.reset` is `change(() => initial)`, one history entry, so it undoes in one step.
- **Resolve at apply time.** A reply waiting in preview is reduced against the state when it is
  applied, not when it was sent, so edits made in between (quick bar, guided page) are respected.
- **Fuzzy names only suggest.** "Did you mean …?" is a choice the player taps; a fuzzy match is never
  substituted, so a copied phrase like "frontline" can't quietly become a unit.
- **Empty replies** read "I didn't find anything to update (I can't answer questions yet)".
- **Loading.** Opt-in download. After that, the cached model loads lazily when the player first
  focuses the panel's input or opens the panel, never on page load (players are alt-tabbed out of
  live games, and the TFT client competes for the GPU). The model is unloaded after a long idle period.
  A WebGPU device-lost error rebuilds the engine. A message sent while the model is loading, or a
  request that takes longer than about 3 s, goes to the quick bar instead.
- **Capability check** requests a WebGPU adapter and checks `shader-f16` and buffer limits before
  offering the download, so no one downloads 700 MB to a browser that can't run it.
- **Pinned model.** Weights load from a fixed Hugging Face commit (`…/resolve/<sha>/`, which WebLLM
  0.2.88's `cleanModelUrl` keeps as given) and the model id includes the commit, so a later upload to
  the repo can't change the model for anyone, and the cache is versioned with it. ft-v3's commit:
  `2e9426513d96ef2bb80e2dd7ab5b9a00fca02eb9`.
- **Storage.** `navigator.storage.persist()` is requested on opt-in; a denial is handled, and a model
  the browser evicted shows "the browser removed the model" with a re-download button, not a silent
  re-download.
- **Number check** (measured below): numbers in a reply that the message doesn't support get an amber
  "check this" chip. They are flagged, never dropped.
- **Prompt parity is a required test:** the app's message builder must equal the `npm run ml:prompts`
  export byte for byte. Because the export is gitignored, that comparison runs locally (skipped in CI,
  like the existing data-dependent tests), and a CI test pins the app's path to `buildPrompt` with
  `PROMPT_VERSION`.
- **Required app-path eval:** a dev-only page runs `real` and `real-2` through the app's own bundled
  worker and writes predictions files for `npm run ml:score`. real-2 gives the first browser number on
  the current set.
- **Sequencing:** Phase 0 (bundling check) first; then the quick-bar reducer refactor as its own
  behavior-preserving PR with the quick-bar tests unchanged; then the assistant on top.

**2026-12-23: Step 7's assistant ships ft-v3 in its own chat-style panel, with WebLLM as an npm
dependency** (player's calls, after ft-v3 passed all four bars in the browser).
- Model: ft-v3 (`edhu8045/Llama-3.2-1B-dao-tft-ft-v3-q4f16_1-MLC`), prompt-v2, constrained decoding.
- UI: a chat-style panel of its own, not the quick bar's input. The quick bar stays as it is and is the
  fallback (project rule).
- Download: opt-in (already a project rule). The player was told it is ~705 MB, stored once per browser
  in the site's cache, removable.
- WebLLM: `@mlc-ai/web-llm` pinned to 0.2.88 (the version measured) from npm, bundled and lazy-loaded
  only after opt-in, instead of loading it from jsDelivr at runtime as the eval page does. Why: version
  locked and reviewed with the rest of the app, no third-party code served at runtime, typed and testable.
  Cost: bundling it in a Web Worker under Turbopack is unproven, so it is checked first.
- The EBNF grammar (decision 2026-12-18) is built ahead of time from the fixed schema, so the app doesn't
  load web-xgrammar at runtime. Weights still come from Hugging Face and the model library from WebLLM's
  prebuilt record.

**2026-12-23: Batch 2 reviewed and confirmed (76/76), with the player's calls from the review**
(contract rules 14, 14c, 18, 28; A46b).
- **Blind Box:** the augment it rolls into takes its selection. r2030 has Bulk Shipping at 2-1.
- **Neutrals:** "going into stage N neutrals" is round N-7, each stage's neutral round. The checker
  accepts it.
- **Item carrier:** a unit named as the player's item carrier is on the board.
- **Unlocked units** are on the board, and so is a unit played toward an unlock (Xayah for Wukong).
  - Not labeled: a unit only about to unlock, or one named as the purpose of holding an item
    ("annie holding a rod so tibbers is unlocked").
- **Rows changed in review:** r2030, r2052, r2054, r2055, r2056, r2059, r2071, r2074. Every other
  draft was confirmed as written.
- **Data v3 isn't affected.** The generator has no templates for neutrals, item carriers, unlocks or
  Blind Box. The model learns these only if later data adds them.

**2026-12-23: ft-v3 trains on data v3 (Set 19), not data v2** (player's call).
- **Why:** the app and batch 2 are Set 19, and data v3 has galaxies and the day's contract calls.
- **Config** (`finetune.ft-v3.config.json`):
  - Train and val are `train.synthetic-v3.jsonl` and `val.synthetic-v3.jsonl`; `data_version` is v3.
  - Checkpoint choice uses data v3's val split.
  - Test sets: `real-2` and `synthetic-v2` (Set 19) were added beside `real` and `synthetic-v1`
    (Set 18), so it still compares with ft-v1 and ft-v2.
  - Everything else is unchanged.
- **Prompt export** (checked in memory, not written): 19,992 train rows (8 match a real test
  message) and 1,000 val rows, pinned to `set19-2026-12-23`. It writes new file names, so data v2's
  `train.synthetic-v2.jsonl` is left as it was.
- **Order:** confirm batch 2, commit, then `npm run ml:prompts`. `real-2.jsonl` is written with
  confirmed rows only, so ft-v3's predict stage needs batch 2 confirmed first. Colab cells updated.

**2026-12-23: Data v3 and synthetic-v2 regenerated under the day's contract calls** (player's call;
settles the open question).
- The generator labels a stage tied to a non-augment ("got a bow at 3-2" → stage 3-2, rule 19).
  The test-only "pair of" template never applies to a unit (rule 7).
- Both changes sit behind a generator option, `newerRules`, which `npm run ml:data` turns on from
  data v3. Off, the generator reproduces data v2 byte for byte (checked: train `d3e1c328…`, val
  `c00c83c4…`).
- Data v3 and synthetic-v2 are repinned to `set19-2026-12-23`, the same archive as `real-2`.
  `set19-2026-12-22b` now pins nothing.
- **Why it was allowed:** synthetic-v2 was regenerated although "frozen", because no model had
  trained on it or been scored on it. Only the quick-bar baseline had run, and it was rerun.
  From now on it is frozen again.
- The old files are backed up outside the repo (they were gitignored, as are the new ones).

**2026-12-23: The player's calls on batch 2's judgment calls** (contract rules 7, 10, 13, 14b, 19 and
section 4; A47–A50).
1. **Opener:** "my opener is" / "opening" / "an X Y Z opener" gives the full board (clear board),
   even with fewer units than the level allows.
2. **Slammed:** "slammed" is craft even as a description. With no components stored, the item is
   just added (as the reducer already does).
3. **Stage:** a stage tied to a unit ("hit kai'sa 2 on 2-1") is now labeled; it used to be left out.
   - The assistant's reducer (step 7) skips a stage before the stored one, and sets it when none is
     stored.
   - The quick bar's typed `N-M` still sets any round, so players can correct a wrong one.
4. **Augment choice:** "a 3-2 augment choice of X" is the pick at 3-2.
5. **Pairs:** a pair of a unit is two copies, maybe on the bench, so the unit isn't labeled unless
   it's said to be on the board. "2 jinx" (A5) is unchanged.
6. **Forcing:** it puts its unit on the board. Units from galaxies and other augments go to the
   bench; items they come with are labeled.
7. **Trait names:** a bare trait name is its emblem. There are 21 new aliases in `aliases.json`;
   Ionic Spark is left alone because it is also an item's name.
- **Archive:** `set19-2026-12-23` was archived with the new aliases, and `real-2` was repinned to it
  while every row was still a draft. Data v3 and synthetic-v2 stay on `set19-2026-12-22b`.
- **Known mismatch with generated data (open question below):**
  - Calls 3 and 5 contradict the generator's `AT_NON_AUGMENT` templates (stage left out): 55 v3 train
    rows and 3 synthetic-v2 rows.
  - They also contradict the test-only `count.pair` template on a unit: 1 synthetic-v2 row.

**2026-12-23: Blind Box isn't tracked, augments a selection can't offer are skipped, and batch 2 says
Elise for Irelia** (player's calls).
- **Blind Box** (all five ids, Blind Box and Blind Box II tiers) is in a new hand-kept
  `src/data/untracked-augments.json`.
  - Why: it costs gold and gives a random augment one tier up, and tracking it would need a
    conditional 4th augment choice.
  - The app's selection pools leave it out, so pickers, completions and the engine never offer it.
  - Naming it gives a neutral "isn't tracked" chip that tells the player to enter the augment it gave
    and their gold.
  - "blind box" no longer asks which tier.
- **An augment a selection can't offer** ("Duplicator Deal on 2-1") is now skipped with a neutral
  chip, not a red one, so the rest of the line applies. An augment already taken, or a fourth pick,
  is still an error.
- **Labels don't change** (contract rule 28, A45, A46). Such augments are copied like any name,
  because which augments a selection offers and which the app tracks are game facts (core design
  rule). The app does the skipping.
- **The ML side keeps the game's raw pools.** `gameAugmentStages` and a catalog without the untracked
  list keep `CURRENT_DATA` equal to the archives, so data v3 regenerates byte for byte and no repin is
  needed.
- **Irelia → Elise** in batch 2's six rows (text and labels): Irelia isn't in Set 19.

**2026-12-22: Data v3 (Set 19) and a Set 19 synthetic test set, synthetic-v2** (player's calls:
v3 like v2 on Set 19; the test set gets new test-only phrasings for the data v2 features).
- `DATA_VERSION` is v3, pinned to `set19-2026-12-22b`; same templates and sizes as v2 (20,000 train,
  1,000 val, seed 1), plus galaxies.
- **synthetic-v2:** 2,000 examples, `ml-data/v3/test.jsonl`, made once on v3's first run and read back
  after (a rerun gives byte-identical train and val). Synthetic-v1's test pool predated the data v2
  features; 26 template groups (and the gold sources) had no test forms. Test forms were written for
  all of them from the contract rules, never from a real-world example, and synthetic-v2's test pool
  uses every data v2 feature (`newerTest`). So synthetic-v2 is not directly comparable to
  synthetic-v1: it is harder and broader. Synthetic-v1 and its forms are unchanged.
- Train and val keep out of both frozen test sets (`FROZEN_TESTS` in `generate.ts`). The eval harness
  scores either: `--test synthetic` (v1, Set 18) or `--test synthetic-2` (v2, Set 19).
- Knock-on: `npm run ml:prompts` now exports v3's train and val. **Don't run it before ft-v3's Set 18
  prompts are safe**: it overwrites `ml-data/prompts/prompt-v2/train.synthetic-v2.jsonl` (data v2's).
  Whether ft-v3 trains on v3 (Set 19) instead of v2 is not decided.

**2026-12-22: Galaxies join the contract and the app** (player's call). Set 19's galaxies (one per
game, changing it for everyone) are tracked.
- The list is hand-kept in `src/data/galaxies.json`: the player's 25 names. No public source lists
  them (tactics.tools, TFT Academy, Mobalytics, MetaTFT checked). Effects aren't stored.
- **Contract rule 27, no schema change:** a galaxy is a name in `set` ("the galaxy is golden gala" →
  `{set:[{name:"golden gala"}]}`), and the resolver decides it's a galaxy, as it already decides
  unit vs augment. The model never has to know galaxies; the prompt's name hints say `(galaxy)`.
  Rule 16b: a galaxy named as a gold source is labeled in `set` too. Set 18 archives have no
  galaxies, so Set 18 prompt exports and data v2 are unchanged (v2 regenerated byte-identically).
- App: the catalog, quick bar (a galaxy name sets it, `-name` clears it), store, saved-game check,
  an economy-step picker and the quick page's state panel know the galaxy. The engine applies the
  player's rules for each galaxy (`src/data/galaxy-rules.json`, engine-only, not part of the model's
  job): favored +0.15, slight +0.08, tiny +0.04 by style, unit, hero augment tier or emblems, or
  unplayable (e.g. Prismatic Opener rules out the 7 hero augment comps).
- Archives can hold `galaxies.json`. New archive `set19-2026-12-22b` (galaxies, and K/DA's star
  tiers); `real-2` repinned to it, still before any batch 2 row. The generator has galaxy templates
  (train, val and test forms) and a galaxy scenario, drawn only when the data has galaxies.

**2026-12-22: The app moved to Set 19 on the `set-19` branch; `real-2` is repinned to it** (player's
go-ahead).
- Data: the snapshot and augment pools come from tactics.tools (`npm run fetch-tactics-set`), comps
  from TFT Academy's Set 19 tier list (`npm run fetch-comps`, now reading its API, ids matched
  ignoring case), item stats from tactics.tools. The 12 Set 18 hand-written comps and their
  `comp-augments.json` entries were removed; `reconcile-data` carried over the ~60 augments and
  aliases whose names survived. The daily workflow runs `fetch-tactics-set` instead of `fetch-data`.
- Archived as `set19-2026-12-22`, and `real-2` repinned to it before any batch 2 row existed.
- **The generator now always builds a data version from its own archive** (`generate()` defaults to
  `DATA_SNAPSHOTS[DATA_VERSION]`; `render.ts` reads recipes from the vocab's catalog). This replaces
  the earlier guard that refused to run when `src/data/` had moved on. Data v2 regenerated on the
  Set 19 branch is byte-identical to the committed v2.
- `DATA_VERSION` stays v2 and ft-v3 still trains on it (Set 18 names). Set 19 training data would
  be a v3 pinned to `set19-2026-12-22`; not decided.
- The engine, quick-bar and app-prompt unit tests, and the generator's name tests, now read the Set
  18 archive instead of `src/data/`, with their assertions unchanged. They test behaviour, and their
  fixtures name Set 18 things. Live-data validation (comps, aliases, augment pools) stays on Set 19.
- Rakan (a Set 19 7-cost) takes one slot but puts two extra copies of himself on the board. Dao TFT
  ignores the copies (player's call): comps list him once, `fetch-comps` keeps each unit's first
  entry in a guide's boards, and batch 2 labels should count him as one unit.
- K/DA's level is the total star level of its units, not their number (player's note: a 2-star
  Lillia and a 1-star Neeko make 3 K/DA, as does a 3-star Lillia alone). The snapshot keeps its
  star-level tiers with `countsStars: true`, and the board's trait list adds star levels for it.

**2026-12-22: Batch 2 (`real-2`) is typed in Set 19 terms, on the `set-19` branch** (player's call;
replaces "batch 2 is typed here in Set 18 terms" in the pinning entry below).
- Order on `set-19`: switch the app's data to Set 19; archive it (`npm run ml:archive-snapshot -- --id
  set19-<date>`); repin `real-2` in `REAL_TEST_SNAPSHOTS` to that archive; only then type batch 2.
  `real-2` stays pinned to `set18-2026-11-14` until the archive exists, and is never repinned once it
  has confirmed rows.
- Set 19's data source (2026-12-22): Community Dragon had no Set 19 (live and PBE both stopped at
  Set 18), so `npm run fetch-tactics-set` builds the snapshot and augment pools from tactics.tools
  (`ap.tft.tools/static/s19/data.js`, plus the units and traits pages for costs, traits and
  breakpoints). Its mapping was checked against known data: recipes agree with Set 18 on all 39
  shared items, tiers agree with the hand-checked Set 18 pools, and `picks` matches the rounds the
  augments page shows. It hasn't been written to `src/data/` yet: the hand-kept comps, aliases and
  comp augments still name Set 18 ids and would fail the data checks. The Set 19 archive and the
  `real-2` repin wait on that.
- Knock-on: ft-v3's train prompts are exported after batch 2 exists (decontamination), so ft-v3 now
  waits on the Set 19 data work. ft-v3 still trains on data v2 (Set 18). Scored on `real-2`, it will
  also show how a Set 18 fine-tune handles names it never trained on.

**2026-12-22: Each test set is pinned to the game data it was made with** (player's call, ahead of a
possible move from Set 18 to Set 19).
- Why: every eval path read names from the live `src/data/`, through `buildVocab()`. After a set change
  a Set 18 test set would lose its "Names in the message" hints, the scorer's quick-bar-line category
  would shift, and the checker would flag every name. Scores before and after the change would stop
  being comparable.
- How:
  - `ml-data/snapshots/<id>/` holds a committed copy of the name-bearing files (`snapshot.json`,
    `aliases.json`, the three augment pools) and a manifest with their sha256. `scripts/ml/snapshots.ts`
    loads one with the app's own checks and refuses a mismatch. `npm run ml:archive-snapshot -- --id <id>`
    makes a new one and never overwrites.
  - `buildVocab(data)` takes the bundle; with no argument it still reads `src/data/`.
  - Pins live next to each test set's definition: `SYNTHETIC_TEST_SNAPSHOT` (`testsets.ts`) and
    `REAL_TEST_SNAPSHOTS` (`real-test.ts`). `synthetic-v1`, `real` and `real-2` are all pinned to
    `set18-2026-11-14`.
  - Pinned: test prompt export (its header now records `snapshot`), the quick-bar baselines, the
    scorer's categories, `loadTestSet`'s check and `npm run ml:check-real`.
  - Data versions are pinned too (`DATA_SNAPSHOTS` in `scripts/ml/generate.ts`; v1 and v2 →
    `set18-2026-11-14`). Train and val prompt export reads names from the pin and refuses data whose
    manifest records another snapshot. The generator still reads the live `src/data/` (`render.ts`
    uses the catalog directly), so `npm run ml:data` refuses to write a version whose pin no longer
    matches `src/data/`.
- Rules: set a new test set's pin before making it, and never change a pin once the set has confirmed
  rows. If the data moves to a new set before batch 2 is typed, archive it and repin `real-2` first.
- **Set 19 will be done on a separate branch** (player's plan). This branch stays Set 18: batch 2 is
  typed here in Set 18 terms, pinned to `set18-2026-11-14`, and ft-v3 trains on data v2. The Set 19
  branch, after updating `src/data/`:
  1. `npm run ml:archive-snapshot -- --id set19-<date>`;
  2. bump `DATA_VERSION` to v3 and add `v3: "set19-<date>"` to `DATA_SNAPSHOTS` (`ml:data` refuses
     otherwise), then regenerate;
  3. leave every existing pin alone. Set 18 test sets keep scoring with Set 18 names.
  4. Generator tests (`scripts/ml/generator.test.ts`) and the app's `src/assistant/prompt.test.ts`
     name Set 18 things against the live data, so they will need Set 19 names there. The eval tests
     read the Set 18 archive and should pass unchanged.
  5. Decide, as separate questions, whether to type a Set 19 real batch (a new file, pinned to the
     Set 19 archive) and whether Set 19's mechanics need contract changes.
- Known limit: prompt-v1's preamble puts candidate names in its example turns. After a set change, a
  pinned prompt-v1 test export could differ from a prompt-v1 training preamble built from current
  data, and the predict stage would refuse it. prompt-v2's preamble is fixed text, so it isn't
  affected.
- Not decided here: what a Set 19 model needs (regenerated data, a Set 19 real batch, any contract
  changes for new mechanics).

**2026-12-20: Next work is accuracy: data v2, then ft-v3 on it** (player's call after ft-v2 passed all
four bars on real in the browser, at 8 points lower exact match than ft-v1). Builds on the round
approved 2026-11-25 (`docs/ml-error-analysis.md`, proposals 2–4). Three choices, all the
recommended option:
- **Real-only categories: a contract audit now, in data v2.** Go through `docs/ml-state-contract.md`
  rule by rule, without reading real-set texts, and generate whatever the contract defines that data
  v1 doesn't (questions, sources, slam onto a unit, reforge, partial boards are expected to come up,
  but only as the contract defines them). This resolves proposal 6 in favour of the audit part of
  option (a).
- **ft-v3 trains with ft-v2's settings plus val tracking.** Same prompt-v2, LoRA, optimizer,
  epoch, schedule and seed, so ft-v2 vs ft-v3 measures the data. New: greedy exact match on a held-out
  val pool every 250 steps, keeping the best checkpoint. No shorter schedule this round.
- **A fresh real batch.** The 162-message set has been read twice for error analysis, so its scores
  overstate generalization. The player will type 50–100 new messages without looking at the old
  ones; Claude drafts labels and the player confirms them. Results on it are reported separately.
  Same never-dos as the first set.

**2026-12-20: Data v2's design** (follows the accuracy decision above; built by Claude, not yet trained on).
- **Wider train pools:** 273 train templates against data v1's ~80, about 8–12 per slot: scalar cues,
  frames, verbs, star and count forms, articles, joiners, openers, closers, distractors. Written from
  the contract and ordinary paraphrase. No test-pool form was copied, and no real-set text was looked at
  for this (the contract's own example sentences weren't copied either, since some came from real
  labeling).
- **Both preposition roles in train** (C1): `took/got X on S` links an augment; `I'm at S` / `we're
  at S` marks the stage.
- **Coverage gaps listed before results:** gold changes (sales with a price, orbs, rolling, xp, buying
  for a price, sums, a stated total wins), HP changes, new game, undo of the last entry and "…, undo",
  out-of-range level, gold, HP, stage and stars (left out), "I'm at N", vague amounts, counts on units,
  "no X", numbered augments typed with digits.
- **Contract audit:** item and unit sources (rule 14b, including an augment as the source), a stage
  linked to a non-augment (19), slamming onto a unit with and without a star level (14), reforges and
  augments that change an item (11), "don't have X because I made Y" (11), partial boards (13), more
  questions, plans and deferred things (21), "next round" inside a story (25), keyboard mash (4).
- **A val pool** (73 templates) that neither train nor test uses, for choosing a checkpoint. A slot with
  no val form borrows train's, so val is held out in most slots, not all.
- **The synthetic test set stays `synthetic-v1`**: data v2 writes only train and val, and never repeats
  a v1 test text. `scripts/ml/eval/testsets.ts` pins it (`SYNTHETIC_TEST_VERSION`).
- **Decontamination at prompt export:** a generated train or val row whose text matches a real-set
  example, exactly or nearly, is left out of the training prompts, and the header lists it. Found
  while checking: data v2 matched 6 real texts (4 new) and **data v1 matched 5, which ft-v1 and ft-v2
  trained on**. This is done in `scripts/ml/eval/prompts.ts`, never in the generator, which still
  doesn't read the real set. It only removes rows.
  - So batch 2 should be typed before ft-v3's prompts are exported; otherwise its overlaps can't be
    removed.
- **Fixed:** the data v1 trailing-space bug. A typo could delete a one-letter word ("Makeshift
  Armor I" → "makeshift armor "). Typos no longer touch one-letter words, and the generator now
  refuses any label the schema would change.
- **Resolver:** contract rule 2 matches numbers either way (roman or arabic), so `resolveName` now
  retries a trailing 1–3 as a roman numeral. The app's resolver needs the same in step 7 (added to the
  contract's step 7 list).

**2026-12-20: ft-v3 chooses its checkpoint by val-pool exact match** (implements the accuracy
decision's training choice).
- `finetune.py`: with `data.val_prompts`, every `eval_every_steps` (250) it greedily decodes 256
  rows of the val split (`data.select_examples`) and scores exact match as the scorer does (names
  normalized, mentions in any order, invalid never exact). Each scored step's adapter is saved to
  `evals/step-N/`, and the best becomes `adapter/` (a tie goes to the later step). Resuming is
  safe: the choice is made at the end, from the log and the saved adapters.
- Configs without `val_prompts` (ft-v1, ft-v2) behave exactly as before.

**2026-12-18: prompt-v2 is a one-line system message plus the user turn, and ft-v2 retrains on it with
nothing else changed** (player's call, choosing the shortest option over "instructions, no examples").
- Why: bar 4 failed on an M5 MacBook Pro (median 2.44 s), with prefill of prompt-v1's ~1,760 tokens
  taking 2.25 s of it. The bar-miss rule says to try a shorter prompt first.
- Measured with the Llama 3.2 tokenizer: prompt-v1 is 700 tokens of instructions plus 1,022 of
  examples plus ~31 for the message. Dropping only the examples would leave ~740 tokens, about 1.1 s
  on the M5, which is likely over 2 s on a mid-range laptop.
- prompt-v2 is `SYSTEM_PROMPT_V2` (one sentence: the task, and "one JSON object and nothing else"),
  then the unchanged user turn (names found, then the message). Median 69 prompt tokens on real
  (max 160) and 88 on train (max 228). The fine-tune carries the rules.
  - Accepted cost: rare fields the generator doesn't cover (`goldChange`, `hpChange`, `newGame`) lose
    the written instructions. ft-v1 had them in its prompt and still got `goldChange` 0 of 20 on
    real, so data v2 is the fix for those either way.
- Code:
  - `src/assistant/prompt.ts` keeps prompt-v1 (`SYSTEM_PROMPT`, `EXAMPLES`) so earlier runs can be
    reproduced. `PROMPT_VERSION` is now prompt-v2, which the app sends.
  - `promptPreamble` and `buildPrompt` take an optional version, and the preamble is returned as a
    fresh array.
  - `npm run ml:prompts` writes `ml-data/prompts/<version>/`; `-- --prompt prompt-v1` reproduces v1.
    The schema file stays at `ml-data/prompts/state-update.schema.json`.
- ft-v2 (`scripts/ml/train/finetune.ft-v2.config.json`) differs from ft-v1 only in:
  - the prompt files and `prompt_version`;
  - micro-batch 16 × 1 instead of 4 × 4. The effective batch is the same 16, and `finetune.py`
    treats the split as a runtime key;
  - predict batch 32, convert on the CPU, and its own upload repo.

  Same data v1, seed, LoRA, optimizer, epoch and schedule. So an ft-v1 vs ft-v2 difference measures
  the prompt alone. The approved round's other items (data v2, checkpoint choice) come after.
- The base model isn't rerun on prompt-v2: without instructions it has no way to know the format.
  Its prompt-v1 results stay the comparison for "prompting alone".

**2026-12-18: In the browser, constrained decoding passes a compact EBNF grammar, not the JSON
Schema** (follows from the abort below; applies to the browser eval now and to the app in step 7).
- `response_format: {type: "json_object", schema}` fails for our schema: `GrammarMatcherInitError:
  ... Aborted()`, in the player's browser and reproduced in Node with web-xgrammar 0.1.27 and the
  real Llama tokenizer.
  - WebLLM compiles it with free whitespace (max 16) and, since it leaves `indent` unset, indent 2.
  - That expands the grammar to about 1 MB of EBNF, against 75 KB compact. Compiling it against the
    128k-token vocabulary aborts after about 10 s.
- Instead: web-xgrammar 0.1.27's own converter, `Grammar.fromJSONSchema(schema, false, -1, [",", ":"],
  true)` (in the JS binding, -1 means no indent). The resulting EBNF goes to WebLLM as
  `response_format: {type: "grammar", grammar}`.
  - It compiles in about 2 s.
  - It accepts all 2,162 of Python's constrained ft-v1 outputs and exactly the free outputs
    Python's grammar accepts (148 of 162 real, 1,793 of 2,000 synthetic).
  - So in this check, browser and Colab constrain identically.
- The eval page builds the EBNF in the browser from the schema file, loading web-xgrammar 0.1.27
  from jsDelivr. How the app gets it (at build time or at runtime) is decided in step 7. Bump
  web-xgrammar together with WebLLM.

**2026-12-18: Step 7 starts with a browser eval page, before the assistant module** (player's go-ahead
after ft-v1-json passed bars 1–3 provisionally).
- Why first: WebLLM loading (step 1), browser speed (bar 4) and WebLLM's own grammar are each able
  to block shipping, and none of them needs a new model.
- `experiments/browser-eval/` is a static page like the export test's:
  - it pins WebLLM 0.2.88 and runs the engine in a Web Worker, as the app will;
  - it copies the prebuilt `Llama-3.2-1B-Instruct-q4f16_1-MLC` record with ft-v1's weights URL;
  - it sends the prompts file's preamble plus each user turn as chat messages, greedy, max_tokens
    256, one request at a time.
- Output:
  - a predictions file with `predict_hf.py`'s header, which `npm run ml:score` reads unchanged;
  - per-message timings (end to end, TTFT, prefill and decode tok/s, finish reason). The summary
    and the GPU and browser go into the header's `notes`.
- One untimed warm-up request first, because bar 4 is measured with the model loaded. It absorbs
  shader setup and the grammar compile.
- System names: `llama-3.2-1b-ft-v1-webllm-json` (constrained) and `-webllm` (free). The page refuses
  a mismatch, as `predict_hf.py` does.
- **Found while building it:** WebLLM 0.2.88 compiles a `response_format` schema with
  `compileJSONSchema(schema, anyWhitespace=true, indent, separators, strict=true, maxWhitespace=16)`,
  using `@mlc-ai/web-xgrammar` 0.1.27, read from the package source. So the browser grammar allows
  free whitespace, unlike Python's compact grammar (xgrammar 0.2.9). The 2026-11-25 entry's "must
  match" can't hold through `response_format`.
  - That compile aborts in the browser for our schema (player's first run; see the decision below).
- Each request resends the whole ~1,800-token preamble. WebLLM keeps its KV cache only when a
  request continues the previous conversation, which a new message never does. So the timing
  includes full prefill, as the app would have unless step 7 adds prefix reuse.

**2026-11-25: Schema-constrained decoding uses one JSON Schema, generated from the contract and
shared by Python and the browser** (the player approved the next round, starting with this).
- `src/assistant/json-schema.ts` builds it from `StateUpdateSchema` with zod's JSON Schema export.
  Limits, enums and the stage form can't drift from the contract. `npm run ml:prompts` writes it
  to `ml-data/prompts/state-update.schema.json`. In step 7 the app passes the same schema to
  WebLLM's `response_format`.
- The zod refinements are written out as `anyOf` / `enum` alternatives, so constrained output
  passes the contract apart from one rule JSON Schema can't express, a repeated name in a list:
  - undo alone and newGame alone;
  - one variant per gold/goldChange and hp/hpChange pairing;
  - non-zero changes;
  - a mention gets count, stars or at, at most one;
  - `clear` gets every order of distinct categories (64 lists).
- Names get a pattern of 1–40 characters, with no control characters, `"` or `\`. xgrammar's
  default string rule let raw control characters through, which isn't valid JSON (found in a CPU
  random walk; experiment log).
- Python: `predict_hf.py --json-schema` uses xgrammar through a small logits processor of our own
  (one matcher per batch row), not xgrammar's contrib integration, whose API varies between
  versions.
  - Output is compact JSON with keys in contract order, the training-target form, with no free
    whitespace.
  - A constrained run must use a system name ending in `-json`, so it's never confused with a free
    run.
- Known effect: the grammar fixes key order. 31 of ft-v1's 2,162 valid outputs had keys out of
  contract order (e.g. `gold` before `level`), so constrained decoding can change those replies,
  not only the invalid ones.
- The browser's grammar settings (separators, whitespace) must match these; check in step 7.

**2026-11-24: ft-v1 misses the pass bar (schema-valid); error analysis done, next round proposed,
not approved yet.** Details are in `docs/ml-error-analysis.md`.
- Real-set mismatches were read for the first time, at the player's request; earlier runs kept them
  unread. They are reported, but generator changes come only from the synthetic set and from gaps
  already listed in the open questions before any fine-tune result. Real-only failure categories
  (questions, item sources, slam onto a unit, reforge, partial board: 36 rows) are left for the
  player to decide.
- Main finding: 797 of 809 synthetic failures involve a held-out test-pool phrasing. The train pools
  have only 2–4 forms per slot, and ft-v1 memorized them: val loss was 0.004 by step 250, on val
  rows from the train pool.
- One conflict between the pools: in train, `on S` is a stage; in test, `picked X on S` is an
  augment's `at`.
- Proposed order (not run):
  1. schema-constrained decoding for ft-v1 and the base model, which the bar-miss rule requires
     first;
  2. data v2 with much wider train pools, both preposition roles, and a third held-out val pool,
     keeping synthetic-v1's test pool frozen;
  3. data v2 coverage of the gaps already listed (`goldChange` and the others);
  4. choosing the checkpoint by val exact match, with a shorter run;
  5. scoping the quick-bar extension comparison.
- No contract rule changes. A prompt-v2 listing all cue forms isn't proposed, because it would void
  synthetic-v1 as a held-out measure.

**2026-11-22: Pass bar for a fine-tune, set before any fine-tune result is seen** (player's call;
numbers proposed by Claude). A fine-tune ships to step 7 only if it meets all four. It isn't moved
after results arrive; changing it needs a new dated entry that gives the reason.
1. **Real-world set, exact match ≥ 35%.** That is `quickbar`'s 24.7% plus 10 points. With 162
   examples, differences under about 7 points could be noise, so a smaller gain doesn't count as
   clearly better.
2. **Real-world set, micro precision ≥ 36.7%** (`quickbar`'s). Recall must not come from
   over-predicting, the base model's failure (19.9% precision).
3. **Schema-valid ≥ 95% on both test sets.** The base model reached 88%.
4. **Browser speed: median ≤ 2 s per message** on a mid-range laptop, from sending the message to
   the full reply, with the model already loaded (WebLLM, `q4f16_1`). Measured in step 7. Until
   then a fine-tune can pass 1–3 only provisionally.

The synthetic test set is reported next to these but doesn't gate: its phrasings come from the
generator's own templates. A fine-tune whose synthetic exact match is below `quickbar`'s 17.9%
still points to a pipeline bug, and is investigated before anything else.

**If a fine-tune misses**, the default isn't more training. First compare it with two cheaper
options: extending the quick bar to common plain-text forms, and WebLLM's schema-constrained
decoding on the base model. Then decide which to pursue. If only bar 4 fails, try a shorter prompt
(prompt-v2) first.

**2026-11-19: The fine-tune trains on the app's prompt exactly: prompt-v1, preamble included**
(player's call: "training matches production exactly"; this settles the open question about it).
- `npm run ml:prompts` now also writes `ml-data/prompts/train.synthetic-v1.jsonl`. Each train row's
  prompt comes from the app's own `buildPrompt`, with its target. The header records the prompt
  and data versions, the train file's sha256 and the generator manifest. Python renders the rows
  with `predict_hf.py`'s `render()`, the function the eval uses, never a copy.
- Cost: the 14 example turns make the prompt long. Measured with the Llama 3.2 tokenizer: 1,807
  tokens per example on average (max 1,979), 26 of them reply, 35.7M tokens per epoch. A shorter
  prompt-v2 would train about 5× faster and cut the browser's prefill. That would be a new prompt
  version for both app and training, so it isn't done here.
- The target is the label as the app's schema reads it (`StateUpdateSchema.parse`, then the
  canonical serializer). In data v1 this changes one row: `train-012836` labels
  `"makeshift armor "` with a trailing space, which the schema trims. It's a generator bug, still
  unfixed, because fixing it changes data v1 (open questions).
- Training (all in `finetune.config.json`):
  - LoRA r 16, alpha 32, dropout 0.05, all-linear (lm_head stays tied and untrained);
  - 1 epoch, AdamW at 2e-4 with cosine decay and 3% warmup, effective batch 16 (4 × 4), clip 1.0, seed 1234;
  - fp32 master weights with fp16 autocast and a grad scaler, because a T4 has no bf16;
  - gradient checkpointing on.
- Loss is on the reply tokens only, ending with `<|eot_id|>`, and logits are computed only at those
  positions. Full logits over the prompt would take several GiB per row; the same problem hit the
  eval runner.
- 256 validation rows are held out from the **train** split by the seed. Their loss is logged, and
  the merge stage checks 16 of them. The test sets are read only by the predict stage.
- Reproducibility: the run saves `config.json`, `data.json` (versions, hashes, val ids),
  `train_log.jsonl` and `training.json` next to the adapter. A config change that would alter
  training is refused for an existing run. Checkpoints go to Drive every 50 steps, and a rerun
  resumes from the last one.
- Merge runs in fp32 and saves in bf16 (the export test merged in bf16), so the merge adds no
  rounding of its own.
- Predictions come from the merged bf16 model through `predict_hf.py`, the same runner as the base
  model, as system `llama-3.2-1b-ft-v1`. The predict stage refuses test prompts whose preamble
  differs from the one trained on.
- Convert and upload are the export test's code (layout check against the prebuilt repo, config
  and tokenizer copied verbatim, repo name must start with `Llama`, "Built with Llama" card). The
  card adds `dao-training.json`. These steps are **not proven** yet: the Llama export test hasn't
  been run (experiment log).

**2026-11-19: The prompt is the message plus the names found in it, built by app code** (player's
call: TypeScript, since the app uses it at runtime; candidates by deterministic fuzzy matching,
aliases first; never the whole snapshot). This changes the contract's "Prompt input" (section 1):
the model now sees candidate names, but still no ids, catalog or state.
- `src/assistant/prompt.ts`, `PROMPT_VERSION` prompt-v1. `buildPrompt` returns chat messages: a
  system message (the contract condensed: fields, lists, mention parts, rules), 14 examples as
  earlier chat turns, then `Names in the message: "ie" = Infinity Edge (item) …` and
  `Message: <text>`. A typo match reads "maybe …"; ambiguous names list up to 3 options.
- Candidate matching (`findCandidates`). At each word it tries tiers in order, longest run first, as
  the quick bar does:
  - exact: alias, name, plural, or a trailing 1–3 / i–iii read as a numeral;
  - then, per run length, a unique prefix of 3+ letters (never a single-word augment) and a typo
    (1 edit at 5–7 letters, 2 at 8+, aliases before names; adjacent swaps count as one edit).
  - Quick-bar commands, signs, attached star digits and `x2` are never part of a name. Cue words,
    verbs and other stopwords are never a name on their own, and runs don't cross commas.
- The matcher was tuned on the synthetic **train** split only (recall of labeled names 97.8% →
  99.4%). The real-world test set's misses were not looked at, so its recall is a report, not a
  tuning target.
- Examples: 13 copied verbatim from the train split (ids in the code, checked by a test), so they
  use only train-pool phrasings. One more, for `goldChange` and `hpChange`, is written from
  contract rules 16b/17b, because the generator has neither yet. Tests check that no example equals
  a real-world or synthetic test text. "u" was dropped as an example because it is also a
  real-world test text; the instructions cover undo.
- The prompts file stores the preamble once in its header, and each row holds the final user turn.
  `predict_hf.py` renders the messages with WebLLM's `llama-3_1` conv_template (a leading system
  message replaces the default one, as in WebLLM's chat API), decodes greedily, and writes raw
  outputs.
- The first Colab full run (batch 16, T4) ran out of GPU memory: a 6.52 GiB allocation, matching
  the fp16 prefill logits for 16 prompts of about 1,700 tokens over the 128k vocabulary. The runner
  now asks `generate` for the last position's logits only (`logits_to_keep=1`), and splits a batch
  in half on out-of-memory. The batch sizes actually run are recorded in `notes`.
- The re-run still ran out of memory at 16, with allocations matching full prefill logits again, so
  `logits_to_keep=1` had no effect in that `transformers` version (cause not known yet). Batches of
  8 succeeded. So the default batch size is now 8, and after an out-of-memory error the runner keeps
  the smaller size for the rest of the run instead of failing at the larger size on every batch.
- Known differences from the browser: Python runs fp16/bf16 Hugging Face weights, not WebLLM's
  q4f16_1. Batches are left-padded (batch size recorded in `notes`). So a browser run can still
  differ.

**2026-11-19: Eval harness: prediction and scoring are separate, and one TypeScript scorer scores
everything** (`scripts/ml/eval/`, formats in `ml-evals/README.md`).
- Every system writes a predictions JSONL: a header with the system, the test set and the sha256 of
  the test file, then `{id, output}` rows with the raw output text. Python and browser runs follow
  the same format.
- The scorer parses each output with `StateUpdateSchema`, so every system is judged by the app's own
  schema. It refuses predictions made on another version of a test set, and missing, extra or
  repeated ids.
- Metric definitions (scorer v1; bump `SCORER_VERSION` if one changes):
  - Names are compared after the quick bar's `normalize()`, the key the app resolves with. A
    verbatim exact match is reported too.
  - An invalid output is scored as `{}` and is never an exact match.
  - Precision and recall are per field: per scalar, per `clear` category, and per mention within
    the same list. A wrong scalar value counts as both an FP and an FN.
- Categories come from the gold label and the text, so both test sets break down the same way.
  The text categories are quick-bar line (rule 22, approximated with `parseQuick`) and question.
  Synthetic rows also get their generator's mode and scenario.
- The quick-bar line detector agrees with the generator's own `mode` on 1,991 of the 1,999
  synthetic test rows that are plain or quick. The 8 quick lines it misses have typos the quick
  bar can't read. The one undo row ("u") is detected as a quick-bar line.
- Results go to `ml-evals/results/<testSet>/<system>.scorer-v1.<timestamp>.json`. They are
  committed and never overwritten.
- Real-set results keep every mismatched row for error analysis. Synthetic results keep only
  `mismatchCount` (player's call: about 1 MB per run otherwise). The full copy goes to
  `ml-data/eval-results/` (gitignored), named in `mismatchesFile`, and can be regenerated from
  the predictions.
- The quick bar's private `parse` is now exported as `parseQuick`, with each name as typed.
  `runQuick` is unchanged.

**2026-11-19: Two rule-based baselines** (player's call). The quick-bar parser is read as a contract
label by rules 22–25: a plain name is `craft`, `+` is `add`, `-` is `remove`, a bare number is gold.
- `quickbar` is primary and app-faithful: any word the quick bar can't read gives `{}`, because the
  app applies nothing when a chip is red.
- `quickbar-lenient` drops those words and keeps the rest.
- By design, neither predicts `set`, `clear`, `newGame`, `goldChange`, `hpChange` or `at`. Both read
  "akali 2" as gold 2, as the quick bar does. Neither has game state, so state checks are skipped.

**2026-11-19: Schema additions and rulings from reviewing batch 5** (player's calls).
- New fields:
  - `hpChange` ("lost 15 hp" → −15; a stated total wins);
  - `newGame` ("new game" → `useGame.reset()`, alone, like `undo`).
- Gold from an orb or a portal is a `goldChange` ("+10 gold from gold subscription" → +10). The
  portal itself isn't recorded, because portals aren't supported yet. Gold with no stated source
  ("+10 gold") stays deferred.
- Buying a unit puts it on the board for now ("bought vi" → add vi). Units from a carousel or orb
  go to the bench.
- The gold cap is 250, in `quick.ts`'s `MAX_GOLD` and the contract's `LIMITS`. It's arbitrary: more
  is possible but very unlikely.
- Undo of the last entry or round ("undo the last entry i made") is undo. Undo of a specific thing
  is still deferred.
- Units gained from a carousel or orb go to the bench, so they aren't labeled unless the player
  says they're on the board (rule 14b). This reopened r0048, r0050 and r0051; the HP ruling
  reopened r0034, and the undo ruling r0036.
- The generator's "lost 12 hp" aside (labeled `{}`) contradicted `hpChange`, so it was removed and
  the data regenerated.

**2026-11-19: Rulings from the fifth real-test batch** (player's calls).
- "undo" given as a command on its own after an explanation ("…, undo") is undo. "next round"
  inside a story isn't next (rule 25).
- Reforging, and an augment that changes an item, are remove plus add (rule 11). "don't have X
  because I made Y" is just the craft, which uses X up.
- An augment named as the source of something is recorded in `set`, an upsert (rule 14b). Other
  sources (carousel, orbs, krugs) still aren't.
- 3 copies on the board → ★2, 9 → ★3; bench copies aren't counted (rule 7).
- Slamming a component onto a unit, a round just played ("lost on 3-7"), and "and some other units"
  after "my board:" change nothing, or don't clear the board.

**2026-11-19: Unknown names are the app's job, not the model's** (player's call; reverses the
same day's "don't record names that aren't in the set"). Dropping Bel'Veth or "shooga booga" would
need the model to know the current set's roster, a game fact that changes every set. So the model
copies every name as typed and leaves out only gibberish. The app's resolver then suggests close
names ("did you mean Kraken's Fury?") by spelling or a shared word, or drops the name with a
notice. The rest of the update still applies, and a `clear` whose mentions were all dropped is
skipped. No alias is added for old names like "kraken slayer". r0009, r0016 and r0042 are labeled
as typed again (draft). Resolver work is in step 7.

**2026-11-19: Rulings from the fourth real-test batch** (player's calls).
- "to level to N" and "to go N" after buying xp are level (rule 15).
- "used N gold" is spending, and present tense ("spend 20 in rolls") is a report (rule 16b).
- "rolled to N" is a total, like "rolled down to N".
- Gibberish isn't labeled (rule 4), and (later reversed, see above) neither is an augment that doesn't exist and has no clear
  match, even inside "my augments are". When nothing is left, the frame's `clear` is dropped too.
  r0042 is now `{}` and back to draft. Extended to units and items: r0009 drops Bel'Veth and r0016
  drops Skarner (both back to draft). A misspelling or a known old name is a clear match, so it is
  still labeled.
- r0088 was dropped as a near-repeat of r0029; its id isn't reused.

**2026-11-18: Rulings from the third real-test batch** (player's calls).
- A statement next to a question is labeled ("hit a sivir 2, what should I do now?" → add Sivir ★2).
  Holdings inside a question still aren't (r0023). This matches the synthetic data, which already
  labels statements and drops question asides. The checker's question warning now says to label
  only statements outside the question.
- Where something came from isn't labeled, even when it's a unit name: "from kruggs", "from my blue
  orb" (new rule 14b).
- Two new forms: "health N" is HP (rule 17), and "2 x chain" is a count (rule 6).

**2026-11-14: Gold changes from selling, rolling and buying are tracked** (player's call, contract
rule 16b). New field `goldChange` (−200 to 200, never 0): a sale's price is a gain; gold spent rolling
or buying units or xp is a cost. It's labeled only when the amount is stated in gold ("rolled 30",
not "rolled 3 times"), so the model never does arithmetic beyond summing. A gold total in the same
message wins, and the schema rejects `gold` with `goldChange`. The app adds it to the stored gold,
clamped to 0–200 (step 7). Other relative changes ("+10 gold", "lost 12 hp") stay deferred.
This reverses the earlier "rolled 50 gold changes nothing" ruling on r0025.

**2026-11-14: A question is labeled `{}` as a whole, even when it mentions holdings** (contract
rule 21, player's call on r0023). "what items for yi given that I have a guinsso" updates nothing.
The checker now treats a message that opens like a question ("what", "should", "can"…) as one, not
only text with a "?". Also from this batch: "leveled (up) to N" is level (rule 15), and "rolled 50
gold" changes nothing (later reversed: see the gold-change entry above).

**2026-11-14: A bare list adds to the stored components and items; it no longer replaces them**
(player's call, contract section 2). "2 bows sword" with 1 bow stored gives 3 bows and a sword.
For components and items `set` now applies exactly like `add`. Units and augments were already
added if missing. Replacing a category takes an explicit `clear`. Labels are unchanged; only the
reducer changes.

**2026-11-14: An augment named without its round defaults to its earliest stage, or the app asks**
(player's call, contract section 2). It fills the next open selection when that selection offers
it; otherwise the app asks which round it was taken at. Labels are unchanged.

**2026-11-14: A unit holding an item is labeled when it has a star level** (contract rule 14,
player's call while labeling the real test set). "jg teemo 2" and "with a caitlyn 2" report the
board; "slammed IE on ashe" still labels only the item.

**2026-11-14: The real-world test set is committed JSONL with a draft/confirmed status.**
`ml-data/real-test/examples.jsonl` holds one `{id, text, label, status, note?}` per line (format in
its README). It is the only data in `ml-data/` that's committed, since it can't be regenerated.
`npm run ml:check-real` fails on schema errors, repeated ids or texts, and names not copied verbatim
(rule 1). It warns on names that don't resolve or are ambiguous, values missing from the text,
numbers on the wrong kind of thing, augments not offered at their selection, unlikely levels for the
stage, oversized boards, and text that matches the synthetic data.

**2026-11-14: The data generator is TypeScript, in `scripts/ml/`.** It imports the app's snapshot,
aliases, augment pools, quick-bar lexicon and `StateUpdateSchema` directly, so every label is checked
by the schema the app will use, and every typed name (except deliberate typos) is checked to resolve
the way the app will resolve it. Python would suit training, but would need a second copy of the
schema and resolver that could drift.

**2026-11-14: Train and test use disjoint template pools.** Every phrasing (cue forms like "lvl 6"
vs "lv 6", verbs, frames, joiners, openers, quick-bar token forms) belongs to one pool. Only a
frameless list and a bare quick-bar number are shared, because they have no other spelling. Test
phrasings are held-out forms the contract already defines, so the test measures generalization
rather than rules the model never saw. Names come from the snapshot in both splits. Duplicates are
removed within each split and across them: exact text, text equal after case and punctuation, and the
same words reordered.

**2026-11-14: Contract tightened while building the generator** (rules 22–24). Cue words, verbs and
connectives never count as names in the quick-bar-line test ("level" prefix-matches Level Up!). In a
quick-bar line, a bare number is gold, never a count, and "jinx 52" is Jinx and 52 gold, as the
quick bar reads them.

**2026-11-14: The model outputs a partial update with names, not ids** (`docs/ml-state-contract.md`).
It copies the player's words; the app resolves them with the quick bar's `QuickLexicon` and applies
them through the quick bar's reducer and one `useGame.apply`, so there is one undo step and the same
preview chips. Ids are game facts that change with the daily snapshot, so the model never sees them.
Labels are mostly kind-free (number before a name = count, after = stars), so labelers and the model
need no game knowledge beyond names that contain numbers.

**2026-11-14: Labeling semantics settled with the player.** A bare list was the player's full holdings
(it replaced components and items; superseded below), and units are upserted unless the board is given in full ("my
board is"). Only craft verbs use up components. "2 jinx" sets no star level. "I'm 7" is level 7. A
bare number is not gold. Duplicate augment names are told apart by champion or tier words. Bare
augment mentions are upserted, like units, so naming a new pick keeps the earlier ones (proposed by
Claude, confirmed by the player). "hit 8" / "went 8" / "8 now" are level too.

**2026-11-14: Slang lives in aliases.json, shared by the quick bar and the assistant.** Added
`<trait> spat` for every emblem, champion/tier keys for the duplicate Beast Within and Tons of Stats
augments, and `uplink`. Alias keys may now contain `+` (matching `normalize`) for the Beast Within+
keys.

**2026-11-14: Every message goes to the model, quick-bar syntax included** (player's call: no
routing around it). Quick-bar lines are labeled to mean what the quick bar does: a bare number is
gold, a plain name is `craft` (the quick bar's plain add, which crafts when components are held),
and `+`/`-` are add/remove. The schema gained `next` and `undo` flags so `n` and `u` survive. The
app still does the work (`advanceRound`, `undo`), so the model decides nothing. `craft` of a
non-item became a plain add, which keeps quick-bar labels kind-free. Known difference: the update
order runs `next` before `gold`, so "38 n" gives 38 where the quick bar gives 38 plus income.

**2026-11-13: Llama 3.2 1B instead of Qwen3.5 0.8B.** Converting Qwen3.5 0.8B to WebLLM format crashed
(segfault in MLC's weight conversion). Converting the untouched base model crashed the same way, so the
problem was the tooling on Colab (likely Python 3.13 with MLC nightly builds), not the fine-tune. The
merged fine-tune was also saved in a text-only layout (`qwen3_5_text`) that differs from the original
(`qwen3_5`), a second problem to fix if Qwen is revisited. Llama 3.2 1B has a standard architecture and
mature conversion support. The model sits behind one interface, so Qwen can be retried later.

**2026-11-13: Export test takes everything but the weights from WebLLM's prebuilt Llama.** The converted
repo ships `mlc-ai/Llama-3.2-1B-Instruct-q4f16_1-MLC`'s `mlc-chat-config.json` and tokenizer verbatim
(no `gen_config`). The convert stage also checks every parameter's name, shape and dtype against that
repo's `tensor-cache.json`. The browser page copies WebLLM's prebuilt record, including its 4k context
override, and pins WebLLM 0.2.88. So the browser runs a known-good setup where only the weights differ.

**2026-11-13: Fine-tune prompts are built from WebLLM's chat template, not Hugging Face's.** The HF
Llama 3.2 template adds a dated "Cutting Knowledge Date / Today Date" system block. WebLLM's `llama-3_1`
template sends "You are a helpful, respectful and honest assistant." Training, the Python check and the
browser now all use the WebLLM format. This matters beyond the export test: real fine-tunes must train
on the exact prompt format WebLLM sends.

**2026-11-13: Published fine-tune repos are named `Llama-...`.** The export test's upload enforces this
and adds a model card with "Built with Llama" attribution, plus the license and use policy.

**Earlier: model runs in the browser via WebLLM.** No server costs; the site stays a static deploy.

**Earlier: the engine decides, the model translates.** See core design rule.

## Experiment log

**2026-11-13: Qwen3.5 0.8B export test.** Canary training and Python check passed. Conversion failed
(see decision log).

**2026-11-13: Llama 3.2 1B export test: not run yet.** The script, browser page and README runbook were
reviewed and fixed for Llama only (Qwen paths removed). No training, conversion or browser run has
been done with this version.

**2026-11-14: Game-state contract schema test.** No GPU or browser run. `src/assistant/contract.test.ts`
(valid labels and invalid outputs for `StateUpdateSchema`) passed locally with the full suite
(203 tests), plus `tsc --noEmit` and eslint. After the slang aliases and a new quick-bar alias test:
204 tests passed, typecheck and lint clean. After adding `next`, `undo` and quick-bar-line labels:
213 tests passed, typecheck and lint clean.

**2026-11-14: Synthetic data v1 generated (CPU, local).** `npm run ml:data` (seed 1): 20,000 train
and 2,000 test examples in 1.2s; every label passed `StateUpdateSchema`. Regenerating gave
byte-identical files. Duplicates removed: train 1,535 exact + 187 near; test 98 exact + 2 near + 12
matching train. 6% of examples contain a typo. Stats are in `ml-data/v1/stats.md` (gitignored, like
all of `ml-data/`; the manifest records the seed, snapshot and contract hashes, and the git commit).
Generator tests: 25, all passing; full suite 238 passing.

**2026-11-14: Real-world test set checker.** No GPU or browser run. 14 checker tests passed locally;
16 examples entered and confirmed by the player on 2026-11-14.
A second batch of 15 player-typed texts (r0017–r0031) was added the same day with draft labels by
Claude: 0 errors, and no overlap with the synthetic data. After the player's rulings and the
question-form check: 14 checker tests, full suite 252 passing, typecheck and lint clean. After
adding `goldChange` (schema, contract tests, checker warnings): 258 passing, typecheck and lint
clean. Synthetic data regenerated: it has no `goldChange` labels yet (see open questions).
2026-11-18: a third batch of 28 player-typed texts (r0032–r0059) with draft labels by Claude. It covers
HP, undo, clear, `at`, attached quick-bar tokens, plain-text adds, gold totals and changes,
counts, and level forms. The checker gives 0 errors. "u" matches the synthetic data exactly, which is
expected since it's the only way to type it. On 2026-11-18 the player confirmed all 43 drafts
(r0017–r0059), so all 59 examples are now confirmed.
2026-11-19: a fourth batch of 36 player-typed texts (r0060–r0095) with draft labels by Claude. It
covers gold changes, carousel and orb sources, "leveled up to N", "health N", "N x name", questions
that contain holdings, and messages with nothing to update. The checker gives 0 errors and 26
warnings. Two of the new rows nearly matched something: r0082 "health 10" a synthetic text, and r0088
the existing r0029. After the player's rulings r0088 was dropped, leaving 35 drafts, and the
checker counts "used" as a cost word. 258 tests passing, typecheck clean.
2026-11-19: a fifth batch of 68 player-typed texts (r0096–r0163) with draft labels by Claude. It
covers next and undo, craft and remove verbs, reforging, every board frame, augment rounds, stage
forms, out-of-range values, star levels above 3, and deferred topics (opponents, streaks, xp,
bench, plans). The checker gives 0 errors. It found a resolver gap: "chains" doesn't resolve,
because the plural fallback only retries exact names (step 7). After review, the player confirmed
92 rows, and 14 rows (new labels or reopened) became drafts. All of them were then confirmed,
r0156 last (relabeled +10 gold). With `hpChange`, `newGame` and the
250 cap: 265 tests passing, typecheck and lint clean. Synthetic data was regenerated without the
"lost 12 hp" aside: test split 100 exact and 3 near duplicates removed, was 98 and 2.

**2026-11-19: Eval harness and rule-based baseline (CPU, local; no GPU or browser run).**
`npm run ml:baseline`, scorer v1. Results are in `ml-evals/results/{synthetic-v1,real}/`
(scored 20261119T232755 synthetic, 20261119T232801 real). The two test sets are reported apart.

| System | Test set | n | Exact | Verbatim exact | Schema-valid | Micro P | Micro R | Micro F1 |
|---|---|---|---|---|---|---|---|---|
| `quickbar` | synthetic-v1 | 2000 | 17.9% | 17.9% | 100% | 99.0% | 15.1% | 26.2% |
| `quickbar` | real (confirmed) | 162 | 24.7% | 24.7% | 100% | 36.7% | 4.6% | 8.1% |
| `quickbar-lenient` | synthetic-v1 | 2000 | 18.2% | 18.1% | 100% | 26.2% | 24.8% | 25.5% |
| `quickbar-lenient` | real (confirmed) | 162 | 17.3% | 17.3% | 100% | 12.4% | 17.1% | 14.4% |

- `quickbar` is exact on every detected quick-bar line: 319 synthetic and 6 real. On plain text it
  is exact 2.3% of the time on synthetic and 21.8% on real.
- Its real-set exact matches are mostly the 34 `{}` examples: questions, plans and gibberish. On
  those, outputting `{}` for an unreadable line happens to be right.
- Its real-set precision is low because "Akali 2 Camille 2" reads as gold 2 plus crafts (r0005–r0008),
  and bare lists read as `craft` where the label is `set`.
- The lenient variant finds more fields (recall 17.1% vs 4.6% on real), but at precision 12.4%. It
  also loses most `{}` exact matches, getting only 32.4% of `empty` right on real.
- Fields neither baseline ever predicts: `set` (2,130 synthetic and 98 real gold mentions), `clear`,
  `goldChange` (20 real), `hpChange`, `newGame` and `at`.
- An earlier run that same day used a detector that wrongly treated "of", "the" and "gold" inside
  names as cue words. Its results were deleted, never recorded, and the run was repeated after the fix.
  The same predictions were then re-scored to add `mismatchCount` and trim the synthetic files. The
  numbers were identical.
- Tests: 280 passing (15 new: scorer metrics checked against hand-worked values, the baseline,
  categories). Typecheck and lint clean. `ml:check-real`: 0 errors.

**2026-11-19: Step 5 prompt builder and prompt export (CPU, local; no GPU or browser run).**
- Tests: 19 new in `src/assistant/prompt.test.ts`; full suite 299 passing; typecheck and lint clean.
- `npm run ml:prompts` (prompt-v1). Re-exported after committing, so the headers record commit
  `7175019` with `dirty: false`; the numbers didn't change:

  | Test set | Prompts | Candidate recall (labeled names) | Candidates per message | Longest prompt |
  |---|---|---|---|---|
  | synthetic-v1 | 2000 | 99.4% | 2.12 | 5,609 chars |
  | real (confirmed) | 162 | 90.8% | 1.13 | 5,472 chars |

  The rendered prompt for r0001 is 6,927 characters with template tokens (no tokenizer was run
  locally, so the token count is unmeasured; `predict_hf.py` prints it and stops if it is over the 4k context).
- Format check: `predict_hf.py`'s `read_prompts`, `render` (with the real `mlc-chat-config.json`)
  and `write_predictions` were run locally on both exports. The placeholder `{}` outputs were
  scored in memory (no results file written): the scorer accepted the hashes and ids. As a floor
  for reading model results, always answering `{}` scores 21.0% exact on real (its 34 empty labels)
  and 2.0% on synthetic.
- **Base Llama 3.2 1B, prompted:** run later the same day on Colab; see the next entry.

**2026-11-19: Step 5 base Llama 3.2 1B, prompted (Colab T4 run by the player; scored locally).**
`meta-llama/Llama-3.2-1B-Instruct`, prompt-v1 from the clean export at `7175019`, WebLLM llama-3_1
template, greedy, max_new_tokens 256, bf16 on a Tesla T4, transformers 5.23.0, torch 2.14.1+cu130.
Batches of 16 ran out of memory and split to 8 (the pre-`318a23a` runner), so the sizes run were
8 (and a final 2 on real). Took 389 s for real and 5,483 s for synthetic. Scorer v1; results in
`ml-evals/results/real/llama-3.2-1b-prompted.scorer-v1.20261120T050039.json` and
`ml-evals/results/synthetic-v1/llama-3.2-1b-prompted.scorer-v1.20261120T050040.json`.

| System | Test set | n | Exact | Verbatim exact | Schema-valid | Micro P | Micro R | Micro F1 |
|---|---|---|---|---|---|---|---|---|
| `llama-3.2-1b-prompted` | synthetic-v1 | 2000 | 8.9% | 8.6% | 87.6% | 38.0% | 37.6% | 37.8% |
| `llama-3.2-1b-prompted` | real (confirmed) | 162 | 19.8% | 19.8% | 88.3% | 19.9% | 30.8% | 24.2% |
| `quickbar` (for comparison) | synthetic-v1 | 2000 | 17.9% | 17.9% | 100% | 99.0% | 15.1% | 26.2% |
| `quickbar` (for comparison) | real (confirmed) | 162 | 24.7% | 24.7% | 100% | 36.7% | 4.6% | 8.1% |

- Exact match is below `quickbar` on both sets. On real it is also below the always-`{}` floor
  (21.0%): it gets only 29.4% of the 34 empty labels right.
- It finds more than the quick bar (micro F1 24.2% vs 8.1% on real, 37.8% vs 26.2% on synthetic),
  and it predicts fields the quick bar never does (`set`, `clear`, `newGame`). Precision is low.
- Over-prediction on real: `gold` 76 predicted for 13 gold (precision 13.2%), `craft` 90 for 15
  (4.4%), `clear` 30 for 12. `remove` is never predicted on real (20 gold). `at`, `count` and
  `stars` examples are never exact on either set.
- About 12% of outputs are not schema-valid. On synthetic, 84 of 2,000 aren't JSON at all: 46 put
  other fields inside a `set` mention (`{"name":"stage":"2-5"}`), and 38 add a trailing `"` after
  the object. The rest parse but fail the schema. Real-set mismatches were not inspected, to keep
  prompt and training changes from being tuned to the test set.
- 1 real and 10 synthetic outputs hit max_new_tokens.
- Reading: prompting alone doesn't reach a usable translator at 1B. This is the number fine-tuning
  (step 6) has to beat.

**2026-11-19: Step 6 fine-tune pipeline, CPU smoke test (local; no GPU or browser run).**
- Run in a scratch venv (Python 3.14, torch 2.15.0, transformers 5.23.0, peft 0.22.0). It used a
  tiny random Llama (2 layers, hidden 64), the real Llama 3.2 tokenizer and conv_template from the
  prebuilt repo, and 20 train rows. Only the code paths were checked; its outputs are noise by design.
- Checked:
  - `train` and `merge` run end to end;
  - the reply-only loss equals Hugging Face's own label-masked loss (11.794581 vs 11.794582);
  - a run interrupted while writing a checkpoint resumes from the last complete one, with adapter
    weights and loss log identical to an uninterrupted run;
  - `predict` writes harness-format files through `predict_hf.py`, and skips complete ones on a rerun;
  - a changed `lora.r` is refused for an existing run.
- Not exercised: CUDA paths (fp16 autocast, grad scaler, gradient checkpointing on GPU), memory at
  micro-batch 4, `convert` and `upload`. The T4 times in `ml-evals/README.md` are estimates, not
  measurements.
- `npm run ml:prompts`: 20,000 train prompts. 1 target was normalized by the schema
  (`train-012836`). Test-set prompt stats unchanged.
- Tests: 302 passing (3 new for the train prompt export); typecheck and lint clean.
- **Fine-tuned Llama 3.2 1B (`llama-3.2-1b-ft-v1`): not run yet.**

**2026-11-20/21: First Colab run of `ft-v1` (T4, run by the player; reported in chat).**
- Training first failed on import: Colab's preinstalled torchao 0.10.0 is too old for peft
  ("only versions above 0.16.0 are supported"). Removing torchao fixed it.
- Training and merge then completed: `merged/` exists on Drive, and convert read it. The training
  losses, `merge_check.json` and predictions haven't been sent yet, so there are no results to
  record.
- MLC (convert), in order:
  1. In Colab's Python: `OSError: libtvm_runtime_extra.so` on import. A clean reinstall of one
     matching nightly pair fixed the import.
  2. `convert_weight` then failed: "Could not convert T.float16 to a NumPy dtype". Colab's NumPy
     is 2.5.5.
  3. A fresh Python 3.12 venv (export test step 3b) failed with `libtvm_runtime_extra.so` on import,
     including after pinning the versions. Not solved; the exact versions weren't sent.
  4. Colab's Python, with `numpy<2.3` put first via `PYTHONPATH`, got past the NumPy error. It
     loaded the weights, then segfaulted (exit -11) in `tvm::Script` / `ReprPrint` while compiling
     the CUDA quantize function for the embedding (128256 × 2048).
- Next: `convert.device` (new config key, default `auto`) passes `--device cpu` to `convert_weight`,
  which avoids the CUDA kernel compile. Not tried yet.
- 2026-11-22, a fresh runtime with the README's new cells: Colab's Python is now 3.13. MLC failed
  to import again (`libtvm_runtime_extra.so`) after cell 9's clean install, so convert stopped
  before `convert_weight`. CPU conversion and upload still haven't run.
- The wheel index (https://mlc.ai/wheels, checked 2026-11-22) keeps only the latest nightly of each
  package: `mlc-ai-nightly-*` 0.26.dev246 and `mlc-llm-nightly-*` 0.26.dev6. So no older nightly
  pair can be pinned. It also has stable builds: `mlc-ai-{cpu,cu124,cu128,cu130}` 0.20.0 and
  `mlc-llm-{cpu,cu128,cu130}` 0.20.0.dev0 for Linux, and the `cpu` pair for macOS 26 arm64. All
  are `py3-none`, so the Python version doesn't matter.
- The stable CPU pair installed on Colab but failed to import: `libtvm_runtime.so: undefined symbol
  tvm::ffi::json::Stringify(Any const&, Optional<int>)`. `mlc-ai-cpu` 0.20.0 doesn't pin
  `apache-tvm-ffi`, and pip took the latest, 0.1.16.
- Static check, run locally with pyelftools on the Linux wheels (2026-11-22). It compared the tvm-ffi
  symbols that `mlc-ai-cpu` 0.20.0 (34) and `mlc-llm-cpu` 0.20.0.dev0 (26) leave undefined with
  what each `apache-tvm-ffi` release's `libtvm_ffi.so` exports:
  - only 0.1.10, 0.1.11 and 0.1.12 export all of them;
  - 0.1.0–0.1.9 lack `tvm::ffi::ReprPrint`;
  - 0.1.13–0.1.16 lack that `Stringify`.

  This shows the libraries link; it doesn't show the conversion works.
- The stable pair with `apache-tvm-ffi==0.1.12` on Colab: it imported, then aborted at startup with
  "TypeAttr `__ffi_repr__` is already registered for type index 130". Not solved. Then the Colab
  runtime disconnected, so conversion moved to the Mac.
- 2026-11-23, MLC on the Mac (macOS 26.6, arm64), tested by converting a tiny random Llama (2
  layers, hidden size 128, llama3 rope) to q4f16_1. The real `merged/` model hasn't been
  converted yet:
  - The macOS arm64 wheels' dylibs have invalid code signatures, so macOS kills Python on
    `import tvm` (exit 137). An ad-hoc `codesign --force --sign -` of every `.dylib`/`.so` under
    `tvm/` and `mlc_llm/` fixes it.
  - Python 3.14 only has NumPy 2.3 or newer, and 2.3.5, 2.4.6 and 2.5.5 all fail in
    `convert_weight`'s dtype conversion. Python 3.12 with NumPy 2.2.6 works.
  - With NumPy from conda-forge, `libomp` loads twice, once from its OpenBLAS and once from
    torch's bundled copy, so Python aborts with OMP Error #15. NumPy from pip avoids this.
  - The nightly pair (`mlc-ai-nightly-cpu` 0.26.dev246, `mlc-llm-nightly-cpu` 0.26.dev6) declares
    `apache-tvm-ffi>=0.1.13`:
    - with 0.1.16, the latest, quantizing segfaults in `tvm::s_tir::Schedule` on both CPU and
      Metal. This is probably the same failure as Colab's CUDA segfault;
    - 0.1.15 and 0.1.14, both yanked, abort (exit 134);
    - 0.1.13, also yanked, converts (exit 0). The output has `q_weight` uint32 and `q_scale`
      float16 tensors, and a rebuilt environment wrote a byte-identical shard.
  - Saved as `scripts/ml/train/conda_env.yml` (the `dao-tft` env): Python 3.12, pip NumPy 2.2.6,
    the nightly pair and ffi 0.1.13 pinned, torch 2.15.0, huggingface_hub 2.4.0, plus the
    re-sign step.
  - ft-v1 converted on the Mac, 2026-11-23, using `finetune.py --stages convert` in `dao-tft` with
    `convert.device` "cpu".
    - Input: `merged/` downloaded from Drive. Drive renamed `model.safetensors` to
      `model-001.safetensors`, so it was renamed back, after checking it was complete (146 bf16
      tensors, 16 layers).
    - It took 25 s wall time, with 2.3 GB peak RAM.
    - Output: 22 shards, 0.647 GB, 4.501 bits per parameter. All 163 parameters match the layout of
      `mlc-ai/Llama-3.2-1B-Instruct-q4f16_1-MLC`.
    - Uploaded the same day (`--stages upload`) to
      https://huggingface.co/edhu8045/Llama-3.2-1B-dao-tft-ft-v1-q4f16_1-MLC. It is public, at
      commit `a66c59b8f0`.
    - The repo has 32 files, 0.705 GB in total: the 22 shards, `tensor-cache.json`,
      `ndarray-cache.json`, `mlc-chat-config.json`, the tokenizer files, the model card (with
      "Built with Llama"), LICENSE.txt, USE_POLICY.md and `dao-training.json`.
    - WebLLM loading and browser evals haven't run yet.

**2026-11-24: `llama-3.2-1b-ft-v1` scored (Colab T4 run by the player on 2026-11-22; scored
locally).**
- Merged bf16 model, prompt-v1 (git `fd766db`), greedy decoding, max_new_tokens 256, batch 8,
  transformers 5.24.0. Prediction time: 343 s real, 4,629 s synthetic; 0 outputs hit
  max_new_tokens.
- Training (`training.json`): 1,234 steps in 24,220 s (6.7 h), peak 7.73 GiB, final train loss
  0.0001. Val loss by step: 0.334 (0), 0.0040 (250), 0.0068 (500), 0.0007 (750), 0.0006 (1000),
  0.0004 (1234).
- `merge_check.json`: 16 of 16 held-out train rows exact.
- Scorer v1. Results: `ml-evals/results/{real,synthetic-v1}/llama-3.2-1b-ft-v1.scorer-v1.20261124T061022.json`.

| System | Test set | n | Exact | Verbatim exact | Schema-valid | Micro P | Micro R | Micro F1 |
|---|---|---|---|---|---|---|---|---|
| `llama-3.2-1b-ft-v1` | synthetic-v1 | 2000 | 59.6% | 59.5% | 91.2% | 87.7% | 77.2% | 82.1% |
| `llama-3.2-1b-ft-v1` | real (confirmed) | 162 | 52.5% | 52.5% | 91.4% | 64.5% | 70.4% | 67.3% |

- Pass bar: 1 passed (52.5% ≥ 35%), 2 passed (64.5% ≥ 36.7%), **3 failed** (91.4% and 91.2%,
  under 95%), 4 not measured.
- Quick-bar lines: exact on 96% of synthetic and 6 of 6 real.
- Weakest areas:
  - `goldChange`: 0 of 20 real, all predicted as `gold`;
  - `clear` recall 34.6% on synthetic;
  - board-scenario rows: 0% exact on synthetic.
- Error analysis: `docs/ml-error-analysis.md`.
- These are bf16 Hugging Face results, not WebLLM `q4f16_1`.

**2026-11-25: Constrained decoding, CPU checks (local; no GPU or browser run).**
- Setup: scratch venv with Python 3.14, xgrammar 0.2.9, torch 2.15.0, transformers 5.24.1. The
  real Llama 3.2 tokenizer and stop tokens come from `mlc-ai/Llama-3.2-1B-Instruct-q4f16_1-MLC`.
- Grammar against data, checked with xgrammar's matcher, both as a whole string and token by token
  (the two agree):
  - accepts all 2,162 gold labels (162 real, 2,000 synthetic), canonically serialized;
  - rejects all 190 of ft-v1's schema-invalid outputs;
  - accepts 1,941 of its 1,972 valid outputs. The other 31 differ from contract key order only;
    each is accepted once its keys are reordered.
- So xgrammar 0.2.9 enforces `pattern` (stage), integer min/max, enums, `anyOf` and
  `additionalProperties: false` in Python. WebLLM 0.2.88 hasn't been checked.
- Random walks (random logits, greedy, batches of 8 through our logits processor; 100 batches):
  - All 800 walks finished, and every field appeared in valid walks.
  - With the first schema (zod's plain export), only 379 of 489 walks passed zod: 64 had raw
    control characters inside a string, and the rest broke refinements. That led to the
    `anyOf` / pattern schema above.
  - With the final schema, 798 of 800 pass zod. The other 2 have names over 40 characters as JS
    counts them: invalid UTF-8 byte runs that xgrammar treats as one character, decoded as several
    U+FFFD. A trained model is very unlikely to produce these, and the scorer counts them if it
    does.
  - The mask costs about 13 ms per batch-of-8 step on the laptop CPU.
- End to end through `predict_hf.py` and `generate()`: a tiny random Llama (2 layers, hidden 64,
  real tokenizer), plain and with noisy embeddings, on 24 real and 24 synthetic prompts each,
  batch 8. All 96 outputs pass zod. A free run still works, and a constrained run without a
  `-json` name is refused.
- Tests: 306 passing (4 new in `scripts/ml/eval/schema.test.ts`); typecheck and lint clean.
- **ft-v1 and base model, constrained, on Colab: not run yet.** Cells are in `ml-evals/README.md`.
- 2026-12-17: the player started the Colab run (Tesla T4). Cell 1's pip install upgraded
  huggingface-hub to 2.8.0, and pip warned that Colab's preinstalled `datasets` 5.0.1 wants a version
  below 2.0. Nothing here imports `datasets`, so the warning is harmless, and the README now says so.
  No constrained predictions yet.
- 2026-12-17, provenance check (local, CPU): `npm run ml:prompts` at `d1a54b3` wrote a byte-identical
  `state-update.schema.json` (sha256 `2cf204564321…`) and prompt rows identical to the `fd766db`
  exports on Drive. Only the headers differed, so the original clean `fd766db` files were put back.
- 2026-12-17, also found: a new **free** (unconstrained) base-model run on Colab (T4, transformers
  5.27.1; 399 s real, 5,660 s synthetic), scored as
  `ml-evals/results/{real,synthetic-v1}/llama-3.2-1b-prompted.scorer-v1.20261217T211856.json`. Its
  scores are identical to the 2026-11-19 run: exact 19.8% / 8.9%, schema-valid 88.3% / 87.6%. So the
  greedy base run reproduces across transformers 5.23 → 5.27. It isn't the constrained run (system
  name has no `-json`).
- 2026-12-17: the fine-tune section's cell 9 (MLC on Colab, Python 3.13) was run again by mistake. It
  failed the same way as on 2026-11-21/22: `OSError: libtvm_runtime_extra.so` when importing
  `mlc_llm`. Nothing needed converting (ft-v1 is on Hugging Face). The README now says at the top
  of cell 9 to skip cells 9–10.
- 2026-12-17: constrained cell 4 (smoke test) failed with `unrecognized arguments: --json-schema`.
  Drive still had the old `predict_hf.py`. Likely cause: cell 3 uploads into CODE, which already has
  the file, so Colab saves the new copy under another name ("predict_hf (1).py"), and the move kept
  the old file. Cell 3 now writes the uploaded bytes under the clean name and greps for the flag.
  The fix hasn't been confirmed on Colab yet. (The runs below used the new runner, so the upload
  worked in the end.)

**2026-12-18: Constrained runs scored (Colab T4 run by the player on 2026-12-17; scored locally).**
- Both runs:
  - prompts from the clean `fd766db` exports (prompt-v1);
  - greedy decoding, JSON-schema constrained: xgrammar 0.2.9, `state-update.schema.json` sha256
    `2cf204564321`, compact output;
  - max_new_tokens 256, batch 8, bf16 on a Tesla T4;
  - transformers 5.27.1, torch 2.14.1+cu130;
  - 0 outputs hit max_new_tokens.
- ft-v1 is the same merged model as the free run. Prediction time: ft-v1 370 s real and 5,040 s
  synthetic; base 401 s and 5,306 s.
- Scorer v1. Results: `ml-evals/results/{real,synthetic-v1}/llama-3.2-1b-{ft-v1,prompted}-json.scorer-v1.20261218T14024*.json`.

| System | Test set | n | Exact | Verbatim exact | Schema-valid | Micro P | Micro R | Micro F1 |
|---|---|---|---|---|---|---|---|---|
| `llama-3.2-1b-ft-v1-json` | synthetic-v1 | 2000 | 60.8% | 60.7% | 100% | 85.9% | 85.1% | 85.5% |
| `llama-3.2-1b-ft-v1-json` | real (confirmed) | 162 | 52.5% | 52.5% | 100% | 59.5% | 72.1% | 65.2% |
| `llama-3.2-1b-prompted-json` | synthetic-v1 | 2000 | 7.3% | 7.0% | 98.6% | 34.7% | 36.8% | 35.7% |
| `llama-3.2-1b-prompted-json` | real (confirmed) | 162 | 19.1% | 19.1% | 97.5% | 17.8% | 32.1% | 22.9% |
| `llama-3.2-1b-ft-v1` (free, for comparison) | synthetic-v1 | 2000 | 59.6% | 59.5% | 91.2% | 87.7% | 77.2% | 82.1% |
| `llama-3.2-1b-ft-v1` (free, for comparison) | real (confirmed) | 162 | 52.5% | 52.5% | 91.4% | 64.5% | 70.4% | 67.3% |

- **Pass bar for `ft-v1-json`:** 1 passed (52.5% ≥ 35%), 2 passed (59.5% ≥ 36.7%), 3 passed (100% on
  both sets), 4 not measured. So it passes 1–3 provisionally. These are bf16 Hugging Face results
  with xgrammar, not WebLLM `q4f16_1` with WebLLM's grammar.
- The base model's invalid outputs (4 real, 28 synthetic) all break the one rule the schema can't
  express, a repeated name in a list. Constraining doesn't rescue the base model: it stays below
  `quickbar` on exact match on both sets. That settles the bar-miss rule's comparison with the
  constrained base model in the fine-tune's favour. The quick-bar extension comparison hasn't been
  done.
- ft-v1's outputs are identical free vs constrained on 148 of 162 real rows and 1,793 of 2,000
  synthetic rows.
  - The 14 real rows that changed were all invalid before, and none of them became exact. Its exact
    match on real is unchanged at 52.5%.
  - Synthetic exact rose from 59.6% to 60.8%.
  - Real precision fell from 64.5% to 59.5%. Outputs that used to be invalid, and so scored as `{}`,
    are now valid but wrong, which adds false positives.
- **Risk found: the grammar forces out-of-range values into wrong in-range ones.** All from the real
  set:
  - "hp 2000" → hp 2 plus a craft of "hp 2000";
  - "800 gold" → gold 80;
  - "lvl 23 50 zyra2" → level 7;
  - "I'm at 45" → level 5, gold 45;
  - "galio 4" and "azir 4" → ★2;
  - "only stage 1" → stage 2-1.

  Free decoding made these invalid, which in the app means the quick-bar fallback, with nothing
  wrong applied. Constrained, they would be applied as wrong state. See open questions.

**2026-12-18: Browser eval page built (local; no browser run).**
- `experiments/browser-eval/` (index.html, worker.js, README.md).
- Checked locally:
  - the page script and worker pass `node --check`;
  - every WebLLM call and usage field it uses exists in the 0.2.88 package's type definitions;
  - a file in the page's download format parses with the scorer's `parsePredictions` (162 rows,
    real).
- **Not run in a browser yet:** no WebGPU here. WebLLM loading, timings and browser accuracy are all
  pending the player's run.
- 2026-12-18, first try by the player: "Stopped with an error. undefined". This was a page bug:
  WebLLM's worker client rejects with a plain string (the worker's `err.toString()`, checked in the
  0.2.88 source), so `e.message` was undefined. The page now prints any error type, the stage it
  failed at, and a worker-start failure.
- Second try: **the model loaded** in WebLLM (ft-v1's weights from Hugging Face, prebuilt library),
  then warm-up failed: `GrammarMatcherInitError: ... Aborted()` while compiling the
  `response_format` json_object grammar.
  - Reproduced in Node with web-xgrammar 0.1.27, the real Llama tokenizer and WebLLM's arguments:
    it aborts after about 10 s, while the compact form compiles in 1.8 s.
  - The page now sends a compact EBNF grammar (decision log). Its acceptance was checked in Node, and
    loading web-xgrammar as a classic script was checked in a browser-like sandbox. Not yet run in
    the browser.

**2026-12-18: ft-v1 in the browser, real set (run by the player; scored locally).**
- Setup:
  - `experiments/browser-eval/`, system `llama-3.2-1b-ft-v1-webllm-json`;
  - ft-v1 `q4f16_1` from Hugging Face, WebLLM 0.2.88 in a Web Worker;
  - constrained with the compact EBNF via `response_format` grammar;
  - greedy, max_tokens 256, one request at a time;
  - Chrome 159 on the player's MacBook Pro, M5 with 16 GB RAM (the player's description; the WebGPU
    adapter reports "apple metal-3").
- Load 1.4 s from cache. Warm-up 5.6 s, of which grammar init was 2.07 s, so the grammar compiles in
  the browser. 0 replies hit max_tokens.
- Scorer v1. Results: `ml-evals/results/real/llama-3.2-1b-ft-v1-webllm-json.scorer-v1.20261218T214528.json`.

| System | Test set | n | Exact | Schema-valid | Micro P | Micro R | Micro F1 |
|---|---|---|---|---|---|---|---|
| `llama-3.2-1b-ft-v1-webllm-json` (browser, q4f16_1) | real (confirmed) | 162 | 48.1% | 99.4% | 57.4% | 66.3% | 61.5% |
| `llama-3.2-1b-ft-v1-json` (Colab, bf16, for comparison) | real (confirmed) | 162 | 52.5% | 100% | 59.5% | 72.1% | 65.2% |

- **Speed (bar 4): fails.** Per message: median 2,437 ms, p90 2,764 ms, max 3,529 ms. All 162
  messages took over 2 s.
  - Median 1,757 prompt tokens. Time to first token 2.25 s (prefill 785 tok/s); decode 64 tok/s.
  - So about 90% of each reply's time is prefill of the prompt, almost all of it the fixed preamble
    (system message plus 14 example turns).
- Accuracy: bars 1–3 still pass on real in the browser (48.1% ≥ 35%, 57.4% ≥ 36.7%, 99.4% ≥ 95%).
  - 125 of 162 outputs are identical to Colab's constrained bf16 run.
  - 10 rows exact on Colab are wrong in the browser, and 3 the other way. Examples: stars moved
    between units (r0002), "lost 15 hp" → `hp` 15 (r0034), a stray `gold` 1 (r0084), "my board
    is empty" → `{}` (r0118).
  - These differences are put down to `q4f16_1` quantization. That hasn't been isolated: there's no
    bf16 browser run or q4 Python run to compare.
  - The one invalid output breaks the repeated-name rule, which the schema can't express.
- Step 1 is settled by this run: a fine-tune converts, loads in WebLLM and keeps its training.

**2026-12-18: prompt-v2 and the ft-v2 setup (local, CPU; no GPU or browser run).**
- `npm run ml:prompts -- --prompt prompt-v1` reproduces the `fd766db` exports: identical rows and
  preamble in all three files.
- `npm run ml:prompts` (prompt-v2) has the same candidate recall as v1 (99.4% synthetic, 90.8% real).
  The longest prompt is 479 characters on real, against 5,472 for v1.
- Token counts with the Llama 3.2 tokenizer:
  - prompt-v1 estimate 1,759 per real message, matching the browser's measured 1,757;
  - prompt-v2 median 69 per real message (max 160) and 86 synthetic (max 196);
  - train: 2.35M tokens per epoch, against prompt-v1's 35.7M.
- Tests: 312 passing (6 new: prompt-v2's shape and length, the shared user turn, earlier-version
  export); typecheck and lint clean.
- Not run: any training with ft-v2's config. Even the CPU smoke test wasn't rerun, since the code
  paths are unchanged and only the preamble and batch shape differ.
- Not run: the synthetic set in the browser (bar 3 asks for both sets), a free browser run, and a
  mid-range non-Apple laptop.

**2026-12-20: ft-v2 scored (trained on Colab by the player; scored locally).**
- Predictions from the ft-v2 Colab cells (`ml-evals/README.md`), prompt-v2. Run details (time, loss,
  hardware) weren't reported to Claude, so they're not recorded here; they're in the run's
  `training.json` on Drive.
- Scorer v1. Results: `ml-evals/results/{real,synthetic-v1}/llama-3.2-1b-ft-v2{,-json}.scorer-v1.20261220T02525*.json`.

| System | Test set | n | Exact | Schema-valid | Micro P | Micro R | Micro F1 |
|---|---|---|---|---|---|---|---|
| `llama-3.2-1b-ft-v2-json` | synthetic-v1 | 2000 | 57.4% | 99.95% | 86.8% | 83.8% | 85.3% |
| `llama-3.2-1b-ft-v2-json` | real (confirmed) | 162 | 43.8% | 100% | 55.0% | 68.8% | 61.1% |
| `llama-3.2-1b-ft-v2` (free) | synthetic-v1 | 2000 | 52.7% | 82.0% | 89.5% | 68.5% | 77.6% |
| `llama-3.2-1b-ft-v2` (free) | real (confirmed) | 162 | 42.6% | 82.7% | 63.2% | 63.8% | 63.5% |
| `llama-3.2-1b-ft-v1-json` (prompt-v1, for comparison) | real (confirmed) | 162 | 52.5% | 100% | 59.5% | 72.1% | 65.2% |

- **Pass bar for `ft-v2-json`:** 1 passed (43.8% ≥ 35%), 2 passed (55.0% ≥ 36.7%), 3 passed (100% real,
  99.95% synthetic), 4 not measured. Provisional, as for ft-v1: bf16 with xgrammar, not WebLLM `q4f16_1`.
- The short prompt costs accuracy: real exact 52.5% → 43.8% (−14 of 162 rows), synthetic 60.8% → 57.4%.
  Free decoding is much less often valid than ft-v1's (82–83% against 91%), so constrained decoding
  matters more here. ft-v1 in the browser lost a further 4.4 points on real to quantization; if ft-v2
  loses as much it lands near 39%, still above bar 1. Not measured.
- Not run yet: conversion to `q4f16_1`, upload, the browser check (bar 4). A local config for the Mac
  conversion was written outside the repo (`dao-tft-finetune/local.ft-v2.config.json`, only
  `work_dir` changed).
- 2026-12-20, first convert try by the player: MLC found no weights. Drive's download had put
  `merged/model.safetensors` one level up as `model-001.safetensors` (the README's known rename, plus a
  move). Moved back; header checked (146 bf16 tensors, 2.47 GB). The player then converted and
  uploaded it to `edhu8045/Llama-3.2-1B-dao-tft-ft-v2-q4f16_1-MLC` (its loading in the browser below
  confirms the upload).

**2026-12-20: ft-v2 in the browser, real set (run by the player; scored locally).**
- Setup as for ft-v1's browser run, with ft-v2's weights and `ml-data/prompts/prompt-v2/real.jsonl`:
  system `llama-3.2-1b-ft-v2-webllm-json`, WebLLM 0.2.88 in a Web Worker, compact EBNF grammar,
  greedy, max_tokens 256, Chrome 159, WebGPU adapter "apple metal-3" (the player's M5 MacBook Pro).
  Predictions made at git `b298097`, clean.
- Load 10.3 s, warm-up 4.3 s (grammar init 1.80 s). 0 replies hit max_tokens.
- Scorer v1. Results: `ml-evals/results/real/llama-3.2-1b-ft-v2-webllm-json.scorer-v1.20261221T014526.json`.

| System | Test set | n | Exact | Schema-valid | Micro P | Micro R | Micro F1 |
|---|---|---|---|---|---|---|---|
| `llama-3.2-1b-ft-v2-webllm-json` (browser, q4f16_1) | real (confirmed) | 162 | 40.1% | 99.4% | 55.8% | 68.3% | 61.4% |
| `llama-3.2-1b-ft-v2-json` (Colab, bf16) | real (confirmed) | 162 | 43.8% | 100% | 55.0% | 68.8% | 61.1% |
| `llama-3.2-1b-ft-v1-webllm-json` (browser, prompt-v1) | real (confirmed) | 162 | 48.1% | 99.4% | 57.4% | 66.3% | 61.5% |

- **Speed (bar 4): passes.** Per message: median 266 ms, p90 539 ms, max 1,272 ms, 0 over 2 s
  (ft-v1: median 2,437 ms). Median 67 prompt tokens; time to first token 0.113 s; prefill 686 tok/s;
  decode 74 tok/s.
- **Accuracy: bars 1–3 pass on real** (40.1% ≥ 35%, 55.8% ≥ 36.7%, 99.4% ≥ 95%). So ft-v2 passes all
  four bars on real in the browser. Bar 3 also asks for synthetic: 99.95% on Colab, not run in the
  browser.
- 119 of 162 outputs identical to Colab's constrained bf16 run; 10 rows exact on Colab are wrong in
  the browser and 4 the other way (net −3.7 points, close to ft-v1's −4.4). Put down to quantization,
  not isolated.
- Against ft-v1 in the browser: 8 points lower exact on real for 9x faster replies. Micro F1 is about
  the same (61.4% vs 61.5%), so the loss is concentrated in whole-message exactness.
- Weakest categories on real: change (0% exact of 22; `goldChange` and `hpChange` never predicted),
  empty (29%), scalars+lists (18%).

**2026-12-20: Data v2 generated and exported (local, CPU; no GPU run).**
- `npm run ml:data`: train 20,000 and val 1,000, seed 1, in 1.4 s. Removed as duplicates: train 1,651
  exact, 59 near, 2 matching the frozen test; val 43, 1 and 30.
- Train coverage, against data v1: 285 distinct templates used (76); rows with `goldChange` 766 (0),
  `hpChange` 319 (0), `newGame` 76 (0), `undo` 147 (1); empty labels 684 (177). Median message 10
  words (8). Val: 92 templates.
- `npm run ml:prompts`: train 19,994 rows after leaving out 6 that match real-set texts; val 1,000;
  the test-set prompts unchanged (candidate recall 99.4% synthetic, 90.8% real; schema sha256
  `2cf204564321`).
- Read by Claude: about 120 generated rows across every new scenario, each checked against the
  contract. The cases checked by hand include summed changes, a total winning, carousel units left out, the
  stage dropped after "got X at S", holders, reforges and out-of-range numbers left out. No wrong label
  found; two wording issues fixed ("a gloves", a bare space before a multi-word vague amount).
- Tests: 317 passing, with new ones for pools across train/val/test, frozen-test exclusion, the gap
  labels, change sums, the numeral fallback, the typo fix, cross-file real checks and
  decontamination. Typecheck and lint clean.
- `finetune.py`'s new comparison helpers checked in plain Python. **Not run:** any training with
  ft-v3's config, including a CPU smoke test (no local copy of the gated base model). The val scoring's
  `generate` call is new code that has only been syntax-checked.

**2026-12-22: Test-set pinning (local, CPU; no GPU or browser run).**
- Archived `set18-2026-11-14` from `src/data/` at `77457e5`, clean. Its `snapshot.json` sha256
  (`0534bc8d3f3b…`) equals the one data v1's manifest records. `snapshot.json` last changed on
  2026-11-05 and `aliases.json` on 2026-11-14, so every earlier result used these exact files.
- Pinning changes no existing result, checked locally without writing any file under `ml-data/prompts/`
  or `ml-evals/results/`:
  - test prompt export reproduces the existing files' rows and preamble exactly: prompt-v2 and
    prompt-v1, real (162) and synthetic-v1 (2,000);
  - rescoring in memory gives metrics and categories identical to the committed results for
    `ft-v2-webllm-json` and `quickbar` on real, and `ft-v2-json` and `quickbar` on synthetic-v1;
  - fresh `quickbar` baseline predictions are identical on both sets;
  - `npm run ml:check-real`: 162 confirmed, 0 errors, 37 warnings, names from the archive.
- Tests: 6 new in `scripts/ml/eval/snapshots.test.ts`. They cover: every pin loads; synthetic-v1's pin
  matches data v1's manifest; a tampered file is refused; no overwrite; names follow an altered
  archive, not `src/data/`; pinned names equal current ones while the files match.
- Same day, data versions pinned for the Set 19 branch:
  - The pinned train/val export reproduces the existing ft-v3 prompt files exactly: rows, preamble and
    decontamination list, 19,994 train and 1,000 val.
  - The generator guard passes against the current data.
  - The eval tests' Set 18 fixtures (`real-test`, `prompts`, `quickbar`, `score`) now read names from
    the archive. 3 more tests: every data version has a loadable pin, generated manifests match their
    pins, and train prompts record the pin.
  - Full suite 326 passing; typecheck and lint clean.

**2026-12-22: Set 19 switch checks (local, CPU; no GPU or browser run).**
- `npm run fetch-tactics-set`: 10 components, 55 items, 38 uncraftables, 94 units (the 4 7-cost
  unlockables included, per the player; plain "akali" is aliased to K/DA Akali), 49 traits (K/DA and True Damage without breakpoints, logged), 360 augments; pools 182 / 174
  / 139. `npm run fetch-comps`: 39 comps at patch 19.2b. `npm run fetch-items`: holders for 38
  artifacts and emblems, top items for 90 units.
- Lint and typecheck clean; 336 tests passing; `npm run build` succeeds with 39 comp pages. The
  engine ranks all 39 comps on a sample Set 19 state (Qiyana, Jax, Kayle → Renegade Reroll first).
- Data v3 and synthetic-v2 (local, CPU): `npm run ml:data` wrote synthetic-v2 (2,000; sha256
  `3ebd4994…`), then train 20,000 (`c43ecc42…`) and val 1,000 (`18c450b5…`); a rerun read the test
  file back and gave identical hashes. Synthetic-v2 by scenario: snapshot 441, quick 362, events 357,
  mixed 200, gold-change 121, augments 94, board 73, sources 51, hp-change 48, distractor 42, next
  40, clear 35, galaxy 34, reforge 31, holder 31, left-out 19, undo 12, new-game 9. Train has 632
  rows with a galaxy. Quick-bar baseline, in memory (not written as a results file): synthetic-v2
  20.1% exact (402/2,000), precision 99.5%, recall 17.5%; synthetic-v1 unchanged at 17.9% (358,
  matching its committed result). 348 tests passing; lint and typecheck clean.
- Galaxies (local, CPU): 25 names, no clash with existing names (Gwen's Gifts vs the unit Gwen is
  settled by the longest match). Data v2 regenerated from `set18-2026-11-14` matches the hashes in
  the 2026-12-20 prompt exports (train `d3e1c328…`, val `c00c83c4…`). 345 tests passing; lint and
  typecheck clean. Archived `set19-2026-12-22b`.
- K/DA counts star levels (player's note): refetched, K/DA now has breakpoints 3/5/7/10/13/15/21
  marked `countsStars`; nothing else in the snapshot changed. Only True Damage is still without
  breakpoints. The `set19-2026-12-22` archive is left as it was (archives are never overwritten, and
  ML vocab doesn't read trait breakpoints). 338 tests passing; lint, typecheck and build clean.
- `npm run ml:data -- --out <scratch>` reproduces data v2's train and val byte for byte.
- After adding the 7-costs and Akali aliases (same day): 94 units, 39 comps (Sona Max Cap's three
  listed Rakans counted once), item stats for 93 units; `set19-2026-12-22` re-archived, since the
  first copy was never committed and `real-2` had no rows. Lint, typecheck, 336 tests and the build
  pass; the sample engine run is unchanged.
- Batch 2: not typed yet; `ml-data/real-test/batch-2.txt` is empty.

**2026-12-23: Batch 2 converted to `batch-2.jsonl` (76 rows, `r2001`–`r2076`, all `draft`).**
- The player typed 76 messages in Set 19 terms, many with galaxies. Claude drafted every label under
  the contract and removed `batch-2.txt` (README step 3). Texts were checked to match the typed
  lines exactly.
- `npm run ml:check-real`: 0 errors, 22 warnings, none confirmed. Most warnings are expected (typos
  like "lilia", unit counts from "pair", questions).
- **Data gaps found:**
  - **Irelia** isn't in the Set 19 snapshot (94 units), but the player plays her in 6 rows. The
    player's call: they meant Elise (decision log 2026-12-23).
  - The three Blind Box tiers share the name "Blind Box", so a plain "blind box" is ambiguous.
  - Duplicator Deal isn't in the 2-1 pool, but the player took it on 2-1 twice.
  - Pyramid Scheme isn't in the 2-1 pool either. The Prismatic Opener galaxy likely explains that row.
- **Judgment calls flagged in row notes for the player:**
  - "opener" phrasing is read as the full board (clear board).
  - Descriptive "slammed" is labeled craft.
  - A stage tied to a unit event ("hit kai'sa 2 on 2-1", "unlocked alune on 4-1") is left out (rule 19).
  - "a 3-2 augment choice of Chalice of Power" is read as the pick.
- Same day, after the player's calls (decision log 2026-12-23): Irelia → Elise in six rows, notes on
  the Blind Box and not-offered rows updated. Check: 0 errors, 16 warnings. 361 tests pass, data v3
  train and val regenerate byte-identical (c43ecc42…, 18c450b5…).
- After the player's calls on the judgment calls (decision log 2026-12-23): r2015 and r2071 gain
  their stage, r2032 and r2052 drop the paired unit, r2058 adds Yorick, notes updated. Checked
  against the new pin `set19-2026-12-23`: 0 errors, 11 warnings. 363 tests pass; lint and typecheck
  clean.
- **Data v3 regenerated** (decision log 2026-12-23), seed 1, pinned to `set19-2026-12-23`:
  - synthetic-v2 test: 2,000 rows, `9580efd8…`.
  - Train: 20,000 rows, `fceb1d06…`. Val: 1,000 rows, `14741e91…`.
  - A rerun reads the test set back and gives identical train and val.
  - Every `at-item` row now labels its stage: 55 train, 2 val, 3 test.
  - No unit is labeled with a count from "pair of".
  - Data v2 still regenerates byte for byte.
  - Quick-bar baseline on the new synthetic-v2 (actually run, CPU): 19.8% exact (395/2,000),
    precision 99.5%, recall 17.1%. Results: `ml-evals/results/synthetic-v2/`. This replaces the
    in-memory 20.1% on the old set.
  - 365 tests pass; lint and typecheck clean.
- Batch 2 confirmed by the player, 76/76 (decision log 2026-12-23). `npm run ml:check-real`: 0 errors, 11 warnings (typos, questions, Blind Box, augments not offered, "forcing").
- **`npm run ml:prompts` at `f41f9c0`** (clean tree, prompt-v2):
  - Train: `train.synthetic-v3.jsonl`, 19,992 rows. 8 were left out for matching a real test message:
    train-000032, -000169, -000372, -000665, -008480, -010882, -012913 and -013880.
  - Val: `val.synthetic-v3.jsonl`, 1,000 rows, none left out.
  - Test sets:

    | File | Rows | Candidate recall |
    |---|---|---|
    | `synthetic-v1.jsonl` | 2,000 | 99.4% |
    | `synthetic-v2.jsonl` | 2,000 | 98.8% |
    | `real.jsonl` | 162 | 90.8% |
    | `real-2.jsonl` | 76 | 99.2% |

  - The Set 18 files (`real`, `synthetic-v1`, data v2's and v1's train and val) have byte-identical
    rows to the earlier export.
  - Schema unchanged (`2cf204564321`).
- **ft-v3 trained on Colab by the player** (T4, 2,010 s). Run record (`training.json`): 1,234 steps of 16,
  19,736 train examples, final train loss 0.0094, val loss 1.78 → 0.0047. Val-pool exact by step: 250
  66.4%, 500 78.1%, 750 76.2%, 1000 80.1%, 1234 79.7%, so **step 1000 was chosen**. The eight
  predictions files were downloaded to `ml-data/predictions/`, and score files exist in `ml-evals/results/`
  (2026-12-23 20:04 UTC); those scores are not yet reviewed here.
- **ft-v3 converted and uploaded on the Mac** (2026-12-23, `dao-tft` conda env, local config = the ft-v3
  config with `work_dir` changed). Drive had saved the weights as `model-001.safetensors` one level up, so they
  were moved back to `merged/model.safetensors` (2.47 GB). `convert` (CPU): 22 shards, 0.647 GB, "all 163
  parameters match mlc-ai/Llama-3.2-1B-Instruct-q4f16_1-MLC's layout". `upload`: public repo
  `edhu8045/Llama-3.2-1B-dao-tft-ft-v3-q4f16_1-MLC`, 32 files, ~705 MB.
- **ft-v3 scored** (scorer v1; predictions from Colab at `f41f9c0`, clean). Exact / micro precision /
  recall / schema-valid:

  | Test set | ft-v3-json | ft-v3 (free) | ft-v2-json | ft-v1-json | quickbar |
  |---|---|---|---|---|---|
  | real | **69.8%** (113/162) / 75.4 / 81.7 / 99.4 | 69.1% / 76.5 / 80.0 / 96.3 | 43.8% / 55.0 / 68.8 / 100 | 52.5% / 59.5 / 72.1 / 100 | 24.7% |
  | synthetic-v1 | 59.1% / 90.9 / 85.3 / 100 | 58.8% / 91.7 / 83.5 / 97.2 | 57.4% / 86.8 / 83.8 / 99.95 | 60.8% / 85.9 / 85.1 / 100 | 17.9% |
  | synthetic-v2 | 62.0% / 90.9 / 86.2 / 100 | 61.4% / 91.5 / 83.8 / 97.2 | not run | not run | 19.8% |
  | real-2 | 25.0% (19/76) / 80.2 / 78.5 / 100 | 23.7% / 80.1 / 61.1 / 84.2 | not run | not run | 0.0% (run now, CPU) |

  - **`llama-3.2-1b-ft-v3-json` passes bars 1–3 provisionally** (real 69.8% exact, 75.4% precision,
    schema-valid 99.4% real / 100% synthetic). +26 points exact on real over ft-v2-json, at the same prompt
    length, so the data change is what moved it. Bar 4 waits on the browser run.
  - real-2 is low on exact but not on fields (micro F1 79.4%): its messages are long, so one slip fails a
    row. Of 57 misses, the recurring causes (rows can have several):
    - `clear: ["board"]` missing for a described board or opener: 24 rows (and added wrongly twice).
    - Stage: missing in 16 rows, mostly "on 2-1" / "on 4-1" inside a board message. In 10 rows the model
      instead put the stage as `at` on an item or unit (`{"name":"ie","at":"2-1"}`), sometimes 2-1 when
      the message says another stage.
    - "slammed": the item goes to `set` and the unit to `craft` (r2005, r2011, r2017, r2020, r2041, r2042).
    - Phrases copied as names: "gnar olaf taric opener", "sett opener", "open sword", "frontline", trait
      names ("pentakill", "heartsteel", "rock").
    - Invented counts: "tear" count 19, "yuumi" count 12, "katarina" count 6 for "6 copies".
    - New-rule cases with no generator templates yet (neutrals, unlocked units, item carrier, Blind Box
      into an augment, pairs) mostly fail, as expected.
  - Results: `ml-evals/results/{real,synthetic-v1,real-2,synthetic-v2}/`.
- **ft-v3 browser run 1 (2026-12-23, player's Mac, Chrome 159, WebLLM 0.2.88): invalid, wrong prompts file.**
  The predictions header says prompt-v1 (`ml-data/prompts/real.jsonl`, git `fd766db`, median 1,757 prompt
  tokens), but ft-v3 was trained on prompt-v2 (~70 tokens). Observed: 41.4% exact, 51.3% precision, 100%
  valid; median 2,502 ms per message (p90 2,887, all 162 over 2 s), TTFT 2.29 s, prefill 771 tok/s, decode
  64 tok/s; load 18.8 s. These measure the wrong prompt, so they say nothing about bar 4 or browser
  accuracy for ft-v3. The weights did load and run in WebLLM. The scored file was moved out of
  `ml-evals/results/` (kept with its predictions in the session scratchpad) so it isn't read as an ft-v3 result.
- **ft-v3 browser run 2 (2026-12-23, player's Mac, Chrome 159, apple metal-3, WebLLM 0.2.88, prompt-v2 at
  `f41f9c0`): passes bar 4 and holds bars 1–3.** Median **230 ms** per message (p90 474 ms, max 1,046 ms,
  0 over 2 s); median 67 prompt tokens, TTFT 0.10 s, prefill 733 tok/s, decode 80 tok/s; load 1.5 s
  (cached). Real: **67.9% exact** (110/162), micro precision 74.9%, recall 82.1%, schema-valid 100%.
  - vs Colab bf16 ft-v3-json (69.8%): 9 rows miss only in the browser, 6 only on Colab (net −3 rows), within
    noise. vs ft-v2 in the browser: 40.1% → 67.9% exact, 266 → 230 ms median.
  - So **ft-v3 passes all four bars on real in the browser**, the first fine-tune to do so above ft-v1's
    accuracy. Synthetic and real-2 not run in the browser.
  - Result: `ml-evals/results/real/llama-3.2-1b-ft-v3-webllm-json.scorer-v1.20261223T204524.json`.
- **Number check, measured offline before any UI** (CPU, local, on ft-v3-json's Colab predictions).
  Prototype rule: level, gold and HP must appear in the message as a number (digits or words, "pair",
  "couple"); a gold or HP change may also be the sum or difference of two numbers there; a count may
  also be how often the name is written ("tear tear"); a stage or `at` must appear as "N-M", "stage N
  round M", or "stage N neutrals" for N-7. Tuned on **synthetic-v2 only**, then frozen and run on the
  real sets.
  - synthetic-v2: 0 false alarms; 23 of the 165 wrong replies with a wrong number flagged.
  - real (held out): **0 false alarms**; 4 of 16 caught (r0032 stage 6-4 from "h64", r0084 rod ×11,
    r0131 stage 3-7, r0145 azir 1 from "azir 4").
  - real-2 (held out): **0 false alarms**; 7 of 28 caught (tear ×19, yuumi ×12, alune at 4-2, and four
    items given `at` 2-1).
  - So it ships as an amber chip. It catches about a quarter of wrong numbers; most wrong numbers are
    real numbers from the message put in the wrong field, which it can't see.
  - Input-side check ("a number above 250 sends the message to the quick bar"): not adopted. ft-v3 is
    already exact on real's "hp 2000" and "800 gold"; on synthetic-v2 it would reroute 20 rows of which 8
    were exact; and real-2's "22000 damage" is ordinary text.
- **Routing quick-bar lines first, measured** (real; real-2 has no line the quick bar parses fully). On
  the 12 real lines the quick bar parses with no red chip, the quick bar is exact on 6 and ft-v3-json on 8.
  The quick bar reads "Akali 2" as gold 2 (a bare number is gold), which is wrong for natural text, so
  routing every parsable line first would lose rows. But ft-v3 returns `{}` for "u" (r0035) and "next"
  (r0098), dropping undo and next-round. Proposal for the player: route only lines made entirely of
  commands with no names (`u`, `n`, numbers, `l7`, `h64`, `4-2`) to the quick bar.
- Player's calls on routing and Beta: decision log 2026-12-23.
- **Step 7 Phase 0, bundling check (local, CPU; no browser run yet)**, on `assistant-panel`:
  - `@mlc-ai/web-llm` 0.2.88 pinned exactly in `dependencies`; `@mlc-ai/web-xgrammar` 0.1.27 (the version
    WebLLM bundles) in `devDependencies`, used only at build time. `npm audit`'s findings predate this
    (they are in `next` 16.3.8 and `semver`).
  - `npm run assistant:grammar` (`scripts/assistant-grammar.ts`) writes `src/assistant/grammar.generated.ts`
    with the browser eval's exact call. From schema sha256 `2cf204564321` (the file the browser runs used)
    it gives 74,625 characters, byte-identical on a rerun; `grammar.test.ts` fails if the schema or the
    web-xgrammar version changes without a rebuild.
  - `src/assistant/model.ts` pins the weights to commit `2e94265` and the compiled library to
    binary-mlc-llm-libs commit `146ed9c` (WebLLM's record points at `main`; same bytes on 2026-12-23,
    sha256 `8dbd7e81…`), with WebLLM's integrity check on the library. It also adds `shader-f16` as a
    required feature (the base record doesn't list it) and holds the panel's quoted figures.
  - `src/assistant/engine.ts`: capability check (adapter, shader-f16, maxBufferSize ≥ 256 MB), storage
    estimate, persist request, cache check and removal, load in a Web Worker
    (`assistant.worker.ts`), and grammar-constrained `ask`. WebLLM is imported lazily.
  - Dev page `/dev/assistant` (404 in production unless built with `ASSISTANT_DEV_PAGE=1`).
  - `next build` (Turbopack) succeeds with the worker. WebLLM is a separate 6.0 MB chunk, the engine and
    grammar a 79 KB chunk and the worker entry 2 KB; none of `/`, `/quick`, `/about` or `/dev/assistant`
    references them in its first-load scripts (each 1.19–1.23 MB, the app's data included).
  - 373 tests pass; lint and typecheck clean.
  - **Browser check by the player (2026-12-23, Chrome on the M5 Mac, production build with
    `ASSISTANT_DEV_PAGE=1`; reported in chat):** support check, download with progress, asking, cache reload
    and removal all worked through the app's bundled worker; a reload loaded from the cache in about 2 s.
    Per-message timings and persistence grant weren't reported. Found and fixed: the dev page only learned
    the cache state on "Check support", so after a reload its button read "Download and load"; it now looks
    the cache up on opening (the panel needs the same).
  - **Phase 0 is done:** WebLLM bundles from npm under Turbopack and runs from the app's worker.
- **Step 7 Phase 1a, the quick bar's reducer refactor (local, CPU; behavior-preserving)**, on `quick-reducer`
  (from `assistant-panel`):
  - `src/engine/quick.ts` exports the per-action steps the assistant will reuse: `goldStep`, `hpStep`,
    `levelStep`, `stageStep`, `nextStep` and `changeStep` (was the private `change`), all returning
    `QuickStepResult` (new state and chip text, a skip, or a red-chip reason). `runQuick` now just records
    each step's result.
  - `pickAugmentAt` (`src/engine/augments.ts`): the augment panel's pick rule moved out of
    `useGame.pickAugment` unchanged, for the contract's `at`; the store calls it.
  - Checks: `quick.test.ts`, `untracked.test.ts` and `galaxy.test.ts` byte-identical and passing; new
    `pickAugment.test.ts`; 378 tests pass, lint and typecheck clean. `runQuick` run on every message in
    synthetic-v1, synthetic-v2, data v3's val split and both real files, from an empty and a busy game state
    (10,476 runs), gives byte-identical chips, flags and states before and after.
- Then: Phase 1b, the reply-to-chips path (resolver additions, new fields, routing, the number check).
- **Step 7 Phase 1b, the reply-to-chips path (local, CPU)**, on `assistant-apply` (from `quick-reducer`):
  - `src/assistant/route.ts`: the command-only whitelist (`u`, `n`, `lv7`, `hp40`, `38g`, `3-2`, a bare
    number only beside another command); anything else goes to the model.
  - `src/assistant/resolve.ts`: exact → roman numeral → plural → unique prefix, plus name-plus-number and
    "did you mean" suggestions (spelling distance 1 for 5–7 letters, 2 for 8+, or a shared word of 4+
    letters; at most 3). A test checks it against the generator's `resolveName` on over 1,000 forms.
  - `src/assistant/numbers.ts`: the number check as amber flags (TS port of the prototype; same counts).
  - `src/assistant/apply.ts`: `parseReply` (zod), `planReply` (fixed order, number-check notes) and
    `reduceReply` (chips with tones ok / check / skipped / ask / error, destructive marks, drops and
    choices, reduced against the state at apply time through the quick bar's steps).
  - `src/assistant/messages.ts`: the app's prompt. A required test checks it, and a local test compares it
    byte for byte with `ml-data/prompts/prompt-v2` for every file pinned to the current snapshot (real-2
    and synthetic-v2, 2,076 rows: identical).
  - Offline replay of the recorded ft-v3 replies (`ft-v3-json`, Colab predictions, not new GPU runs)
    through the reducer from a fresh game, after the tolerances: 0 crashes. Red chips left are board-full
    only (real-2 20 on 19 replies, real 3, synthetic-v2 60) plus 1 star-on-item on synthetic-v2. Replies
    that can't apply (nothing to apply, or a red chip): real-2 19 of 76, real 50 of 162 (mostly all-skipped
    replies, since real messages assume state an empty game lacks), synthetic-v2 100 of 2,000. 1 invalid
    reply on real, as scored before.
  - 448 tests pass; lint and typecheck clean. Not run in the browser: no UI uses it yet.
- Then: Phase 2, the floating widget.
- **Step 7 Phase 2, the floating widget (local, CPU checks only so far)**, on `assistant-widget` (from `main`
  after #33):
  - `src/components/AssistantWidget.tsx`, mounted once in the root layout, shown on `/` and `/quick`: a
    launcher in the bottom-right corner opens a 380 × 560 window (a full-height sheet on narrow screens)
    that collapses back (Esc or –). Beta label with the summary line; an Install / Uninstall button sits in
    the header, always visible (player's call: Install with the size when not downloaded or evicted,
    disabled with the reason when the GPU can't run it; Uninstall, after a confirm, once downloaded); a
    details toggle shows the measured figures, model id, "Built with Llama" and the persistence state.
  - Replies are chips: tap to leave one out, tap a suggestion to answer an ask chip, Apply (or Enter on an
    empty box) applies the rest as one undo step. A new-game reply needs its own second click and Enter
    never applies it. Empty replies say "I didn't find anything to update (I can't answer questions yet)".
    Quick-bar replies are labeled with why the quick bar read them. ↑ in the box recalls the visible messages one by one, newest first, stopping at the oldest; ↓ walks back and, past the newest, returns to what was being typed (blank if nothing) (player's call). "Copy as example" copies a draft row
    (`src/assistant/example.ts`: the reply minus dropped chips, names as copied, a note with the model id,
    the data set and fetch date, and "own batch, never training").
  - `src/assistant/pipeline.ts`: command-only lines go to the quick bar; with no model ready (not
    downloaded, loading, unloaded) the quick bar reads the message; otherwise the model is asked with a
    3 s limit, and a timeout, error or invalid reply falls back to the quick bar. An error also restarts
    the engine before the next message (this is how a lost WebGPU device is handled: WebLLM unloads itself
    when the device is lost, so the next request fails and the engine is rebuilt).
  - `src/assistant/conversation.ts`: the conversation, the newest 5 messages (player's call), in memory for the visit (survives switching pages,
    not a full reload). Open replies are reduced against the game state each time they show or apply.
  - `src/assistant/runtime.ts`: opening the widget or focusing its input wakes it, never page load. Not
    downloaded: GPU check (no WebLLM import), then the opt-in offer with size and free space. Downloaded
    before (remembered in localStorage by model id): cache check first, so an evicted model shows "the
    browser removed the model" with a re-download button, then load. Persistence requested on opt-in.
    Unloaded after 15 minutes without a message (Claude's number; the design said "a long idle period").
  - `engine-support.ts` split out of `engine.ts` so the offer doesn't load the engine or grammar chunk.
  - The quick bar no longer grabs focus on alt-tab back when the player was typing in the widget.
  - Checks: 463 tests pass (15 new in `pipeline.test.ts`: routing, fallbacks, timeout abort, restart
    flag, state-at-apply-time, drops, empty and command replies, the copied row); lint and typecheck
    clean; `next build` succeeds. WebLLM (6.2 MB) and the grammar (80 KB) stay out of every page's
    first-load scripts; those grew from 1.19–1.23 MB to 1.26–1.30 MB with the widget in the layout.
  - **Browser check: pending** (the player's, on the production build).
  - 2026-12-24, from the player's screenshot ("too much text and overwhelming"): the description of the
    assistant (what it is, the 705 MB download, nothing sent, the quick bar until installed) moved under
    Details; the window body shows only a low-space warning before installing. "Built with Llama" stays
    always visible (the Llama license asks for prominent attribution). Then, at the player's request, the
    summary line went away: "Built with Llama" sits centered at the top of the chat area (not scrolling),
    and the summary sentence ("check each chip before applying") moved into Details.
    The empty-chat hint now reads, in the player's words: Describe a part or your entire game state, in your
    own words: "lvl 6 on 3-2 with 40 gold, guinsoos rageblade and 93 hp". I show what I understood as chips
    you can leave out or approve.
    The box's hint is now a styled overlay (a native placeholder can't style parts of itself): the keys
    (Enter, ↑, ↓) are set apart as key caps from their descriptions, "Enter sends message · ↑/↓ to recall
    messages". "Enter on an empty box applies" left the hint; the behaviour is unchanged.
    The example message then moved out of the description into its own box below it, labelled "Example"
    (the description's colon became a period).
    The box became "Examples" with two more from the player (decision log 2026-12-24).
- Then: Phase 3, the app-path eval.
- **Step 7 Phase 3, the app-path eval (local, CPU; the browser run is pending)**, on `assistant-eval` (from
  `assistant-widget`):
  - `scripts/ml/eval/routed.ts`: the app path per message, shared by the CLI and the page. Command-only
    lines go to the quick bar (read as `quickbar`, app-faithful), replies over 3 s (when timed) or invalid
    fall back to it, otherwise the model's reply. Systems end in `-routed`.
  - `npm run ml:route` (`route-predictions.ts`): a recorded predictions file to its routed file (no timeout:
    recorded runs have no per-message times).
  - `/dev/eval` (`src/components/DevEval.tsx`, gated like `/dev/assistant`): an exported prompt-v2 file through
    the app's worker, pinned model and grammar, one message at a time with no warm-up, then routed with the
    measured times. Downloads `llama-3.2-1b-ft-v3-app-json` (model-only) and `…-routed` (app path). It sends
    the export's messages (the test set's pinned names; `real` is Set 18) and reports on how many rows the
    app's own prompt is identical (expected all on real-2). Helpers in `scripts/ml/eval/app-eval.ts`.
  - **Routed scores from recorded replies (CPU only; the replies are the Colab and browser runs already
    logged, not new runs):**

    | System | Test set | Exact | Micro F1 | Valid | Routed to the quick bar |
    |---|---|---|---|---|---|
    | ft-v3-json-routed (Colab replies) | real | 71.0% (was 69.8%) | 78.9% | 100% | 3 command lines, 1 invalid |
    | ft-v3-json-routed (Colab replies) | real-2 | 25.0% (unchanged) | 79.4% | 100% | none |
    | ft-v3-json-routed (Colab replies) | synthetic-v2 | 62.4% (was 62.0%) | 88.6% | 100% | 26 command lines |
    | ft-v3-webllm-json-routed (browser run 2 replies) | real | 69.1% (was 67.9%) | 78.8% | 100% | 3 command lines |

    Routing helps a little where command lines exist and never hurts on these sets. real-2 has no
    command-only line, so it is unchanged: its gap (25% exact against about 79% of details) is the model's.
  - Checks: 467 tests pass (4 new in `app-eval.test.ts`, one of them local-only against the real-2 export);
    lint and typecheck clean; `ASSISTANT_DEV_PAGE=1 next build` builds `/dev/eval`.
  - **Browser run of `/dev/eval` (run by the player on 2026-12-24, Chrome 159 on the M5 Mac, GPU "apple
    metal-3", production build with `ASSISTANT_DEV_PAGE=1`; scored locally):**

    | System | Test set | Exact | Micro P / R / F1 | Valid | Median / p90 / max | Routed to the quick bar |
    |---|---|---|---|---|---|---|
    | ft-v3-app-json (model only) | real-2 | 19.7% (15) | 78.0 / 71.4 / 74.6% | 100% | 718 / 1,275 / 2,536 ms | – |
    | ft-v3-app-json-routed (app path) | real-2 | 19.7% (15) | 78.0 / 71.4 / 74.6% | 100% | same | none (no command lines, invalid or slow replies) |
    | ft-v3-app-json (model only) | real | 67.9% (110) | 74.9 / 82.1 / 78.3% | 100% | 213 / 456 / 2,387 ms | – |
    | ft-v3-app-json-routed (app path) | real | 69.1% (112) | 75.1 / 82.9 / 78.8% | 100% | same | 3 command lines |

    - The app's own prompt equalled the export on 76/76 real-2 rows and 115/162 real rows (real is Set 18, so
      the export's Set 18 names were sent, as planned).
    - **The app reproduces the eval page exactly:** on real, all 162 replies are byte-identical to browser run 2
      (`experiments/browser-eval`, 2026-12-23). So bundling WebLLM from npm, the app's worker and the prebuilt
      grammar change nothing.
    - **real-2 is lower in the browser than on Colab:** 19.7% exact against 25.0%, and recall 71.4% against
      78.5%. Only 28 of 76 replies are identical to Colab's, against 137 of 162 on real. The difference is the
      browser model itself (q4f16_1 weights, WebLLM's xgrammar 0.1.27 against bf16 and 0.2.9 on Colab), not the
      app, and it shows on real-2's long messages: the browser drops more units from long `set` lists. Most
      differing rows differ in `set`. Not yet analysed row by row.
    - real-2 is slower: median 718 ms against 213 ms on real, because its messages are longer (more names, so
      longer prompts and replies). Bar 4 (median ≤ 2 s) still passes; no reply went over the widget's 3 s limit.
    - The widget's quoted figures (`MODEL.measured` in `src/assistant/model.ts`) now use these app-path numbers:
      real about 69%, real-2 about 20% exact and about 75% of details (was about 25% and 80%, from Colab).
- **2026-12-24: Step 8 (what-if questions) written up as a proposal.** Planning only: no code, training,
  conversion or browser run. Read for it: `TftEngine` (`rank`, `hitNext`, `adviseAugments`), the
  `Recommendation` fields, `useRanking` and the reply path (`planReply`, `reduceReply`). Design and the
  player's calls (approved the same day): decision log 2026-12-24.

## Open questions

- Settled (decision log 2026-12-24): step 8 (what-if questions) is approved. A what-if is asked by a
  leading phrase only; the card shows the new top comp plus up to 3 changes; "A or B?" comes later; the
  player will type a `real-whatif` batch.

- Several copies of one unit on the board (player, 2026-12-23). Today the board model, board picker, quick
  bar and reducer all hold one copy per unit, with stars keyed by unit id. Allowing copies changes the
  state shape and its saved form, the picker, `fitBoard`, `remove` (which copy) and trait counting, and
  needs a rule for what "jinx 2" means with Jinx already on the board (upgrade it or add a second
  copy). Player's calls (2026-12-23): build copies as their own engine-wide PR after Phase 1b (store,
  picker, quick bar and assistant together); with Jinx already on the board, a starred mention like
  "jinx 2" asks each time whether to upgrade it or add another copy. Until then, the assistant shows
  "already on your board" as a neutral chip, not a red one.

- Settled (decision log 2026-12-23, regenerated): Data v3 and synthetic-v2 predate the 2026-12-23 calls on stage (rule 19) and unit pairs (rule 7).
  - Affected rows: 55 train rows and 4 of 2,000 synthetic-v2 rows.
  - Neither has trained or scored a model yet (only the in-memory quick-bar baseline).
  - So they could be regenerated, with the templates changed and pinned to `set19-2026-12-23`,
    rather than living with the mismatch. Player's call.

- Bar 4 failed with prompt-v1 on an M5 MacBook Pro, above a mid-range laptop (median 2.44 s).
  prompt-v2 is the response (decision log). ft-v2 passes 2 s in the browser (median 266 ms) and bars 1–3 on real (40.1% exact, against ft-v1's 48.1%). Settled for the M5 Mac; a mid-range non-Apple laptop and the synthetic set in the browser are still unrun. Whether to win back the 8 points (data v2, or prompt-v1 with KV-cache reuse) is the player's call.
  If accuracy drops, reusing the preamble's KV cache between messages is the alternative to look at.
  WebLLM 0.2.88 does that only when a request continues the previous conversation.

- Constrained decoding turns out-of-range input ("hp 2000", "800 gold", "galio 4") into wrong in-range
  values that would be applied, where free decoding gave invalid output and the quick-bar fallback
  (experiment log 2026-12-18). Accept this, or handle it? Options: an app-side check that numbers in
  the output appear in the message, or training data for out-of-range values (A24 is already a listed
  gap). This is the player's call. Data v2 now has the training-data option (out-of-range values left
  out, about 3% of train and val scalars); whether ft-v3 learns to drop them, and whether the app-side
  check is still wanted, waits on ft-v3's results.

- Settled (decision log 2026-12-18): WebLLM's json_object path can't compile our schema, so the
  browser sends a compact EBNF grammar. In Node it accepts the same outputs as Python's. The browser
  eval's schema-valid rate will confirm it end to end.
- Settled (decision log 2026-12-20): real-only failure categories go into data v2 through a contract
  audit, measured on a fresh real batch (`real-2`).

- Settled: prompt-v2 is built (decision log 2026-12-18). Whether it does as well as prompt-v1 waits
  on ft-v2.
- Settled: the trailing-space bug is fixed in data v2 (decision log 2026-12-20).
- Worth trying later: WebLLM's JSON-schema constrained decoding (`response_format`) as a separate
  system. Greedy free-text decoding is the baseline here.

- Data v4 gaps (from ft-v3's results and step 7): `undo` and `next` (ft-v3 returns `{}` for "u" and
  "next"; whole command lines are routed to the quick bar, but commands inside longer messages need
  the model); real-2's patterns (board clears, stages inside board messages, "slammed X on Y", phrases
  copied as names, invented counts); the 2026-12-23 rules without templates (neutrals, unlocked units,
  item carrier, Blind Box carry-over, pairs).

- Synthetic-data gaps: only one undo example per split survives dedupe ("u" / "undo"). Not
  generated yet: a count on a unit (A5), numbered augment names typed with digits (A10), "no X" for a
  specific thing (A19), out-of-range stars (A24), vague amounts (A33), "I'm at N" (A21), gold
  changes (rule 16b, A28b–f; the generator has "sold X" and "bought X" without amounts only), HP
  changes (rule 17b), `newGame` (rule 26), undo of the last entry (rule 25).
  Settled: all generated in data v2 (decision log 2026-12-20), undo upweighted.

- Does the Llama export test pass in the browser? If MLC conversion crashes on Colab's Python, run MLC
  from a Python 3.12 environment (set `MLC_PYTHON`, see `experiments/export-test/README.md` step 3b).
- Does MLC's weight loader in the 3.12 environment need torch? The README installs a CPU build just in
  case; this hasn't been checked.
