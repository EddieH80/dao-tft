"use client";

import { useRef, useState } from "react";
import type { Assistant, LoadProgress } from "@/assistant/engine";
import { MODEL, WEBLLM_VERSION, modelId } from "@/assistant/model";
import { messagesFor } from "@/assistant/messages";
import { ASK_TIMEOUT_MS } from "@/assistant/pipeline";
import { aliases, catalog } from "@/data";
import { QuickLexicon } from "@/engine/quick";
import { evalPredictions, parsePromptsFile, parityCount, timingSummary, type EvalResult, type EvalRow } from "../../scripts/ml/eval/app-eval";
import type { Predictions } from "../../scripts/ml/eval/predictions";
import type { PromptsHeader } from "../../scripts/ml/eval/prompts";
import { Panel } from "./ui";

const lexicon = new QuickLexicon(catalog, aliases);
const engine = () => import("@/assistant/engine");
const SYSTEM = "llama-3.2-1b-ft-v3-app-json";
const button = "rounded-md border border-line px-3 py-1.5 text-sm hover:text-gold-bright disabled:opacity-40";

interface Loaded {
  name: string;
  header: PromptsHeader;
  rows: EvalRow[];
  parity: number;
}

const download = (p: Predictions) => {
  const body = [p.header, ...p.rows].map((r) => JSON.stringify(r)).join("\n") + "\n";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type: "application/jsonl" }));
  a.download = `${p.header.system}.${p.header.testSet}.jsonl`;
  a.click();
  URL.revokeObjectURL(a.href);
};

/**
 * The app-path eval (docs/ml-plan.md, decision log 2026-12-23): every message of a test set through the
 * app's bundled worker, pinned model and grammar, one at a time, then through the widget's routing and
 * fallbacks. Writes the model-only and the routed predictions files.
 */
export function DevEval() {
  const [file, setFile] = useState<Loaded | null>(null);
  const [status, setStatus] = useState("Choose a prompts file: ml-data/prompts/prompt-v2/real.jsonl or real-2.jsonl.");
  const [progress, setProgress] = useState<LoadProgress | null>(null);
  const [results, setResults] = useState<EvalResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [gpu, setGpu] = useState("");
  const stop = useRef(false);
  const assistant = useRef<Assistant | null>(null);

  const choose = async (f: File | undefined) => {
    if (!f) return;
    setResults([]);
    try {
      const { header, rows } = parsePromptsFile(await f.text());
      if (header.promptVersion !== MODEL.promptVersion) {
        setFile(null);
        setStatus(`${f.name} is ${header.promptVersion}; the app uses ${MODEL.promptVersion}. Choose a ${MODEL.promptVersion} file.`);
        return;
      }
      const parity = parityCount(rows, (t) => messagesFor(t, lexicon));
      setFile({ name: f.name, header, rows, parity });
      setStatus(`${header.testSet}: ${rows.length} messages. Ready.`);
    } catch (e) {
      setFile(null);
      setStatus(`Couldn't read ${f.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const run = async () => {
    if (!file) return;
    setBusy(true);
    stop.current = false;
    setResults([]);
    try {
      const e = await engine();
      const support = await e.checkSupport();
      if (!support.ok) throw new Error(support.reason);
      setGpu(support.gpu);
      if (!assistant.current) {
        setStatus("Loading the model through the app's worker…");
        assistant.current = await e.loadAssistant(setProgress);
      }
      const done: EvalResult[] = [];
      for (const [i, row] of file.rows.entries()) {
        if (stop.current) break;
        setStatus(`Message ${i + 1} of ${file.rows.length}…`);
        const { text, ms } = await assistant.current.ask(row.messages);
        done.push({ id: row.id, text: row.text, raw: text, ms });
        setResults([...done]);
      }
      setStatus(done.length === file.rows.length ? "Done. Download both files." : `Stopped after ${done.length} messages; a partial run can't be scored.`);
    } catch (err) {
      setStatus(`Failed: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const complete = file && results.length === file.rows.length;
  const files =
    complete &&
    evalPredictions(file.header, results, {
      system: SYSTEM,
      lexicon,
      createdAt: new Date().toISOString(),
      notes:
        `App path (/dev/eval): model ${modelId()}, WebLLM ${WEBLLM_VERSION} in the app's worker, prebuilt grammar, ` +
        `${MODEL.promptVersion} messages from the export (app's own prompt identical on ${file.parity}/${file.rows.length} rows), ` +
        `one at a time, no warm-up; GPU ${gpu}; ${navigator.userAgent}`,
    });
  const slow = results.filter((r) => r.ms > ASK_TIMEOUT_MS).length;

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <Panel title="App-path eval (dev)" hint={`${SYSTEM} · ${modelId()}`}>
        <div className="space-y-3 text-sm">
          <input type="file" accept=".jsonl" disabled={busy} onChange={(e) => void choose(e.target.files?.[0])} className="block text-xs" />
          {file && (
            <p className="text-xs text-muted">
              {file.name}: test set {file.header.testSet}, names from {file.header.snapshot?.id ?? "an unpinned snapshot"}. The app’s own
              prompt is identical on {file.parity} of {file.rows.length} rows
              {file.header.snapshot?.set !== catalog.snapshot.set
                ? ` (expected to differ: this set is pinned to Set ${file.header.snapshot?.set}, the app is on Set ${catalog.snapshot.set}; the export's names are sent)`
                : file.parity < file.rows.length
                  ? ". The app's prompt and the export disagree on a set pinned to the app's data: re-export the prompts (npm run ml:prompts) before trusting a run"
                  : ""}
              .
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" className={button} disabled={!file || busy} onClick={() => void run()}>
              Run
            </button>
            <button type="button" className={button} disabled={!busy} onClick={() => (stop.current = true)}>
              Stop
            </button>
            {files && (
              <>
                <button type="button" className={button} onClick={() => download(files.model)}>
                  Download model-only
                </button>
                <button type="button" className={button} onClick={() => download(files.routed)}>
                  Download routed (app path)
                </button>
              </>
            )}
          </div>
          <p className="text-xs text-muted">{status}</p>
          {busy && progress && progress.progress < 1 && (
            <p className="text-xs text-muted">
              {Math.round(progress.progress * 100)}% · {progress.text}
            </p>
          )}
          {results.length > 0 && (
            <p className="text-xs text-muted">
              {results.length} replies · {timingSummary(results.map((r) => r.ms))} · {slow} over {ASK_TIMEOUT_MS / 1000} s
              {files && ` · routed: ${files.sources.model} model, ${files.sources.command} command, ${files.sources.invalid} invalid, ${files.sources.timeout} timeout`}
            </p>
          )}
        </div>
      </Panel>
      <Panel title="Then score" hint="from the repo root">
        <pre className="overflow-x-auto text-xs text-muted">
          {`mv ~/Downloads/${SYSTEM}*.jsonl ml-data/predictions/\nnpm run ml:score -- ml-data/predictions/${SYSTEM}.<set>.jsonl ml-data/predictions/${SYSTEM}-routed.<set>.jsonl`}
        </pre>
      </Panel>
    </main>
  );
}
