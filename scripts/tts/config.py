"""Paths and per-language engine choices for the offline render. Nothing here ships in the app.

Reference recordings of the two speakers are NOT in this repository (speaker consent is still
outstanding). Point TTS_REFS at a private folder containing voices.json (see voices.example.json).
"""
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BIBLE = ROOT / 'packages' / 'bible' / 'src' / 'data'

MODELS = Path(os.environ.get('TTS_MODELS', Path.home() / 'tts-models'))
QWEN_TMOD = Path(os.environ.get('QWEN_TMOD', MODELS / 'qwen3tts-1.7b-base.q8.tmod'))
PIPER_VI = Path(os.environ.get('PIPER_VI', MODELS / 'piper' / 'vi_VN-vais1000-medium.onnx'))
SEED_VC_DIR = Path(os.environ.get('SEED_VC_DIR', MODELS / 'seed-vc'))
REFS = Path(os.environ.get('TTS_REFS', MODELS / 'refs'))
OUT = Path(os.environ.get('TTS_OUT', ROOT / 'scripts' / 'tts' / 'out'))

# Translation -> language. One rendered translation per app language for now.
TRANSLATIONS = {'kjv': 'en', 'rv1909': 'es', 'lsg': 'fr', 'cuv': 'zh', 'vie1934': 'vi'}
VOICES = ('male', 'female')

# Stage 1 engine per language (Set B, all permissively licensed):
#   qwen-icl   Qwen3-TTS 1.7B-Base, in-context clone from the same-language reference (en only)
#   qwen-xvec  Qwen3-TTS 1.7B-Base, speaker-embedding-only clone, so the English accent is not copied
#   piper      Piper vi_VN-vais1000-medium (Qwen3-TTS has no Vietnamese)
# Stage 2 (non-English): Seed-VC v1 timbre conversion to the speaker's reference.
ENGINE = {'en': 'qwen-icl', 'es': 'qwen-xvec', 'fr': 'qwen-xvec', 'zh': 'qwen-xvec', 'vi': 'piper'}
QWEN_LANGUAGE = {'en': 'english', 'es': 'spanish', 'fr': 'french', 'zh': 'chinese'}
NEEDS_VC = {'en': False, 'es': True, 'fr': True, 'zh': True, 'vi': True}
VC_STEPS = int(os.environ.get('VC_STEPS', '25'))

# QA thresholds (R4)
MAX_CER = {'en': 0.10, 'es': 0.10, 'fr': 0.10, 'zh': 0.15, 'vi': 0.15}
MIN_P_TARGET = 0.85
MIN_SPEAKER_SIM = 0.80


def voices():
    """{'male': {'clone': path, 'clone_text': str, 'vc': path, 'similarity': path}, 'female': {...}}"""
    cfg = json.loads((REFS / 'voices.json').read_text(encoding='utf-8'))
    for v in cfg.values():
        for key in ('clone', 'vc', 'similarity'):
            if key in v:
                v[key] = str((REFS / v[key]).resolve())
    return cfg


def load_translation(tr):
    return json.loads((BIBLE / 'translations' / f'{tr}.json').read_text(encoding='utf-8'))


def book_name(tr, book):
    return json.loads((BIBLE / 'book-names' / f'{tr}.json').read_text(encoding='utf-8'))[str(book)]['name']


def chapter_dir(tr, voice, book, chapter, kind='raw'):
    return OUT / kind / tr / voice / str(book) / f'{chapter:03d}'
