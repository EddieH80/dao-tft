"use client";

import type React from "react";
import { create } from "zustand";

/** The floating windows: the assistant (bottom right) and the opponents (bottom left, Guided page). */
export type FloatingWindow = "assistant" | "opponents";

/** Below Tailwind's `sm`, both windows are full-screen sheets, so only one opens at a time. */
const NARROW = "(max-width: 639.98px)";

interface Floating {
  open: Record<FloatingWindow, boolean>;
  show: (w: FloatingWindow) => void;
  hide: (w: FloatingWindow) => void;
}

/** Which floating windows are open. In memory, so they stay open or collapsed across pages. */
export const useFloating = create<Floating>()((set) => ({
  open: { assistant: false, opponents: false },
  show: (w) =>
    set((s) => {
      const narrow = typeof window !== "undefined" && window.matchMedia(NARROW).matches;
      return { open: narrow ? { assistant: false, opponents: false, [w]: true } : { ...s.open, [w]: true } };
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
