/* ============================================================================
   weather-fx — LIVE Austin weather for scroll-world
   ----------------------------------------------------------------------------
   Open-Meteo (no API key), always live — no fake rain when it's clear.
   · Clear/hot → heat haze + Sweatometer (heat index + humidity)
   · Rain/storm/snow/fog only when live WMO codes say so
   ========================================================================== */
(function (global) {
  'use strict';

  const AUSTIN = { lat: 30.2672, lon: -97.7431, name: 'Austin, TX' };

  function classify(code, precipMm) {
    const c = Number(code) || 0;
    if (c >= 95) return 'storm';
    if (c >= 85) return 'snow';
    if (c >= 80) return precipMm >= 4 ? 'heavy' : 'rain';
    if (c >= 71) return 'snow';
    if (c >= 66) return 'rain';
    if (c >= 61) return precipMm >= 5 || c >= 65 ? 'heavy' : 'rain';
    if (c >= 51) return 'drizzle';
    if (c === 45 || c === 48) return 'fog';
    if (c >= 3) return 'cloudy';
    if (c >= 1) return 'partly';
    return 'clear';
  }

  const LABELS = {
    clear: 'Clear',
    partly: 'Partly cloudy',
    cloudy: 'Overcast',
    fog: 'Fog',
    drizzle: 'Drizzle',
    rain: 'Rain',
    heavy: 'Heavy rain',
    snow: 'Snow',
    storm: 'Thunderstorm',
  };

  /** NOAA heat index (°F) from air temp °F + RH %. Valid when T ≥ 80°F. */
  function heatIndexF(tF, rh) {
    const T = Number(tF);
    const R = Math.max(0, Math.min(100, Number(rh)));
    if (!isFinite(T) || !isFinite(R)) return T;
    if (T < 80) {
      // simple adjustment below formal HI range
      return T + 0.05 * R * 0.01 * Math.max(0, T - 70);
    }
    let HI =
      -42.379 +
      2.04901523 * T +
      10.14333127 * R -
      0.22475541 * T * R -
      0.00683783 * T * T -
      0.05481717 * R * R +
      0.00122874 * T * T * R +
      0.00085282 * T * R * R -
      0.00000199 * T * T * R * R;
    if (R < 13 && T >= 80 && T <= 112) {
      HI -= ((13 - R) / 4) * Math.sqrt((17 - Math.abs(T - 95)) / 17);
    } else if (R > 85 && T >= 80 && T <= 87) {
      HI += ((R - 85) / 10) * ((87 - T) / 5);
    }
    return HI;
  }

  /** 0–100 “sweat score” from heat index + humidity (how miserable it feels). */
  function sweatScore(hiF, rh, tF) {
    // Heat index weight: 80°F → 0, 115°F → ~100
    const hiPart = Math.max(0, Math.min(100, ((hiF - 80) / 35) * 100));
    // Humidity sting even when dry heat: RH 20→ low, 80→ high, scaled
    const rhPart = Math.max(0, Math.min(100, ((rh - 15) / 70) * 100));
    // Absolute temp floor for Texas dry heat (100°F dry still sweats you)
    const tPart = Math.max(0, Math.min(100, ((tF - 85) / 30) * 100));
    // Weighted: heat index dominates, humidity and raw temp fill in
    const score = hiPart * 0.55 + rhPart * 0.25 + tPart * 0.2;
    return Math.max(0, Math.min(100, score));
  }

  function sweatLabel(score, hiF) {
    if (score < 15) return 'Crisp';
    if (score < 30) return 'Warm';
    if (score < 45) return 'Toasty';
    if (score < 60) return 'Sweaty';
    if (score < 75) return 'Dripping';
    if (score < 88) return 'Sweltering';
    if (hiF >= 105 || score >= 95) return 'Nuclear';
    return 'Broiling';
  }

  function injectCSS() {
    if (document.getElementById('wx-css')) return;
    const s = document.createElement('style');
    s.id = 'wx-css';
    s.textContent = `
      .wx-root{position:fixed;inset:0;z-index:35;pointer-events:none;overflow:hidden;}
      .wx-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;}
      .wx-veil{position:absolute;inset:0;opacity:0;transition:opacity .9s ease;}
      .wx-veil.is-heat{background:
        radial-gradient(ellipse 90% 55% at 50% 0%,rgba(255,140,40,.22),transparent 55%),
        linear-gradient(180deg,rgba(255,120,30,.12),transparent 45%,rgba(191,87,0,.08));}
      .wx-veil.is-cool{background:linear-gradient(180deg,rgba(20,30,50,.18),rgba(20,30,50,.08) 40%,rgba(20,30,50,.22));}
      .wx-haze{position:absolute;inset:-8% 0;opacity:0;pointer-events:none;
        background:repeating-linear-gradient(180deg,
          transparent 0px,transparent 3px,
          rgba(255,200,120,.04) 3px,rgba(255,200,120,.04) 5px);
        mix-blend-mode:soft-light;filter:blur(1px);
        transition:opacity .9s ease;animation:wx-haze 4.5s ease-in-out infinite alternate;}
      @keyframes wx-haze{
        from{transform:translate3d(0,-1.2%,0) skewX(-0.4deg);opacity:var(--wx-haze-op,.0)}
        to{transform:translate3d(0,1.5%,0) skewX(0.5deg);opacity:calc(var(--wx-haze-op,.0)*1.15)}
      }
      .wx-fog{position:absolute;inset:-10%;opacity:0;transition:opacity 1.2s ease;
        background:
          radial-gradient(ellipse 80% 50% at 20% 70%,rgba(255,255,255,.55),transparent 60%),
          radial-gradient(ellipse 70% 45% at 80% 40%,rgba(240,245,255,.5),transparent 55%),
          radial-gradient(ellipse 90% 40% at 50% 100%,rgba(220,230,240,.55),transparent 50%);
        filter:blur(18px);animation:wx-fog-drift 28s ease-in-out infinite alternate;}
      @keyframes wx-fog-drift{from{transform:translate3d(-2%,1%,0) scale(1)}to{transform:translate3d(3%,-2%,0) scale(1.05)}}
      .wx-flash{position:absolute;inset:0;background:#eef6ff;opacity:0;mix-blend-mode:screen;}

      /* —— Sweatometer (live heat) —— */
      .wx-panel{position:fixed;top:clamp(58px,9vh,84px);right:clamp(12px,2.4vw,28px);z-index:55;
        pointer-events:auto;width:min(92vw,272px);padding:12px 14px 13px;
        border-radius:18px;font:600 .78rem/1.25 ui-rounded,system-ui,sans-serif;
        color:var(--sw-ink,#1D3557);
        background:color-mix(in srgb,#fff 82%,transparent);
        border:1px solid color-mix(in srgb,var(--sw-accent,#BF5700) 28%,transparent);
        backdrop-filter:blur(14px);box-shadow:0 12px 36px rgba(29,53,87,.12);
        transition:border-color .4s,box-shadow .4s;}
      .wx-panel.is-loading{opacity:.6}
      .wx-panel.is-error{opacity:.75}
      .wx-panel[data-sweat="high"]{border-color:color-mix(in srgb,#e85d04 55%,transparent);
        box-shadow:0 12px 36px rgba(232,93,4,.18)}
      .wx-panel[data-sweat="max"]{border-color:color-mix(in srgb,#d00000 50%,transparent);
        box-shadow:0 12px 40px rgba(208,0,0,.2)}
      .wx-panel__head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:10px}
      .wx-panel__title{font-size:.68rem;letter-spacing:.14em;text-transform:uppercase;opacity:.55;font-weight:700}
      .wx-panel__live{font-size:.62rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;
        color:#fff;background:var(--sw-accent,#BF5700);padding:3px 7px;border-radius:999px;white-space:nowrap}
      .wx-panel__live::before{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;
        background:#7dffb3;margin-right:5px;vertical-align:middle;box-shadow:0 0 0 0 rgba(125,255,179,.7);
        animation:wx-pulse 1.8s ease-out infinite}
      @keyframes wx-pulse{0%{box-shadow:0 0 0 0 rgba(125,255,179,.55)}70%{box-shadow:0 0 0 7px rgba(125,255,179,0)}100%{box-shadow:0 0 0 0 rgba(125,255,179,0)}}
      .wx-panel__temps{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:2px}
      .wx-panel__temp{font-size:1.65rem;font-weight:800;letter-spacing:-.03em;line-height:1;
        font-family:var(--sw-font-display,ui-rounded,system-ui,sans-serif)}
      .wx-panel__feels{font-size:.8rem;font-weight:600;opacity:.72}
      .wx-panel__cond{font-size:.72rem;font-weight:600;opacity:.55;margin-bottom:12px}
      .wx-sweat{margin-top:2px}
      .wx-sweat__row{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:6px}
      .wx-sweat__name{font-size:.72rem;letter-spacing:.1em;text-transform:uppercase;font-weight:800;
        color:var(--sw-accent,#BF5700)}
      .wx-sweat__tag{font-size:.78rem;font-weight:800}
      .wx-sweat__track{position:relative;height:12px;border-radius:999px;overflow:hidden;
        background:linear-gradient(90deg,#8ecae6 0%,#90be6d 22%,#f9c74f 48%,#f9844a 72%,#d00000 100%);
        box-shadow:inset 0 0 0 1px rgba(0,0,0,.06)}
      .wx-sweat__fill{position:absolute;left:0;top:0;bottom:0;width:0%;
        background:transparent;border-right:3px solid #1D3557;box-shadow:2px 0 0 rgba(255,255,255,.5);
        transition:width 1s cubic-bezier(.2,.8,.2,1)}
      .wx-sweat__scale{display:flex;justify-content:space-between;margin-top:4px;font-size:.58rem;font-weight:600;opacity:.45}
      .wx-stats{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}
      .wx-stat{padding:8px 9px;border-radius:12px;background:color-mix(in srgb,var(--sw-accent,#BF5700) 8%,#fff);
        border:1px solid color-mix(in srgb,var(--sw-accent,#BF5700) 12%,transparent)}
      .wx-stat__k{display:block;font-size:.58rem;letter-spacing:.1em;text-transform:uppercase;opacity:.5;font-weight:700;margin-bottom:2px}
      .wx-stat__v{font-size:.95rem;font-weight:800;letter-spacing:-.02em}
      .wx-panel__foot{margin-top:10px;font-size:.6rem;font-weight:500;opacity:.45;line-height:1.35}
      @media (max-width:860px){
        .wx-panel{top:auto;bottom:calc(68px + env(safe-area-inset-bottom));right:12px;left:12px;width:auto;max-width:320px;margin-left:auto}
      }
      @media (prefers-reduced-motion:reduce){
        .wx-haze,.wx-fog{animation:none}
        .wx-canvas{display:none}
        .wx-panel__live::before{animation:none}
      }
    `;
    document.head.appendChild(s);
  }

  function makePanel() {
    const p = document.createElement('aside');
    p.className = 'wx-panel is-loading';
    p.setAttribute('aria-live', 'polite');
    p.setAttribute('aria-label', 'Live Austin weather and sweatometer');
    p.innerHTML =
      '<div class="wx-panel__head">' +
      '<div class="wx-panel__title">Austin now</div>' +
      '<div class="wx-panel__live">Live</div>' +
      '</div>' +
      '<div class="wx-panel__temps">' +
      '<span class="wx-panel__temp">—</span>' +
      '<span class="wx-panel__feels">heat index —</span>' +
      '</div>' +
      '<div class="wx-panel__cond">Fetching Open-Meteo…</div>' +
      '<div class="wx-sweat">' +
      '<div class="wx-sweat__row">' +
      '<span class="wx-sweat__name">Sweatometer</span>' +
      '<span class="wx-sweat__tag">—</span>' +
      '</div>' +
      '<div class="wx-sweat__track" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Sweat score">' +
      '<div class="wx-sweat__fill"></div>' +
      '</div>' +
      '<div class="wx-sweat__scale"><span>chill</span><span>toasty</span><span>melting</span></div>' +
      '</div>' +
      '<div class="wx-stats">' +
      '<div class="wx-stat"><span class="wx-stat__k">Humidity</span><span class="wx-stat__v wx-hum">—</span></div>' +
      '<div class="wx-stat"><span class="wx-stat__k">Heat index</span><span class="wx-stat__v wx-hi">—</span></div>' +
      '</div>' +
      '<div class="wx-panel__foot">Live from Open-Meteo · refreshes every 10 min</div>';
    document.body.appendChild(p);
    return p;
  }

  function updatePanel(panel, data) {
    panel.classList.remove('is-loading', 'is-error');
    const tF = data.tempF;
    const hi = data.heatIndexF;
    const score = data.sweat;
    const tag = sweatLabel(score, hi);

    panel.querySelector('.wx-panel__temp').textContent = `${Math.round(tF)}°F`;
    panel.querySelector('.wx-panel__feels').textContent =
      `feels like ${Math.round(hi)}°F`;
    panel.querySelector('.wx-panel__cond').textContent =
      `${LABELS[data.mood] || data.mood}` +
      (data.uv != null && data.uv >= 3 ? ` · UV ${data.uv.toFixed(1)}` : '') +
      (data.windMph >= 8 ? ` · ${Math.round(data.windMph)} mph wind` : '');

    panel.querySelector('.wx-sweat__tag').textContent = tag;
    const fill = panel.querySelector('.wx-sweat__fill');
    fill.style.width = `${score.toFixed(1)}%`;
    const track = panel.querySelector('.wx-sweat__track');
    track.setAttribute('aria-valuenow', String(Math.round(score)));
    track.setAttribute('aria-valuetext', `${tag}, ${Math.round(score)} out of 100`);

    panel.querySelector('.wx-hum').textContent = `${Math.round(data.humidity)}%`;
    panel.querySelector('.wx-hi').textContent = `${Math.round(hi)}°F`;

    if (score >= 85) panel.dataset.sweat = 'max';
    else if (score >= 55) panel.dataset.sweat = 'high';
    else panel.dataset.sweat = 'ok';

    const when = data.time
      ? new Date(data.time).toLocaleString(undefined, {
          hour: 'numeric',
          minute: '2-digit',
          timeZone: 'America/Chicago',
        })
      : 'now';
    panel.querySelector('.wx-panel__foot').textContent =
      `Live Open-Meteo · ${when} CT · heat index NOAA`;
  }

  async function fetchWeather() {
    const url =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${AUSTIN.lat}&longitude=${AUSTIN.lon}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,` +
      `precipitation,rain,showers,snowfall,cloud_cover,wind_speed_10m,uv_index` +
      `&timezone=America%2FChicago&temperature_unit=fahrenheit&wind_speed_unit=mph`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`weather HTTP ${res.status}`);
    const j = await res.json();
    const cur = j.current || {};
    const code = cur.weather_code;
    const precipMm = Number(cur.precipitation || cur.rain || cur.showers || 0);
    const tempF = Number(cur.temperature_2m);
    const humidity = Number(cur.relative_humidity_2m);
    const hi = heatIndexF(tempF, humidity);
    const apparent = Number(cur.apparent_temperature);
    // Prefer NOAA HI; fall back to API apparent if needed
    const heatIndex = isFinite(hi) ? hi : (isFinite(apparent) ? apparent : tempF);
    const mood = classify(code, precipMm);
    return {
      code,
      mood,
      tempF,
      tempC: (tempF - 32) * (5 / 9),
      humidity,
      heatIndexF: heatIndex,
      apparentF: apparent,
      sweat: sweatScore(heatIndex, humidity, tempF),
      precipMm,
      cloud: Number(cur.cloud_cover || 0),
      windMph: Number(cur.wind_speed_10m || 0),
      windKmh: Number(cur.wind_speed_10m || 0) * 1.60934,
      uv: cur.uv_index != null ? Number(cur.uv_index) : null,
      time: cur.time || new Date().toISOString(),
    };
  }

  function createFx(host, reduce) {
    const root = document.createElement('div');
    root.className = 'wx-root';
    root.setAttribute('aria-hidden', 'true');

    const veil = document.createElement('div');
    veil.className = 'wx-veil is-heat';
    const haze = document.createElement('div');
    haze.className = 'wx-haze';
    const fog = document.createElement('div');
    fog.className = 'wx-fog';
    const flash = document.createElement('div');
    flash.className = 'wx-flash';
    const canvas = document.createElement('canvas');
    canvas.className = 'wx-canvas';

    root.appendChild(veil);
    root.appendChild(haze);
    root.appendChild(fog);
    root.appendChild(canvas);
    root.appendChild(flash);
    host.appendChild(root);

    const ctx = canvas.getContext('2d');
    let w = 0, h = 0, dpr = 1;
    let drops = [];
    let flakes = [];
    let mood = 'clear';
    let wind = 0;
    let intensity = 0;
    let running = false;
    let rafId = 0;
    let stormTimer = 0;
    let audioCtx = null;
    let lastThunder = 0;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rebuild();
    }

    function countFor(kind) {
      if (reduce) return 0;
      const area = (w * h) / (1280 * 720);
      const base = { drizzle: 90, rain: 180, heavy: 320, storm: 280, snow: 140 }[kind] || 0;
      const mobile = window.matchMedia('(max-width:860px)').matches ? 0.55 : 1;
      return Math.floor(base * Math.min(1.6, Math.max(0.5, area)) * mobile);
    }

    function rebuild() {
      drops = [];
      flakes = [];
      if (mood === 'snow') {
        const n = countFor('snow');
        for (let i = 0; i < n; i++) flakes.push(spawnFlake(true));
      } else if (['drizzle', 'rain', 'heavy', 'storm'].includes(mood)) {
        const n = countFor(mood);
        for (let i = 0; i < n; i++) drops.push(spawnDrop(true));
      }
    }

    function spawnDrop(randomY) {
      const heavy = mood === 'heavy' || mood === 'storm';
      const drizzle = mood === 'drizzle';
      const len = drizzle ? 8 + Math.random() * 10 : heavy ? 14 + Math.random() * 18 : 10 + Math.random() * 14;
      const spd = drizzle ? 6 + Math.random() * 4 : heavy ? 14 + Math.random() * 10 : 10 + Math.random() * 7;
      return {
        x: Math.random() * (w + 80) - 40,
        y: randomY ? Math.random() * h : -20 - Math.random() * 60,
        len, spd,
        thick: drizzle ? 1 : heavy ? 1.6 : 1.2,
        drift: wind * (0.15 + Math.random() * 0.25),
      };
    }

    function spawnFlake(randomY) {
      return {
        x: Math.random() * w,
        y: randomY ? Math.random() * h : -10,
        r: 1.2 + Math.random() * 2.8,
        spd: 0.8 + Math.random() * 1.6,
        drift: wind * 0.2 + (Math.random() - 0.5) * 0.8,
        a: 0.35 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
      };
    }

    function draw() {
      if (!running) return;
      ctx.clearRect(0, 0, w, h);
      if (drops.length) {
        ctx.lineCap = 'round';
        for (let i = 0; i < drops.length; i++) {
          const d = drops[i];
          d.y += d.spd * (0.85 + intensity * 0.4);
          d.x += d.drift;
          if (d.y > h + 20 || d.x < -60 || d.x > w + 60) {
            drops[i] = spawnDrop(false);
            continue;
          }
          const alpha = mood === 'storm' ? 0.45 : mood === 'heavy' ? 0.4 : 0.32;
          ctx.strokeStyle = `rgba(180,210,240,${alpha})`;
          ctx.lineWidth = d.thick;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + d.drift * 1.2, d.y + d.len);
          ctx.stroke();
        }
      }
      if (flakes.length) {
        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];
          f.phase += 0.02;
          f.y += f.spd;
          f.x += f.drift + Math.sin(f.phase) * 0.4;
          if (f.y > h + 10) {
            flakes[i] = spawnFlake(false);
            continue;
          }
          ctx.fillStyle = `rgba(255,255,255,${f.a})`;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      rafId = requestAnimationFrame(draw);
    }

    function ensureAudio() {
      if (audioCtx) return audioCtx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
      return audioCtx;
    }

    function thunder() {
      const ac = ensureAudio();
      if (!ac) return;
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      const now = ac.currentTime;
      const dur = 1.4 + Math.random() * 1.2;
      const bufferSize = Math.floor(ac.sampleRate * dur);
      const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const t = i / ac.sampleRate;
        data[i] = (Math.random() * 2 - 1) * Math.exp(-t * (1.2 + Math.random() * 0.6)) * 0.6;
      }
      const src = ac.createBufferSource();
      src.buffer = buffer;
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 140 + Math.random() * 80;
      const gain = ac.createGain();
      gain.gain.value = 0.0001;
      gain.gain.exponentialRampToValueAtTime(0.35, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ac.destination);
      src.start(now);
      src.stop(now + dur + 0.05);
    }

    function lightning() {
      if (reduce) return;
      const bursts = 1 + (Math.random() > 0.55 ? 1 : 0);
      let delay = 0;
      for (let i = 0; i < bursts; i++) {
        const peak = 0.55 + Math.random() * 0.4;
        const hold = 40 + Math.random() * 60;
        setTimeout(() => {
          flash.style.transition = 'opacity 40ms linear';
          flash.style.opacity = String(peak);
          setTimeout(() => {
            flash.style.transition = 'opacity 180ms ease-out';
            flash.style.opacity = '0';
          }, hold);
        }, delay);
        delay += hold + 40 + Math.random() * 80;
      }
      setTimeout(() => {
        const t = performance.now();
        if (t - lastThunder > 1800) {
          lastThunder = t;
          thunder();
        }
      }, 200 + Math.random() * 900);
    }

    function scheduleStorm() {
      clearTimeout(stormTimer);
      if (mood !== 'storm' || reduce) return;
      stormTimer = setTimeout(() => {
        lightning();
        scheduleStorm();
      }, 2500 + Math.random() * 7000);
    }

    function apply(data) {
      mood = data.mood;
      wind = Math.min(40, (data.windMph || 0) * 1.2);
      intensity =
        mood === 'heavy' || mood === 'storm' ? 1 :
        mood === 'rain' ? 0.7 :
        mood === 'drizzle' ? 0.4 :
        mood === 'snow' ? 0.5 : 0;

      const wet = ['drizzle', 'rain', 'heavy', 'storm', 'snow', 'fog'].includes(mood);
      veil.classList.toggle('is-heat', !wet);
      veil.classList.toggle('is-cool', wet);

      // Heat atmosphere when clear/hot — not rain
      const hot = !wet && data.tempF >= 88;
      const sweat = data.sweat || 0;
      if (hot) {
        const op = Math.min(0.55, 0.12 + (sweat / 100) * 0.45);
        veil.style.opacity = String(op);
        const hazeOp = Math.min(0.55, (sweat / 100) * 0.5);
        haze.style.setProperty('--wx-haze-op', String(hazeOp));
        haze.style.opacity = hazeOp > 0.05 ? '1' : '0';
      } else if (wet) {
        haze.style.opacity = '0';
        let veilOp = 0;
        if (mood === 'storm') veilOp = 0.42;
        else if (mood === 'heavy') veilOp = 0.32;
        else if (mood === 'rain') veilOp = 0.22;
        else if (mood === 'drizzle') veilOp = 0.14;
        else if (mood === 'snow') veilOp = 0.18;
        else if (mood === 'fog') veilOp = 0.2;
        veil.style.opacity = String(veilOp);
      } else {
        // mild overcast dim
        haze.style.opacity = '0';
        veil.style.opacity = mood === 'cloudy' ? '0.14' : mood === 'partly' ? '0.06' : '0';
      }

      fog.style.opacity = mood === 'fog' ? '0.85' : '0';

      rebuild();
      const needAnim = ['drizzle', 'rain', 'heavy', 'storm', 'snow'].includes(mood) && !reduce;
      if (needAnim && !running) {
        running = true;
        rafId = requestAnimationFrame(draw);
      } else if (!needAnim && running) {
        running = false;
        cancelAnimationFrame(rafId);
        ctx.clearRect(0, 0, w, h);
      }

      if (mood === 'storm') {
        scheduleStorm();
        setTimeout(() => { if (mood === 'storm') lightning(); }, 1200);
      } else {
        clearTimeout(stormTimer);
      }
    }

    function unlock() {
      ensureAudio();
      window.removeEventListener('pointerdown', unlock);
    }
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('resize', resize);
    resize();

    return {
      apply,
      destroy() {
        running = false;
        cancelAnimationFrame(rafId);
        clearTimeout(stormTimer);
        window.removeEventListener('resize', resize);
        root.remove();
      },
    };
  }

  async function mountAustinWeather() {
    injectCSS();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const panel = makePanel();
    const fx = createFx(document.body, reduce);

    async function refresh() {
      try {
        const data = await fetchWeather();
        updatePanel(panel, data);
        fx.apply(data);
        console.info(
          '[austin weather live]',
          Math.round(data.tempF) + '°F',
          'HI ' + Math.round(data.heatIndexF) + '°F',
          data.humidity + '% RH',
          'sweat ' + Math.round(data.sweat),
          data.mood,
          'WMO ' + data.code
        );
        return data;
      } catch (err) {
        panel.classList.remove('is-loading');
        panel.classList.add('is-error');
        panel.querySelector('.wx-panel__cond').textContent = 'Weather feed offline';
        panel.querySelector('.wx-panel__foot').textContent = String(err.message || err);
        console.warn('[weather-fx]', err);
        return null;
      }
    }

    const data = await refresh();
    const timer = setInterval(refresh, 10 * 60 * 1000);
    return {
      data,
      refresh,
      stop() {
        clearInterval(timer);
        fx.destroy();
        panel.remove();
      },
    };
  }

  global.mountAustinWeather = mountAustinWeather;
})(typeof window !== 'undefined' ? window : globalThis);
