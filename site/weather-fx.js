/* ============================================================================
   weather-fx — live Austin weather atmosphere for scroll-world
   ----------------------------------------------------------------------------
   Fetches Open-Meteo (no API key) for Austin, TX and paints:
     · rain / drizzle / showers
     · snow
     · fog / mist
     · thunderstorm (lightning flashes + synthesized thunder)
     · overcast dimming
   Query overrides for demos:  ?wx=clear|cloudy|fog|drizzle|rain|heavy|snow|storm
   ========================================================================== */
(function (global) {
  'use strict';

  const AUSTIN = { lat: 30.2672, lon: -97.7431, name: 'Austin, TX' };

  // WMO weather interpretation codes → mood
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

  const ICONS = {
    clear: '☀',
    partly: '⛅',
    cloudy: '☁',
    fog: '〰',
    drizzle: '☂',
    rain: '🌧',
    heavy: '🌧',
    snow: '❄',
    storm: '⚡',
  };

  function injectCSS() {
    if (document.getElementById('wx-css')) return;
    const s = document.createElement('style');
    s.id = 'wx-css';
    s.textContent = `
      .wx-root{position:fixed;inset:0;z-index:35;pointer-events:none;overflow:hidden;}
      .wx-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;}
      .wx-veil{position:absolute;inset:0;opacity:0;transition:opacity .8s ease;
        background:linear-gradient(180deg,rgba(20,30,50,.18),rgba(20,30,50,.08) 40%,rgba(20,30,50,.22));}
      .wx-fog{position:absolute;inset:-10%;opacity:0;transition:opacity 1.2s ease;
        background:
          radial-gradient(ellipse 80% 50% at 20% 70%,rgba(255,255,255,.55),transparent 60%),
          radial-gradient(ellipse 70% 45% at 80% 40%,rgba(240,245,255,.5),transparent 55%),
          radial-gradient(ellipse 90% 40% at 50% 100%,rgba(220,230,240,.55),transparent 50%);
        filter:blur(18px);animation:wx-fog-drift 28s ease-in-out infinite alternate;}
      @keyframes wx-fog-drift{from{transform:translate3d(-2%,1%,0) scale(1)}to{transform:translate3d(3%,-2%,0) scale(1.05)}}
      .wx-flash{position:absolute;inset:0;background:#eef6ff;opacity:0;mix-blend-mode:screen;pointer-events:none;}
      .wx-badge{position:fixed;top:clamp(64px,10vh,88px);right:clamp(12px,2.4vw,28px);z-index:55;
        pointer-events:auto;display:flex;align-items:center;gap:10px;padding:8px 12px 8px 10px;
        border-radius:999px;font:600 .78rem/1.2 ui-rounded,system-ui,sans-serif;letter-spacing:.02em;
        color:var(--sw-ink,#1D3557);background:color-mix(in srgb,#fff 78%,transparent);
        border:1px solid color-mix(in srgb,var(--sw-accent,#BF5700) 22%,transparent);
        backdrop-filter:blur(12px);box-shadow:0 8px 28px rgba(29,53,87,.1);cursor:default;
        max-width:min(72vw,280px);transition:opacity .3s,transform .3s;}
      .wx-badge:hover{transform:translateY(-1px)}
      .wx-badge__icon{font-size:1.05rem;line-height:1}
      .wx-badge__meta{display:flex;flex-direction:column;gap:2px;min-width:0}
      .wx-badge__label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .wx-badge__sub{font-weight:500;font-size:.68rem;opacity:.65;white-space:nowrap}
      .wx-badge.is-loading{opacity:.55}
      .wx-badge.is-error{opacity:.7}
      .wx-badge[data-mood="storm"]{border-color:color-mix(in srgb,#6c63ff 40%,transparent)}
      .wx-badge[data-mood="rain"],.wx-badge[data-mood="heavy"],.wx-badge[data-mood="drizzle"]{
        border-color:color-mix(in srgb,#2A9D8F 40%,transparent)}
      .wx-badge[data-mood="snow"]{border-color:color-mix(in srgb,#8ecae6 50%,transparent)}
      @media (max-width:860px){
        .wx-badge{top:auto;bottom:calc(72px + env(safe-area-inset-bottom));right:12px;left:auto}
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
    b.innerHTML =
      '<span class="wx-badge__icon" aria-hidden="true">…</span>' +
      '<span class="wx-badge__meta">' +
      '<span class="wx-badge__label">Austin weather</span>' +
      '<span class="wx-badge__sub">loading live data…</span>' +
      '</span>';
    document.body.appendChild(b);
    return b;
  }

  function updateBadge(badge, data) {
    badge.classList.remove('is-loading', 'is-error');
    badge.dataset.mood = data.mood;
    badge.querySelector('.wx-badge__icon').textContent = ICONS[data.mood] || '☁';
    badge.querySelector('.wx-badge__label').textContent =
      `${LABELS[data.mood] || data.mood} · ${Math.round(data.tempC)}°C / ${Math.round(data.tempC * 9 / 5 + 32)}°F`;
    const bits = [AUSTIN.name, 'live'];
    if (data.precipMm > 0.05) bits.push(`${data.precipMm.toFixed(1)} mm`);
    if (data.windKmh >= 15) bits.push(`${Math.round(data.windKmh)} km/h wind`);
    if (data.override) bits.push('demo');
    badge.querySelector('.wx-badge__sub').textContent = bits.join(' · ');
    badge.title = data.override
      ? `Demo mode (?wx=${data.override}). Live code would be ${data.code}.`
      : `Open-Meteo WMO ${data.code} · updated ${new Date(data.time).toLocaleTimeString()}`;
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
      `&current=temperature_2m,weather_code,precipitation,rain,showers,snowfall,cloud_cover,wind_speed_10m,relative_humidity_2m` +
      `&timezone=America%2FChicago&wind_speed_unit=kmh`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`weather HTTP ${res.status}`);
    const j = await res.json();
    const cur = j.current || {};
    const code = cur.weather_code;
    const precipMm = Number(cur.precipitation || cur.rain || cur.showers || 0);
    return {
      code,
      tempC: Number(cur.temperature_2m) || 0,
      precipMm,
      rainMm: Number(cur.rain || 0),
      snowMm: Number(cur.snowfall || 0),
      cloud: Number(cur.cloud_cover || 0),
      windKmh: Number(cur.wind_speed_10m || 0),
      humidity: Number(cur.relative_humidity_2m || 0),
      time: cur.time || new Date().toISOString(),
      mood: classify(code, precipMm),
      override: null,
    };
  }

  // ---- particle systems (canvas) ----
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
      const base = {
        drizzle: 90,
        rain: 180,
        heavy: 320,
        storm: 280,
        snow: 140,
      }[kind] || 0;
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
        len,
        spd,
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
      // low rumble
      const dur = 1.4 + Math.random() * 1.2;
      const bufferSize = Math.floor(ac.sampleRate * dur);
      const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const t = i / ac.sampleRate;
        const env = Math.exp(-t * (1.2 + Math.random() * 0.6));
        data[i] = (Math.random() * 2 - 1) * env * (0.55 + Math.random() * 0.2);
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
      const bursts = 1 + (Math.random() > 0.55 ? 1 : 0) + (Math.random() > 0.85 ? 1 : 0);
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
        delay += hold + 30 + Math.random() * 90;
      }
      // thunder lag after light
      const lag = 200 + Math.random() * 900;
      setTimeout(() => {
        const t = performance.now();
        if (t - lastThunder > 1800) {
          lastThunder = t;
          thunder();
        }
      }, lag);
    }

    function scheduleStorm() {
      clearTimeout(stormTimer);
      if (mood !== 'storm' || reduce) return;
      const next = 2500 + Math.random() * 7000;
      stormTimer = setTimeout(() => {
        lightning();
        scheduleStorm();
      }, next);
    }

    function apply(data) {
      mood = data.mood;
      wind = Math.min(40, data.windKmh || 0);
      intensity =
        mood === 'heavy' || mood === 'storm' ? 1 :
        mood === 'rain' ? 0.7 :
        mood === 'drizzle' ? 0.4 :
        mood === 'snow' ? 0.5 : 0;

      // veil / fog
      const cloudDim = Math.min(0.35, (data.cloud || 0) / 100 * 0.35);
      let veilOp = 0;
      if (mood === 'storm') veilOp = 0.42;
      else if (mood === 'heavy') veilOp = 0.32;
      else if (mood === 'rain') veilOp = 0.22;
      else if (mood === 'drizzle') veilOp = 0.14;
      else if (mood === 'snow') veilOp = 0.18;
      else if (mood === 'cloudy') veilOp = Math.max(0.12, cloudDim);
      else if (mood === 'partly') veilOp = cloudDim * 0.5;
      else if (mood === 'fog') veilOp = 0.2;
      veil.style.opacity = String(veilOp);

      fog.style.opacity =
        mood === 'fog' ? '0.85' :
        mood === 'drizzle' && data.humidity > 85 ? '0.35' :
        mood === 'snow' ? '0.25' : '0';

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
        // one opening flash after a beat
        setTimeout(() => { if (mood === 'storm') lightning(); }, 1200);
      } else {
        clearTimeout(stormTimer);
      }
    }

    // unlock audio on first gesture (browser policy)
    function unlock() {
      ensureAudio();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    }
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);

    window.addEventListener('resize', resize);
    resize();

    return { apply, destroy() {
      running = false;
      cancelAnimationFrame(rafId);
      clearTimeout(stormTimer);
      window.removeEventListener('resize', resize);
      root.remove();
    } };
  }

  async function mountAustinWeather(opts) {
    opts = opts || {};
    injectCSS();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const badge = makeBadge();
    const fx = createFx(document.body, reduce);

    const override = parseOverride();

    async function refresh() {
      try {
        let data = await fetchWeather();
        if (override) {
          data = Object.assign({}, data, {
            mood: override,
            override,
            // boost precip for realistic particle density in demos
            precipMm: ['rain', 'heavy', 'storm', 'drizzle', 'snow'].includes(override)
              ? Math.max(data.precipMm, override === 'drizzle' ? 0.4 : override === 'heavy' || override === 'storm' ? 8 : 2)
              : data.precipMm,
          });
        }
        updateBadge(badge, data);
        fx.apply(data);
        return data;
      } catch (err) {
        badge.classList.remove('is-loading');
        badge.classList.add('is-error');
        badge.querySelector('.wx-badge__label').textContent = 'Weather offline';
        badge.querySelector('.wx-badge__sub').textContent = 'Open-Meteo unreachable';
        console.warn('[weather-fx]', err);
        // graceful fallback: mild overcast atmosphere
        if (override) {
          const data = {
            mood: override, code: 0, tempC: 22, precipMm: 2, cloud: 80,
            windKmh: 12, humidity: 70, time: new Date().toISOString(), override,
          };
          updateBadge(badge, data);
          fx.apply(data);
        }
        return null;
      }
    }

    const data = await refresh();
    // refresh every 10 minutes
    const timer = setInterval(refresh, 10 * 60 * 1000);

    return {
      data,
      refresh,
      stop() {
        clearInterval(timer);
        fx.destroy();
        badge.remove();
      },
    };
  }

  global.mountAustinWeather = mountAustinWeather;
})(typeof window !== 'undefined' ? window : globalThis);
