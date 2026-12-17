import { z } from "zod";
import { CATEGORIES, StateUpdateSchema } from "./contract";

/**
 * The contract as a JSON Schema, for schema-constrained decoding: xgrammar in the Python eval
 * runner (scripts/ml/eval/predict_hf.py --json-schema), and WebLLM's `response_format` in the
 * browser (step 7). Both runtimes build the same grammar from the same file.
 *
 * Field types, limits, enums and the stage form come from StateUpdateSchema via zod's own JSON
 * Schema export, so they can't drift. The zod refinements are written out as alternatives
 * (`anyOf` / `enum`), so constrained output passes StateUpdateSchema with one exception: the
 * same name twice in one list, which JSON Schema can't express. The app and the scorer still
 * validate every output with StateUpdateSchema.
 *
 * - A mention has `count`, `stars` or `at`, at most one.
 * - `undo` and `newGame` come alone.
 * - `gold` and `goldChange` aren't both present, nor are `hp` and `hpChange`.
 * - `goldChange` and `hpChange` are never 0.
 * - `clear` lists distinct categories, in any order.
 * - A name has 1–40 characters, none a control character, `"` or `\`. JSON forbids raw control
 *   characters in a string, and xgrammar's default string rule allows some (seen in a random walk
 *   of the grammar, 2026-11-25). Excluding `"` and `\` keeps names free of escapes.
 *
 * Property order is the contract's (labels.ts KEY_ORDER, mention name/count/stars/at), which is
 * also the order training targets use. xgrammar emits properties in schema order, so constrained
 * output keeps the trained order.
 */
type Schema = Record<string, unknown>;

const NAME_PATTERN = '^[^"\\\\\\x00-\\x1f]{1,40}$';

const object = (properties: Record<string, Schema>, required: string[] = []): Schema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

const nonZero = (s: Schema): Schema => ({
  anyOf: [
    { ...s, maximum: -1 },
    { ...s, minimum: 1 },
  ],
});

/** Every non-empty list of distinct categories, in every order (64 lists). */
function categoryLists(): string[][] {
  const out: string[][] = [];
  const grow = (list: string[]) => {
    for (const c of CATEGORIES) {
      if (list.includes(c)) continue;
      out.push([...list, c]);
      grow([...list, c]);
    }
  };
  grow([]);
  return out;
}

export function stateUpdateJsonSchema(): Schema {
  const base = z.toJSONSchema(StateUpdateSchema, { io: "output" }) as { properties: Record<string, Schema> };
  const p = base.properties;
  const m = (p.set.items as { properties: Record<string, Schema> }).properties;
  const name: Schema = { type: "string", pattern: NAME_PATTERN };
  const mention: Schema = {
    anyOf: [
      object({ name, count: m.count }, ["name"]),
      object({ name, stars: m.stars }, ["name"]),
      object({ name, at: m.at }, ["name"]),
    ],
  };
  const list = (key: string): Schema => {
    const { minItems, maxItems } = p[key] as { minItems: number; maxItems: number };
    return { type: "array", items: mention, minItems, maxItems };
  };
  const fields: Record<string, Schema> = {
    level: p.level,
    next: p.next,
    gold: p.gold,
    goldChange: nonZero(p.goldChange),
    hp: p.hp,
    hpChange: nonZero(p.hpChange),
    stage: p.stage,
    clear: { enum: categoryLists() },
    set: list("set"),
    remove: list("remove"),
    add: list("add"),
    craft: list("craft"),
  };
  // One variant per allowed pair: gold or goldChange, hp or hpChange (all four optional).
  const update = (goldKey: string, hpKey: string) =>
    object(Object.fromEntries(Object.entries(fields).filter(([k]) => k !== (goldKey === "gold" ? "goldChange" : "gold") && k !== (hpKey === "hp" ? "hpChange" : "hp"))));
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    anyOf: [
      object({ undo: p.undo }, ["undo"]),
      object({ newGame: p.newGame }, ["newGame"]),
      update("gold", "hp"),
      update("gold", "hpChange"),
      update("goldChange", "hp"),
      update("goldChange", "hpChange"),
    ],
  };
}
