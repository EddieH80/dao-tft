# Evals

Scores for the assistant's game-state translation (`docs/ml-plan.md` step 4). Every system writes a
**predictions file**. One scorer (`scripts/ml/eval/score.ts`) scores any predictions file against its
test set, so the rule-based baseline, Python model runs and browser runs are all scored by identical code.

```
npm run ml:predict -- --system quickbar --test synthetic   # a baseline's predictions → ml-data/predictions/
npm run ml:score -- ml-data/predictions/quickbar.synthetic-v1.jsonl
npm run ml:baseline                                         # both baselines on both test sets, predicted and scored
npm run ml:prompts                                          # the app's prompt for every test example → ml-data/prompts/
```

The test sets are always reported apart:

- `synthetic-v1` (`--test synthetic`): `ml-data/v1/test.jsonl`, data v1's Set 18 test split, frozen.
- `synthetic-v2` (`--test synthetic-2`): `ml-data/v3/test.jsonl`, Set 19's, made once by data v3's first
  `npm run ml:data` and frozen. Unlike synthetic-v1 it covers the data v2 features (gold and HP changes,
  sources, holders, reforges, left-out values) and galaxies, with test-only phrasings for them.
- `real`, `real-2`: the `confirmed` rows of `ml-data/real-test/examples.jsonl` (Set 18) and `batch-2.jsonl`
  (Set 19). For evaluation only (see the Project rules).

**Each test set is pinned to the game data it was made with**, an archive in `ml-data/snapshots/`
(`FROZEN_TESTS` in `scripts/ml/generate.ts`, `REAL_TEST_SNAPSHOTS` in `scripts/ml/real-test.ts`: `synthetic-v1`
and `real` are `set18-2026-11-14`, `synthetic-v2` and `real-2` are `set19-2026-12-23`). Prompt export, the quick-bar baselines, the scorer's quick-bar-line
category and the real-set checker all read names from the pin, never from the live `src/data/`, so results stay
comparable after the app moves to a new set. Train and val prompts read names from their data version's pin
(`DATA_SNAPSHOTS` in `scripts/ml/generate.ts`), and `npm run ml:data` refuses to write a version from data that
doesn't match its pin.

## Predictions file (JSONL)

Line 1 is a header. Each later line is one test example.

```json
{"predictions":1,"system":"llama-3.2-1b-prompted","testSet":"real","testSetSha256":"<sha256 of the test file>","createdAt":"2026-11-20T10:00:00Z","git":{"commit":"…","dirty":false},"notes":"optional"}
{"id":"r0001","output":"{\"level\":8,\"gold\":50}"}
```

- `testSet` is `synthetic-v1`, `synthetic-v2`, `real` or `real-2`. `testSetSha256` is the sha256 of the exact
  file bytes (the frozen test file, or the real file with drafts included). The scorer refuses
  predictions made on another version.
- `output` is the system's **raw text**, unparsed. A model writer must not repair or re-serialize it: invalid
  JSON is kept so it can be counted.
- There must be exactly one row per test id, with no extras and no repeats. For `real`, that means only the confirmed ids.

## Scoring (scorer v1)

- **Parse:** `JSON.parse`, then `StateUpdateSchema.safeParse`. If either fails, the output is not schema-valid. It
  is scored as `{}` for precision and recall (the app applies nothing), and it is never an exact match.
- **Names** are compared after the quick bar's `normalize()` (the key the app resolves with), so `IE` = `ie`.
  *Verbatim exact match* also compares names as typed (trimmed).
- **Exact match:** a schema-valid output equal to the gold label. Order is ignored: keys, mentions within a
  list, and `clear` categories. A mention is `(name, count ?? 1, stars, at)`, so `bow ×2` ≠ `bow`.
- **Per-field precision and recall** cover all 14 fields:
  - A scalar is one unit when present, and a wrong value counts as both an FP and an FN.
  - `clear` counts one unit per category.
  - The lists (`set`, `remove`, `add`, `craft`) count one unit per mention, matched within the same list.
  - **Micro** pools all fields.
  - A rate with a zero denominator is `null`.
- **Categories** overlap, so one example can be in several. Both test sets get the same derived ones:
  - Label shape: `empty`, `command`, `scalars-only`, `lists-only` or `scalars+lists`.
  - Label features: `next`, `clear`, `change`, `at`, `stars`, `count`.
  - Text: `quick-bar-line` or `plain-text` (contract rule 22, approximately), and `question`.
  - Synthetic rows also get their generator's `mode:*` and `scenario:*`.

Bump `SCORER_VERSION` when any definition changes, and don't compare results across versions.

## Results

`results/<testSet>/<system>.scorer-v<N>.<UTC timestamp>.json` is committed and never overwritten. It holds:

