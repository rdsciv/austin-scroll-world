#!/bin/bash
# Extract first + last frames from a dive clip for seam handoff.
# Usage:
#   bash scripts/03_extract_frames.sh farm
#   bash scripts/03_extract_frames.sh          # all NAMES
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
source scripts/00_config.sh

extract_one() {
  local n="$1"
  local src="$WORK/dive_${n}.mp4"
  if [ ! -f "$src" ]; then
    echo "missing $src" >&2
    return 1
  fi
  ffmpeg -v error -y -ss 0 -i "$src" -frames:v 1 -q:v 2 "$WORK/first_${n}.png"
  # -sseof seeks from end; 0.15s avoids a black last frame some encoders leave
  ffmpeg -v error -y -sseof -0.15 -i "$src" -frames:v 1 -q:v 2 "$WORK/last_${n}.png"
  echo "frames $n → first_${n}.png last_${n}.png"
  # Print duration / res for sanity
  ffprobe -v error -select_streams v:0 \
    -show_entries stream=width,height,duration \
    -of csv=p=0 "$src" | awk -F, -v n="$n" '{print "  " n ": " $1 "x" $2 "  ~" $3 "s"}'
}

if [ $# -ge 1 ]; then
  for n in "$@"; do extract_one "$n"; done
else
  for n in $NAMES; do
    [ -f "$WORK/dive_${n}.mp4" ] && extract_one "$n" || echo "skip $n (no dive mp4)"
  done
fi
