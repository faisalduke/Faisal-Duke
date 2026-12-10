#!/usr/bin/env python3
"""Measure a reference video so its style can be described from evidence.

Usage:
  .venv/bin/python scripts/analyze_reference.py references/VIDEO.mp4 [--threshold 0.2]

Writes into references/analysis/NAME/:
  report.json      duration, resolution, fps, cuts, shot lengths, loudness, beat-ish onsets
  opening.png      12 frames from the first 3 seconds (0.25 s apart)
  shots.png        one frame from the middle of every shot (up to 40)
  timeline.png     one frame per second across the whole video
  NAME.words.json  word-level transcript (via scripts/transcribe.py), if there is speech
"""
import argparse
import json
import re
import statistics
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True)


def probe(path):
    out = run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)])
    d = json.loads(out.stdout)
    v = next(s for s in d["streams"] if s["codec_type"] == "video")
    num, den = v.get("avg_frame_rate", "30/1").split("/")
    return {
        "duration": float(d["format"]["duration"]),
        "width": v["width"],
        "height": v["height"],
        "fps": round(float(num) / float(den or 1), 3),
        "has_audio": any(s["codec_type"] == "audio" for s in d["streams"]),
    }


def scene_cuts(path, threshold):
    out = run(["ffmpeg", "-hide_banner", "-i", str(path), "-vf",
               f"select='gt(scene,{threshold})',showinfo", "-an", "-f", "null", "-"])
    return [round(float(t), 3) for t in re.findall(r"pts_time:([\d.]+)", out.stderr)]


def loudness(path):
    out = run(["ffmpeg", "-hide_banner", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"])
    summary = out.stderr[out.stderr.rfind("Summary:"):]
    get = lambda key: (m := re.search(key + r":\s+(-?[\d.]+)", summary)) and float(m.group(1))
    return {"integrated_lufs": get("I"), "loudness_range_lu": get("LRA"), "true_peak_dbfs": get("Peak")}


def onsets(path):
    """Rough audio hits (music beats, whooshes, SFX): moments the level jumps sharply."""
    out = run(["ffmpeg", "-hide_banner", "-i", str(path), "-af",
               "aresample=8000,asetnsamples=400,astats=metadata=1:reset=1,"
               "ametadata=print:key=lavfi.astats.Overall.RMS_level", "-f", "null", "-"])
    times = [float(t) for t in re.findall(r"pts_time:([\d.]+)", out.stderr)]
    levels = [float(x) if x not in ("-inf", "inf") else -120.0
              for x in re.findall(r"RMS_level=(-?[\d.inf]+)", out.stderr)]
    hits, last = [], -1.0
    for i in range(1, len(levels)):
        if levels[i] - levels[i - 1] > 6 and levels[i] > -40 and times[i] - last > 0.15:
            hits.append(round(times[i], 2))
            last = times[i]
    return hits


def sheet(path, times, out_png, cols):
    if not times:
        return
    sel = "+".join(f"lt(prev_pts*TB\\,{t})*gte(pts*TB\\,{t})" for t in times)
    rows = -(-len(times) // cols)
    run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(path), "-vf",
         f"select='{sel}',scale=270:-2,drawtext=text='%{{pts\\:hms}}':x=6:y=6:fontsize=18:"
         f"fontcolor=yellow:box=1:boxcolor=black@0.6,tile={cols}x{rows}:padding=4",
         "-frames:v", "1", "-vsync", "vfr", str(out_png)])


def main():
    p = argparse.ArgumentParser()
    p.add_argument("video")
    p.add_argument("--threshold", type=float, default=0.2, help="scene-change sensitivity (lower = more cuts)")
    p.add_argument("--no-transcribe", action="store_true")
    a = p.parse_args()

    src = Path(a.video)
    out = src.parent / "analysis" / src.stem
    out.mkdir(parents=True, exist_ok=True)

    info = probe(src)
    cuts = scene_cuts(src, a.threshold)
    bounds = [0.0] + cuts + [info["duration"]]
    shots = [round(b - a_, 3) for a_, b in zip(bounds, bounds[1:]) if b - a_ > 0.04]

    report = {
        "file": str(src),
        **info,
        "cuts": cuts,
        "shot_count": len(shots),
        "shot_lengths": shots,
        "avg_shot_length": round(statistics.mean(shots), 2) if shots else None,
        "median_shot_length": round(statistics.median(shots), 2) if shots else None,
        "cuts_in_first_3s": [c for c in cuts if c < 3],
    }
    if info["has_audio"]:
        report["loudness"] = loudness(src)
        report["audio_hits"] = onsets(src)

    sheet(src, [i * 0.25 for i in range(12)], out / "opening.png", 6)
    mids = [round((x + y) / 2, 2) for x, y in zip(bounds, bounds[1:])][:40]
    sheet(src, mids, out / "shots.png", 8)
    sheet(src, [float(t) for t in range(int(info["duration"]))][:60], out / "timeline.png", 10)

    if info["has_audio"] and not a.no_transcribe:
        subprocess.run([sys.executable, str(HERE / "transcribe.py"), str(src), "--out", str(out)],
                       capture_output=True)

    (out / "report.json").write_text(json.dumps(report, indent=2))
    print(json.dumps({k: v for k, v in report.items() if k not in ("shot_lengths", "audio_hits")}, indent=2))
    print(f"\nWrote {out}/")


if __name__ == "__main__":
    main()
