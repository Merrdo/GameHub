/* DD — tepe-vadi süzülme oyunu
 * Kontrol: basılı tut = dal (yerçekimi artar), bırak = uç.
 * Katmanlar: createSim (DOM'suz fizik) + tarayıcı katmanı (çizim, ses, giriş).
 */
(function () {
'use strict';

/* ================================================================
 *  FİZİK
 * ================================================================ */
var G = 1500;        // yerçekimi (birim/sn²)
var DIVE = 2300;     // basılıyken eklenen yerçekimi
var R = 22;          // top yarıçapı (dünya birimi)
var CAP = 1050;      // azami hız
var STEP = 1 / 120;  // sabit fizik adımı

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function createSim() {
  var keys = [], gems = [], events = [];
  var T = { y: 0, d: 0, dd: 0 };
  var rng = Math.random, lastPeak = true;
  var S = { keys: keys, gems: gems, events: events, T: T, R: R };

  function rnd(a, b) { return a + (b - a) * rng(); }

  // Zemin: anahtar noktalar arasında kosinüs enterpolasyonu (y aşağı pozitif)
  function ter(x) {
    var lo = 0, hi = keys.length - 2;
    while (lo < hi) { var m = (lo + hi + 1) >> 1; if (keys[m].x <= x) lo = m; else hi = m - 1; }
    var a = keys[lo], b = keys[lo + 1], L = b.x - a.x;
    var t = (x - a.x) / L; if (t < 0) t = 0; else if (t > 1) t = 1;
    var d = b.y - a.y, c = Math.cos(Math.PI * t), s = Math.sin(Math.PI * t);
    T.y = a.y + d * (1 - c) * 0.5;
    T.d = d * Math.PI / (2 * L) * s;
    T.dd = d * Math.PI * Math.PI / (2 * L * L) * c;
  }
  S.ter = ter;

  function addKey() {
    var k = keys[keys.length - 1];
    var prog = Math.min(1, k.x / 40000);
    var d = rnd(150, 205) * (1 + 0.25 * prog);
    var r = rng(); if (r < 0.12) d *= 0.7; else if (r > 0.9) d *= 1.2;
    var L = rnd(400, 560) * (1 - 0.1 * prog);
    if (keys.length < 7) { d = rnd(100, 135); L = rnd(520, 600); }   // ilk tepeler yumuşak
    var y = lastPeak ? Math.min(150, k.y + d) : Math.max(-140, k.y - d);
    var b = { x: k.x + L, y: y };
    keys.push(b);
    var wasPeak = lastPeak; lastPeak = !lastPeak;
    if (rng() < 0.62) {
      var n = 4 + ((rng() * 3) | 0), i, gx;
      if (wasPeak) {            // tepeden fırlayanlar için havada yay
        for (i = 0; i < n; i++) {
          var dx = 50 + i * 58;
          gems.push({ x: k.x + dx, y: k.y - 72 + 0.5 * G * Math.pow(dx / 700, 2), ph: rng() * 6.28, got: false });
        }
      } else {                  // vadi dibinde yerde sıra
        for (i = 0; i < n; i++) {
          gx = k.x + L * 0.12 + i * 52; ter(gx);
          gems.push({ x: gx, y: T.y - 42, ph: rng() * 6.28, got: false });
        }
      }
    }
  }
  function ensure(xmax) { while (keys[keys.length - 1].x < xmax) addKey(); }
  S.ensure = ensure;

  S.reset = function (seed) {
    rng = mulberry32(seed || ((Math.random() * 1e9) | 0));
    keys.length = 0; gems.length = 0; events.length = 0;
    keys.push({ x: -700, y: 90 }, { x: 0, y: -70 }); lastPeak = true;
    ensure(2600);
    ter(0);
    S.x = 0; S.y = T.y - R; S.px = S.x; S.py = S.y;
    S.s = 0; S.vx = 0; S.vy = 0; S.grounded = true; S.airT = 0;
    S.over = false; S.started = false; S.stall = 0; S.back = 0;
    S.gemCount = 0; S.bonus = 0; S.combo = 0; S.bestCombo = 0; S.t = 0; S.hold = false; S.slope = 0;
  };
  S.start = function () { S.started = true; S.s = 470; };
  S.score = function () { return Math.floor(Math.max(0, S.x) / 50) + S.bonus; };

  function end(reason) { S.over = true; events.push({ k: 'over', x: S.x, y: S.y, reason: reason }); }

  S.step = function (dt, hold) {
    S.px = S.x; S.py = S.y;
    if (S.over || !S.started) return;
    S.t += dt; S.hold = hold;
    var g = G + (hold ? DIVE : 0), len;

    if (S.grounded) {
      ter(S.x); len = Math.sqrt(1 + T.d * T.d);
      S.s += g * T.d / len * dt;
      S.s -= (0.00035 * S.s * Math.abs(S.s) + 0.03 * S.s) * dt;
      if (S.s > CAP) S.s = CAP;
      S.x += S.s / len * dt;
      ter(S.x); len = Math.sqrt(1 + T.d * T.d);
      S.y = T.y - R * len; S.slope = T.d;
      if (S.s > 0 && T.dd > 0 && S.s * S.s * T.dd > g * len * len) {      // tepede kopma
        S.grounded = false; S.vx = S.s / len; S.vy = S.s * T.d / len; S.airT = 0;
        events.push({ k: 'takeoff', x: S.x, y: S.y, sp: S.s });
      }
      if (S.s < 60) S.stall += dt; else S.stall = 0;
      if (S.s < -30) S.back += dt; else S.back = 0;
      if (S.stall > 1.3 || S.back > 1.0) end('stall');
    } else {
      S.vy += g * dt; S.vx -= S.vx * 0.03 * dt;
      S.x += S.vx * dt; S.y += S.vy * dt; S.airT += dt;
      ter(S.x); len = Math.sqrt(1 + T.d * T.d);
      var gy = T.y - R * len;
      if (S.y >= gy) {
        var vt = (S.vx + S.vy * T.d) / len, vn = (S.vx * T.d - S.vy) / len;
        var sp = Math.hypot(S.vx, S.vy), impact = vn < 0 ? -vn : 0;
        S.grounded = true; S.y = gy; S.s = vt; S.slope = T.d;
        var perfect = S.airT > 0.22 && sp > 300 && impact < 0.30 * sp;
        var hard = impact > 520;
        if (perfect) {
          S.combo++; if (S.combo > S.bestCombo) S.bestCombo = S.combo;
          S.s = Math.min(CAP, S.s + 40 + S.combo * 6);
          S.bonus += 5 * Math.min(S.combo, 6);
        } else if (hard) S.combo = 0;
        events.push({ k: 'land', x: S.x, y: S.y, perfect: perfect, hard: hard, impact: impact, combo: S.combo, sp: sp, slope: T.d });
      }
    }

    // elmaslar
    for (var i = 0; i < gems.length; i++) {
      var gm = gems[i];
      if (gm.got || gm.x < S.x - 60 || gm.x > S.x + 60) continue;
      var dx2 = gm.x - S.x, dy2 = gm.y - S.y;
      if (dx2 * dx2 + dy2 * dy2 < (R + 16) * (R + 16)) {
        gm.got = true; S.gemCount++; S.bonus += 5;
        if (S.s > 0 && S.grounded) S.s = Math.min(CAP, S.s + 6);
        events.push({ k: 'gem', x: gm.x, y: gm.y });
      }
    }

    // üretim ve temizlik
    ensure(S.x + 2400);
    while (keys.length > 8 && keys[2].x < S.x - 1500) keys.shift();
    while (gems.length && gems[0].x < S.x - 1200) gems.shift();
  };

  S.reset();
  return S;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createSim: createSim, STEP: STEP, R: R };
}
if (typeof document === 'undefined') return;
window.DD = window.DD || { games: {} };
DD.games.tepe = { start: function () {

/* ================================================================
 *  TARAYICI KATMANI
 * ================================================================ */
var stage = document.getElementById('stage');
var cv = document.createElement('canvas');
cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:none';
stage.appendChild(cv);
var ctx = cv.getContext('2d', { alpha: false });

var W = 1, H = 1, DPR = 1, K = 1, VW = 560, VH = 640;
function resize() {
  var r = stage.getBoundingClientRect();
  W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  K = Math.min(W / 560, H / 640);
  VW = W / K; VH = H / K;
}
resize();
var ro = window.ResizeObserver ? new ResizeObserver(resize) : null; if (ro) ro.observe(stage);
window.addEventListener('resize', resize);
var raf = 0, alive = true;

function lsGet(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

/* ---------- yardımcılar ---------- */
function lerp(a, b, t) { return a + (b - a) * t; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function hash(i) {
  var h = Math.imul(i | 0, 0x27d4eb2d) ^ 0x165667b1;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13;
  return ((h >>> 0) % 10000) / 10000;
}
function hex(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
function rgbMix(a, b, t) {
  return 'rgb(' + ((a[0] + (b[0] - a[0]) * t) | 0) + ',' + ((a[1] + (b[1] - a[1]) * t) | 0) + ',' + ((a[2] + (b[2] - a[2]) * t) | 0) + ')';
}

/* ---------- renk temaları: şafak, gündüz, akşam, gece ---------- */
var THEMES = [
  { sky: ['#F0A39B', '#F4B6A0', '#F7CBA6'], far: ['#E08C8A', '#C87685', '#A8607C'], ground: '#4D3556', stripe: '#F3C56B', strata: '#6A4B74', sun: '#FFF0C8', cloud: '#F9D9C6', night: 0 },
  { sky: ['#86CFD0', '#A2DCD3', '#C0EACF'], far: ['#68B7B0', '#4A9C9A', '#2F807F'], ground: '#1D5457', stripe: '#EBD47C', strata: '#2E7576', sun: '#FFF5D2', cloud: '#E8F6EA', night: 0 },
  { sky: ['#E27C62', '#EA9768', '#F2B374'], far: ['#C25F52', '#9A4A55', '#743C58'], ground: '#37243F', stripe: '#F4A95C', strata: '#503558', sun: '#FFDF9B', cloud: '#F4BE98', night: 0 },
  { sky: ['#161D40', '#1F2850', '#2A3562'], far: ['#37467F', '#2C3A70', '#222F5C'], ground: '#0F1631', stripe: '#7F93D9', strata: '#1D2754', sun: '#EFE8D0', cloud: '#34427F', night: 1 }
].map(function (t) {
  return {
    sky: t.sky.map(hex), far: t.far.map(hex), ground: hex(t.ground), stripe: hex(t.stripe),
    strata: hex(t.strata), sun: hex(t.sun), cloud: hex(t.cloud), night: t.night
  };
});
var C = { sky: ['', '', ''], far: ['', '', ''], ground: '', stripe: '', strata: '', sun: '', cloud: '', night: 0 };
var THEME_LEN = 12000;
function mixTheme(x) {
  var u = ((0.9 + x / THEME_LEN) % 4 + 4) % 4, i = Math.floor(u), f = u - i;
  f = clamp((f - 0.35) / 0.65, 0, 1); f = f * f * (3 - 2 * f);
  var A = THEMES[i], B = THEMES[(i + 1) % 4], j;
  for (j = 0; j < 3; j++) { C.sky[j] = rgbMix(A.sky[j], B.sky[j], f); C.far[j] = rgbMix(A.far[j], B.far[j], f); }
  C.ground = rgbMix(A.ground, B.ground, f); C.stripe = rgbMix(A.stripe, B.stripe, f);
  C.strata = rgbMix(A.strata, B.strata, f); C.sun = rgbMix(A.sun, B.sun, f);
  C.cloud = rgbMix(A.cloud, B.cloud, f); C.night = lerp(A.night, B.night, f);
  C.phase = (0.9 + x / THEME_LEN) / 4;
}

var INK = '#241629', CREAM = '#FFF6E6', GOLD = '#FFC83D';
var BALL = '#FF6A4D', BALL_SHADE = '#D4432E', BALL_LIGHT = '#FF8A70';

/* ---------- ses (varsayılan kapalı: podcast / müzik dinlerken rahatsız etmesin) ---------- */
var snd = { ctx: null, on: lsGet('dd.snd', '0') === '1', master: null, windG: null, windF: null };
function sndInit() {
  if (!snd.on) return;
  if (snd.ctx) { if (snd.ctx.state === 'suspended') snd.ctx.resume(); return; }
  var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  var c = snd.ctx = new AC();
  snd.master = c.createGain(); snd.master.gain.value = 0.85; snd.master.connect(c.destination);
  var len = c.sampleRate * 1.5, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  var src = c.createBufferSource(); src.buffer = buf; src.loop = true;
  snd.windF = c.createBiquadFilter(); snd.windF.type = 'bandpass'; snd.windF.frequency.value = 500; snd.windF.Q.value = 0.7;
  snd.windG = c.createGain(); snd.windG.gain.value = 0;
  src.connect(snd.windF); snd.windF.connect(snd.windG); snd.windG.connect(snd.master); src.start();
}
function tone(freq, dur, type, vol, delay, slideTo) {
  if (!snd.on || !snd.ctx) return;
  var c = snd.ctx, t0 = c.currentTime + (delay || 0);
  var o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(snd.master); o.start(t0); o.stop(t0 + dur + 0.05);
}
var PENT = [0, 2, 4, 7, 9];
var sfx = {
  gem: function (n) {
    var f = 523.25 * Math.pow(2, PENT[n % 5] / 12 + Math.floor(n / 5) % 2);
    tone(f, 0.32, 'triangle', 0.12); tone(f * 2, 0.18, 'sine', 0.035);
  },
  perfect: function () {
    tone(392, 0.6, 'sine', 0.07); tone(493.9, 0.6, 'sine', 0.06, 0.03); tone(587.3, 0.7, 'sine', 0.06, 0.06);
    tone(1568, 0.25, 'sine', 0.025, 0.08);
  },
  land: function (imp) {
    var v = clamp(imp / 600, 0.15, 1);
    tone(150, 0.14, 'sine', 0.2 * v, 0, 52);
  },
  over: function () { tone(330, 0.4, 'triangle', 0.09); tone(247, 0.6, 'triangle', 0.09, 0.2); },
  start: function () { tone(392, 0.18, 'triangle', 0.08, 0, 587); }
};
function sndUpdate(speed, diving) {
  if (!snd.ctx || !snd.windG) return;
  var tg = snd.on && sim.started && !sim.over ? clamp(speed / 1000, 0, 1) * 0.05 + (diving ? 0.012 : 0) : 0;
  snd.windG.gain.setTargetAtTime(tg, snd.ctx.currentTime, 0.08);
  snd.windF.frequency.setTargetAtTime(350 + speed * 1.4, snd.ctx.currentTime, 0.1);
}
function vib(ms) { if (snd.on && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} } }

/* ---------- oyun durumu ---------- */
var sim = createSim();
var state = 'ready', hold = false;
var best = parseInt(lsGet('dd.best', '0'), 10) || 0;
var runs = parseInt(lsGet('dd.runs', '0'), 10) || 0;
var camX = 0, camY = 0, camOff = 0, shake = 0, tNow = 0, overT = 0, newBest = false, fade = 0;
var sq = 0, sqV = 0, blink = 3, happyT = 0, dustT = 0, gemStreak = 0, gemStreakT = 0, scorePop = 0;
var parts = [], rings = [], pops = [], trail = [];
var snapCam = true;

function resetRun() {
  sim.reset(); state = 'ready'; hold = false; parts.length = 0; rings.length = 0; pops.length = 0; trail.length = 0;
  sq = 0; sqV = 0; happyT = 0; gemStreak = 0; snapCam = true; newBest = false;
}
resetRun();

/* ---------- giriş ---------- */
var btn = { x: 0, y: 0, r: 26 }, homeB = { x: 0, y: 0 };
function hitBtn(px, py) { var dx = px - btn.x, dy = py - btn.y; return dx * dx + dy * dy < 34 * 34; }

cv.addEventListener('pointerdown', function (e) {
  e.preventDefault();
  var r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  if (hitBtn(px, py)) {
    snd.on = !snd.on; lsSet('dd.snd', snd.on ? '1' : '0');
    if (snd.on) { sndInit(); sfx.gem(2); }
    return;
  }
  var hx = px - homeB.x, hy = py - homeB.y;
  if (hx * hx + hy * hy < 34 * 34) { DD.home(); return; }
  try { cv.setPointerCapture(e.pointerId); } catch (er) {}
  sndInit();
  if (state === 'ready') {
    state = 'play'; sim.start(); sfx.start(); hold = true;
    runs++; lsSet('dd.runs', String(runs));
  } else if (state === 'play') {
    hold = true;
  } else if (state === 'over' && overT > 0.45) {
    fade = 1; resetRun(); state = 'play'; sim.start(); sfx.start(); hold = true;
    runs++; lsSet('dd.runs', String(runs));
  }
}, { passive: false });
function release() { hold = false; }
cv.addEventListener('pointerup', release);
cv.addEventListener('pointercancel', release);
cv.addEventListener('lostpointercapture', release);
window.addEventListener('blur', release);
document.addEventListener('visibilitychange', release);
cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });

/* ---------- efektler ---------- */
function burst(x, y, n, cols, spd, grav, life, size) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * 6.283, v = spd * (0.4 + Math.random() * 0.6);
    parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.4), max: life, g: grav,
      size: size * (0.6 + Math.random() * 0.6), col: cols[(Math.random() * cols.length) | 0], rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 12, shape: 1 });
  }
}
function updateFx(dt) {
  var i, p;
  for (i = parts.length - 1; i >= 0; i--) {
    p = parts[i]; p.life -= dt;
    if (p.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
    p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    if (p.drag) { p.vx -= p.vx * p.drag * dt; p.vy -= p.vy * p.drag * dt; }
  }
  for (i = rings.length - 1; i >= 0; i--) { rings[i].t += dt; if (rings[i].t > rings[i].dur) rings.splice(i, 1); }
  for (i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t > 1.0) pops.splice(i, 1); }
  // top yayı (ezilme/uzama)
  sqV += (-260 * sq - 16 * sqV) * dt; sq += sqV * dt;
  blink -= dt; if (blink < -0.12) blink = 2 + Math.random() * 2.5;
  if (happyT > 0) happyT -= dt;
  if (gemStreakT > 0) { gemStreakT -= dt; if (gemStreakT <= 0) gemStreak = 0; }
  if (shake > 0) shake = Math.max(0, shake - dt * 30);
  if (scorePop > 0) scorePop = Math.max(0, scorePop - dt * 4);
  if (fade > 0) fade = Math.max(0, fade - dt * 3.2);
}