- the predictions header and the test-set hash;
- the summary, the per-field and the per-category tables;
- `mismatchCount`, and every row that isn't a verbatim exact match (gold, raw output, parsed prediction or parse
  error), for error analysis. For `synthetic-*` the list is left out of the committed file, because it is large and
  can be regenerated. It goes into a full copy under `ml-data/eval-results/` (gitignored), named in `mismatchesFile`.

Predictions files live in `ml-data/predictions/`, which is gitignored and can be regenerated.

## Model runs (Python)

A model gets the app's own prompt (`src/assistant/prompt.ts`): the system message, worked examples as chat
turns, then the message with the names found in it. `npm run ml:prompts` exports it for both test sets to
`ml-data/prompts/<testSet>.jsonl` (gitignored):

```json
{"prompts":1,"promptVersion":"prompt-v1","testSet":"real","testSetSha256":"…","snapshot":{"id":"set18-2026-11-14","set":18,"fetchedAt":"2026-11-05","snapshotSha256":"…"},"chatTemplate":"llama-3_1","createdAt":"…","git":{…},"preamble":[{"role":"system","content":"…"},{"role":"user","content":"…"},{"role":"assistant","content":"…"}]}
{"id":"r0001","user":"Names in the message:\n\"ahri\" = Ahri (unit)\nMessage: …"}
```

`snapshot` (from 2026-12-22) names the archive the candidate names came from. The messages for a row are `preamble` plus `{"role":"user","content":user}`. `scripts/ml/eval/predict_hf.py`
renders them with WebLLM's `llama-3_1` conv_template (fetched from `mlc-ai/Llama-3.2-1B-Instruct-q4f16_1-MLC`),
decodes greedily, and writes a predictions file with the prompts file's test-set hash and git commit. It refuses
prompts longer than WebLLM's 4k context minus `--max-new-tokens`. Export after committing, so the header's
commit is clean.

### Colab cells

Runtime → Change runtime type → T4 GPU. Your Hugging Face token needs access to
`meta-llama/Llama-3.2-1B-Instruct` (accept the license on its model page first).

```python
# 1. Dependencies (Colab already has torch)
!pip -q install -U transformers accelerate huggingface_hub
!nvidia-smi --query-gpu=name,memory.total --format=csv
```

```python
# 2. Hugging Face login (paste a read token)
from huggingface_hub import login
login()
```

```python
# 3. Upload scripts/ml/eval/predict_hf.py, ml-data/prompts/real.jsonl and ml-data/prompts/synthetic-v1.jsonl
import os, shutil
from google.colab import files
uploaded = files.upload()
os.makedirs("prompts", exist_ok=True)
for name in uploaded:
    if name.endswith(".jsonl"):
        shutil.move(name, f"prompts/{name}")
!ls -la predict_hf.py prompts/
```

```python
# 4. Smoke test: 5 real prompts. Check the printed prompt ends with the assistant header and the outputs look like JSON.
!python predict_hf.py prompts/real.jsonl --limit 5
```

```python
# 5. Full run: base Llama 3.2 1B, greedy, both test sets
!python predict_hf.py prompts/real.jsonl prompts/synthetic-v1.jsonl --system llama-3.2-1b-prompted
```

```python
# 6. Download the predictions
from google.colab import files
for name in ["llama-3.2-1b-prompted.real.jsonl", "llama-3.2-1b-prompted.synthetic-v1.jsonl"]:
    files.download(f"predictions/{name}")
```

Then, locally, move both files into `ml-data/predictions/` and score them:

```
npm run ml:score -- ml-data/predictions/llama-3.2-1b-prompted.real.jsonl ml-data/predictions/llama-3.2-1b-prompted.synthetic-v1.jsonl
```

`--batch-size` (default 8, which fits a T4) sets the starting size. If a batch runs out of GPU memory, the
runner splits it in half, retries, and keeps the smaller size for the rest of the run. The sizes run are
recorded in the header's `notes`, because left-padded batches can change greedy output slightly compared
with one at a time.

## Fine-tune (step 6)

`scripts/ml/train/finetune.py` and its config `scripts/ml/train/finetune.config.json` (every setting is in the
config). Stages: `train` (LoRA), `merge`, `predict` (both test sets, through `predict_hf.py`), `convert` (MLC
`q4f16_1`, as in `experiments/export-test/`) and `upload` (Hugging Face, the repo name must start with `Llama`).

Training rows come from `npm run ml:prompts`, which also writes `ml-data/prompts/train.synthetic-v1.jsonl`: each
train example's prompt built by the app's own `buildPrompt`, with its target. Python renders it with
`predict_hf.py`'s `render()`, so training, eval and the browser see one format. The run directory
(`<work_dir>/<run_name>/`) holds the adapter with `config.json`, `data.json` (data version, hashes, val ids),
`train_log.jsonl` and `training.json`. It also holds `merged/`, `merge_check.json`, `predictions/` and `mlc-q4f16_1/`.

