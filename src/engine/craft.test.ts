import { describe, expect, it } from "vitest";
import { catalog } from "@/data";

// Live Set 19 data: the bench's drag-to-craft relies on every pair of components making exactly one item.
describe("Catalog.craft", () => {
  const ids = catalog.componentIds;

  it("crafts every pair of components, in either order", () => {
    for (const a of ids) {
      for (const b of ids) {
        const item = catalog.craft(a, b);
        expect(item, `${a} + ${b}`).not.toBeNull();
        expect(catalog.craft(b, a)).toBe(item);
        expect(catalog.item(item!).components.toSorted()).toEqual([a, b].toSorted());
      }
    }
  });

  it("knows the pairs from the item list", () => {
    expect(catalog.craft("BFSword", "TearOfTheGoddess")).toBe("DA_SpearOfShojin");
    expect(catalog.craft("BFSword", "BFSword")).toBe("DA_Deathblade");
    expect(catalog.craft("BFSword", "NotAComponent")).toBeNull();
  });
});