function handleEvents() {
  var ev = sim.events;
  for (var i = 0; i < ev.length; i++) {
    var e = ev[i], k;
    if (e.k === 'gem') {
      burst(e.x, e.y, 7, [GOLD, CREAM], 150, 200, 0.45, 5);
      sfx.gem(gemStreak); gemStreak++; gemStreakT = 1.1; vib(6); scorePop = 1;
    } else if (e.k === 'takeoff') {
      sq = -0.14; sqV = 0;
    } else if (e.k === 'land') {
      var pc = Math.min(0.34, e.impact / 1500);
      sq = pc; sqV = 0;
      if (e.hard) { shake = 5; sfx.land(e.impact); vib(14); }
      else if (e.impact > 120) sfx.land(e.impact);
      var cols = [C.stripe, CREAM];
      if (e.impact > 140) burst(e.x, e.y + R * 0.8, 6, cols, 120, 260, 0.4, 4);
      if (e.perfect) {
        rings.push({ x: e.x, y: e.y, t: 0, dur: 0.5 });
        happyT = 0.8; sfx.perfect(); vib(10); scorePop = 1;
        pops.push({ x: e.x, y: e.y - 60, t: 0, txt: e.combo > 1 ? 'mükemmel ×' + e.combo : 'mükemmel' });
      }
    } else if (e.k === 'over') {
      state = 'over'; overT = 0; hold = false; sfx.over();
      burst(e.x, e.y, 10, [BALL, CREAM, INK], 160, 300, 0.7, 5);
      var sc = sim.score();
      if (sc > best) { best = sc; newBest = sc > 0; lsSet('dd.best', String(best)); }
      sq = 0.3; sqV = 0;
    }
  }
  ev.length = 0;
}