Before Colab: commit, then run `npm run ml:prompts`, so all three prompt headers record a clean commit.

### Colab cells (T4)

Times are estimates, not measured. Training prints a measured ETA after its first 10 steps.

```python
# 1. GPU, Drive, dependencies (~2 min). The run directory is on Drive so a reset loses nothing.
!nvidia-smi --query-gpu=name,memory.total --format=csv
# Colab's torchao (0.10) is too old for peft and breaks its import; it isn't used, so remove it (twice
# in case of a second copy) and check it's gone before going on.
!pip uninstall -y torchao
!pip uninstall -y torchao
!pip -q install -U "transformers>=4.56" peft accelerate huggingface_hub safetensors
!python -c "import importlib.util as u; assert u.find_spec('torchao') is None, 'torchao still installed: run this cell again'; import peft; print('ok: peft', peft.__version__)"
import os
from google.colab import drive
drive.mount("/content/drive")
CODE = "/content/drive/MyDrive/dao-tft/code"
os.makedirs(f"{CODE}/prompts", exist_ok=True)
%cd {CODE}
```

```python
# 2. Hugging Face login: a WRITE token with access to meta-llama/Llama-3.2-1B-Instruct
from huggingface_hub import login
login()
```

```python
# 3. Upload finetune.py, finetune.config.json, scripts/ml/eval/predict_hf.py and the three files in
#    ml-data/prompts/ (train.synthetic-v1.jsonl, real.jsonl, synthetic-v1.jsonl). Kept on Drive (~1 min).
import os, shutil
from google.colab import files
CODE = "/content/drive/MyDrive/dao-tft/code"
os.makedirs(f"{CODE}/prompts", exist_ok=True)
for name in files.upload():
    shutil.move(name, f"{CODE}/prompts/{name}" if name.endswith(".jsonl") else f"{CODE}/{name}")
%cd {CODE}
!ls -la . prompts/
```

```python
# 4. The upload repo. It must start with "Llama" (Llama 3.2 license); the script refuses other names.
#    Convert on the CPU: on the GPU, MLC segfaulted compiling its quantize kernel (docs/ml-plan.md).
import json
cfg = json.load(open("finetune.config.json"))
cfg["upload"]["hf_repo"] = "YOUR_NAME/Llama-3.2-1B-dao-tft-ft-v1-q4f16_1-MLC"
cfg["convert"] = {"device": "cpu"}
json.dump(cfg, open("finetune.config.json", "w"), indent=2)
print(cfg["upload"], cfg["convert"])
```

```python
# 5. Train (~3-4.5 h: 1,234 steps of 16 examples, ~1,800 tokens each). Checkpoints every 50 steps.
#    After a disconnect: run cells 1 and 2, then this cell; it resumes. A finished run is skipped.
!python finetune.py --stages train
```

```python
# 6. Merge, then check 16 held-out train rows (~5 min)
!python finetune.py --stages merge
```

```python
# 7. Predictions for both test sets (~0.5-1.5 h; the base model took 98 min, with longer replies).
#    A test set whose predictions file is complete is skipped on a rerun.
!python finetune.py --stages predict
```

```python
# 8. Download the predictions and the run record
from google.colab import files
RUN = "/content/drive/MyDrive/dao-tft/finetune/ft-v1"
for name in ["predictions/llama-3.2-1b-ft-v1.real.jsonl", "predictions/llama-3.2-1b-ft-v1.synthetic-v1.jsonl",
             "config.json", "data.json", "train_log.jsonl", "training.json", "merge_check.json"]:
    files.download(f"{RUN}/{name}")
```

```python
# SKIP cells 9-10. They never got MLC working on Colab (`libtvm_runtime_extra.so` missing on import, then
# other failures; docs/ml-plan.md). Convert on a Mac instead (next section); ft-v1 is already converted
# and uploaded. Kept for reference.
# 9. MLC-LLM (~3 min), in Colab's own Python. The Python 3.12 venv (export test step 3b) couldn't load
#    MLC (libtvm_runtime_extra.so missing), and a mixed install gave the same error, so this removes every
#    MLC/TVM package and installs one matching pair. CU: the highest tag at or below nvidia-smi's CUDA Version.
#    MLC breaks on Colab's NumPy 2.5, so an older NumPy goes in a side folder that only the MLC commands use
#    (PYTHONPATH); Colab's own NumPy is untouched.
CU = "cu128"
!pip list --format=freeze | grep -iE "^(mlc|tvm|apache-tvm)" | cut -d= -f1 | xargs -r pip uninstall -y
!pip install -q --pre --no-cache-dir -f https://mlc.ai/wheels mlc-llm-nightly-{CU} mlc-ai-nightly-{CU}
!pip list 2>/dev/null | grep -iE "^mlc"        # exactly two lines, same cu tag
!pip install -q --target /content/numpy_old "numpy<2.3"
!PYTHONPATH=/content/numpy_old python -c "import numpy; print('numpy for MLC:', numpy.__version__)"
!PYTHONPATH=/content/numpy_old python -m mlc_llm --help | head -3   # usage text, not a traceback
```

