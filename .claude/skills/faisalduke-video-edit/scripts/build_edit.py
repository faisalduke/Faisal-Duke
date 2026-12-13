#!/usr/bin/env python3
"""Build a DEUK edit: voice-over -> word timing -> graded shots -> Remotion plan.

  python build_edit.py PROJECT_DIR                 # voice from script.json / brand (ElevenLabs Faisal Duke by default)
  python build_edit.py PROJECT_DIR --voice take.m4a  # a real recording of the script
  python build_edit.py PROJECT_DIR --keep-shots    # reuse rendered shots (only when timing didn't change)

PROJECT_DIR holds script.json (see references/pipeline.md). Writes the plan to
<root>/remotion/src/edit/plan.json and media to <root>/remotion/public/edit/.
Run render_edit.sh to build and render in one go.
"""
import argparse
import difflib
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.request
import wave
from pathlib import Path

import numpy as np

SKILL = Path(__file__).resolve().parent.parent
FPS = 30
SR = 48000
GRADES = {
    # bright natural (phone footage, events, kitchens with good light)
    "natural": "eq=contrast=1.07:saturation=1.10:gamma=0.97,colortemperature=temperature=6000:mix=0.35,unsharp=5:5:0.4",
    # moody cinematic (dark set, warm highlights, crushed blacks)
    "moody": "eq=contrast=1.15:saturation=1.05:gamma=0.88:brightness=-0.03,colortemperature=temperature=4800:mix=0.5,"
             "curves=preset=strong_contrast,unsharp=5:5:0.4",
}


def sh(cmd):
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"command failed: {' '.join(map(str, cmd))}\n{r.stderr[-2000:]}")
    return r.stdout


def read_audio(path):
    out = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True)
    if out.returncode:
        sys.exit(f"cannot read audio {path}: {out.stderr.decode()[-500:]}")
    return np.frombuffer(out.stdout, dtype=np.float32)


def write_wav(path, x):
    pcm = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(SR), w.writeframes(pcm.tobytes())


def trim_silence(x, thresh=0.01):
    idx = np.where(np.abs(x) > thresh)[0]
    return x if not len(idx) else x[max(0, idx[0] - int(0.02 * SR)): idx[-1] + int(0.05 * SR)]


def tighten_pauses(x, max_pause=0.35, keep=0.18, thresh=0.012):
    """Shorten silences longer than max_pause to `keep` seconds (STYLE: no dead air)."""
    win = int(0.01 * SR)
    n = len(x) // win
    loud = np.abs(x[: n * win]).reshape(n, win).max(axis=1) > thresh
    out, i = [], 0
    while i < n:
        j = i
        while j < n and loud[j] == loud[i]:
            j += 1
        seg = x[i * win: j * win]
        if not loud[i] and (j - i) * 0.01 > max_pause and i > 0 and j < n:
            seg = seg[: int(keep * SR)]
        out.append(seg)
        i = j
    return np.concatenate(out + [x[n * win:]])


def norm_words(text):
    return re.findall(r"[a-z0-9']+", text.lower().replace("’", "'"))


# ---------- voice engines ----------

def voice_elevenlabs(spec, voice, proj):
    text = " ".join(l["vo"] for l in spec["lines"])
    body = {"text": text, "model_id": voice.get("model_id", "eleven_multilingual_v2"),
            "voice_settings": voice.get("settings", {})}
    key = hashlib.sha1(json.dumps([body, voice["voice_id"]], sort_keys=True).encode()).hexdigest()[:12]
    out = proj / "voice" / f"elevenlabs_{key}.mp3"
    if out.exists():
        print(f"voice: reusing {out.name} (script unchanged, no credits used)")
        return out
    out.parent.mkdir(exist_ok=True)
    url = (f"https://api.elevenlabs.io/v1/text-to-speech/{voice['voice_id']}"
           f"?output_format={voice.get('output_format', 'mp3_44100_128')}")
    # The API key is injected by the environment's network proxy (xi-api-key header).
    # Locally, set ELEVENLABS_API_KEY instead.
    headers = {"Content-Type": "application/json", "xi-api-key": os.environ.get("ELEVENLABS_API_KEY", "proxy-injected")}
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            out.write_bytes(r.read())
    except urllib.error.HTTPError as e:
        sys.exit(f"ElevenLabs error {e.code}: {e.read().decode()[:400]}")
    print(f"voice: generated {out.name} with ElevenLabs voice {voice.get('name', voice['voice_id'])}")
    return out


def voice_piper(spec, voice, proj, root):
    model = root / "voices" / f"{voice.get('piper_voice', 'en_US-ryan-high')}.onnx"
    parts, work = [], proj / "work"
    for i, line in enumerate(spec["lines"]):
        f = work / f"piper{i:02}.wav"
        subprocess.run([sys.executable, "-m", "piper", "-m", str(model), "-f", str(f), "--length-scale", "0.92"],
                       input=line["vo"].replace("...", ","), text=True, capture_output=True, check=True)
        parts += [trim_silence(read_audio(f)), np.zeros(int((0.12 + line.get("pause_after", 0)) * SR), np.float32)]
    out = work / "piper_vo.wav"
    write_wav(out, np.concatenate(parts))
    return out