/* ---------- çizim yardımcıları ---------- */
var tx = 0, ty = 0;   // dünya → ekran
function X(wx) { return (wx - camX) * K; }
function Y(wy) { return (wy - camY) * K; }

var stars = [];
for (var si = 0; si < 46; si++) stars.push({ x: hash(si * 3 + 1), y: hash(si * 3 + 2) * 0.55, s: 1 + hash(si * 3 + 3) * 1.8, p: hash(si * 7) * 6.28 });

var clouds = [];
for (var ci = 0; ci < 7; ci++) clouds.push({ x: hash(ci * 11 + 5), y: 0.08 + hash(ci * 11 + 6) * 0.30, w: 70 + hash(ci * 11 + 7) * 70, par: 0.06 + hash(ci * 11 + 8) * 0.09 });

var FAR = [
  { base: 0.50, amp: 62, f1: 0.0042, f2: 0.011, par: 0.10, ph: 0.0 },
  { base: 0.57, amp: 52, f1: 0.0058, f2: 0.0145, par: 0.20, ph: 2.1 },
  { base: 0.65, amp: 44, f1: 0.0075, f2: 0.0175, par: 0.34, ph: 4.4 }
];

function drawSky() {
  var cuts = [0, 0.34, 0.62, 1], j;
  for (j = 0; j < 3; j++) {
    ctx.fillStyle = C.sky[j];
    ctx.fillRect(0, Math.floor(H * cuts[j]), W, Math.ceil(H * (cuts[j + 1] - cuts[j])) + 1);
  }
  // yıldızlar
  if (C.night > 0.02) {
    ctx.fillStyle = CREAM;
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i], sx = ((s.x * W - camX * K * 0.02) % W + W) % W, sy = s.y * H;
      var tw = 0.55 + 0.45 * Math.sin(tNow * 1.6 + s.p);
      ctx.globalAlpha = C.night * tw;
      var z = s.s * Math.max(1, K * 1.1);
      ctx.fillRect(sx - z / 2, sy - z / 2, z, z);
      if (s.s > 2.2) { ctx.fillRect(sx - z * 1.4, sy - z / 6, z * 2.8, z / 3); ctx.fillRect(sx - z / 6, sy - z * 1.4, z / 3, z * 2.8); }
    }
    ctx.globalAlpha = 1;
  }
  // güneş / ay
  var rs = Math.min(W, H) * 0.11;
  var sunY = H * (0.5 - 0.22 * Math.sin(C.phase * 6.2832));
  ctx.fillStyle = C.sun;
  ctx.beginPath(); ctx.arc(W * 0.72, sunY, rs, 0, 6.2832); ctx.fill();
  // bulutlar (tek yol = birleşik, saydamlık yok)
  ctx.fillStyle = C.cloud;
  var wrap = W + 360;
  for (var c = 0; c < clouds.length; c++) {
    var cl = clouds[c], cx = (((cl.x * wrap - camX * K * cl.par) % wrap) + wrap) % wrap - 180, cy = cl.y * H, w = cl.w * K, h = w * 0.22;
    ctx.beginPath();
    ctx.rect(cx - w * 0.5, cy - h * 0.2, w, h * 1.2);
    ctx.moveTo(cx - w * 0.2 + h * 0.9, cy - h * 0.2); ctx.arc(cx - w * 0.2, cy - h * 0.2, h * 0.9, 0, 6.2832);
    ctx.moveTo(cx + w * 0.12 + h * 1.25, cy - h * 0.35); ctx.arc(cx + w * 0.12, cy - h * 0.35, h * 1.25, 0, 6.2832);
    ctx.moveTo(cx + w * 0.34 + h * 0.7, cy - h * 0.1); ctx.arc(cx + w * 0.34, cy - h * 0.1, h * 0.7, 0, 6.2832);
    ctx.moveTo(cx - w * 0.5 + h * 0.8, cy + h * 0.4); ctx.arc(cx - w * 0.5, cy + h * 0.4, h * 0.8, 0, 6.2832);
    ctx.moveTo(cx + w * 0.5 + h * 0.8, cy + h * 0.4); ctx.arc(cx + w * 0.5, cy + h * 0.4, h * 0.8, 0, 6.2832);
    ctx.fill();
  }
}

