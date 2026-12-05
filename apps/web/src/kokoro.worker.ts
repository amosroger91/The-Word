/// <reference lib="webworker" />
import { env } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';
import ESpeakNG from 'espeak-ng';
import espeakWasmUrl from 'espeak-ng/dist/espeak-ng.wasm?url';
import { encodeWav } from './recordedSpeech';
import { chinesePhonemes } from './zhPhonemes';

export const KOKORO_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';

// kokoro-js only phonemizes English (its eSpeak build has no other languages).
// Spanish and French go through a full eSpeak NG build, loaded only for them;
// Chinese goes through pinyin (zhPhonemes). The phonemes are fed to the model.
const ESPEAK: Record<string, string> = { e: 'es', f: 'fr-fr' };
const MAX_CHUNK = 300;
// A Chinese character is several phonemes, so chunks stay well under Kokoro's 510-token limit.
const MAX_CHUNK_ZH = 80;

env.allowLocalModels = false;
env.useBrowserCache = true;
if (env.backends?.onnx?.wasm) env.backends.onnx.wasm.numThreads = 1;

let tts: Promise<KokoroTTS> | null = null;
let espeakModule: Promise<WebAssembly.Module> | null = null;

// eSpeak's CLI runs once per instance; the compiled module is reused so each
// run only instantiates it.
async function espeak(text: string, language: string) {
  espeakModule ??= WebAssembly.compileStreaming(fetch(espeakWasmUrl));
  const compiled = await espeakModule;
  const instance = await ESpeakNG({
    arguments: ['--phonout', 'out', '-q', '--ipa', '-v', language, text],
    instantiateWasm: (imports: WebAssembly.Imports, done: (instance: WebAssembly.Instance) => void) => {
      void WebAssembly.instantiate(compiled, imports).then(done);
      return {};
    },
  });
  return (instance.FS.readFile('out', { encoding: 'utf8' }) as string).split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join(' ');
}

// eSpeak drops punctuation; Kokoro uses it for pauses, so it is put back between clauses.
async function phonemizeWithPunctuation(text: string, language: string) {
  const parts = text.split(/([.,;:!?¡¿«»"“”—()]+)/);
  let out = '';
  for (const part of parts) {
    if (!part.trim()) continue;
    if (/^[.,;:!?¡¿«»"“”—()]+$/.test(part)) out += part.replace(/[«»"“”()]/g, '').replace('—', ',').replace(/[¡¿]/g, '') + ' ';
    else out += `${await espeak(part.trim(), language)} `;
  }
  return out.replace(/\s+([.,;:!?])/g, '$1').trim();
}

function load(base: string) {
  if (env.backends?.onnx?.wasm) env.backends.onnx.wasm.wasmPaths = new URL(`${base}ort/`, self.location.origin).href;
  tts ??= KokoroTTS.from_pretrained(KOKORO_MODEL, { dtype: 'q8', device: 'wasm' });
  return tts;
}

export function splitText(text: string, max = MAX_CHUNK) {
  const sentences = text.match(/[^.!?;:。！？；]+[.!?;:。！？；]*\s*/g) ?? [text];
  const chunks: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    if (current && (current + sentence).length > max) { chunks.push(current.trim()); current = ''; }
    if (sentence.length <= max) { current += sentence; continue; }
    for (const part of sentence.split(/(?<=[,，、])\s*/)) {
      if (current && (current + part).length > max) { chunks.push(current.trim()); current = ''; }
      current += `${part} `;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.filter(Boolean);
}

async function speakChunk(model: KokoroTTS, text: string, voice: string) {
  const language = ESPEAK[voice[0]];
  const chinese = voice[0] === 'z';
  if (!language && !chinese) return (await model.generate(text, { voice: voice as never })).audio as Float32Array;
  const phonemes = chinese ? chinesePhonemes(text) : await phonemizeWithPunctuation(text, language);
  const { input_ids } = model.tokenizer(phonemes, { truncation: true });
  return (await model.generate_from_ids(input_ids, { voice: voice as never })).audio as Float32Array;
}

self.onmessage = async ({ data }: MessageEvent<{ text: string; voice: string; base: string }>) => {
  try {
    const model = await load(data.base);
    const parts: Float32Array[] = [];
    for (const chunk of splitText(data.text, data.voice[0] === 'z' ? MAX_CHUNK_ZH : MAX_CHUNK)) parts.push(await speakChunk(model, chunk, data.voice));
    const samples = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const part of parts) { samples.set(part, at); at += part.length; }
    if (!samples.length) throw new Error('Kokoro returned no audio.');
    const wav = encodeWav(samples, 24000);
    self.postMessage({ file: new Blob([wav.buffer as ArrayBuffer], { type: 'audio/wav' }) });
  } catch (error) {
    tts = null;
    self.postMessage({ error: error instanceof Error ? error.message : 'Voice generation failed.' });
  }
};
