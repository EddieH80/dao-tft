import { describe, expect, it } from "vitest";
import { numberFlags } from "./numbers";

const flagged = (text: string, update: Parameters<typeof numberFlags>[1]) => numberFlags(text, update).map((f) => f.value);

describe("numberFlags: numbers the message doesn't support", () => {
  it("flags a total that isn't in the message", () => {
    expect(flagged("hp 2000", { hp: 2 })).toEqual([2]);
    expect(flagged("800 gold", { gold: 80 })).toEqual([80]);
    expect(flagged("level 6 and 38 gold", { level: 6, gold: 38 })).toEqual([]);
  });

  it("accepts numbers written as words, and pair or couple for 2", () => {
    expect(flagged("two bows and a sword", { set: [{ name: "bows", count: 2 }, { name: "sword" }] })).toEqual([]);
    expect(flagged("a couple belts", { set: [{ name: "belts", count: 2 }] })).toEqual([]);
    expect(flagged("a jax pair", { set: [{ name: "jax", count: 2 }] })).toEqual([]);
  });

  it("accepts a count from a repeated name, and flags an invented one", () => {
    expect(flagged("tear tear 59g", { craft: [{ name: "tear", count: 2 }], gold: 59 })).toEqual([]);
    expect(flagged("open tear and glove", { set: [{ name: "tear", count: 19 }] })).toEqual([19]);
  });

  it("accepts stars attached to a name or written after it", () => {
    expect(flagged("zyra2 jinx 3", { set: [{ name: "zyra", stars: 2 }, { name: "jinx", stars: 3 }] })).toEqual([]);
    expect(flagged("i just got an azir 4", { add: [{ name: "azir", stars: 1 }] })).toEqual([1]);
  });

  it("accepts a gold or HP change that is a number in the message, or a sum or difference of two", () => {
    expect(flagged("rolled 30", { goldChange: -30 })).toEqual([]);
    expect(flagged("had 40, rolled down to 26", { goldChange: -14 })).toEqual([]);
    expect(flagged("sold jinx", { goldChange: 3 })).toEqual([3]);
  });

  it("accepts a stage written as N-M, stage N round M, or stage N neutrals for N-7", () => {
    expect(flagged("on 4-2", { stage: "4-2" })).toEqual([]);
    expect(flagged("stage 3 round 2", { stage: "3-2" })).toEqual([]);
    expect(flagged("going into Stage 3 neutrals", { stage: "3-7" })).toEqual([]);
    expect(flagged("h64, health 59", { stage: "6-4" })).toEqual(["6-4"]);
    expect(flagged("stage 3 round 6", { stage: "6-3" })).toEqual(["6-3"]);
  });

  it("flags an augment selection the message doesn't name", () => {
    expect(flagged("took bulk shipping on 2-1", { add: [{ name: "bulk shipping", at: "2-1" }] })).toEqual([]);
    expect(flagged("an ie on draven on 3-5", { set: [{ name: "ie", at: "2-1" }] })).toEqual(["2-1"]);
  });

  it("says where each flag is", () => {
    expect(numberFlags("open tear", { gold: 5, set: [{ name: "tear", count: 19 }] }).map((f) => f.path)).toEqual([
      { field: "gold" },
      { field: "set", index: 0, attr: "count" },
    ]);
  });
});