function drawFar() {
  var camShift = (camY + 0) * K;
  for (var l = 0; l < 3; l++) {
    var f = FAR[l];
    ctx.fillStyle = C.far[l];
    ctx.beginPath(); ctx.moveTo(-2, H + 2);
    var vy = -(camY - (20 - VH * 0.6)) * K * f.par * 0.6;
    for (var sx = -2; sx <= W + 18; sx += 16) {
      var wx = sx / K + camX * f.par;
      var y = H * f.base + vy + f.amp * K * (Math.sin(wx * f.f1 + f.ph) + 0.55 * Math.sin(wx * f.f2 + f.ph * 1.7));
      ctx.lineTo(sx, y);
    }
    ctx.lineTo(W + 18, H + 2); ctx.closePath(); ctx.fill();
  }
}

var ptsX = new Float32Array(600), ptsY = new Float32Array(600);
function drawGround() {
  var step = Math.max(9, 12 / K), n = 0, wx;
  var x0 = camX - 24, x1 = camX + VW + 24;
  for (wx = x0; wx <= x1 && n < 599; wx += step) { sim.ter(wx); ptsX[n] = (wx - camX) * K; ptsY[n] = (sim.T.y - camY) * K; n++; }
  var i;
  ctx.fillStyle = C.ground;
  ctx.beginPath(); ctx.moveTo(ptsX[0], H + 4);
  for (i = 0; i < n; i++) ctx.lineTo(ptsX[i], ptsY[i]);
  ctx.lineTo(ptsX[n - 1], H + 4); ctx.closePath(); ctx.fill();

  // dikiş çizgileri: dünyaya sabit kısa parçalar
  ctx.strokeStyle = C.strata; ctx.lineWidth = Math.max(1.5, 3 * K); ctx.lineCap = 'round';
  var depths = [34, 72, 116, 168, 230, 300, 380], d;
  for (d = 0; d < depths.length; d++) {
    ctx.beginPath();
    var seg = 44, a = Math.floor((camX - 30) / seg) * seg;
    for (wx = a + (d % 2) * 22; wx < x1; wx += seg) {
      sim.ter(wx); ctx.moveTo((wx - camX) * K, (sim.T.y + depths[d] - camY) * K);
      sim.ter(wx + 13); ctx.lineTo((wx + 13 - camX) * K, (sim.T.y + depths[d] - camY) * K);
      sim.ter(wx + 26); ctx.lineTo((wx + 26 - camX) * K, (sim.T.y + depths[d] - camY) * K);
    }
    ctx.stroke();
  }
  // taşlar
  ctx.fillStyle = C.strata;
  var ia = Math.floor((camX - 40) / 90), ib = Math.floor(x1 / 90);
  for (i = ia; i <= ib; i++) {
    var h1 = hash(i * 5 + 1); if (h1 < 0.45) continue;
    wx = i * 90 + hash(i * 5 + 2) * 70; sim.ter(wx);
    var sy = (sim.T.y + 24 + hash(i * 5 + 3) * 36 - camY) * K, rx = (6 + hash(i * 5 + 4) * 7) * K;
    ctx.beginPath(); ctx.ellipse((wx - camX) * K, sy, rx, rx * 0.6, 0, 0, 6.2832); ctx.fill();
  }
  // üst şerit
  ctx.strokeStyle = C.stripe; ctx.lineWidth = 9 * K; ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  ctx.beginPath();
  for (i = 0; i < n; i++) { if (i) ctx.lineTo(ptsX[i], ptsY[i] + 4.5 * K); else ctx.moveTo(ptsX[i], ptsY[i] + 4.5 * K); }
  ctx.stroke();
  // çimen tutamları
  ctx.lineWidth = Math.max(1.5, 2.8 * K); ctx.lineCap = 'round';
  ctx.beginPath();
  ia = Math.floor((camX - 20) / 64); ib = Math.floor(x1 / 64);
  for (i = ia; i <= ib; i++) {
    var h2 = hash(i * 3 + 9); if (h2 < 0.5) continue;
    wx = i * 64 + h2 * 40; sim.ter(wx);
    var len = Math.sqrt(1 + sim.T.d * sim.T.d), nx = sim.T.d / len, ny = -1 / len;
    var bx = (wx - camX) * K, by = (sim.T.y - camY) * K, L = (9 + h2 * 7) * K;
    for (var b = -1; b <= 1; b++) {
      var ang = Math.atan2(ny, nx) + b * 0.5, ll = L * (b === 0 ? 1 : 0.72);
      ctx.moveTo(bx, by + 1); ctx.lineTo(bx + Math.cos(ang) * ll, by + Math.sin(ang) * ll);
    }
  }
  ctx.stroke();
}

