import { describe, expect, it } from "vitest";
import { benchSlots, craftSlots, swapSlots } from "./bench";

const order = ["Sword", "Bow", "Rod"];

describe("benchSlots", () => {
  it("lists items first, then components in component order, when nothing was moved", () => {
    expect(benchSlots(["IE"], { Rod: 1, Sword: 2 }, [], order)).toEqual(["i:IE", "c:Sword", "c:Sword", "c:Rod"]);
  });

  it("follows the saved order, skipping what is no longer held and adding what is new at the end", () => {
    const saved = ["c:Rod", "i:Gone", "c:Sword", "i:IE"];
    expect(benchSlots(["IE", "Gunblade"], { Sword: 2, Rod: 1 }, saved, order)).toEqual([
      "c:Rod",
      "c:Sword",
      "i:IE",
      "i:Gunblade",
      "c:Sword",
    ]);
  });

  it("uses each saved entry once per held copy", () => {
    expect(benchSlots([], { Sword: 1 }, ["c:Sword", "c:Sword"], order)).toEqual(["c:Sword"]);
  });
});

describe("swapSlots", () => {
  it("trades two slots, items and components alike", () => {
    expect(swapSlots(["i:IE", "c:Sword", "c:Rod"], 0, 2)).toEqual(["c:Rod", "c:Sword", "i:IE"]);
  });

  it("returns null when nothing would change", () => {
    expect(swapSlots(["c:Sword", "c:Sword"], 0, 1)).toBeNull();
    expect(swapSlots(["i:IE"], 0, 0)).toBeNull();
    expect(swapSlots(["i:IE"], 0, 3)).toBeNull();
  });
});

describe("craftSlots", () => {
  it("puts the item in the target's slot and closes up the dragged one", () => {
    expect(craftSlots(["i:IE", "c:Sword", "c:Bow", "c:Rod"], 1, 3, "Gunblade")).toEqual([
      "i:IE",
      "c:Bow",
      "i:Gunblade",
    ]);
  });

  it("only crafts a component onto another component", () => {
    expect(craftSlots(["i:IE", "c:Sword"], 1, 0, "X")).toBeNull();
    expect(craftSlots(["i:IE", "c:Sword"], 0, 1, "X")).toBeNull();
  });
});
