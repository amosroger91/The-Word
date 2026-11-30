"""R2: per-language text normalisation applied before synthesis and before QA scoring."""
import re
import unicodedata

_STRIP = re.compile(r"[「」『』\u3000¶\[\]{}<>*_#|~]")
_SPACE = re.compile(r"\s+")

_EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
       'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
_EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
_ZH = '零一二三四五六七八九'


def _en_words(n: int) -> str:
    if n < 20:
        return _EN[n]
    if n < 100:
        return _EN_TENS[n // 10] + ('' if n % 10 == 0 else '-' + _EN[n % 10])
    if n < 1000:
        rest = n % 100
        return _EN[n // 100] + ' hundred' + ('' if rest == 0 else ' and ' + _en_words(rest))
    if n < 1_000_000:
        rest = n % 1000
        return _en_words(n // 1000) + ' thousand' + ('' if rest == 0 else ' ' + _en_words(rest))
    return str(n)


def _zh_words(n: int) -> str:
    if n < 10:
        return _ZH[n]
    if n < 100:
        tens, ones = divmod(n, 10)
        return ('' if tens == 1 else _ZH[tens]) + '十' + ('' if ones == 0 else _ZH[ones])
    if n < 1000:
        h, rest = divmod(n, 100)
        tail = '' if rest == 0 else ('零' + _ZH[rest] if rest < 10 else ('一' if rest < 20 else '') + _zh_words(rest))
        return _ZH[h] + '百' + tail
    if n < 10000:
        k, rest = divmod(n, 1000)
        return _ZH[k] + '千' + ('' if rest == 0 else ('零' if rest < 100 else '') + _zh_words(rest))
    return str(n)


def number_words(lang: str, n: int) -> str:
    if lang == 'en':
        return _en_words(n)
    if lang == 'zh':
        return _zh_words(n)
    try:  # optional dependency; es/fr/vi have good num2words support
        from num2words import num2words
        return num2words(n, lang=lang)
    except Exception:
        return str(n)


def normalize(lang: str, text: str) -> str:
    text = unicodedata.normalize('NFC', text)
    text = _STRIP.sub(' ' if lang != 'zh' else '', text)
    text = re.sub(r"\d+", lambda m: number_words(lang, int(m.group(0))), text)
    text = _SPACE.sub(' ', text).strip()
    if lang == 'zh':
        text = text.replace(' ', '')
    return text


# Spoken chapter announcement. Follows packages/core/src/i18n.ts chapterReference, with a pause and a
# full stop so short announcements are not swallowed (Piper read "Giăng đoạn ba" in 0.65 s).
CHAPTER_REFERENCE = {
    'en': lambda book, ch: f"{book}, chapter {ch}.",
    'es': lambda book, ch: f"{book}, capítulo {ch}.",
    'fr': lambda book, ch: f"{book}, chapitre {ch}.",
    'zh': lambda book, ch: f"{book}，第{ch}章。",
    'vi': lambda book, ch: f"Sách {book}, đoạn {ch}.",
}


def chapter_intro(lang: str, book_name: str, chapter: int) -> str:
    return normalize(lang, CHAPTER_REFERENCE[lang](book_name, chapter))


if __name__ == '__main__':
    import sys
    print(normalize(sys.argv[1], ' '.join(sys.argv[2:])))
