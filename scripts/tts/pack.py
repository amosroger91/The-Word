"""R5: pack a rendered chapter into one Ogg Opus file plus a verse timing index.

Only verses that passed QA are packed; the app reads the missing ones with its built-in voice.

Output: <OUT>/packed/<tr>/<voice>/<book>/<ch:03>.opus and <ch:03>.json:
  {"version":1, "duration":s, "intro":[start,end]|null, "verses":{"1":[start,end],...},
   "missing":[...], "sha256":"<opus sha256>", "bytes":n, "codec":"opus", "bitrate":24000}
"""
import hashlib
import json
import subprocess

import numpy as np

import config

SR = 24000
GAP = 0.35   # seconds of silence between verses
LEAD = 0.05


def _load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ar', str(SR), '-ac', '1', '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    a = np.frombuffer(raw, dtype=np.float32).copy()
    # trim leading/trailing near-silence so the gaps are consistent
    idx = np.where(np.abs(a) > 0.01)[0]
    if len(idx):
        a = a[max(idx[0] - int(0.03 * SR), 0): idx[-1] + int(0.08 * SR)]
    return a


def pack_chapter(tr, voice, book, chapter, require_qa=True):
    raw = config.chapter_dir(tr, voice, book, chapter)
    qa_path = raw / 'qa.json'
    qa = json.loads(qa_path.read_text(encoding='utf-8')) if qa_path.exists() else {}
    from render import chapter_texts
    verses = list(chapter_texts(tr, book, chapter))
    pieces, timing, missing = [np.zeros(int(LEAD * SR), np.float32)], {}, []
    t = LEAD
    for v in verses:
        wav = raw / f'{v:03d}.wav'
        ok = wav.exists() and (not require_qa or qa.get(str(v), {}).get('pass'))
        if not ok:
            if v:
                missing.append(v)
            continue
        a = _load(wav)
        timing[v] = [round(t, 3), round(t + len(a) / SR, 3)]
        pieces += [a, np.zeros(int(GAP * SR), np.float32)]
        t += len(a) / SR + GAP
    out_dir = config.chapter_dir(tr, voice, book, chapter, 'packed').parent
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = out_dir / f'{chapter:03d}'
    if len(timing) == 0:
        return dict(chapter=str(stem), packed=False, missing=missing)
    pcm = np.concatenate(pieces).astype(np.float32)
    # loudnorm in linear mode keeps the sample count, so the timings stay exact
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-',
                    '-af', 'loudnorm=I=-18:TP=-1.5:LRA=11:linear=true', '-ar', str(SR),
                    '-c:a', 'libopus', '-b:a', '24k', '-application', 'voip', '-vbr', 'on',
                    str(stem) + '.opus'], input=pcm.tobytes(), check=True)
    data = (str(stem) + '.opus')
    blob = open(data, 'rb').read()
    index = dict(version=1, translation=tr, voice=voice, book=book, chapter=chapter,
                 duration=round(len(pcm) / SR, 3), intro=timing.pop(0, None),
                 verses={str(k): v for k, v in timing.items()}, missing=missing,
                 sha256=hashlib.sha256(blob).hexdigest(), bytes=len(blob), codec='opus', bitrate=24000)
    (stem.with_suffix('.json')).write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding='utf-8')
    return dict(chapter=str(stem), packed=True, verses=len(index['verses']), missing=missing, bytes=len(blob))


if __name__ == '__main__':
    import argparse
    p = argparse.ArgumentParser()
    p.add_argument('--translation', required=True)
    p.add_argument('--voice', required=True)
    p.add_argument('--book', type=int, required=True)
    p.add_argument('--chapter', type=int, required=True)
    a = p.parse_args()
    print(json.dumps(pack_chapter(a.translation, a.voice, a.book, a.chapter)))
