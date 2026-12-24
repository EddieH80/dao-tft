# Game-state contract

What the on-device model outputs for one player message, how the app applies it, and how to label
training and test data. This is step 2 of `docs/ml-plan.md`. The schema lives in
`src/assistant/contract.ts`; `src/assistant/contract.test.ts` shows valid and invalid outputs.

The model only translates (see the core design rule). It copies the player's words into a fixed
shape. Everything that needs game knowledge (which id a name means, what a recipe uses, whether the
board has room, what an augment selection offers) is done by code that already exists in
`src/engine/quick.ts`, against the snapshot loaded at runtime.

## 1. The output

The model emits one JSON object, a **partial update**: fields it leaves out are unchanged. `{}` means
"nothing to update" (questions, plans, scouting).

```ts
StateUpdate = {
  undo?:   true                         // "u" / "undo" as a command; nothing else with it
  newGame?: true                        // "new game": reset everything; nothing else with it
  level?:  int 2–10
  next?:   true                         // "n", "next", "next round"
  gold?:   int 0–250
  goldChange?: int −250–250, not 0      // +sold for N, N from an orb / −rolled, bought units or xp for N
  hp?:     int 0–100
  hpChange?: int −100–100, not 0        // "lost 15 hp" → −15
  stage?:  "N-M", N 2–7, M 1–7          // the current round
  clear?:  ("components" | "items" | "board" | "augments")[]
  set?:    Mention[]                    // what the player holds (no event verb)
  remove?: Mention[]                    // sold / lost / used
  add?:    Mention[]                    // got / hit / took
  craft?:  Mention[]                    // made / built / slammed; bare names in quick-bar syntax
}
Mention = {
  name:   string, 1–40 chars, as the player typed it
  count?: int 2–20                      // left out for one
  stars?: 1 | 2 | 3
  at?:    "2-1" | "3-2" | "4-2"         // augment selection
}
```

Limits match the quick bar (`MIN_LEVEL`, `MAX_LEVEL`, `MAX_GOLD`, `MAX_HP`) and `StageLabel` in
`src/data/schema.ts`. The gold cap is 250 (raised from 200 in both places, player's call
2026-11-19; arbitrary: more is possible but very unlikely). The schema also rejects:

- unknown keys, anywhere (strict objects);
- `null` and `false` (leave a field out instead), and empty lists;
- `undo` or `newGame` together with any other field;
- `hp` together with `hpChange` (a stated total wins; rule 17b);
- `gold` together with `goldChange` (a stated total wins; rule 16b);
- `count: 1` (leave it out), so each label has exactly one form;
- `count` with `stars`, and `at` with either;
- the same name (case-insensitive, with the same `stars` and `at`) twice in one list (merge it into
  `count`).

**Serialization for training:** compact JSON, keys in the order above, mentions in the order the
player said them. Evals parse the JSON and compare objects, so key order doesn't affect scoring;
the fixed order just makes training targets consistent.

**Prompt input:** the player's message, plus the names found in it (`src/assistant/prompt.ts`,
player's call 2026-11-19). The app matches the message against the snapshot and aliases
(deterministic: aliases first, then names, prefixes and typos) and lists each run of typed words
with what it could be: `"ie" = Infinity Edge (item)`. The model still copies the typed words
(rule 1); the list is a hint, and the app resolves names itself (section 4). The model is never
given the whole catalog, ids or the current state. It doesn't need the state, because every field
is either absolute (`level: 7`) or an event (`add`) that the app applies to the state it already
has.

## 2. Applying an update

```
text → model → JSON.parse → StateUpdateSchema.safeParse → resolve names → reduce → preview → useGame.apply(next)
                    └── any failure here: fall back to runQuick(text) ──┘
```

0. **Command-only lines go to the quick bar; every other message goes to the model** when it's loaded
   (changed 2026-12-23, player's call; was "every message goes to the model", 2026-11-14). A line goes
   to the quick bar only if **every** token matches a whitelisted command pattern: `u`/`undo`,
   `n`/`next`, `l7`/`lv7`/`lvl7`, `h64`/`hp64`/`64hp`, `g52`/`52g`, a stage `4-2`, and a bare number
   only when the line has at least one other command (`n 38`). A lone bare number (`52`) goes to the
   model. Any other token, including a typo that resolves no name ("akli 2"), sends the whole line to
   the model, so a line is never routed for lacking names. Why: ft-v3 returns `{}` for "u" and "next",
   silently dropping undo and next round. Labels are unchanged: quick-bar lines are still labeled to
   mean what the quick bar would do (rules 22–25), and the model still has to learn them for commands
   mixed into longer messages (data v4).
1. **Validate.** Bad JSON or a failed `safeParse` means the output is discarded and the quick bar
   parses the text instead (project rule). `{undo: true}` skips the remaining steps and calls
   `useGame.undo()`.
2. **Resolve** each `name` to an id (section 4).
3. **Reduce** the update to a new `QuickState`, step by step, using the quick bar's own logic (table
   below). Each step produces a preview chip (`QuickStep`) exactly like the quick bar's.
4. **Preview and apply.** As in `QuickBar`, the player sees the chips. If every chip is ok, one
   `useGame.apply(next)` commits the whole update as **one undo step**. Unknown and ambiguous names
   ask the player instead (section 4, step 6) and don't block the rest. If any other chip is red, nothing
   is applied.

Calling the individual store actions instead would record one undo step per field and skip the
preview. That's why the update goes through `QuickState` and `apply`, the quick bar's path.

