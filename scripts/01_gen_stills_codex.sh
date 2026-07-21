#!/bin/bash
# Generate scene stills via Codex image_gen (ChatGPT subscription).
# Prerequisites: codex login, prompt files at work/still_<name>.txt
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
source scripts/00_config.sh

if ! command -v codex >/dev/null; then
  echo "codex CLI not found" >&2
  exit 1
fi

gen_one() {
  local n="$1"
  local prompt_file="$WORK/still_${n}.txt"
  if [ ! -f "$prompt_file" ]; then
    echo "missing $prompt_file — write the still prompt first" >&2
    return 1
  fi
  if [ -f "$WORK/still_${n}.png" ]; then
    echo "skip $n (still_${n}.png exists)"
    return 0
  fi
  echo "=== generating still: $n ==="
  # Prompt before flags that consume remaining args; single-quote $imagegen so shell doesn't expand it
  codex exec -C "$WORK" -s workspace-write --skip-git-repo-check \
    'Use the image generation tool ($imagegen) to generate: '"$(cat "$prompt_file")"' Wide 3:2 landscape, high resolution. Save it as ./still_'"$n"'.png. Do not do anything else.' \
    > "$WORK/still_${n}.codex.log" 2>&1 || true
  if [ -f "$WORK/still_${n}.png" ]; then
    echo "still $n ok"
  else
    echo "still $n FAIL — see $WORK/still_${n}.codex.log" >&2
    return 1
  fi
}

# Run a few at a time (Codex rate limits)
count=0
for n in $NAMES; do
  gen_one "$n" &
  count=$((count + 1))
  if [ "$count" -ge 2 ]; then
    wait
    count=0
  fi
done
wait

echo "--- stills ---"
for n in $NAMES; do
  if [ -f "$WORK/still_${n}.png" ]; then
    ls -lh "$WORK/still_${n}.png"
  else
    echo "MISSING still_${n}.png"
  fi
done
