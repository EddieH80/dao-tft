import { describe, expect, it } from "vitest";
import { AUGMENT_SELECTIONS, CATEGORIES, LIMITS } from "../../../src/assistant/contract";
import { stateUpdateJsonSchema } from "../../../src/assistant/json-schema";
import { KEY_ORDER } from "../labels";

type Obj = { type: string; properties: Record<string, Record<string, unknown>>; additionalProperties: boolean; required: string[] };
type AnyOf = { anyOf: Obj[] };

// Whether the grammar accepts every gold label and rejects invalid outputs is checked in Python
// with xgrammar itself (docs/ml-plan.md, experiment log 2026-11-25); these tests pin the structure.
describe("stateUpdateJsonSchema", () => {
  const schema = stateUpdateJsonSchema() as unknown as AnyOf;
  const [undo, newGame, ...updates] = schema.anyOf;
  const p = updates[0].properties;
  const mentions = (p.set.items as AnyOf).anyOf;

  it("has undo alone, newGame alone, then one update per gold/hp pairing", () => {
    expect(undo).toMatchObject({ properties: { undo: { const: true } }, required: ["undo"], additionalProperties: false });
    expect(Object.keys(undo.properties)).toEqual(["undo"]);
    expect(newGame).toMatchObject({ properties: { newGame: { const: true } }, required: ["newGame"], additionalProperties: false });
    expect(Object.keys(newGame.properties)).toEqual(["newGame"]);
    const rest = KEY_ORDER.filter((k) => k !== "undo" && k !== "newGame");
    expect(updates.map((u) => Object.keys(u.properties))).toEqual([
      rest.filter((k) => k !== "goldChange" && k !== "hpChange"),
      rest.filter((k) => k !== "goldChange" && k !== "hp"),
      rest.filter((k) => k !== "gold" && k !== "hpChange"),
      rest.filter((k) => k !== "gold" && k !== "hp"),
    ]);
    for (const u of updates) expect(u).toMatchObject({ required: [], additionalProperties: false });
  });

  it("allows a mention one of count, stars or at, after its name", () => {
    expect(mentions.map((m) => Object.keys(m.properties))).toEqual([
      ["name", "count"],
      ["name", "stars"],
      ["name", "at"],
    ]);
    for (const m of mentions) expect(m).toMatchObject({ required: ["name"], additionalProperties: false });
    const name = new RegExp(mentions[0].properties.name.pattern as string);
    expect(["kha'zix", "sivir beast within", "x".repeat(40), "Beast Within+"].every((n) => name.test(n))).toBe(true);
    expect(["", "x".repeat(41), 'a"b', "a\\b", "a\tb", "a\nb"].some((n) => name.test(n))).toBe(false);
  });

  it("keeps the contract's limits, stage form and enums", () => {
    const all = updates[3].properties;
    expect([p.level.minimum, p.level.maximum]).toEqual([LIMITS.minLevel, LIMITS.maxLevel]);
    expect([p.gold.minimum, p.gold.maximum]).toEqual([0, LIMITS.maxGold]);
    expect([p.hp.minimum, p.hp.maximum]).toEqual([0, LIMITS.maxHp]);
    expect(all.goldChange.anyOf).toEqual([
      { type: "integer", minimum: -LIMITS.maxGold, maximum: -1 },
      { type: "integer", minimum: 1, maximum: LIMITS.maxGold },
    ]);
    expect(all.hpChange.anyOf).toEqual([
      { type: "integer", minimum: -LIMITS.maxHp, maximum: -1 },
      { type: "integer", minimum: 1, maximum: LIMITS.maxHp },
    ]);
    expect(p.stage.pattern).toBe("^[2-7]-[1-7]$");
    expect([p.set.minItems, p.set.maxItems]).toEqual([1, LIMITS.maxMentions]);
    expect(mentions[0].properties.count).toMatchObject({ minimum: 2, maximum: LIMITS.maxCount });
    expect(mentions[1].properties.stars.enum).toEqual([1, 2, 3]);
    expect(mentions[2].properties.at.enum).toEqual([...AUGMENT_SELECTIONS]);
  });

  it("lists every order of distinct categories for clear, and nothing else", () => {
    const lists = p.clear.enum as string[][];
    expect(lists).toHaveLength(4 + 12 + 24 + 24);
    expect(new Set(lists.map((l) => l.join())).size).toBe(lists.length);
    for (const l of lists) {
      expect(new Set(l).size).toBe(l.length);
      expect(l.every((c) => (CATEGORIES as readonly string[]).includes(c))).toBe(true);
    }
  });
});
