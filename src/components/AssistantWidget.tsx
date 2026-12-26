"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { snapshot } from "@/data";
import type { ChipTone, ReplyChip } from "@/assistant/apply";
import { assistantCtx, historyStep, resolveEntry, useConversation, type Entry } from "@/assistant/conversation";
import { exampleRow } from "@/assistant/example";
import { DOWNLOAD_MB, MODEL, modelId } from "@/assistant/model";
import { QUICK_REASON_TEXT, answer, engineFailed } from "@/assistant/pipeline";
import { useAssistantRuntime, type ModelStatus } from "@/assistant/runtime";
import { quickStateOf, useGame } from "@/store/useGame";
import { collapseOnBarClick, useFloating } from "./floating";

/** Pages that show the widget. It stays mounted everywhere, so the conversation and model survive. */
const PAGES = new Set(["/", "/quick"]);

/**
 * The assistant: a launcher in the bottom-right corner that opens a chat window (docs/ml-plan.md,
 * decision log 2026-12-23). Mounted once in the root layout.
 */
export function AssistantWidget() {
  const path = usePathname();
  const open = useFloating((s) => s.open.assistant);
  const showWindow = useFloating((s) => s.show);
  const hide = useFloating((s) => s.hide);
  const wake = useAssistantRuntime((s) => s.wake);
  if (!PAGES.has(path)) return null;

  const show = () => {
    showWindow("assistant");
    wake();
  };

  return (
    <div data-assistant className="print:hidden">
      {open ? (
        <AssistantWindow onClose={() => hide("assistant")} />
      ) : (
        <button
          type="button"
          onClick={show}
          className="fixed right-4 bottom-4 z-40 flex items-center gap-2 rounded-full border border-gold bg-panel px-4 py-2.5 text-sm font-semibold text-gold-bright shadow-lg shadow-black/40 hover:bg-panel-2"
          aria-label="Open the assistant"
        >
          Assistant
          <BetaPill />
        </button>
      )}
    </div>
  );
}

function BetaPill() {
  return (
    <span className="rounded-full border border-warn px-1.5 py-px text-[10px] font-semibold tracking-wider text-warn uppercase">
      Beta
    </span>
  );
}

/** Shown in an empty chat. The last two echo real-2 test rows; the player approved that (decision log 2026-12-24). */
const EXAMPLES = [
  "lvl 6 on 3-2 with 40 gold, guinsoos rageblade and 93 hp",
  "ziggs 2 kobuko 2 elise 1 annie 1 yunara 1",
  "bodyguard training on 2-1, level 4 with shojin slammed on zoe 2, taric 1, renekton 1, sett 2 with an open rod",
];

function AssistantWindow({ onClose }: { onClose: () => void }) {
  const [details, setDetails] = useState(false);
  const entries = useConversation((s) => s.entries);
  const end = useRef<HTMLDivElement>(null);
  const last = entries.at(-1);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [entries.length, last?.status]);

  return (
    <section
      aria-label="Assistant"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="fixed inset-x-0 top-14 bottom-0 z-40 flex flex-col border-line bg-panel shadow-2xl shadow-black/50 sm:inset-x-auto sm:top-auto sm:right-4 sm:bottom-4 sm:h-[560px] sm:max-h-[calc(100vh-5rem)] sm:w-[380px] sm:rounded-lg sm:border"
    >
      <header
        onClick={collapseOnBarClick(onClose)}
        title="Click to collapse"
        className="flex cursor-pointer items-center gap-2 border-b border-line px-3 py-2"
      >
        <h2 className="text-sm font-semibold tracking-wider text-gold uppercase">Assistant</h2>
        <BetaPill />
        <InstallButton />
        <button
          type="button"
          onClick={() => setDetails((d) => !d)}
          aria-expanded={details}
          className="ml-auto rounded px-1.5 py-0.5 text-xs text-muted hover:text-gold-bright"
        >
          {details ? "Hide details" : "Details"}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-0.5 text-lg leading-none text-muted hover:text-gold-bright"
          aria-label="Collapse the assistant"
          title="Collapse (Esc)"
        >
          –
        </button>
      </header>
      {details && <Details />}
      <p className="px-3 pt-2 text-center text-[10px] text-muted">Built with Llama</p>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pt-2 pb-3">
        <StatusCard />
        {entries.length === 0 && (
          <div className="space-y-2 text-xs text-muted">
            <p>
              Describe a part or your entire game state, in your own words. I show what I understood as chips you can
              leave out or approve.
            </p>
            <div className="rounded-md border border-line bg-panel-2 px-2 py-1.5">
              <p className="text-[10px] tracking-wider uppercase">Examples</p>
              <ul className="mt-1 space-y-1 text-gold-bright">
                {EXAMPLES.map((x) => (
                  <li key={x}>“{x}”</li>
                ))}
              </ul>
            </div>
          </div>
        )}
        {entries.map((e) => (
          <EntryView key={e.id} entry={e} />
        ))}
        <div ref={end} />
      </div>
      <Composer />
    </section>
  );
}

