import type { QuickLexicon } from "@/engine/quick";
import { MODEL } from "./model";
import { buildPrompt, type ChatMessage } from "./prompt";

/**
 * What the app sends the model for one player message: the pinned model's prompt version, built from
 * the app's own lexicon. Everything that talks to the model goes through here, so the prompt-parity
 * test (messages.test.ts) checks exactly what players get against the `npm run ml:prompts` export the
 * model was trained and scored on.
 */
export function messagesFor(text: string, lexicon: QuickLexicon): ChatMessage[] {
  return buildPrompt(text, lexicon, MODEL.promptVersion);
}
