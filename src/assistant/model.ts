/**
 * The assistant's model, pinned, and the figures the panel quotes for it (docs/ml-plan.md, decision
 * log 2026-12-23). A model swap (data v4) changes this one file: the weights commit, the id, and the
 * measured figures together, so the panel can't quote another model's numbers.
 */

/** Must equal the exact version in package.json (checked by model.test.ts). */
export const WEBLLM_VERSION = "0.2.88";

/** WebLLM's prebuilt record whose compiled library, config and tokenizer the fine-tune reuses. */
export const BASE_MODEL_ID = "Llama-3.2-1B-Instruct-q4f16_1-MLC";

/**
 * The prebuilt record's compiled library, pinned. WebLLM 0.2.88 points at the `main` branch of
 * mlc-ai/binary-mlc-llm-libs, which can change; this is the same file at the commit that added it
 * (146ed9c, "Add v0_2_87 models", 2026-10-30), byte-identical to `main` on 2026-12-23, and WebLLM checks
 * it against the hash on download.
 */
export const MODEL_LIB = {
  url: "https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/146ed9cd4b4062e967b017fd2291f7106b50599f/web-llm-models/v0_2_87/base/Llama-3.2-1B-Instruct-q4f16_1_cs1k-webgpu.wasm",
  /** The prebuilt record's URL this replaces (checked by model.test.ts, so a WebLLM bump revisits it). */
  replaces:
    "https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/Llama-3.2-1B-Instruct-q4f16_1_cs1k-webgpu.wasm",
  integrity: "sha256-jb1+gdOSkfJmYXa4RvNtkkpgPpSAusc57l/A0i90sf0=",
};

/**
 * What the GPU must offer (src/assistant/engine.ts checks before offering the download). q4f16_1 runs
 * f16 shaders, though the prebuilt record doesn't list the feature; 256 MB is WebLLM's smallest
 * maxBufferSize.
 */
export const GPU_REQUIREMENTS = { features: ["shader-f16"], minMaxBufferSize: 1 << 28 } as const;

/** Free storage to ask for before the download: the ~705 MB of weights plus the library and slack. */
export const DOWNLOAD_MB = 705;
export const STORAGE_NEEDED_BYTES = 800 * 2 ** 20;

export interface AssistantModel {
  /** Hugging Face repo with the MLC weights (the Llama 3.2 license requires the "Llama" prefix). */
  repo: string;
  /** The repo commit the weights load from, so a later upload can't change the model for anyone. */
  commit: string;
  /** Prompt version the model was trained on; the app's prompt builder must send this one. */
  promptVersion: "prompt-v2";
  /** What the panel's details toggle shows. Rounded on purpose: these sets are small. */
  measured: {
    summary: string;
    details: { testSet: string; messages: number; exactMatch: string; note: string }[];
  };
}

export const MODEL: AssistantModel = {
  repo: "edhu8045/Llama-3.2-1B-dao-tft-ft-v3-q4f16_1-MLC",
  commit: "2e9426513d96ef2bb80e2dd7ab5b9a00fca02eb9",
  promptVersion: "prompt-v2",
  measured: {
    summary: "Usually gets most details right; check each chip before applying.",
    details: [
      {
        testSet: "Set 18 messages (real)",
        messages: 162,
        exactMatch: "about 69%",
        note: "whole message exactly right, through the app in the browser, quick-bar routing included (2026-12-24)",
      },
      {
        testSet: "Set 19 messages (real-2)",
        messages: 76,
        exactMatch: "about 20%",
        note: "whole message exactly right; about 75% of individual details right, through the app in the browser (2026-12-24). Small set: roughly ±10 points",
      },
    ],
  },
};

/** WebLLM model id: names the commit too, so the browser cache is versioned with the weights. */
export const modelId = (m: AssistantModel = MODEL) => `${m.repo.split("/")[1]}@${m.commit.slice(0, 7)}`;

/** Weights URL at the pinned commit. WebLLM 0.2.88's cleanModelUrl keeps a `/resolve/<rev>/` URL as given. */
export const weightsUrl = (m: AssistantModel = MODEL) => `https://huggingface.co/${m.repo}/resolve/${m.commit}/`;
