import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DevEval } from "@/components/DevEval";

export const metadata: Metadata = { title: "Dao TFT - App-path eval (dev)", robots: { index: false } };

/**
 * Step 7 Phase 3: runs an exported prompts file through the app's own worker and routing, and writes
 * predictions files for `npm run ml:score`. Not for players: a 404 in production builds unless
 * ASSISTANT_DEV_PAGE=1 is set at build time, as /dev/assistant.
 */
export default function DevEvalPage() {
  if (process.env.NODE_ENV === "production" && process.env.ASSISTANT_DEV_PAGE !== "1") notFound();
  return <DevEval />;
}
