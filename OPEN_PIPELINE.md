# scroll-world without Higgsfield

You do **not** need Higgsfield. The viral skill is three things glued together:

1. **Cohesive stills** (same style preamble every scene)
2. **Frame-locked camera clips** (next clip starts on the *actual* last frame of the previous)
3. **Scrub-ready MP4s** + the portable engine in `site/scrub-engine.js`

Higgsfield is only a convenience CLI for (1) and (2). Everything below is open or subscription-billed.

---

## What you already have

| Tool | Status | Role |
|------|--------|------|
| Codex CLI (ChatGPT login) | ✅ logged in | Scene stills via `image_gen` — **zero Higgsfield credits** |
| ffmpeg / ffprobe | ✅ | Frame extract + excellent scrub encode |
| Python + Pillow | ✅ | Mobile canvases, optional knockout |
| Grok / Imagine tools | available in this agent | Stills + single-image I2V (Architecture A) |
| Higgsfield | ❌ not needed | — |

---

## The open stack (recommended)

### A. Stills → Codex (or Grok Imagine)

Same model family the skill wants (`gpt-image` / Imagine). One style preamble, reused verbatim.

### B. Video → **Architecture A only** (continuous forward take)

This is the key unlock without Higgsfield:

| Architecture | Needs | Open-friendly? |
|--------------|-------|----------------|
| **A — forward chain** (recommended) | start frame only | ✅ almost every I2V API |
| B — dive + aerial connectors | start **and** end frame | only Kling/Seedance-class models |

Architecture A: leg 0 from still → extract last frame → leg 1 starts there → repeat.  
**No connectors.** Wire `connectors: []` and a small `crossfade: 0.08`. Seams stay frame-identical.

### C. I2V backends that work without Higgsfield

Pick **one** for the whole chain (mixing models = subtle pop at seams).

