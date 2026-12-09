/* ============================================================
   NEON SLIDE — o'yin kodi (game.js)
   Pseudo-3D (Canvas 2D) + WebAudio sintezator musiqasi.
   Hech qanday tashqi kutubxona kerak emas.
   ============================================================ */
(() => {
  'use strict';

  /* ---------- DOM ---------- */
  const $ = (id) => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const el = {
    hud: $('hud'), score: $('score'), best: $('best'), zone: $('zoneName'), speedBar: $('speedBar'), modeTag: $('modeTag'),
    menu: $('menu'), over: $('over'), menuBest: $('menuBest'), menuModeName: $('menuModeName'), reason: $('reason'),
    finalScore: $('finalScore'), finalBest: $('finalBest'), newRecord: $('newRecord'),
    mute: $('muteBtn'), play: $('playBtn'), retry: $('retryBtn'), menuBtn: $('menuBtn'),
  };

  /* ============================================================
     MUSIQA va OVOZLAR  (WebAudio sintezator, synthwave)
     ============================================================ */
  const Audio = (() => {
    let ac, comp, master, musicBus, sfxBus, arpBus, delay, noiseBuf, timer;
    let playing = false, muted = false, nextT = 0, step = 0, startT = 0;
    const BPM = 112, SD = 60 / BPM / 4;                 // 1 qadam = 1/16 nota
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

    // Am – F – C – G
    const chords = [
      { r: 33, m: [0, 3, 7] }, { r: 29, m: [0, 4, 7] },
      { r: 36, m: [0, 4, 7] }, { r: 31, m: [0, 4, 7] },
    ];
    const arpPat = [0, 1, 2, 3, 2, 1, 2, 1, 0, 1, 2, 4, 3, 2, 1, 2];
    const lead = [
      { 0: 76, 6: 72, 8: 74, 12: 76 }, { 0: 77, 6: 76, 8: 72, 12: 69 },
      { 0: 72, 4: 76, 8: 79, 12: 76 }, { 0: 74, 6: 79, 8: 78, 12: 74 },
    ];

    function init() {
      if (ac) return;
      ac = new (window.AudioContext || window.webkitAudioContext)();
      comp = ac.createDynamicsCompressor();
      master = ac.createGain();   master.gain.value = muted ? 0 : 0.85;
      musicBus = ac.createGain(); musicBus.gain.value = 0.55;
      sfxBus = ac.createGain();   sfxBus.gain.value = 0.8;
      musicBus.connect(comp); sfxBus.connect(comp);
      comp.connect(master); master.connect(ac.destination);

      delay = ac.createDelay(1); delay.delayTime.value = SD * 3;
      const fb = ac.createGain(); fb.gain.value = 0.34;
      arpBus = ac.createGain();
      arpBus.connect(musicBus); arpBus.connect(delay);
      delay.connect(fb); fb.connect(delay); delay.connect(musicBus);

      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }

    function tone(type, f, t, dur, vol, dest, o = {}) {
      const osc = ac.createOscillator(), g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f, t);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
      let out = osc;
      if (o.lp) {
        const flt = ac.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = o.lp; flt.Q.value = o.q || 1;
        osc.connect(flt); out = flt;
      }
      out.connect(g);
      const a = o.attack || 0.006;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      g.connect(dest);
      osc.start(t); osc.stop(t + dur + 0.05);
    }

    function noise(t, dur, vol, freq, type, dest) {
      const src = ac.createBufferSource(); src.buffer = noiseBuf;
      const flt = ac.createBiquadFilter(); flt.type = type; flt.frequency.value = freq;
      const g = ac.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(flt); flt.connect(g); g.connect(dest);
      src.start(t); src.stop(t + dur + 0.05);
    }

    function schedule(n, t) {
      const bar = Math.floor(n / 16) % 4, s = n % 16, ch = chords[bar];
      const cycle = Math.floor(n / 64);

      if (s % 4 === 0) tone('sine', 150, t, 0.2, 1.0, musicBus, { to: 40, attack: 0.002 });
      if (s === 4 || s === 12) {
        noise(t, 0.16, 0.45, 1800, 'highpass', musicBus);
        tone('triangle', 220, t, 0.1, 0.3, musicBus, { to: 120 });
      }
      if (s % 2 === 0) noise(t, s % 4 === 2 ? 0.1 : 0.04, s % 4 === 2 ? 0.2 : 0.1, 7000, 'highpass', musicBus);

      if (s % 2 === 0 || s === 15) {
        const note = ch.r + (s % 8 === 6 ? 12 : 0);
        tone('sawtooth', hz(note), t, SD * 1.8, 0.34, musicBus, { lp: 520, q: 4 });
      }

      if (s === 0) {
        ch.m.forEach((iv) => tone('sawtooth', hz(ch.r + 24 + iv), t, SD * 16, 0.05, musicBus, { lp: 1100, attack: 0.5 }));
      }

      const v = arpPat[s];
      const note = ch.r + 24 + ch.m[v % 3] + 12 * Math.floor(v / 3);
      tone('square', hz(note), t, SD * 0.9, 0.075, arpBus, { lp: 3400 });

      if (cycle % 2 === 1 && lead[bar][s] !== undefined) {
        tone('sawtooth', hz(lead[bar][s]), t, SD * 3.6, 0.085, arpBus, { lp: 2600, attack: 0.02 });
        tone('square', hz(lead[bar][s] + 0.1), t, SD * 3.6, 0.03, arpBus, { lp: 2000, attack: 0.02 });
      }
    }

    function tick() {
      while (nextT < ac.currentTime + 0.18) {
        schedule(step, nextT);
        nextT += SD; step++;
      }
    }

    return {
      start() {
        init();
        if (ac.state === 'suspended') ac.resume();
        musicBus.gain.cancelScheduledValues(ac.currentTime);
        musicBus.gain.setTargetAtTime(0.55, ac.currentTime, 0.1);
        if (playing) return;
        playing = true;
        nextT = ac.currentTime + 0.08; startT = nextT; step = 0;
        timer = setInterval(tick, 30);
      },
      duck(on) {
        if (!ac) return;
        musicBus.gain.setTargetAtTime(on ? 0.14 : 0.55, ac.currentTime, 0.25);
      },
      toggleMute() {
        muted = !muted;
        if (ac) master.gain.setTargetAtTime(muted ? 0 : 0.85, ac.currentTime, 0.05);
        return muted;
      },
      suspend(v) { if (ac) { v ? ac.suspend() : ac.resume(); } },
      // musiqa urg'usiga mos puls (1 = aynan urg'u paytida, 0 gacha so'nadi)
      beat() {
        if (!ac || !playing) return 0.3;
        const ph = (((ac.currentTime - startT) / (60 / BPM)) % 1 + 1) % 1;
        return Math.pow(1 - ph, 3);
      },
      sfx(name) {
        if (!ac || muted) return;
        const t = ac.currentTime + 0.01;
        if (name === 'jump') {
          tone('sine', 280, t, 0.18, 0.4, sfxBus, { to: 900 });
        } else if (name === 'boost') {
          tone('sawtooth', 180, t, 0.7, 0.28, sfxBus, { to: 2200, lp: 4000 });
          noise(t, 0.6, 0.3, 600, 'highpass', sfxBus);
          [72, 79, 84, 91].forEach((m, i) => tone('square', hz(m), t + 0.12 + i * 0.07, 0.25, 0.1, sfxBus, { lp: 3500 }));
        } else if (name === 'boing') {
          tone('sine', 180, t, 0.35, 0.45, sfxBus, { to: 720 });
          tone('triangle', 360, t + 0.04, 0.25, 0.2, sfxBus, { to: 1100 });
        } else if (name === 'run') {
          tone('sawtooth', 260, t, 0.5, 0.25, sfxBus, { to: 1400, lp: 3500 });
          noise(t, 0.5, 0.35, 900, 'highpass', sfxBus);
        } else if (name === 'kick') {
          tone('sine', 220, t, 0.3, 0.5, sfxBus, { to: 1000 });
          noise(t, 0.25, 0.3, 1200, 'highpass', sfxBus);
        } else if (name === 'fall') {
          tone('sine', 700, t, 0.9, 0.35, sfxBus, { to: 60 });
        } else if (name === 'crash') {
          noise(t, 0.7, 0.9, 900, 'lowpass', sfxBus);
          tone('square', 220, t, 0.45, 0.3, sfxBus, { to: 40, lp: 1500 });
        }
      },
    };
  })();

  /* ============================================================
     QIYINLIK REJIMLARI
     ============================================================ */
  const MODES = {
    easy: {
      name: 'OSON', vMin: 20, vMax: 46, acc: 0.30, ramp: 700,
      obs: [0.20, 0.16], gap: [0.025, 0.020], gapLen2: 0.6, gapMax: 2, pw: 7.4, pwShrink: 1.2,
      cool: 2, hw: 1.0, curve: 0.7, shift: 3.5, dropP: 0.10, dropD: 5.0, dropGap: 45,
    },
    medium: {
      name: "O'RTACHA", vMin: 24, vMax: 60, acc: 0.50, ramp: 450,
      obs: [0.33, 0.30], gap: [0.045, 0.035], gapLen2: 0.35, gapMax: 3, pw: 6.2, pwShrink: 2.0,
      cool: 1, hw: 0, curve: 1.0, shift: 4.5, dropP: 0.14, dropD: 8.0, dropGap: 32,
    },
    hard: {
      name: 'QIYIN', vMin: 29, vMax: 74, acc: 0.75, ramp: 300,
      obs: [0.42, 0.38], gap: [0.060, 0.050], gapLen2: 0.5, gapMax: 3, pw: 5.4, pwShrink: 1.6,
      cool: 1, hw: -0.5, curve: 1.35, shift: 4.0, dropP: 0.18, dropD: 10.0, dropGap: 24,
    },
  };
  let modeKey = 'medium', MODE = MODES.medium;
  try { const m = localStorage.getItem('neonSlideMode'); if (MODES[m]) { modeKey = m; MODE = MODES[m]; } } catch (e) {}
  const loadBest = (k) => { try { return parseInt(localStorage.getItem('neonSlideBest_' + k) || '0', 10) || 0; } catch (e) { return 0; } };

  /* ============================================================
     O'YIN SOZLAMALARI
     ============================================================ */
  const ROW = 8;                 // bitta qator uzunligi
  const DRAW_ROWS = 46;          // ko'rinish masofasi (qatorlarda)
  const DRAW_DIST = ROW * DRAW_ROWS;
  const R = 0.9;                 // sharcha radiusi
  const G = 34;                  // tortishish
  const JUMP_V = 15;             // sakrash kuchi
  const BOOST_V = 21;            // balandlatgich kuchi
  const CAM_BACK = 20, CAM_UP = 9.8;     // kamera uzoqroq va balandroq (sharcha ekranda o'sha joyda qoladi)
  const SLOPE = 0.25;            // asosiy nishablik: har 1 birlik oldinga 0.25 pastga
const RAMP_L = 2.6, RAMP_V = 12;   // uchirish rampasi: balandligi va sakrash kuchi
const TRAMP_V = 17, BLOCK_V = 19;  // trampolin va sakrash bloki kuchi
const RUN_BOOST = 10;              // yugurish boosti: tezlikka qo'shimcha
  const CITY_BASE = -16;         // binolar poydevori (trekdan pastda)
  const ZONE_HUES = [270, 190, 330, 140, 30, 220];
  const ZONE_NAMES = ['NEON', 'MUZ', 'PEMBA', 'ZUMRAD', 'QUYOSH', 'OKEAN'];

  const cxAt = (z) => {
    const a = Math.min(1, Math.max(0, z) / 2500);
    return a * MODE.curve * (Math.sin(z * 0.0045) * 11 + Math.sin(z * 0.0013 + 1) * 9);
  };
  const hwAt = (z) => Math.max(3.6, 7.2 + MODE.hw - Math.min(2.6, Math.max(0, z) / 1400));

  function mulberry32(a) {
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- trek qatorlari ---------- */
  let rows = [], gen = null;
  const EMPTY_ROW = { gap: false, obs: [], boost: null };

  function resetTrack() {
    rows = [];
    gen = { rnd: mulberry32((Math.random() * 1e9) | 0), cool: 0, queue: [], lastP: 0, h: 0, dropLeft: 0, sinceDrop: 99 };
  }

  function makeRow(i) {
    const row = baseRow(i);
    row.h0 = gen.h;                                   // qator boshidagi balandlik
    row.dh = -SLOPE * ROW - (row.drop || 0) + (row.lift || 0);   // qator bo'yicha balandlik o'zgarishi
    gen.h += row.dh;
    return row;
  }

  function baseRow(i) {
    const g = gen, rnd = g.rnd, M = MODE;
    const row = { gap: false, obs: [], boost: null, tramp: null, drop: 0, lift: 0 };
    const d = Math.min(1, i / M.ramp);
    g.sinceDrop++;

    // bo'shliq majmuasi: [yugurish boosti] → [tekis] → [uchirish rampasi] → [bo'shliq ...]
    if (g.queue.length) {
      const q = g.queue.shift();
      if (q === 'run') row.run = { used: false };
      else if (q === 'ramp') { row.ramp = { kicked: false }; row.lift = RAMP_L; }
      else if (q === 'gap1') { row.gap = true; row.drop = RAMP_L; }
      else if (q === 'gap') row.gap = true;
      if (!g.queue.length) g.cool = 7;
      return row;
    }
    if (i < 14) return row;
    if (g.cool > 0) { g.cool--; return row; }

    // to'satdan pastga tushish (2 qator davomida tik pasayadi)
    if (g.dropLeft > 0) { g.dropLeft--; row.drop = M.dropD / 2; if (g.dropLeft === 0) g.cool = 5; return row; }
    if (i > 40 && g.sinceDrop > M.dropGap && rnd() < M.dropP) { g.sinceDrop = 0; g.dropLeft = 1; row.drop = M.dropD / 2; return row; }

    const r = rnd();
    const gapP = M.gap[0] + M.gap[1] * d, boostP = 0.03, obsP = M.obs[0] + M.obs[1] * d;

    if (r < gapP) {
      let len = 1;
      if (rnd() < M.gapLen2) len++;
      if (len < 3 && d > 0.3 && rnd() < M.gapLen2) len++;
      len = Math.min(len, M.gapMax);
      g.queue = ['plain', 'ramp', 'gap1'];
      for (let k = 1; k < len; k++) g.queue.push('gap');
      row.run = { used: false };                                   // bo'shliq oldidan yugurish boosti
    } else if (r < gapP + 0.035 && i > 25) {
      // trampolin
      row.tramp = { x: (rnd() * 2 - 1) * (hwAt(i * ROW) - 2.2), w: 3.2, t: -9 };
      g.cool = 2;
    } else if (r < gapP + 0.07 && i > 25) {
      // sakrash bloki (trampolinga o'xshash, tepasiga tushsang sakratadi)
      const hw = hwAt(i * ROW), w = 3.6, c = (rnd() * 2 - 1) * (hw - w / 2 - 0.6);
      row.obs.push({ a: c - w / 2, b: c + w / 2, h: 1.1, t: 'b', t0: -9 });
      g.cool = 2;
    } else if (r < gapP + 0.07 + boostP && i > 30) {
      row.boost = { x: (rnd() * 2 - 1) * (hwAt(i * ROW) - 2.4), w: 2.8, used: false };
      g.cool = 9;
    } else if (r < gapP + 0.07 + boostP + obsP) {
      const hw = hwAt(i * ROW), pw = M.pw - M.pwShrink * d;
      const lim = Math.max(0, hw - pw / 2 - 0.2);
      const p = Math.max(-lim, Math.min(lim, g.lastP + (rnd() * 2 - 1) * M.shift));
      g.lastP = p;
      if (p - pw / 2 + hw > 0.6) row.obs.push({ a: -hw, b: p - pw / 2, h: 1.7 });
      if (hw - (p + pw / 2) > 0.6) row.obs.push({ a: p + pw / 2, b: hw, h: 1.7 });
      g.cool = M.cool;
    }
    return row;
  }

  function getRow(i) {
    if (i < 0) return EMPTY_ROW;
    while (rows.length <= i) rows.push(makeRow(rows.length));
    return rows[i];
  }

  /* ---------- relef (balandlik) ---------- */
  function terrain(z) {
    if (z < 0) return -SLOPE * z;
    const i = Math.floor(z / ROW), r = getRow(i);
    return r.h0 + r.dh * ((z - i * ROW) / ROW);
  }
  const terrainSlope = (z) => (z < 0 ? -SLOPE : getRow(Math.floor(z / ROW)).dh / ROW);

  /* ---------- trek yon tomonidagi shahar ---------- */
  const cityCache = new Map();
  function getCity(i) {            // i — juft qator indeksi (har bir hujayra 2 qator = 16 birlik)
    let c = cityCache.get(i);
    if (c) return c;
    const r = mulberry32(i * 7919 + 13);
    c = { L: [], R: [] };
    for (const side of ['L', 'R']) {
      let off = 7 + r() * 4;
      while (off < 46) {
        const w = 6 + r() * 7;
        if (r() < 0.8) c[side].push({ a: off, w, h: 14 + Math.pow(r(), 1.6) * 80, l: r() * 5, bits: (r() * 65535) | 0, c: (r() * 3) | 0 });
        off += w + 2 + r() * 5;
      }
    }
    cityCache.set(i, c);
    if (cityCache.size > 400) for (const k of cityCache.keys()) if (k < i - 80) cityCache.delete(k);
    return c;
  }

  /* ============================================================
     HOLAT
     ============================================================ */
  let W = 0, H = 0, DPR = 1, F = 800, HORIZON = 300, VPY = 400;
  let state = 'menu';                       // menu | play | over
  const ball = { x: 0, y: 0, ay: 0, z: 12, vx: 0, vy: 0, falling: false, onGround: true, rot: 0, visible: true };
  let speed = 22, t = 0, zone = 0, hue = 270, targetHue = 270;
  let camX = 0, camY = CAM_UP, camZ = 0, refH = 0, camRel = CAM_UP;
  let shake = 0, bgScroll = 0, roll = 0, jumpBuf = 0, timeNow = 0;
  let lastScore = -1, overTimer = 0, bloomOn = true;
  let best = loadBest(modeKey);

  const input = { left: false, right: false };
  let particles = [];

  const stars = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random(), s: Math.random() * 1.6 + 0.4, p: Math.random() * 6 }));

  // yorug'lik effekti uchun kichik kanvas
  const bloom = document.createElement('canvas');
  const bctx = bloom.getContext('2d');

  /* ============================================================
     O'LCHAM / PROYEKSIYA
     ============================================================ */
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.floor(W * DPR); canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    F = Math.min(W * 0.95, H * 1.35);
    VPY = H * 0.40;                                 // nishab yo'qoladigan nuqta (kamera balandroq)
    HORIZON = VPY - SLOPE * F;                      // haqiqiy ufq tepada qoladi, kamera pastga qaraydi
    bloom.width = Math.max(16, Math.ceil(W / 6)); bloom.height = Math.max(16, Math.ceil(H / 6));
    bctx.imageSmoothingEnabled = true; bctx.imageSmoothingQuality = 'high';
  }
  window.addEventListener('resize', resize);

  const hsl = (h, s, l, a = 1) => `hsla(${((h % 360) + 360) % 360},${s}%,${l}%,${a})`;
  const fogT = (z) => Math.min(1, Math.max(0, (z - camZ) / DRAW_DIST));
  const gy = (z) => terrain(z) - refH;                // relef balandligi (sharcha turgan joyga nisbatan)

  // y — yer sathidan balandlik (nishab avtomatik qo'shiladi)
  function P(x, y, z) {
    const dz = Math.max(z - camZ, 0.8), k = F / dz;
    return [W / 2 + (x - camX) * k, HORIZON + (camY - (y + gy(z))) * k, k];
  }

  // bino nuqtasi: balandlik hujayra o'rtasidagi yerga nisbatan (qiyalikka egilmaydi)
  const PB = (x, y, z, gm) => P(x, y + gm - gy(z), z);

  function poly(pts, fill, stroke, lw) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
  }

  /* ============================================================
     CHIZISH
     ============================================================ */
  function drawBackground(beat) {
    const x0 = -W * 0.25, bw = W * 1.5;
    const sky = ctx.createLinearGradient(0, 0, 0, HORIZON);
    sky.addColorStop(0, hsl(hue, 80, 4));
    sky.addColorStop(0.55, hsl(hue, 75, 14));
    sky.addColorStop(1, hsl(hue + 50, 85, 26));
    ctx.fillStyle = sky;
    ctx.fillRect(x0, -H * 0.25, bw, HORIZON + H * 0.25);

    // yulduzlar
    ctx.fillStyle = '#fff';
    for (const s of stars) {
      ctx.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(timeNow * 1.3 + s.p));
      const sx = (((s.x * W + bgScroll * 0.12) % W) + W) % W;
      ctx.fillRect(sx, s.y * Math.max(HORIZON, 30) * 0.9, s.s, s.s);
    }
    ctx.globalAlpha = 1;

    // vodiy (nishab pastga ketadigan joy) — tuman
    const v = ctx.createLinearGradient(0, HORIZON, 0, H);
    v.addColorStop(0, hsl(hue + 50, 85, 22));
    v.addColorStop(0.12, hsl(hue, 70, 10));
    v.addColorStop(0.6, hsl(hue, 65, 5));
    v.addColorStop(1, hsl(hue, 60, 2));
    ctx.fillStyle = v;
    ctx.fillRect(x0, HORIZON, bw, H * 1.3);

    // quyosh — vodiy ichida, yo'l oxirida (urg'uga mos nafas oladi)
    const sr = Math.min(W, H) * 0.15, sx = W / 2, sy = VPY - sr * 0.8;
    const glow = ctx.createRadialGradient(sx, sy, sr * 0.6, sx, sy, sr * (2.2 + beat * 0.25));
    glow.addColorStop(0, hsl(hue + 60, 100, 60, 0.3 + beat * 0.08));
    glow.addColorStop(1, hsl(hue + 60, 100, 60, 0));
    ctx.fillStyle = glow; ctx.fillRect(sx - sr * 2.6, sy - sr * 2.6, sr * 5.2, sr * 5.2);
    const sun = ctx.createLinearGradient(0, sy - sr, 0, sy + sr);
    sun.addColorStop(0, '#ffe65c'); sun.addColorStop(1, hsl(hue + 70, 100, 58));
    ctx.save();
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = sun; ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
    ctx.fillStyle = hsl(hue, 60, 8);
    for (let k = 0; k < 6; k++) {
      const yy = sy + sr * (0.05 + k * 0.17), hh = sr * (0.02 + k * 0.016);
      ctx.fillRect(sx - sr, yy, sr * 2, hh);
    }
    ctx.restore();

    const vp = ctx.createRadialGradient(W / 2, VPY, 0, W / 2, VPY, H * 0.55);
    vp.addColorStop(0, hsl(hue + 60, 100, 55, 0.15 + beat * 0.05));
    vp.addColorStop(1, hsl(hue + 60, 100, 55, 0));
    ctx.fillStyle = vp; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = hsl(hue + 60, 100, 62, 0.5);
    ctx.fillRect(x0, HORIZON - 1, bw, 2);
  }

  // yon tomondagi bino
  function drawBuilding(b, side, cm, hwm, z0, z1, tt, th, oh, gm) {
    if (z1 <= camZ + 0.8) return;
    const xin = side < 0 ? cm - hwm - b.a : cm + hwm + b.a;
    const xout = side < 0 ? xin - b.w : xin + b.w;
    const xa = Math.min(xin, xout), xb = Math.max(xin, xout);
    const yb = CITY_BASE, yt = CITY_BASE + b.h;
    const zc0 = Math.max(z0, camZ + 0.8);
    const al = 1 - Math.pow(tt, 2) * 0.97;
    const xi = side < 0 ? xb : xa;                         // trek tomonga qaragan yuz
    const bodyH = hue + (b.c - 1) * 16;
    const edgeHue = b.c === 0 ? th : b.c === 1 ? oh : 48;

    const i0 = PB(xi, yb, zc0, gm), i1 = PB(xi, yb, z1, gm), i2 = PB(xi, yt, z1, gm), i3 = PB(xi, yt, zc0, gm);
    const f0 = PB(xa, yb, zc0, gm), f1 = PB(xb, yb, zc0, gm), f2 = PB(xb, yt, zc0, gm), f3 = PB(xa, yt, zc0, gm);

    poly([i0, i1, i2, i3], hsl(bodyH, 55, 9 + b.l, al));                      // ichki yon
    poly([f0, f1, f2, f3], hsl(bodyH, 50, 5 + b.l * 0.8, al));                // old
    if (camY > yt + gm) {                                                 // tepa
      poly([f3, f2, PB(xb, yt, z1, gm), PB(xa, yt, z1, gm)], hsl(bodyH, 50, 14, al));
    }

    // yonib turgan qavatlar
    if (tt < 0.6) {
      const n = Math.min(10, Math.floor(b.h / 4));
      const fc = hsl(edgeHue, 100, 58, 0.45 * al);
      for (let f = 0; f < n; f++) {
        if (!((b.bits >> f) & 1)) continue;
        const y0 = yb + (f + 0.3) * b.h / n, y1 = y0 + (b.h / n) * 0.38;
        poly([PB(xi, y0, zc0, gm), PB(xi, y0, z1, gm), PB(xi, y1, z1, gm), PB(xi, y1, zc0, gm)], fc);
        poly([PB(xa, y0, zc0, gm), PB(xb, y0, zc0, gm), PB(xb, y1, zc0, gm), PB(xa, y1, zc0, gm)], hsl(edgeHue, 100, 52, 0.3 * al));
      }
    }

    // neon qirralar
    ctx.strokeStyle = hsl(edgeHue, 100, 60, 0.6 * al);
    ctx.lineWidth = Math.max(1, f0[2] * 0.09);
    ctx.beginPath();
    ctx.moveTo(f3[0], f3[1]); ctx.lineTo(f2[0], f2[1]);          // old tepa qirra
    ctx.moveTo(i3[0], i3[1]); ctx.lineTo(i2[0], i2[1]);          // ichki tepa qirra
    ctx.moveTo(i0[0], i0[1]); ctx.lineTo(i3[0], i3[1]);          // burchak
    ctx.stroke();
  }

  function drawRow(i, th, beat, oh) {
    const row = getRow(i);
    const z0 = i * ROW, z1 = z0 + ROW;
    if (z1 <= camZ + 0.8 || row.gap) return;
    const z0c = Math.max(z0, camZ + 0.8);
    const ca = cxAt(z0c), cb = cxAt(z1), ha = hwAt(z0c), hb = hwAt(z1);
    const tt = fogT(z0 + ROW / 2), al = 1 - Math.pow(tt, 2) * 0.97;

    const prev = getRow(i - 1);
    if (prev.gap && z0 > camZ + 0.8) {
      poly([P(ca - ha, 0, z0), P(ca + ha, 0, z0), P(ca + ha, -7, z0), P(ca - ha, -7, z0)], hsl(th, 70, 9, al));
      const pa = P(ca - ha, 0, z0), pb = P(ca + ha, 0, z0);
      ctx.strokeStyle = hsl(th, 100, 60, al); ctx.lineWidth = Math.max(1, pa[2] * 0.12);
      ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke();
    }

    const A = P(ca - ha, 0, z0c), B = P(ca + ha, 0, z0c), C = P(cb + hb, 0, z1), D = P(cb - hb, 0, z1);
    poly([A, B, C, D], hsl(th, 62, (i % 2 ? 17 : 23) + (row.drop ? 6 : 0), al), hsl(th, 100, 60, 0.18 * al), 1);

    // pastga tushish belgisi (oldinga qaragan o'qlar)
    if (row.drop) {
      ctx.strokeStyle = hsl(th, 100, 78, 0.5 * al);
      ctx.lineWidth = Math.max(1.5, A[2] * 0.2);
      for (let k = 0; k < 3; k++) {
        const zz = z0 + 1.2 + k * 2.2;
        if (zz < camZ + 0.8) continue;
        const a = P(ca - ha * 0.45, 0.03, zz), m = P(ca, 0.03, zz + 1.5), b = P(ca + ha * 0.45, 0.03, zz);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(m[0], m[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
    }

    // o'rta chiziq
    if (i % 2 === 0) {
      const m0 = P(ca, 0, z0c), m1 = P(cb, 0, z1), w0 = 0.12 * m0[2], w1 = 0.12 * m1[2];
      poly([[m0[0] - w0, m0[1]], [m0[0] + w0, m0[1]], [m1[0] + w1, m1[1]], [m1[0] - w1, m1[1]]], hsl(th, 100, 75, 0.22 * al));
    }

    if (row.boost) {
      const bz0 = z0 + 1.5, bz1 = z1 - 1.5, cm = cxAt(z0 + ROW / 2), bx = cm + row.boost.x, w = row.boost.w / 2;
      if (bz1 > camZ + 0.8) {
        const pulse = row.boost.used ? 0.25 : 0.65 + 0.35 * Math.sin(timeNow * 9);
        poly([P(bx - w, 0.03, Math.max(bz0, camZ + 0.8)), P(bx + w, 0.03, Math.max(bz0, camZ + 0.8)), P(bx + w, 0.03, bz1), P(bx - w, 0.03, bz1)],
          hsl(48, 100, 55, pulse * al), hsl(48, 100, 80, al), 2);
        ctx.strokeStyle = hsl(30, 100, 20, 0.9 * al);
        ctx.lineWidth = Math.max(1.5, P(bx, 0, bz0)[2] * 0.22);
        for (let k = 0; k < 2; k++) {
          const zz = bz0 + 1.2 + k * 1.8;
          if (zz < camZ + 0.8) continue;
          const a = P(bx - w * 0.7, 0.04, zz), m = P(bx, 0.04, zz + 1.1), b = P(bx + w * 0.7, 0.04, zz);
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(m[0], m[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        }
      }
    }

    // yugurish boosti: butun yo'l bo'ylab to'q sariq o'qlar
    if (row.run) {
      const pz0 = Math.max(z0 + 1, camZ + 0.8), pz1 = z1 - 1, cm = cxAt(z0 + ROW / 2), w = hwAt(z0) * 0.92;
      if (pz1 > camZ + 0.8) {
        const pulse = row.run.used ? 0.2 : 0.55 + 0.35 * Math.sin(timeNow * 12);
        poly([P(cm - w, 0.03, pz0), P(cm + w, 0.03, pz0), P(cm + w, 0.03, pz1), P(cm - w, 0.03, pz1)], hsl(24, 100, 52, pulse * al), hsl(40, 100, 75, al), 2);
        ctx.strokeStyle = hsl(14, 100, 18, 0.9 * al);
        ctx.lineWidth = Math.max(1.5, P(cm, 0, pz0)[2] * 0.25);
        for (let k = 0; k < 3; k++) {
          const zz = z0 + 1.2 + k * 2.0;
          if (zz < camZ + 0.8) continue;
          const a = P(cm - w * 0.5, 0.04, zz), m = P(cm, 0.04, zz + 1.5), b = P(cm + w * 0.5, 0.04, zz);
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(m[0], m[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        }
      }
    }

    // uchirish rampasi (bo'shliq oldidan)
    if (row.ramp) {
      poly([A, B, C, D], hsl(oh, 90, 36, 0.75 * al), hsl(oh, 100, 80, al), 2);
      ctx.strokeStyle = hsl(oh, 100, 85, 0.75 * al);
      ctx.lineWidth = Math.max(1.5, A[2] * 0.22);
      for (let k = 0; k < 3; k++) {
        const zz = z0 + 1.0 + k * 2.2;
        if (zz < camZ + 0.8) continue;
        const a = P(ca - ha * 0.55, 0.03, zz), m = P(ca, 0.03, zz + 1.6), b = P(ca + ha * 0.55, 0.03, zz);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(m[0], m[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      ctx.strokeStyle = hsl(oh, 100, 90, al); ctx.lineWidth = Math.max(2, C[2] * 0.3);
      ctx.beginPath(); ctx.moveTo(D[0], D[1]); ctx.lineTo(C[0], C[1]); ctx.stroke();
    }

    // trampolin
    if (row.tramp) {
      const tz0 = z0 + 2, tz1 = z1 - 2, cm = cxAt(z0 + ROW / 2), tx = cm + row.tramp.x, w = row.tramp.w / 2;
      if (tz1 > camZ + 0.8) {
        const sq = Math.max(0, 1 - (timeNow - row.tramp.t) * 3);          // bosilganda siqiladi
        const hh = 0.45 - 0.3 * sq, zc = Math.max(tz0, camZ + 0.8);
        poly([P(tx - w, 0, zc), P(tx + w, 0, zc), P(tx + w, hh, zc), P(tx - w, hh, zc)], hsl(150, 60, 16, al), hsl(150, 100, 60, al), 1.5);
        poly([P(tx - w, hh, zc), P(tx + w, hh, zc), P(tx + w, hh, tz1), P(tx - w, hh, tz1)], hsl(150, 100, 48, al), hsl(150, 100, 85, al), 2);
        const iw = w * 0.55, iz0 = zc + 0.5, iz1 = tz1 - 0.5;
        if (iz1 > iz0) poly([P(tx - iw, hh + 0.01, iz0), P(tx + iw, hh + 0.01, iz0), P(tx + iw, hh + 0.01, iz1), P(tx - iw, hh + 0.01, iz1)],
          hsl(150, 100, 80, (0.45 + 0.3 * Math.sin(timeNow * 8)) * al));
        ctx.strokeStyle = hsl(150, 100, 85, 0.8 * al); ctx.lineWidth = Math.max(1.5, P(tx, 0, zc)[2] * 0.12);
        for (const sx of [-1, 1]) {                                          // prujina belgilari
          const a = P(tx + sx * w * 0.7, 0, zc), b = P(tx + sx * w * 0.7, hh, zc);
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        }
      }
    }

    // neon chekkalar
    const lw = Math.max(1, A[2] * 0.2), pulseE = 0.85 + 0.3 * beat;
    ctx.globalCompositeOperation = 'lighter';
    for (const [p1, p2] of [[A, D], [B, C]]) {
      ctx.strokeStyle = hsl(th, 100, 55, 0.15 * al * pulseE); ctx.lineWidth = lw * 3.2;
      ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
      ctx.strokeStyle = hsl(th, 100, 66, 0.8 * al); ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawBox(xa, xb, z0, z1, h, oh, tt, bounce, sq) {
    if (z1 <= camZ + 0.8) return;
    const al = 1 - Math.pow(tt, 2) * 0.97;
    const zc0 = Math.max(z0, camZ + 0.8);
    const fl = [P(xa, 0, zc0), P(xb, 0, zc0)], ft = [P(xb, h, zc0), P(xa, h, zc0)];
    const bl = [P(xa, 0, z1), P(xb, 0, z1)], bt = [P(xb, h, z1), P(xa, h, z1)];
    const edge = hsl(oh, 100, 75, al);
    if (tt < 0.55) { ctx.shadowColor = hsl(oh, 100, 55, 0.9); ctx.shadowBlur = 12; }
    if (camX < xa) poly([fl[0], ft[1], bt[1], bl[0]], hsl(oh, 100, 30, al), edge, 1.2);
    if (camX > xb) poly([fl[1], ft[0], bt[0], bl[1]], hsl(oh, 100, 30, al), edge, 1.2);
    poly([ft[1], ft[0], bt[0], bt[1]], hsl(oh, 100, 66, al), edge, 1.2);
    poly([fl[0], fl[1], ft[0], ft[1]], hsl(oh, 100, 48, al), edge, 1.5);
    ctx.shadowBlur = 0;
    if (bounce) {                                   // trampolin usti: ichki sirt va halqa
      const ins = 0.45, y = h + 0.02;
      const q0 = P(xa + ins, y, zc0 + ins), q1 = P(xb - ins, y, zc0 + ins), q2 = P(xb - ins, y, z1 - ins), q3 = P(xa + ins, y, z1 - ins);
      poly([q0, q1, q2, q3], hsl(oh, 100, 84, (0.5 + 0.3 * Math.sin(timeNow * 8) + 0.4 * (sq || 0)) * al), hsl(0, 0, 100, 0.7 * al), 1.5);
    }
    // ogohlantiruvchi yo'llar
    ctx.strokeStyle = hsl(oh, 100, 85, 0.55 * al); ctx.lineWidth = 1;
    const n = Math.max(1, Math.round((xb - xa) / 2));
    for (let k = 1; k < n; k++) {
      const x = xa + (xb - xa) * k / n, a = P(x, 0.1, zc0), b = P(x, h - 0.1, zc0);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
  }

  function drawBall() {
    if (!ball.visible) return;
    const [sx, sy, k] = P(ball.x, ball.y + R, ball.z);
    const r = R * k;

    if (!ball.falling) {
      const [gx, gyy] = P(ball.x, 0, ball.z);
      const s = Math.max(0.35, 1 - ball.y / 7);
      ctx.fillStyle = `rgba(0,0,0,${0.5 * s})`;
      ctx.beginPath(); ctx.ellipse(gx, gyy, r * 0.95 * s, r * 0.26 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(56,243,255,${0.18 * s})`;
      ctx.beginPath(); ctx.ellipse(gx, gyy, r * 1.6 * s, r * 0.4 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    ctx.globalCompositeOperation = 'lighter';
    const g1 = ctx.createRadialGradient(sx, sy, r * 0.4, sx, sy, r * 3);
    g1.addColorStop(0, 'rgba(56,243,255,0.28)'); g1.addColorStop(1, 'rgba(56,243,255,0)');
    ctx.fillStyle = g1; ctx.fillRect(sx - r * 3, sy - r * 3, r * 6, r * 6);
    ctx.globalCompositeOperation = 'source-over';

    const body = ctx.createRadialGradient(sx - r * 0.35, sy - r * 0.4, r * 0.1, sx, sy, r);
    body.addColorStop(0, '#ffffff'); body.addColorStop(0.35, '#9ff7ff'); body.addColorStop(0.75, '#1fb6ff'); body.addColorStop(1, '#0b3a8f');
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();

    ctx.save();
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.clip();
    ctx.strokeStyle = 'rgba(6,30,80,0.55)'; ctx.lineWidth = Math.max(1.5, r * 0.09);
    for (let n = 0; n < 3; n++) {
      const ry = Math.abs(Math.cos(ball.rot + n * Math.PI / 3)) * r;
      ctx.beginPath(); ctx.ellipse(sx, sy, r, Math.max(1, ry), 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(190,255,255,0.75)'; ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.stroke();
  }

  function drawParticles() {
    ctx.globalCompositeOperation = 'lighter';
    for (const p of particles) {
      if (p.z <= camZ + 0.8) continue;
      const [sx, sy, k] = P(p.x, p.y, p.z);
      const a = Math.max(0, p.life / p.max);
      ctx.fillStyle = hsl(p.hue, 100, 65, a);
      const s = Math.max(1, p.size * k * (0.4 + a * 0.6));
      ctx.beginPath(); ctx.arc(sx, sy, s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // tezlik chiziqlari
  function drawSpeedLines() {
    if (state !== 'play') return;
    const sp = (speed - MODE.vMin) / (MODE.vMax - MODE.vMin);
    if (sp < 0.08) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = 2; ctx.lineCap = 'round';
    const cx = W / 2, cy = VPY;
    for (let i = 0; i < 24; i++) {
      const ang = ((i * 0.61803) % 1) * Math.PI;
      const f = (timeNow * (0.8 + sp) + i * 0.173) % 1;
      const r0 = H * (0.3 + f * 0.7), r1 = r0 + H * 0.14 * (0.4 + sp) * f;
      ctx.strokeStyle = `rgba(170,245,255,${0.14 * Math.min(1, sp) * f})`;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0 * 1.5, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1 * 1.5, cy + Math.sin(ang) * r1);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function render() {
    const beat = Audio.beat();
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(roll);
    ctx.translate(-W / 2 + (Math.random() - 0.5) * shake, -H / 2 + (Math.random() - 0.5) * shake);

    drawBackground(beat);

    const th = hue - 80, oh = hue + 60;
    const i0 = Math.floor(camZ / ROW), iMax = i0 + DRAW_ROWS;
    getRow(iMax + 2);

    // 1) ikki yondagi shahar (uzoqdan yaqinga)
    for (let i = iMax - (iMax & 1); i >= i0 - 2; i -= 2) {
      if (i < 0) continue;
      const z0 = i * ROW + 0.8, z1 = z0 + ROW * 2 - 2.4, zm = (z0 + z1) / 2;
      const cm = cxAt(zm), hwm = hwAt(zm), tt = fogT(zm);
      const city = getCity(i), gm = gy(zm);
      for (const side of [-1, 1]) {
        const arr = side < 0 ? city.L : city.R;
        for (let k = arr.length - 1; k >= 0; k--) drawBuilding(arr[k], side, cm, hwm, z0, z1, tt, th, oh, gm);
      }
    }

    // 2) trek
    for (let i = iMax; i >= i0; i--) drawRow(i, th, beat, oh);

    // 3) to'siqlar + sharcha
    let ballDone = false;
    for (let i = iMax; i >= i0; i--) {
      if (!ballDone && i * ROW + ROW / 2 <= ball.z) { drawBall(); ballDone = true; }
      const row = getRow(i);
      if (!row.obs.length) continue;
      const cm = cxAt(i * ROW + ROW / 2), tt = fogT(i * ROW + ROW / 2);
      for (const o of row.obs) {
        if (o.t === 'b') drawBox(cm + o.a, cm + o.b, i * ROW + 1.2, i * ROW + ROW - 1.2, o.h, 150, tt, true, Math.max(0, 1 - (timeNow - o.t0) * 3));
        else drawBox(cm + o.a, cm + o.b, i * ROW + 1.2, i * ROW + ROW - 1.2, o.h, oh, tt);
      }
    }
    if (!ballDone) drawBall();

    drawParticles();
    drawSpeedLines();
    ctx.restore();

    // yorug'lik (bloom) effekti
    if (bloomOn) {
      bctx.clearRect(0, 0, bloom.width, bloom.height);
      bctx.drawImage(canvas, 0, 0, bloom.width, bloom.height);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.2 + beat * 0.06;
      ctx.drawImage(bloom, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
  }

  /* ============================================================
     ZARRALAR
     ============================================================ */
  function burst(x, y, z, n, h, power) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = (0.3 + Math.random()) * power;
      particles.push({
        x, y, z, vx: Math.cos(a) * s, vy: Math.random() * s * 0.9 + 1, vz: Math.sin(a) * s * 0.7,
        life: 0.6 + Math.random() * 0.7, max: 1.3, hue: h + Math.random() * 40 - 20, size: 0.12 + Math.random() * 0.14,
      });
    }
  }

  /* ============================================================
     YANGILASH
     ============================================================ */
  function setHud() {
    const m = Math.max(0, Math.floor((ball.z - 12) / 5));
    if (m !== lastScore) { lastScore = m; el.score.textContent = m; }
    el.speedBar.style.width = Math.max(0, Math.min(100, (speed - MODE.vMin) / (MODE.vMax - MODE.vMin) * 100)) + '%';
    return m;
  }

  function showZone() {
    el.zone.textContent = 'ZONA ' + (zone + 1) + ' · ' + ZONE_NAMES[zone % ZONE_NAMES.length];
    el.zone.classList.remove('flash'); void el.zone.offsetWidth; el.zone.classList.add('flash');
  }

  function setMode(k) {
    if (!MODES[k]) return;
    modeKey = k; MODE = MODES[k];
    try { localStorage.setItem('neonSlideMode', k); } catch (e) {}
    best = loadBest(k);
    document.querySelectorAll('.mode-btn').forEach((b) => {
      const on = b.dataset.mode === k;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    el.menuBest.textContent = best; el.best.textContent = best;
    el.menuModeName.textContent = MODE.name;
    el.modeTag.textContent = MODE.name; el.modeTag.className = 'mode-tag ' + k;
    if (state === 'menu') { resetTrack(); ball.z = 12; ball.x = 0; ball.ay = terrain(12); }
  }

  function startGame() {
    resetTrack();
    Object.assign(ball, { x: 0, y: 0, z: 12, vx: 0, vy: 0, falling: false, onGround: true, rot: 0, visible: true });
    ball.ay = terrain(12); ball.vy = terrainSlope(12) * MODE.vMin;   // boshidanoq nishab bo'ylab harakat
    speed = MODE.vMin; t = 0; zone = 0; hue = targetHue = ZONE_HUES[0];
    particles = []; shake = 0; jumpBuf = 0; lastScore = -1; roll = 0;
    refH = ball.ay; camX = 0; camRel = camY = CAM_UP; camZ = ball.z - CAM_BACK;
    state = 'play';
    el.menu.classList.add('hidden'); el.over.classList.add('hidden'); el.hud.classList.remove('hidden');
    el.best.textContent = best;
    showZone();
    Audio.start(); Audio.duck(false);
  }

  function toMenu() {
    state = 'menu';
    resetTrack();
    Object.assign(ball, { x: 0, y: 0, z: 12, vx: 0, vy: 0, falling: false, onGround: true, visible: false });
    ball.ay = terrain(12);
    particles = []; shake = 0; roll = 0;
    el.over.classList.add('hidden'); el.hud.classList.add('hidden'); el.menu.classList.remove('hidden');
    el.menuBest.textContent = best;
    Audio.duck(false);
  }

  function die(reason) {
    if (state !== 'play') return;
    state = 'over';
    const m = setHud();
    const record = m > best;
    if (record) { best = m; try { localStorage.setItem('neonSlideBest_' + modeKey, String(best)); } catch (e) {} }
    el.best.textContent = best;
    if (reason === 'crash') {
      ball.visible = false;
      burst(ball.x, ball.y + R, ball.z, 70, 190, 9);
      burst(ball.x, ball.y + R, ball.z, 40, hue + 60, 6);
      shake = 16; Audio.sfx('crash');
      el.reason.textContent = MODE.name + " rejim · to'siqqa urilding.";
    } else {
      el.reason.textContent = MODE.name + " rejim · yo'ldan chiqib ketding.";
    }
    Audio.duck(true);
    overTimer = reason === 'crash' ? 0.7 : 0.15;
    el.finalScore.textContent = m + ' m';
    el.finalBest.textContent = best + ' m';
    el.newRecord.classList.toggle('hidden', !record || m < 5);
  }

  // 'crash' | {bounce: blok} | null
  function checkBlocks(gs) {
    const i = Math.floor(ball.z / ROW);
    const cyp = ball.y + R;
    for (let k = i - 1; k <= i + 1; k++) {
      if (k < 0) continue;
      const row = getRow(k);
      if (!row.obs.length) continue;
      const z0 = k * ROW + 1.2, z1 = k * ROW + ROW - 1.2, cm = cxAt(k * ROW + ROW / 2);
      for (const o of row.obs) {
        if (o.t === 'b') {                                   // tepasidan tushsa sakratadi
          const inside = ball.x > cm + o.a - 0.4 && ball.x < cm + o.b + 0.4 && ball.z > z0 - 0.4 && ball.z < z1 + 0.4;
          if (inside && ball.y >= o.h - 0.5 && ball.y <= o.h + 0.9 && (ball.vy - gs * speed) <= 2) return { bounce: o };
        }
        const dx = ball.x - Math.max(cm + o.a, Math.min(cm + o.b, ball.x));
        const dy = cyp - Math.max(0, Math.min(o.h, cyp));
        const dz = ball.z - Math.max(z0, Math.min(z1, ball.z));
        if (dx * dx + dy * dy + dz * dz < R * R * 0.8) return 'crash';
      }
    }
    return null;
  }

  function update(dt) {
    timeNow += dt;

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vy -= 18 * dt;
      if (p.y < -0.2 && p.vy < 0) p.vy *= -0.4;
    }
    shake *= Math.pow(0.001, dt);

    const diff = ((targetHue - hue + 540) % 360) - 180;
    hue += diff * Math.min(1, dt * 1.6);

    if (state === 'menu') {
      ball.z += 22 * dt; ball.x += (cxAt(ball.z) - ball.x) * Math.min(1, dt * 3);
      ball.visible = false; ball.ay = terrain(ball.z); ball.y = 0;
      speed = 22;
      bgScroll += ((cxAt(ball.z + 40) - cxAt(ball.z)) / 40) * 22 * dt * 60;
      follow(dt);
      return;
    }

    if (state === 'over') {
      if (ball.falling) { ball.vy -= G * dt; ball.ay += ball.vy * dt; ball.z += speed * 0.5 * dt; ball.y = ball.ay - terrain(ball.z); }
      speed *= Math.pow(0.15, dt);
      follow(dt);
      overTimer -= dt;
      if (overTimer <= 0 && el.over.classList.contains('hidden')) el.over.classList.remove('hidden');
      return;
    }

    /* ---- play ---- */
    t += dt;
    const target = Math.min(MODE.vMax, MODE.vMin + t * MODE.acc + zone * 1.5);
    speed += (target - speed) * Math.min(1, dt * 2);
    ball.z += speed * dt;
    ball.rot += speed * dt / R;

    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const lat = 12 + speed * 0.15;
    ball.vx += (dir * lat - ball.vx) * Math.min(1, dt * 10);
    ball.x += ball.vx * dt;

    const ci = Math.floor(ball.z / ROW), row = getRow(ci);
    const cx = cxAt(ball.z), hw = hwAt(ball.z);
    const solid = !row.gap && Math.abs(ball.x - cx) <= hw + 0.3;
    const gH = terrain(ball.z), gs = terrainSlope(ball.z);   // yer balandligi va qiyaligi
    ball.y = ball.ay - gH;

    jumpBuf = Math.max(0, jumpBuf - dt);
    if (!ball.falling && ball.y < 0.35 && jumpBuf > 0) {
      ball.vy = JUMP_V + gs * speed; jumpBuf = 0; ball.onGround = false;
      Audio.sfx('jump'); burst(ball.x, 0.1, ball.z, 8, 190, 3);
    }

    ball.vy -= G * dt; ball.ay += ball.vy * dt;
    ball.y = ball.ay - gH;
    if (!ball.falling) {
      if (ball.ay <= gH) {
        if (solid) { ball.ay = gH; ball.y = 0; ball.vy = gs * speed; ball.onGround = true; }   // nishab bo'ylab sirpanadi
        else { ball.falling = true; ball.onGround = false; Audio.sfx('fall'); }
      } else ball.onGround = false;                                                              // tushishda havoga uchadi
    } else {
      if (solid && ball.y < -0.3) { die('crash'); return; }
      if (ball.y < -14) { die('fall'); return; }
    }

    if (!ball.falling && row.boost && !row.boost.used && ball.y < 0.8) {
      const z0 = ci * ROW + 1.5, z1 = ci * ROW + ROW - 1.5, bx = cxAt(ci * ROW + ROW / 2) + row.boost.x;
      if (ball.z > z0 && ball.z < z1 && Math.abs(ball.x - bx) < row.boost.w / 2 + 0.5) {
        row.boost.used = true;
        ball.vy = BOOST_V + gs * speed; ball.ay = gH + 0.02; ball.y = 0.02; ball.onGround = false;
        zone++; targetHue = ZONE_HUES[zone % ZONE_HUES.length];
        showZone(); Audio.sfx('boost');
        burst(ball.x, 0.2, ball.z, 60, 48, 8);
        shake = 7;
      }
    }

    // yugurish boosti (bo'shliq oldidan)
    if (!ball.falling && row.run && !row.run.used && ball.y < 1.0 && ball.z > ci * ROW + 1 && ball.z < ci * ROW + ROW - 1) {
      row.run.used = true;
      speed = Math.min(MODE.vMax + 14, speed + RUN_BOOST);
      shake = 4; Audio.sfx('run');
      burst(ball.x, 0.3, ball.z - 1, 50, 25, 7);
    }

    // uchirish rampasi: oxiriga yetganda otib yuboradi
    if (!ball.falling && row.ramp && !row.ramp.kicked && ball.y < 0.6 && ball.z > ci * ROW + ROW - 2.2) {
      row.ramp.kicked = true;
      ball.vy = RAMP_V + gs * speed; ball.ay = gH + 0.05; ball.y = 0.05; ball.onGround = false;
      Audio.sfx('kick'); burst(ball.x, 0.3, ball.z, 30, 330, 6); shake = 5;
    }

    // trampolin
    if (!ball.falling && row.tramp && ball.y < 0.8 && timeNow - row.tramp.t > 0.6) {
      const tz0 = ci * ROW + 2, tz1 = ci * ROW + ROW - 2, tx = cxAt(ci * ROW + ROW / 2) + row.tramp.x;
      if (ball.z > tz0 - 0.4 && ball.z < tz1 + 0.4 && Math.abs(ball.x - tx) < row.tramp.w / 2 + 0.4) {
        row.tramp.t = timeNow;
        ball.vy = TRAMP_V + gs * speed; ball.ay = gH + 0.05; ball.y = 0.05; ball.onGround = false;
        Audio.sfx('boing'); burst(ball.x, 0.3, ball.z, 22, 150, 5);
      }
    }

    // to'siqlar va sakrash bloklari
    if (!ball.falling) {
      const hit = checkBlocks(gs);
      if (hit === 'crash') { die('crash'); return; }
      if (hit && hit.bounce) {
        const o = hit.bounce;
        o.t0 = timeNow;
        ball.ay = gH + o.h; ball.y = o.h; ball.vy = BLOCK_V + gs * speed; ball.onGround = false;
        Audio.sfx('boing'); burst(ball.x, o.h, ball.z, 22, 150, 5);
      }
    }

    if (!ball.falling && ball.y < 0.1) {
      for (let n = 0; n < 2; n++) {
        particles.push({
          x: ball.x + (Math.random() - 0.5) * 0.5, y: 0.1, z: ball.z - 0.7,
          vx: (Math.random() - 0.5) * 2, vy: 1 + Math.random() * 3, vz: -1 - Math.random() * 3,
          life: 0.45, max: 0.45, hue: hue - 80, size: 0.1 + Math.random() * 0.08,
        });
      }
    }

    roll += ((-ball.vx * 0.0028) - roll) * Math.min(1, dt * 5);
    const slope = (cxAt(ball.z + 40) - cxAt(ball.z)) / 40;
    bgScroll += slope * speed * dt * 60;

    follow(dt);

    const m = setHud();
    if (m > best) el.best.textContent = m;
  }

  function follow(dt) {
    refH = terrain(ball.z);
    camX += (ball.x - camX) * Math.min(1, dt * 7);
    camRel += (CAM_UP + Math.max(0, ball.y) * 0.55 - camRel) * Math.min(1, dt * 5);
    camZ = ball.z - CAM_BACK;
    // kamera orqadagi (balandroq) yerdan pastga tushib ketmasin
    const minRel = Math.max(terrain(camZ), terrain(camZ + 5)) + 1.3 - refH;
    camY = Math.max(camRel, minRel);
    if (state === 'menu') camX += (cxAt(ball.z) - camX) * Math.min(1, dt * 2);
  }

  /* ============================================================
     KIRITISH
     ============================================================ */
  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'jump', KeyW: 'jump', Space: 'jump',
  };
  const overVisible = () => state === 'over' && !el.over.classList.contains('hidden');

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyM') { toggleMute(); return; }
    if (e.code === 'KeyG') { bloomOn = !bloomOn; return; }
    if (state === 'menu' || overVisible()) {
      const mk = { Digit1: 'easy', Digit2: 'medium', Digit3: 'hard', Numpad1: 'easy', Numpad2: 'medium', Numpad3: 'hard' }[e.code];
      if (mk) { setMode(mk); return; }
    }
    const a = KEYMAP[e.code];
    if (a) e.preventDefault();
    if (state === 'menu' && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); startGame(); return; }
    if (overVisible() && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); startGame(); return; }
    if (overVisible() && e.code === 'Escape') { toMenu(); return; }
    if (a === 'left') input.left = true;
    else if (a === 'right') input.right = true;
    else if (a === 'jump' && state === 'play' && !e.repeat) jumpBuf = 0.14;
  });
  window.addEventListener('keyup', (e) => {
    const a = KEYMAP[e.code];
    if (a === 'left') input.left = false;
    else if (a === 'right') input.right = false;
  });
  window.addEventListener('blur', () => { input.left = input.right = false; });

  document.querySelectorAll('#touch button').forEach((b) => {
    const act = b.dataset.act;
    const down = (e) => {
      e.preventDefault();
      if (act === 'left') input.left = true;
      else if (act === 'right') input.right = true;
      else if (state === 'play') jumpBuf = 0.14;
    };
    const up = (e) => {
      e.preventDefault();
      if (act === 'left') input.left = false;
      else if (act === 'right') input.right = false;
    };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('pointerleave', up);
  });

  function toggleMute() {
    const m = Audio.toggleMute();
    el.mute.classList.toggle('off', m);
  }

  document.querySelectorAll('.mode-btn').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  el.play.addEventListener('click', startGame);
  el.retry.addEventListener('click', startGame);
  el.menuBtn.addEventListener('click', toMenu);
  el.mute.addEventListener('click', (e) => { e.currentTarget.blur(); toggleMute(); });
  document.addEventListener('visibilitychange', () => Audio.suspend(document.hidden));

  /* ============================================================
     ASOSIY TSIKL
     ============================================================ */
  function init() {
    resize();
    resetTrack();
    setMode(modeKey);
    ball.z = 12; ball.ay = terrain(12); refH = ball.ay; camZ = ball.z - CAM_BACK;
    let last = performance.now();
    (function frame(now) {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      update(dt);
      render();
      requestAnimationFrame(frame);
    })(last);
  }
  init();
})();
