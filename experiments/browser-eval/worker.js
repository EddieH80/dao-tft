// WebLLM runs in this worker, as it will in the app (project rule: never on the main thread).
// Keep this version equal to WEBLLM_VERSION in index.html.
import { WebWorkerMLCEngineHandler } from "https://esm.run/@mlc-ai/web-llm@0.2.88";

const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg) => handler.onmessage(msg);