# ---------- timing ----------

def transcribe(path, work, root):
    sh([sys.executable, SKILL / "scripts/transcribe.py", path, "--model", "small", "--language", "en", "--out", work])
    d = json.loads((work / f"{Path(path).stem}.words.json").read_text())
    return [w for s in d["segments"] for w in s["words"]]


def align(spec, heard):
    """Give every script word a time from the voice-over (fuzzy match, unmatched words interpolated),
    so captions show the script's exact words and cuts follow its lines."""
    toks = [{"line": i, "word": d, "norm": norm_words(d)[0]}
            for i, l in enumerate(spec["lines"]) for d in l["vo"].split() if norm_words(d)]
    flat = [(k, t) for k, w in enumerate(heard) for t in norm_words(w["word"])]
    sm = difflib.SequenceMatcher(a=[t["norm"] for t in toks], b=[t for _, t in flat], autojunk=False)
    for a, b, n in sm.get_matching_blocks():
        for j in range(n):
            w = heard[flat[b + j][0]]
            toks[a + j]["start"], toks[a + j]["end"] = w["start"], w["end"]
    matched = sum("start" in t for t in toks)
    if matched < 0.6 * len(toks):
        sys.exit(f"only {matched}/{len(toks)} script words were heard: does the recording follow script.json?")
    k = 0
    while k < len(toks):
        if "start" in toks[k]:
            k += 1
            continue
        j = k
        while j < len(toks) and "start" not in toks[j]:
            j += 1
        t0 = toks[k - 1]["end"] if k else max(0.0, toks[j]["start"] - 0.3 * (j - k))
        t1 = toks[j]["start"] if j < len(toks) else t0 + 0.3 * (j - k)
        for m in range(k, j):
            step = (t1 - t0) / (j - k)
            toks[m]["start"], toks[m]["end"] = t0 + step * (m - k), t0 + step * (m - k + 1)
        k = j
    return toks


# ---------- shots ----------

def find_clip(footage, name):
    for ext in ("", ".MOV", ".mov", ".MP4", ".mp4", ".m4v", ".mkv"):
        p = footage / f"{name}{ext}"
        if p.is_file():
            return p
    sys.exit(f"clip {name} not found in {footage}")


