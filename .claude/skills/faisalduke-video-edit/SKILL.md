---
name: faisalduke-video-edit
description: Faisal Duke's video editing system for his food brand DEUK ("Food Redefine"). It covers the red-on-black DEUK logo, the #FF0000 palette and Montserrat type, the short-form edit style rules, his ElevenLabs "Faisal Duke" narrator voice, and a tested footage-to-MP4 pipeline (Whisper word timing, FFmpeg, Remotion, -14 LUFS). Use this skill whenever Faisal, or anyone working on DEUK or faisalduke content, asks to edit, cut, caption, script, voice or re-render a video. That includes TikTok, Reels and Shorts, cooking or competition footage, a Google Drive folder of clips, adding the DEUK logo or brand, changing a voice-over, or studying reference videos for style, even if they don't say "skill" or "DEUK".
---

# DEUK video edits (Faisal Duke)

Turn raw footage into a branded vertical video: script, then Faisal's ElevenLabs voice, then word-timed captions, fast cuts and the DEUK end card. The pipeline is tested end to end; follow it rather than rebuilding the tooling.

Before writing anything, read the reference you need:
- `references/brand.md`: logo files, colours, type, logo rules, voice, tone. Read it before any on-screen design decision.
- `references/style.md`: pacing, hook, caption, colour and sound targets. Read it before scripting or picking shots.
- `references/pipeline.md`: script.json fields, commands, getting footage in, checks, and fixes for network or tool errors. Read it when running the pipeline or when something fails.

`S` below means this skill's `scripts/` folder. ROOT is the workspace (default `/home/user`).

## Workflow

### 1. Set up (each new machine or session)
`bash $S/setup_workspace.sh`. It installs only what's missing (FFmpeg, faster-whisper, yt-dlp, the PyAV pin, the Remotion project and browser config), copies the brand fonts and logos, and registers the `DeukEdit` composition. Cloud sessions are ephemeral, so assume nothing survived from last time.

### 2. Understand the footage before writing a word
Get the clips into `footage/<project>/` (Drive-folder recipe in pipeline.md §4). Then:
- Catalogue each clip's duration and orientation, make 540x960 proxies and an 8-frame sheet per clip, and **look at the sheets**. Name what happens in each clip.
- Transcribe the proxies (`$S/transcribe.py`) to find soundbites worth keeping.
- Pull out facts the footage proves (certificate text, event banners, dish components). The script may only claim what the footage shows or the user told you. If something matters but is uncertain (who is on stage, what a rule was), use it carefully and list it under "Check before posting".

### 3. Write the script and the shot plan
- `bash $S/new_project.sh <name> footage/<name>`, then fill in `edits/<name>/script.json`. Also write a `script.md` table (line, on-screen text, shots) with a "Check before posting" list.
- Follow the style.md story shape and one of its hooks. Lines of 3 to 9 words, first person as Faisal when he's on camera, 25 to 45 s total (about 4 words a second).
- Give each line 1 to 4 shots, so the average lands around 1 s. Choose in-points from the frame sheets so the picture matches the words (say "salmon" over salmon). Use 1 or 2 `emphasis` words, an optional `title` on line 2, and 2 to 4 `whip` transitions at section changes.

### 4. Build and render
`bash $S/render_edit.sh edits/<name>`. It generates the voice with ElevenLabs Faisal Duke (cached), tightens pauses, aligns every script word to the audio, cuts and grades each shot from the original files, renders `DeukEdit` and normalises to -14 LUFS. Output: `edits/<name>/out/<name>.mp4`. If the user supplies their own recording, pass it as the second argument.

### 5. Check before showing (pipeline.md §6)
Measure the render (shot count and average, loudness), look at a frame from every shot, and transcribe the audio. Fix what's off (a wrong in-point, an emphasis word over a face, a mis-heard word in the voice) and re-render. Send the MP4 with a short summary: length, shot pacing, the voice used, anything to verify, and that music should be added at upload.

### 6. Keep the work
Commit script.json, script.md and any skill improvements (`git` in ROOT). Footage, renders, voice takes and `remotion/public/edit/` are kept out of git. Tell the user that cloud workspaces are temporary, and offer to push.

## Brand at a glance
- **Colour:** DEUK red `#FF0000` as the single accent (emphasis words, subtitles, logo), white captions, black end card.
- **Type:** Montserrat. Captions 800 white; emphasis 900 uppercase, wide-spaced like "D E U K".
- **Logo:** every video ends on the red logo over black (1.6 s). The corner watermark is optional (`"brand": {"watermark": true}`).
- **Voice:** ElevenLabs `wIOy9I1bihjojZYDXcWh` (Faisal Duke), `eleven_multilingual_v2`.

## Things that went wrong before (so they don't again)
- **Whisper misspellings:** Whisper mishears TTS words ("medal" as "metal", "Rule one" as "Roll one"). The captions use the script's own words. If the *audio* itself is ambiguous, reword the line ("First rule").
- **Picture/word mismatch:** check that each line's first shot shows what its words name.
- **Emphasis over faces:** emphasis text sits near the top (11%) so it doesn't cover faces.
- **TV and film audio:** reference videos may contain TV or film audio. Never reuse it, or the references' logos or catchphrases.
- **Footage owner:** footage may come from a teammate's Drive. It's still Faisal's content to edit, but never publish anything for him. Deliver files only.
