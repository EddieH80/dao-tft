"use client";

import type React from "react";
import { create } from "zustand";

/**
 * The floating windows: the assistant (bottom right), and on the Guided page the opponents (bottom left)
 * and the augments (docked top left, like the augment icons beside the board in-game).
 */
export type FloatingWindow = "assistant" | "opponents" | "augments";

/** The two left-hand windows would overlap, so opening one closes the other. */
const LEFT: FloatingWindow[] = ["opponents", "augments"];

/** Below Tailwind's `sm`, both windows are full-screen sheets, so only one opens at a time. */
const NARROW = "(max-width: 639.98px)";

interface Floating {
  open: Record<FloatingWindow, boolean>;
  show: (w: FloatingWindow) => void;
  hide: (w: FloatingWindow) => void;
  /** The collapsed augments rail is tucked against the left edge as a slim tab, clear of the page. */
  augmentsTucked: boolean;
  setAugmentsTucked: (tucked: boolean) => void;
}

/** Which floating windows are open. In memory, so they stay open or collapsed across pages. */
export const useFloating = create<Floating>()((set) => ({
  open: { assistant: false, opponents: false, augments: false },
  augmentsTucked: false,
  setAugmentsTucked: (augmentsTucked) => set({ augmentsTucked }),
  show: (w) =>
    set((s) => {
      const narrow = typeof window !== "undefined" && window.matchMedia(NARROW).matches;
      const open = { ...s.open };
      for (const other of Object.keys(open) as FloatingWindow[]) {
        if (other !== w && (narrow || (LEFT.includes(w) && LEFT.includes(other)))) open[other] = false;
      }
      return { open: { ...open, [w]: true } };
    }),
  hide: (w) => set((s) => ({ open: { ...s.open, [w]: false } })),
}));

/**
 * A click on a floating window's top bar collapses it, like its "–" button, unless it lands on one of the
 * bar's own controls. Mouse only; the "–" button and Esc stay the keyboard way.
 */
export function collapseOnBarClick(collapse: () => void) {
  return (e: React.MouseEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
    collapse();
  };
}
