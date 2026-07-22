/* ============================================================================
   weather-fx — live Austin weather for scroll-world
   ----------------------------------------------------------------------------
   Scroll is the hero. This layer stays out of the way:
     · Tiny HUD chip (Sweatometer) — temp + sweat score, nothing more
     · Rain/storm/snow/fog particles only when live WMO says so
     · No full-screen heat haze / blur animations (those kill scrub FPS)
   Open-Meteo, no API key. Optional demo override: ?wx=rain|storm|…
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

  /** NOAA heat index (°F) from air temp °F + RH %. */
  function heatIndexF(tF, rh) {
    const T = Number(tF);
    const R = Math.max(0, Math.min(100, Number(rh)));
    if (!isFinite(T) || !isFinite(R)) return T;
    if (T < 80) {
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

  /** 0–100 sweat score from heat index + humidity. */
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

  function injectCSS() {
    if (document.getElementById('wx-css')) return;
    const s = document.createElement('style');
    s.id = 'wx-css';
    s.textContent = `
      /* FX layer: never intercept scroll / pointer */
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

      /* —— Tiny Sweatometer HUD chip (does not own the page) —— */
      .wx-badge{position:fixed;top:clamp(58px,8.5vh,78px);right:clamp(10px,2vw,22px);z-index:55;
        pointer-events:none;display:flex;align-items:center;gap:8px;
        padding:6px 10px 6px 8px;border-radius:999px;
        font:600 .7rem/1.15 ui-rounded,system-ui,sans-serif;letter-spacing:.01em;
        color:var(--sw-ink,#1D3557);
        background:color-mix(in srgb,#fff 76%,transparent);
        border:1px solid color-mix(in srgb,var(--sw-accent,#BF5700) 22%,transparent);
        backdrop-filter:blur(10px);box-shadow:0 6px 20px rgba(29,53,87,.1);
        max-width:min(46vw,220px);opacity:.92;transition:opacity .25s,border-color .3s;}
      .wx-badge.is-loading{opacity:.5}
      .wx-badge.is-error{opacity:.65}
      .wx-badge[data-sweat="high"]{border-color:color-mix(in srgb,#e85d04 50%,transparent)}
      .wx-badge[data-sweat="max"]{border-color:color-mix(in srgb,#d00000 48%,transparent)}
      .wx-badge__dot{width:7px;height:7px;border-radius:50%;flex-shrink:0;
        background:linear-gradient(135deg,#f9c74f,#e85d04);
        box-shadow:0 0 0 2px color-mix(in srgb,#e85d04 18%,transparent)}
      .wx-badge[data-sweat="max"] .wx-badge__dot{background:linear-gradient(135deg,#f9844a,#d00000)}
      .wx-badge[data-mood="rain"] .wx-badge__dot,
      .wx-badge[data-mood="heavy"] .wx-badge__dot,
      .wx-badge[data-mood="drizzle"] .wx-badge__dot{background:linear-gradient(135deg,#8ecae6,#2A9D8F)}
      .wx-badge[data-mood="storm"] .wx-badge__dot{background:linear-gradient(135deg,#9b8cff,#6c63ff)}
      .wx-badge[data-mood="snow"] .wx-badge__dot{background:linear-gradient(135deg,#fff,#8ecae6)}
      .wx-badge__meta{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
      .wx-badge__row{display:flex;align-items:baseline;gap:6px;min-width:0}
      .wx-badge__temp{font-size:.82rem;font-weight:800;letter-spacing:-.02em;white-space:nowrap}
      .wx-badge__tag{font-size:.68rem;font-weight:700;opacity:.78;white-space:nowrap;
        overflow:hidden;text-overflow:ellipsis}
      .wx-badge__track{height:3px;border-radius:999px;margin-top:3px;overflow:hidden;
        background:linear-gradient(90deg,#8ecae6 0%,#90be6d 22%,#f9c74f 48%,#f9844a 72%,#d00000 100%);
        opacity:.85}
      .wx-badge__fill{display:block;height:100%;width:0%;
        background:transparent;border-right:2px solid var(--sw-ink,#1D3557);
        box-shadow:1px 0 0 rgba(255,255,255,.45);
        transition:width .8s cubic-bezier(.2,.8,.2,1)}
      @media (max-width:860px){
        .wx-badge{top:auto;bottom:calc(72px + env(safe-area-inset-bottom));right:12px;
          max-width:min(58vw,200px);padding:5px 9px 5px 7px}
        .wx-badge__temp{font-size:.78rem}
        .wx-badge__tag{font-size:.64rem}
      }
      @media (prefers-reduced-motion:reduce){
        .wx-fog{animation:none}
        .wx-canvas{display:none}
        .wx-badge__fill{transition:none}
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
      '<span class="wx-badge__meta">' +
      '<span class="wx-badge__row">' +
      '<span class="wx-badge__temp">—</span>' +
      '<span class="wx-badge__tag">…</span>' +
      '</span>' +
      '<span class="wx-badge__track" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
      '<span class="wx-badge__fill"></span>' +
      '</span>' +
      '</span>';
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
    const fill = badge.querySelector('.wx-badge__fill');
    fill.style.width = score.toFixed(1) + '%';
    const track = badge.querySelector('.wx-badge__track');
    track.setAttribute('aria-valuenow', String(Math.round(score)));
    track.setAttribute('aria-valuetext', tag + ', ' + Math.round(score) + ' of 100');

    if (score >= 85) badge.dataset.sweat = 'max';
    else if (score >= 55) badge.dataset.sweat = 'high';
    else badge.dataset.sweat = 'ok';

    // Full detail lives in the tooltip — keep the chip tiny
    const cond = LABELS[data.mood] || data.mood;
    badge.title =
      'Sweatometer · ' + t + '°F air · feels like ' + hi + '°F (NOAA HI)' +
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
      time: cur.time || new Date().toISOString(),
      override: null,
    };
  }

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

      // Subtle dim only for wet / heavy cloud — never a heat-haze GPU tax on clear days
      let veilOp = 0;
      if (mood === 'storm') veilOp = 0.42;
      else if (mood === 'heavy') veilOp = 0.32;
      else if (mood === 'rain') veilOp = 0.22;
      else if (mood === 'drizzle') veilOp = 0.14;
      else if (mood === 'snow') veilOp = 0.18;
      else if (mood === 'fog') veilOp = 0.2;
      else if (mood === 'cloudy') veilOp = 0.12;
      else if (mood === 'partly') veilOp = 0.05;
      veil.style.opacity = String(veilOp);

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
    window.addEventListener('resize', resize);
    resize();

    return {
      apply,
      destroy: function () {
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
    const badge = makeBadge();
    const fx = createFx(document.body, reduce);
    const override = parseOverride();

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
        fx.apply(data);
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
        fx.destroy();
        badge.remove();
      },
    };
  }

  global.mountAustinWeather = mountAustinWeather;
})(typeof window !== 'undefined' ? window : globalThis);