function drawGem(cx, cy, s, spin) {
  var w = 10 * s * Math.max(0.3, Math.abs(Math.cos(spin))), h = 14 * s;
  ctx.beginPath(); ctx.moveTo(cx, cy - h); ctx.lineTo(cx + w, cy); ctx.lineTo(cx, cy + h); ctx.lineTo(cx - w, cy); ctx.closePath();
  ctx.fillStyle = GOLD; ctx.fill();
  ctx.lineWidth = Math.max(1.5, 2.2 * s); ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx - w * 0.15, cy - h * 0.62); ctx.lineTo(cx + w * 0.38, cy - h * 0.1); ctx.lineTo(cx - w * 0.15, cy - h * 0.1); ctx.closePath();
  ctx.fillStyle = CREAM; ctx.fill();
}
function drawGems() {
  var g = sim.gems;
  for (var i = 0; i < g.length; i++) {
    var m = g[i]; if (m.got || m.x < camX - 30 || m.x > camX + VW + 30) continue;
    var bob = Math.sin(tNow * 3 + m.ph) * 4;
    drawGem((m.x - camX) * K, (m.y + bob - camY) * K, K, tNow * 2.4 + m.ph);
  }
}

function drawBall(cx, cy, rr, ang, sa, sp, look, mood) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang); ctx.scale(sa, sp);
  var ca = Math.cos(ang), sn = Math.sin(ang);
  function wo(ox, oy) { return [ox * ca + oy * sn, -ox * sn + oy * ca]; }  // dünyaya göre sabit ışık yönü
  ctx.beginPath(); ctx.arc(0, 0, rr, 0, 6.2832); ctx.fillStyle = BALL_SHADE; ctx.fill();
  ctx.save(); ctx.clip();
  var o = wo(-0.16 * rr, -0.18 * rr);
  ctx.beginPath(); ctx.arc(o[0], o[1], rr * 1.0, 0, 6.2832); ctx.fillStyle = BALL; ctx.fill();
  var h = wo(-0.42 * rr, -0.46 * rr);
  ctx.beginPath(); ctx.ellipse(h[0], h[1], rr * 0.2, rr * 0.12, ang * -1 - 0.7, 0, 6.2832); ctx.fillStyle = BALL_LIGHT; ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(0, 0, rr, 0, 6.2832); ctx.lineWidth = Math.max(2, rr * 0.16); ctx.strokeStyle = INK; ctx.stroke();
  // yüz
  var ex = [rr * (0.14 + look), rr * (0.58 + look)], ey = -rr * 0.12, er = rr * 0.12;
  ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.6, rr * 0.11);
  for (var e = 0; e < 2; e++) {
    if (mood === 'happy') { ctx.beginPath(); ctx.arc(ex[e], ey + er * 0.9, er * 1.25, 3.5, 5.9); ctx.stroke(); }
    else if (mood === 'dead') { ctx.beginPath(); ctx.moveTo(ex[e] - er, ey); ctx.lineTo(ex[e] + er, ey); ctx.stroke(); }
    else {
      var open = mood === 'dive' ? 0.38 : (mood === 'blink' ? 0.1 : (mood === 'wide' ? 1.15 : 1));
      ctx.beginPath(); ctx.ellipse(ex[e], ey, er, er * 1.45 * open, 0, 0, 6.2832); ctx.fill();
    }
  }
  ctx.restore();
}

