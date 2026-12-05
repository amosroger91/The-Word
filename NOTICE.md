# Third-party notices: recorded narration

The recorded "Male narrator" / "Female narrator" voices (and their localized
names) play pre-rendered audio. The audio is produced offline by
`scripts/tts/` and published as static files: bundled fixtures under
`apps/web/public/audio/`, and later the Hugging Face dataset
`amosroger91/the-word-audio`. None of the tools below run in the app or on
any server; the app only downloads and plays Ogg Opus files.

| Component | Use | License |
|---|---|---|
| Qwen3-TTS 1.7B Base (Qwen team, Alibaba) | Speech synthesis and voice cloning (offline render) | Apache-2.0 |
| vox-tts (Qwen3-TTS runtime) | Runs Qwen3-TTS on CPU (offline render) | Apache-2.0 |
| Seed-VC v1 (Plachtaa) | Voice conversion to the narrator's timbre for es/fr/zh/vi (offline render only; not distributed with the app) | GPL-3.0 |
| BigVGAN (NVIDIA), used inside Seed-VC | Vocoder (offline render) | MIT |
| CAM++ speaker encoder (3D-Speaker / ModelScope), used inside Seed-VC | Speaker embedding (offline render) | Apache-2.0 |
| OpenAI Whisper (via faster-whisper / Seed-VC) | Speech recognition for QA, and content features inside Seed-VC (offline) | MIT |
| Piper voice vi_VN-vais1000-medium | Vietnamese base speech before conversion (offline render) | CC-BY-4.0 (VAIS-1000 dataset) |
| Resemblyzer | Speaker-similarity QA (offline) | Apache-2.0 |

Bible texts are the public-domain translations already used by the app
(KJV, Reina-Valera 1909, Louis Segond 1910, Chinese Union Version, Vietnamese 1934).

Attribution for CC-BY-4.0: Vietnamese narration is derived from the Piper
voice "vi_VN-vais1000-medium", trained on the VAIS-1000 corpus.

# Third-party notices: live narration

Verses without a recording are read live in the browser.

| Component | Use | License |
|---|---|---|
| Kokoro-82M v1.0 (hexgrad), ONNX build `onnx-community/Kokoro-82M-v1.0-ONNX` | English, Spanish and French speech, downloaded on first use | Apache-2.0 |
| kokoro-js (Xenova) | Runs Kokoro in the browser | Apache-2.0 |
| phonemizer (npm), bundling an English-only eSpeak NG | English text to phonemes inside kokoro-js | Apache-2.0 wrapper; eSpeak NG is GPL-3.0 |
| espeak-ng (npm), full eSpeak NG compiled to WebAssembly | Spanish and French text to phonemes for Kokoro, downloaded on first use | GPL-3.0-or-later |
| Transformers.js / ONNX Runtime Web | Model runtime | Apache-2.0 / MIT |

Chinese and Vietnamese are read by the browser's own speech engine; nothing is shipped for them.

<!--
  CONSENT OUTSTANDING: the two reference speakers whose voices the narrators
  are cloned from have not yet given documented consent for this use. Do not
  publish the full-Bible dataset until written consent from both speakers is
  on file. (Speakers are intentionally not named or identified here.)
-->