```python
# 10. Convert and upload (~5-10 min: convert_weight, layout check, ~700 MB upload)
!PYTHONPATH=/content/numpy_old python finetune.py --stages convert,upload
# Success ends with "all N parameters match ...'s layout", then the repo URL. Another MLC environment:
# MLC_PYTHON=/path/to/python. The fixes in cells 1, 4 and 9 come from the first Colab run (docs/ml-plan.md).
# Cells 9-10 never got MLC working on Colab: use the Mac steps below instead (they worked for ft-v1).
```

### Convert and upload on a Mac (Apple Silicon)

This path converted and uploaded ft-v1 on 2026-11-23, on macOS 26.6 arm64. Conversion took 25 s on the CPU and
the upload took about 1 min. It needs Miniforge or another conda. The environment file pins the versions that
worked, and its comments explain each pin (`docs/ml-plan.md`, experiment log).

1. **Create the environment** (`dao-tft`, ~3 min), then re-sign MLC's libraries. The macOS wheels ship with broken
   code signatures, so without this step macOS kills Python on `import tvm` (exit 137).

   ```bash
   conda env create -f scripts/ml/train/conda_env.yml
   SP=$(conda run -n dao-tft python -c "import site; print(site.getsitepackages()[0])")
   find $SP/tvm $SP/mlc_llm \( -name '*.dylib' -o -name '*.so' \) -exec codesign --force --sign - {} \;
   conda run -n dao-tft python -m mlc_llm convert_weight --help | head -3   # usage text, not a crash
   ```

   MLC's wheel index keeps only the latest nightly. If the pinned `mlc-*-nightly-cpu` builds are gone, unpin them
   and recheck that `apache-tvm-ffi==0.1.13` still converts.

2. **Download the run folder from Drive:** `MyDrive/dao-tft/finetune/<run_name>/`. You need `merged/`,
   `config.json`, `data.json` and `training.json`; leave out `checkpoint/` and any `mlc-q4f16_1/`.
   - Drive may rename `merged/model.safetensors` to `model-001.safetensors`. If it does, rename it back,
     because MLC only looks for `model.safetensors`.
   - Check the file is about 2.5 GB.

3. **Write a local config:** a copy of `finetune.config.json` with three changes:
   - `work_dir` set to the folder that holds `<run_name>/`;
   - `"convert": {"device": "cpu"}`;
   - `upload.hf_repo` set to `YOUR_HF_NAME/Llama-...`.

   These are runtime keys, so the run's frozen config still matches.

4. **Log in to Hugging Face, then convert and upload.** Use a write token with access to
   `meta-llama/Llama-3.2-1B-Instruct`: upload copies Meta's LICENSE.txt and USE_POLICY.md from there. The upload
   creates a **public** repo, because WebLLM fetches weights without auth.

   ```bash
   conda activate dao-tft
   hf auth login
   cd scripts/ml/train
   python finetune.py --config /path/to/local.config.json --stages convert   # ends "all 163 parameters match ..."
   python finetune.py --config /path/to/local.config.json --stages upload
   ```

Then, locally, move the two predictions files into `ml-data/predictions/` and score them:

```
npm run ml:score -- ml-data/predictions/llama-3.2-1b-ft-v1.real.jsonl ml-data/predictions/llama-3.2-1b-ft-v1.synthetic-v1.jsonl
```

A config change that would alter training (anything but `work_dir`, logging, `predict`, `merge`, `upload`, or a
memory trade-off at the same effective batch) is refused for an existing run: use a new `run_name`. Out of GPU
memory in training: halve `train.micro_batch_size`, double `train.grad_accum_steps` and rerun; it resumes.

## Schema-constrained decoding

`predict_hf.py --json-schema prompts/state-update.schema.json` masks every token the contract's JSON Schema
doesn't allow next, with xgrammar, the engine WebLLM's `response_format` uses. The schema comes from
`src/assistant/json-schema.ts`, and `npm run ml:prompts` writes it next to the prompts. Output is
compact, with keys in contract order, as training targets are. Everything else is the same as a free run:
- the same prompts and greedy decoding;
- raw output, so a reply cut off at `--max-new-tokens` is still invalid;
- the scorer still checks the one rule the schema can't express, a repeated name in a list.

A constrained run gets its own system name ending in `-json`; the runner refuses otherwise.

### Colab cells (T4): ft-v1 and the base model

These reuse the ft-v1 run directory and the prompts on Drive from its run, which are the exact prompts it
was trained on. Times are estimates: the free runs took 6 + 77 min (ft-v1) and 6 + 91 min (base). The
mask adds about 13 ms per batch-of-8 step on a laptop CPU.

