import type { Language } from './i18n';

// A synchronous key/value view of persisted preferences. React Native hydrates an in-memory
// cache from AsyncStorage before mount (see createMemoryStore) so both platforms can read
// preferences during the first render.
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export interface SpeakOptions {
  voice: string;
  rate: number;
  volume: number;
  language: Language;
}

// Which verse a chunk of narration is, so a platform can play pre-recorded audio for it
// instead of synthesising the text. 'announce' says what the chunk's text starts with.
export interface SpeechRef {
  translationId: string;
  bookId: number;
  chapter: number;
  verse: number;
  announce?: 'chapter' | 'verse' | 'selection';
}

export function speechRef(translationId: string, ref: { bookId: number; chapter: number; verse: number }, announce?: SpeechRef['announce']): SpeechRef {
  return announce
    ? { translationId, bookId: ref.bookId, chapter: ref.chapter, verse: ref.verse, announce }
    : { translationId, bookId: ref.bookId, chapter: ref.chapter, verse: ref.verse };
}

export interface SpeechAdapter {
  // Resolves when the chunk finished playing, or 'stopped' when it was interrupted.
  // ref is optional: adapters that only synthesise text ignore it.
  speak(text: string, options: SpeakOptions, ref?: SpeechRef): Promise<'ended' | 'stopped'>;
  // Returns false when the platform cannot truly pause; the queue then restarts the current verse on resume.
  pause(): boolean;
  resume(): boolean;
  // preserveUnlock: a silent gesture play() is already running. Do not pause()
  // it — Chrome Android rejects that play, and a later verse is outside the click.
  stop(options?: { preserveUnlock?: boolean }): void;
  setRate(rate: number): void;
  setVolume(volume: number): void;
  // Optional: warm the engine and fetch the given voice ahead of time so the
  // first speak() has no download/init delay. No audio is played.
  prewarm?(voice: string): void;
  // Optional: call from a user-gesture handler (e.g. Join) so later playback
  // is allowed without a second tap. No-op on platforms with no autoplay gate.
  unlock?(): void;
  dispose(): void;
}

export interface ClipboardAdapter {
  write(text: string): void | Promise<void>;
}

export interface VoiceOption {
  id: string;
  name: string;
  locale: string;
  // The stock voice, shown under a translated name rather than its model id.
  isDefault?: boolean;
}

export interface Platform {
  storage: KeyValueStore;
  speech: SpeechAdapter;
  clipboard: ClipboardAdapter;
  // Native lists the system voices; the web falls back to the bundled Piper catalogue.
  voices?: (language: Language) => VoiceOption[];
  // BCP-47 tags in the system preference order. Absent means English.
  locales?: readonly string[];
  // Current system appearance. Absent means the initialTheme argument.
  colorScheme?: () => 'light' | 'dark';
  // Fires when the system appearance changes. Return an unsubscribe function.
  watchColorScheme?: (listener: (theme: 'light' | 'dark') => void) => () => void;
}

export function createMemoryStore(initial: Record<string, string> = {}, onWrite?: (key: string, value: string) => void): KeyValueStore {
  const values = new Map(Object.entries(initial));
  return {
    get: (key) => values.get(key) ?? null,
    set: (key, value) => {
      values.set(key, value);
      onWrite?.(key, value);
    },
  };
}
