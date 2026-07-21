#!/bin/bash
# Materialize Pearl & Co. example prompts into work/ from examples/pearl-and-co/
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
source scripts/00_config.sh

EX="examples/pearl-and-co"
STYLE=$(tr '\n' ' ' < "$EX/STYLE.txt" | sed 's/  */ /g')

python3 - <<'PY' "$EX/sections.json" "$WORK" "$STYLE"
import json, sys
from pathlib import Path

sec_path, work, style = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
data = json.loads(sec_path.read_text())
work.mkdir(parents=True, exist_ok=True)

for i, s in enumerate(data["sections"]):
    still = f"""{style}
Subject: {s['subject']}.
"""
    (work / f"still_{s['id']}.txt").write_text(still.strip() + "\n")

    # Architecture A leg prompt — motion-handoff contract
    if i == 0:
        open_clause = (
            f"Begin from a wide establishing view of the diorama. "
            f"**Begin a slow, steady forward glide** into the scene toward {s['focal']}."
        )
    else:
        open_clause = (
            f"**Continue the same slow, steady forward glide.** "
            f"The camera moves into {s['label']} toward {s['focal']}."
        )

    mid = {
        "farm": "rising smoothly as the terraced hills reveal their full scale below",
        "kitchen": "pushing in close to the simmering pearls until steam nearly fills the frame, then easing gently back out",
        "shop": "sweeping in a slow half-orbit around the pour at the counter, keeping it centered, then continuing past it",
        "delivery": "tracking low and level alongside the scooters, foreground objects sliding past in parallax",
        "plaza": "climbing in a gentle arc over the courtyard, then swooping down toward the benches",
        "finale": "pushing in close to the hero cup until it nearly fills the frame, holding with subtle parallax",
    }.get(s["id"], "")

    mid_clause = f" {mid.capitalize()}." if mid else ""
    next_dir = (
        data["sections"][i + 1]["label"]
        if i + 1 < len(data["sections"])
        else "the glowing hero product"
    )

    dive = f"""Single continuous cinematic camera move, no cuts. {open_clause}{mid_clause}
**In the final second, settle back into a slow, steady forward glide toward {next_dir}.**
Soft matte clay diorama, tilt-shift miniature, warm light, palette taro cream caramel matcha plum.
Smooth, graceful, slow motion, subtle parallax. No text, no captions, no people faces in close-up.
"""
    (work / f"dive_{s['id']}.txt").write_text(dive.strip() + "\n")
    print(f"wrote still_{s['id']}.txt dive_{s['id']}.txt")

print("NAMES should be:", " ".join(s["id"] for s in data["sections"]))
PY

# Keep config in sync
export NAMES="farm kitchen shop delivery plaza finale"
echo "NAMES=\"$NAMES\"" > "$WORK/NAMES.env"
echo "Prompts ready in $WORK"
