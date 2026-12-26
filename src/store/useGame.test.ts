import { beforeEach, describe, expect, it } from "vitest";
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
