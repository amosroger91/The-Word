import { pinyin } from 'pinyin-pro';

// Chinese text to the phonemes Kokoro v1.0's Chinese voices were trained on:
// pinyin mapped to IPA with arrow tones, one space-separated group per word.
// Ported from misaki's legacy Chinese G2P (Apache-2.0), itself adapted from
// pinyin-to-ipa (MIT).

const INITIALS: Record<string, string> = {
  b: 'p', c: 'ʦʰ', ch: 'ꭧʰ', d: 't', f: 'f', g: 'k', h: 'x', j: 'ʨ', k: 'kʰ', l: 'l', m: 'm', n: 'n',
  p: 'pʰ', q: 'ʨʰ', r: 'ɻ', s: 's', sh: 'ʂ', t: 'tʰ', x: 'ɕ', z: 'ʦ', zh: 'ꭧ',
};

const FINALS: Record<string, string> = {
  a: 'a0', ai: 'ai0', an: 'a0n', ang: 'a0ŋ', ao: 'au0', e: 'ɤ0', ei: 'ei0', en: 'ə0n', eng: 'ə0ŋ',
  i: 'i0', ia: 'ja0', ian: 'jɛ0n', iang: 'ja0ŋ', iao: 'jau0', ie: 'je0', in: 'i0n', iou: 'jou0',
  ing: 'i0ŋ', iong: 'jʊ0ŋ', ong: 'ʊ0ŋ', ou: 'ou0', u: 'u0', uei: 'wei0', ua: 'wa0', uai: 'wai0',
  uan: 'wa0n', uen: 'wə0n', uang: 'wa0ŋ', ueng: 'wə0ŋ', uo: 'wo0', o: 'wo0',
  ü: 'y0', üe: 'ɥe0', üan: 'ɥɛ0n', ün: 'y0n',
};

const WHOLE: Record<string, string> = {
  io: 'jɔ0', ê: 'ɛ0', er: 'ɚ0', o: 'ɔ0', hm: 'hm0', hng: 'hŋ0', m: 'm0', n: 'n0', ng: 'ŋ0',
};

const TONES = ['', '→', '↗', '↓', '↘', ''];

const Y_FINALS: Record<string, string> = { i: 'i', in: 'in', ing: 'ing', u: 'ü', ue: 'üe', uan: 'üan', un: 'ün', ou: 'iou', ong: 'iong' };

export function syllableToIpa(syllable: string) {
  const match = /^([a-zü]+)([0-5])?$/.exec(syllable.toLowerCase().replace(/v/g, 'ü'));
  if (!match) return '';
  const [, sound, toneDigit] = match;
  const tone = TONES[Number(toneDigit ?? 5) || 5];
  if (WHOLE[sound]) return WHOLE[sound].replace('0', tone);
  let initial = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])/.exec(sound)?.[1] ?? '';
  let final = sound.slice(initial.length);
  if (initial === 'y') { final = Y_FINALS[final] ?? `i${final}`; initial = ''; }
  else if (initial === 'w') { final = final === 'u' ? 'u' : `u${final}`; initial = ''; }
  else if ('jqx'.includes(initial) && initial && final.startsWith('u')) final = `ü${final.slice(1)}`;
  if (final === 'iu') final = 'iou';
  else if (final === 'ui') final = 'uei';
  else if (final === 'un') final = 'uen';
  let ipa = FINALS[final];
  if (final === 'i' && ['zh', 'ch', 'sh', 'r', 'z', 'c', 's'].includes(initial)) ipa = 'ɨ0';
  if (!ipa) return '';
  return `${INITIALS[initial] ?? ''}${ipa.replace('0', tone)}`;
}

const DIGITS = '零一二三四五六七八九';

export function numberToChinese(digits: string) {
  const n = Number(digits);
  if (!Number.isSafeInteger(n) || digits.length > 4 || (digits.length > 1 && digits.startsWith('0'))) {
    return [...digits].map((d) => DIGITS[Number(d)]).join('');
  }
  if (n < 10) return DIGITS[n];
  const units = ['', '十', '百', '千'];
  const parts = [...String(n)].reverse().map(Number);
  let out = '';
  let zero = false;
  for (let i = parts.length - 1; i >= 0; i--) {
    if (parts[i] === 0) { zero = true; continue; }
    if (zero && out) out += '零';
    zero = false;
    out += (i === 1 && parts[i] === 1 && i === parts.length - 1 ? '' : DIGITS[parts[i]]) + units[i];
  }
  return out;
}

const PUNCTUATION: Record<string, string> = {
  '、': ',', '，': ',', '。': '.', '．': '.', '！': '!', '：': ':', '；': ';', '？': '?',
  '«': '“', '»': '”', '《': '“', '》': '”', '「': '“', '」': '”', '『': '“', '』': '”', '【': '“', '】': '”',
  '“': '“', '”': '”', '（': '(', '）': ')', '—': '—', '…': '…', ',': ',', '.': '.', '!': '!', '?': '?', ':': ':', ';': ';',
};

const HAN = /\p{Script=Han}/u;

type WordSegmenter = { segment(text: string): Iterable<{ segment: string }> };
const Segmenter = (Intl as unknown as { Segmenter: new (locale: string, options: { granularity: 'word' }) => WordSegmenter }).Segmenter;

export function chinesePhonemes(text: string) {
  const prepared = text.replace(/\d+/g, numberToChinese);
  const syllables = pinyin(prepared, { toneType: 'num', type: 'all' });
  const words = new Segmenter('zh', { granularity: 'word' }).segment(prepared);
  const groups: string[] = [];
  let at = 0;
  for (const { segment } of words) {
    const chars = [...segment];
    const slice = syllables.slice(at, at + chars.length);
    at += chars.length;
    if (HAN.test(segment)) {
      groups.push(slice.map((s) => (s.isZh ? syllableToIpa(s.pinyin) : '')).join(''));
      continue;
    }
    for (const char of chars) {
      const mark = PUNCTUATION[char];
      if (mark) groups.push(mark);
    }
  }
  return groups.filter(Boolean).join(' ').replace(/ ([,.!?:;”)…])/g, '$1').replace(/([“(]) /g, '$1').trim();
}
