"use client";

import { useEffect, useRef, useState } from "react";
import { StateUpdateSchema } from "@/assistant/contract";
import type { Assistant, LoadProgress, Support } from "@/assistant/engine";
import { DOWNLOAD_MB, MODEL, modelId } from "@/assistant/model";
import { buildPrompt } from "@/assistant/prompt";
import { aliases, catalog } from "@/data";
import { QuickLexicon } from "@/engine/quick";
import { Panel } from "./ui";

const lexicon = new QuickLexicon(catalog, aliases);
// The engine module (and the grammar text it carries) loads only when a button is pressed.
const engine = () => import("@/assistant/engine");

const button = "rounded-md border border-line px-3 py-1.5 text-sm hover:text-gold-bright disabled:opacity-40";

interface Turn {
  text: string;
  user: string;
  raw: string;
  ms: number;
  verdict: string;
}

/** Step 7's runtime check: the app's bundled WebLLM worker, the pinned model, raw replies and timings. */
export function DevAssistant() {
  const [support, setSupport] = useState<Support | null>(null);
  const [cached, setCached] = useState<boolean | null>(null);
  const [status, setStatus] = useState("Nothing loaded.");
  const [progress, setProgress] = useState<LoadProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const assistant = useRef<Assistant | null>(null);
  const [loaded, setLoaded] = useState(false);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(true);
    setStatus(`${label}…`);
    try {
      await fn();
    } catch (e) {
      setStatus(`${label} failed: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  // Whether the model is cached decides the load button's label, so look it up on opening the page.
  useEffect(() => {
    let live = true;
    engine()
      .then((m) => m.isCached())
      .then((c) => live && setCached(c))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const check = () =>
    run("Checking", async () => {
      const m = await engine();
      const [s, c, free] = await Promise.all([m.checkSupport(), m.isCached(), m.storageFree()]);
      setSupport(s);
      setCached(c);
      setStatus(
        `${s.ok ? `Supported (${s.gpu})` : `Not supported: ${s.reason}`}. ${c ? "Model is cached." : `Not cached (${DOWNLOAD_MB} MB to download).`}` +
          (free ? ` Free storage for this site: ${(free.free / 2 ** 30).toFixed(1)} GB${free.enough ? "" : " (not enough)"}.` : ""),
      );
    });

  const load = () =>
    run("Loading", async () => {
      const m = await engine();
      const persisted = await m.requestPersistence();
      const t0 = performance.now();
      assistant.current = await m.loadAssistant(setProgress);
      setLoaded(true);
      setProgress(null);
      setCached(true);
      setStatus(`Loaded in ${((performance.now() - t0) / 1000).toFixed(1)} s. Persistent storage ${persisted ? "granted" : "not granted"}.`);
    });

  const unload = () =>
    run("Unloading", async () => {
      await assistant.current?.unload();
      assistant.current = null;
      setLoaded(false);
      setStatus("Unloaded.");
    });

  const remove = () =>
    run("Removing", async () => {
      await assistant.current?.unload();
      assistant.current = null;
      setLoaded(false);
      await (await engine()).removeFromCache();
      setCached(false);
      setStatus("Removed from the browser cache.");
    });

  const ask = () =>
    run("Asking", async () => {
      if (!assistant.current) throw new Error("load the model first");
      const messages = buildPrompt(text, lexicon, MODEL.promptVersion);
      const { text: raw, ms } = await assistant.current.ask(messages);
      let verdict: string;
      try {
        const parsed = StateUpdateSchema.safeParse(JSON.parse(raw));
        verdict = parsed.success ? "valid" : `fails the schema: ${parsed.error.issues[0]?.message}`;
      } catch {
        verdict = "not JSON";
      }
      setTurns((t) => [{ text, user: messages[messages.length - 1].content, raw, ms, verdict }, ...t]);
      setStatus(`Replied in ${Math.round(ms)} ms.`);
    });

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-semibold">Assistant runtime check (dev)</h1>
      <p className="text-sm text-muted">
        Model <code>{modelId()}</code> from <code>{MODEL.repo}</code>, {MODEL.promptVersion}, constrained by the prebuilt grammar. Built
        with Llama.
      </p>

      <Panel title="Runtime">
        <div className="flex flex-wrap gap-2">
          <button className={button} disabled={busy} onClick={check}>
            Check support
          </button>
          <button className={button} disabled={busy || support?.ok === false} onClick={load}>
            {cached === null ? "Load" : cached ? "Load from cache" : `Download and load (${DOWNLOAD_MB} MB)`}
          </button>
          <button className={button} disabled={busy} onClick={unload}>
            Unload
          </button>
          <button className={button} disabled={busy} onClick={remove}>
            Remove from cache
          </button>
        </div>
        <p className="mt-3 whitespace-pre-wrap text-sm" aria-live="polite">
          {status}
        </p>
        {progress && (
          <div className="mt-2 text-xs text-muted">
            <progress className="w-full" value={progress.progress} max={1} />
            <p>{progress.text}</p>
          </div>
        )}
      </Panel>

      <Panel title="Ask">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) ask();
          }}
        >
          <input
            className="min-w-0 flex-1 rounded-md border border-line bg-panel px-3 py-2 font-mono text-sm focus:border-gold"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="level 6, 32 gold, two bows and a sword"
          />
          <button className={button} disabled={busy || !loaded || !text.trim()}>
            Ask
          </button>
        </form>
        <ul className="mt-3 space-y-3 text-sm">
          {turns.map((t, i) => (
            <li key={turns.length - i} className="rounded-md border border-line p-2">
              <p>{t.text}</p>
              <pre className="mt-1 whitespace-pre-wrap text-xs text-muted">{t.user}</pre>
              <pre className="mt-1 whitespace-pre-wrap font-mono text-xs text-gold">{t.raw}</pre>
              <p className="mt-1 text-xs text-muted">
                {Math.round(t.ms)} ms · {t.verdict}
              </p>
            </li>
          ))}
        </ul>
      </Panel>
    </main>
  );
}
