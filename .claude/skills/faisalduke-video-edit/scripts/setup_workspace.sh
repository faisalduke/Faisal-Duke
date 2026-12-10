#!/bin/bash
# Make a workspace ready for DEUK edits. Safe to re-run; it only does what's missing.
#   bash setup_workspace.sh [ROOT]      (default ROOT=/home/user)
set -e
SKILL="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="${1:-${EDIT_ROOT:-/home/user}}"
cd "$ROOT"
say() { printf '• %s\n' "$*"; }

command -v ffmpeg >/dev/null || { say "installing ffmpeg"; apt-get install -y -q ffmpeg >/dev/null; }
if [ ! -x .venv/bin/python ]; then say "creating .venv"; (command -v uv >/dev/null && uv venv -q .venv) || python3 -m venv .venv; fi
PIP=".venv/bin/python -m pip install -q"; command -v uv >/dev/null && PIP="uv pip install -q --python .venv/bin/python"
.venv/bin/python -c "import faster_whisper, yt_dlp" 2>/dev/null || { say "installing faster-whisper, yt-dlp"; $PIP faster-whisper yt-dlp "av<17"; }
.venv/bin/python -c "import av, sys; sys.exit(int(av.__version__.split('.')[0]) >= 17)" || { say "pinning PyAV < 17"; $PIP "av<17"; }

if [ ! -f remotion/package.json ]; then say "creating Remotion project"; npx -y create-video@latest --yes --blank remotion >/dev/null; (cd remotion && npm install -s); fi
[ -d remotion/node_modules ] || (cd remotion && npm install -s)
grep -q setBrowserExecutable remotion/remotion.config.ts || [ ! -e /opt/pw-browsers/chromium ] || cat >> remotion/remotion.config.ts <<'CFG'

// Use the machine's Chromium when Remotion's own browser download is blocked.
if (require("fs").existsSync("/opt/pw-browsers/chromium")) {
  Config.setBrowserExecutable("/opt/pw-browsers/chromium");
}
CFG

mkdir -p remotion/public/fonts remotion/public/brand remotion/src/edit
cp "$SKILL"/assets/fonts/*.woff2 remotion/public/fonts/
cp "$SKILL"/assets/brand/*.png remotion/public/brand/
cp "$SKILL"/assets/remotion/DeukEdit.tsx remotion/src/edit/DeukEdit.tsx
[ -f remotion/src/edit/plan.json ] || echo '{"fps":30,"width":1080,"height":1920,"durationInFrames":30,"storyEnd":0,"brand":'"$(cat "$SKILL/assets/brand/brand.json")"',"vo":"edit/vo.wav","shots":[],"captions":[],"emphasis":[],"titles":[],"natVolume":0.16}' > remotion/src/edit/plan.json
if ! grep -q DeukEdit remotion/src/Root.tsx; then
  say "registering DeukEdit composition"
  python3 - remotion/src/Root.tsx <<'PY'
import sys
p = sys.argv[1]; s = open(p).read()
head = ('import { Composition as DeukComposition } from "remotion";\n'
        'import { DeukEdit, type Plan as DeukPlan } from "./edit/DeukEdit";\n'
        'import rawDeukPlan from "./edit/plan.json";\n'
        'const deukPlan = rawDeukPlan as unknown as DeukPlan;\n')
comp = ('      <DeukComposition id="DeukEdit" component={DeukEdit} durationInFrames={deukPlan.durationInFrames}'
        ' fps={deukPlan.fps} width={deukPlan.width} height={deukPlan.height} />\n    ')
i = s.rfind("</>")
if i == -1:
    sys.exit("could not find the fragment in Root.tsx: register DeukEdit by hand")
open(p, "w").write(head + s[:i] + comp + s[i:])
PY
fi
for d in footage edits; do mkdir -p $d; done
grep -qs '^/footage/' .gitignore || printf '/footage/\n/edits/*/work/\n/edits/*/out/\n/edits/*/voice/\n/remotion/public/edit/\n' >> .gitignore
say "workspace ready at $ROOT (composition: DeukEdit)"
