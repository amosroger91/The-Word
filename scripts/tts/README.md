# Recorded narration pipeline (offline, not shipped)

Renders Bible chapters with the two cloned narrators and packs them as static
files the web app plays (`apps/web/src/recordedSpeech.ts`). Nothing here runs
in the app or on a server. See `NOTICE.md` at the repo root for licenses.

Voices per language:

| Language | Translation | Stage 1 | Stage 2 |
|---|---|---|---|
| en | kjv | Qwen3-TTS 1.7B, in-context clone of the English reference | none |
| es / fr / zh | rv1909 / lsg / cuv | Qwen3-TTS 1.7B, x-vector-only clone, native language | Seed-VC v1 to the narrator reference |
| vi | vie1934 | Piper vi_VN-vais1000-medium | Seed-VC v1 to the narrator reference |

## Setup

```
python -m venv .venv && . .venv/bin/activate
pip install -r scripts/tts/requirements.txt      # Seed-VC is cloned separately (GPL-3.0)
export TTS_MODELS=/path/to/models                # qwen3tts-1.7b-base.q8.tmod, piper/vi_VN-vais1000-medium.onnx
export SEED_VC_DIR=/path/to/seed-vc
export TTS_REFS=/path/to/private-refs            # voices.json + reference wavs; never commit these
export TTS_OUT=/path/to/tts-out
```

`TTS_REFS/voices.json` follows `voices.example.json`.

## Steps

- `normalize.py` (R2): spoken form of each verse (digits to words, CUV brackets removed, spoken chapter intros).
- `render.py` (R3): one WAV per verse (`0` = chapter intro) plus a JSON sidecar with the seed and engine.
- `qa.py` (R4): Whisper medium (float32, temperature 0). A verse passes when CER is at most 0.10 (en/es/fr) or 0.15 (zh/vi), the detected language is right with p ≥ 0.85, and speaker similarity to the narrator is ≥ 0.80. Intros and very short lines are gated on CER ≤ 0.34 only.
- `run_chapter.py`: render, QA, re-render failures with new seeds, pack. Resumable. `--verses 0,1,16` renders a subset.
- `pack.py` (R5): concatenates QA-passed verses into `packed/<tr>/<voice>/<book>/<ch:03d>.opus` (Opus 24 kb/s mono) plus a `.json` index with each verse's `[start, end]` seconds, the intro span, missing verses and the sha256.
- `manifest.py` (R7): `packed/manifest.json` listing every chapter and file hash.
- `upload_dryrun.py` (R7): verifies hashes and prints the `hf upload-large-folder` command for `amosroger91/the-word-audio`. It uploads only with `--yes` and `HF_TOKEN` set.

## Serving

The app looks for audio at `VITE_RECORDED_AUDIO_BASE` (for the dataset:
`https://huggingface.co/datasets/amosroger91/the-word-audio/resolve/main/`), then
at its own `audio/` folder. Hugging Face resolve URLs send CORS headers;
GitHub release assets do not, so they cannot be used as a host. Chapters
without a recording are read live (Kokoro for en/es/fr, the browser voice for zh/vi).

Seed-VC conversion is slow on CPU (real-time factor about 8–10 at 25 steps).
The full Bible needs a GPU.
