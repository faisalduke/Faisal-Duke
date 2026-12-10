# Pipeline reference

## Contents
1. Workspace layout
2. script.json fields
3. Commands
4. Getting footage in
5. Voice options
6. Checking a render
7. Troubleshooting (network, tools)

## 1. Workspace layout (ROOT, default `/home/user`, override with `EDIT_ROOT`)
```
ROOT/
├── .venv/                    faster-whisper, yt-dlp, (optional) piper-tts
├── remotion/                 Remotion project; DeukEdit composition in src/edit/
│   ├── src/edit/DeukEdit.tsx copied from the skill on every render (don't hand-edit there; edit the skill's copy)
│   ├── src/edit/plan.json    written by build_edit.py: the active edit's timeline
│   └── public/{fonts,brand,edit}/
├── footage/<project>/        raw clips (kept out of git)
├── references/               reference videos + analysis/ (videos kept out of git)
└── edits/<project>/
    ├── script.json           the edit: lines, shots, emphasis, look
    ├── script.md             human-readable script table + things to check
    ├── voice/                cached ElevenLabs takes (named by a hash of the text and settings)
    ├── work/                 vo.wav, transcripts
    └── out/<project>.mp4     final render
```

## 2. script.json fields
```jsonc
{
  "title": "From the kitchen to the stage",
  "footage": "footage/raw",          // folder of clips, relative to ROOT
  "look": "natural",                 // or "moody"
  "nat_volume": 0.16,                // footage sound under the voice (optional)
  "end_card_seconds": 1.6,           // optional override; 0 = no logo end card
  "tighten_pauses": true,            // shorten pauses over 0.35 s in the voice-over
  "brand": {"watermark": true},      // optional overrides of assets/brand/brand.json
  "voice": {"engine": "piper"},      // optional; default is ElevenLabs Faisal Duke from brand.json
  "lines": [
    {
      "vo": "This silver medal came out of a supermarket.",   // one spoken line
      "emphasis": {"word": "silver", "text": "SILVER"},     // optional big red word, on its first occurrence in this line
      "title": {"main": "DARI DAPUR KE PENTAS", "sub": "Lotus's Chef Challenge 2026"}, // optional title card over this line (replaces its captions)
      "transition_in": "whip",                               // optional whip + whoosh into this line
      "pause_after": 0.25,                                   // optional, Piper only
      "tail": 1.2,                                           // last line only: hold after the last word, before the end card
      "shots": [["IMG_4207", 0.6], ["IMG_4127", 0.2]]       // [clip name without extension, in-point seconds]; split evenly across the line
    }
  ]
}
```
How timing works: each line's shots fill the time from that line's first spoken word to the next line's first word, divided evenly. More shots in a line means faster cutting there. The in-point is clamped so a shot never runs past its clip's end.

## 3. Commands
All skill scripts live in the skill's `scripts/` folder (call it `$S`).
```bash
bash $S/setup_workspace.sh                         # once per machine/session; idempotent
bash $S/new_project.sh my-edit footage/my-edit     # script.json template in edits/my-edit/
.venv/bin/python $S/transcribe.py clip.mp4 --language en   # words.json + .srt
.venv/bin/python $S/analyze_reference.py ref.mp4   # cuts, shot lengths, loudness, frame sheets
bash $S/render_edit.sh edits/my-edit               # build + render + -14 LUFS (ElevenLabs voice)
bash $S/render_edit.sh edits/my-edit take.m4a      # same, with a real recording of the script
```
A render of a 30 s edit takes about 4 minutes on 4 CPUs (most of it Remotion). `build_edit.py --keep-shots` skips re-cutting shots, but only use it when the voice-over timing hasn't changed, or shots will have the wrong length.

## 4. Getting footage in
- **Google Drive folder shared "anyone with the link":** list the files with the Google Drive connector (`'<folderId>' in ancestors`), then download each with
  `curl -sSL --fail -o NAME "https://drive.usercontent.google.com/download?id=<fileId>&export=download&confirm=t"` (run them in parallel with `xargs -P 6`). The Drive connector's own download returns base64 into context, which is unusable for video. Needs hosts `drive.usercontent.google.com` and `drive.google.com`.
- **Reference videos:** `.venv/bin/yt-dlp -o "references/ref%(autonumber)s_%(id)s.%(ext)s" URL`. Some TikToks serve audio only from `v19.tiktokcdn-us.com`. If a download is silent, fetch the `h264_...` format (`yt-dlp -F URL`) and copy its audio onto the video with `ffmpeg -map 0:v -map 1:a -c copy`.
- **First look at new footage:** make 540x960 proxies plus an 8-frame sheet per clip, then transcribe the proxies to find usable soundbites (see SKILL.md step 2).

## 5. Voice options
1. **ElevenLabs, Faisal Duke (default):** `brand.json → voice`. The key is a network secret on the cloud environment (header `xi-api-key` for `api.elevenlabs.io`) that the proxy injects. Locally, export `ELEVENLABS_API_KEY`. The key can generate speech but has no `voices_read` permission, so use the voice ID, not a name search. Takes are cached by text and settings, so re-rendering an unchanged script costs no credits.
2. **A real recording:** `render_edit.sh <project> take.m4a`. The recording must follow script.json (small slips are fine; under 60% of script words matched aborts).
3. **Piper guide voice (offline fallback):** `"voice": {"engine": "piper"}` needs `piper-tts` in .venv and `ROOT/voices/en_US-ryan-high.onnx` (+ `.onnx.json`) from `huggingface.co/rhasspy/piper-voices`.

## 6. Checking a render (do this before showing it)
```bash
.venv/bin/python $S/analyze_reference.py edits/my-edit/out/my-edit.mp4   # copy it somewhere first to keep analysis out of out/
```
- **Shots:** `shot_count` and `avg_shot_length` should land in the style targets.
- **Loudness:** about -14 LUFS (the render's two-pass loudnorm gets within 0.3 dB).
- **Frames:** look at `shots.png`. Check the emphasis words don't cover faces, the captions are readable, the right clip is on each line, and the end card shows the logo.
- **Voice:** transcribe the render. Every script line should be heard (sound-alike spellings in the transcript don't matter; the captions use the script's words).

## 7. Troubleshooting
| Symptom | Fix |
|---|---|
| `403 ... agent proxy: no rule or network setting allows this host` | The cloud environment blocks the host. Exact hosts can be added with the environment tools, after the user approves. Wildcards (YouTube `*.googlevideo.com`, TikTok `*.tiktokcdn.com`) only via the environment's Settings |
| A settings update is refused because of an existing malformed entry (for example a trailing dot) | Remove that entry in the same update and tell the user |
| Whisper crashes with `unexpected keyword argument 'metadata_errors'` | PyAV too new: `uv pip install --python .venv/bin/python "av<17"` |
| Whisper model download fails | It comes from `huggingface.co` (plus `cdn-lfs.hf.co`, `cas-bridge.xethub.hf.co`, `cas-server.xethub.hf.co`, `transfer.xethub.hf.co`, `us.aws.cdn.hf.co`) |
| Remotion can't download a browser | `remotion.config.ts` points to `/opt/pw-browsers/chromium` (setup does this) |
| ElevenLabs 403 `output_format_not_allowed` | Use `mp3_44100_128` (192 kbps needs the Creator tier) |
| ElevenLabs 401/403 `missing_permissions voices_read` | Expected. Use the voice ID directly |
| PyTorch download blocked | Not needed: faster-whisper uses CTranslate2 |
