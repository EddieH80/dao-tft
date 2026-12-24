import { describe, expect, it } from "vitest";
import { routesToQuickBar } from "./route";

describe("routesToQuickBar: only whitelisted command lines skip the model", () => {
  it.each(["u", "undo", "n", "next", "l7", "lv7", "h64", "64hp", "g52", "52g", "4-2", "n 38", "38 n", "l8 h40 4-1", "N 38"])(
    "routes %s",
    (t) => expect(routesToQuickBar(t)).toBe(true),
  );

  it.each([
    "52", // a lone bare number stays with the model at first
    "akli 2", // a typo that resolves nothing must not become gold 2
    "akali 2",
    "n bow",
    "u 38", // the quick bar only undoes a lone u
    "next round",
    "level 7",
    "",
    "   ",
  ])("sends %j to the model", (t) => expect(routesToQuickBar(t)).toBe(false));
});
