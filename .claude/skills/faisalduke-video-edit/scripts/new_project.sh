#!/bin/bash
# Start a new edit:  bash new_project.sh <name> [footage folder, relative to ROOT]
set -e
SKILL="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="${EDIT_ROOT:-/home/user}"
NAME="$1"; [ -n "$NAME" ] || { echo "usage: new_project.sh <name> [footage_dir]"; exit 1; }
P="$ROOT/edits/$NAME"; mkdir -p "$P"
[ -f "$P/script.json" ] && { echo "$P/script.json already exists"; exit 0; }
sed "s|footage/raw|${2:-footage/$NAME}|" "$SKILL/assets/script_template.json" > "$P/script.json"
echo "created $P/script.json"
