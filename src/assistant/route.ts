/**
 * Which messages skip the model (docs/ml-state-contract.md, section 2, step 0; player's call 2026-12-23).
 *
 * A line goes to the quick bar only if every token matches a whitelisted command pattern. "Contains no
 * resolved names" would be the wrong test: a typo like "akli 2" resolves nothing and would become gold 2.
 * Any other token sends the whole line to the model. A lone bare number stays with the model at first
 * (ft-v3 is exact on "70"); next to another command ("n 38") it is routed, as the quick bar's usual line.
 */

/** Command tokens that mean one thing in the quick bar, whatever else is on the line. */
const COMMAND = [
  /^(?:u|undo)$/, // undo; the quick bar only undoes a lone u, so it is routed only alone (below)
  /^(?:n|next)$/,
  /^(?:l|lv|lvl)\d+$/,
  /^(?:h|hp)\d+$/,
  /^\d+hp$/,
  /^g\d+$/,
  /^\d+g$/,
  /^\d-\d$/,
];
const BARE_NUMBER = /^\d+$/;

export function routesToQuickBar(text: string): boolean {
  const tokens = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return false;
  if (tokens.length === 1 && /^(?:u|undo)$/.test(tokens[0])) return true;
  let commands = 0;
  for (const t of tokens) {
    if (/^(?:u|undo)$/.test(t)) return false; // "u" inside a longer line isn't an undo in the quick bar
    if (COMMAND.some((re) => re.test(t))) commands++;
    else if (!BARE_NUMBER.test(t)) return false;
  }
  return commands > 0;
}
