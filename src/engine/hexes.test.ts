import { describe, expect, it } from "vitest";
import { HEXES, moveUnit, placeUnits, positionsOn } from "./hexes";

describe("placeUnits", () => {
  it("fills hexes in board order when nothing has been moved", () => {
    const hexes = placeUnits(["a", "b", "c"], {});
    expect(hexes.slice(0, 4)).toEqual(["a", "b", "c", null]);
    expect(hexes).toHaveLength(HEXES);
  });

  it("keeps moved units on their hex and fills the rest around them", () => {
    const hexes = placeUnits(["a", "b", "c"], { b: 0, c: 20 });
    expect(hexes.slice(0, 2)).toEqual(["b", "a"]);
    expect(hexes[20]).toBe("c");
  });

  it("puts a unit whose hex is taken or invalid on the first free one", () => {
    const hexes = placeUnits(["a", "b", "c"], { a: 5, b: 5, c: 99 });
    expect(hexes.slice(0, 2)).toEqual(["b", "c"]);
    expect(hexes[5]).toBe("a");
  });
});

describe("moveUnit", () => {
  it("moves a unit to an empty hex and pins the others where they are", () => {
    expect(moveUnit(["a", "b"], {}, "a", 10)).toEqual({ a: 10, b: 1 });
  });

  it("swaps with the unit on the target hex", () => {
    expect(moveUnit(["a", "b", "c"], {}, "a", 2)).toEqual({ c: 0, b: 1, a: 2 });
  });

  it("returns null when nothing moves", () => {
    expect(moveUnit(["a"], {}, "a", 0)).toBeNull();
    expect(moveUnit(["a"], {}, "z", 3)).toBeNull();
    expect(moveUnit(["a"], {}, "a", HEXES)).toBeNull();
  });
});

describe("positionsOn", () => {
  it("drops units off the board, bad hexes and a second unit on one hex", () => {
    expect(positionsOn(["a", "b", "c"], { a: 3, b: 3, c: 1.5, gone: 4 })).toEqual({ a: 3 });
  });
});
