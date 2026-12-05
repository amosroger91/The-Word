import type { Language } from './i18n';

export const storageKeys = {
  translation: 'word.translation',
  language: 'word.language',
  languageSet: 'word.languageSet',
  theme: 'word.theme',
  themeSet: 'word.themeSet',
  fontSize: 'word.fontSize',
  font: 'word.font',
  bookmarks: 'word.bookmarks',
  voice: 'word.piperVoice',
  rate: 'word.speechRate',
  volume: 'word.speechVolume',
  book: 'word.book',
  chapter: 'word.chapter',
  progress: 'word.progress',
  account: 'word.account',
  badges: 'word.badges',
};

export const defaults = { translationId: 'kjv', bookId: 43, chapter: 3, fontSize: 20, fontId: 'system', rate: 1, volume: 1 };

export const fontSizeRange = { min: 16, max: 30 };
export const speechRateRange = { min: 0.5, max: 2, step: 0.1 };
export const speechVolumeRange = { min: 0, max: 1, step: 0.1 };

export interface ReadingFont {
  id: string;
  name: string;
  // Web font stack; on native the id maps to a font family loaded through expo-font.
  stack: string;
  native?: string;
}

export const readingFonts: ReadingFont[] = [
  { id: 'system', name: 'Georgia', stack: "Georgia, 'Times New Roman', serif", native: 'serif' },
  { id: 'literata', name: 'Literata', stack: "'Literata', Georgia, serif", native: 'Literata' },
  { id: 'lexend', name: 'Lexend', stack: "'Lexend', 'Segoe UI', system-ui, sans-serif", native: 'Lexend' },
  { id: 'atkinson', name: 'Atkinson Hyperlegible', stack: "'Atkinson Hyperlegible', 'Segoe UI', system-ui, sans-serif", native: 'AtkinsonHyperlegible' },
  { id: 'opendyslexic', name: 'OpenDyslexic', stack: "'OpenDyslexic', 'Comic Sans MS', sans-serif", native: 'OpenDyslexic' },
];

export interface SpeechVoice {
  id: string;
  name: string;
  // The stock voice, shown under a translated name rather than its model id.
  isDefault?: boolean;
  language: Language;
  // BCP-47 tag handed to the platform speech engine.
  locale: string;
  // 'recorded' voices play pre-rendered chapter audio and fall back to a live voice for anything that has no recording.
  kind?: 'synthesized' | 'recorded';
}

// The two narrators. The same id is offered in every language; the recording
// that plays is picked by the chapter's translation.
export const recordedVoiceIds = { male: 'recorded-male', female: 'recorded-female' } as const;
export type RecordedGender = keyof typeof recordedVoiceIds;

const recordedNames: Record<Language, { male: string; female: string; locale: string }> = {
  en: { male: 'Male narrator', female: 'Female narrator', locale: 'en-US' },
  es: { male: 'Narrador', female: 'Narradora', locale: 'es-ES' },
  fr: { male: 'Narrateur', female: 'Narratrice', locale: 'fr-FR' },
  zh: { male: '男声朗读', female: '女声朗读', locale: 'zh-CN' },
  vi: { male: 'Giọng nam', female: 'Giọng nữ', locale: 'vi-VN' },
};

export function recordedGender(voiceId: string): RecordedGender | null {
  if (voiceId === recordedVoiceIds.male) return 'male';
  if (voiceId === recordedVoiceIds.female) return 'female';
  return null;
}

// The web reads only the recorded narrators. Native lists the device's own voices instead.
export const speechVoices: SpeechVoice[] = (Object.keys(recordedNames) as Language[]).flatMap((language): SpeechVoice[] => [
  { id: recordedVoiceIds.male, name: recordedNames[language].male, language, locale: recordedNames[language].locale, kind: 'recorded' },
  { id: recordedVoiceIds.female, name: recordedNames[language].female, language, locale: recordedNames[language].locale, kind: 'recorded' },
]);

// The live voice for anything without a recording: Kokoro for en/es/fr/zh, the browser's own voice otherwise.
const kokoroVoices: Partial<Record<Language, Record<RecordedGender, string>>> = {
  en: { female: 'af_heart', male: 'am_michael' },
  es: { female: 'ef_dora', male: 'em_alex' },
  fr: { female: 'ff_siwis', male: 'ff_siwis' },
  zh: { female: 'zf_xiaoxiao', male: 'zm_yunxi' },
};

export type LiveVoice = { engine: 'kokoro'; voice: string } | { engine: 'browser'; locale: string };

export function liveVoiceFor(language: Language, gender: RecordedGender): LiveVoice {
  const kokoro = kokoroVoices[language]?.[gender];
  return kokoro ? { engine: 'kokoro', voice: kokoro } : { engine: 'browser', locale: recordedNames[language].locale };
}

export function voicesFor(language: Language) {
  const available = speechVoices.filter((voice) => voice.language === language);
  return available.length ? available : speechVoices.filter((voice) => voice.language === 'en');
}

export function localeFor(voiceId: string, language?: Language) {
  const match = speechVoices.find((voice) => voice.id === voiceId && (!language || voice.language === language))
    ?? speechVoices.find((voice) => voice.id === voiceId);
  return match?.locale ?? 'en-US';
}

export function fontFor(id: string) {
  return readingFonts.find((font) => font.id === id) ?? readingFonts[0];
}

export interface TextRun {
  text: string;
  red: boolean;
}

// Splits a verse into plain and red-letter runs so each platform only has to style them.
export function verseRuns(text: string, spans?: Array<[number, number]>): TextRun[] {
  if (!spans?.length) return [{ text, red: false }];
  const runs: TextRun[] = [];
  let cursor = 0;
  for (const [start, end] of spans) {
    if (start > cursor) runs.push({ text: text.slice(cursor, start), red: false });
    runs.push({ text: text.slice(start, end), red: true });
    cursor = end;
  }
  if (cursor < text.length) runs.push({ text: text.slice(cursor), red: false });
  return runs;
}

export function clampFontSize(size: number) {
  return Math.min(fontSizeRange.max, Math.max(fontSizeRange.min, size));
}

export function clampRate(rate: number) {
  return Math.min(speechRateRange.max, Math.max(speechRateRange.min, Math.round(rate * 10) / 10));
}

export function clampVolume(volume: number) {
  return Math.min(speechVolumeRange.max, Math.max(speechVolumeRange.min, Math.round(volume * 10) / 10));
}