def duration(p):
    return float(json.loads(sh(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", p]))
                 ["format"]["duration"])


def has_audio(p):
    return "audio" in sh(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", p])


def render_shot(src, t_in, frames, dst, grade):
    dur = frames / FPS
    t_in = max(0.0, min(t_in, duration(src) - dur - 0.05))
    audio = ["-map", "0:a:0", "-c:a", "aac", "-b:a", "160k", "-ar", str(SR), "-ac", "2"] if has_audio(src) else ["-an"]
    sh(["ffmpeg", "-y", "-v", "error", "-ss", f"{t_in:.3f}", "-i", src, "-t", f"{dur:.4f}", "-map", "0:v:0",
        "-vf", f"scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps={FPS},{grade},format=yuv420p",
        "-frames:v", frames, "-c:v", "libx264", "-preset", "fast", "-crf", "17", "-g", "15", *audio, dst])


def make_sfx(dst):
    dst.mkdir(parents=True, exist_ok=True)
    if not (dst / "whoosh.wav").exists():
        sh(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "anoisesrc=d=0.45:c=pink:a=0.6", "-af",
            "highpass=f=300,lowpass=f=5000,afade=t=in:d=0.25:curve=exp,afade=t=out:st=0.25:d=0.2,aecho=0.6:0.4:40:0.25",
            "-ar", SR, dst / "whoosh.wav"])
    if not (dst / "hit.wav").exists():
        sh(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i",
            "aevalsrc='0.9*sin(2*PI*(55+90*exp(-25*t))*t)*exp(-7*t)':d=0.6:s=48000", dst / "hit.wav"])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("--voice", help="a recording of the script (audio or video file)")
    ap.add_argument("--root", default=os.environ.get("EDIT_ROOT", "/home/user"))
    ap.add_argument("--keep-shots", action="store_true")
    a = ap.parse_args()

    root, proj = Path(a.root), Path(a.project).resolve()
    spec = json.loads((proj / "script.json").read_text())
    brand = json.loads((SKILL / "assets/brand/brand.json").read_text())
    brand.update(spec.get("brand", {}))
    footage = root / spec.get("footage", "footage/raw")
    grade = GRADES[spec.get("look", "natural")]
    work = proj / "work"
    work.mkdir(exist_ok=True)
    public = root / "remotion/public/edit"
    plan_path = root / "remotion/src/edit/plan.json"
    public.mkdir(parents=True, exist_ok=True)

    # 1. voice-over
    voice = {**brand["voice"], **spec.get("voice", {})}
    if a.voice:
        src, label = Path(a.voice).resolve(), f"recording {a.voice}"
    elif voice["engine"] == "elevenlabs":
        src, label = voice_elevenlabs(spec, voice, proj), f"ElevenLabs {voice.get('name')}"
    else:
        src, label = voice_piper(spec, voice, proj, root), "Piper guide voice"
    vo = trim_silence(read_audio(src))
    if spec.get("tighten_pauses", True):
        vo = tighten_pauses(vo)
    vo = np.concatenate([np.zeros(int(0.15 * SR), np.float32), vo])
    write_wav(work / "vo.wav", vo)

    # 2. timing
    words = align(spec, transcribe(work / "vo.wav", work, root))
    spans = []
    for i in range(len(spec["lines"])):
        ws = [w for w in words if w["line"] == i]
        spans.append([ws[0]["start"], ws[-1]["end"]])

    # 3. cuts: a line's shots fill from its first word to the next line's first word
    story_end = spans[-1][1] + spec["lines"][-1].get("tail", 0.8)
    end_card = float(spec.get("end_card_seconds", brand.get("end_card_seconds", 1.6)))
    bounds = [0.0] + [s[0] for s in spans[1:]] + [story_end]
    bf = [round(b * FPS) for b in bounds]
    shots, n = [], 0
    for i, line in enumerate(spec["lines"]):
        k = len(line["shots"])
        cuts = [bf[i] + round(j * (bf[i + 1] - bf[i]) / k) for j in range(k + 1)]
        for j, (clip, t_in) in enumerate(line["shots"]):
            name = f"shot{n:02}.mp4"
            frames = cuts[j + 1] - cuts[j]
            if not (a.keep_shots and (public / name).exists()):
                render_shot(find_clip(footage, clip), t_in, frames, public / name, grade)
            shots.append({"src": f"edit/{name}", "clip": clip, "in": t_in, "from": cuts[j], "frames": frames,
                          "line": i, "whipIn": j == 0 and line.get("transition_in") == "whip",
                          "zoom": "punch" if n % 2 else "push"})
            n += 1
    for s, nxt in zip(shots, shots[1:]):
        s["whipOut"] = nxt["whipIn"]
    shots[-1]["whipOut"] = False

    # 4. captions (1-3 words) and emphasis words
    caps, cur, emph = [], [], []
    for k, w in enumerate(words):
        e = spec["lines"][w["line"]].get("emphasis")
        if e and w["norm"] == e["word"].lower() and not any(x["line"] == w["line"] for x in emph):
            if cur:
                caps.append(cur)
                cur = []
            emph.append({"text": e.get("text", e["word"].upper()), "from": round(w["start"] * FPS), "line": w["line"]})
            continue
        cur.append(w)
        nxt = words[k + 1] if k + 1 < len(words) else None
        if (len(cur) == 3 or re.search(r"[,:;!?…]$", w["word"]) or w["word"].endswith(".")
                or not nxt or nxt["line"] != w["line"] or nxt["start"] - w["end"] > 0.25):
            caps.append(cur)
            cur = []
    captions = [{"text": " ".join(x["word"] for x in c).replace("...", "").rstrip(".,:;"),
                 "from": round(c[0]["start"] * FPS), "to": round(c[-1]["end"] * FPS) + 2, "line": c[0]["line"]}
                for c in caps]
    for c, nxt in zip(captions, captions[1:]):
        if nxt["from"] - c["to"] < 8:
            c["to"] = nxt["from"]
    titles = [{"main": l["title"]["main"], "sub": l["title"].get("sub", ""), "from": bf[i], "to": bf[i + 1], "line": i}
              for i, l in enumerate(spec["lines"]) if l.get("title")]

    make_sfx(public / "sfx")
    shutil.copy(work / "vo.wav", public / "vo.wav")
    total = bf[-1] + round(end_card * FPS)
    plan = {"fps": FPS, "width": 1080, "height": 1920, "durationInFrames": total, "storyEnd": bf[-1],
            "brand": brand, "vo": "edit/vo.wav", "shots": shots, "captions": captions, "emphasis": emph,
            "titles": titles, "natVolume": spec.get("nat_volume", 0.16)}
    plan_path.parent.mkdir(parents=True, exist_ok=True)
    plan_path.write_text(json.dumps(plan, indent=1))
    print(f"{label}: voice-over {len(vo) / SR:.2f}s, {len(words)} words")
    print(f"timeline {total / FPS:.2f}s ({bf[-1] / FPS:.2f}s story + {end_card:.1f}s end card), {len(shots)} shots "
          f"(avg {bf[-1] / FPS / len(shots):.2f}s), {len(captions)} captions")


if __name__ == "__main__":
    main()
