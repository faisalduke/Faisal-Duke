#!/bin/bash
# Build + render + loudness for a DEUK edit.
#   bash render_edit.sh <project_dir> [voice_recording]
# Output: <project_dir>/out/<name>.mp4  (1080x1920, 30 fps, -14 LUFS, -1 dBTP)
set -e
SKILL="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="${EDIT_ROOT:-/home/user}"
P="$(realpath "$1")"; NAME="$(basename "$P")"
VOICE=""; [ -n "$2" ] && VOICE="--voice $(realpath "$2")"
cp "$SKILL/assets/remotion/DeukEdit.tsx" "$ROOT/remotion/src/edit/DeukEdit.tsx"
KEEP=""; [ -n "$KEEP_SHOTS" ] && KEEP="--keep-shots"   # KEEP_SHOTS=1: reuse cut shots (graphics-only changes, same voice)
"$ROOT/.venv/bin/python" "$SKILL/scripts/build_edit.py" "$P" --root "$ROOT" $VOICE $KEEP
mkdir -p "$P/out"
(cd "$ROOT/remotion" && npx remotion render DeukEdit "$P/out/raw.mp4" --log=error)
M=$(ffmpeg -hide_banner -i "$P/out/raw.mp4" -af loudnorm=I=-14:TP=-1:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
get() { echo "$M" | grep "\"$1\"" | sed 's/.*: "\(.*\)".*/\1/'; }
ffmpeg -y -v error -i "$P/out/raw.mp4" -c:v copy \
  -af "loudnorm=I=-14:TP=-1:LRA=11:measured_I=$(get input_i):measured_TP=$(get input_tp):measured_LRA=$(get input_lra):measured_thresh=$(get input_thresh):offset=$(get target_offset):linear=true" \
  -ar 48000 -c:a aac -b:a 192k -movflags +faststart "$P/out/$NAME.mp4"
echo "Done: $P/out/$NAME.mp4"
