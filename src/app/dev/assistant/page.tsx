import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DevAssistant } from "@/components/DevAssistant";

export const metadata: Metadata = { title: "Dao TFT - Assistant (dev)", robots: { index: false } };

/**
 * Step 7's check page for the assistant runtime: load the model through the app's own bundled worker and
 * ask it things. Not for players: a 404 in production builds unless ASSISTANT_DEV_PAGE=1 is set at build
 * time (to check the production bundle: `ASSISTANT_DEV_PAGE=1 npm run build && npm start`).
 */
export default function DevAssistantPage() {
  if (process.env.NODE_ENV === "production" && process.env.ASSISTANT_DEV_PAGE !== "1") notFound();
  return <DevAssistant />;
}
