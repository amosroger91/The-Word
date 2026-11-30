"""Render -> QA -> re-render failures with new seeds (up to --retries) -> pack. Resumable.

  python run_chapter.py --translation rv1909 --voice female --book 43 --chapter 3 [--retries 2] [--verses 0,1,16]
"""
import argparse
import json

import config
import pack
import qa
import render


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--translation', required=True)
    p.add_argument('--voice', required=True)
    p.add_argument('--book', type=int, required=True)
    p.add_argument('--chapter', type=int, required=True)
    p.add_argument('--retries', type=int, default=2)
    p.add_argument('--no-pack', action='store_true')
    p.add_argument('--verses', help='comma list to render first, e.g. 0,1,16 (0 = chapter intro)')
    a = p.parse_args()
    tr, voice, book, ch = a.translation, a.voice, a.book, a.chapter
    texts = render.chapter_texts(tr, book, ch)
    if a.verses:
        wanted = {int(v) for v in a.verses.split(',')}
        texts = {v: t for v, t in texts.items() if v in wanted}
    d = config.chapter_dir(tr, voice, book, ch)
    for v, text in texts.items():
        if not (d / f'{v:03d}.wav').exists():
            print(json.dumps(render.render_verse(tr, voice, book, ch, v, text, 42), ensure_ascii=False), flush=True)
        qa.qa_chapter(tr, voice, book, ch, only={v})
    for attempt in range(1, a.retries + 1):
        res = qa.qa_chapter(tr, voice, book, ch)
        failed = [int(k) for k, r in res.items() if not r['pass'] and int(k) in texts]
        if not failed:
            break
        for v in failed:
            seed = 42 + 1000 * attempt
            if (d / f'{v:03d}.json').exists():  # never repeat a seed that already failed
                seed = max(seed, json.loads((d / f'{v:03d}.json').read_text())['seed'] + 1000)
            render.render_verse(tr, voice, book, ch, v, texts[v], seed)
            qa.qa_chapter(tr, voice, book, ch, only={v})
    res = qa.qa_chapter(tr, voice, book, ch)
    print(json.dumps(dict(chapter=f'{tr}/{voice}/{book}/{ch}', verses=len(res),
                          failed=[k for k, r in res.items() if not r['pass']])), flush=True)
    if not a.no_pack:
        print(json.dumps(pack.pack_chapter(tr, voice, book, ch)), flush=True)


if __name__ == '__main__':
    main()
