/**
 * The dev eval page's bookkeeping (`/dev/eval`, step 7 Phase 3), browser-safe and tested in Node:
 * reading an exported prompts file, checking the app's own prompt against it, and writing the two
 * predictions files a run produces.
 *
 * The page sends each row's exported messages (the names come from the test set's pinned game data, which
 * for `real` is Set 18), and reports on how many rows the app's prompt (`messagesFor` with the current
 * data) is byte-identical. For a set pinned to the app's current data that should be every row.
 */
import type { ChatMessage } from "../../../src/assistant/prompt";
import type { QuickLexicon } from "../../../src/engine/quick";
import type { Predictions } from "./predictions";
import type { PromptRow, PromptsHeader } from "./prompts";
import { countSources, routedOutput, sourcesNote, type Routed } from "./routed";

export interface EvalRow {
  id: string;
  text: string;
  messages: ChatMessage[];
}

const MESSAGE = "Message: ";

/** The typed message from a prompt's user turn: everything after the first "Message: " line start. */
export function messageText(user: string): string {
  if (user.startsWith(MESSAGE)) return user.slice(MESSAGE.length);
  const i = user.indexOf(`\n${MESSAGE}`);
  if (i < 0) throw new Error("A prompt row has no message line");
  return user.slice(i + 1 + MESSAGE.length);
}

export function parsePromptsFile(content: string): { header: PromptsHeader; rows: EvalRow[] } {
  const lines = content.split("\n").filter((l) => l.trim());
  const header = JSON.parse(lines[0]) as PromptsHeader;
  if (header.prompts !== 1 || !Array.isArray(header.preamble)) throw new Error("Not a prompts file (npm run ml:prompts)");
  const rows = lines.slice(1).map((l) => {
    const r = JSON.parse(l) as PromptRow;
    return { id: r.id, text: messageText(r.user), messages: [...header.preamble, { role: "user" as const, content: r.user }] };
  });
  return { header, rows };
}

/** Rows whose exported messages equal what the app would send for the same text. */
export function parityCount(rows: EvalRow[], appMessages: (text: string) => ChatMessage[]): number {
  return rows.filter((r) => JSON.stringify(appMessages(r.text)) === JSON.stringify(r.messages)).length;
}

export interface EvalResult {
  id: string;
  text: string;
  raw: string;
  ms: number;
}

const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];

export function timingSummary(ms: number[]): string {
  const s = [...ms].sort((a, b) => a - b);
  return `median ${Math.round(percentile(s, 0.5))} ms, p90 ${Math.round(percentile(s, 0.9))} ms, max ${Math.round(s.at(-1) ?? 0)} ms`;
}

/**
 * The model-only file (`<base>`) and the app path's (`<base>-routed`, routed.ts with the measured times,
 * so replies over the widget's limit fall back to the quick bar as they would in the app).
 */
export function evalPredictions(
  header: PromptsHeader,
  results: EvalResult[],
  opts: { system: string; lexicon: QuickLexicon; notes: string; createdAt: string },
): { model: Predictions; routed: Predictions; sources: ReturnType<typeof countSources> } {
  const routed: (Routed & { id: string })[] = results.map((r) => ({ id: r.id, ...routedOutput(r.text, r.raw, opts.lexicon, r.ms) }));
  const sources = countSources(routed);
  const base = {
    predictions: 1 as const,
    testSet: header.testSet,
    testSetSha256: header.testSetSha256,
    createdAt: opts.createdAt,
  };
  const timing = timingSummary(results.map((r) => r.ms));
  return {
    model: {
      header: { ...base, system: opts.system, notes: `${opts.notes}; ${timing}` },
      rows: results.map((r) => ({ id: r.id, output: r.raw })),
    },
    routed: {
      header: { ...base, system: `${opts.system}-routed`, notes: `${opts.notes}; ${timing}; ${sourcesNote(sources)}` },
      rows: routed.map((r) => ({ id: r.id, output: r.output })),
    },
    sources,
  };
}
