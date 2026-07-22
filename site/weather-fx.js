/* ============================================================================
   weather-fx — live Austin weather for scroll-world
   ----------------------------------------------------------------------------
   Scroll-scrub is the product. Weather must never compete with it:
     · Tiny HUD chip only (temp + sweat label) — no panel, no meters that own the page
     · No full-screen canvas / veil / haze on clear days (zero GPU cost when dry)
     · Rain/storm/snow/fog particles mount lazily only when live WMO says so
     · pointer-events: none everywhere; no scroll / layout side effects
   Open-Meteo, no API key. Demo: ?wx=rain|storm|fog|snow|drizzle|heavy|clear
   ========================================================================== */
(function (global) {
  'use strict';

  const AUSTIN = { lat: 30.2672, lon: -97.7431 };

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
    clear: 'Clear', partly: 'Partly cloudy', cloudy: 'Overcast', fog: 'Fog',
    drizzle: 'Drizzle', rain: 'Rain', heavy: 'Heavy rain', snow: 'Snow', storm: 'Thunderstorm',
  };

  function heatIndexF(tF, rh) {
    const T = Number(tF);
    const R = Math.max(0, Math.min(100, Number(rh)));
    if (!isFinite(T) || !isFinite(R)) return T;
    if (T < 80) return T + 0.05 * R * 0.01 * Math.max(0, T - 70);
    let HI =
      -42.379 + 2.04901523 * T + 10.14333127 * R - 0.22475541 * T * R -
      0.00683783 * T * T - 0.05481717 * R * R + 0.00122874 * T * T * R +
      0.00085282 * T * R * R - 0.00000199 * T * T * R * R;
    if (R < 13 && T >= 80 && T <= 112) {
      HI -= ((13 - R) / 4) * Math.sqrt((17 - Math.abs(T - 95)) / 17);
    } else if (R > 85 && T >= 80 && T <= 87) {
      HI += ((R - 85) / 10) * ((87 - T) / 5);
    }
    return HI;
  }

  function sweatScore(hiF, rh, tF) {
    const hiPart = Math.max(0, Math.min(100, ((hiF - 80) / 35) * 100));
    const rhPart = Math.max(0, Math.min(100, ((rh - 15) / 70) * 100));
    const tPart = Math.max(0, Math.min(100, ((tF - 85) / 30) * 100));
    return Math.max(0, Math.min(100, hiPart * 0.55 + rhPart * 0.25 + tPart * 0.2));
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

  function needsParticles(mood) {
    return mood === 'drizzle' || mood === 'rain' || mood === 'heavy' ||
      mood === 'storm' || mood === 'snow' || mood === 'fog';
  }

  function injectCSS() {
    if (document.getElementById('wx-css')) return;
    const s = document.createElement('style');
    s.id = 'wx-css';
    s.textContent = `
      /* Full-screen FX only exists while raining/etc. Never captures input. */
      .wx-root{position:fixed;inset:0;z-index:15;pointer-events:none;overflow:hidden;
        contain:strict;isolation:isolate;}
      .wx-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;}
      .wx-veil{position:absolute;inset:0;opacity:0;transition:opacity .8s ease;
        background:linear-gradient(180deg,rgba(20,30,50,.18),rgba(20,30,50,.08) 40%,rgba(20,30,50,.22));}
      .wx-fog{position:absolute;inset:-10%;opacity:0;transition:opacity 1.2s ease;
        background:
          radial-gradient(ellipse 80% 50% at 20% 70%,rgba(255,255,255,.5),transparent 60%),
          radial-gradient(ellipse 70% 45% at 80% 40%,rgba(240,245,255,.45),transparent 55%),
          radial-gradient(ellipse 90% 40% at 50% 100%,rgba(220,230,240,.5),transparent 50%);
        filter:blur(16px);animation:wx-fog-drift 28s ease-in-out infinite alternate;}
      @keyframes wx-fog-drift{from{transform:translate3d(-2%,1%,0) scale(1)}to{transform:translate3d(3%,-2%,0) scale(1.05)}}
      .wx-flash{position:absolute;inset:0;background:#eef6ff;opacity:0;mix-blend-mode:screen;pointer-events:none;}

      /* —— Micro Sweatometer HUD (top-right chip only) —— */
      .wx-badge{position:fixed;top:clamp(52px,7.5vh,72px);right:clamp(10px,1.8vw,20px);z-index:55;
        pointer-events:none;user-select:none;
        display:inline-flex;align-items:center;gap:6px;
        padding:4px 9px 4px 7px;border-radius:999px;
        font:700 .65rem/1 ui-rounded,system-ui,sans-serif;letter-spacing:.01em;
        color:var(--sw-ink,#1D3557);
        background:rgba(255,255,255,.78);
        border:1px solid color-mix(in srgb,var(--sw-accent,#BF5700) 20%,transparent);
        box-shadow:0 4px 14px rgba(29,53,87,.08);
        max-width:min(42vw,168px);opacity:.9;
        /* no backdrop-filter — expensive over scrubbing video */}
      .wx-badge.is-loading{opacity:.45}
      .wx-badge.is-error{opacity:.55}
      .wx-badge[data-sweat="high"]{border-color:color-mix(in srgb,#e85d04 45%,transparent)}
      .wx-badge[data-sweat="max"]{border-color:color-mix(in srgb,#d00000 42%,transparent)}
      .wx-badge__dot{width:6px;height:6px;border-radius:50%;flex-shrink:0;
        background:linear-gradient(135deg,#f9c74f,#e85d04)}
      .wx-badge[data-sweat="max"] .wx-badge__dot{background:linear-gradient(135deg,#f9844a,#d00000)}
      .wx-badge[data-mood="rain"] .wx-badge__dot,
      .wx-badge[data-mood="heavy"] .wx-badge__dot,
      .wx-badge[data-mood="drizzle"] .wx-badge__dot{background:linear-gradient(135deg,#8ecae6,#2A9D8F)}
      .wx-badge[data-mood="storm"] .wx-badge__dot{background:linear-gradient(135deg,#9b8cff,#6c63ff)}
      .wx-badge[data-mood="snow"] .wx-badge__dot{background:linear-gradient(135deg,#fff,#8ecae6)}
      .wx-badge[data-mood="fog"] .wx-badge__dot{background:linear-gradient(135deg,#cfd8e3,#9aa8b8)}
      .wx-badge__temp{font-size:.78rem;font-weight:800;letter-spacing:-.02em;white-space:nowrap}
      .wx-badge__tag{font-size:.62rem;font-weight:700;opacity:.72;white-space:nowrap;
        overflow:hidden;text-overflow:ellipsis;max-width:7.5em}
      .wx-badge__sep{opacity:.28;font-weight:500}
      @media (max-width:860px){
        .wx-badge{top:auto;bottom:calc(18px + env(safe-area-inset-bottom));right:12px;
          max-width:min(50vw,150px);padding:4px 8px 4px 6px}
      }
      @media (prefers-reduced-motion:reduce){
        .wx-fog{animation:none}
        .wx-canvas{display:none}
      }
    `;
    document.head.appendChild(s);
  }

  function makeBadge() {
    const b = document.createElement('div');
    b.className = 'wx-badge is-loading';
    b.setAttribute('role', 'status');
    b.setAttribute('aria-live', 'polite');
    b.setAttribute('aria-label', 'Austin sweatometer');
    b.innerHTML =
      '<span class="wx-badge__dot" aria-hidden="true"></span>' +
      '<span class="wx-badge__temp">—</span>' +
      '<span class="wx-badge__sep" aria-hidden="true">·</span>' +
      '<span class="wx-badge__tag">…</span>';
    document.body.appendChild(b);
    return b;
  }

  function updateBadge(badge, data) {
    badge.classList.remove('is-loading', 'is-error');
    badge.dataset.mood = data.mood;
    const score = data.sweat;
    const tag = sweatLabel(score, data.heatIndexF);
    const t = Math.round(data.tempF);
    const hi = Math.round(data.heatIndexF);

    badge.querySelector('.wx-badge__temp').textContent = t + '°';
    badge.querySelector('.wx-badge__tag').textContent = tag;

    if (score >= 85) badge.dataset.sweat = 'max';
    else if (score >= 55) badge.dataset.sweat = 'high';
    else badge.dataset.sweat = 'ok';

    const cond = LABELS[data.mood] || data.mood;
    badge.title =
      'Sweatometer · ' + t + '°F air · feels like ' + hi + '°F' +
      ' · ' + Math.round(data.humidity) + '% RH · ' + cond +
      ' · score ' + Math.round(score) + '/100';
  }

  function parseOverride() {
    try {
      const q = new URLSearchParams(location.search).get('wx');
      if (!q) return null;
      const k = q.toLowerCase();
      if (LABELS[k]) return k;
      if (k === 'thunder' || k === 'lightning' || k === 'tstorm') return 'storm';
      if (k === 'overcast') return 'cloudy';
      return null;
    } catch (_) {
      return null;
    }
  }

  async function fetchWeather() {
    const url =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${AUSTIN.lat}&longitude=${AUSTIN.lon}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,` +
      `precipitation,rain,showers,snowfall,cloud_cover,wind_speed_10m` +
      `&timezone=America%2FChicago&temperature_unit=fahrenheit&wind_speed_unit=mph`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('weather HTTP ' + res.status);
    const j = await res.json();
    const cur = j.current || {};
    const code = cur.weather_code;
    const precipMm = Number(cur.precipitation || cur.rain || cur.showers || 0);
    const tempF = Number(cur.temperature_2m);
    const humidity = Number(cur.relative_humidity_2m);
    const hi = heatIndexF(tempF, humidity);
    const apparent = Number(cur.apparent_temperature);
    const heatIndex = isFinite(hi) ? hi : (isFinite(apparent) ? apparent : tempF);
    return {
      code,
      mood: classify(code, precipMm),
      tempF,
      humidity,
      heatIndexF: heatIndex,
      sweat: sweatScore(heatIndex, humidity, tempF),
      precipMm,
      windMph: Number(cur.wind_speed_10m || 0),
      time: cur.time || new Date().toISOString(),
      override: null,
    };
  }

  /**
   * Particle FX — created only when precipitation/fog is active.
   * Destroyed again on clear so scroll-scrub keeps the GPU to itself.
   */
  function createFx(host, reduce) {
    const root = document.createElement('div');
    root.className = 'wx-root';
    root.setAttribute('aria-hidden', 'true');

    const veil = document.createElement('div');
    veil.className = 'wx-veil';
    const fog = document.createElement('div');
    fog.className = 'wx-fog';
    const flash = document.createElement('div');
    flash.className = 'wx-flash';
    const canvas = document.createElement('canvas');
    canvas.className = 'wx-canvas';

    root.appendChild(veil);
    root.appendChild(fog);
    root.appendChild(canvas);
    root.appendChild(flash);
    host.appendChild(root);

    const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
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
    let laidOutW = 0;
    const coarse = window.matchMedia('(hover: none) and (pointer: coarse)').matches;

    function resize() {
      // Match scrub-engine: ignore URL-bar-only height changes on phones so we
      // don't thrash a full-viewport canvas allocation while the user scrolls.
      if (coarse && window.innerWidth === laidOutW && w > 0) return;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth;
      h = window.innerHeight;
      laidOutW = w;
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
      const base = { drizzle: 70, rain: 140, heavy: 240, storm: 200, snow: 100 }[kind] || 0;
      const mobile = window.matchMedia('(max-width:860px)').matches ? 0.5 : 1;
      return Math.floor(base * Math.min(1.4, Math.max(0.45, area)) * mobile);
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
        thick: drizzle ? 1 : heavy ? 1.5 : 1.15,
        drift: wind * (0.15 + Math.random() * 0.25),
      };
    }

    function spawnFlake(randomY) {
      return {
        x: Math.random() * w,
        y: randomY ? Math.random() * h : -10,
        r: 1.2 + Math.random() * 2.6,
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
          const alpha = mood === 'storm' ? 0.42 : mood === 'heavy' ? 0.38 : 0.3;
          ctx.strokeStyle = 'rgba(180,210,240,' + alpha + ')';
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
          ctx.fillStyle = 'rgba(255,255,255,' + f.a + ')';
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
      if (ac.state === 'suspended') ac.resume().catch(function () {});
      const now = ac.currentTime;
      const dur = 1.4 + Math.random() * 1.2;
      const bufferSize = Math.floor(ac.sampleRate * dur);
      const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const t = i / ac.sampleRate;
        data[i] = (Math.random() * 2 - 1) * Math.exp(-t * (1.2 + Math.random() * 0.6)) * 0.55;
      }
      const src = ac.createBufferSource();
      src.buffer = buffer;
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 140 + Math.random() * 80;
      const gain = ac.createGain();
      gain.gain.value = 0.0001;
      gain.gain.exponentialRampToValueAtTime(0.3, now + 0.02);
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
        const peak = 0.5 + Math.random() * 0.35;
        const hold = 40 + Math.random() * 60;
        setTimeout(function () {
          flash.style.transition = 'opacity 40ms linear';
          flash.style.opacity = String(peak);
          setTimeout(function () {
            flash.style.transition = 'opacity 180ms ease-out';
            flash.style.opacity = '0';
          }, hold);
        }, delay);
        delay += hold + 40 + Math.random() * 80;
      }
      setTimeout(function () {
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
      stormTimer = setTimeout(function () {
        lightning();
        scheduleStorm();
      }, 2800 + Math.random() * 7500);
    }

    function apply(data) {
      mood = data.mood;
      wind = Math.min(40, (data.windMph || 0) * 1.2);
      intensity =
        mood === 'heavy' || mood === 'storm' ? 1 :
        mood === 'rain' ? 0.7 :
        mood === 'drizzle' ? 0.4 :
        mood === 'snow' ? 0.5 : 0;

      let veilOp = 0;
      if (mood === 'storm') veilOp = 0.38;
      else if (mood === 'heavy') veilOp = 0.28;
      else if (mood === 'rain') veilOp = 0.18;
      else if (mood === 'drizzle') veilOp = 0.12;
      else if (mood === 'snow') veilOp = 0.16;
      else if (mood === 'fog') veilOp = 0.18;
      veil.style.opacity = String(veilOp);
      fog.style.opacity = mood === 'fog' ? '0.8' : '0';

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
        setTimeout(function () { if (mood === 'storm') lightning(); }, 1200);
      } else {
        clearTimeout(stormTimer);
      }
    }

    function unlock() {
      ensureAudio();
      window.removeEventListener('pointerdown', unlock);
    }
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('resize', resize, { passive: true });
    resize();

    return {
      apply,
      destroy: function () {
        running = false;
        cancelAnimationFrame(rafId);
        clearTimeout(stormTimer);
        window.removeEventListener('resize', resize);
        window.removeEventListener('pointerdown', unlock);
        // Free GPU buffer before removing from DOM
        canvas.width = 0;
        canvas.height = 0;
        root.remove();
      },
    };
  }

  async function mountAustinWeather() {
    injectCSS();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const badge = makeBadge();
    const override = parseOverride();
    let fx = null;

    function ensureFx() {
      if (!fx) fx = createFx(document.body, reduce);
      return fx;
    }

    function tearDownFx() {
      if (fx) {
        fx.destroy();
        fx = null;
      }
    }

    async function refresh() {
      try {
        let data = await fetchWeather();
        if (override) {
          data = Object.assign({}, data, {
            mood: override,
            override: override,
            precipMm: ['rain', 'heavy', 'storm', 'drizzle', 'snow'].includes(override)
              ? Math.max(data.precipMm, override === 'drizzle' ? 0.4 : override === 'heavy' || override === 'storm' ? 8 : 2)
              : data.precipMm,
          });
        }
        updateBadge(badge, data);

        // Only pay for full-screen FX when live weather actually needs it.
        if (needsParticles(data.mood) && !reduce) {
          ensureFx().apply(data);
        } else {
          tearDownFx();
        }
        return data;
      } catch (err) {
        badge.classList.remove('is-loading');
        badge.classList.add('is-error');
        badge.querySelector('.wx-badge__temp').textContent = '—';
        badge.querySelector('.wx-badge__tag').textContent = 'offline';
        badge.title = String(err.message || err);
        console.warn('[weather-fx]', err);
        return null;
      }
    }

    const data = await refresh();
    const timer = setInterval(refresh, 10 * 60 * 1000);
    return {
      data,
      refresh,
      stop: function () {
        clearInterval(timer);
        tearDownFx();
        badge.remove();
      },
    };
  }

  global.mountAustinWeather = mountAustinWeather;
})(typeof window !== 'undefined' ? window : globalThis);
