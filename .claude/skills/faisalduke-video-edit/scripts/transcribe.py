#!/usr/bin/env python3
"""Transcribe audio/video with word-level timestamps (faster-whisper).

Usage:
  .venv/bin/python scripts/transcribe.py INPUT [--model small] [--language en] [--out DIR]

Writes, next to the input (or into --out):
  NAME.words.json  - every word with start/end seconds and probability
  NAME.srt         - caption file, one segment per cue
"""
import argparse
import json
from pathlib import Path

from faster_whisper import WhisperModel


def ts(t: float) -> str:
    ms = int(round(t * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"


def main():
    p = argparse.ArgumentParser()
    p.add_argument("input")
    p.add_argument("--model", default="small", help="tiny, base, small, medium, large-v3, turbo")
    p.add_argument("--language", default=None, help="e.g. en; omit to auto-detect")
    p.add_argument("--out", default=None, help="output folder (default: next to input)")
    a = p.parse_args()

    src = Path(a.input)
    out_dir = Path(a.out) if a.out else src.parent
    out_dir.mkdir(parents=True, exist_ok=True)

    model = WhisperModel(a.model, device="cpu", compute_type="int8")
    segments, info = model.transcribe(str(src), language=a.language, word_timestamps=True, vad_filter=True)

    segs, srt = [], []
    for i, seg in enumerate(segments, 1):
        words = [{"word": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3),
                  "probability": round(w.probability, 3)} for w in (seg.words or [])]
        segs.append({"start": round(seg.start, 3), "end": round(seg.end, 3), "text": seg.text.strip(), "words": words})
        srt.append(f"{i}\n{ts(seg.start)} --> {ts(seg.end)}\n{seg.text.strip()}\n")
        print(f"[{seg.start:6.2f} -> {seg.end:6.2f}] {seg.text.strip()}")

    stem = src.stem
    (out_dir / f"{stem}.words.json").write_text(json.dumps(
        {"language": info.language, "duration": info.duration, "segments": segs}, indent=2))
    (out_dir / f"{stem}.srt").write_text("\n".join(srt))
    print(f"\nWrote {out_dir / (stem + '.words.json')} and {out_dir / (stem + '.srt')}")


if __name__ == "__main__":
    main()
