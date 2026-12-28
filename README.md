# Dao TFT

An early-game decision engine for Teamfight Tactics (Set 19). Most TFT tools answer *"what is the best final board?"* Dao TFT answers the question you actually have mid-game: **given the components, items, board, augments and gold I have right now, what should I play toward, what should I slam, and what should I hope to hit next?**

**Live demo: https://dao-tft.vercel.app**

![The Guided page: galaxy, components and items, the Economy & Board panel, and the top three comps](docs/screenshot.png)

- Product requirements: [`Dao_TFT_PRD_v2.md`](Dao_TFT_PRD_v2.md) describes the product as built, and its section 0 lists everything that changed from the original plan in [`Dao_TFT_PRD.md`](Dao_TFT_PRD.md) (v1.0).
- Methodology for players: the [About](https://dao-tft.vercel.app/about) page.

## Using it

There are two pages for the same game: **Guided** walks you through it step by step, and **Quick** is a text bar for updates between fights. The **Assistant** (beta) is on both, and takes the same updates in plain words.

A typical game on the Guided page:

1. **At the start**, pick the galaxy and click the components you hold.
2. **Each round**, press *Won combat*, *Lost combat* or *Next round*. Stage, gold, HP and streak move on by themselves; correct anything that's off.
3. **As things change**, add units to the board, craft items on the bench, and set your augments and your opponents' comps.
4. **Read the cards** at the bottom: they re-rank with every change.

The game is saved in the browser, so a reload keeps it. The header stays at the top of the page and shows the patch the recommendations are for. **Reset**, beside the logo on the Guided and Quick pages, clears the game; for 8 seconds afterwards it turns into **Undo Reset**.

### Guided (`/`)

The page is a flowchart, and each step appears once the one before it is answered. Three panels float around it, usable at any point: **Augments** (top left), **Opponents** (bottom left) and **Assistant** (bottom right).

#### Galaxy

The galaxy announced at the start of the game (Set 19). It's optional and blocks nothing.

#### Step 1: components and items

Two panels side by side. Click each component you hold (right-click removes one), and search for anything already built: completed items, artifacts, emblems or Radiant items. For now a Radiant item counts exactly like the completed item it upgrades.

#### Step 2: Economy & Board

One wide panel, meant to be kept up to date as you play.

**Economy**, across the top:

- **Level, stage, gold, HP and streak.** Click your level; type the others or use − and +. Click **Win streak** / **Loss streak** to switch between the two. Stages skip the carousels (2-4, 3-4, …), which don't count for the economy.
- **Advance round** holds the buttons that move the game on:

  | Button | Does |
  |---|---|
  | Next round → | next round, plus a round's income: 5 base gold (4 moving on from 2-1), interest and streak gold (1 for a streak of 2-4, 2 for 5, 3 for 6 or more) |
  | Won combat | the win streak grows (or starts at 1), +1 gold, then the same as Next round |
  | Lost combat | the loss streak grows (or starts at 1), the stage's base damage comes off HP, then the same as Next round |
  | ↶ Undo last round | takes back the last economy change; greyed out when the last change was something else, such as an item or a unit |

  Gold worked out this way is marked `~` until you correct it. The damage from a loss leaves out the units you lost by, so HP may need correcting too. The figures are in [`economy.json`](src/data/economy.json).
- **At this economy** lists which comp styles are realistic, a stretch or not realistic, once stage and gold are in. The streak only affects gold, not the ranking directly.

**Board**, below it, laid out like the in-game one:

- **Add units** with the search above the board. Type a name, or click a cost tab to list every unit of that cost. Click a unit to add it (or remove it), or press Enter for the first match.
- **Click a unit** to step its stars 1 → 2 → 3 → 1. **Drag it** to another hex to move it, onto another unit to swap, or off the board to remove it (its × does the same). Positions are saved but don't affect recommendations.
- **Traits** are listed beside the board with their count and next breakpoint, coloured once active. The list shows eight at a time; **+** shows the next eight.
- **Your items**, the bench left of the traits, shows everything from step 1. Drag one component onto another to craft them, drag anything else to swap slots, and click a slot to remove it.
- **Your level caps the board**, and each held Tactician's Cape, Crown or Shield adds a slot. Lowering the cap drops the units added last.

No units yet? *I have no units yet — continue* goes straight to the results.

#### Augments

A rail of three slots (2-1, 3-2, 4-2) at the top left. Click it to open the pickers, and click the top bar, `‹` or press Esc to close them. They fill in order, and each lists only what that selection can offer. Once you pick one, it shows your best comp now, which comps your augments boost and any they rule out. The **‹** tab on the rail's edge tucks it away to a slim tab at the side of the page.

#### Opponents

Opens a small window where you pick the comp each of your seven opponents is playing. Contested comps rank lower.

#### Results

The top three comps, with two more collapsed below. Each card shows:

- **Fit grade** (S to D) and the comp's tier, with a tag when an augment makes it clearly best (*lock-in*) or lifts it into the top three (*flex enabler*).
- **Why it ranked here**: what helped (+) and hurt (−), in plain language. A comp your economy, augments or galaxy rules out says so at the top.
- **Scouting**, when the comp is contested: uncontested comps that reuse your items, and open frontline swaps.
- **Items & augments**, collapsed to one line until clicked: **Slam now** (completed items worth crafting), **Hit next** (which component moves the comp furthest), **Still missing**, and the augments to look for or avoid.

Click a comp's name for its full page (`/comp/<slug>`).

### Quick (`/quick`)

![The Quick page: the text bar, the game as it stands, and the top comps](docs/screenshot-quick.png)

One text bar for updating the game between fights. It sticks just under the header and is focused whenever you alt-tab back. Under it, a panel shows the game as it stands and the top three comps, one line each.

| Type | Does |
|---|---|
| Enter on an empty bar, or `n` | next round: the round moves on and gold gets a round's income (streak gold included), shown as `~` until you type the real figure |
| `38`, `l7`, `h64`, `4-2` | gold, level, HP, round |
| `jinx`, `bow`, `ie`, `bodyguard training` | add a unit, component, item or augment by name, prefix or shorthand. An augment fills the next selection (2-1, 3-2, 4-2), and only if that selection offers it |
| `golden gala` | set the galaxy |
| `jinx2`, `kai sa3` | a unit at a star level, or change its level if it is already on the board (`jinx1` resets it). A full board (level plus one per Tactician's item) refuses new units |
| Tab | complete the name being typed with the first suggestion (`kai` → Kai'Sa) |
| `-bf` | remove it |
| `+ie` | add an item without using up components (an item crafted from held components uses them up) |
| `u`, or Ctrl/Cmd+Z on an empty bar | undo |
| Shift+N on an empty bar | new game, after a confirm (the same as Reset in the header) |
| `?`, or the ? button | show or hide this list |

A typical round is Enter, then `41 h72`. Before you press Enter, chips under the bar show what the line will do, and a word the bar does not understand turns red and blocks the line. Undo history lasts until the page reloads. Shorthand lives in [`src/data/aliases.json`](src/data/aliases.json). The parser is [`src/engine/quick.ts`](src/engine/quick.ts).

### Assistant (beta)

The **Assistant** button in the bottom-right corner of both pages opens a chat window. Describe any part of your game in your own words, such as `lvl 6 on 3-2 with 40 gold, guinsoos rageblade and 93 hp`. It replies with what it understood as chips: tap one to leave it out, then **Apply** (or press Enter on an empty box). Nothing changes until you apply, and applying is one undo step.

- It's a small model (Llama 3.2 1B, fine-tuned for this site) that runs on your own GPU. **Install** downloads it once, about 705 MB, and only when you click; **Uninstall** removes it. Nothing you type is sent anywhere.
- It needs a browser with WebGPU and a GPU that supports 16-bit shaders. Without it, or until it's installed, the quick bar reads your messages, so quick-bar commands work there too.
- It only fills in the game state. It doesn't answer questions or rank comps; the engine does the ranking.
- It makes mistakes, and did worse on Set 19 messages than Set 18 ones when tested, so check each chip. **Details** in the window shows how it measured. Plans and results are in [`docs/ml-plan.md`](docs/ml-plan.md).

## How the ranking works

The full spec is in section 8 of the [PRD](Dao_TFT_PRD_v2.md). In short:

**Items are allocated, not overlapped.** Each comp lists the completed items it wants, weighted 1 (flex) to 3 (core). Every item uses up two components, so a comp's items compete for the same pool. [`allocate.ts`](src/engine/allocate.ts) searches the subsets of a comp's items that your components can actually build, and keeps the best:

```
value = Σ weight of crafted items + 0.35 × weight of each unbuilt item a leftover component still goes into
```

Branches are cut as soon as the components run out, and you only hold a handful, so the search is tiny. Results are cached. The same search drives *Slam now* (the items it chose) and *Hit next* (re-run with one more component).

**Then [`router.ts`](src/engine/router.ts) scores each comp:**

```
score = (value / best possible value for n components) × tier weight (S 1.0, A 0.85, B 0.7, C 0.5)
      + augment bonus + held item bonus + board bonus + star bonus
      − scout penalty − 0.3 per held item with no holder
```

The score is shown as a fit grade: S ≥ 0.85, A ≥ 0.65, B ≥ 0.45, C ≥ 0.25, otherwise D. Grades are 0.2 apart, and most rules below are written in grades.

| Input | Effect |
|---|---|
| **Augments** ([`comp-augments.json`](src/data/comp-augments.json)) | Each comp lists augments with a strength: `core` +0.3, `strong` +0.2, `good` +0.1, `avoid` −0.1, or `unplayable` (graded D, listed last). Bonuses add up to at most +0.5. |
| **Galaxy** ([`galaxy-rules.json`](src/data/galaxy-rules.json)) | Set 19's galaxy for the game, picked at the top of the guided flow or typed in the quick bar. Each galaxy's rules favor comps by style, unit, hero augment tier or emblems: `favored` +0.15, `slight` +0.08, `tiny` +0.04 (set in the file), or `unplayable` (graded D, listed last). A comp gets its galaxy's strongest matching rule once. |
| **Held artifacts and emblems** ([`items.ts`](src/engine/items.ts)) | One fills an item slot on the unit that wears it (TFT Academy's holder, or tactics.tools' best carry). It also adds +0.2 if TFT Academy builds it in the comp, plus the placement gain tactics.tools measures (×0.6 on the carry, ×0.3 on another unit), or +0.08 for an emblem of a trait the comp runs. Capped at 0.4 per item and 0.45 for all. |
| **Items with no holder** | A held item that no unit in the comp would use well costs 1.5 grades. Item roles (tank, AD, AP, hybrid) decide when no guide does, so Deathblade sinks an AP comp and Sunfire Cape sinks nothing. Tactician's items ([`board.ts`](src/engine/board.ts)) never count against a comp, since an extra board slot helps every comp. |
| **Board** | Up to +0.05 at levels 3–6, +0.1 at 7, +0.15 from 8. A unit the comp plays counts fully; one sharing a trait counts half. Early boards are cheap to replace; items are not. |
| **Reroll carries** | A reroll comp with none of its carries on a non-empty board drops one grade. A 2-star carry adds half a grade, a 3-star carry a full grade, a 3-star 3-cost carry two grades. |
| **Levelling past a reroll** | Level 6+ from 3-2 (1-cost), 7+ from 3-5 (2-cost) or 8+ from 4-1 (3-cost) without a 3-star carry of that cost: two grades down, and the style is marked not realistic. |
| **Economy** ([`economy.ts`](src/engine/economy.ts)) | With stage and gold entered, the game is played forward round by round (income, interest, free XP, typical losses) until the player can afford the style's roll level and roll gold. Reached after the deadline or after running out of HP: *unrealistic*, graded D. Reached late, at more than half your HP, or a reroll you have out-levelled by two: *stretch*, down one grade. More than ten rounds out it never calls a stretch, so every style stays open at 2-1. |
| **Scouting** ([`scout.ts`](src/engine/scout.ts)) | Each opponent's comp marks its units as contested. A contested carry costs 0.1 per opponent (up to 3), and a contested frontline 0.03 per unit (up to 0.12). |

Every comp has a style (`reroll-1`, `reroll-2`, `reroll-3`, `fast-8`, `fast-9`), which the economy, board and star rules depend on. A comp that is ruled out always sorts below every playable comp.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # engine and data tests
npm run lint
npm run typecheck
npm run build        # also validates every comp against the data snapshot
npm run fetch-data   # refresh src/data/snapshot.json from Community Dragon
npm run fetch-comps  # refresh src/data/comps-tftacademy.json from TFT Academy's tier list
npm run fetch-items  # refresh src/data/item-stats.json from tactics.tools
npm run fetch-tactics-set  # Set 19 snapshot and augment pools from tactics.tools, while Community Dragon lacks the set (add -- --out <dir> to preview)
npm run reconcile-data  # after fetch-data: repair renamed or removed ids in the hand-kept files
```

## Layout

```
src/engine/       plain TypeScript, no React: allocation, ranking, augments, items, board size, economy, scouting, quick-bar parser
src/data/         zod schemas, hand-written comps/*.json, TFT Academy comps, Set 19 snapshot (tactics.tools),
                  hand-edited augment, economy and alias files, validation
src/app/          Next.js App Router pages: /, /quick, /comp/[slug], /about
src/components/   UI
src/assistant/    the in-browser assistant: model runtime, prompt, reply checks, quick-bar fallback
src/store/        Zustand game state, saved to localStorage, with undo
scripts/          fetch-cdragon.ts, fetch-tftacademy.ts, fetch-tactics-items.ts, fetch-tactics-set.ts, reconcile-data.ts
scripts/ml/       the assistant's training data generator and evals (data in ml-data/, reports in ml-evals/)
```

The engine runs entirely in the browser, so results are instant and the whole site is static.

## Data

| Source | File | Updated |
|---|---|---|
| [tactics.tools](https://tactics.tools/info/units): Set 19 units, traits, items (Radiant items included, each tied to its base item by name), augments, icons (Community Dragon has no Set 19 yet) | `snapshot.json` | daily, automatically |
| [TFT Academy tier list](https://tftacademy.com/tierlist/comps): boards, items, stage tips, recommended augments | `comps-tftacademy.json` | daily, automatically |
| [tactics.tools](https://tactics.tools/): artifact and emblem holders, most-built items | `item-stats.json` | daily, automatically |
| Hand-written comps | `comps/*.json` | by hand |
| Augment picks for each comp | `comp-augments.json` | by hand |
| Set 19 galaxies (no public source lists them) and how each shifts recommendations | `galaxies.json`, `galaxy-rules.json` | by hand |
| Augments the app doesn't track (Blind Box): never offered, and naming one changes nothing | `untracked-augments.json` | by hand |
| [tactics.tools](https://tactics.tools/info/augments): augments each selection offers | `augments-{2-1,3-2,4-2}.json` | daily, automatically |
| Economy estimates | `economy.json` | by hand |
| Quick-bar shorthand | `aliases.json` | by hand |

- Set 19 has no hand-written comps yet (the 12 Set 18 ones were removed with the move); `src/data/comps/README.md` says how to add one.
- Every comp is converted from TFT Academy's tier list by `npm run fetch-comps`. Comps a hand-written comp covers are skipped. Summaries and "play when" lines are generated, and Situational comps are listed as C tier.
- Until a comp has its own entry in `comp-augments.json`, it uses TFT Academy's recommended augments as "good" picks. Strengths written by hand are editorial, not measured lifts.

### Daily refresh

[`refresh-data.yml`](.github/workflows/refresh-data.yml) runs `fetch-tactics-set` (`fetch-data`, Community Dragon, before Set 19), `fetch-comps` and `fetch-items` every day at 13:00 UTC (or by hand from the Actions tab), then `reconcile-data`. That compares the new snapshot with the committed one and repairs the hand-kept files: an id the source renamed (same name, new id) is rewritten everywhere, and a removed augment or alias target is dropped from the augment pools, `comp-augments.json` and `aliases.json`. A unit or item a hand-written comp still needs is left alone, so the check fails and a person decides. Each repair is listed in the commit message. If the data changed and lint, typecheck, tests and the build pass, it commits to `main` and Vercel deploys. If the check fails (for example, TFT Academy renamed a guide that `comp-augments.json` lists), it force-pushes the data to the `data-refresh` branch, opens a pull request and fails the run, so `main` never gets data that breaks the build. The run summary lists what changed, what was reconciled, and the TFT Academy augments that `comp-augments.json` is missing. A file's `fetchedAt` changes only when its data does, so a quiet day makes no commit.

The refresh never edits the hand-written comps or augment picks.

## Maintaining the hand-edited data

### Augments after a patch

`src/data/comp-augments.json` is the only place augment picks live, and no script overwrites it. Each comp's list is keyed by its slug:

```json
"<comp-slug>": [
  {"augment": "<augment-id>", "strength": "core", "note": "Why this comp is built around it."},
  {"augment": "<augment-id>", "strength": "good"}
]
```

- `augment` is the snapshot's id; search `src/data/snapshot.json` for the augment's name to find it.
- `strength` is `core`, `strong`, `good`, `avoid` or `unplayable`. `note` is shown on the card; every `core` and `strong` pick needs one (a test checks).
- `rules` apply one augment to every comp of the given styles, so a broad effect is written once. A comp that lists the same augment keeps its own entry:

  ```json
  {"augment": "da_noscoutnopivot", "when": {"styles": ["fast-8", "fast-9"]}, "strength": "unplayable", "note": "Units that fight can't be benched or sold, ..."}
  ```
- A comp lists at most 10 augments of its own. Update `patch` and `checkedAt` when you review the file.
- `npm run fetch-comps` prints the augments TFT Academy recommends that the file is missing, and comps it does not cover yet.
- The build fails on an unknown augment id, an augment listed twice for one comp, or a slug that matches no comp.

### Items

A patch that adds a crafted item fails a test until the item gets a role in `ITEM_ROLE` ([`src/engine/items.ts`](src/engine/items.ts)).

### Economy model

[`src/data/economy.json`](src/data/economy.json) holds the estimates behind the economy check, so they can be tuned without touching code. It sets the XP for each level, free XP per round, the share of the next level's XP assumed banked (the app does not ask), income and interest, carousel and PvE rounds, typical loss damage by stage, and how often a player saving gold loses. Each style has a `rollLevel`, the `rollGold` it needs there, the `ideal` stage it usually spikes and the `deadline` after which it is out of reach. The economy tests pin two worked examples (level 8, 30 gold, 20 HP on 4-2 rules out Fast 9; level 5, 60 gold on 3-5 leaves only 1- and 2-cost rerolls), so a change that breaks them fails CI.

## Testing and CI

- **Allocation**: a hand-worked example, plus property tests over random sets of components. The search never spends a component twice, never gets worse when a component is added, and never exceeds the optimistic bound.
- **Ranking, augments, items, board size, economy, scouting, quick bar**: behaviour tests (lock-in, flex enabler, penalty sizes, carry swaps, star and level rules, Tactician's item slots, the economy's worked examples, command parsing).
- **Data validation**: every unit, item, augment and alias must exist in the data snapshot. The check runs in tests *and* at build time, so a patch that removes a unit fails CI instead of shipping a stale comp.

GitHub Actions runs lint, typecheck, tests and the production build on every push to `main` and every pull request.

## Not built yet

Patch history and a patch selector, a graph-style flowchart, Riot API integration (automatic scouting), a desktop overlay, and usage analytics. See section 10 of the [PRD](Dao_TFT_PRD_v2.md) for the roadmap.

## Disclaimer

Dao TFT is an independent portfolio project and is not endorsed by Riot Games. Teamfight Tactics and Riot Games are trademarks of Riot Games, Inc. Set 19 unit, item and augment data and icons come from [tactics.tools](https://tactics.tools/); earlier sets' came from [Community Dragon](https://www.communitydragon.org/).
