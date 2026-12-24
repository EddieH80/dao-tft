/**
 * The checks before the model loads: GPU support, free storage and the persistence request. Kept apart
 * from engine.ts so the widget can offer the download without loading the engine or its grammar.
 */
import { GPU_REQUIREMENTS, STORAGE_NEEDED_BYTES } from "./model";

export type Support =
  | { ok: true; gpu: string }
  | { ok: false; reason: string };

/**
 * Whether this browser can run the model, checked before offering a 700 MB download: an adapter, the
 * shader-f16 feature and a large enough maxBufferSize. Doesn't create a device or load anything.
 */
export async function checkSupport(): Promise<Support> {
  const gpu = (navigator as Navigator & { gpu?: GPU }).gpu;
  if (!gpu) return { ok: false, reason: "This browser has no WebGPU. The assistant needs a recent desktop Chrome or Edge." };
  const adapter = await gpu.requestAdapter({ powerPreference: "high-performance" }).catch(() => null);
  if (!adapter) return { ok: false, reason: "No usable GPU was found for WebGPU." };
  for (const f of GPU_REQUIREMENTS.features)
    if (!adapter.features.has(f)) return { ok: false, reason: `This GPU or browser doesn't support ${f}, which the model needs.` };
  if (adapter.limits.maxBufferSize < GPU_REQUIREMENTS.minMaxBufferSize)
    return { ok: false, reason: "This GPU's buffer limit is too small for the model." };
  const i = adapter.info;
  return { ok: true, gpu: [i.vendor, i.architecture, i.description].filter(Boolean).join(" ") || "unknown GPU" };
}

/** Free space the browser reports for this site, or null if it doesn't say. */
export async function storageFree(): Promise<{ free: number; enough: boolean } | null> {
  const est = await navigator.storage?.estimate?.().catch(() => undefined);
  if (!est?.quota) return null;
  const free = est.quota - (est.usage ?? 0);
  return { free, enough: free >= STORAGE_NEEDED_BYTES };
}

/** Asks the browser to keep the model's storage. Chrome decides heuristically, so false is normal. */
export const requestPersistence = async (): Promise<boolean> => (await navigator.storage?.persist?.().catch(() => false)) ?? false;
