import { beforeEach, describe, expect, it } from "vitest";
import { COMPONENT_ORDER } from "@/data";
import { benchSlots } from "@/engine/bench";
import { canUndoEconomy, initial, useGame } from "./useGame";

const game = () => useGame.getState();

describe("undoEconomy", () => {
  beforeEach(() => useGame.setState({ ...initial, history: [] }));

  it("steps back over rounds, combats and economy edits, one at a time", () => {
    game().setGold(30);
    game().combat("won");
    expect(game().streak).toEqual({ kind: "win", count: 1 });
    expect(canUndoEconomy(game())).toBe(true);
    game().undoEconomy();
    expect(game()).toMatchObject({ stage: "2-1", gold: 30, streak: { kind: "win", count: 0 } });
    game().undoEconomy();
    expect(game().gold).toBe(10);
    expect(canUndoEconomy(game())).toBe(false);
  });

  it("does nothing when the last change was outside the economy controls", () => {
    game().nextRound();
    game().addComponent("sword");
    expect(canUndoEconomy(game())).toBe(false);
    game().undoEconomy();
    expect(game().components).toEqual({ ["sword"]: 1 });
    expect(game().stage).toBe("2-2");
  });
});

describe("dropOnBench", () => {
  beforeEach(() => useGame.setState({ ...initial, history: [] }));
  const slots = () => benchSlots(game().items, game().components, game().benchOrder, COMPONENT_ORDER);

  it("crafts a component onto another into the target's slot, as one undo step", () => {
    useGame.setState({ components: { BFSword: 2, TearOfTheGoddess: 1 } });
    expect(slots()).toEqual(["c:BFSword", "c:BFSword", "c:TearOfTheGoddess"]);
    game().dropOnBench(0, 2);
    expect(game().components).toEqual({ BFSword: 1 });
    expect(game().items).toEqual(["DA_SpearOfShojin"]);
    expect(slots()).toEqual(["c:BFSword", "i:DA_SpearOfShojin"]);
    game().undo();
    expect(game().components).toEqual({ BFSword: 2, TearOfTheGoddess: 1 });
    expect(game().items).toEqual([]);
  });

  it("crafts two of the same component", () => {
    useGame.setState({ components: { BFSword: 2 } });
    game().dropOnBench(1, 0);
    expect(game().components).toEqual({});
    expect(game().items).toEqual(["DA_Deathblade"]);
  });

  it("swaps a completed item with any other slot, and keeps the order as items come and go", () => {
    useGame.setState({ items: ["DA_InfinityEdge"], components: { BFSword: 1, TearOfTheGoddess: 1 } });
    game().dropOnBench(0, 2);
    expect(slots()).toEqual(["c:TearOfTheGoddess", "c:BFSword", "i:DA_InfinityEdge"]);
    game().dropOnBench(1, 2);
    expect(slots()).toEqual(["c:TearOfTheGoddess", "i:DA_InfinityEdge", "c:BFSword"]);
    game().addComponent("NeedlesslyLargeRod");
    game().removeComponent("TearOfTheGoddess");
    expect(slots()).toEqual(["i:DA_InfinityEdge", "c:BFSword", "c:NeedlesslyLargeRod"]);
  });

  it("does nothing for a slot dropped on itself or off the bench", () => {
    useGame.setState({ items: ["DA_InfinityEdge"] });
    game().dropOnBench(0, 0);
    game().dropOnBench(0, 5);
    expect(game().history).toHaveLength(0);
  });
});
