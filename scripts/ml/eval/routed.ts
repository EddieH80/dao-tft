/**
 * The app path as one system (docs/ml-plan.md, decision log 2026-12-23: "the app-path eval scores router
 * plus model as one system, since that is what players get"). Per message, what the widget would apply:
 *
 * - a command-only line goes to the quick bar, never the model (src/assistant/route.ts);
 * - a reply slower than the widget's limit, or one that isn't a valid update, falls back to the quick bar;
 * - otherwise the model's reply.
 *
 * The quick bar's output is read as the `quickbar` baseline reads it (app-faithful: a red word gives {}).
 * Browser-safe: the dev eval page uses it as well as the CLI (route-predictions.ts).
 */
import { parseReply } from "../../../src/assistant/apply";
import { ASK_TIMEOUT_MS } from "../../../src/assistant/pipeline";
import { routesToQuickBar } from "../../../src/assistant/route";
import type { QuickLexicon } from "../../../src/engine/quick";
import { serialize } from "../labels";
import { quickbarUpdate } from "./quickbar";

export type RoutedSource = "command" | "model" | "timeout" | "invalid";

export interface Routed {
  output: string;
  source: RoutedSource;
}

/** `ms` is the reply's time when it was measured (browser runs); without it no timeout applies. */
export function routedOutput(text: string, modelOutput: string, lexicon: QuickLexicon, ms?: number): Routed {
  const quick = () => serialize(quickbarUpdate(text.trim(), lexicon, { lenient: false }));
  if (routesToQuickBar(text)) return { output: quick(), source: "command" };
  if (ms !== undefined && ms > ASK_TIMEOUT_MS) return { output: quick(), source: "timeout" };
  if (!parseReply(modelOutput)) return { output: quick(), source: "invalid" };
  return { output: modelOutput, source: "model" };
}

export const countSources = (rows: Routed[]) => {
  const n: Record<RoutedSource, number> = { command: 0, model: 0, timeout: 0, invalid: 0 };
  for (const r of rows) n[r.source]++;
  return n;
};

export const sourcesNote = (n: Record<RoutedSource, number>) =>
  `routed: ${n.model} model, ${n.command} command lines to the quick bar, ${n.invalid} invalid and ${n.timeout} over ${ASK_TIMEOUT_MS / 1000} s fell back to the quick bar`;
