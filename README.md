# Austin, TX — Scroll World

**Scroll to fly through a day in Austin.**  
A clay-diorama scroll cinematic: Lady Bird Lake → breakfast tacos → BBQ → South Congress → live music → Congress Avenue bats → skyline.

<p align="center">
  <img src="docs/assets/stills/bats.png" alt="Congress Avenue bats clay diorama at dusk" width="900" />
</p>

<p align="center">
  <strong><a href="https://rdsciv.github.io/austin-scroll-world/">▶ Live demo (GitHub Pages)</a></strong>
  &nbsp;·&nbsp;
  <a href="https://rdsciv.github.io/austin-scroll-world/stills.html">Scene stills</a>
</p>

---

## What it is

Inspired by the viral [scroll-world](https://github.com/oso95/scroll-world) skill — an immersive **scroll-scrubbed** landing page where scroll position drives a pre-rendered camera through a continuous miniature world. No Higgsfield required for this build: cohesive AI stills + cinematic push-in encodes + the portable scrub engine.

| | |
|--|--|
| **Art** | Soft matte clay isometric dioramas |
| **Palette** | Burnt orange · limestone · turquoise · coral · oak · dusk navy |
| **Clips** | 7 × 10s · 1080p · scrub-optimized H.264 |
| **Engine** | Vanilla JS blob-seek scrubber (framework-agnostic) |
| **Weather** | Live Austin atmosphere via [Open-Meteo](https://open-meteo.com/) (no API key) |

### Live weather atmosphere

The page pulls **current conditions for Austin, TX** and layers:

| Mood | Effect |
|------|--------|
| Drizzle / rain / heavy rain | Canvas rain + cool veil |
| Thunderstorm | Rain + lightning flashes + synthesized thunder |
| Snow | Soft falling flakes |
| Fog | Drift mist overlay |
| Overcast / partly cloudy | Subtle sky dimming |

A small **weather badge** (top-right / bottom on phones) shows the live label, temp °C/°F, and precip. Refreshes every 10 minutes. Respects `prefers-reduced-motion` (no particles).

**Demo overrides** (force a mood without waiting on the sky):

```
https://rdsciv.github.io/austin-scroll-world/?wx=rain
https://rdsciv.github.io/austin-scroll-world/?wx=storm
https://rdsciv.github.io/austin-scroll-world/?wx=snow
https://rdsciv.github.io/austin-scroll-world/?wx=fog
```

Also: `drizzle`, `heavy`, `cloudy`, `clear`. First click unlocks audio for thunder.

---

## The journey

| # | Scene | Line |
|---|--------|------|
| 1 | **Lady Bird Lake** | The city starts on the lake. |
| 2 | **Breakfast Tacos** | Breakfast tacos first. |
| 3 | **BBQ Pit** | Where the smoke does the talking. |
| 4 | **South Congress** | SoCo does its own thing. |
| 5 | **Live Music** | Every night has a stage. |
| 6 | **Congress Bats** | 1.5 million neighbors take flight. |
| 7 | **Skyline** | Austin, all lit up. |

<p align="center">
  <img src="docs/assets/stills/lake.png" alt="Lady Bird Lake clay diorama" width="420" />
  &nbsp;
  <img src="docs/assets/stills/skyline.png" alt="Austin skyline clay diorama at blue hour" width="420" />
</p>

---

## Try it locally

```bash
git clone https://github.com/rdsciv/austin-scroll-world.git
cd austin-scroll-world
cd docs && python3 -m http.server 8765
# open http://127.0.0.1:8765
```

The site lives under `docs/` (GitHub Pages source). Assets are relative (`assets/vid/*.mp4`, `assets/*.webp`).

---

## How the scrub works

1. **Stills** — one cohesive clay scene per beat (shared style preamble + palette).
2. **Dives** — each still becomes a 10s forward camera push (encode recipe: native 1080p, light unsharp, `crf 18`, GOP 8, no audio, `+faststart`).
3. **Engine** — `scrub-engine.js` maps scroll → `video.currentTime` with blob URLs (fully seekable), seam crossfades, mobile variants, reduced-motion fallback.

Excellent MP4 recipe (also in `scripts/04_encode_scrub.sh`):

```bash
ffmpeg -i dive.mp4 -an -vf "unsharp=5:5:0.8:5:5:0.0" \
  -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p \
  -g 8 -keyint_min 8 -sc_threshold 0 -movflags +faststart \
  out.mp4
```

---

## Repo layout

```
docs/                 ← GitHub Pages site (index + assets + engine)
  index.html
  stills.html
  scrub-engine.js
  assets/
    *.webp            posters
    stills/           full PNG stills
    vid/              1080p + mobile *-m.mp4 clips
examples/austin-tx/   brand kit + section copy
scripts/              open pipeline (Codex stills, fal I2V, encode)
skills/scroll-world/  upstream skill reference
OPEN_PIPELINE.md      Higgsfield-free build notes
```

---

## Credits

- Scroll mechanic & engine pattern: [oso95/scroll-world](https://github.com/oso95/scroll-world) (MIT)
- Austin theme, stills, encodes, and Pages deploy: this repo

---

## License

MIT — see [LICENSE](LICENSE).