```python
# 1. GPU, Drive, xgrammar (~2 min)
# pip may warn that Colab's preinstalled `datasets` wants huggingface-hub<2.0. Ignore it: nothing here
# imports `datasets`.
!nvidia-smi --query-gpu=name,memory.total --format=csv
!pip -q install -U "transformers>=4.56" accelerate huggingface_hub xgrammar
!python -c "import importlib.metadata as m; print('xgrammar', m.version('xgrammar'), 'transformers', m.version('transformers'))"
from google.colab import drive
drive.mount("/content/drive")
CODE = "/content/drive/MyDrive/dao-tft/code"
RUN = "/content/drive/MyDrive/dao-tft/finetune/ft-v1"
BASE = "/content/drive/MyDrive/dao-tft/base"
%cd {CODE}
```

```python
# 2. Hugging Face login: a read token with access to meta-llama/Llama-3.2-1B-Instruct (for the base model)
from huggingface_hub import login
login()
```

```python
# 3. Upload the new scripts/ml/eval/predict_hf.py and ml-data/prompts/state-update.schema.json (~1 min).
#    The prompts already on Drive stay: they're what ft-v1 trained on. Uploads land in the current folder
#    (CODE), where Colab saves a re-upload as "predict_hf (1).py" and keeps the old file, so this writes the
#    bytes under the clean name itself.
import os, re
from google.colab import files
for name, data in files.upload().items():
    clean = re.sub(r" \(\d+\)(?=\.[^.]+$)", "", name)  # Colab names a re-upload "x (1).py"
    if name != clean and os.path.exists(name):
        os.remove(name)
    dest = f"{CODE}/prompts/{clean}" if clean.endswith(".json") else f"{CODE}/{clean}"
    with open(dest, "wb") as f:
        f.write(data)
!grep -c -- "--json-schema" predict_hf.py   # must print a number above 0: the new runner
!ls -la predict_hf.py prompts/
```

```python
# 4. Smoke test (~1 min): 8 real prompts through ft-v1. Expect "Decoding: greedy, JSON-schema constrained ..."
#    and 8 of 8 parsing as JSON.
!python predict_hf.py prompts/real.jsonl --limit 8 --model {RUN}/merged --system llama-3.2-1b-ft-v1-json --json-schema prompts/state-update.schema.json --out-dir /content/smoke
```

```python
# 5. ft-v1, constrained (~6 min real, ~80 min synthetic). One test set per command, so a disconnect
#    loses at most the one in progress.
for t in ["real", "synthetic-v1"]:
    !python predict_hf.py prompts/{t}.jsonl --model {RUN}/merged --system llama-3.2-1b-ft-v1-json --json-schema prompts/state-update.schema.json --out-dir {RUN}/predictions
```

```python
# 6. Base model, constrained (~7 min real, ~95 min synthetic): the cheaper option the decision log
#    compares a fine-tune against.
for t in ["real", "synthetic-v1"]:
    !python predict_hf.py prompts/{t}.jsonl --system llama-3.2-1b-prompted-json --json-schema prompts/state-update.schema.json --out-dir {BASE}/predictions
```

```python
# 7. Download the four predictions files
from google.colab import files
for d, s in [(RUN, "llama-3.2-1b-ft-v1-json"), (BASE, "llama-3.2-1b-prompted-json")]:
    for t in ["real", "synthetic-v1"]:
        files.download(f"{d}/predictions/{s}.{t}.jsonl")
```

Then, locally, move them into `ml-data/predictions/` and score them:

```
npm run ml:score -- ml-data/predictions/llama-3.2-1b-ft-v1-json.real.jsonl ml-data/predictions/llama-3.2-1b-ft-v1-json.synthetic-v1.jsonl ml-data/predictions/llama-3.2-1b-prompted-json.real.jsonl ml-data/predictions/llama-3.2-1b-prompted-json.synthetic-v1.jsonl
```

## ft-v2: the short prompt (prompt-v2)

ft-v1 trained on prompt-v1 (~1,760 tokens). Prefilling that alone took 2.25 s per message in the browser,
which misses bar 4. ft-v2 trains on prompt-v2 instead: a one-line system message, then the same user turn
(names, then the message), about 70 tokens. Everything else matches ft-v1: same data v1, same seed, same
LoRA and optimizer settings, same effective batch of 16. So the prompt is the only change
(`scripts/ml/train/finetune.ft-v2.config.json`).

Before Colab: commit, then run `npm run ml:prompts`. That writes `ml-data/prompts/prompt-v2/` (train,
real, synthetic-v1) and `ml-data/prompts/state-update.schema.json`, with headers recording a clean commit.
The prompt-v1 files on Drive stay where they are; ft-v2's go in `prompts/prompt-v2/`.

### Colab cells (T4)

