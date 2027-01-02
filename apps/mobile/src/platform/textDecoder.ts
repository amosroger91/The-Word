// Hermes in React Native 0.74 has TextEncoder but no TextDecoder. nostr-tools
// and @noble build one while their modules load, so the study tools cannot
// start without it. UTF-8 only, no streaming: nothing in the app needs more.

export class Utf8TextDecoder {
  readonly encoding = 'utf-8';
  readonly fatal: boolean;
  readonly ignoreBOM: boolean;

  constructor(label = 'utf-8', options: { fatal?: boolean; ignoreBOM?: boolean } = {}) {
    if (!/^utf-?8$/i.test(label.trim())) throw new RangeError(`Unsupported encoding: ${label}`);
    this.fatal = Boolean(options.fatal);
    this.ignoreBOM = Boolean(options.ignoreBOM);
  }

  decode(input?: ArrayBuffer | ArrayBufferView): string {
    if (input === undefined) return '';
    const bytes = ArrayBuffer.isView(input)
      ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      : new Uint8Array(input);
    let text = '';
    let units: number[] = [];
    let i = !this.ignoreBOM && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
    while (i < bytes.length) {
      const first = bytes[i++];
      let point = first;
      if (first >= 0x80) {
        const needed = first >= 0xc2 && first <= 0xdf ? 1 : first >= 0xe0 && first <= 0xef ? 2 : first >= 0xf0 && first <= 0xf4 ? 3 : 0;
        // The first continuation byte has a narrower range for these leads:
        // it rules out overlong forms, surrogates, and values past U+10FFFF.
        let low = first === 0xe0 ? 0xa0 : first === 0xf0 ? 0x90 : 0x80;
        let high = first === 0xed ? 0x9f : first === 0xf4 ? 0x8f : 0xbf;
        point = needed === 1 ? first & 0x1f : needed === 2 ? first & 0x0f : first & 0x07;
        let valid = needed > 0;
        for (let k = 0; k < needed; k++) {
          const next = bytes[i];
          if (next === undefined || next < low || next > high) { valid = false; break; }
          point = (point << 6) | (next & 0x3f);
          low = 0x80;
          high = 0xbf;
          i++;
        }
        if (!valid) {
          if (this.fatal) throw new TypeError('The encoded data was not valid UTF-8');
          point = 0xfffd;
        }
      }
      if (point > 0xffff) units.push(0xd800 + ((point - 0x10000) >> 10), 0xdc00 + ((point - 0x10000) & 0x3ff));
      else units.push(point);
      if (units.length >= 4096) { text += String.fromCharCode(...units); units = []; }
    }
    return text + String.fromCharCode(...units);
  }
}
