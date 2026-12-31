"""Decode a short local recording without network access."""

import json
import shutil
import subprocess
from functools import lru_cache
from pathlib import Path
from threading import Lock
from typing import Any

from .matching import NUMBERS, normalize
from .models import Part
from .store import Problem

LOCK = Lock()
RATE = 16_000
SECONDS = 90


@lru_cache(maxsize=1)
def load(path: Path) -> Any:
    from vosk import Model, SetLogLevel

    SetLogLevel(-1)
    return Model(str(path))


def decode(rec: Any, pcm: bytes) -> str:
    words = []
    for pos in range(0, len(pcm), 8000):
        if rec.AcceptWaveform(pcm[pos : pos + 8000]):
            words.append(json.loads(rec.Result())["text"])
    words.append(json.loads(rec.FinalResult())["text"])
    return " ".join(words).strip()


def catalog_words(model: Any, pcm: bytes, parts: list[Part]) -> str:
    """Second pass for hints only. Constrained decoding can invent units and counts."""
    from vosk import KaldiRecognizer

    fillers = {"سلام", "لطفا", "قبلی", "همون", "ممنون", "عدد", "تا", "دست", "جفت", "بسته", *NUMBERS}
    phrases: dict[str, None] = {}
    words = set()
    for p in parts:
        for label in (p.name, p.brand, *p.aliases):
            valid = [
                w
                for w in normalize(label).split()
                if w.isalpha() and model.vosk_model_find_word(w) >= 0
            ]
            if valid:
                phrases[" ".join(valid)] = None
                words.update(valid)
        if len(phrases) >= 500:
            break
    if not phrases:
        return ""
    grammar = [
        "[unk]",
        *(w for w in sorted(fillers) if model.vosk_model_find_word(w) >= 0),
        *phrases,
    ]
    restricted = KaldiRecognizer(model, RATE, json.dumps(grammar, ensure_ascii=False))
    result = decode(restricted, pcm)
    return "، ".join(dict.fromkeys(w for w in result.split() if w in words and w not in fillers))


def transcribe(model: Path | None, audio: bytes, parts: list[Part]) -> dict[str, str]:
    if model is None or not model.is_dir() or not shutil.which("ffmpeg"):
        raise Problem("مدل فارسی و FFmpeg را طبق راهنما فعال کنید.", 503)
    if not LOCK.acquire(blocking=False):
        raise Problem("پردازش صدای دیگری در جریان است.", 429)
    try:
        try:
            pcm = subprocess.run(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-nostdin",
                    "-protocol_whitelist",
                    "pipe",
                    "-i",
                    "pipe:0",
                    "-vn",
                    "-t",
                    str(SECONDS + 1),
                    "-ar",
                    str(RATE),
                    "-ac",
                    "1",
                    "-f",
                    "s16le",
                    "pipe:1",
                ],
                input=audio,
                capture_output=True,
                timeout=15,
                check=True,
            ).stdout
        except (subprocess.SubprocessError, OSError) as exc:
            raise Problem("فایل صوتی قابل خواندن نیست.", 422) from exc
        if len(pcm) > SECONDS * RATE * 2:
            raise Problem("صدا باید حداکثر ۹۰ ثانیه باشد.", 413)
        try:
            from vosk import KaldiRecognizer

            recognizer = load(model)
            text = decode(KaldiRecognizer(recognizer, RATE), pcm)
            hints = ""
            if text and (model / "graph" / "HCLr.fst").is_file():
                hints = catalog_words(recognizer, pcm, parts)
        except Exception as exc:
            raise Problem("مدل فارسی آماده نیست. مسیر و نصب Vosk را بررسی کنید.", 503) from exc
        if not text:
            raise Problem("گفتاری تشخیص داده نشد. دوباره ضبط کنید.", 422)
        return {"text": text, "hints": hints}
    finally:
        LOCK.release()