Times are estimates. ft-v2 trains on about 2.4M tokens per epoch, against ft-v1's 35.7M (6.7 h), so expect
well under an hour. Training prints a measured ETA after its first 10 steps.

```python
# 1. GPU, Drive, dependencies (~2 min). torchao: see the ft-v1 cells. xgrammar is for cell 7.
!nvidia-smi --query-gpu=name,memory.total --format=csv
!pip uninstall -y torchao
!pip uninstall -y torchao
!pip -q install -U "transformers>=4.56" peft accelerate huggingface_hub safetensors xgrammar
!python -c "import importlib.util as u; assert u.find_spec('torchao') is None, 'torchao still installed: run this cell again'; import peft, xgrammar; print('ok: peft', peft.__version__, 'xgrammar', xgrammar.__version__)"
import os
from google.colab import drive
drive.mount("/content/drive")
CODE = "/content/drive/MyDrive/dao-tft/code"
RUN = "/content/drive/MyDrive/dao-tft/finetune/ft-v2"
os.makedirs(f"{CODE}/prompts/prompt-v2", exist_ok=True)
%cd {CODE}
```

```python
# 2. Hugging Face login: a WRITE token with access to meta-llama/Llama-3.2-1B-Instruct
from huggingface_hub import login
login()
```

```python
# 3. Upload (~1 min): scripts/ml/train/finetune.py, scripts/ml/train/finetune.ft-v2.config.json,
#    scripts/ml/eval/predict_hf.py, the three files in ml-data/prompts/prompt-v2/ and
#    ml-data/prompts/state-update.schema.json. Colab names a re-upload "x (1).py" and keeps the old file, so
#    this writes each file under its clean name itself.
import os, re
from google.colab import files
for name, data in files.upload().items():
    clean = re.sub(r" \(\d+\)(?=\.[^.]+$)", "", name)
    if name != clean and os.path.exists(name):
        os.remove(name)
    dest = (f"{CODE}/prompts/prompt-v2/{clean}" if clean.endswith(".jsonl")
            else f"{CODE}/prompts/{clean}" if clean == "state-update.schema.json"
            else f"{CODE}/{clean}")
    with open(dest, "wb") as f:
        f.write(data)
!grep -c -- "--json-schema" predict_hf.py                  # above 0: the current runner
!grep -c "prompt-v2" finetune.ft-v2.config.json            # above 0
!head -c 200 prompts/prompt-v2/real.jsonl; echo            # "promptVersion":"prompt-v2"
!ls -la . prompts/ prompts/prompt-v2/
```

```python
# 4. Train (estimated under an hour: 1,234 steps of 16 examples, ~120 tokens each). Checkpoints every 50
#    steps. After a disconnect: run cells 1 and 2, then this cell; it resumes. A finished run is skipped.
!python finetune.py --config finetune.ft-v2.config.json --stages train
```

```python
# 5. Merge, then check 16 held-out train rows (~5 min)
!python finetune.py --config finetune.ft-v2.config.json --stages merge
```

```python
# 6. Free predictions for both test sets (minutes: prompts are ~25x shorter than ft-v1's)
!python finetune.py --config finetune.ft-v2.config.json --stages predict
```

```python
# 7. Constrained predictions for both test sets (the form the app will use)
for t in ["real", "synthetic-v1"]:
    !python predict_hf.py prompts/prompt-v2/{t}.jsonl --model {RUN}/merged --system llama-3.2-1b-ft-v2-json --json-schema prompts/state-update.schema.json --batch-size 32 --out-dir {RUN}/predictions
```

```python
# 8. Download the predictions and the run record
from google.colab import files
for name in [*(f"predictions/llama-3.2-1b-ft-v2{j}.{t}.jsonl" for j in ["", "-json"] for t in ["real", "synthetic-v1"]),
             "config.json", "data.json", "train_log.jsonl", "training.json", "merge_check.json"]:
    files.download(f"{RUN}/{name}")
```

Then, locally, move the four predictions files into `ml-data/predictions/` and score them:

```
npm run ml:score -- ml-data/predictions/llama-3.2-1b-ft-v2.real.jsonl ml-data/predictions/llama-3.2-1b-ft-v2.synthetic-v1.jsonl ml-data/predictions/llama-3.2-1b-ft-v2-json.real.jsonl ml-data/predictions/llama-3.2-1b-ft-v2-json.synthetic-v1.jsonl
```

### Convert, upload and the browser check

1. **Convert and upload on the Mac**, as in "Convert and upload on a Mac (Apple Silicon)" above. Download
   `MyDrive/dao-tft/finetune/ft-v2/`, and base the local config on `finetune.ft-v2.config.json`, changing only
   `work_dir`. Its `upload.hf_repo` is already `edhu8045/Llama-3.2-1B-dao-tft-ft-v2-q4f16_1-MLC`, and
   `convert.device` is already `cpu`.