function drawRibbon() {
  var n = trail.length; if (n < 3) return;
  ctx.fillStyle = CREAM; ctx.globalAlpha = 0.5;
  ctx.beginPath();
  var i, p, q, dx, dy, l, w, nx, ny;
  for (i = 0; i < n; i++) {
    p = trail[i]; q = trail[Math.min(n - 1, i + 1)]; var q0 = trail[Math.max(0, i - 1)];
    dx = q.x - q0.x; dy = q.y - q0.y; l = Math.hypot(dx, dy) || 1; nx = -dy / l; ny = dx / l;
    w = (i / n) * 6 * K * p.w;
    var px = (p.x - camX) * K + nx * w, py = (p.y - camY) * K + ny * w;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  for (i = n - 1; i >= 0; i--) {
    p = trail[i]; q = trail[Math.min(n - 1, i + 1)]; q0 = trail[Math.max(0, i - 1)];
    dx = q.x - q0.x; dy = q.y - q0.y; l = Math.hypot(dx, dy) || 1; nx = -dy / l; ny = dx / l;
    w = (i / n) * 6 * K * p.w;
    ctx.lineTo((p.x - camX) * K - nx * w, (p.y - camY) * K - ny * w);
  }
  ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
}

function drawFx() {
  var i, p;
  for (i = 0; i < parts.length; i++) {
    p = parts[i];
    var a = clamp(p.life / p.max, 0, 1), sz = p.size * K * (p.shape === 2 ? (0.4 + a) : (0.3 + 0.7 * a));
    ctx.fillStyle = p.col;
    if (p.shape === 2) { ctx.beginPath(); ctx.arc((p.x - camX) * K, (p.y - camY) * K, sz, 0, 6.2832); ctx.fill(); }
    else {
      ctx.save(); ctx.translate((p.x - camX) * K, (p.y - camY) * K); ctx.rotate(p.rot);
      ctx.fillRect(-sz, -sz, sz * 2, sz * 2); ctx.restore();
    }
  }
  for (i = 0; i < rings.length; i++) {
    var r = rings[i], t = r.t / r.dur, e = 1 - Math.pow(1 - t, 3);
    ctx.globalAlpha = 1 - t; ctx.strokeStyle = CREAM; ctx.lineWidth = (4 - 3 * t) * K;
    ctx.beginPath(); ctx.arc((r.x - camX) * K, (r.y - camY) * K, (R + 8 + e * 60) * K, 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 1;
  }
}

function stickerText(txt, x, y, size, align, fill) {
  ctx.font = '800 ' + size + 'px ui-rounded, "SF Pro Rounded", "Nunito", system-ui, -apple-system, sans-serif';
  ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, size * 0.2); ctx.strokeStyle = INK; ctx.strokeText(txt, x, y);
  ctx.fillStyle = fill || CREAM; ctx.fillText(txt, x, y);
}

function drawSpeaker(cx, cy, on) {
  ctx.beginPath(); ctx.arc(cx, cy, 22, 0, 6.2832); ctx.fillStyle = CREAM; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = INK; ctx.beginPath();
  ctx.moveTo(cx - 9, cy - 4); ctx.lineTo(cx - 4, cy - 4); ctx.lineTo(cx + 2, cy - 9); ctx.lineTo(cx + 2, cy + 9); ctx.lineTo(cx - 4, cy + 4); ctx.lineTo(cx - 9, cy + 4); ctx.closePath(); ctx.fill();
  ctx.lineCap = 'round'; ctx.lineWidth = 2.4; ctx.beginPath();
  if (on) { ctx.arc(cx + 2, cy, 6, -0.9, 0.9); ctx.moveTo(cx + 2 + 11 * Math.cos(-0.85), cy + 11 * Math.sin(-0.85)); ctx.arc(cx + 2, cy, 11, -0.85, 0.85); }
  else { ctx.moveTo(cx + 7, cy - 4); ctx.lineTo(cx + 14, cy + 4); ctx.moveTo(cx + 14, cy - 4); ctx.lineTo(cx + 7, cy + 4); }
  ctx.stroke();
}

function drawHUD() {
  var land = W > H, mx = land ? 56 : 24, my = land ? 26 : 62;
  btn.x = W - mx - 22; btn.y = my + 24;
  if (state === 'play') {
    var sc = sim.score(), sz = 46 * (1 + 0.12 * scorePop);
    stickerText(String(sc), mx, my + 44, sz, 'left');
    if (sim.combo >= 2) stickerText('×' + sim.combo, mx, my + 76, 20, 'left', GOLD);
    var gx = btn.x - 94;
    ctx.font = '800 26px ui-rounded, system-ui, sans-serif';
    var gw = ctx.measureText(String(sim.gemCount)).width;
    stickerText(String(sim.gemCount), gx, my + 33, 26, 'right');
    drawGem(gx - gw - 18, my + 24, 1.25, 0.2);
  }
  homeB.x = btn.x - 54; homeB.y = btn.y;
  drawSpeaker(btn.x, btn.y, snd.on); drawHome(homeB.x, homeB.y);
}
function drawHome(x, y) {
  ctx.beginPath(); ctx.arc(x, y, 22, 0, 6.2832); ctx.fillStyle = CREAM; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(x - 10, y + 1); ctx.lineTo(x, y - 9); ctx.lineTo(x + 10, y + 1); ctx.lineTo(x + 7, y + 1); ctx.lineTo(x + 7, y + 9); ctx.lineTo(x - 7, y + 9); ctx.lineTo(x - 7, y + 1); ctx.closePath(); ctx.fill();
}

function drawReady() {
  var m = Math.min(W, H), bounce = Math.sin(tNow * 2.2) * 4;
  stickerText('DD', W / 2, H * 0.27 + bounce, m * 0.3, 'center', CREAM);
  stickerText('dokun ve başla', W / 2, H * 0.33 + bounce * 0.5, Math.max(17, m * 0.05), 'center', CREAM);
  var y = H * 0.9, s = Math.max(14, m * 0.042);
  stickerText('yokuş aşağı  basılı tut', W / 2, y - s * 1.7, s, 'center');
  stickerText('yokuş yukarı  bırak', W / 2, y, s, 'center');
  if (best > 0) stickerText('en iyi ' + best, W / 2, H * 0.4 + bounce * 0.5, Math.max(15, m * 0.04), 'center', GOLD);
}

function drawOver() {
  var m = Math.min(W, H), a = clamp(overT * 2.2, 0, 1);
  ctx.globalAlpha = 0.42 * a; ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = a;
  var yo = (1 - a) * 18;
  stickerText(String(sim.score()), W / 2, H * 0.34 + yo, m * 0.22, 'center');
  var y = H * 0.34 + m * 0.09 + yo, fs = Math.max(16, m * 0.05);
  if (newBest) stickerText('yeni rekor!', W / 2, y, fs * 1.1, 'center', GOLD);
  else stickerText('en iyi ' + best, W / 2, y, fs, 'center');
  stickerText(sim.gemCount + ' elmas' + (sim.bestCombo > 1 ? '   ·   en uzun seri ×' + sim.bestCombo : ''), W / 2, y + fs * 1.9, fs * 0.8, 'center');
  if (overT > 0.45) {
    ctx.globalAlpha = 0.65 + 0.35 * Math.sin(tNow * 4);
    stickerText('dokun', W / 2, H * 0.78, fs * 1.3, 'center');
  }
  ctx.globalAlpha = 1;
}

function drawPops() {
  for (var i = 0; i < pops.length; i++) {
    var p = pops[i], t = p.t, a = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
    ctx.globalAlpha = clamp(a, 0, 1);
    stickerText(p.txt, (p.x - camX) * K, (p.y - camY - t * 40) * K, Math.max(15, 17 * K), 'center', GOLD);
    ctx.globalAlpha = 1;
  }
}

/* ---------- kare ---------- */
var last = performance.now(), acc = 0;
function frame(now) {
  if (!alive) return;
  raf = requestAnimationFrame(frame);
  var dt = (now - last) / 1000; last = now;
  if (!(dt > 0)) return;
  if (dt > 0.05) dt = 0.05;
  tNow += dt;
  if (state === 'over') overT += dt;

  if (state === 'play') {
    acc += dt;
    while (acc >= STEP) { sim.step(STEP, hold); acc -= STEP; if (sim.over) { acc = 0; break; } }
    handleEvents();
  } else acc = 0;
  updateFx(dt);

  var alpha = state === 'play' ? acc / STEP : 1;
  var bx = lerp(sim.px, sim.x, alpha), by = lerp(sim.py, sim.y, alpha);
  if (state === 'ready') by += Math.sin(tNow * 2.2) * 2.5;
  var speed = sim.grounded ? sim.s : Math.hypot(sim.vx, sim.vy);

  // kamera
  var offT = VW * 0.27 + Math.min(110, Math.max(0, speed) * 0.09);
  camOff = snapCam ? offT : camOff + (offT - camOff) * (1 - Math.exp(-dt * 3));
  camX = bx - camOff;
  var cy0 = 20 - VH * 0.6, tgt = cy0;
  if (by < camY + VH * 0.24) tgt = Math.min(cy0, by - VH * 0.24);
  tgt = Math.min(cy0, tgt);
  if (snapCam) camY = cy0; else camY += (Math.min(tgt, by - VH * 0.24 < camY ? by - VH * 0.24 : tgt) - camY) * (1 - Math.exp(-dt * (by < camY + VH * 0.3 ? 6 : 2.2)));
  snapCam = false;
  if (camY > cy0) camY = cy0;

  mixTheme(bx);
  if (shake > 0) { ctx.setTransform(DPR, 0, 0, DPR, (Math.random() - 0.5) * shake * 2 * DPR, (Math.random() - 0.5) * shake * 2 * DPR); }
  else ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  drawSky(); drawFar(); drawGround();

  // iz
  if (state === 'play' && speed > 420) {
    trail.push({ x: bx, y: by, w: clamp((speed - 420) / 400, 0.2, 1.4) });
    if (trail.length > 16) trail.shift();
  } else if (trail.length) trail.shift();

  // toz
  if (state === 'play' && sim.grounded && sim.s > 330) {
    dustT -= dt;
    if (dustT <= 0) {
      dustT = 0.05;
      parts.push({ x: bx - 8, y: sim.y + R * 0.85, vx: -sim.s * 0.12 - 20 * Math.random(), vy: -30 - Math.random() * 40, life: 0.4, max: 0.4, g: -40,
        size: 3.2 + Math.random() * 2, col: C.stripe, rot: 0, vr: 0, shape: 2, drag: 2 });
    }
  }

  drawGems(); drawRibbon();

  // gölge
  sim.ter(bx); var ghy = sim.T.y, gl = Math.sqrt(1 + sim.T.d * sim.T.d), gh = Math.max(0, ghy - R * gl - by);
  if (gh < 320) {
    var sr = R * K * (1 - gh / 520);
    ctx.globalAlpha = 0.3; ctx.fillStyle = INK;
    ctx.beginPath(); ctx.ellipse(X(bx), Y(ghy) + 2 * K, sr, sr * 0.26, Math.atan(sim.T.d), 0, 6.2832); ctx.fill(); ctx.globalAlpha = 1;
  }

  // top
  var ang, sa, sp, rr = R * K;
  if (sim.grounded) {
    ang = Math.atan(sim.slope);
    sa = 1 + sq * 0.7; sp = 1 - sq;
    if (hold && state === 'play') { sp *= 0.93; sa *= 1.05; }
  } else {
    ang = Math.atan2(sim.vy, sim.vx);
    var st = Math.min(0.2, speed / 5200) - sq * 0.5;
    sa = 1 + st; sp = 1 - st * 0.7;
  }
  var mood = 'idle';
  if (state === 'over') mood = 'dead';
  else if (happyT > 0) mood = 'happy';
  else if (hold && state === 'play') mood = 'dive';
  else if (blink < 0) mood = 'blink';
  else if (!sim.grounded) mood = 'wide';
  var look = clamp(speed / 1200, 0, 0.18);
  drawBall(X(bx), Y(by), rr, ang, sa, sp, look, mood);

  drawFx(); drawPops();

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (state === 'ready') drawReady();
  else if (state === 'over') drawOver();
  drawHUD();
  if (state === 'play' && false) {}
  else if (runs <= 2 && sim.x < 3200) {
    var ha = clamp((3200 - sim.x) / 600, 0, 1) * clamp(sim.t / 0.6, 0, 1);
    ctx.globalAlpha = ha; stickerText(sim.grounded && sim.slope > 0.05 ? 'bas!' : (sim.slope < -0.05 ? 'bırak!' : ''), W / 2, H * 0.2, Math.max(20, Math.min(W, H) * 0.06), 'center'); ctx.globalAlpha = 1;
  }
  if (fade > 0) { ctx.globalAlpha = fade * 0.6; ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }

  sndUpdate(speed, hold);
}
raf = requestAnimationFrame(frame);
return function stop() {
  alive = false; cancelAnimationFrame(raf); if (ro) ro.disconnect();
  window.removeEventListener('resize', resize); window.removeEventListener('blur', release);
  document.removeEventListener('visibilitychange', release);
  if (cv.parentNode) cv.parentNode.removeChild(cv);
  if (snd.ctx) { try { snd.ctx.close(); } catch (e) {} }
};
} };

})();
