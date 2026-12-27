# Dao TFT

An early-game decision engine for Teamfight Tactics (Set 18). Most TFT tools answer *"what is the best final board?"* Dao TFT answers the question you actually have mid-game: **given the components, items, board, augments and gold I have right now, what should I play toward, what should I slam, and what should I hope to hit next?**

**Live demo: https://dao-tft.vercel.app**

![Dao TFT router](docs/screenshot.png)

- Product requirements: [`Dao_TFT_PRD_v2.md`](Dao_TFT_PRD_v2.md) describes the product as built, and its section 0 lists everything that changed from the original plan in [`Dao_TFT_PRD.md`](Dao_TFT_PRD.md) (v1.0).
- Methodology for players: the [About](https://dao-tft.vercel.app/about) page.

## Two ways to use it

Both pages share one game, saved in the browser, so a reload keeps it. The header stays at the top of the page while you scroll. It holds a **Reset** button that clears the game; for 8 seconds afterwards it turns into **Undo Reset**. Reset is greyed out until something has been entered, and only shows on these two pages.

### Guided (`/`)

The page is a flowchart, and each step appears once the one before it is answered. When two panels sit side by side, lines from each join and lead down to the next step.

At the top, a **Galaxy** dropdown (Set 19): the galaxy announced at the start of the game. It's optional and blocks nothing.

1. **Components** and **Held items**, side by side: the item components you hold, plus any completed items, artifacts, emblems or Radiant items. For now a Radiant item counts exactly like the completed item it upgrades (Radiant Infinity Edge as Infinity Edge). In step 2, **Your items** appears on the board, left of the traits, once you hold something, and shows all of it on an upright bench, like the item bench beside the board in-game: completed items first, then components, a slot per pick down a column, and a new column once another slot would make it taller than the board beside it (seven to a column on a narrow screen, where it sits under the board), up to three columns or 20 slots; past that, the rest are counted. Drag one component onto another (mouse or touch) to craft them: both are used up and the item they make is added, one undo step. While you drag, the target slot shows the item the pair would make. Drag a completed item onto any slot, or a component onto a completed item, to swap the two, like units on the board. The bench keeps your arrangement, saved with the game; new picks go at the end. Click a slot to remove that one.
2. **Economy & Board**, one wide panel: the economy controls across the top, the board below. It's meant to be kept up to date as you play.
   - *Economy*: your level, stage (starting at 2-1), and optionally gold and HP, plus your streak: click **Win streak** / **Loss streak** to switch between them, and set its length (0 to 20 rounds) with − and +. The **Advance round** box (to the right of the economy fields) holds the four buttons that move the game on, two by two: Next round and Undo last round on top, the combat buttons below. **Won combat** / **Lost combat** are for player combat rounds: the streak grows by one (or a new one starts at 1), a win adds 1 gold, a loss takes the stage's base damage off HP (`stageDamage` in `economy.json`: 2 in stage 2, 6 in 3, 7 in 4, 10 in 5, 12 in 6, 17 in 7; the damage for the units you lost by is unknown, so it is a lower bound to correct), then the round moves on as with Next round. **↶ Undo last round** steps back one economy change (a round, combat, or gold, HP, stage, level or streak edit); it is greyed out when the last change was elsewhere (items, board, augments, opponents), so it never undoes those. Every round's income includes streak gold: 1 for a streak of 2-4, 2 for 5, 3 for 6 or more (`income.streak` in `economy.json`). Recommendations don't use the streak. Each field has − and + buttons; the stage buttons step one round at a time, over the carousels (2-4, 3-4, …), which don't count for the economy and aren't offered. **Next round →** moves to the next round, past the carousel, and adds a round's income (5 base gold, or 4 moving on from 2-1, plus interest and streak gold), like the quick bar's `n`; the gold is marked `~` as an estimate until corrected. Once gold is in, the panel lists which comp styles are realistic, a stretch, or not realistic at that economy.
   - *Board*: your units on a hex board like the in-game one (4 rows of 7, border coloured by cost), with each unit's traits as badges on top and its stars (2- and 3-star) under them. New units fill the first free hex. Drag a unit (mouse or touch) to move it to another hex, or onto another unit to swap the two; drag it off the board (it turns grey with a red glow) and let go to take it off the team. Escape cancels a drag. Positions are saved with the game and undo like any other change, but recommendations don't use them. Click a unit to step its star level 1 → 2 → 3 → 1, and its × (on hover, always shown on touch screens) to remove it. The board's traits are listed with their level and next breakpoint (`1/2 Bodyguard`), badges filled bronze, silver, gold or prismatic once active. The list shows eight at a time, highest style first; with more, the **+** under it shows the next eight, and from the last page goes back to the first. Add units with the search above the board, laid out like the completed items search: cost tabs (All, 1-cost to 5-cost, 7-cost) beside the search box. Typing lists up to eight matches within the chosen cost, and a cost tab with nothing typed lists all of that cost; clicking the open cost tab again closes the list. The list floats over the board; click a unit to add it (or remove it if it's already on the board), or press Enter for the first match not on the board. Escape or a click elsewhere closes it. Your level caps the board, and each held Tactician's Cape, Crown or Shield adds a slot (the count, at the right of the Board heading, reads e.g. `8/8 units` with `+1 from Tactician's` under it). Lowering your level or removing a Tactician's item drops the units added last.

**Augments** sit outside the numbered flow, in a panel docked at the top left, like the augment icons beside the board in-game. Collapsed, it's a rail of three slots (2-1, 3-2, 4-2) showing what you took; click anywhere on it to expand the pickers (a slot opens that round's search), and click the panel's top bar, `‹` or Esc to collapse it. Set them at any point: the recommendations follow. Each picker lists only what that selection can offer, and shows how each offer would move the ranking before you take it. To keep the rail clear of the page, the **‹** tab on its right edge tucks it away to a slim *Augments* tab against the left edge (showing how many are picked); click that tab to bring the rail back. It stays tucked across pages until the page reloads.

Once the board is in (or skipped), the results: the top three compositions (two more are collapsed below). An **Opponents** button in the bottom-left corner opens a small window, at any point in the flow, where you search for and pick each opponent's comp; contested comps rank lower, and the cards re-rank as you pick. Each card shows:

- **Slam now**: the completed items worth crafting.
- **Hit next**: which component (carousel, creep round) moves the comp furthest.
- **Why it ranked here**: every part of the score in plain language.
- **Tags**: *lock-in* when an augment makes it clearly best, *flex enabler* when a strong augment lifts it into the top three, and *ruled out* when an augment or your economy means it can't be played.
- **Scouting**: when the comp is contested, uncontested comps that reuse your items and open frontline swaps.

Every comp also has a full page at `/comp/<slug>`.

### Quick (`/quick`)

One text bar for updating the game between fights. It sticks just under the header and is focused whenever you alt-tab back. Under it, a panel shows the game as it stands and the top three comps, one line each.

| Type | Does |
|---|---|
| Enter on an empty bar, or `n` | next round: the round moves on and gold gets a round's income (streak gold included), shown as `~` until you type the real figure |
| `38`, `l7`, `h64`, `4-2` | gold, level, HP, round |
| `jinx`, `bow`, `ie`, `unrivaled` | add a unit, component, item or augment by name, prefix or shorthand. An augment fills the next selection (2-1, 3-2, 4-2), and only if that selection offers it |
| `jinx2`, `kha zix3` | a unit at a star level, or change its level if it is already on the board (`jinx1` resets it). A full board (level plus one per Tactician's item) refuses new units |
| Tab | complete the name being typed with the first suggestion (`kha` → Kha'Zix) |
| `-bf` | remove it |
| `+ie` | add an item without using up components (an item crafted from held components uses them up) |
| `u`, or Ctrl/Cmd+Z on an empty bar | undo |
| Shift+N on an empty bar | new game, after a confirm (the same as Reset in the header) |
| `?`, or the ? button | show or hide this list |

A typical round is Enter, then `41 h72`. Before you press Enter, chips under the bar show what the line will do, and a word the bar does not understand turns red and blocks the line. Undo history lasts until the page reloads. Shorthand lives in [`src/data/aliases.json`](src/data/aliases.json). The parser is [`src/engine/quick.ts`](src/engine/quick.ts).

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
src/store/        Zustand game state, saved to localStorage, with undo
scripts/          fetch-cdragon.ts, fetch-tftacademy.ts, fetch-tactics-items.ts, fetch-tactics-set.ts, reconcile-data.ts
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

The header shows the patch the recommendations are for.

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
"khazix-reroll": [
  {"augment": "DA_18_RivalsAugment", "strength": "core", "note": "Unrivaled powers up the Rival trait that Kha'Zix runs."},
  {"augment": "DA_ChampDelivery", "strength": "good"}
]
```

