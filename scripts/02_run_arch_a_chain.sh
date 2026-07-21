#!/bin/bash
# Architecture A: sequential forward legs via fal.ai.
# Requires FAL_KEY, stills in work/still_*.png, prompts work/dive_*.txt
#
# Flow per section:
#   start = first still | previous last frame
#   generate dive_N.mp4
#   extract last frame → feeds next leg
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
source scripts/00_config.sh

if [ -z "${FAL_KEY:-}${FAL_API_KEY:-}" ]; then
  echo "export FAL_KEY=... first (https://fal.ai/dashboard/keys)" >&2
  exit 2
fi

prev=""
for n in $NAMES; do
  dive_prompt="$WORK/dive_${n}.txt"
  out="$WORK/dive_${n}.mp4"
  if [ ! -f "$dive_prompt" ]; then
    echo "missing $dive_prompt" >&2
    exit 1
  fi

  if [ -z "$prev" ]; then
    start="$WORK/still_${n}.png"
  else
    start="$WORK/last_${prev}.png"
    if [ ! -f "$start" ]; then
      echo "missing $start — extract frames for $prev first" >&2
      exit 1
    fi
  fi

  if [ -f "$out" ]; then
    echo "skip gen $n (exists); extracting frames"
  else
    echo "=== leg $n  start=$(basename "$start") ==="
    python3 scripts/gen_leg_fal.py \
      --start "$start" \
      --prompt-file "$dive_prompt" \
      --out "$out" \
      --duration "${LEG_DURATION:-10}"
  fi

  bash scripts/03_extract_frames.sh "$n"

  echo ">>> Review $WORK/last_${n}.png before continuing (should look like a calm forward glide)."
  echo "    Press Enter to continue, or Ctrl-C to re-roll this leg (delete $out and re-run)."
  read -r _

  prev="$n"
done

echo "All legs done. Next: bash scripts/04_encode_scrub.sh"