2. **Run the browser eval** (`experiments/browser-eval/README.md`) with:
   - weights repo `https://huggingface.co/edhu8045/Llama-3.2-1B-dao-tft-ft-v2-q4f16_1-MLC`;
   - system name `llama-3.2-1b-ft-v2-webllm-json`;
   - prompts file `ml-data/prompts/prompt-v2/real.jsonl`.

   This measures bar 4 for ft-v2.

## ft-v3: data v2

ft-v3 trains on data v2 (`npm run ml:data`): much wider train phrasings, the coverage gaps listed before
any result (gold and HP changes, new game, undo of the last entry, out-of-range values, "I'm at N", vague
amounts, counts on units) and the contract audit (item sources, slamming onto a unit, reforges, partial
boards, more questions and plans). Everything else matches ft-v2: prompt-v2, seed, LoRA, optimizer, epoch,
schedule and batch, so ft-v2 vs ft-v3 measures the data
(`scripts/ml/train/finetune.ft-v3.config.json`).

**Data v3** (Set 19, galaxies; player's call 2026-12-23, replacing data v2). One addition: every 250 steps the run scores greedy exact match on 256 rows of data v3's **val** split,
whose phrasings neither training nor the test set uses, and saves that step's adapter under
`evals/step-N/`. At the end the best-scoring step becomes the run's adapter (a tie goes to the later
step). The log prints each score; `training.json` records them and the chosen step.

It is scored on four test sets: the Set 19 ones, `synthetic-v2` and `real-2` (batch 2), which match its
training data, and the Set 18 ones, `synthetic-v1` and `real`, which compare directly with ft-v1 and
ft-v2. The model copies names rather than knowing them, so a Set 18 message is still a fair test.

**Confirm batch 2 first.** The export writes `real-2.jsonl` with confirmed rows only, and skips it while
none are, so cell 6 would stop on the missing file. (Train rows matching any batch-2 text, draft or
confirmed, are left out either way.)

Before Colab: confirm batch 2, commit, then run `npm run ml:prompts`. Besides the four test sets it writes
`ml-data/prompts/prompt-v2/train.synthetic-v3.jsonl` (19,992 rows: 8 match a real test message and
are left out) and `val.synthetic-v3.jsonl` (1,000). Data v2's `train.synthetic-v2.jsonl` is left as
it was.

### Colab cells (T4)

Times are estimates, from ft-v2: the same number of steps and similar prompt lengths, plus about a minute
for each of the 5 val scorings.

```python
# 1. GPU, Drive, dependencies (~2 min). torchao: see the ft-v1 cells. xgrammar is for cell 7.
!nvidia-smi --query-gpu=name,memory.total --format=csv
!pip uninstall -y torchao
!pip uninstall -y torchao
!pip -q install -U "transformers>=4.56" peft accelerate huggingface_hub safetensors xgrammar
!python -c "import importlib.util as u; assert u.find_spec('torchao') is None, 'torchao still installed: run this cell again'; import peft, xgrammar; print('ok: peft', peft.__version__, 'xgrammar', xgrammar.__version__)"
import os
from google.colab import drive
drive.mount("/content/drive")
CODE = "/content/drive/MyDrive/dao-tft/code"
RUN = "/content/drive/MyDrive/dao-tft/finetune/ft-v3"
os.makedirs(f"{CODE}/prompts/prompt-v2", exist_ok=True)
%cd {CODE}
```

```python
# 2. Hugging Face login: a WRITE token with access to meta-llama/Llama-3.2-1B-Instruct
from huggingface_hub import login
login()
```

```python
# 3. Upload (~1 min): scripts/ml/train/finetune.py (changed: val tracking), scripts/ml/train/finetune.ft-v3.config.json,
#    scripts/ml/eval/predict_hf.py, and from ml-data/prompts/prompt-v2/: train.synthetic-v3.jsonl,
#    val.synthetic-v3.jsonl, real.jsonl, synthetic-v1.jsonl, real-2.jsonl, synthetic-v2.jsonl. The schema file on Drive is unchanged
#    (sha256 2cf204564321); upload ml-data/prompts/state-update.schema.json again only if it's missing.
import os, re
from google.colab import files
for name, data in files.upload().items():
    clean = re.sub(r" \(\d+\)(?=\.[^.]+$)", "", name)
    if name != clean and os.path.exists(name):
        os.remove(name)
    dest = (f"{CODE}/prompts/prompt-v2/{clean}" if clean.endswith(".jsonl")
            else f"{CODE}/prompts/{clean}" if clean == "state-update.schema.json"
            else f"{CODE}/{clean}")
    with open(dest, "wb") as f:
        f.write(data)
!grep -c "val_exact" finetune.py                           # above 0: the new trainer
!grep -c "synthetic-v3" finetune.ft-v3.config.json         # above 0
!head -c 160 prompts/prompt-v2/val.synthetic-v3.jsonl; echo # "split":"val"
!ls -la . prompts/ prompts/prompt-v2/
```

