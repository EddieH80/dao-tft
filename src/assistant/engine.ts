/**
 * The assistant's model runtime, browser only. WebLLM is imported lazily, so nothing of it is in a
 * page's first download; it loads when the player opts in or opens the panel (docs/ml-plan.md, decision
 * log 2026-12-23). The engine itself runs in a Web Worker (assistant.worker.ts).
 *
 * Phase 0 of step 7: load, ask, unload, cache check and removal. Routing, the reducer and the panel come later.
 */
import type { AppConfig, ChatCompletionMessageParam, ModelRecord, WebWorkerMLCEngine } from "@mlc-ai/web-llm";
import { STATE_UPDATE_GRAMMAR } from "./grammar.generated";
import { BASE_MODEL_ID, GPU_REQUIREMENTS, MODEL, MODEL_LIB, STORAGE_NEEDED_BYTES, modelId, weightsUrl } from "./model";
import type { ChatMessage } from "./prompt";

/** As the Colab and browser evals: predict_hf.py's --max-new-tokens default. */
const MAX_TOKENS = 256;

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

const webllm = () => import("@mlc-ai/web-llm");

/** The prebuilt base record with our pinned weights, pinned library and its hash. */
async function appConfig(): Promise<AppConfig> {
  const { prebuiltAppConfig } = await webllm();
  const base = prebuiltAppConfig.model_list.find((m) => m.model_id === BASE_MODEL_ID);
  if (!base) throw new Error(`WebLLM has no prebuilt ${BASE_MODEL_ID}`);
  if (base.model_lib !== MODEL_LIB.replaces) throw new Error(`WebLLM's ${BASE_MODEL_ID} library changed: revisit MODEL_LIB`);
  const record: ModelRecord = {
    ...base,
    model: weightsUrl(),
    model_id: modelId(),
    model_lib: MODEL_LIB.url,
    required_features: [...GPU_REQUIREMENTS.features],
    integrity: { model_lib: MODEL_LIB.integrity, onFailure: "error" },
  };
  return { model_list: [record] };
}

export async function isCached(): Promise<boolean> {
  const { hasModelInCache } = await webllm();
  return hasModelInCache(modelId(), await appConfig());
}

/** Deletes the weights, library and config from the browser's cache. */
export async function removeFromCache(): Promise<void> {
  const { deleteModelAllInfoInCache } = await webllm();
  await deleteModelAllInfoInCache(modelId(), await appConfig());
}

export interface LoadProgress {
  /** 0–1, as WebLLM reports it. */
  progress: number;
  text: string;
}

export interface Assistant {
  /** One reply for one prompt: greedy, grammar-constrained, as the evals ran. */
  ask(messages: ChatMessage[], signal?: AbortSignal): Promise<{ text: string; ms: number }>;
  unload(): Promise<void>;
}

/** Starts the worker and loads the model (downloading it if it isn't cached). */
export async function loadAssistant(onProgress: (p: LoadProgress) => void): Promise<Assistant> {
  const { CreateWebWorkerMLCEngine } = await webllm();
  const config = await appConfig();
  const worker = new Worker(new URL("./assistant.worker.ts", import.meta.url), { type: "module" });
  // A worker that fails to start would otherwise leave the load hanging.
  const failed = new Promise<never>((_, reject) =>
    worker.addEventListener("error", (e) => reject(new Error(`The assistant's worker failed to start: ${e.message}`)), { once: true }),
  );
  let engine: WebWorkerMLCEngine;
  try {
    engine = await Promise.race([
      failed,
      CreateWebWorkerMLCEngine(worker, modelId(), {
        appConfig: config,
        initProgressCallback: (p) => onProgress({ progress: p.progress, text: p.text }),
      }),
    ]);
  } catch (e) {
    worker.terminate();
    throw e;
  }

  return {
    async ask(messages, signal) {
      const t0 = performance.now();
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const onAbort = () => engine.interruptGenerate();
      signal?.addEventListener("abort", onAbort, { once: true });
      try {
        const reply = await engine.chat.completions.create({
          messages: messages as ChatCompletionMessageParam[],
          temperature: 0,
          top_p: 1,
          max_tokens: MAX_TOKENS,
          stream: false,
          response_format: { type: "grammar", grammar: STATE_UPDATE_GRAMMAR },
        });
        if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
        return { text: reply.choices[0]?.message?.content ?? "", ms: performance.now() - t0 };
      } finally {
        signal?.removeEventListener("abort", onAbort);
      }
    },
    async unload() {
      await engine.unload().catch(() => {});
      worker.terminate();
    },
  };
}

export { MODEL };