| Backend | Start frame | End frame | Notes |
|---------|-------------|-----------|-------|
| **[fal.ai](https://fal.ai) Kling** (`fal-ai/kling-video/v2.1/pro/image-to-video` or newer) | ✅ | ✅ (pro) | Best drop-in; paid API, free trial credits often |
| **fal.ai WAN / MiniMax / Luma** | ✅ | varies | Check model card for `end_image` |
| **Replicate** Kling / WAN | ✅ | varies | Same idea, different billing |
| **Grok `image_to_video`** | ✅ | ❌ | Free enough for previz / Arch A; 6–10s |
| **Local ComfyUI** (WAN 2.1 I2V, Hunyuan, CogVideoX) | ✅ | some workflows | Free if you have GPU; 48 GB Mac can try MPS/MLX but expect slow |
| **Runway / Luma API** | ✅ | keyframes on some tiers | Paid, high quality |

**For an excellent final film:** fal Kling Pro (or Runway) on Architecture A.  
**For free previz:** Grok `image_to_video` or fal free credits on a mini model.

---

## Project layout

```
scrollworld/
├── OPEN_PIPELINE.md          ← this file
├── skills/scroll-world/      ← upstream skill (prompts + seam rules)
├── work/                     ← prompts, raw stills, raw clips, frames
├── assets/                   ← site-ready webp + vid/
├── site/                     ← scrub-engine.js + index.html
└── scripts/
    ├── 00_config.sh          ← NAMES, paths, model choice
    ├── 01_gen_stills_codex.sh
    ├── 02_chain_arch_a.md    ← how to generate legs (API of your choice)
    ├── 03_extract_frames.sh
    ├── 04_encode_scrub.sh    ← the "excellent mp4" recipe
    ├── 05_encode_mobile.sh   ← optional 720p GOP-4 phone encodes
    └── knockout.py
```

---

## End-to-end recipe (excellent result)

### 0. Decide the world (5 min)

Write these once (see `skills/scroll-world/references/prompts.md`):

- **Subject** + one-line pitch  
- **Brand name**, **palette** (4–6 hex), **bg colour** (lightest), **accent**  
- **Style preamble** (byte-identical every still)  
- **5–7 sections** with `id`, subject, eyebrow, title, body, tags  
- **Desktop only** first (skip native 9:16 until the landscape chain is perfect)

### 1. Generate stills (Codex)

```bash
cd /Users/chilly/Projects/grok/scrollworld
source scripts/00_config.sh
# Write work/still_<id>.txt for each section, then:
bash scripts/01_gen_stills_codex.sh
```

Review PNGs in `work/`. Same angle, palette, light. Re-roll stragglers.

Convert posters:

```bash
for n in $NAMES; do
  cwebp -quiet -q 84 -resize 1800 0 "work/still_$n.png" -o "assets/$n.webp"
done
```

### 2. Generate camera legs (Architecture A)

For each section `i` in order:

1. **Start image**  
   - leg 0: `work/still_<first>.png`  
   - later legs: `work/last_<prev>.png` (real last frame from previous render)
2. **Prompt** — motion-handoff contract from `prompts.md` (bold clauses verbatim):
   - continue slow steady forward glide  
   - optional mid-leg move (orbit / crane / track)  
   - final second settles into slow forward drift toward the next doorway
3. **Duration** 8–10s, 16:9, no audio needed  
4. Save as `work/dive_<id>.mp4`  
5. Extract last frame **before** starting the next leg:

```bash
bash scripts/03_extract_frames.sh <id>
```

**Never** chain the next leg until you eyeball `work/last_<id>.png` — it must look like a calm forward glide, not a half-finished orbit.

#### fal.ai example (Kling I2V, start frame)

```bash
# export FAL_KEY=...
curl -sS -X POST "https://fal.run/fal-ai/kling-video/v2.1/standard/image-to-video" \
  -H "Authorization: Key $FAL_KEY" \
  -H "Content-Type: application/json" \
  -d "$(jq -n \
    --arg p "$(cat work/dive_farm.txt)" \
    --arg img "$(base64 -i work/still_farm.png | tr -d '\n')" \
    '{prompt:$p, image_url:("data:image/png;base64,"+$img), duration:"10", aspect_ratio:"16:9"}')"
# poll the request_id, download video.url → work/dive_farm.mp4
```

Model IDs change — check [fal model gallery](https://fal.ai/models) for current Kling / WAN paths. Prefer models that advertise **image-to-video** with a first-frame input.

#### Grok agent path

Ask the agent: “Generate Architecture A leg for scene X from `work/still_X.png` / `work/last_prev.png` with this prompt” using `image_to_video`. Save into `work/dive_X.mp4`.

### 3. Encode for scroll scrubbing (this is the “excellent mp4”)

Seekability comes from the engine’s **blob URLs**, not all-intra. Encode **native resolution**, light sharpen, small GOP, no audio, faststart:

```bash
bash scripts/04_encode_scrub.sh
```

Recipe (do not downscale the desktop master):

```bash
ffmpeg -i work/dive_NAME.mp4 -an \
  -vf "unsharp=5:5:0.8:5:5:0.0" \
  -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p \
  -g 8 -keyint_min 8 -sc_threshold 0 \
  -movflags +faststart \
  assets/vid/NAME.mp4
```

| Setting | Why |
|---------|-----|
| `crf 20` + `preset slow` | sharp, not mushy |
| `unsharp=…0.8` | counters I2V softness |
| `-g 8` | cheap seeks via blob (~8 MB / 8s, not 25 MB all-intra) |
| `-an` + `faststart` | mute + progressive download |
| no upscale | encode what the model actually output |

Optional phone siblings (`assets/vid/NAME-m.mp4`):

```bash
bash scripts/05_encode_mobile.sh
```

720p-tall or 720-wide, `-g 4`, `crf 23`. Prefer **native 9:16 re-renders** if you care about mobile; crop is a stopgap only.

### 4. Wire the page

Edit `site/index.html`:

- one `sections[]` entry per scene  
- `clip: 'assets/vid/<id>.mp4'`, `still: 'assets/<id>.webp'`  
- **`connectors: []`** (Architecture A)  
- `crossfade: 0.08` (or engine default)  
- theme CSS vars to your bg / ink / accent  

Serve with something that isn’t broken (any static server is fine — blob seek means byte-range is not required):

```bash
cd site && python3 -m http.server 8765
# open http://localhost:8765
```

Symlink or copy assets next to the HTML:

```bash
cd site && ln -sfn ../assets assets
```

### 5. QA the seams

- Scroll slowly across each handoff: no pop, no “rewind” stutter  
- If pop: you used a still instead of the previous leg’s **actual** last frame  
- If stutter: camera velocity reversed across a seam — re-roll that leg with the settle-forward clause  
- DevTools: `video.seekable.end(0) > 0` after load  
- Fast flick on phone: need `-m.mp4` + engine seek coalescing  

---

## Cost sketch (N scenes, Architecture A)

| Piece | Count | Typical |
|-------|-------|---------|
| Stills | N | Codex / ChatGPT usage (you’re already logged in) |
| Video legs | N sequential | fal ~$0.05–0.40/s depending on model — budget ~$5–40 for 5×10s |
| Encode | free | local ffmpeg |
| Mobile native 9:16 | +N legs | doubles video spend |

Draft first on a cheap model, approve the journey, re-render final legs on the good model **with the same start-frame chain**.

---

## Quality checklist (excellent)

- [ ] One style preamble, one video model, one palette  
- [ ] Stills reviewed before any video  
- [ ] Architecture A; each next start = previous **rendered** last frame  
- [ ] Last-frame eyeball before chaining  
- [ ] Desktop encode: native res, crf≤20, unsharp, g=8, no audio, faststart  
- [ ] Focal subjects centred (object-fit: cover crops edges)  
- [ ] No people in spa/bedroom prompts if your I2V has a touchy NSFW filter  
- [ ] Engine blob scrub; reduced-motion still works  

---

## When to pay for Kling/Seedance-class models

- You insist on Architecture **B** (diorama dive + aerial hop between islands)  
- You need true start+end dual conditioning for connectors  
- fal Kling Pro / official Kling API / Seedance via a third-party API  

Otherwise Architecture A + any solid start-frame I2V is the open path the skill itself recommends for grounded walkthroughs.