```python
# 4. Train (estimated under an hour: 1,250 steps of 16 examples). Checkpoints every 50 steps; a val-pool
#    score every 250. After a disconnect: run cells 1 and 2, then this cell; it resumes. A finished run is skipped.
!python finetune.py --config finetune.ft-v3.config.json --stages train
```

```python
# 5. Merge the chosen step's adapter, then check 16 held-out train rows (~5 min)
!python finetune.py --config finetune.ft-v3.config.json --stages merge
```

```python
# 6. Free predictions for the four test sets
!python finetune.py --config finetune.ft-v3.config.json --stages predict
```

```python
# 7. Constrained predictions for the four test sets (the form the app will use)
for t in ["real", "synthetic-v1", "real-2", "synthetic-v2"]:
    !python predict_hf.py prompts/prompt-v2/{t}.jsonl --model {RUN}/merged --system llama-3.2-1b-ft-v3-json --json-schema prompts/state-update.schema.json --batch-size 32 --out-dir {RUN}/predictions
```

```python
# 8. Download the predictions and the run record
from google.colab import files
for name in [*(f"predictions/llama-3.2-1b-ft-v3{j}.{t}.jsonl" for j in ["", "-json"] for t in ["real", "synthetic-v1", "real-2", "synthetic-v2"]),
             "config.json", "data.json", "train_log.jsonl", "training.json", "merge_check.json"]:
    files.download(f"{RUN}/{name}")
```

Then, locally, move the eight predictions files into `ml-data/predictions/` and score them:

```
npm run ml:score -- ml-data/predictions/llama-3.2-1b-ft-v3{,-json}.{real,synthetic-v1,real-2,synthetic-v2}.jsonl
```

ft-v2 can be
scored on `real-2` and `synthetic-v2` the same way, from its merged model on Drive, for a fair before and
after on Set 19.

### Convert, upload and the browser check

As for ft-v2, with `ft-v3` everywhere. Drive's download may put `merged/model.safetensors` one level up
as `model-001.safetensors`; move it back into `merged/` and rename it (`docs/ml-plan.md`, 2026-12-20).
Base the Mac config on `finetune.ft-v3.config.json`, changing only `work_dir`. The browser eval uses
weights `https://huggingface.co/edhu8045/Llama-3.2-1B-dao-tft-ft-v3-q4f16_1-MLC`, system
`llama-3.2-1b-ft-v3-webllm-json` and `ml-data/prompts/prompt-v2/real.jsonl`.

## Baselines

The quick-bar parser (`src/engine/quick.ts`'s `parseQuick`), read as a contract label by rules 22–25:

- **`quickbar`** is primary and app-faithful: any word the quick bar can't read gives `{}`, because the app
  applies nothing when a chip is red.
- **`quickbar-lenient`** drops those words and keeps the rest.

Neither predicts `set`, `clear`, `newGame`, `goldChange`, `hpChange` or `at`. Both read `jinx 2` as gold 2,
as the quick bar does. Neither has game state, so state checks like a full board are skipped.

## The app path (step 7 Phase 3)

What players get is the router plus the model, not the model alone (`docs/ml-plan.md`, decision log
2026-12-23). Per message: a command-only line goes to the quick bar (`src/assistant/route.ts`), a reply
over the widget's 3 s limit or one that isn't a valid update falls back to the quick bar, and otherwise
the model's reply counts. The quick bar's part is read as `quickbar` reads it. Shared code:
`scripts/ml/eval/routed.ts`. Such systems end in `-routed`.

**From a recorded run** (no per-message times, so no timeout):

```bash
npm run ml:route -- ml-data/predictions/llama-3.2-1b-ft-v3-json.real-2.jsonl
npm run ml:score -- ml-data/predictions/llama-3.2-1b-ft-v3-json-routed.real-2.jsonl
```

**In the browser, through the app** (`/dev/eval`): the app's bundled worker, pinned model and prebuilt
grammar, one message at a time, with the timeout applied from measured times.

1. `npm run ml:prompts` if `ml-data/prompts/prompt-v2/` is missing or stale.
2. `ASSISTANT_DEV_PAGE=1 npm run build && npm start`, then open `http://localhost:3000/dev/eval` in desktop
   Chrome (close GPU-heavy apps; keep the laptop plugged in).
3. Choose `ml-data/prompts/prompt-v2/real-2.jsonl` (then `real.jsonl`). The page reports on how many rows
   the app's own prompt equals the export: all of them for a set pinned to the app's data (real-2 today);
   `real` is Set 18, so its export's names are sent and the count is expected to be low.
4. Run, download both files (model-only `llama-3.2-1b-ft-v3-app-json` and routed
   `llama-3.2-1b-ft-v3-app-json-routed`), move them to `ml-data/predictions/` and score both.
