"use client";
/**
 * The assistant model's lifecycle in the app (docs/ml-plan.md, decision log 2026-12-23):
 *
 * - Never loads on page load. Opening the widget or focusing its input calls `wake()`.
 * - Not downloaded yet: checks the GPU (no WebLLM import) and offers the opt-in download.
 * - Downloaded before (remembered in localStorage, keyed by model id): loads from the cache, but first
 *   checks the cache, so a model the browser evicted is reported, never silently downloaded again.
 * - Unloaded after a long idle period; the next wake or message loads it again.
 * - A failed request (a lost WebGPU device included) tears the engine down; the next one rebuilds it.
 */
import { create } from "zustand";
import type { Assistant, LoadProgress } from "./engine";
import { modelId } from "./model";
import type { Ask } from "./pipeline";

/** Unload after this long without a message, to give the GPU back to the game. */
export const IDLE_UNLOAD_MS = 15 * 60_000;
const DOWNLOADED_KEY = "dao-tft-assistant-model";

export type ModelStatus =
  | { kind: "asleep" } // nothing checked yet this visit
  | { kind: "checking" }
  | { kind: "unsupported"; reason: string }
  | { kind: "offer"; freeBytes: number | null; enough: boolean | null }
  | { kind: "evicted" }
  | { kind: "loading"; download: boolean; progress: number; text: string }
  | { kind: "ready" }
  | { kind: "unloaded" } // in the cache, not in memory
  | { kind: "error"; message: string };

interface Runtime {
  status: ModelStatus;
  /** The browser agreed to keep the model's storage; null if not asked this visit. */
  persisted: boolean | null;
  /** The model was downloaded in this browser (as far as the app knows); null until the widget wakes. */
  installed: boolean | null;
  wake: () => void;
  download: () => void;
  /** The loaded model's ask, or why there isn't one. Resets the idle timer. */
  model: () => { ask: Ask } | { off: "off" | "loading" };
  /** After a failed request: drop the engine so the next wake rebuilds it. */
  restart: () => void;
  remove: () => Promise<void>;
}

const engine = () => import("./engine");
const downloaded = () => {
  try {
    return localStorage.getItem(DOWNLOADED_KEY) === modelId();
  } catch {
    return false;
  }
};
const remember = (on: boolean) => {
  try {
    if (on) localStorage.setItem(DOWNLOADED_KEY, modelId());
    else localStorage.removeItem(DOWNLOADED_KEY);
  } catch {
    // Private mode: the cache check still works, only the eviction notice is lost.
  }
};

let assistant: Assistant | null = null;
let loading: Promise<void> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;

export const useAssistantRuntime = create<Runtime>()((set, get) => {
  const unload = async () => {
    clearTimeout(idle);
    const a = assistant;
    assistant = null;
    await a?.unload();
  };
  const armIdle = () => {
    clearTimeout(idle);
    idle = setTimeout(() => {
      void unload().then(() => set({ status: { kind: "unloaded" } }));
    }, IDLE_UNLOAD_MS);
  };

  const load = (download: boolean) => {
    if (loading || assistant) return;
    loading = (async () => {
      try {
        const e = await engine();
        if (!download && !(await e.isCached())) {
          remember(false);
          set({ status: { kind: "evicted" }, installed: false });
          return;
        }
        set({ status: { kind: "loading", download, progress: 0, text: download ? "Starting the download" : "Loading from this browser" } });
        assistant = await e.loadAssistant((p: LoadProgress) =>
          set({ status: { kind: "loading", download, progress: p.progress, text: p.text } }),
        );
        remember(true);
        armIdle();
        set({ status: { kind: "ready" }, installed: true });
      } catch (err) {
        assistant = null;
        set({ status: { kind: "error", message: err instanceof Error ? err.message : String(err) } });
      } finally {
        loading = null;
      }
    })();
  };

  return {
    status: { kind: "asleep" },
    persisted: null,
    installed: null,
    wake: () => {
      const { status } = get();
      if (status.kind === "unloaded" || status.kind === "error") {
        if (downloaded()) load(false);
        return;
      }
      if (status.kind !== "asleep") return;
      set({ installed: downloaded() });
      if (downloaded()) {
        load(false);
        return;
      }
      set({ status: { kind: "checking" } });
      void (async () => {
        const e = await import("./engine-support");
        const support = await e.checkSupport();
        if (!support.ok) return set({ status: { kind: "unsupported", reason: support.reason } });
        const storage = await e.storageFree();
        set({ status: { kind: "offer", freeBytes: storage?.free ?? null, enough: storage?.enough ?? null } });
      })();
    },
    download: () => {
      void (async () => {
        const { requestPersistence } = await import("./engine-support");
        set({ persisted: await requestPersistence() });
      })();
      load(true);
    },
    model: () => {
      if (!assistant) return { off: get().status.kind === "loading" ? "loading" : "off" };
      armIdle();
      const a = assistant;
      return { ask: (messages, signal) => a.ask(messages, signal) };
    },
    restart: () => {
      void unload();
      set({ status: { kind: "unloaded" } });
    },
    remove: async () => {
      await unload();
      const e = await engine();
      await e.removeFromCache();
      remember(false);
      set({ status: { kind: "asleep" }, persisted: null, installed: false });
      get().wake();
    },
  };
});
