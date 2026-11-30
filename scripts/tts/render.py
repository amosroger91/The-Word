"""R3: render one chapter (intro + verses) per verse, idempotently.

  python render.py --translation rv1909 --voice female --book 43 --chapter 3 [--verses 16,17] [--seed 42] [--force]

Writes <OUT>/raw/<tr>/<voice>/<book>/<ch>/<verse:03>.wav (000 = chapter intro) and a .json sidecar
with the text, seed and engines used. Existing verses are skipped unless --force.
"""
import argparse
import json
import os
import time

import config
import engines
from normalize import chapter_intro, normalize


def chapter_texts(tr, book, chapter):
    lang = config.TRANSLATIONS[tr]
    verses = config.load_translation(tr)[str(book)][str(chapter)]
    texts = {0: chapter_intro(lang, config.book_name(tr, book), chapter)}
    for k, v in verses.items():
        texts[int(k)] = normalize(lang, v)
    return dict(sorted(texts.items()))


def render_verse(tr, voice, book, chapter, verse, text, seed):
    lang = config.TRANSLATIONS[tr]
    d = config.chapter_dir(tr, voice, book, chapter)
    d.mkdir(parents=True, exist_ok=True)
    out = d / f'{verse:03d}.wav'
    t = time.time()
    audio, sr = engines.stage1(text, lang, voice, seed)
    if config.NEEDS_VC[lang]:
        src = d / f'{verse:03d}.src.wav'
        engines.write(src, audio, sr)
        engines.convert(str(src), str(out), voice)
        os.remove(src)
    else:
        engines.write(out, audio, sr)
    meta = dict(translation=tr, lang=lang, voice=voice, book=book, chapter=chapter, verse=verse, text=text,
                seed=seed, engine=config.ENGINE[lang], vc='seed-vc-v1' if config.NEEDS_VC[lang] else None,
                vc_steps=config.VC_STEPS if config.NEEDS_VC[lang] else None, seconds=round(time.time() - t, 1))
    (d / f'{verse:03d}.json').write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding='utf-8')
    return meta


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--translation', required=True, choices=sorted(config.TRANSLATIONS))
    p.add_argument('--voice', required=True, choices=config.VOICES)
    p.add_argument('--book', type=int, required=True)
    p.add_argument('--chapter', type=int, required=True)
    p.add_argument('--verses', default='', help='comma list; 0 = intro; default all')
    p.add_argument('--seed', type=int, default=42)
    p.add_argument('--force', action='store_true')
    a = p.parse_args()
    texts = chapter_texts(a.translation, a.book, a.chapter)
    wanted = [int(x) for x in a.verses.split(',')] if a.verses else list(texts)
    d = config.chapter_dir(a.translation, a.voice, a.book, a.chapter)
    for v in wanted:
        if not a.force and (d / f'{v:03d}.wav').exists():
            continue
        print(json.dumps(render_verse(a.translation, a.voice, a.book, a.chapter, v, texts[v], a.seed), ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