### Mapping onto existing code

| Update field | Store action it stands for | Code reused in the reducer |
|---|---|---|
| `level` | `setLevel` | `fitBoard` (drops the last-added units if the board shrinks), as `runQuick`'s `level` case |
| `undo` | `undo` | called directly, as `QuickBar` does for a lone `u` |
| `newGame` | `reset` | called directly, like `undo`; `reset` is already one undo step, so it can be undone |
| `next` | `nextRound` | `advanceRound` (stage +1, gold plus income, `goldEstimated: true`) |
| `gold` | `setGold` | `runQuick`'s `gold` case (also sets `goldEstimated: false`) |
| `goldChange` | `setGold(gold + change)` | new: stored gold plus the change, clamped to 0–250; `goldEstimated` is left as it was |
| `hpChange` | `setHp(hp + change)` | new: stored HP plus the change, clamped to 0–100 |
| `hp` | `setHp` | `runQuick`'s `hp` case |
| `stage` | `setStage` | `runQuick`'s `stage` case (checks against `stageLabels`), except that a stage before the stored one is skipped: a message naming an earlier round doesn't move it back. With no stored stage, it is set (player's call, 2026-12-23) |
| `add` component | `addComponent` | `change(s, "add", …)` component branch |
| `remove` component | `removeComponent` | `change(s, "remove", …)` |
| `add` item | `addItem` | `change(…, keepComponents: true)`: quick bar's `+name` |
| `craft` (any name) | `addItem` + 2× `removeComponent`, or the plain add | `change(s, "add", …, keepComponents: false)`: the quick bar's plain name. An item uses both components when held; anything else is added as by `add` |
| `remove` item | `removeItem` | `change(s, "remove", …)` (refits the board when a Tactician's item goes) |
| `add`/`set` unit | `toggleUnit` / `setStars` | `change` unit branch (team-size check, `starsOn`) |
| `remove` unit | `toggleUnit` | `change(s, "remove", …)` |
| `add`/`set` augment | `pickAugment` | `change` augment branch (`augmentProblem`: order, duplicates, stage pool) |
| `at` on an augment | `pickAugment(selection, id)` | `pickAugment`'s rule: selection *i* must be ≤ the number of picks made |
| `set` component/item | `addComponent` / `addItem` | same as `add`: `change(…, keepComponents: true)` |
| `add`/`set`/`craft` galaxy | `setGalaxy` | `change` galaxy branch: the game's one galaxy, replacing any earlier one |
| `remove` galaxy | `setGalaxy(null)` | `change(s, "remove", …)` when it is the stored galaxy |
| `clear` | `apply` | new: empty the category, then reuse the above per mention |

**Order.** Steps run in this fixed order, whatever order the player wrote them in:
`level → next → clear → set → remove → add → craft → stage → gold / goldChange → hp / hpChange`. Level comes first so unit
additions see the right team size. `next` runs before `stage` and `gold`, so "n 38" means "next
round, and I have 38" (the quick bar's usual line). The quick bar is order-sensitive and reads
"38 n" as 38 plus a round's income; here it is 38. That's a known difference, and a rare line. `remove` runs before `add` so "sold jinx, put in vi" works on a
full board. `add` runs before `craft` so "got a sword and made IE" can use the new sword.

**`set` semantics** (from your answers):

- **Components, items:** added on top of what's stored, exactly like `add` ("2 bows sword" with 1
  bow stored gives 3 bows and a sword). Nothing stored is replaced or used up. To replace a category,
  the label adds `clear` ("no components", then the list). Changed 2026-11-14: this replaced the
  category before.
- **Units:** upsert. A unit not on the board is added (at `stars`, or 1); a unit already there gets
  `stars` if given, otherwise nothing changes. The rest of the board stays. To replace the board, the
  label adds `clear: ["board"]`.
- **Augments:** upsert, like units: an augment not yet taken goes to its `at` selection, or without
  `at` to the next open selection if that selection offers it (its earliest possible stage).
  Otherwise, for example Prismatic Tons of Stats (3-2 or 4-2) with no 2-1 pick stored, the app asks
  the player which round it was taken at instead of guessing (confirmed 2026-11-14).
  To replace them, the label adds `clear: ["augments"]`. Players usually name the pick they just
  made, and replacing would drop the earlier picks (confirmed 2026-11-14).

**Tolerances where the reducer differs from the quick bar,** because the model can't see the state:

- `count` on a unit is ignored ("2 jinx" means the unit goes on the board, stars unchanged; see your answer).
- `stars` in `remove` is ignored ("sold my 2 star jinx").
- A unit already on the board with no `stars` (or the same stars), or a galaxy that's already set,
  is a no-op with a neutral chip in any list (`set`, `add`, `craft`), not an error. An augment in
  `set` that's already taken is a no-op too; in `add` it is still an error. (Open: the player
  points out a board can hold several copies of a unit, which the app's one-copy board model doesn't
  allow yet. Planned as its own PR; then a starred mention of a held unit asks: upgrade it or add
  another copy. See the plan's open questions.)
- `remove` of something not held is a no-op with a neutral chip, not an error.
- An augment whose `at` names a selection that can't offer it is skipped with a neutral chip,
  `Duplicator Deal isn't offered at 2-1, so it's skipped`, and the rest of the update still applies.
  The quick bar, which has no `at`, skips one the next open selection can't offer the same way
  (player's call, 2026-12-23). Without `at`, the `set` rule above (ask which round) still holds.
- An untracked augment (Blind Box, `src/data/untracked-augments.json`) changes nothing: a neutral
  chip tells the player to enter the augment it gave and their gold instead. Blind Box would need a
  conditional 4th augment choice (player's call, 2026-12-23).
- An augment past the next open selection (Prismatic Tons of Stats `at: "3-2"` with no 2-1 pick) is
  skipped with a neutral chip, `… not added: add your 2-1 augment first`, and the rest still applies.
  (Proposed by Claude, confirmed by the player 2026-12-23.)
- `at` on a non-augment is ignored: the mention applies and its chip turns amber, `(check: ignored
  "2-1")`. (Proposed by Claude, confirmed by the player 2026-12-23.)
- `stars` on a non-unit (after the number fallback, section 4 step 4) and `count` on an augment are
  error chips, as in the quick bar. A full board is an error chip too. (`craft` of a non-item is a
  plain add, so quick-bar lines label kind-free.)

### Changes this needed in step 7 (done in Phases 1a and 1b, 2026-12-23)

- Export the per-action reducer from `quick.ts` (`change` and the scalar cases of `runQuick`) so the
  quick bar and the assistant share one implementation.
- Move `pickAugment`'s selection rule out of the store into a pure helper, for `at`.
- Two resolver additions from section 4: plural fallback and name-plus-number fallback.
- A numeral fallback for rule 2: a name ending in 1–3 (optionally `+`) retries with a roman numeral
  (`glass cannon 2` → Glass Cannon II). Data v2 trains on such names (A10); the generator's
  `resolveName` in `scripts/ml/vocab.ts` already does it.
- `stage`: skip a labeled stage that is before the stored one, with a neutral chip; set it when none
  is stored (player's call, 2026-12-23). The quick bar's typed `N-M` still sets any round.
- `goldChange` and `hpChange`: add them to the stored value, clamped (gold 0–250, HP 0–100), with a
  chip like "Gold 40 → 26".
- `newGame`: call `useGame.reset()`, as `undo` calls `useGame.undo()`.
- Unknown names: "did you mean" suggestions by spelling and shared words, dropping with a notice,
  and skipping a `clear` whose mentions were all dropped (section 4, step 6).

## 3. Scope

### In scope for v1

| Field | Why |
|---|---|
| Level, gold, HP, stage | Core engine inputs; absolute values; trivial to validate |
| Gold changes from selling, rolling, buying units or xp | Players report these instead of a total; the app does the arithmetic |
| Components with counts | The main input to item allocation |
| Completed items, emblems, artifacts | Feed allocation and item pull; the catalog's `holdables` already covers all three |
| Crafting (`craft`) | Players say "slammed IE" constantly; the quick bar's recipe logic does the work |
| Board units with star levels | Board fit and reroll star bonuses |
| Augments, with selection (`at`) | Augment modifiers and unplayable rules |
| `clear` | Lets "no components" and full-board statements be expressed without a separate field |
| `next`, `undo` | Every message reaches the model, so the quick bar's `n` and `u` must survive it. The app does the work (`advanceRound`, `undo`); the model only flags them |
| Galaxy (Set 19) | One per game and it changes the whole game; named in `set` like anything held (rule 27). Added 2026-12-22, player's call; no schema change |

### Deferred

| Thing | Example | Why deferred |
|---|---|---|
| Opponents / scouting | "two people on ashe" | Needs mapping text to comps, a separate UI (`setOpponent`) and phrasing; v1 labels `{}` |
| Other relative gold | "+10 gold" (no source) | Gold changes need a stated source: selling, an orb, a galaxy, rolling or buying (`goldChange`) (player's calls 2026-11-14, 2026-11-19). Set 18's portals were never tracked; Set 19's galaxies are (rule 27) |
| Bench units, unit copies | "2 jinx on bench" | The store has no bench; only board units exist |
| Which unit holds an item | "IE on ashe" | The store keeps items as one flat list |
| XP, streaks, shop, rolls | "8 xp to 7", "4 win streak" | Not in the store |
| Plans and intentions | "going 8 at 4-1", "rolling at 3-2" | Not state, and acting on them would be the model deciding |
| Flow flags | "no augment yet" → `skipAugment` | UI-flow state, not game state; the flow handles it |
| Loose undo | "scratch that", "undo the bow" | Easy to misread; "undo" as a command, "undo the last entry" and "new game" are in scope (rules 25, 26) |
| Questions | "should I slam IE?" | A different job (explanation), labeled `{}` here |

## 4. Names to ids

The model never outputs ids: ids are game facts, and the snapshot changes daily. It copies names; the
app resolves them with the existing `QuickLexicon` (built from the snapshot and `src/data/aliases.json`).

1. `normalize(name)` (as in quick.ts): NFD, lowercase, keep only `a–z 0–9 +`. So `Kha'Zix`, `khazix`
   and `KHA ZIX` are equal.
2. `lexicon.exact(key)`: an alias first (`ie` → `DA_InfinityEdge`, `bow` → `RecurveBow`), then a
   full name.
3. **New:** a plural fallback. If the key ends in `s`, retry without it, then without `es` (`bows`,
   `swords`). Exact matches only.
4. **New:** a number fallback for `stars` on something that isn't a unit. Retry with the number
   appended as a digit and as a roman numeral (`glass cannon` + 2 → `glasscannon2`, `glasscannonii`),
   in case a labeler or the model split a numbered name.
5. `lexicon.prefix(key)`: the unique name starting with the key (`kha` → Kha'Zix). A prefix match
   to an augment or galaxy is asked, not applied: `Did you mean Frontline Foundation for
   "frontline"?`, because an unknown word often prefixes a long augment name (Claude's call, confirmed
   by the player 2026-12-23; units, items and components apply directly).
6. No match → the app asks instead of failing. It suggests the closest current names, by spelling
   (`cindering` → Cinderling, `krugg` → Krug) or by a shared word (`kraken slayer` → Kraken's Fury).
   The chip reads `Did you mean Kraken's Fury?`, and the player taps a suggestion or dismisses it.
   With no close name, the mention is dropped with a notice (`Unknown "skarner", not added`). Either
   way the rest of the update still applies. If every mention under a `clear` is dropped, that
   `clear` is skipped, so "my augments are shooga booga, …" doesn't wipe the stored augments.
   Several matches → `"…" could be A, B, C`, as in the quick bar, with each as a choice. No alias is
   added for old names; suggestions come from the snapshot at runtime (player's call, 2026-11-19).

Kind (component, item, unit, augment, and from Set 19 galaxy) comes from the resolved entry, not from the model. The labeling
rules below are mostly kind-free for that reason: a number before a name is always `count`, a number
after it is always `stars`. The resolver then applies each to whatever the name turns out to be.

**Duplicate augment names** (your answer: players qualify them with champion or tier words). The
qualifier stays in `name`, so the label is `"sivir beast within"`. These aliases are in
`src/data/aliases.json` (alias keys may contain `+`, matching `normalize`):

| Player says | Id | Alias keys |
|---|---|---|
| sivir beast within | `DA_18_PrimalAugment_Sivir` | `sivirbeastwithin` |
| nidalee beast within | `DA_18_PrimalAugment_Nidalee` | `nidaleebeastwithin` |
| sivir beast within+ | `DA_18_PrimalAugmentPlus_Sivir` | `sivirbeastwithin+` |
| nidalee beast within+ | `DA_18_PrimalAugmentPlus_Nidalee` | `nidaleebeastwithin+` |
| gold tons of stats / tons of stats 1 / I | `DA_TonsOfStatsI` (gold tier) | `goldtonsofstats`, `tonsofstats1`, `tonsofstatsi` |
| prismatic tons of stats / tons of stats 2 / II | `DA_TonsOfStatsII` (prismatic tier) | `prismatictonsofstats`, `tonsofstats2`, `tonsofstatsii` |

Tons of Stats I is gold and II is prismatic in `augments-3-2.json` / `augments-4-2.json`; neither is
silver. An unqualified "beast within" or "tons of stats" still matches both and is reported as ambiguous.

**Other slang in aliases.json:** `<trait> spat` for every emblem (`lunarspat` → Lunar Emblem, also
`floraspat`, `juggspat`), and `uplink` → Cybernetic Uplink. From Set 19, a bare trait name is its
emblem (`heartsteel` → Heartsteel Emblem; player's call, 2026-12-23), so "got beach pop, heartsteel"
needs no "emblem" (it is copied as typed either way). The exception is a trait name that is already
another thing's full name (Ionic Spark, an item). Emblem aliases name Set 18 ids, so a new
set's refresh fails the build until they're updated (the existing `validateAliases` check).

## 5. Labeling rules

Apply these in order. When a rule says "leave out", the information isn't labeled anywhere. First
check rule 22: a quick-bar line uses rules 1–8 for names and numbers on names, then rules 23–25
instead of the list rules (9–14) and the bare-number part of rule 16.

**Names**

1. `name` is the player's words for the thing, copied as typed (case, spelling, typos, plurals). Leave
   out count words, star markers, articles (`a`, `the`, `my`) and verbs.
2. If the words, *including a number or `+` after them*, match a snapshot name or alias (ignoring
   case, punctuation, and roman vs arabic numerals), the whole run is the name: `gain 21 gold`,
   `glass cannon 2`, `heroic grab bag+`. This is the quick bar's "longest name wins" rule, and the
   only rule that needs the snapshot.
3. Keep qualifiers that pick between same-name things: `sivir beast within`, `prismatic tons of stats`,
   `lunar emblem`.
4. Typos are not corrected. `jnx 2` → `{name: "jnx", stars: 2}`. A name that isn't in the current
   set is copied too (`skarner`, `kraken slayer`, `shooga booga` after "my augments are"): the model
   can't know the set's roster, so the app decides (section 4, step 6). Only text that isn't meant
   as a name at all is left out: gibberish and keyboard mash (`oooga booga`) → `{}` (player's
   calls, 2026-11-19).
5. A name repeated in one list is merged: `sword sword bow` → `sword ×2, bow`. A correction replaces
   the earlier mention: `2 bows, no wait 3` → `bows ×3`.

**Numbers on names**

6. **count:** a number (digits or words) or `x2`/`2x`/`2 x` directly before the name, or `x2` after it.
   `a`, `an`, `one` → no count. `couple`, `pair (of)` → 2. Vague amounts (`some`, `a few`,
   `several`) → leave the mention out.
7. **stars:** `N`, `N*`, `N star`, `N-star` or `**` directly after the name (N 1–3), or `N star` /
   `N*` / `N-star` before it. A bare number before a name is a count, never stars (`2 jinx` → count 2;
   the resolver ignores it for units). A number after a name outside 1–3 is left out (`jinx 4`).
   Copies on the board give a star level: 3 copies → ★2, 9 copies → ★3 ("the 3 copies on my board"
   → veigar ★2). Copies on the bench aren't counted (player's call, 2026-11-19). A **pair** of a
   unit ("a draven pair", "pair of jinx") is two copies, which may be on the bench, so the unit isn't
   labeled unless the player says it's on the board (player's call, 2026-12-23). `pair (of)` before
   anything else is still a count of 2 (rule 6).
8. A star marker binds only to the name next to it: `jinx and vi 2` → jinx (no stars), vi ★2.

**Which list**

9. **add**: event verbs for gaining: *got, hit, took, grabbed, picked (up), gained, bought, added,
   put in, fielded, 2-starred / 3-starred*, a leading `+`.
10. **craft**: *made, built, crafted, slammed, combined, finished*. The components in "made IE from
    sword and glove" aren't labeled; crafting uses them up. "slammed" describing a holding is craft
    too ("with an ie slammed on kayn", "have IE slammed already"): with the components stored they're
    used up, and with none stored the item is just added (player's call, 2026-12-23).
11. **remove**: *sold, lost, used, removed, benched* (unit off the board), *gave away*, a leading `-`,
    and "don't have X" / "no X" for a **specific** thing. **Reforging** swaps one thing for another:
    "reforged my tear into a sword", "used reforger on X and got Y" → remove X, add Y. So does an
    augment that changes an item ("pandora's items changed my chain into a belt").
    "don't have X because I made Y" → craft Y only: the craft uses X up.
12. **set**: everything else that states a holding: bare lists, *I have, I've got, I'm holding,
    my augments are*. "I've got" / "have got" is possession → set; any other "got" is an event →
    add (A7).
13. **clear**: "no components / items / augments", "empty board", and alongside `set` when the
    player gives the full board ("my board is", "board:", "playing X Y Z", "my team is", and an
    opener: "my opener is X Y", "opening X Y", "with an X Y Z opener") or all augments ("my augments
    are"). Fewer units than the level allows is still the full board: only the units named are on it
    (player's call, 2026-12-23).
14. A unit named only as an item's holder isn't labeled: `slammed IE on ashe` → craft IE. It is
    labeled, in `set`, when it has a star level (`jg teemo 2`, `slammed … with a caitlyn 2`): a star
    level is board information. In a full board list it is labeled too, as a board member. So is a
    unit named as the player's item carrier ("gnar as my item carrier" → set gnar): that is a board
    role, not just where one item went (player's call, 2026-12-23).
14b. Units gained from somewhere (carousel, an orb) go to the bench, which isn't tracked, so they
    aren't labeled unless the player says they're on the board: `got a vi off of carousel with a
    sword on it` → add sword; `got 2 master yis from a blue orb` → `{}` (player's call, 2026-11-19).
    Where something came from isn't labeled either: `got a bow from kruggs` → add bow; `got a tear off of
    carousel` → add tear. This holds even when the source's name matches a unit (Krug).
    The exception is an augment named as the source: it is the player's, so it goes in `set` (an
    upsert, so nothing changes if it's already recorded), with `at` if a selection is linked:
    `got a sprite emblem from my spreading roots on 2-1` → add sprite emblem, set spreading roots
    at 2-1 (player's call, 2026-11-19).
    Items that come with a bench unit are labeled ("got miss fortune holding an ie" → add ie). One
    augment puts its unit on the board: **Forcing** ("took forcing and got yorick" → add forcing, add
    yorick; player's call, 2026-12-23). Units from a galaxy or other augments stay on the bench.
14c. **Unlocked units are on the board.** "I've unlocked alune", "just unlocked thresh" → `set` the
    unit ("unlocked" states a holding; it isn't an event verb). So is a unit the player says they're
    playing to progress an unlock ("played gu feng with xayah, wukong should unlock next round" → set
    xayah). A unit that is only about to unlock ("about to unlock janna") isn't labeled (rule 21), nor
    is one named as the purpose of holding an item ("annie holding a rod so tibbers is unlocked":
    Tibbers is going to unlock, not unlocked yet) (player's calls, 2026-12-23).

**Scalars**

15. **level**: `level N`, `lvl N`, `lv N`, `lN`, `N level`, and, when no cue word or name follows
    the number: "I'm N" / "I am N", "hit N", "went N", "N now", "leveled (up) to N", and the result
    of buying xp: "to level to N", "to go N" ("spent 24 on xp to level to 7") (N 2–10). "hit 2 bows" is an add
    (a name follows); "hit 50 gold" is gold. "I'm at N" isn't level. Out of range → leave out.
16. **gold**: `N gold`, `Ng`, `gN`, `gold N`, `$N`. A bare number with no cue → leave out, except
    in a quick-bar line (rule 23). Not when the gold is a sale price or an amount spent (16b).
16b. **goldChange**: gold gained by **selling** or spent on **rolling, buying units or buying xp**,
    when the amount is stated. Sold → `+N` ("sold jinx for 3", "sold my bench for 14 gold"); rolled,
    spent or used (on rolls or xp), bought (a unit or xp) for N → `−N` ("rolled 30", "rolled 50
    gold", "spent 8 on xp", "used 10 gold to level", "bought vi for 3"). Present tense ("spend 20 in
    rolls") is a report, like the past tense. The amount must be gold, stated outright: "rolled 3 times", "bought xp
    twice" and "sold jinx" (no amount) → leave the change out (the model doesn't do arithmetic).
    Several changes in one message are summed ("sold vi for 2 and rolled 10" → −8). A gold total
    stated in the same message wins and the change is left out ("rolled down to 10", "slow rolled to
    50" → gold 10, gold 50). The
    sale or purchase itself is still labeled (remove / add) when it names a unit on the board.
    Gold from an **orb**, a **portal** or a **galaxy** is a gain too ("5 gold from an orb" → +5, "+10
    gold from gold subscription" → +10; player's calls, 2026-11-19). Set 18's portals were never
    tracked, so a portal isn't labeled. A Set 19 galaxy named as the source is, in `set` (rule 27),
    since it names the game's galaxy: "+10 gold from gold subscription" →
    `{goldChange:10, set:[{name:"gold subscription"}]}`. Gold with no stated source ("+10 gold") is
    still deferred (A28).
    Units bought from the shop go on the board ("bought vi" → add vi), unlike units from a carousel
    or orb (rule 14b).
17. **hp**: `N hp`, `hp N`, `hN`, `N health`, `health N`. "at N" alone → leave out.
17b. **hpChange**: HP lost or gained, when the amount is stated: "lost 15 hp from that last round"
    → −15. A total in the same message wins ("lost 30 hp total so i'm at 70 hp" → hp 70) (player's
    call, 2026-11-19).
18. **stage**: `N-M` not linked to a mention, `stage N-M`, `on/at N-M`, `it's N-M`, `stage N round M`.
    "(going into) stage N neutrals" is round N-7, each stage's neutral round (player's call,
    2026-12-23). Other forms (`3.2`, `stage 3` alone) → leave out.
19. **at**: a selection stage (2-1, 3-2, 4-2) linked to an augment by *at, on, for, from*, or
    "my/the N-M (augment) was/is X". A stage merely next to a name ("2-1 uplink") is the current
    stage, not `at`. A stage linked to a non-augment ("got a bow at 3-2", "hit kai'sa 2 on 2-1") is
    the stage: label it (player's call 2026-12-23, replacing "leave the stage out"). The app skips a
    stage before the stored one, so an earlier round named in passing doesn't move it back
    (section 2).
20. A value stated twice → the last one wins (`level 6, actually 7` → 7).

**Never label**

21. Plans, hypotheticals and questions ("going 8", "if I hit a sword", "should I…"), opponents, and
    everything in the Deferred table. A message with nothing else → `{}`. Holdings mentioned inside
    a question aren't labeled: "what items for yi given that I have a guinsoo" → `{}`. A separate
    statement next to a question is labeled as usual: "hit a sivir 2, what should I do now?" → add
    sivir ★2 (player's calls, 2026-11-14 and 2026-11-18). A question can be recognized by its form
    ("what…", "should I…", "can I…") without a "?".

**Quick-bar lines** (every message reaches the model, so these must mean what the quick bar does)

22. A message is a **quick-bar line** when every word is a quick-bar command or a name, and it
    has at least one quick-bar-only token, or is a single bare number.
    - Commands: `N`, `gN`, `Ng`, `lN`, `lvN`, `lvlN`, `hN`, `hpN`, `Nhp`, `N-M`, `n`, `next`, `u`, `undo`.
    - Names: may carry a leading `-` or `+` or an attached star digit (`jinx2`). Cue words,
      verbs and connectives used by rules 6–21 (`level`, `lvl`, `gold`, `hp`, `health`, `stage`,
      `round`, `star`, `and`, `I'm`, `my`, `no`, `got`, …) never count as names, even when one
      prefix-matches a name ("level" → Level Up!). So `level 6 g30` is not a quick-bar line.
    - Quick-bar-only tokens: a number with its cue attached (`l7`, `g52`, `52g`, `h64`), a signed
      name (`-jinx`, `+ie`), a name with an attached star digit (`jinx2`), `n`, `next`, `u`, `undo`.
    - So `52`, `52 l7 n` and `bow sword -jinx` are quick-bar lines. `2 bows`, `sword sword bow` and
      `lvl 6 32 2 bows` are not, because no token is quick-bar-only, and they follow rules 1–21.
23. In a quick-bar line, a bare number is **gold** (0–250; anything higher is left out), never a
    count: `l7 2 bows` is level 7, 2 gold and bows. The one exception is rule 7's 1–3 directly after
    a name, which is a star level. Counts in a quick-bar line come only from repetition (`bow bow`).
24. In a quick-bar line, a plain name → **craft**, `+name` → **add**, `-name` → **remove**, and
    `name2` → that mention with `stars: 2`. Rule 7 still holds: `jinx 2` with a space is a 2-star
    Jinx, not 2 gold (the quick bar would read gold; a 1–3 gold entry is implausible). Rule 7's
    "left out" for numbers above 3 doesn't apply here: `jinx 52` in a quick-bar line is Jinx and
    52 gold, as the quick bar reads it.
25. `n`, `next`, or "next round" → `next: true` when the player is moving on. A mention inside a
    story ("forgot to enter my gold before progressing to the next round") is left out. A lone `u` /
    `undo` → `{undo: true}`, and so is `undo` / `u` given as a command on its own after an
    explanation ("…, undo"); the explanation isn't labeled. So is undo of the last entry or round:
    "undo the last entry i made", "undo to the past round" → `{undo: true}` (one step). Undo of a
    specific thing ("undo the bow") and "scratch that" are deferred (player's calls, 2026-11-19).
26. "new game" → `{newGame: true}`: the app resets the whole game state (player's call, 2026-11-19).
27. **Galaxies** (Set 19; player's call, 2026-12-22). The game's galaxy is named like anything held:
    "the galaxy is golden gala", "galaxy: golden gala", "golden gala this game" →
    `{set:[{name:"golden gala"}]}`. The words "galaxy", "the galaxy is" and "this game" are cues, not
    part of the name. The app resolves the name to a galaxy (`src/data/galaxies.json`) and stores it
    as the game's one galaxy, replacing any earlier one. Event verbs follow the list rules as for any
    name ("we got gwen's gifts" → `add`), with the same effect. A galaxy only mentioned in a question
    or plan is left out (rule 21).
28. **Augments the app skips are still labeled.** An augment named at a selection that can't offer
    it ("took duplicator deal on 2-1") and an untracked augment ("took blind box on 2-1") are copied
    like any name, with `at` as usual. Which augments a selection offers, and which the app tracks,
    are game facts, so the app decides and skips them (section 2, tolerances); the rest of the message
    is labeled as usual (player's call, 2026-12-23). The augment Blind Box rolls into takes Blind
    Box's selection: "took blind box on 2-1 into bulk shipping" → add blind box, add bulk shipping at
    2-1 (player's call, 2026-12-23).

## 6. Ambiguous inputs

| # | Player types | Label | Why |
|---|---|---|---|
| A1 | `level 6, 32 gold, two bows and a sword` | `{level:6, gold:32, set:[{name:"bows",count:2},{name:"sword"}]}` | Bare list: 2 bows and a sword are added to what's stored |
| A2 | `2 bows` | `{set:[{name:"bows",count:2}]}` | Bare, so `set`; adds 2 bows |
| A3 | `got 2 bows` / `hit 2 bows` | `{add:[{name:"bows",count:2}]}` | Event verb |
| A4 | `jinx 2` / `2* jinx` / `2 star jinx` / `jinx **` | `{set:[{name:"jinx",stars:2}]}` | Stars; units in `set` are upserts, so the board stays |
| A5 | `2 jinx` / `two jinx` | `{set:[{name:"jinx",count:2}]}` | Your answer: ambiguous. Labeled kind-free as a count; the reducer drops it for units, so Jinx goes on the board with stars unchanged |
| A6 | `took the 2-1 augment` | `{}` | No name; nothing to resolve |
| A7 | `I've got IE and a bow` vs `just got IE` | `{set:[{name:"IE"},{name:"bow"}]}` vs `{add:[{name:"IE"}]}` | "have got" = possession; "got" as an event = add |
| A8 | `took cybernetic uplink at 2-1` | `{add:[{name:"cybernetic uplink",at:"2-1"}]}` | Stage linked by "at" → `at`, not `stage` |
| A9 | `2-1 cybernetic uplink` | `{stage:"2-1", set:[{name:"cybernetic uplink"}]}` | No link word → current stage; the augment fills the next selection |
| A10 | `my 3-2 was glass cannon 2` | `{set:[{name:"glass cannon 2",at:"3-2"}]}` | Rule 2: "Glass Cannon II" is a snapshot name, so the 2 belongs to it |
| A11 | `took gain 21 gold` | `{add:[{name:"gain 21 gold"}]}` | Rule 2 beats the gold cue |
| A12 | `made IE` / `slammed IE` | `{craft:[{name:"IE"}]}` | Uses sword + gloves when held |
| A13 | `got IE from carousel` | `{add:[{name:"IE"}]}` | Your answer: only craft verbs use up components |
| A14 | `slammed IE on ashe` | `{craft:[{name:"IE"}]}` | Holder isn't labeled (deferred) |
| A14b | `slammed bow and cloak into kraken slayer with a caitlyn 2` | `{set:[{name:"caitlyn",stars:2}], craft:[{name:"kraken slayer"}]}` | A holder with a star level is labeled (rule 14); the recipe isn't (rule 10) |
| A15 | `sold jinx, put in vi` | `{remove:[{name:"jinx"}], add:[{name:"vi"}]}` | Remove runs before add |
| A16 | `my board is ashe 2, draven, taric` | `{clear:["board"], set:[{name:"ashe",stars:2},{name:"draven"},{name:"taric"}]}` | Framed as the board → replace |
| A17 | `ashe draven taric` | `{set:[{name:"ashe"},{name:"draven"},{name:"taric"}]}` | Not framed → upsert; other board units stay |
| A18 | `no components` / `no items yet` | `{clear:["components"]}` / `{clear:["items"]}` | Explicit "none" |
| A19 | `no spat` | `{remove:[{name:"spat"}]}` | Specific thing → remove (no-op if not held) |
| A20 | `I'm 7 at 4-1` | `{level:7, stage:"4-1"}` | Your answer: "I'm N" = level |
| A20b | `hit 8` / `went 8` / `8 now` | `{level:8}` | Your answer: these mean level |
| A21 | `I'm at 45` | `{}` | "at N" alone isn't level, HP or gold |
| A22 | `lvl 6 32 2 bows` | `{level:6, set:[{name:"bows",count:2}]}` | Your answer: a bare number isn't gold. Not a quick-bar line: `lvl 6` has a space, and nothing is quick-bar-only |
| A23 | `jinx and vi 2` | `{set:[{name:"jinx"},{name:"vi",stars:2}]}` | Stars bind to the adjacent name |
| A24 | `jinx 4` | `{set:[{name:"jinx"}]}` | Not a star level; the number is left out |
| A25 | `jnx 2` | `{set:[{name:"jnx",stars:2}]}` | Typos are copied; the resolver reports `Unknown "jnx"` |
| A26 | `sivir beast within` / `tons of stats` | `{set:[{name:"sivir beast within"}]}` / `{set:[{name:"tons of stats"}]}` | Qualifier kept; an unqualified duplicate gets "could be …" from the resolver |
| A27 | `lunar spat` | `{set:[{name:"lunar spat"}]}` | Slang kept; the `lunarspat` alias resolves it to Lunar Emblem |
| A28 | `+10 gold` / `lost 12 hp` | `{}` / `{hpChange:-12}` | Gold from no stated source is deferred; an HP change is labeled (rule 17b) |
| A28b | `sold jinx for 3` | `{goldChange:3, remove:[{name:"jinx"}]}` | Rule 16b: a sale with its price |
| A28c | `rolled 30` / `spent 8 on xp` | `{goldChange:-30}` / `{goldChange:-8}` | Rule 16b: spending |
| A28d | `rolled down to 10` | `{gold:10}` | A stated total, not a change |
| A28e | `sold my bench for 14 gold` | `{goldChange:14}` | The bench isn't tracked, but the gold is |
| A28f | `rolled 3 times` | `{}` | Not a gold amount |
| A29 | `going 8 at 4-1` | `{}` | Plan, not state |
| A30 | `2 people on ashe` | `{}` | Opponents: deferred |
| A31 | `sword sword bow` | `{set:[{name:"sword",count:2},{name:"bow"}]}` | Repeats merge |
| A32 | `level 6 actually 7` | `{level:7}` | Last value wins |
| A33 | `a couple bows` / `some bows` | `{set:[{name:"bows",count:2}]}` / `{}` | "couple" = 2; vague amounts are left out |
| A34 | `bow 2` | `{set:[{name:"bow",stars:2}]}` | Kind-free rule 7; the resolver tries "bow 2" / "bow II", finds nothing, then reports "only units have a star level" |
| A35 | `52` | `{gold:52}` | A lone bare number is a quick-bar line (rule 22) |
| A36 | `52 l7 n` | `{level:7, next:true, gold:52}` | Quick-bar line; `next` runs before `gold`, so gold ends at 52 |
| A37 | `n 38 h71 ie` | `{next:true, gold:38, hp:71, craft:[{name:"ie"}]}` | The quick bar's own example; a plain name crafts when the components are held |
| A38 | `l8 bow -jinx +ie kog2` | `{level:8, remove:[{name:"jinx"}], add:[{name:"ie"}], craft:[{name:"bow"},{name:"kog",stars:2}]}` | Quick-bar line: plain → craft (a bow is just added), `+` → add, `-` → remove |
| A39 | `jinx2` | `{craft:[{name:"jinx",stars:2}]}` | The attached digit makes it a quick-bar line; same effect as A4 |
| A40 | `u` / `undo` | `{undo:true}` | Alone only |
| A41 | `next round, 40 gold` | `{next:true, gold:40}` | "next round" works in plain text too |
| A42 | `undo the bow` / `undo the last entry i made` | `{}` / `{undo:true}` | Undo of a specific thing is deferred; undo of the last entry is in scope (rule 25) |
| A43 | `the galaxy is golden gala, 2-1` | `{stage:"2-1", set:[{name:"golden gala"}]}` | Rule 27: the galaxy is a name in `set`; the app makes it the galaxy |
| A44 | `gwen's gifts galaxy` | `{set:[{name:"gwen's gifts"}]}` | Rule 2: the longest name wins, so it isn't the unit Gwen |
| A45 | `took duplicator deal on 2-1, 30 gold` | `{gold:30, add:[{name:"duplicator deal",at:"2-1"}]}` | Rule 28: labeled as typed; 2-1 doesn't offer it, so the app skips it and still sets the gold |
| A46 | `took blind box on 2-1` | `{add:[{name:"blind box",at:"2-1"}]}` | Rule 28: Blind Box isn't tracked, so the app skips it; the player enters the augment it gave |
| A46b | `took blind box on 2-1 into bulk shipping` | `{add:[{name:"blind box"},{name:"bulk shipping",at:"2-1"}]}` | Rule 28: the rolled augment takes Blind Box's selection |
| A47 | `hit kai'sa 2 on 2-1` | `{stage:"2-1", add:[{name:"kai'sa",stars:2}]}` | Rule 19: a stage tied to a unit is the stage; the app skips it if the stored round is later |
| A48 | `my opener is jax 2 kennen` | `{clear:["board"], set:[{name:"jax",stars:2},{name:"kennen"}]}` | Rule 13: an opener is the full board, even with fewer units than the level allows |
| A49 | `I have a draven pair with sword` | `{set:[{name:"sword"}]}` | Rule 7: a pair of a unit is copies, maybe on the bench, so the unit isn't labeled |
| A50 | `took forcing and got yorick` | `{add:[{name:"forcing"},{name:"yorick"}]}` | Rule 14b: Forcing puts its unit on the board |

## 7. Open questions

1. ~~**Bare augment mentions: upsert or replace?**~~ Settled 2026-11-14: upsert, like units (section 2).
2. ~~**"hit 8" / "went 8" / "8 now": level?**~~ Settled 2026-11-14: yes (rule 15).
3. ~~**Slang aliases.**~~ Added 2026-11-14 (section 4). More slang can go into aliases.json as it
   turns up in the hand-written test set.
4. ~~**Route quick-bar syntax around the model?**~~ Settled 2026-11-14: no. Every message goes to the
   model, and quick-bar lines are labeled to mean what the quick bar does (rules 22–25, `next` and
   `undo`).

None open. Next: step 3 (data).