function Details() {
  const persisted = useAssistantRuntime((s) => s.persisted);
  return (
    <div className="space-y-2 border-b border-line bg-panel-2 px-3 py-2 text-xs text-muted">
      <p>
        The assistant is a small AI model (Llama 3.2 1B, fine-tuned for this site) that runs on your own GPU. It’s a
        one-time download of about {DOWNLOAD_MB} MB, kept in this browser until you uninstall it. Nothing you type is
        sent anywhere. Until it’s installed, the quick bar reads your messages.
      </p>
      <ul className="space-y-1">
        {MODEL.measured.details.map((d) => (
          <li key={d.testSet}>
            <span className="text-gold-bright">{d.testSet}</span>, {d.messages} messages: {d.exactMatch} {d.note}
          </li>
        ))}
      </ul>
      <p>
        {MODEL.measured.summary} Green chips passed the checks, which doesn’t make them right. Model{" "}
        <span className="font-mono">{modelId()}</span>.
      </p>
      {persisted === false && (
        <p>The browser didn’t promise to keep the model, so it may remove it if space runs low.</p>
      )}
    </div>
  );
}

/** Install (download) or uninstall the model: always in the header, whatever the window shows. */
function InstallButton() {
  const { status, installed, download, remove } = useAssistantRuntime(
    useShallow((s) => ({ status: s.status, installed: s.installed, download: s.download, remove: s.remove })),
  );
  const [removing, setRemoving] = useState(false);
  const base = "rounded-md border px-2 py-0.5 text-xs disabled:border-line disabled:text-muted";
  if (status.kind === "asleep" || status.kind === "checking" || installed === null) return null;
  if (status.kind === "loading")
    return (
      <button type="button" disabled className={base}>
        {status.download ? "Installing…" : "Loading…"}
      </button>
    );
  if (installed) {
    const uninstall = async () => {
      if (!window.confirm(`Uninstall the assistant? This removes its ${DOWNLOAD_MB} MB model from this browser.`)) return;
      setRemoving(true);
      try {
        await remove();
      } finally {
        setRemoving(false);
      }
    };
    return (
      <button
        type="button"
        onClick={() => void uninstall()}
        disabled={removing}
        className={`${base} border-line text-muted hover:text-gold-bright`}
        title={`Remove the ${DOWNLOAD_MB} MB model from this browser`}
      >
        {removing ? "Uninstalling…" : "Uninstall"}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={download}
      disabled={status.kind === "unsupported"}
      className={`${base} border-gold font-semibold text-gold-bright hover:bg-panel-2`}
      title={status.kind === "unsupported" ? status.reason : `Download the ${DOWNLOAD_MB} MB model to this browser`}
    >
      Install ({DOWNLOAD_MB} MB)
    </button>
  );
}

function StatusCard() {
  const { status, wake } = useAssistantRuntime(useShallow((s) => ({ status: s.status, wake: s.wake })));
  return <StatusView status={status} onRetry={wake} />;
}

const card = "rounded-md border border-line bg-panel-2 px-3 py-2 text-xs text-muted";
const button = "mt-2 rounded-md border border-gold px-3 py-1.5 text-xs font-semibold text-gold-bright hover:bg-panel";

function StatusView({ status, onRetry }: { status: ModelStatus; onRetry: () => void }) {
  switch (status.kind) {
    case "asleep":
    case "ready":
      return null;
    case "checking":
      return <p className={card}>Checking whether this browser can run the assistant…</p>;
    case "unsupported":
      return (
        <p className={card}>
          {status.reason} Your messages here still work: the quick bar reads them.
        </p>
      );
    case "offer":
      // What the assistant is and what installing it means sit under Details; only a problem shows here.
      return status.enough === false ? (
        <p className={`${card} text-warn`}>
          The browser reports less free space than the model needs, so installing may fail.
        </p>
      ) : null;
    case "evicted":
      return (
        <div className={card}>
          <p>
            The browser removed the model, probably to free up space. Install it again with the button above; the quick
            bar reads your messages meanwhile.
          </p>
        </div>
      );
    case "loading":
      return (
        <div className={card} aria-live="polite">
          <p>
            {status.download ? "Downloading" : "Loading"} the assistant: {Math.round(status.progress * 100)}%
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded bg-line">
            <div className="h-full bg-gold" style={{ width: `${Math.round(status.progress * 100)}%` }} />
          </div>
          <p className="mt-1 truncate" title={status.text}>
            {status.text}
          </p>
          <p className="mt-1">Messages sent now go to the quick bar.</p>
        </div>
      );
    case "unloaded":
      return <p className={card}>The assistant was unloaded to free the GPU. It loads again when you type.</p>;
    case "error":
      return (
        <div className={card}>
          <p className="text-bad">The assistant couldn’t load: {status.message}</p>
          <button type="button" onClick={onRetry} className={button}>
            Try again
          </button>
        </div>
      );
  }
}

function Composer() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const wake = useAssistantRuntime((s) => s.wake);
  const input = useRef<HTMLTextAreaElement>(null);
  /** Which visible message Up/Down recalled (null: the box being typed in), and what was typed before. */
  const [recalled, setRecalled] = useState<number | null>(null);
  const [draft, setDraft] = useState("");

  useEffect(() => input.current?.focus(), []);

  /** Up on the first line or Down on the last line walks the visible messages; returns whether it did. */
  const recall = (dir: "up" | "down", box: HTMLTextAreaElement) => {
    const caret = box.selectionStart;
    if (box.selectionEnd !== caret) return false;
    if (dir === "up" ? text.lastIndexOf("\n", caret - 1) >= 0 : text.indexOf("\n", caret) >= 0) return false;
    const texts = useConversation.getState().entries.map((e) => e.text);
    if (!texts.length || (dir === "down" && recalled === null)) return false;
    const next = historyStep(texts.length, recalled, dir);
    if (recalled === null) setDraft(text);
    const value = next === null ? draft : texts[next];
    setRecalled(next);
    setText(value);
    // The caret goes to the end, so Enter sends it and further Up/Down keep walking.
    requestAnimationFrame(() => box.setSelectionRange(value.length, value.length));
    return true;
  };

  const send = async () => {
    const line = text.trim();
    if (!line) {
      applyLatest();
      return;
    }
    if (busy) return;
    setText("");
    setRecalled(null);
    setDraft("");
    setBusy(true);
    const conv = useConversation.getState();
    const runtime = useAssistantRuntime.getState();
    const id = conv.add(line);
    try {
      const reply = await answer(line, { ctx: assistantCtx, model: runtime.model() });
      if (engineFailed(reply)) runtime.restart();
      conv.answer(id, reply);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-t border-line p-2">
      <div className="flex items-end gap-2">
        <div className="relative min-w-0 flex-1">
          <textarea
            ref={input}
            rows={2}
            value={text}
            onFocus={wake}
            onChange={(e) => {
              setText(e.target.value);
              setRecalled(null);
            }}
            onKeyDown={(e) => {
              if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey) {
                if (recall(e.key === "ArrowUp" ? "up" : "down", e.currentTarget)) e.preventDefault();
              } else if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            aria-label="Message to the assistant"
            aria-describedby="assistant-keys"
            maxLength={500}
            className="block w-full resize-none rounded-md border border-line bg-ink px-2 py-1.5 text-sm focus:border-gold"
          />
          {/* A styled placeholder: a native one can't set the keys apart from their descriptions. */}
          <p
            id="assistant-keys"
            aria-hidden={text !== ""}
            className={`pointer-events-none absolute inset-x-2 top-1.5 text-sm text-muted ${text ? "invisible" : ""}`}
          >
            <Key>Enter</Key> sends message <span aria-hidden>·</span> <Key label="up arrow">↑</Key>/
            <Key label="down arrow">↓</Key> to recall messages
          </p>
        </div>
        <button
          type="button"
          onClick={() => void send()}
          disabled={busy}
          className="rounded-md border border-gold px-3 py-2 text-xs font-semibold text-gold-bright hover:bg-panel-2 disabled:opacity-40"
        >
          Send
        </button>
      </div>
    </div>
  );
}

/** One keyboard key, set apart from the words around it. */
function Key({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <kbd
      aria-label={label}
      className="rounded border border-line bg-panel-2 px-1 py-px font-mono text-[11px] text-gold-bright"
    >
      {children}
    </kbd>
  );
}

/** Enter on an empty box: applies the newest open reply, unless it starts a new game (that needs its own click). */
function applyLatest() {
  const entry = useConversation.getState().entries.findLast((e) => e.status === "open");
  if (!entry) return;
  const r = resolveEntry(entry, quickStateOf(useGame.getState()));
  if (r.action?.kind !== "newGame") applyEntry(entry);
}

function applyEntry(entry: Entry) {
  const game = useGame.getState();
  const r = resolveEntry(entry, quickStateOf(game));
  if (!r.canApply || !r.action) return;
  if (r.action.kind === "state") game.apply(r.action.state);
  else if (r.action.kind === "undo") game.undo();
  else game.reset();
  useConversation.getState().close(
    entry.id,
    "applied",
    r.chips.filter((c) => !c.dropped),
  );
}

function EntryView({ entry }: { entry: Entry }) {
  return (
    <div className="space-y-1.5">
      <p className="ml-8 rounded-md bg-panel-2 px-2.5 py-1.5 text-sm break-words text-gold-bright">{entry.text}</p>
      {entry.status === "thinking" ? <p className="text-xs text-muted">Reading…</p> : <ReplyView entry={entry} />}
    </div>
  );
}

function ReplyView({ entry }: { entry: Entry }) {
  const state = useGame(useShallow(quickStateOf));
  const { toggleDrop, choose, close } = useConversation(
    useShallow((s) => ({
      toggleDrop: s.toggleDrop,
      choose: s.choose,
      close: s.close,
    })),
  );
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);
  const reply = entry.reply!;
  const live = entry.status === "open";
  const r = resolveEntry(entry, state);
  const chips = entry.status === "applied" ? (entry.appliedChips ?? []) : r.chips;

  const copy = async () => {
    if (reply.kind !== "model") return;
    const row = exampleRow(entry.text, reply.plan, new Set(entry.dropped), {
      modelId: modelId(),
      set: snapshot.set,
      fetchedAt: snapshot.fetchedAt,
      date: new Date().toISOString().slice(0, 10),
    });
    await navigator.clipboard.writeText(JSON.stringify(row));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`rounded-md border px-2.5 py-2 ${live ? "border-line" : "border-line/50 opacity-70"}`}>
      {reply.kind === "quick" && <p className="mb-1 text-[11px] text-muted">{QUICK_REASON_TEXT[reply.reason]}</p>}
      {r.empty ? (
        <p className="text-xs text-muted">I didn’t find anything to update (I can’t answer questions yet).</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <Chip
              key={c.id}
              chip={c}
              live={live && reply.kind === "model" && r.action?.kind === "state"}
              onToggle={() => toggleDrop(entry.id, c.id)}
              onChoose={(v) => c.choiceKey && choose(entry.id, c.choiceKey, v)}
            />
          ))}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        {live && r.action?.kind === "newGame" ? (
          confirming ? (
            <button
              type="button"
              onClick={() => applyEntry(entry)}
              className="rounded-md border border-bad px-2.5 py-1 font-semibold text-bad"
            >
              Yes, start a new game
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="rounded-md border border-bad px-2.5 py-1 text-bad"
            >
              Start a new game…
            </button>
          )
        ) : (
          live &&
          !r.empty && (
            <button
              type="button"
              onClick={() => applyEntry(entry)}
              disabled={!r.canApply}
              className="rounded-md border border-gold px-2.5 py-1 font-semibold text-gold-bright hover:bg-panel-2 disabled:border-line disabled:font-normal disabled:text-muted"
              title={r.canApply ? "Apply the chips that aren't crossed out (one undo step)" : undefined}
            >
              {r.canApply
                ? "Apply"
                : r.chips.some((c) => c.tone === "error" && !c.dropped)
                  ? "Tap red chips to leave them out"
                  : "Nothing to apply"}
            </button>
          )
        )}
        {live && (
          <button
            type="button"
            onClick={() => close(entry.id, "dismissed")}
            className="text-muted hover:text-gold-bright"
          >
            Dismiss
          </button>
        )}
        {entry.status === "applied" && <span className="text-good">Applied</span>}
        {entry.status === "dismissed" && <span className="text-muted">Dismissed</span>}
        {reply.kind === "model" && (
          <button
            type="button"
            onClick={() => void copy()}
            className="ml-auto text-muted hover:text-gold-bright"
            title="Copy this message and the reply (minus crossed-out chips) as a draft test example. Nothing is sent."
          >
            {copied ? "Copied" : "Copy as example"}
          </button>
        )}
      </div>
    </div>
  );
}

