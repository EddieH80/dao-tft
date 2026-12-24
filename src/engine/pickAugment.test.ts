import { describe, expect, it } from "vitest";
import { pickAugmentAt } from "./augments";

// The augment panel's rule, moved out of the store unchanged (useGame.pickAugment calls it).
describe("pickAugmentAt", () => {
  it("fills the next open selection", () => {
    expect(pickAugmentAt([], 0, "a")).toEqual(["a"]);
    expect(pickAugmentAt(["a"], 1, "b")).toEqual(["a", "b"]);
  });

  it("replaces a pick at a filled selection and keeps the others", () => {
    expect(pickAugmentAt(["a", "b", "c"], 1, "x")).toEqual(["a", "x", "c"]);
  });

  it("clears a pick and the later ones when the same augment is picked again", () => {
    expect(pickAugmentAt(["a", "b", "c"], 1, "b")).toEqual(["a"]);
    expect(pickAugmentAt(["a"], 0, "a")).toEqual([]);
  });

  it("changes nothing past the next open selection, or for an augment taken at another selection", () => {
    expect(pickAugmentAt([], 1, "a")).toBeNull();
    expect(pickAugmentAt(["a"], 2, "b")).toBeNull();
    expect(pickAugmentAt(["a", "b"], 1, "a")).toBeNull();
  });

  it("doesn't modify the list it is given", () => {
    const augments = ["a", "b"];
    pickAugmentAt(augments, 1, "x");
    pickAugmentAt(augments, 0, "a");
    expect(augments).toEqual(["a", "b"]);
  });
});
