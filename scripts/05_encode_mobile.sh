#!/bin/bash
# Phone-friendly sibling encodes (stopgap centre-scale, not native 9:16).
# Tighter GOP = cheaper seeks on phone decoders. Wire as clipMobile / connectorsMobile.
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
source scripts/00_config.sh

encm() {
  local src="$1" dst="$2"
  if [ ! -f "$src" ]; then
    echo "skip missing $src" >&2
    return 0
  fi
  # scale height to 720 keep aspect; if source is already portrait, still works
  ffmpeg -v error -y -i "$src" -an \
    -vf "scale=-2:${MOBILE_HEIGHT},unsharp=5:5:0.6:5:5:0.0" \
    -c:v libx264 -preset "${ENC_PRESET}" -crf "${MOBILE_CRF}" -pix_fmt yuv420p \
    -g "${MOBILE_GOP}" -keyint_min "${MOBILE_GOP}" -sc_threshold 0 \
    -movflags +faststart \
    "$dst"
  echo "encm $dst $(du -h "$dst" | cut -f1)"
}

mkdir -p "$ASSETS/vid"

for n in $NAMES; do
  encm "$WORK/dive_${n}.mp4" "$ASSETS/vid/${n}-m.mp4"
done

i=0
for f in "$WORK"/conn_*.mp4; do
  [ -e "$f" ] || continue
  i=$((i + 1))
  encm "$f" "$ASSETS/vid/conn${i}-m.mp4"
done

echo "done — mobile siblings (*-m.mp4). Prefer native 9:16 re-renders when budget allows."