const TONE: Record<ChipTone, string> = {
  ok: "border-line text-gold-bright",
  check: "border-warn text-warn",
  skipped: "border-line text-muted",
  ask: "border-gold text-gold",
  error: "border-bad text-bad",
};

function Chip({
  chip,
  live,
  onToggle,
  onChoose,
}: {
  chip: ReplyChip;
  live: boolean;
  onToggle: () => void;
  onChoose: (value: string) => void;
}) {
  const style = `${TONE[chip.tone]} ${chip.destructive ? "border-2 font-semibold" : ""} ${chip.dropped ? "line-through opacity-50" : ""}`;
  const label = (
    <>
      {chip.destructive && <span aria-hidden>⚠ </span>}
      {chip.text}
    </>
  );
  if (!live) return <span className={`rounded-full border px-2 py-0.5 text-xs ${style}`}>{label}</span>;
  return (
    <span className={`inline-flex flex-wrap items-center gap-1 rounded-2xl border px-2 py-0.5 text-xs ${style}`}>
      <button
        type="button"
        onClick={onToggle}
        className="text-left"
        title={chip.dropped ? "Put this back" : "Leave this out"}
        aria-pressed={chip.dropped ?? false}
      >
        {label}
      </button>
      {chip.options &&
        !chip.dropped &&
        chip.options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChoose(o.value)}
            className="rounded-full border border-gold px-1.5 text-gold-bright hover:bg-panel-2"
          >
            {o.label}
          </button>
        ))}
    </span>
  );
}