- `augment` is the snapshot's id; search `src/data/snapshot.json` for the augment's name to find it.
- `strength` is `core`, `strong`, `good`, `avoid` or `unplayable`. `note` is shown on the card; every `core` and `strong` pick needs one (a test checks).
- `rules` apply one augment to every comp of the given styles, so a broad effect is written once. A comp that lists the same augment keeps its own entry:

  ```json
  {"augment": "DA_NoScoutNoPivot", "when": {"styles": ["fast-8", "fast-9"]}, "strength": "unplayable", "note": "Units that fight can't be benched or sold, ..."}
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
- **Data validation**: every unit, item, augment and alias must exist in the Community Dragon snapshot. The check runs in tests *and* at build time, so a patch that removes a unit fails CI instead of shipping a stale comp.

GitHub Actions runs lint, typecheck, tests and the production build on every push to `main` and every pull request.

## Not built yet

Patch history and a patch selector, a graph-style flowchart, Riot API integration (automatic scouting), a desktop overlay, and usage analytics. Galaxy-style starting modifiers are not modelled. See section 10 of the [PRD](Dao_TFT_PRD_v2.md) for the roadmap.

## Disclaimer

Dao TFT is an independent portfolio project and is not endorsed by Riot Games. Teamfight Tactics and Riot Games are trademarks of Riot Games, Inc. Set 19 unit, item and augment data and icons come from [tactics.tools](https://tactics.tools/); earlier sets' came from [Community Dragon](https://www.communitydragon.org/).
