import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { prebuiltAppConfig } from "@mlc-ai/web-llm";
import { describe, expect, it } from "vitest";
import { BASE_MODEL_ID, MODEL, MODEL_LIB, WEBLLM_VERSION, modelId, weightsUrl } from "./model";
import { PROMPT_VERSION } from "./prompt";

const pkg = JSON.parse(readFileSync(resolve(__dirname, "../../package.json"), "utf8")) as { dependencies: Record<string, string> };

describe("the pinned assistant model", () => {
  it("uses the exact WebLLM version the browser eval measured", () => {
    expect(pkg.dependencies["@mlc-ai/web-llm"]).toBe(WEBLLM_VERSION);
  });

  it("reuses the prebuilt base record, whose library URL is the one MODEL_LIB pins", () => {
    const base = prebuiltAppConfig.model_list.find((m) => m.model_id === BASE_MODEL_ID);
    expect(base?.model_lib).toBe(MODEL_LIB.replaces);
    expect(MODEL_LIB.url).toMatch(/^https:\/\/raw\.githubusercontent\.com\/mlc-ai\/binary-mlc-llm-libs\/[0-9a-f]{40}\//);
    expect(MODEL_LIB.url.split("/").slice(-3)).toEqual(MODEL_LIB.replaces.split("/").slice(-3));
    expect(MODEL_LIB.integrity).toMatch(/^sha256-[A-Za-z0-9+/]{43}=$/);
  });

  it("loads weights from a full commit, and names the commit in the id so the cache is versioned", () => {
    expect(MODEL.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(MODEL.repo.split("/")[1]).toMatch(/^Llama/); // Llama 3.2 license
    expect(weightsUrl()).toBe(`https://huggingface.co/${MODEL.repo}/resolve/${MODEL.commit}/`);
    // WebLLM 0.2.88's cleanModelUrl appends resolve/main/ unless the URL matches this; then it is kept.
    expect(weightsUrl()).toMatch(/.+\/resolve\/.+\//);
    expect(modelId()).toBe(`Llama-3.2-1B-dao-tft-ft-v3-q4f16_1-MLC@${MODEL.commit.slice(0, 7)}`);
  });

  it("is sent the prompt version it was trained on", () => {
    expect(MODEL.promptVersion).toBe(PROMPT_VERSION);
  });
});
