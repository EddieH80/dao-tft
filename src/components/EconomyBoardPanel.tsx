"use client";

import { BoardEditor } from "./BoardPicker";
import { EconomyControls } from "./EconomyPicker";
import { FlowNode } from "./flow";

/** Step 2: the player's whole economy in one wide panel, the economy controls across the top and the board below. */
export function EconomyBoardPanel({ step }: { step: number }) {
  return (
    <FlowNode
      step={step}
      title="Economy & Board"
      hint="Keep this updated as you play; recommendations follow your level, gold, HP, stage, units and star levels"
      wide
    >
      <EconomyControls />
      <hr className="my-4 border-line" />
      <BoardEditor />
    </FlowNode>
  );
}
