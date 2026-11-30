"""Stage 1 (native speech) and stage 2 (Seed-VC timbre conversion) engines, loaded lazily."""
import argparse
import glob
import os
import shutil
import sys
import tempfile

import numpy as np
import soundfile as sf

import config

SR = 24000
_qwen = None
_qwen_voices = {}
_piper = None
_vc = None


def _qwen_engine():
    global _qwen
    if _qwen is None:
        import vox
        _qwen = vox.Engine(str(config.QWEN_TMOD))
    return _qwen


def qwen(text, lang, voice, mode, seed):
    eng = _qwen_engine()
    key = (voice, mode)
    if key not in _qwen_voices:
        v = config.voices()[voice]
        if mode == 'qwen-icl':
            _qwen_voices[key] = eng.clone_voice(v['clone'], v['clone_text'], name=voice, seed=42)
        else:
            _qwen_voices[key] = eng.clone_voice(v['clone'], None, name=voice, xvector_only=True, seed=42)
    audio = eng.synthesize(text, _qwen_voices[key], seed=seed, language=config.QWEN_LANGUAGE[lang])
    return np.asarray(audio, dtype=np.float32).reshape(-1), SR


def piper(text, seed):
    global _piper
    from piper import PiperVoice
    if _piper is None:
        _piper = PiperVoice.load(str(config.PIPER_VI))
    chunks = [c.audio_float_array for c in _piper.synthesize(text)]
    return np.concatenate(chunks).astype(np.float32), _piper.config.sample_rate


def stage1(text, lang, voice, seed):
    engine = config.ENGINE[lang]
    if engine == 'piper':
        return piper(text, seed)
    return qwen(text, lang, voice, engine, seed)


def _seed_vc():
    global _vc
    if _vc is None:
        sys.path.insert(0, str(config.SEED_VC_DIR))
        cwd = os.getcwd()
        os.chdir(config.SEED_VC_DIR)
        import inference as I  # Seed-VC v1 (GPL-3.0), used offline only
        os.chdir(cwd)
        cache = {}
        orig = I.load_models

        def cached(args):
            if 'm' not in cache:
                cache['m'] = orig(args)
            return cache['m']
        I.load_models = cached
        _vc = I
    return _vc


def convert(in_wav, out_wav, voice):
    I = _seed_vc()
    tmp = tempfile.mkdtemp(prefix='vc-')
    args = argparse.Namespace(source=in_wav, target=config.voices()[voice]['vc'], output=tmp,
                              diffusion_steps=config.VC_STEPS, length_adjust=1.0, inference_cfg_rate=0.7,
                              f0_condition=False, auto_f0_adjust=False, semi_tone_shift=0,
                              checkpoint=None, config=None, fp16=False)
    cwd = os.getcwd()
    os.chdir(config.SEED_VC_DIR)
    try:
        I.main(args)
    finally:
        os.chdir(cwd)
    shutil.move(glob.glob(os.path.join(tmp, '*.wav'))[0], out_wav)
    shutil.rmtree(tmp, ignore_errors=True)


def write(path, audio, sr):
    sf.write(path, audio, sr)
