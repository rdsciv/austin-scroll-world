#!/bin/bash
# Excellent scroll-scrub MP4 encode (desktop master).
# Matches scroll-world skill Step 6: native res, unsharp, crf 20, GOP 8, no audio, faststart.
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
source scripts/00_config.sh

enc() {
  local src="$1" dst="$2"
  if [ ! -f "$src" ]; then
    echo "skip missing $src" >&2
    return 0
  fi
  ffmpeg -v error -y -i "$src" -an \
    -vf "unsharp=5:5:0.8:5:5:0.0" \
    -c:v libx264 -preset "${ENC_PRESET}" -crf "${ENC_CRF}" -pix_fmt yuv420p \
    -g "${ENC_GOP}" -keyint_min "${ENC_GOP}" -sc_threshold 0 \
    -movflags +faststart \
    "$dst"
  local size
  size=$(du -h "$dst" | cut -f1)
  local probe
  probe=$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "$dst")
  echo "enc $dst  $probe  $size"
}

mkdir -p "$ASSETS/vid"

for n in $NAMES; do
  enc "$WORK/dive_${n}.mp4" "$ASSETS/vid/${n}.mp4"
done

# Architecture B connectors if present
i=0
for f in "$WORK"/conn_*.mp4; do
  [ -e "$f" ] || continue
  i=$((i + 1))
  enc "$f" "$ASSETS/vid/conn${i}.mp4"
done

echo "done — desktop masters in $ASSETS/vid/"
