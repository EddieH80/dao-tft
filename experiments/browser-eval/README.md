# Browser eval

Runs a prompts file through a model in WebLLM, the way the app will run it: `q4f16_1`, WebLLM
0.2.88, inside a Web Worker, with WebLLM's own `response_format` grammar. It does three jobs at once:

- **Loading:** proves ft-v1 loads in WebLLM. This is step 1's last open check.
- **Accuracy:** writes a predictions file that `npm run ml:score` reads unchanged, so the browser
  model gets the same scoring as the Colab runs.
- **Speed:** times every message from sending it to the full reply, for pass bar 4 (median ≤ 2 s).

## Run it

From the repo root:

```bash
cd experiments/browser-eval && python3 -m http.server 8000
```

Open `http://localhost:8000/` in a recent desktop Chrome or Edge (needs WebGPU). Close other
GPU-heavy tabs and apps first, and keep the laptop plugged in, because the timings depend on it.

1. Leave the weights repo as ft-v1, and keep the system name `llama-3.2-1b-ft-v1-webllm-json` with
   decoding set to *Constrained*.
2. Choose `ml-data/prompts/real.jsonl` and `ml-data/prompts/state-update.schema.json`.
3. Click run. The first load downloads about 700 MB, which is cached after that. 162 messages take
   roughly 5–15 minutes, depending on the GPU.
4. Download the predictions, plus the timings if you want the per-message detail, and move them to
   `ml-data/predictions/`.
5. Optionally, run it again with decoding set to *Free* and system name `llama-3.2-1b-ft-v1-webllm`.
   That shows how much the grammar changes results in the browser.

Then score:

```bash
npm run ml:score -- ml-data/predictions/llama-3.2-1b-ft-v1-webllm-json.real.jsonl
```

The timing summary (median, p90, tokens/s, GPU, browser) is also in the predictions header's
`notes`, so the scored results file keeps it.

## What differs from the Colab runs

- `q4f16_1` weights instead of bf16.
- Constrained runs don't use `response_format: {type: "json_object"}`. WebLLM 0.2.88 compiles that
  with free whitespace (up to 16 in a row) and indent 2, and for our schema the compile aborts with
  `GrammarMatcherInitError ... Aborted()`.
  - Instead the page converts the schema to a compact EBNF grammar with `web-xgrammar` 0.1.27, the
    version WebLLM bundles, loaded from jsDelivr. It has no whitespace, no indent, and `,` / `:`
    separators, as the Python runs used. The page sends it as `{type: "grammar"}`.
  - Checked in Node: this grammar accepts every output of the Python constrained runs (2,162 of
    2,162) and the same free outputs Python's grammar accepts.
  - Python used xgrammar 0.2.9, so the two engines are different versions of the same library.
- One request at a time, with no batching or padding.

The synthetic set has 2,000 prompts, which takes a long time in a browser. Use *Limit* for a sample.
A limited run can't be scored (the scorer wants every id), but its timings are still valid.

## Stopping early

*Stop* finishes the current message and shows the timings so far. The predictions can only be
downloaded from a complete run.
