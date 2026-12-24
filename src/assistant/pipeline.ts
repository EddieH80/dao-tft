/**
 * One player message to one reply (docs/ml-plan.md, decision log 2026-12-23):
 *
 * 1. Command-only lines go to the quick bar (route.ts).
 * 2. With no model ready (not downloaded, loading, unloaded), the quick bar reads it.
 * 3. Otherwise the model is asked, with a time limit of about 3 s. A timeout, an error or an invalid
 *    reply falls back to the quick bar, so a message is never lost.
 *
 * A reply holds what was understood, not the state it leads to: the widget reduces it against the game
 * state when it shows and applies it, so edits made in between are respected.
 */
import type { QuickContext } from "@/engine/quick";
import { parseReply, planReply, type Plan } from "./apply";
import type { StateUpdate } from "./contract";
import { messagesFor } from "./messages";
import type { ChatMessage } from "./prompt";
import { routesToQuickBar } from "./route";

/** How long a reply may take before the quick bar reads the message instead. */
export const ASK_TIMEOUT_MS = 3000;

/** Why the quick bar read a message. */
export type QuickReason = "command" | "off" | "loading" | "timeout" | "failed" | "invalid";

export type Reply =
  | { kind: "model"; text: string; update: StateUpdate; plan: Plan; raw: string; ms: number }
  | { kind: "quick"; text: string; reason: QuickReason };

export type Ask = (messages: ChatMessage[], signal: AbortSignal) => Promise<{ text: string; ms: number }>;

export interface AnswerOptions {
  ctx: Pick<QuickContext, "lexicon">;
  /** The loaded model, or null with why it isn't there. */
  model: { ask: Ask } | { off: "off" | "loading" };
  timeoutMs?: number;
}

/** A failed (not timed-out, not invalid) ask: the caller should rebuild the engine before the next one. */
export const engineFailed = (r: Reply) => r.kind === "quick" && r.reason === "failed";

export async function answer(text: string, { ctx, model, timeoutMs = ASK_TIMEOUT_MS }: AnswerOptions): Promise<Reply> {
  const line = text.trim();
  if (routesToQuickBar(line)) return { kind: "quick", text: line, reason: "command" };
  if ("off" in model) return { kind: "quick", text: line, reason: model.off };

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  let raw: string;
  let ms: number;
  try {
    ({ text: raw, ms } = await model.ask(messagesFor(line, ctx.lexicon), controller.signal));
  } catch {
    return { kind: "quick", text: line, reason: timedOut ? "timeout" : "failed" };
  } finally {
    clearTimeout(timer);
  }
  if (timedOut) return { kind: "quick", text: line, reason: "timeout" };

  const update = parseReply(raw);
  if (!update) return { kind: "quick", text: line, reason: "invalid" };
  return { kind: "model", text: line, update, plan: planReply(update, line, ctx), raw, ms };
}

/** What the widget says about a message the quick bar read instead of the model. */
export const QUICK_REASON_TEXT: Record<QuickReason, string> = {
  command: "Quick-bar command",
  off: "Read by the quick bar (the assistant isn't loaded)",
  loading: "Read by the quick bar (the assistant is still loading)",
  timeout: "Read by the quick bar (the assistant took too long)",
  failed: "Read by the quick bar (the assistant hit an error and will restart)",
  invalid: "Read by the quick bar (the assistant's reply wasn't usable)",
};
