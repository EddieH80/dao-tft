/**
 * "Copy this example" (docs/ml-plan.md, decision log 2026-12-23): a draft row shaped like a real-test row
 * (ml-data/real-test/README.md), for the player to check and keep. Clipboard only; nothing is sent.
 *
 * The label is the model's update without the chips the player dropped. Names stay as the model copied
 * them (labeling rule 4: typos aren't corrected), and a "did you mean" pick changes nothing in the label.
 * These rows are a biased sample (mostly the model's failures, labels anchored on its output), so they
 * form their own batch: never mixed into a randomly typed batch, never used for training.
 */
import type { Plan } from "./apply";
import { StateUpdateSchema, type StateUpdate } from "./contract";

export interface ExampleMeta {
  modelId: string;
  set: number;
  /** The app's game data, as `snapshot.fetchedAt`. */
  fetchedAt: string;
  /** YYYY-MM-DD. */
  date: string;
}

export interface ExampleRow {
  text: string;
  label: StateUpdate;
  status: "draft";
  note: string;
}

/** The update the plan came from, without the dropped operations. */
export function labelWithout(plan: Plan, dropped: ReadonlySet<string>): StateUpdate {
  if (plan.command === "undo") return { undo: true };
  if (plan.command === "newGame") return { newGame: true };
  const label: Record<string, unknown> = {};
  const list = (key: string) => ((label[key] ??= []) as unknown[]);
  for (const op of plan.operations) {
    if (dropped.has(op.id)) continue;
    switch (op.kind) {
      case "next":
        label.next = true;
        break;
      case "clear":
        list("clear").push(op.category);
        break;
      case "mention":
        list(op.list).push(op.mention);
        break;
      default:
        label[op.kind] = op.value;
    }
  }
  // Same field order as the schema, so rows read like hand-written ones.
  return StateUpdateSchema.parse(label);
}

export function exampleRow(text: string, plan: Plan, dropped: ReadonlySet<string>, meta: ExampleMeta): ExampleRow {
  return {
    text,
    label: labelWithout(plan, dropped),
    status: "draft",
    note:
      `Copied from the assistant on ${meta.date}: model ${meta.modelId}, game data set ${meta.set} fetched ` +
      `${meta.fetchedAt}. Label is the model's reply minus dropped chips; check it before confirming. ` +
      `Own batch (biased sample), never training.`,
  };
}
