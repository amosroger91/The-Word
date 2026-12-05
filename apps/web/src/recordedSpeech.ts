// Recorded narration: plays pre-rendered chapter audio (one Ogg Opus file plus a
// verse timing index per chapter) instead of synthesising the text on the device.
// Everything is static files; there is no server. Chapters are fetched once,
// kept in the Cache API, decoded, and each verse is cut out of the decoded
// chapter as a small WAV so the existing playback path (pause/resume, rate,
// watchdog) plays it like any other verse.
//
// Layout under each base URL (see scripts/tts/manifest.py):
//   manifest.json
//   <translation>/<male|female>/<book>/<chapter:000>.opus
//   <translation>/<male|female>/<book>/<chapter:000>.json

export type RecordedGender = 'male' | 'female';

export interface RecordedRef {
  translationId: string;
  bookId: number;
  chapter: number;
  verse: number;
  announce?: 'chapter' | 'verse' | 'selection';
}

export interface ChapterIndex {
  version: number;
  duration: number;
  intro: [number, number] | null;
  verses: Record<string, [number, number]>;
  missing?: number[];
  sha256?: string;
}

export interface RecordedManifest {
  version: number;
  chapters: Record<string, Record<string, number[]>>;
}

export interface DecodedAudio {
  sampleRate: number;
  samples: Float32Array;
}

export interface RecordedDeps {
  // Base URLs tried in order, each ending in '/'. The first whose manifest lists a chapter serves it.
  bases: string[];
  fetch: (url: string) => Promise<Response>;
  decode: (data: ArrayBuffer) => Promise<DecodedAudio>;
  // Optional persistent cache (the Cache API in browsers).
  cache?: () => Promise<{ match(url: string): Promise<Response | undefined>; put(url: string, response: Response): Promise<void> } | null>;
  // Decoded chapters kept in memory (current + prefetched next).
  keepChapters?: number;
}

export const RECORDED_CACHE = 'the-word-audio-v1';
// Prefetch the next chapter once this many verses (or fewer) remain.
export const PREFETCH_WHEN_REMAINING = 3;

export function chapterKey(translationId: string, gender: RecordedGender, bookId: number, chapter: number) {
  return `${translationId}/${gender}/${bookId}/${String(chapter).padStart(3, '0')}`;
}

export function hasChapter(manifest: RecordedManifest | null, translationId: string, gender: RecordedGender, bookId: number, chapter: number) {
  return Boolean(manifest?.chapters?.[`${translationId}/${gender}`]?.[String(bookId)]?.includes(chapter));
}

// The span to play for a verse, in seconds. A chapter announcement plays the
// intro clip too (it sits directly before verse 1). Verse and selection
// announcements have no recording, so only the verse itself is played.
export function verseWindow(index: ChapterIndex, verse: number, announce?: RecordedRef['announce']): [number, number] | null {
  const span = index.verses[String(verse)];
  if (!span) return null;
  if (announce === 'chapter' && index.intro) return [index.intro[0], span[1]];
  return [span[0], span[1]];
}

// 16-bit PCM mono WAV. Small enough for a verse (about 48 kB per second at 24 kHz).
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return bytes;
}

export function sliceWindow(audio: DecodedAudio, [start, end]: [number, number]) {
  const from = Math.max(0, Math.floor(start * audio.sampleRate));
  const to = Math.min(audio.samples.length, Math.ceil(end * audio.sampleRate));
  return audio.samples.subarray(from, Math.max(from, to));
}

interface LoadedChapter { index: ChapterIndex; audio: DecodedAudio }

