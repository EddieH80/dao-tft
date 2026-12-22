import { describe, expect, it } from "vitest";
import { catalog } from "@/data";
import { traitCounts, traitStyle } from "./traits";

describe("traitStyle", () => {
  it("is inactive below the first threshold", () => {
    expect(traitStyle(1, [2, 4, 6])).toBeNull();
    expect(traitStyle(1, [])).toBeNull();
  });

  it("goes bronze, silver, then gold", () => {
    expect(traitStyle(2, [2, 4, 6])).toBe("bronze");
    expect(traitStyle(5, [2, 4, 6])).toBe("silver");
    expect(traitStyle(6, [2, 4, 6])).toBe("gold");
  });

  it("goes prismatic at the last threshold only when there are more than 3", () => {
    expect(traitStyle(4, [2, 3, 4, 5])).toBe("gold");
    expect(traitStyle(5, [2, 3, 4, 5])).toBe("prismatic");
    expect(traitStyle(9, [3, 5, 7, 9, 11])).toBe("gold");
    expect(traitStyle(11, [3, 5, 7, 9, 11])).toBe("prismatic");
  });
});

// Live Set 19 data: K/DA is the trait that counts star levels.
describe("traitCounts", () => {
  const kda = (board: string[], stars: Record<string, 1 | 2 | 3>) => traitCounts(catalog, board, stars).get("K/DA");

  it("adds K/DA units' star levels: a 2-star Lillia and a 1-star Neeko make 3, as does a 3-star Lillia", () => {
    expect(kda(["DA_Lillia19", "DA_Neeko19"], { DA_Lillia19: 2 })).toBe(3);
    expect(kda(["DA_Lillia19"], { DA_Lillia19: 3 })).toBe(3);
    expect(kda(["DA_Lillia19", "DA_Neeko19"], {})).toBe(2);
  });

  it("counts other traits once per unit, whatever its star level", () => {
    const counts = traitCounts(catalog, ["DA_Lillia19", "DA_Neeko19"], { DA_Lillia19: 3, DA_Neeko19: 2 });
    for (const [trait, count] of counts) if (trait !== "K/DA") expect(count).toBeLessThanOrEqual(2);
    expect(catalog.trait("K/DA")?.countsStars).toBe(true);
    expect(catalog.trait("K/DA")?.breakpoints.length).toBeGreaterThan(0);
  });
});
