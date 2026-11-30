"""R4: QA gate for rendered verses.

Each verse is scored with Whisper (float32, temperature 0; int8 was nondeterministic in testing):
  * CER against the normalised text, after traditional-to-simplified conversion for zh
  * p(target language) from Whisper language ID, which must be >= MIN_P_TARGET (the accent check)
  * speaker similarity (Resemblyzer cosine) against the speaker's reference, >= MIN_SPEAKER_SIM
Writes <raw chapter dir>/qa.json. Exit code 1 if any verse fails.

  python qa.py --translation rv1909 --voice female --book 43 --chapter 3
"""
import argparse
import json
import re
import subprocess
import sys
import unicodedata

import numpy as np

import config

_whisper = None
_enc = None
_ref = {}


def _norm(s):
    s = unicodedata.normalize('NFC', s.lower())
    return re.sub(r'[\W_]+', '', s)


def cer(ref, hyp):
    a, b = _norm(ref), _norm(hyp)
    d = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        prev, d[0] = d[0], i
        for j, cb in enumerate(b, 1):
            prev, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, prev + (ca != cb))
    return d[len(b)] / max(len(a), 1)


def _pcm16k(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ar', '16000', '-ac', '1', '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def asr(path, lang):
    global _whisper
    from faster_whisper import WhisperModel
    if _whisper is None:
        import os
        _whisper = WhisperModel(os.environ.get('QA_WHISPER', 'medium'), device='cpu', compute_type='float32')
    a = _pcm16k(path)
    pad = np.zeros(8000, np.float32)  # Whisper often returns nothing for clips under ~2 s
    a = np.concatenate([pad, a, pad])
    _, _, probs = _whisper.detect_language(a)
    segs, _ = _whisper.transcribe(a, language=lang, beam_size=5, temperature=0.0,
                                  without_timestamps=True, condition_on_previous_text=False)
    hyp = ''.join(s.text for s in segs).strip()
    if lang == 'zh':
        from opencc import OpenCC
        hyp = OpenCC('t2s').convert(hyp)
    return hyp, dict(probs)


def speaker_sim(path, voice):
    global _enc
    from resemblyzer import VoiceEncoder, preprocess_wav
    if _enc is None:
        _enc = VoiceEncoder('cpu', verbose=False)
    if voice not in _ref:
        _ref[voice] = _enc.embed_utterance(preprocess_wav(config.voices()[voice]['similarity']))
    return float(np.dot(_enc.embed_utterance(preprocess_wav(str(path))), _ref[voice]))


def score_verse(wav, meta):
    lang = meta['lang']
    hyp, probs = asr(wav, lang)
    from normalize import normalize
    r = dict(verse=meta['verse'], seed=meta['seed'], hyp=hyp, cer=round(cer(meta['text'], normalize(lang, hyp)), 3),
             detected=max(probs, key=probs.get), p_target=round(probs.get(lang, 0.0), 3),
             speaker_sim=round(speaker_sim(wav, meta['voice']), 3))
    # Chapter intros are two or three words: Whisper language ID and speaker embeddings are unreliable on
    # clips that short, so they only need to be transcribed approximately right.
    short = meta['verse'] == 0 or len(_norm(meta['text'])) < 12
    if short:
        r['pass'] = r['cer'] <= 0.34
    else:
        r['pass'] = (r['cer'] <= config.MAX_CER[lang] and r['p_target'] >= config.MIN_P_TARGET
                     and r['speaker_sim'] >= config.MIN_SPEAKER_SIM)
    return r


def qa_chapter(tr, voice, book, chapter, only=None):
    d = config.chapter_dir(tr, voice, book, chapter)
    path = d / 'qa.json'
    results = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    for meta_path in sorted(d.glob('[0-9][0-9][0-9].json')):
        meta = json.loads(meta_path.read_text(encoding='utf-8'))
        key = str(meta['verse'])
        if only is not None and meta['verse'] not in only:
            continue
        if key in results and results[key].get('seed') == meta['seed']:
            continue
        results[key] = score_verse(d / f"{meta['verse']:03d}.wav", meta)
        print(json.dumps(results[key], ensure_ascii=False), flush=True)
        path.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding='utf-8')
    return results


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--translation', required=True)
    p.add_argument('--voice', required=True)
    p.add_argument('--book', type=int, required=True)
    p.add_argument('--chapter', type=int, required=True)
    a = p.parse_args()
    res = qa_chapter(a.translation, a.voice, a.book, a.chapter)
    failed = [k for k, v in res.items() if not v['pass']]
    print(json.dumps(dict(verses=len(res), failed=failed)))
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