export function createRecordedSynthesizer(deps: RecordedDeps) {
  const keep = deps.keepChapters ?? 2;
  let manifests: Promise<Array<RecordedManifest | null>> | null = null;
  const chapters = new Map<string, Promise<LoadedChapter | null>>();

  async function cachedFetch(url: string): Promise<Response | null> {
    const store = await deps.cache?.().catch(() => null);
    const hit = await store?.match(url).catch(() => undefined);
    if (hit) return hit;
    const response = await deps.fetch(url);
    if (!response.ok) return null;
    if (store) await store.put(url, response.clone()).catch(() => {});
    return response;
  }

  function loadManifests() {
    // Manifests are small and change when new chapters are published, so they skip the cache.
    manifests ??= Promise.all(deps.bases.map(async (base) => {
      try {
        const response = await deps.fetch(`${base}manifest.json`);
        return response.ok ? (await response.json()) as RecordedManifest : null;
      } catch {
        return null;
      }
    }));
    return manifests;
  }

  async function baseFor(ref: RecordedRef, gender: RecordedGender) {
    const all = await loadManifests();
    const at = all.findIndex((m) => hasChapter(m, ref.translationId, gender, ref.bookId, ref.chapter));
    return at < 0 ? null : deps.bases[at];
  }

  function remember(key: string, loaded: Promise<LoadedChapter | null>) {
    chapters.delete(key);
    chapters.set(key, loaded);
    while (chapters.size > keep) chapters.delete(chapters.keys().next().value as string);
  }

  function loadChapter(ref: RecordedRef, gender: RecordedGender): Promise<LoadedChapter | null> {
    const key = chapterKey(ref.translationId, gender, ref.bookId, ref.chapter);
    const existing = chapters.get(key);
    if (existing) { remember(key, existing); return existing; }
    const loading = (async () => {
      const base = await baseFor(ref, gender);
      if (!base) return null;
      const [indexResponse, audioResponse] = await Promise.all([cachedFetch(`${base}${key}.json`), cachedFetch(`${base}${key}.opus`)]);
      if (!indexResponse || !audioResponse) return null;
      const index = (await indexResponse.json()) as ChapterIndex;
      const audio = await deps.decode(await audioResponse.arrayBuffer());
      return { index, audio };
    })().catch(() => null);
    remember(key, loading);
    // A failed load is not cached, so a later attempt (e.g. back online) retries.
    void loading.then((loaded) => { if (!loaded && chapters.get(key) === loading) chapters.delete(key); });
    return loading;
  }

  function prefetchNext(ref: RecordedRef, gender: RecordedGender, index: ChapterIndex) {
    const remaining = Object.keys(index.verses).map(Number).filter((v) => v > ref.verse).length;
    if (remaining > PREFETCH_WHEN_REMAINING) return;
    const next = { ...ref, chapter: ref.chapter + 1, verse: 1, announce: undefined };
    void loadManifests().then((all) => {
      if (all.some((m) => hasChapter(m, next.translationId, gender, next.bookId, next.chapter))) void loadChapter(next, gender);
    });
  }

  return {
    // Resolves to a WAV blob for the verse, or null when there is no recording
    // for it (no manifest entry, missing verse, offline, or undecodable audio).
    async synthesize(ref: RecordedRef, gender: RecordedGender, isCurrent: () => boolean = () => true): Promise<Blob | null> {
      const loaded = await loadChapter(ref, gender);
      if (!loaded || !isCurrent()) return null;
      const span = verseWindow(loaded.index, ref.verse, ref.announce);
      if (!span) return null;
      prefetchNext(ref, gender, loaded.index);
      const wav = encodeWav(sliceWindow(loaded.audio, span), loaded.audio.sampleRate);
      return new Blob([wav.buffer as ArrayBuffer], { type: 'audio/wav' });
    },
    // True when the chapter's recording loads but leaves this verse out (it failed QA).
    async missingVerse(ref: RecordedRef, gender: RecordedGender) {
      const loaded = await loadChapter(ref, gender);
      return Boolean(loaded) && !verseWindow(loaded!.index, ref.verse, ref.announce);
    },
    // True when some base lists the chapter.
    async has(ref: RecordedRef, gender: RecordedGender) {
      return Boolean(await baseFor(ref, gender));
    },
    prewarm() { return loadManifests().then((all) => all.some(Boolean)); },
    // Forget decoded chapters (the Cache API copy stays for offline use).
    clear() { chapters.clear(); manifests = null; },
  };
}

// Browser wiring: Cache API, fetch with CORS, and decoding via an OfflineAudioContext at 24 kHz.
export function browserRecordedDeps(bases: string[]): RecordedDeps {
  return {
    bases,
    fetch: (url) => fetch(url, { mode: 'cors', credentials: 'omit' }),
    cache: async () => (typeof caches === 'undefined' ? null : caches.open(RECORDED_CACHE)),
    decode: async (data) => {
      const Ctx = (globalThis as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext;
      if (!Ctx) throw new Error('Audio decoding is not available.');
      const buffer = await new Ctx(1, 1, 24000).decodeAudioData(data);
      return { sampleRate: buffer.sampleRate, samples: buffer.getChannelData(0) };
    },
  };
}

// Where recorded audio is looked for. VITE_RECORDED_AUDIO_BASE points at the
// published static dataset (e.g. https://huggingface.co/datasets/amosroger91/the-word-audio/resolve/main/);
// the app's own audio/ folder (bundled fixtures) is always tried after it.
export const PUBLISHED_AUDIO_BASE = 'https://huggingface.co/datasets/amosroger91/the-word-audio/resolve/main/';

export function recordedBases(env: { VITE_RECORDED_AUDIO_BASE?: string; BASE_URL?: string }, origin: string) {
  const withSlash = (url: string) => (url.endsWith('/') ? url : `${url}/`);
  const bases: string[] = [];
  const configured = env.VITE_RECORDED_AUDIO_BASE?.trim();
  if (configured && configured !== 'none') bases.push(withSlash(configured));
  bases.push(withSlash(new URL(`${env.BASE_URL ?? '/'}audio/`, origin).href));
  return bases;
}

export function createBrowserRecordedSynthesizer() {
  return createRecordedSynthesizer(browserRecordedDeps(recordedBases(import.meta.env, window.location.href)));
}
