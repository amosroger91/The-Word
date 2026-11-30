"""R7: build manifest.json for the packed audio tree (served next to the chapter files).

  python manifest.py [--packed DIR]   -> writes DIR/manifest.json

Shape (read by apps/web/src/recordedSpeech.ts):
  {"version":1, "format":"opus", "bitrate":24000,
   "voices":{"male":{"gender":"male"},"female":{"gender":"female"}},
   "chapters":{"kjv/male":{"43":[3]}, ...},
   "files":{"kjv/male/43/003.opus":{"sha256":"...","bytes":n}, ...}}
"""
import argparse
import json
from pathlib import Path

import config

SCHEMA_KEYS = {'version', 'format', 'bitrate', 'voices', 'chapters', 'files', 'license', 'credits'}

CREDITS = [
    'Speech: Qwen3-TTS 1.7B-Base (Apache-2.0) for en/es/fr/zh; Piper vi_VN-vais1000-medium, VAIS-1000 corpus (CC BY 4.0) for vi.',
    'Timbre conversion: Seed-VC v1 (GPL-3.0) with BigVGAN v2 (MIT), Whisper-small (MIT) and CAM++ (Apache-2.0); offline only.',
    'Bible texts: public domain.',
]


def build(packed: Path):
    chapters, files = {}, {}
    for idx in sorted(packed.glob('*/*/*/[0-9][0-9][0-9].json')):
        tr, voice, book = idx.parts[-4], idx.parts[-3], idx.parts[-2]
        meta = json.loads(idx.read_text(encoding='utf-8'))
        chapters.setdefault(f'{tr}/{voice}', {}).setdefault(book, []).append(int(idx.stem))
        rel = idx.relative_to(packed).with_suffix('.opus').as_posix()
        files[rel] = dict(sha256=meta['sha256'], bytes=meta['bytes'])
    for ch in chapters.values():
        for book in ch:
            ch[book].sort()
    return dict(version=1, format='opus', bitrate=24000,
                voices={v: dict(gender=v) for v in config.VOICES}, chapters=chapters, files=files,
                license='Audio license to be decided before public release.', credits=CREDITS)


def validate(m):
    assert set(m) <= SCHEMA_KEYS, set(m) - SCHEMA_KEYS
    assert m['version'] == 1 and m['format'] == 'opus'
    for key, books in m['chapters'].items():
        tr, voice = key.split('/')
        assert tr in config.TRANSLATIONS and voice in config.VOICES, key
        for book, chs in books.items():
            assert 1 <= int(book) <= 66 and all(isinstance(c, int) and c > 0 for c in chs), (key, book)
    for rel, f in m['files'].items():
        assert len(f['sha256']) == 64 and f['bytes'] > 0, rel
    return True


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--packed', default=str(config.OUT / 'packed'))
    a = p.parse_args()
    packed = Path(a.packed)
    m = build(packed)
    validate(m)
    (packed / 'manifest.json').write_text(json.dumps(m, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps(dict(chapters=sum(len(c) for b in m['chapters'].values() for c in b.values()), files=len(m['files']))))
