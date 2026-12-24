/// <reference lib="webworker" />
/**
 * The assistant's Web Worker: WebLLM runs here, never on the main thread (project rule). The page talks
 * to it through WebLLM's CreateWebWorkerMLCEngine (src/assistant/engine.ts).
 */
import { WebWorkerMLCEngineHandler } from "@mlc-ai/web-llm";

const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg: MessageEvent) => handler.onmessage(msg);
