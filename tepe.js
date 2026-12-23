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
var ZONE_LEN = 9000; // her bölgenin uzunluğu (dünya birimi)
// h: tepe yüksekliği, len: tepe genişliği, drag: sürtünme çarpanı
var ZONES = [
  { name: 'Çayır', tip: 'ısınma turu', h: 1, len: 1, drag: 1 },
  { name: 'Çöl', tip: 'uzun ve büyük kumullar', h: 1.15, len: 1.22, drag: 1 },
  { name: 'Gece Vadisi', tip: 'derin vadiler', h: 1.08, len: 1, drag: 1 },
  { name: 'Karlı Doruklar', tip: 'buz kaygan: daha hızlısın', h: 1, len: 1.08, drag: 0.5 },
  { name: 'Sakura', tip: 'sık ve kıvrak tepeler', h: 0.8, len: 0.86, drag: 1 }
];
function zoneAt(x) { return Math.floor(Math.max(0, x) / ZONE_LEN); }
var POWER = { magnet: 8, rocket: 2.4, double: 10 };
var FEVER_TIME = 7;

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function createSim() {
  var keys = [], gems = [], events = [], items = [];
  var nextItem = 0, lastItem = '', nextObs = 0;
  var T = { y: 0, d: 0, dd: 0 };
  var rng = Math.random, lastPeak = true;
  var S = { keys: keys, gems: gems, events: events, items: items, T: T, R: R };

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
    var zn = ZONES[zoneAt(k.x) % ZONES.length]; d *= zn.h; L *= zn.len;
    if (keys.length < 7) { d = rnd(100, 135); L = rnd(520, 600); }   // ilk tepeler yumuşak
    if (keys.length >= 7) d = Math.min(d, L * 0.5);                 // tırmanılamayacak diklik olmasın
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
    // engeller: kaya (uçarak aş) veya fırtına bulutu (dalıp altından geç)
    var obstacle = wasPeak && k.x > nextObs;
    if (obstacle) {
      if (rng() < 0.55) {
        var ox = k.x + rnd(150, 230); ter(ox);
        items.push({ kind: 'rock', x: ox, y: T.y, got: false });
      } else { var sx = k.x + rnd(230, 330); ter(sx); items.push({ kind: 'storm', x: sx, y: T.y - rnd(112, 132), got: false }); }
      nextObs = k.x + rnd(2000, 3200) * (zoneAt(k.x) > 1 ? 0.8 : 1);
    }
    // hava halkası: tepeden fırlayınca içinden geçilir
    if (!obstacle && wasPeak && keys.length > 6 && rng() < 0.32) {
      var rx = 250 + rng() * 90;
      items.push({ kind: 'ring', x: k.x + rx, y: k.y - 82 + 0.5 * G * Math.pow(rx / 760, 2), got: false });
    }
    // güçlendirici: vadi dibinde
    if (!wasPeak && k.x > nextItem) {
      var kinds = ['magnet', 'rocket', 'double'].filter(function (n) { return n !== lastItem; });
      lastItem = kinds[(rng() * kinds.length) | 0];
      var ix = k.x + 24; ter(ix);
      items.push({ kind: lastItem, x: ix, y: T.y - 52, got: false });
      nextItem = k.x + rnd(3600, 5600);
    }
    for (var gi = gems.length - 1; gi >= 0; gi--) {
      for (var ii = 0; ii < items.length; ii++) {
        var ax = gems[gi].x - items[ii].x, ay = gems[gi].y - items[ii].y;
        if (ax * ax + ay * ay < 78 * 78) { gems.splice(gi, 1); break; }
      }
    }
  }
  function ensure(xmax) { while (keys[keys.length - 1].x < xmax) addKey(); }
  S.ensure = ensure;

  S.reset = function (seed) {
    rng = mulberry32(seed || ((Math.random() * 1e9) | 0));
    keys.length = 0; gems.length = 0; events.length = 0; items.length = 0;
    nextItem = 2200; lastItem = ''; nextObs = 3200; S.hits = 0; S.jumped = false; S.soft = 0; S.smashed = 0;
    S.guard = 0; S.magnet = 0; S.rocket = 0; S.double = 0; S.fever = 0; S.zone = 0;
    S.perfects = 0; S.rings = 0; S.powers = 0; S.fevers = 0;
    keys.push({ x: -700, y: 90 }, { x: 0, y: -70 }); lastPeak = true;
    ensure(2600);
    ter(0);
    S.x = 0; S.y = T.y - R; S.px = S.x; S.py = S.y;
    S.s = 0; S.vx = 0; S.vy = 0; S.grounded = true; S.airT = 0;
    S.over = false; S.started = false; S.stall = 0; S.back = 0;
    S.gemCount = 0; S.bonus = 0; S.combo = 0; S.bestCombo = 0; S.t = 0; S.hold = false; S.slope = 0;
  };
  // zıplama: yalnızca yerdeyken; iniş ceza getirmez
  S.jump = function () {
    if (!S.started || S.over || !S.grounded || S.s < 0) return false;
    ter(S.x); var len = Math.sqrt(1 + T.d * T.d);
    S.grounded = false; S.vx = Math.max(220, S.s / len); S.vy = S.s * T.d / len - 500; S.airT = 0; S.jumped = true; S.jumpS = S.s; S.jumpY = S.y; S.soft = 2;
    events.push({ k: 'jump', x: S.x, y: S.y });
    return true;
  };
  S.start = function () { S.started = true; S.s = 470; };
  S.score = function () { return Math.floor(Math.max(0, S.x) / 50) + S.bonus; };

  function end(reason) { S.over = true; events.push({ k: 'over', x: S.x, y: S.y, reason: reason }); }

  S.step = function (dt, hold) {
    S.px = S.x; S.py = S.y;
    if (S.over || !S.started) return;
    S.t += dt; S.hold = hold;
    var g = G + (hold ? DIVE : 0), len;
    var drag = ZONES[zoneAt(S.x) % ZONES.length].drag * (S.fever > 0 ? 0.85 : 1);
    var cap = CAP;
    if (S.soft > 0) S.soft -= dt;
    // roket ve coşku sırasında (ve 2 sn sonrasında) top geri yuvarlanmaz
    if (S.fever > 0 || S.rocket > 0) S.guard = 2; else if (S.guard > 0) S.guard -= dt;
    if (S.magnet > 0) S.magnet -= dt;
    if (S.double > 0) S.double -= dt;
    if (S.fever > 0) { S.fever -= dt; if (S.fever <= 0) S.combo = 0; }
    if (S.rocket > 0) {
      S.rocket -= dt; S.stall = 0; S.back = 0;
      if (S.grounded) S.s = Math.max(S.s, Math.min(850, S.s + 900 * dt));
      else S.vx = Math.max(S.vx, Math.min(850, S.vx + 500 * dt));
    }

    if (S.grounded) {
      ter(S.x); len = Math.sqrt(1 + T.d * T.d);
      S.s += g * T.d / len * dt;
      S.s -= (0.00035 * S.s * Math.abs(S.s) + 0.03 * S.s) * drag * dt;
      if (S.guard > 0 && S.s < 420) S.s = 420;
      if (S.s > cap) S.s = cap;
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
        if (S.guard > 0) vt = Math.max(vt, 480);
        else if (S.soft > 0) vt = Math.max(vt, 340);   // çarpma sonrası iniş affedilir
        S.grounded = true; S.y = gy; S.s = vt; S.slope = T.d;
        var perfect = !S.jumped && S.airT > 0.22 && sp > 300 && impact < 0.30 * sp;
        if (S.jumped) {   // zıplama hız kaybettirmez: atlanan yokuşun kazancı geri verilir
          var gain = Math.sqrt(S.jumpS * S.jumpS + 2 * (G + DIVE * 0.8) * Math.max(0, S.y - S.jumpY));
          S.s = Math.min(cap, Math.max(vt, gain * 0.97));
        }
        var hard = !S.jumped && impact > 520;
        S.jumped = false;
        if (perfect) {
          S.combo++; if (S.combo > S.bestCombo) S.bestCombo = S.combo;
          S.perfects++;
          S.s = Math.min(cap, S.s + 40 + Math.min(S.combo, 8) * 6);
          S.bonus += 5 * Math.min(S.combo, 6) * mult();
          if (S.combo >= 3) {
            if (S.fever <= 0) { S.fevers++; events.push({ k: 'fever', x: S.x, y: S.y }); }
            S.fever = FEVER_TIME;
          }
        } else if (hard && S.fever <= 0) S.combo = 0;
        events.push({ k: 'land', x: S.x, y: S.y, perfect: perfect, hard: hard, impact: impact, combo: S.combo, sp: sp, slope: T.d });
      }
    }

    // elmaslar (mıknatıs ve coşku uzaktakileri çeker)
    var reach = S.magnet > 0 ? 230 : (S.fever > 0 ? 120 : 0);
    for (var i = 0; i < gems.length; i++) {
      var gm = gems[i];
      if (gm.got || gm.x < S.x - 300 || gm.x > S.x + 300) continue;
      var dx2 = gm.x - S.x, dy2 = gm.y - S.y, q2 = dx2 * dx2 + dy2 * dy2;
      if (reach && (gm.pull || q2 < reach * reach)) {
        gm.pull = (gm.pull || 500) + 3000 * dt;
        var q = Math.sqrt(q2) || 1, mv = Math.min(q, gm.pull * dt);
        gm.x -= dx2 / q * mv; gm.y -= dy2 / q * mv;
        dx2 = gm.x - S.x; dy2 = gm.y - S.y; q2 = dx2 * dx2 + dy2 * dy2;
      }
      if (q2 < (R + 16) * (R + 16)) {
        gm.got = true; S.gemCount++; S.bonus += 5 * mult();
        if (S.s > 0 && S.grounded) S.s = Math.min(cap, S.s + 6);
        events.push({ k: 'gem', x: gm.x, y: gm.y });
      }
    }
    // halkalar ve güçlendiriciler
    for (var n = 0; n < items.length; n++) {
      var it = items[n];
      if (it.got || it.x < S.x - 80 || it.x > S.x + 80) continue;
      var rad = it.kind === 'ring' ? R + 34 : R + 24;
      var ex = it.x - S.x, ey = it.y - S.y;
      if (it.kind === 'rock') { if (Math.abs(ex) > R + 18 || S.y + R * 0.6 < it.y - 24) continue; }
      else if (it.kind === 'storm') { if (ex * ex / (66 * 66) + (ey + 14) * (ey + 14) / (44 * 44) > 1) continue; }
      else if (ex * ex + ey * ey > rad * rad) continue;
      it.got = true;
      if (it.kind === 'rock' || it.kind === 'storm') {
        if (S.rocket > 0 || S.fever > 0) { S.smashed++; S.bonus += 10 * mult(); events.push({ k: 'smash', kind: it.kind, x: it.x, y: it.y }); }
        else {
          S.hits++; S.combo = 0; S.soft = 1.5;
          if (S.grounded) S.s = Math.min(S.s, Math.max(300, S.s * 0.55));
          else { S.vx = Math.max(280, S.vx * 0.55); S.vy = Math.max(S.vy, 220); }
          events.push({ k: 'hit', kind: it.kind, x: S.x, y: S.y });
        }
        continue;
      }
      if (it.kind === 'ring') {
        S.rings++; S.bonus += 15 * mult();
        if (S.grounded) S.s = Math.min(cap, S.s + 90); else S.vx = Math.min(cap, S.vx + 90);
      } else { S.powers++; S[it.kind] = POWER[it.kind]; }
      events.push({ k: it.kind === 'ring' ? 'ring' : 'power', kind: it.kind, x: it.x, y: it.y });
    }
    var z = zoneAt(S.x);
    if (z > S.zone) { S.zone = z; S.bonus += 25; events.push({ k: 'zone', zone: z }); }

    // üretim ve temizlik
    ensure(S.x + 2400);
    while (keys.length > 8 && keys[2].x < S.x - 1500) keys.shift();
    while (gems.length && gems[0].x < S.x - 1200) gems.shift();
    while (items.length && items[0].x < S.x - 1200) items.shift();
  };

  function mult() { return (S.double > 0 ? 2 : 1) * (S.fever > 0 ? 2 : 1); }
  S.mult = mult;

  S.reset();
  return S;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createSim: createSim, STEP: STEP, R: R, ZONES: ZONES, ZONE_LEN: ZONE_LEN };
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

/* ---------- bölge temaları: çayır, çöl, gece, kar, sakura (ZONES ile aynı sıra) ---------- */
var THEMES = [
  { sky: ['#86CFD0', '#A2DCD3', '#C0EACF'], far: ['#68B7B0', '#4A9C9A', '#2F807F'], ground: '#1D5457', stripe: '#EBD47C', strata: '#2E7576', sun: '#FFF5D2', cloud: '#E8F6EA', night: 0 },
  { sky: ['#E27C62', '#EA9768', '#F2B374'], far: ['#C25F52', '#9A4A55', '#743C58'], ground: '#5A2F3E', stripe: '#F4A95C', strata: '#75404A', sun: '#FFDF9B', cloud: '#F4BE98', night: 0 },
  { sky: ['#161D40', '#1F2850', '#2A3562'], far: ['#37467F', '#2C3A70', '#222F5C'], ground: '#0F1631', stripe: '#7F93D9', strata: '#1D2754', sun: '#EFE8D0', cloud: '#34427F', night: 1 },
  { sky: ['#8FB4E3', '#ABC9EC', '#CBDFF3'], far: ['#8DA9D3', '#6F8CBB', '#54719F'], ground: '#3C5580', stripe: '#F7FBFF', strata: '#4E6A97', sun: '#FFFDF0', cloud: '#EAF2FC', night: 0 },
  { sky: ['#F0A39B', '#F4B6A0', '#F7CBA6'], far: ['#E08C8A', '#C87685', '#A8607C'], ground: '#4D3556', stripe: '#FFB7C9', strata: '#6A4B74', sun: '#FFF0C8', cloud: '#F9D9C6', night: 0 }
].map(function (t) {
  return {
    sky: t.sky.map(hex), far: t.far.map(hex), ground: hex(t.ground), stripe: hex(t.stripe),
    strata: hex(t.strata), sun: hex(t.sun), cloud: hex(t.cloud), night: t.night
  };
});
var C = { cloudSh: '', rock: '', deep: '', zi: 0, zf: 0, sky: ['', '', ''], far: ['', '', ''], ground: '', stripe: '', strata: '', sun: '', cloud: '', night: 0 };
function mixTheme(x) {
  var u = Math.max(0, x) / ZONE_LEN, i = Math.floor(u), f = u - i;
  f = clamp((f - 0.82) / 0.18, 0, 1); f = f * f * (3 - 2 * f);   // sınıra yaklaşınca yumuşak geçiş
  var A = THEMES[i % THEMES.length], B = THEMES[(i + 1) % THEMES.length], j;
  for (j = 0; j < 3; j++) { C.sky[j] = rgbMix(A.sky[j], B.sky[j], f); C.far[j] = rgbMix(A.far[j], B.far[j], f); }
  C.ground = rgbMix(A.ground, B.ground, f); C.stripe = rgbMix(A.stripe, B.stripe, f);
  C.strata = rgbMix(A.strata, B.strata, f); C.sun = rgbMix(A.sun, B.sun, f);
  C.cloud = rgbMix(A.cloud, B.cloud, f); C.night = lerp(A.night, B.night, f);
  C.phase = 0.12 + u * 0.21; C.zi = i; C.zf = f;
  var mixA = function (a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; };
  var ink = [36, 22, 41];
  C.cloudSh = rgbMix(mixA(A.cloud, A.sky[1], 0.45), mixA(B.cloud, B.sky[1], 0.45), f);
  C.rock = rgbMix(mixA(A.strata, A.stripe, 0.3), mixA(B.strata, B.stripe, 0.3), f);
  C.deep = rgbMix(mixA(A.ground, ink, 0.3), mixA(B.ground, ink, 0.3), f);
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
  start: function () { tone(392, 0.18, 'triangle', 0.08, 0, 587); },
  ring: function () { tone(660, 0.22, 'sine', 0.09, 0, 990); tone(1320, 0.3, 'sine', 0.03, 0.06); },
  power: function () { tone(523, 0.14, 'triangle', 0.09); tone(659, 0.14, 'triangle', 0.09, 0.07); tone(1047, 0.3, 'triangle', 0.08, 0.14); },
  fever: function () { [392, 494, 587, 784, 988].forEach(function (f, i) { tone(f, 0.3, 'triangle', 0.08, i * 0.06); }); },
  hit: function () { tone(140, 0.25, 'square', 0.08, 0, 60); tone(90, 0.3, 'sine', 0.2, 0.02, 45); },
  zone: function () { tone(294, 0.7, 'sine', 0.06); tone(440, 0.8, 'sine', 0.05, 0.12); tone(587, 0.9, 'sine', 0.05, 0.24); },
  mission: function () { tone(784, 0.16, 'triangle', 0.1); tone(1175, 0.4, 'triangle', 0.09, 0.1); }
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
var banner = null, ambient = [], stunT = 0;
var POWER_INFO = { magnet: { name: 'mıknatıs', col: '#FF6A4D' }, rocket: { name: 'roket', col: '#3DB89E' }, double: { name: 'çift puan', col: '#8E6CC0' } };

/* ---------- görevler: her turda 3 hedef, tamamlanınca yenisi gelir ---------- */
var MISSIONS = {
  gems:     { base: 20, step: 8,  text: function (n) { return n + ' elmas topla'; },          get: function () { return sim.gemCount; } },
  perfects: { base: 3,  step: 2,  text: function (n) { return n + ' mükemmel iniş yap'; },    get: function () { return sim.perfects; } },
  rings:    { base: 2,  step: 1,  text: function (n) { return n + ' halkadan geç'; },         get: function () { return sim.rings; } },
  score:    { base: 250, step: 200, text: function (n) { return n + ' puana ulaş'; },         get: function () { return sim.score(); } },
  zone:     { base: 2,  step: 1,  text: function (n) { return n + '. bölgeye var'; },         get: function () { return sim.zone + 1; } },
  powers:   { base: 2,  step: 1,  text: function (n) { return n + ' güçlendirici kap'; },     get: function () { return sim.powers; } },
  fevers:   { base: 1,  step: 1,  text: function (n) { return n + ' kez coşkuya gir'; },      get: function () { return sim.fevers; } }
};
var MKEYS = Object.keys(MISSIONS);
var mis = null;
try { mis = JSON.parse(lsGet('dd.mis', 'null')); } catch (e) {}
if (!mis || !Array.isArray(mis.list) || mis.list.length !== 3 || !mis.list.every(function (m) { return m && MISSIONS[m.k] && m.n > 0; }))
  mis = { done: 0, tier: {}, list: [{ k: 'gems', n: 20 }, { k: 'perfects', n: 3 }, { k: 'zone', n: 2 }] };
var doneNow = [];   // bu turda bitenler
function saveMis() { lsSet('dd.mis', JSON.stringify(mis)); }
function nextMission(slot) {
  var old = mis.list[slot].k; mis.tier[old] = (mis.tier[old] || 0) + 1;
  var used = mis.list.map(function (m) { return m.k; });
  var free = MKEYS.filter(function (k) { return used.indexOf(k) < 0; });
  var k = free[mis.done % free.length];
  var tier = Math.min(mis.tier[k] || 0, 8);
  mis.list[slot] = { k: k, n: MISSIONS[k].base + MISSIONS[k].step * tier };
}
function checkMissions() {
  for (var i = 0; i < 3; i++) {
    var m = mis.list[i];
    if (m.ok || MISSIONS[m.k].get() < m.n) continue;
    m.ok = true; mis.done++; sim.bonus += 30; doneNow.push(MISSIONS[m.k].text(m.n)); saveMis();
    banner = { title: 'görev tamam  +30', sub: MISSIONS[m.k].text(m.n), t: 0 }; sfx.mission(); vib(20);
  }
}
function rotateMissions() {
  for (var i = 0; i < 3; i++) if (mis.list[i].ok) nextMission(i);
  doneNow.length = 0; saveMis();
}

function resetRun() {
  rotateMissions(); banner = null;
  sim.reset(); state = 'ready'; hold = false; parts.length = 0; rings.length = 0; pops.length = 0; trail.length = 0;
  sq = 0; sqV = 0; happyT = 0; stunT = 0; gemStreak = 0; snapCam = true; newBest = false;
}
resetRun();

/* ---------- duraklatma: ses ve lobi düğmeleri yalnızca burada ---------- */
var pauseB = { x: 0, y: 0 }, resumeB = { x: 0, y: 0, w: 0, h: 58 }, pSnd = { x: 0, y: 0 }, pHome = { x: 0, y: 0 };
var resumeT = 0, pauseA = 0;
function near(px, py, b) { var dx = px - b.x, dy = py - b.y; return dx * dx + dy * dy < 34 * 34; }
function pauseGame() { if (state !== 'play') { resumeT = 0; return; } state = 'pause'; resumeT = 0; pauseA = 0; shake = 0; hold = false; swipeY = null; }
function resumeGame() { if (state === 'pause' && !resumeT) resumeT = 1.2; }
function pauseTap(px, py) {
  if (resumeT) return;
  if (Math.abs(px - resumeB.x) < resumeB.w / 2 && Math.abs(py - resumeB.y) < resumeB.h / 2) { resumeGame(); return; }
  if (near(px, py, pSnd)) { snd.on = !snd.on; lsSet('dd.snd', snd.on ? '1' : '0'); if (snd.on) { sndInit(); sfx.gem(2); } return; }
  if (near(px, py, pHome)) DD.home();
}
function drawPauseButton(x, y) {
  pauseB.x = x; pauseB.y = y;
  ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(x, y, 18, 0, 6.2832); ctx.fillStyle = CREAM; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = INK; ctx.fillRect(x - 6, y - 7, 4, 14); ctx.fillRect(x + 2, y - 7, 4, 14); ctx.globalAlpha = 1;
}
function drawPause(score) {
  if (resumeT) {   // geri sayım: parmağını hazırla
    ctx.globalAlpha = 0.25; ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    stickerText(String(Math.ceil(resumeT / 0.4)), W / 2, H * 0.4, Math.min(W, H) * 0.2, 'center');
    return;
  }
  var land = W > H, gap = land ? 1 : 1.35, cy = H * 0.5;
  ctx.globalAlpha = 0.74 * pauseA; ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = pauseA;
  stickerText('duraklatıldı', W / 2, cy - 84 * gap, 30, 'center');
  stickerText(String(score), W / 2, cy - 46 * gap, 22, 'center', GOLD);
  var bw = Math.min(240, W * 0.66);
  resumeB.x = W / 2; resumeB.y = cy + 6; resumeB.w = bw;
  ctx.beginPath(); var x0 = W / 2 - bw / 2, y0 = resumeB.y - 29, r = 29;
  ctx.moveTo(x0 + r, y0); ctx.arcTo(x0 + bw, y0, x0 + bw, y0 + 58, r); ctx.arcTo(x0 + bw, y0 + 58, x0, y0 + 58, r); ctx.arcTo(x0, y0 + 58, x0, y0, r); ctx.arcTo(x0, y0, x0 + bw, y0, r); ctx.closePath();
  ctx.fillStyle = GOLD; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = INK; ctx.font = '800 25px ui-rounded, "SF Pro Rounded", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('devam', W / 2, resumeB.y + 1); ctx.textBaseline = 'alphabetic';
  pSnd.x = W / 2 - 52; pHome.x = W / 2 + 52; pSnd.y = pHome.y = cy + 90;
  drawSpeaker(pSnd.x, pSnd.y, snd.on); drawHome(pHome.x, pHome.y);
  stickerText(snd.on ? 'ses açık' : 'ses kapalı', pSnd.x, pSnd.y + 46, 14, 'center');
  stickerText('lobi', pHome.x, pHome.y + 46, 14, 'center');
  ctx.globalAlpha = 1;
}

/* ---------- giriş ---------- */
var btn = { x: 0, y: 0, r: 26 }, homeB = { x: 0, y: 0 };
function hitBtn(px, py) { var dx = px - btn.x, dy = py - btn.y; return dx * dx + dy * dy < 34 * 34; }

cv.addEventListener('pointerdown', function (e) {
  e.preventDefault();
  var r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  if (state === 'pause') { pauseTap(px, py); return; }
  if (state === 'play') { if (near(px, py, pauseB)) { pauseGame(); return; } }
  else {
    if (hitBtn(px, py)) {
      snd.on = !snd.on; lsSet('dd.snd', snd.on ? '1' : '0');
      if (snd.on) { sndInit(); sfx.gem(2); }
      return;
    }
    if (near(px, py, homeB)) { DD.home(); return; }
  }
  swipeY = py; swipeT = performance.now(); swiped = false;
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
function release() { hold = false; swipeY = null; }
var swipeY = null, swipeT = 0, swiped = false;
function doJump() { if (state === 'play' && sim.jump()) { hold = false; return true; } return false; }
cv.addEventListener('pointermove', function (e) {
  if (swipeY === null || swiped || state !== 'play') return;
  var py = e.clientY - cv.getBoundingClientRect().top, now = performance.now();
  if (swipeY - py > 34) { swiped = true; doJump(); }
  else if (now - swipeT > 120) { swipeY = py; swipeT = now; }   // yalnızca hızlı kaydırma sayılır
});
function onKey(e) {
  if (e.key === 'ArrowUp') { e.preventDefault(); doJump(); }
  else if (e.key === 'Escape' || e.key === 'p') { if (state === 'pause') resumeGame(); else pauseGame(); }
}
// uygulamadan çıkılınca oyun kendiliğinden durur
function autoPause() { if (document.hidden) pauseGame(); }
window.addEventListener('blur', pauseGame);
document.addEventListener('visibilitychange', autoPause);
window.addEventListener('keydown', onKey);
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
  if (stunT > 0) stunT -= dt;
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
    } else if (e.k === 'ring') {
      rings.push({ x: e.x, y: e.y, t: 0, dur: 0.5 }); burst(e.x, e.y, 14, [GOLD, CREAM], 230, 120, 0.6, 5);
      sfx.ring(); vib(10); happyT = 0.6; scorePop = 1;
      pops.push({ x: e.x, y: e.y - 60, t: 0, txt: 'halka +' + 15 * sim.mult() });
    } else if (e.k === 'power') {
      var P = POWER_INFO[e.kind];
      burst(e.x, e.y, 16, [P.col, CREAM], 240, 150, 0.6, 5); sfx.power(); vib(14); happyT = 0.6;
      pops.push({ x: e.x, y: e.y - 60, t: 0, txt: P.name + '!' });
    } else if (e.k === 'jump') {
      sq = -0.22; sqV = 0; tone(300, 0.16, 'sine', 0.1, 0, 560); burst(e.x, e.y + R * 0.8, 5, [C.stripe, CREAM], 110, 260, 0.35, 4);
    } else if (e.k === 'hit') {
      burst(e.x, e.y, 12, [INK, CREAM, BALL], 220, 260, 0.55, 5); shake = 9; sq = 0.3; sqV = 0; stunT = 0.9; gemStreak = 0;
      sfx.hit(); vib(40); pops.push({ x: e.x, y: e.y - 60, t: 0, txt: e.kind === 'rock' ? 'tökezledin!' : 'çarpıldın!' });
    } else if (e.k === 'smash') {
      burst(e.x, e.y - 10, 18, [C.rock, CREAM, GOLD], 320, 400, 0.7, 6); shake = 6; sfx.land(500); vib(18);
      pops.push({ x: e.x, y: e.y - 70, t: 0, txt: 'parçaladın +' + 10 * sim.mult() });
    } else if (e.k === 'fever') {
      banner = { title: 'COŞKU!', sub: 'puanlar iki katı', t: 0 }; sfx.fever(); vib(30); shake = 4;
    } else if (e.k === 'zone') {
      var zi = ZONES[e.zone % ZONES.length];
      banner = { title: zi.name, sub: (e.zone + 1) + '. bölge · ' + zi.tip, t: 0 }; sfx.zone();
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

/* elle çizilmiş gibi: düzensiz sırt çizgileri için yumuşak gürültü */
function noise(x) { var i = Math.floor(x), f = x - i; f = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), f); }

/* bulut biçimleri: [başlangıç], sonra bezier parçaları (genişlik 1 birim, taban düz) */
var CLOUD_SHAPES = [
  [[-0.5, 0.06], [-0.52, -0.04, -0.40, -0.09, -0.32, -0.06], [-0.30, -0.19, -0.12, -0.23, -0.05, -0.13], [0.00, -0.30, 0.27, -0.27, 0.26, -0.09], [0.35, -0.15, 0.47, -0.07, 0.43, -0.01], [0.52, 0.00, 0.54, 0.05, 0.48, 0.07], [0.20, 0.085, -0.25, 0.05, -0.5, 0.06]],
  [[-0.46, 0.05], [-0.50, -0.02, -0.38, -0.06, -0.28, -0.04], [-0.24, -0.11, -0.10, -0.12, -0.06, -0.06], [0.02, -0.17, 0.20, -0.15, 0.22, -0.05], [0.34, -0.08, 0.40, -0.03, 0.42, 0.00], [0.52, 0.00, 0.62, 0.035, 0.56, 0.05], [0.25, 0.065, -0.2, 0.04, -0.46, 0.05]],
  [[-0.40, 0.07], [-0.47, -0.05, -0.30, -0.13, -0.20, -0.09], [-0.22, -0.30, 0.10, -0.36, 0.13, -0.17], [0.24, -0.23, 0.38, -0.13, 0.31, -0.05], [0.44, -0.06, 0.46, 0.06, 0.36, 0.07], [0.10, 0.09, -0.2, 0.06, -0.40, 0.07]]
];
function cloudPath(sh, x, y, w) {
  ctx.beginPath(); ctx.moveTo(x + sh[0][0] * w, y + sh[0][1] * w);
  for (var i = 1; i < sh.length; i++) { var s = sh[i]; ctx.bezierCurveTo(x + s[0] * w, y + s[1] * w, x + s[2] * w, y + s[3] * w, x + s[4] * w, y + s[5] * w); }
  ctx.closePath();
}
var clouds = [];
var CLOUD_Y = [0.19, 0.29, 0.23, 0.31];
for (var ci = 0; ci < 4; ci++) clouds.push({ y: CLOUD_Y[ci], w: 80 + hash(ci * 11 + 7) * 70, k: ci % 3 });

var FAR = [
  { base: 0.50, amp: 96, f: 0.0046, par: 0.10, ph: 3.7 },
  { base: 0.58, amp: 70, f: 0.0060, par: 0.20, ph: 11.2 },
  { base: 0.67, amp: 54, f: 0.0075, par: 0.34, ph: 27.9 }
];

function drawSky() {
  var g = ctx.createLinearGradient(0, 0, 0, H * 0.75);
  g.addColorStop(0, C.sky[0]); g.addColorStop(0.55, C.sky[1]); g.addColorStop(1, C.sky[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (C.night > 0.02) {
    ctx.fillStyle = CREAM;
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i], sx = ((s.x * W - camX * K * 0.02) % W + W) % W, sy = s.y * H;
      ctx.globalAlpha = C.night * (0.55 + 0.45 * Math.sin(tNow * 1.6 + s.p));
      ctx.beginPath(); ctx.arc(sx, sy, s.s * Math.max(0.7, K * 0.8), 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // güneş / ay (yumuşak haleli, gecede kraterli)
  var rs = Math.min(W, H) * 0.095, sx0 = W * 0.72, sunY = H * (0.45 - 0.03 * Math.sin(C.phase * 6.2832));
  ctx.fillStyle = C.sun;
  ctx.globalAlpha = 0.14; ctx.beginPath(); ctx.arc(sx0, sunY, rs * 1.7, 0, 6.2832); ctx.fill();
  ctx.globalAlpha = 0.2; ctx.beginPath(); ctx.arc(sx0, sunY, rs * 1.3, 0, 6.2832); ctx.fill();
  ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(sx0, sunY, rs, 0, 6.2832); ctx.fill();
  if (C.night > 0.05) {
    ctx.globalAlpha = 0.16 * C.night; ctx.fillStyle = C.sky[0];
    [[-0.3, -0.2, 0.22], [0.25, 0.15, 0.15], [-0.05, 0.45, 0.11]].forEach(function (c) { ctx.beginPath(); ctx.arc(sx0 + c[0] * rs, sunY + c[1] * rs, c[2] * rs, 0, 6.2832); ctx.fill(); });
    ctx.globalAlpha = 1;
  }
  // bulutlar: altı gölgeli, üstü kabarık
  var gapX = Math.max((W + 260) / 4, 230 * K), wrap = gapX * 4;
  for (var c = 0; c < clouds.length; c++) {
    var cl = clouds[c], w = cl.w * K * 1.15, cx = (((c * gapX - (camX * 0.06 + tNow * 3) * K) % wrap) + wrap) % wrap - 130, cy = cl.y * H * (W > H ? 0.85 : 1);
    var sh = CLOUD_SHAPES[cl.k];
    cloudPath(sh, cx, cy, w); ctx.fillStyle = C.cloudSh; ctx.fill();
    ctx.save(); ctx.clip(); cloudPath(sh, cx - w * 0.012, cy - w * 0.045, w); ctx.fillStyle = C.cloud; ctx.fill(); ctx.restore();
  }
}

/* her bölgenin kendi ufuk çizgisi (0..1, büyük = yüksek) */
function ridge(z, u) {
  if (z === 1) { var m = clamp((noise(u * 0.9) - 0.42) * 4.5, 0, 1); return 0.18 + m * m * (3 - 2 * m) * 0.62 + noise(u * 5) * 0.05; }   // düz tepeli kayalar
  if (z === 2 || z === 3) { var t = u * 0.8, i = Math.floor(t), f = t - i; return (1 - Math.abs(f - 0.3 - hash(i) * 0.4) * 1.6) * (0.45 + hash(i + 9) * 0.55) + noise(u * 6) * 0.07; } // sivri dağlar
  return noise(u) * 0.72 + noise(u * 2.7) * 0.22;   // yumuşak tepeler
}
function treeShape(z, x, y, s) {   // ufuktaki ağaç silüetleri
  ctx.beginPath();
  if (z === 1) { ctx.rect(x - s * 0.1, y - s * 1.3, s * 0.2, s * 1.4); ctx.rect(x - s * 0.45, y - s * 0.9, s * 0.45, s * 0.16); ctx.rect(x - s * 0.45, y - s * 1.15, s * 0.16, s * 0.3); }
  else if (z === 2 || z === 3) { ctx.moveTo(x - s * 0.45, y + 2); ctx.lineTo(x - s * 0.12, y - s * 0.7); ctx.lineTo(x - s * 0.3, y - s * 0.66); ctx.lineTo(x, y - s * 1.5); ctx.lineTo(x + s * 0.3, y - s * 0.66); ctx.lineTo(x + s * 0.12, y - s * 0.7); ctx.lineTo(x + s * 0.45, y + 2); }
  else { ctx.moveTo(x - s * 0.08, y + 2); ctx.lineTo(x - s * 0.08, y - s * 0.4); ctx.bezierCurveTo(x - s * 0.75, y - s * 0.35, x - s * 0.55, y - s * 1.35, x, y - s * 1.3); ctx.bezierCurveTo(x + s * 0.65, y - s * 1.3, x + s * 0.7, y - s * 0.35, x + s * 0.08, y - s * 0.4); ctx.lineTo(x + s * 0.08, y + 2); }
  ctx.fill();
}
function drawFar() {
  var za = C.zi % ZONES.length, zb = (C.zi + 1) % ZONES.length, zf = C.zf;
  for (var l = 0; l < 3; l++) {
    var f = FAR[l], vy = -(camY - (20 - VH * 0.6)) * K * f.par * 0.6, baseY = H * f.base + vy;
    var yAt = function (sx) { var u = (sx / K + camX * f.par) * f.f + f.ph; var h = ridge(za, u); if (zf > 0) h = lerp(h, ridge(zb, u), zf); return baseY + (0.5 - h) * f.amp * 1.5 * K; };
    ctx.fillStyle = C.far[l];
    ctx.beginPath(); ctx.moveTo(-2, H + 2);
    for (var sx = -2; sx <= W + 8; sx += 6) ctx.lineTo(sx, yAt(sx));
    ctx.lineTo(W + 8, H + 2); ctx.closePath(); ctx.fill();
    // karlı zirveler
    var snow = (za === 3 ? 1 - zf : 0) + (zb === 3 ? zf : 0);
    if (l === 0 && snow > 0.01) {
      var line = baseY - f.amp * K * 0.12;
      ctx.save(); ctx.clip(); ctx.globalAlpha = snow * 0.85; ctx.fillStyle = '#F4F8FF';
      ctx.beginPath(); ctx.moveTo(-2, -2);
      for (sx = -2; sx <= W + 14; sx += 14) ctx.lineTo(sx, line + ((sx / 14) % 2 < 1 ? 9 : -5) * K);
      ctx.lineTo(W + 14, -2); ctx.closePath(); ctx.fill(); ctx.restore(); ctx.globalAlpha = 1; ctx.fillStyle = C.far[l];
    }
    // ağaç sıraları (orta ve yakın katman)
    if (l > 0) {
      var cell = l === 1 ? 46 : 70, off = camX * f.par, z = zf > 0.5 ? zb : za, grow = Math.abs(1 - 2 * zf);
      for (var i = Math.floor(off / cell) - 1; i <= Math.floor((off + VW) / cell) + 1; i++) {
        if (noise(i * 0.23 + l * 31) < 0.52 || hash(i * 7 + l) < 0.25) continue;
        var tx2 = (i * cell + hash(i * 3 + l) * cell * 0.6 - off) * K;
        treeShape(z, tx2, yAt(tx2) + 3, (l === 1 ? 14 : 22) * (0.7 + hash(i + l * 5) * 0.6) * K * grow);
      }
    }
  }
}

/* ---------- uzak manzara: balon, kuşlar ---------- */
function drawBalloon(x, y, r) {
  function envelope() {
    ctx.beginPath(); ctx.moveTo(x - r * 0.26, y + r * 1.12);
    ctx.bezierCurveTo(x - r * 0.45, y + r * 0.75, x - r, y + r * 0.45, x - r, y - r * 0.08);
    ctx.bezierCurveTo(x - r, y - r * 0.66, x - r * 0.55, y - r * 1.05, x, y - r * 1.05);
    ctx.bezierCurveTo(x + r * 0.55, y - r * 1.05, x + r, y - r * 0.66, x + r, y - r * 0.08);
    ctx.bezierCurveTo(x + r, y + r * 0.45, x + r * 0.45, y + r * 0.75, x + r * 0.26, y + r * 1.12);
    ctx.closePath();
  }
  envelope(); ctx.fillStyle = '#D9584A'; ctx.fill();
  ctx.save(); ctx.clip();
  // dikey dilimler
  [[0.70, '#F2B632'], [0.36, '#D9584A']].forEach(function (g) {
    ctx.fillStyle = g[1]; ctx.beginPath();
    ctx.moveTo(x, y - r * 1.1); ctx.bezierCurveTo(x - r * g[0] * 1.3, y - r * 0.9, x - r * g[0] * 1.3, y + r * 0.3, x - r * 0.1, y + r * 1.15);
    ctx.lineTo(x + r * 0.1, y + r * 1.15); ctx.bezierCurveTo(x + r * g[0] * 1.3, y + r * 0.3, x + r * g[0] * 1.3, y - r * 0.9, x, y - r * 1.1); ctx.fill();
  });
  ctx.fillStyle = 'rgba(36,22,41,0.18)'; ctx.beginPath(); ctx.ellipse(x + r * 0.95, y + r * 0.15, r * 0.55, r * 1.3, 0, 0, 6.2832); ctx.fill();
  ctx.restore();
  envelope(); ctx.lineWidth = Math.max(1.2, r * 0.07); ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke();
  // ipler ve hasır sepet
  ctx.lineWidth = Math.max(0.8, r * 0.04); ctx.beginPath();
  ctx.moveTo(x - r * 0.26, y + r * 1.12); ctx.lineTo(x - r * 0.2, y + r * 1.48); ctx.moveTo(x + r * 0.26, y + r * 1.12); ctx.lineTo(x + r * 0.2, y + r * 1.48);
  ctx.moveTo(x, y + r * 1.12); ctx.lineTo(x, y + r * 1.48); ctx.stroke();
  ctx.fillStyle = '#A0704A'; ctx.beginPath(); ctx.moveTo(x - r * 0.25, y + r * 1.48); ctx.lineTo(x + r * 0.25, y + r * 1.48); ctx.lineTo(x + r * 0.19, y + r * 1.8); ctx.lineTo(x - r * 0.19, y + r * 1.8); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - r * 0.23, y + r * 1.6); ctx.lineTo(x + r * 0.23, y + r * 1.6); ctx.stroke();
}
function drawLife() {
  var per = W + 1500, i;
  var bx = ((W * 0.6 - (camX * 0.05 + tNow * 7) * K) % per + per) % per - 140;
  ctx.globalAlpha = 1 - C.night * 0.55;
  if (H > W) drawBalloon(bx, H * 0.42 + Math.sin(tNow * 0.7) * 5, Math.max(12, 25 * K));
  var fp = W + 700, fx = ((W * 0.1 + (tNow * 34 - camX * 0.08) * K) % fp + fp) % fp - 120, fy = H * 0.37;
  ctx.strokeStyle = INK; ctx.globalAlpha = 0.45; ctx.lineCap = 'round'; ctx.beginPath();
  var flock = [[0, 0, 1], [-27, -9, 0.8], [-44, 8, 0.9], [-70, -2, 0.65], [-19, 17, 0.6]];
  ctx.lineWidth = Math.max(1.2, 2 * K);
  for (i = 0; i < flock.length; i++) {
    var b = flock[i], x = fx + b[0] * K, y = fy + b[1] * K, s = 10 * K * b[2], f = Math.sin(tNow * 6 + i * 1.7) * s * 0.55;
    ctx.moveTo(x - s, y - f); ctx.quadraticCurveTo(x - s * 0.45, y - s * 0.5 - f * 0.2, x, y); ctx.quadraticCurveTo(x + s * 0.45, y - s * 0.5 - f * 0.2, x + s, y - f);
  }
  ctx.stroke(); ctx.globalAlpha = 1;
}

/* ---------- zemin üstü süsler: her bölgenin kendi bitkileri ---------- */
function inked(col, s) { ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 2.6 * s; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke(); }
function blob(x, y, r, col) { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fillStyle = col; ctx.fill(); }
function leafy(x, y, r, s, col, light) {   // tek parça, taraklı ağaç tacı
  ctx.beginPath(); var n = 8, i;
  for (i = 0; i <= n; i++) {
    var a = i / n * 6.2832, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.86, m = a - 3.1416 / n;
    if (!i) ctx.moveTo(px, py); else ctx.quadraticCurveTo(x + Math.cos(m) * r * 1.32, y + Math.sin(m) * r * 1.14, px, py);
  }
  inked(col, s);
  ctx.beginPath(); ctx.arc(x - r * 0.18, y - r * 0.12, r * 0.58, 3.4, 4.9); ctx.lineWidth = 3.2 * s; ctx.strokeStyle = light; ctx.lineCap = 'round'; ctx.stroke();
}
function trunk(h, w, s, col) { ctx.beginPath(); ctx.moveTo(-w * 1.7, 3 * s); ctx.quadraticCurveTo(-w * 0.6, -2 * s, -w * 0.7, -h); ctx.lineTo(w * 0.7, -h); ctx.quadraticCurveTo(w * 0.6, -2 * s, w * 1.7, 3 * s); ctx.closePath(); inked(col, s); }
function pine(s, col, snowy) {
  trunk(12 * s, 4 * s, s, '#6B4A4A');
  var tiers = [[-8, 25, 26], [-24, 20, 25], [-40, 14, 23]];
  for (var i = 0; i < 3; i++) {
    var y = tiers[i][0] * s, w = tiers[i][1] * s, h = tiers[i][2] * s;
    ctx.beginPath(); ctx.moveTo(0, y - h); ctx.quadraticCurveTo(w * 0.35, y - h * 0.35, w, y); ctx.quadraticCurveTo(w * 0.4, y - 5 * s, 0, y + 1 * s); ctx.quadraticCurveTo(-w * 0.4, y - 5 * s, -w, y); ctx.quadraticCurveTo(-w * 0.35, y - h * 0.35, 0, y - h); ctx.closePath(); inked(col, s);
    if (snowy) { ctx.beginPath(); ctx.moveTo(0, y - h); ctx.quadraticCurveTo(w * 0.22, y - h * 0.55, w * 0.42, y - h * 0.42); ctx.quadraticCurveTo(w * 0.12, y - h * 0.5, 0, y - h * 0.34); ctx.quadraticCurveTo(-w * 0.16, y - h * 0.52, -w * 0.42, y - h * 0.42); ctx.quadraticCurveTo(-w * 0.22, y - h * 0.55, 0, y - h); ctx.fillStyle = '#F7FBFF'; ctx.fill(); }
  }
}
function drawProp(z, v, s) {   // orijin = zemin
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  var i;
  if (z === 0) {
    if (v < 0.6) { trunk(36 * s, 4 * s, s, '#8A5E45'); leafy(0, -52 * s, 23 * s, s, '#3F9A72', '#79CBA0'); if (v < 0.25) leafy(17 * s, -31 * s, 11 * s, s, '#3F9A72', '#79CBA0'); }
    else for (i = 0; i < 3; i++) {
      var fx = [-13, 2, 14][i] * s, fh = [15, 25, 11][i] * s;
      ctx.beginPath(); ctx.moveTo(fx * 0.6, 2 * s); ctx.quadraticCurveTo(fx, -fh * 0.5, fx, -fh); ctx.lineWidth = 2.4 * s; ctx.strokeStyle = '#2F7A58'; ctx.stroke();
      for (var p = 0; p < 5; p++) blob(fx + Math.cos(p * 1.2566) * 4 * s, -fh + Math.sin(p * 1.2566) * 4 * s, 3.2 * s, i === 1 ? CREAM : '#FF8A70');
      blob(fx, -fh, 2.6 * s, GOLD);
    }
  } else if (z === 1) {
    if (v < 0.65) {
      ctx.beginPath(); ctx.moveTo(-7 * s, 3 * s); ctx.lineTo(-7 * s, -22 * s); ctx.quadraticCurveTo(-25 * s, -18 * s, -23 * s, -42 * s); ctx.quadraticCurveTo(-18 * s, -49 * s, -14 * s, -42 * s); ctx.quadraticCurveTo(-16 * s, -29 * s, -7 * s, -31 * s);
      ctx.lineTo(-7 * s, -53 * s); ctx.quadraticCurveTo(0, -65 * s, 7 * s, -53 * s); ctx.lineTo(7 * s, -40 * s); ctx.quadraticCurveTo(16 * s, -38 * s, 14 * s, -51 * s); ctx.quadraticCurveTo(19 * s, -58 * s, 23 * s, -51 * s); ctx.quadraticCurveTo(26 * s, -27 * s, 7 * s, -29 * s); ctx.lineTo(7 * s, 3 * s); ctx.closePath(); inked('#4C8C63', s);
      ctx.beginPath(); ctx.moveTo(0, -4 * s); ctx.lineTo(0, -52 * s); ctx.lineWidth = 1.6 * s; ctx.strokeStyle = '#37684A'; ctx.stroke();
      if (v < 0.25) { blob(1 * s, -62 * s, 5 * s, '#FF8A9E'); blob(1 * s, -62 * s, 1.8 * s, GOLD); }
    } else { rockShape(0, 0, 24 * s, s, '#B4665A', '#D58B72', 3); rockShape(24 * s, 2 * s, 12 * s, s, '#9A4A55', '#B4665A', 8); }
  } else if (z === 2) {
    if (v < 0.55) {
      ctx.globalAlpha = 0.14 + 0.07 * Math.sin(tNow * 3 + v * 40); blob(0, -22 * s, 34 * s, '#8FF3E0'); ctx.globalAlpha = 1;
      for (i = 0; i < 2; i++) {
        var mx = i ? 17 * s : -2 * s, mh = (i ? 10 : 23) * s, mr = (i ? 9 : 18) * s;
        ctx.beginPath(); ctx.moveTo(mx - mr * 0.22, 2 * s); ctx.quadraticCurveTo(mx - mr * 0.1, -mh * 0.5, mx - mr * 0.25, -mh); ctx.lineTo(mx + mr * 0.25, -mh); ctx.quadraticCurveTo(mx + mr * 0.3, -mh * 0.4, mx + mr * 0.28, 2 * s); ctx.closePath(); inked('#D9E4F2', s);
        ctx.beginPath(); ctx.moveTo(mx - mr, -mh + 2 * s); ctx.bezierCurveTo(mx - mr, -mh - mr * 1.15, mx + mr, -mh - mr * 1.15, mx + mr, -mh + 2 * s); ctx.quadraticCurveTo(mx, -mh - 4 * s, mx - mr, -mh + 2 * s); ctx.closePath(); inked('#4FC4B8', s);
        blob(mx - mr * 0.35, -mh - mr * 0.45, mr * 0.16, '#E8FFF9'); blob(mx + mr * 0.3, -mh - mr * 0.3, mr * 0.11, '#E8FFF9');
      }
    } else pine(s, '#2C3A70', false);
  } else if (z === 3) {
    if (v < 0.75) pine(s, '#3A7A80', true);
    else {
      ctx.beginPath(); ctx.arc(0, -13 * s, 17 * s, 0, 6.2832); inked('#F7FBFF', s); ctx.beginPath(); ctx.arc(1 * s, -37 * s, 11 * s, 0, 6.2832); inked('#F7FBFF', s);
      blob(-3 * s, -40 * s, 1.8 * s, INK); blob(5 * s, -40 * s, 1.8 * s, INK); blob(0, -16 * s, 1.8 * s, INK); blob(0, -8 * s, 1.8 * s, INK);
      ctx.beginPath(); ctx.moveTo(1 * s, -37 * s); ctx.lineTo(15 * s, -34 * s); ctx.lineTo(1 * s, -33 * s); ctx.closePath(); inked('#FF8A3D', s * 0.6);
      ctx.beginPath(); ctx.moveTo(-10 * s, -29 * s); ctx.quadraticCurveTo(0, -24 * s, 11 * s, -29 * s); ctx.lineTo(10 * s, -24 * s); ctx.lineTo(-2 * s, -22 * s); ctx.lineTo(-8 * s, -12 * s); ctx.lineTo(-13 * s, -14 * s); ctx.lineTo(-9 * s, -24 * s); ctx.closePath(); inked('#D4432E', s * 0.7);
    }
  } else {
    if (v < 0.75) {
      ctx.beginPath(); ctx.moveTo(-9 * s, 3 * s); ctx.quadraticCurveTo(-1 * s, -8 * s, -6 * s, -24 * s); ctx.quadraticCurveTo(-9 * s, -34 * s, -18 * s, -40 * s); ctx.lineTo(-13 * s, -42 * s); ctx.quadraticCurveTo(-4 * s, -37 * s, -1 * s, -31 * s); ctx.quadraticCurveTo(3 * s, -42 * s, 12 * s, -48 * s); ctx.lineTo(15 * s, -45 * s); ctx.quadraticCurveTo(3 * s, -30 * s, 3 * s, -20 * s); ctx.quadraticCurveTo(2 * s, -4 * s, 9 * s, 3 * s); ctx.closePath(); inked('#7A5160', s);
      leafy(-19 * s, -46 * s, 13 * s, s, '#F58FAE', '#FFC6D6'); leafy(16 * s, -52 * s, 15 * s, s, '#F58FAE', '#FFC6D6'); leafy(-1 * s, -63 * s, 14 * s, s, '#F9A8C0', '#FFD9E4');
    } else {
      ctx.beginPath(); ctx.rect(-4 * s, -24 * s, 8 * s, 27 * s); inked('#A893AC', s); ctx.beginPath(); ctx.rect(-12 * s, -38 * s, 24 * s, 15 * s); inked('#A893AC', s);
      blob(0, -31 * s, 4.5 * s, GOLD); ctx.beginPath(); ctx.moveTo(-21 * s, -36 * s); ctx.quadraticCurveTo(-7 * s, -40 * s, 0, -52 * s); ctx.quadraticCurveTo(7 * s, -40 * s, 21 * s, -36 * s); ctx.closePath(); inked('#6A4B74', s);
    }
  }
}
function drawProps() {
  var cell = 290, ia = Math.floor((camX - 80) / cell), ib = Math.floor((camX + VW + 80) / cell), list = sim.items, gems = sim.gems;
  for (var i = ia; i <= ib; i++) {
    if (hash(i * 13 + 2) < 0.45 || i < 2) continue;
    var wx = i * cell + hash(i * 13 + 3) * 120, k, busy = false;
    for (k = 0; k < list.length && !busy; k++) busy = Math.abs(list[k].x - wx) < 150;
    if (busy) continue;
    sim.ter(wx); var gy = sim.T.y;
    for (k = 0; k < gems.length && !busy; k++) busy = Math.abs(gems[k].x - wx) < 55 && gems[k].y > gy - 110;
    if (busy) continue;
    var s = K * (0.62 + hash(i * 13 + 4) * 0.3);
    ctx.save(); ctx.translate((wx - camX) * K, (gy - camY + 4) * K);
    ctx.globalAlpha = 0.18 + 0.82 * clamp((Math.abs(wx - sim.x) - 45) / 90, 0, 1);
    drawProp(zoneAt(wx) % ZONES.length, hash(i * 13 + 5), s);
    ctx.restore(); ctx.globalAlpha = 1;
  }
}

/* ---------- atmosfer: polen, kum, ateş böceği, kar, yaprak ---------- */
function drawAmbient(dt, z) {
  var i, a;
  if (!ambient.length) for (i = 0; i < 38; i++) ambient.push({ x: hash(i * 17 + 1), y: hash(i * 17 + 2), s: 0.5 + hash(i * 17 + 3), ph: hash(i * 17 + 4) * 6.28 });
  var zk = z % ZONES.length;
  var cfg = [
    { col: CREAM, vx: -14, vy: -8, r: 2.2 }, { col: '#FFE0AE', vx: -150, vy: 10, r: 1.7 }, { col: '#E8FF8A', vx: -10, vy: 0, r: 2.6 },
    { col: '#FFFFFF', vx: -26, vy: 62, r: 3 }, { col: '#FFD0DC', vx: -48, vy: 40, r: 4 }
  ][zk];
  var move = sim.started && !sim.over ? (sim.grounded ? sim.s : sim.vx) : 0;
  for (i = 0; i < ambient.length; i++) {
    a = ambient[i];
    a.x += (cfg.vx * a.s - move * 0.18 * a.s) * K * dt / W; a.y += cfg.vy * a.s * K * dt / H + Math.sin(tNow * 1.3 + a.ph) * 0.0006;
    a.x -= Math.floor(a.x); a.y -= Math.floor(a.y);
    ctx.globalAlpha = zk === 2 ? 0.25 + 0.65 * Math.max(0, Math.sin(tNow * 2 + a.ph * 3)) : 0.75;
    var x = a.x * W, y = a.y * H, r = cfg.r * a.s * Math.max(0.7, K);
    ctx.fillStyle = cfg.col; ctx.beginPath();
    if (zk === 4) ctx.ellipse(x, y, r, r * 0.55, tNow * 1.5 + a.ph, 0, 6.2832);
    else if (zk === 1) ctx.rect(x, y, r * 6, r * 0.7);
    else ctx.arc(x, y, r, 0, 6.2832);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/* ---------- halkalar ve güçlendiriciler ---------- */
function drawIcon(kind, s) {
  ctx.strokeStyle = CREAM; ctx.fillStyle = CREAM; ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
  if (kind === 'magnet') {
    ctx.lineWidth = 5.5 * s; ctx.beginPath(); ctx.moveTo(-7 * s, -9 * s); ctx.lineTo(-7 * s, 1 * s); ctx.arc(0, 1 * s, 7 * s, Math.PI, 0, true); ctx.lineTo(7 * s, -9 * s); ctx.stroke();
    ctx.fillStyle = INK; ctx.fillRect(-9.75 * s, -7 * s, 5.5 * s, 2.5 * s); ctx.fillRect(4.25 * s, -7 * s, 5.5 * s, 2.5 * s);
  } else if (kind === 'rocket') {
    ctx.beginPath(); ctx.moveTo(3 * s, -12 * s); ctx.lineTo(-8 * s, 2 * s); ctx.lineTo(-1 * s, 2 * s); ctx.lineTo(-3 * s, 12 * s); ctx.lineTo(8 * s, -3 * s); ctx.lineTo(1 * s, -3 * s); ctx.closePath(); ctx.fill();
  } else {
    ctx.font = '800 ' + (15 * s) + 'px ui-rounded, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('×2', 0, 1 * s); ctx.textBaseline = 'alphabetic';
  }
}
function drawBubble(x, y, kind, s) {
  ctx.save(); ctx.translate(x, y);
  ctx.beginPath(); ctx.arc(0, 0, 20 * s, 0, 6.2832); ctx.fillStyle = POWER_INFO[kind].col; ctx.fill();
  ctx.lineWidth = Math.max(2, 3 * s); ctx.strokeStyle = INK; ctx.stroke();
  drawIcon(kind, s); ctx.restore();
}
function drawRingHalf(it, front) {
  var x = (it.x - camX) * K, y = (it.y - camY) * K, rx = 17 * K, ry = 52 * K;
  var a0 = front ? -Math.PI / 2 : Math.PI / 2;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, a0, a0 + Math.PI); ctx.strokeStyle = INK; ctx.lineWidth = 11 * K; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, a0, a0 + Math.PI); ctx.strokeStyle = front ? GOLD : '#C98A12'; ctx.lineWidth = 6 * K; ctx.stroke();
}
function drawItems(front) {
  var list = sim.items;
  for (var i = 0; i < list.length; i++) {
    var it = list[i]; if (it.x < camX - 60 || it.x > camX + VW + 60) continue;
    if (it.kind === 'ring') { if (!it.got) drawRingHalf(it, front); }
    else if (it.kind === 'rock') { if (!front) drawRockHazard(it); }
    else if (it.kind === 'storm') { if (!front) drawStorm(it); }
    else if (!front && !it.got) {
      var bob = Math.sin(tNow * 3 + it.x) * 5, x = (it.x - camX) * K, y = (it.y + bob - camY) * K;
      ctx.globalAlpha = 0.25; blob(x, y, (28 + Math.sin(tNow * 5) * 3) * K, CREAM); ctx.globalAlpha = 1;
      drawBubble(x, y, it.kind, K);
    }
  }
}

var ptsX = new Float32Array(600), ptsY = new Float32Array(600), ptsW = new Float32Array(600);

/* köşeli, gölgeli kaya: orijin tabanın ortası */
function rockShape(x, y, r, s, col, light, seed) {
  var pts = [[-1.15, 0.12], [-0.95, -0.55], [-0.4, -1.05], [0.3, -0.95], [0.9, -0.6], [1.1, 0.12]], i;
  ctx.beginPath();
  for (i = 0; i < pts.length; i++) {
    var j = 0.85 + hash(seed * 7 + i) * 0.3, px = x + pts[i][0] * r, py = y + pts[i][1] * r * (pts[i][1] < 0 ? j : 1);
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath(); inked(col, s);
  ctx.beginPath(); ctx.moveTo(x - r * 0.68, y - r * 0.45); ctx.lineTo(x - r * 0.34, y - r * 0.8); ctx.lineTo(x + r * 0.14, y - r * 0.74);
  ctx.strokeStyle = light; ctx.lineWidth = 3 * s; ctx.lineCap = 'round'; ctx.stroke();
}

/* toprağa gömülü buluntular */
function buried(z, v, s, seed) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  var i;
  if (v < 0.5) {                      // taş öbeği
    var r = (9 + hash(seed + 1) * 9) * s;
    rockShape(0, 0, r, s * 0.8, C.strata, C.rock, seed); if (hash(seed + 2) < 0.6) rockShape(r * 1.7, r * 0.25, r * 0.5, s * 0.8, C.strata, C.rock, seed + 4);
  } else if (z === 2 || z === 3) {    // kristal damarı
    var col = z === 2 ? '#5FCBC0' : '#D5E8FF';
    [[-9, -0.45, 19], [1, 0.05, 28], [11, 0.55, 16]].forEach(function (c) {
      ctx.save(); ctx.translate(c[0] * s, 0); ctx.rotate(c[1]);
      ctx.beginPath(); ctx.moveTo(-5 * s, 0); ctx.lineTo(-5 * s, -c[2] * s * 0.7); ctx.lineTo(0, -c[2] * s); ctx.lineTo(5 * s, -c[2] * s * 0.7); ctx.lineTo(5 * s, 0); ctx.closePath(); inked(col, s * 0.8);
      ctx.beginPath(); ctx.moveTo(-1 * s, -2 * s); ctx.lineTo(-1 * s, -c[2] * s * 0.8); ctx.strokeStyle = CREAM; ctx.lineWidth = 1.4 * s; ctx.stroke(); ctx.restore();
    });
  } else if (z === 1 && v < 0.75) {   // kemik
    ctx.rotate(hash(seed + 3) * 2 - 1); ctx.fillStyle = '#E9CDAE';
    for (i = -1; i <= 1; i += 2) { blob(i * 14 * s, -3.6 * s, 4.6 * s, '#E9CDAE'); blob(i * 14 * s, 3.6 * s, 4.6 * s, '#E9CDAE'); }
    ctx.fillStyle = '#E9CDAE'; ctx.fillRect(-14 * s, -3 * s, 28 * s, 6 * s);
  } else {                            // tek çakıl
    rockShape(0, 0, (6 + hash(seed + 3) * 5) * s, s * 0.8, C.strata, C.rock, seed + 9);
  }
}

function drawGround() {
  var step = Math.max(7, 10 / K), n = 0, wx, i;
  var x0 = Math.floor((camX - 40) / step) * step, x1 = camX + VW + 40;   // dünyaya sabit örnekleme: titreme olmaz
  for (wx = x0; wx <= x1 && n < 599; wx += step) { sim.ter(wx); ptsW[n] = wx; ptsX[n] = (wx - camX) * K; ptsY[n] = (sim.T.y - camY) * K; n++; }
  function under(depth) {   // yüzeyden depth(wx) kadar aşağıdan başlayan dolgu
    ctx.beginPath(); ctx.moveTo(ptsX[0], H + 4);
    for (var k = 0; k < n; k++) ctx.lineTo(ptsX[k], ptsY[k] + depth(ptsW[k]) * K);
    ctx.lineTo(ptsX[n - 1], H + 4); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = C.ground; under(function () { return 0; });
  // toprak katmanları: kalınlığı değişen, birbirine koşut olmayan bantlar
  ctx.fillStyle = C.strata;
  ctx.beginPath();
  for (i = 0; i < n; i++) { var ya = ptsY[i] + (78 + noise(ptsW[i] / 260) * 70) * K; if (i) ctx.lineTo(ptsX[i], ya); else ctx.moveTo(ptsX[i], ya); }
  for (i = n - 1; i >= 0; i--) { var u = ptsW[i]; ctx.lineTo(ptsX[i], ptsY[i] + (78 + noise(u / 260) * 70 + 8 + noise(u / 170 + 50) * 46) * K); }
  ctx.closePath(); ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1;
  ctx.fillStyle = C.deep; under(function (w) { return 250 + noise(w / 310 + 9) * 110 + noise(w / 70) * 14; });
  // buluntular
  var cell = 150, ia = Math.floor((camX - 80) / cell), ib = Math.floor(x1 / cell);
  for (i = ia; i <= ib; i++) {
    for (var row = 0; row < 3; row++) {
      var seed = i * 31 + row * 977;
      if (hash(seed) < 0.66) continue;
      wx = i * cell + hash(seed + 5) * 60; sim.ter(wx);
      ctx.save(); ctx.translate((wx - camX) * K, (sim.T.y + 52 + row * 108 + hash(seed + 6) * 60 - camY) * K);
      ctx.globalAlpha = row === 2 ? 0.6 : 1;
      buried(zoneAt(wx) % ZONES.length, hash(seed + 7), K, seed);
      ctx.restore();
    }
  }
  // kökler
  ctx.strokeStyle = C.rock; ctx.lineCap = 'round';
  for (i = Math.floor((camX - 60) / 230); i <= Math.floor(x1 / 230); i++) {
    if (hash(i * 41 + 3) < 0.45) continue;
    wx = i * 230 + hash(i * 41 + 4) * 150; var zr = zoneAt(wx) % ZONES.length; if (zr === 1 || zr === 3) continue;
    sim.ter(wx); var rx = (wx - camX) * K, ry = (sim.T.y + 12 - camY) * K, L = (34 + hash(i * 41 + 5) * 34) * K;
    ctx.lineWidth = 4 * K; ctx.beginPath(); ctx.moveTo(rx, ry); ctx.bezierCurveTo(rx - 9 * K, ry + L * 0.35, rx + 11 * K, ry + L * 0.6, rx - 2 * K, ry + L); ctx.stroke();
    ctx.lineWidth = 2 * K; ctx.beginPath(); ctx.moveTo(rx - 1 * K, ry + L * 0.3); ctx.quadraticCurveTo(rx - 14 * K, ry + L * 0.45, rx - 17 * K, ry + L * 0.72); ctx.moveTo(rx + 3 * K, ry + L * 0.58); ctx.quadraticCurveTo(rx + 13 * K, ry + L * 0.66, rx + 14 * K, ry + L * 0.86); ctx.stroke();
  }
  // üst örtü: sarkan, düzensiz kenarlı çim / kum / kar
  function lip(off) {
    var SEG = 47, k;
    function edge(k) { return k * SEG + (hash(k * 17 + 2) - 0.5) * 34; }   // eşit aralıklı olmasın
    ctx.beginPath(); ctx.moveTo(ptsX[0], ptsY[0]);
    for (k = 1; k < n; k++) ctx.lineTo(ptsX[k], ptsY[k]);
    var last = Math.floor(ptsW[n - 1] / SEG) - 1, first = Math.floor(ptsW[0] / SEG), a = edge(last);
    sim.ter(a); ctx.lineTo((a - camX) * K, (sim.T.y + 10 + off - camY) * K);
    for (k = last - 1; k >= first; k--) {
      var b = a; a = edge(k);
      var soft = zoneAt(a) % ZONES.length === 1;                             // kumda sarkıt yok, yumuşak dalga
      var h = hash(k * 13 + 1), dep = soft ? 8 + h * 8 : (h > 0.78 ? 22 + hash(k) * 10 : 7 + h * 9);
      var mid = a + (b - a) * (0.3 + hash(k * 5) * 0.4);
      sim.ter(mid); var my = (sim.T.y + dep + off - camY) * K;
      sim.ter(a); ctx.quadraticCurveTo((mid - camX) * K, my + 3 * K, (a - camX) * K, (sim.T.y + 8 + hash(k * 3) * 5 + off - camY) * K);
    }
    ctx.lineTo(ptsX[0], ptsY[0] + (10 + off) * K);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(36,22,41,0.28)'; lip(5);
  ctx.fillStyle = C.stripe; lip(0);
  // ot tutamları: kümeler halinde, hafif salınır
  ctx.strokeStyle = C.stripe; ctx.lineWidth = Math.max(1.4, 2.6 * K); ctx.lineCap = 'round'; ctx.beginPath();
  for (i = Math.floor((camX - 20) / 23); i <= Math.floor(x1 / 23); i++) {
    if (noise(i * 0.31) < 0.62 || hash(i * 3 + 9) < 0.35) continue;
    wx = i * 23 + hash(i * 3 + 10) * 14; sim.ter(wx);
    var bx = (wx - camX) * K, by = (sim.T.y - camY + 1) * K, h = (6 + hash(i * 3 + 11) * 11) * K, sw = Math.sin(tNow * 2 + i) * 1.6 * K + (hash(i) - 0.5) * 8 * K;
    ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx, by - h * 0.6, bx + sw, by - h);
    ctx.moveTo(bx + 3 * K, by); ctx.quadraticCurveTo(bx + 4 * K, by - h * 0.4, bx + 6 * K + sw, by - h * 0.62);
  }
  ctx.stroke();
  // mürekkep konturu: topla aynı çizgi dili
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.6, 3.2 * K); ctx.lineJoin = 'round'; ctx.beginPath();
  for (i = 0; i < n; i++) { if (i) ctx.lineTo(ptsX[i], ptsY[i]); else ctx.moveTo(ptsX[i], ptsY[i]); }
  ctx.stroke();
}

/* ---------- engeller ---------- */
function drawRockHazard(it) {
  var z = zoneAt(it.x) % ZONES.length, col = ['#8E9AA6', '#B4665A', '#6470A0', '#BFE0F5', '#9C8AA8'][z], light = ['#C3CDD6', '#E09A82', '#98A6D8', '#FFFFFF', '#CDBDD8'][z];
  sim.ter(it.x);
  ctx.save(); ctx.translate((it.x - camX) * K, (it.y - camY + 2) * K); ctx.rotate(Math.atan(sim.T.d));
  if (it.got) ctx.globalAlpha = 0.5;
  rockShape(0, 0, 25 * K, K * 1.15, col, light, 5);
  rockShape(22 * K, 2 * K, 11 * K, K, col, light, 2);
  ctx.beginPath(); ctx.moveTo(4 * K, -23 * K); ctx.lineTo(-1 * K, -13 * K); ctx.lineTo(6 * K, -8 * K); ctx.strokeStyle = INK; ctx.lineWidth = 2 * K; ctx.stroke();
  ctx.restore(); ctx.globalAlpha = 1;
}
function drawStorm(it) {
  var x = (it.x - camX) * K, y = (it.y + Math.sin(tNow * 2 + it.x) * 4 - camY) * K, w = 118 * K, sh = CLOUD_SHAPES[2];
  if (it.got) ctx.globalAlpha = 0.45;
  if (Math.sin(tNow * 9 + it.x) > 0.2) {   // şimşek
    ctx.beginPath(); ctx.moveTo(x + 2 * K, y); ctx.lineTo(x - 12 * K, y + 27 * K); ctx.lineTo(x - 2 * K, y + 25 * K); ctx.lineTo(x - 9 * K, y + 48 * K); ctx.lineTo(x + 14 * K, y + 18 * K); ctx.lineTo(x + 4 * K, y + 20 * K); ctx.lineTo(x + 12 * K, y); ctx.closePath(); inked(GOLD, K);
  }
  cloudPath(sh, x, y, w); ctx.fillStyle = '#453756'; ctx.fill();
  ctx.save(); ctx.clip(); cloudPath(sh, x, y - 8 * K, w); ctx.fillStyle = '#6B5A80'; ctx.fill(); ctx.restore();
  cloudPath(sh, x, y, w); ctx.lineWidth = 3 * K; ctx.strokeStyle = INK; ctx.stroke();
  // çatık yüz
  ctx.strokeStyle = CREAM; ctx.lineWidth = 2.6 * K; ctx.lineCap = 'round'; ctx.beginPath();
  ctx.moveTo(x - 17 * K, y - 17 * K); ctx.lineTo(x - 6 * K, y - 12 * K); ctx.moveTo(x + 19 * K, y - 17 * K); ctx.lineTo(x + 8 * K, y - 12 * K); ctx.stroke();
  blob(x - 10 * K, y - 7 * K, 3 * K, CREAM); blob(x + 12 * K, y - 7 * K, 3 * K, CREAM);
  ctx.globalAlpha = 1;
}
function drawWarnings() {   // ekran dışındaki engel için ön uyarı
  if (state !== 'play') return;
  var list = sim.items;
  for (var i = 0; i < list.length; i++) {
    var it = list[i];
    if ((it.kind !== 'rock' && it.kind !== 'storm') || it.got || it.x < camX + VW - 20 || it.x > sim.x + 1150) continue;
    var y = clamp((it.y - (it.kind === 'rock' ? 26 : 0) - camY) * K, 170, H - 40), x = W - 24, p = 1 + Math.sin(tNow * 10) * 0.08;
    ctx.save(); ctx.translate(x, y); ctx.scale(p, p);
    ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(17, 13); ctx.lineTo(-17, 13); ctx.closePath(); inked(it.kind === 'rock' ? GOLD : '#C7A6F0', 1.1);
    ctx.fillStyle = INK; ctx.fillRect(-2, -7, 4, 11); ctx.fillRect(-2, 6.5, 4, 4);
    ctx.restore();
  }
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
  var hot = sim.fever > 0 || sim.rocket > 0;
  ctx.fillStyle = hot ? ['#FF6A4D', '#FFC83D', '#3DB89E'][Math.floor(tNow * 9) % 3] : CREAM; ctx.globalAlpha = hot ? 0.85 : 0.5;
  ctx.beginPath();
  var i, p, q, dx, dy, l, w, nx, ny;
  for (i = 0; i < n; i++) {
    p = trail[i]; q = trail[Math.min(n - 1, i + 1)]; var q0 = trail[Math.max(0, i - 1)];
    dx = q.x - q0.x; dy = q.y - q0.y; l = Math.hypot(dx, dy) || 1; nx = -dy / l; ny = dx / l;
    w = (i / n) * (hot ? 13 : 6) * K * p.w;
    var px = (p.x - camX) * K + nx * w, py = (p.y - camY) * K + ny * w;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  for (i = n - 1; i >= 0; i--) {
    p = trail[i]; q = trail[Math.min(n - 1, i + 1)]; q0 = trail[Math.max(0, i - 1)];
    dx = q.x - q0.x; dy = q.y - q0.y; l = Math.hypot(dx, dy) || 1; nx = -dy / l; ny = dx / l;
    w = (i / n) * (hot ? 13 : 6) * K * p.w;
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
    var gx = btn.x - 26;
    ctx.font = '800 26px ui-rounded, system-ui, sans-serif';
    var gw = ctx.measureText(String(sim.gemCount)).width;
    stickerText(String(sim.gemCount), gx, my + 33, 26, 'right');
    drawGem(gx - gw - 18, my + 24, 1.25, 0.2);
    drawStatus(mx, my);
  }
  homeB.x = btn.x - 54; homeB.y = btn.y;
  if (state === 'play') drawPauseButton(btn.x, btn.y);
  else if (state !== 'pause') { drawSpeaker(btn.x, btn.y, snd.on); drawHome(homeB.x, homeB.y); }
}
function drawStatus(mx, my) {
  var bw = Math.min(W * 0.34, 150), y = my + 76, frac = (Math.max(0, sim.x) % ZONE_LEN) / ZONE_LEN;
  var name = ZONES[sim.zone % ZONES.length].name;
  stickerText(name, mx, y, 15, 'left');
  if (sim.combo >= 2) { var nw = ctx.measureText(name).width; stickerText('×' + sim.combo, mx + nw + 12, y, 17, 'left', GOLD); }
  pill(mx, y + 8, bw, 9, CREAM); if (frac > 0.04) pill(mx, y + 8, bw * frac, 9, GOLD);
  var list = ['magnet', 'rocket', 'double'], x = mx + 21, cy = y + 50;
  for (var i = 0; i < 3; i++) {
    var k = list[i], left = sim[k]; if (!(left > 0)) continue;
    drawBubble(x, cy, k, 0.8);
    ctx.beginPath(); ctx.arc(x, cy, 20, -Math.PI / 2, -Math.PI / 2 + 6.2832 * clamp(left / POWER[k], 0, 1));
    ctx.strokeStyle = CREAM; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.stroke();
    x += 48;
  }
}
function pill(x, y, w, h, col) {
  var r = h / 2; ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
}
function drawMissions(yTop, gap) {
  var w = Math.min(W - 40, 340), x = (W - w) / 2, fs = Math.min(15, gap * 0.5);
  stickerText('görevler  ·  ' + mis.done + ' tamamlandı', W / 2, yTop - 8, fs, 'center', GOLD);
  for (var i = 0; i < 3; i++) {
    var m = mis.list[i], y = yTop + i * gap, h = gap - 6;
    pill(x, y, w, h, m.ok ? '#3DB89E' : CREAM);
    ctx.fillStyle = INK; ctx.font = '700 ' + fs + 'px ui-rounded, "SF Pro Rounded", system-ui, sans-serif'; ctx.textBaseline = 'middle';
    ctx.textAlign = 'left'; ctx.fillText(MISSIONS[m.k].text(m.n), x + 18, y + h / 2 + 1);
    ctx.textAlign = 'right'; ctx.fillText(m.ok ? '✓' : (state === 'ready' ? '+30' : Math.min(m.n, MISSIONS[m.k].get()) + '/' + m.n), x + w - 18, y + h / 2 + 1);
    ctx.textBaseline = 'alphabetic';
  }
}
function fitText(txt, y, size, fill) {   // ekrana sığmazsa küçülür
  ctx.font = '800 ' + size + 'px ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif';
  var w = ctx.measureText(txt).width, max = W - 40;
  stickerText(txt, W / 2, y, w > max ? size * max / w : size, 'center', fill);
}
function obstacleAhead() {
  var list = sim.items;
  for (var i = 0; i < list.length; i++) {
    var o = list[i], gap = o.x - sim.x;
    if (!o.got && (o.kind === 'rock' || o.kind === 'storm') && gap > 0 && gap < 750) return o;
  }
  return null;
}
function drawMessage() {   // aynı anda yalnızca bir yazı: bildirim > engel ipucu > ilk tur ipucu
  var land = W > H, y = land ? 58 : 62 + 186, m = Math.min(W, H);
  if (banner) {
    var t = banner.t, a = clamp(t < 0.35 ? t / 0.35 : (t > 1.9 ? 1 - (t - 1.9) / 0.5 : 1), 0, 1);
    var s = clamp(m * 0.068, 22, 34);
    ctx.globalAlpha = a; fitText(banner.title, y, s, GOLD); fitText(banner.sub, y + s * 0.95, Math.max(13, s * 0.48)); ctx.globalAlpha = 1;
    return;
  }
  var o = runs <= 4 ? obstacleAhead() : null, hs = clamp(m * 0.048, 16, 24);
  if (o) fitText(o.kind === 'rock' ? 'yukarı kaydır: zıpla!' : 'basılı tut: altından geç', y, hs, GOLD);
  else if (runs <= 2 && sim.x < 3200) {
    var txt = sim.grounded && sim.slope > 0.05 ? 'bas!' : (sim.slope < -0.05 ? 'bırak!' : '');
    ctx.globalAlpha = clamp((3200 - sim.x) / 600, 0, 1) * clamp(sim.t / 0.6, 0, 1);
    if (txt) fitText(txt, y, hs * 1.3);
    ctx.globalAlpha = 1;
  }
}
function drawFever() {
  if (!(sim.fever > 0) || state !== 'play') return;
  var a = clamp(sim.fever / 1.2, 0, 1) * (0.75 + 0.25 * Math.sin(tNow * 8));
  ctx.globalAlpha = a; ctx.strokeStyle = GOLD; ctx.lineWidth = 10; ctx.strokeRect(0, 0, W, H);
  ctx.globalAlpha = a * 0.45; ctx.strokeStyle = CREAM; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.beginPath();
  for (var i = 0; i < 12; i++) {
    var y = hash(i * 31 + 3) * H, x = W - ((tNow * (900 + i * 70) + hash(i * 31) * W * 2) % (W * 1.4));
    ctx.moveTo(x, y); ctx.lineTo(x + 50 + hash(i) * 70, y);
  }
  ctx.stroke(); ctx.globalAlpha = 1;
}
function drawHome(x, y) {
  ctx.beginPath(); ctx.arc(x, y, 22, 0, 6.2832); ctx.fillStyle = CREAM; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(x - 10, y + 1); ctx.lineTo(x, y - 9); ctx.lineTo(x + 10, y + 1); ctx.lineTo(x + 7, y + 1); ctx.lineTo(x + 7, y + 9); ctx.lineTo(x - 7, y + 9); ctx.lineTo(x - 7, y + 1); ctx.closePath(); ctx.fill();
}

function drawReady() {
  var land = W > H, m = Math.min(W, H), bounce = Math.sin(tNow * 2.2) * 3;
  var size = Math.min(m * 0.27, H * (land ? 0.16 : 0.13));
  var base = land ? size * 0.8 + 16 : Math.max(H * 0.25, 62 + 58 + size * 0.75);
  stickerText('DD', W / 2, base + bounce, size, 'center', CREAM);
  var fs = clamp(m * 0.048, 15, 22), y = base + fs * 2.2;
  stickerText('dokun ve başla', W / 2, y, fs, 'center', CREAM);
  if (best > 0) stickerText('en iyi ' + best, W / 2, y + fs * 1.55, fs * 0.82, 'center', GOLD);
  // alt blok: görevler + kontroller, zemin süslerinden koyu bir perdeyle ayrılır
  var s = clamp(m * 0.038, 13, 16), line = s * 1.55, hintTop = H - 22 - line * 2;
  var gap = clamp(H * 0.046, 30, 38), top = hintTop - s - 14 - gap * 3;
  var ballY = (sim.y - camY) * K, show = !land && top - 30 > ballY + 34;
  var veilTop = (show ? top - 34 : hintTop - s - 14);
  var g = ctx.createLinearGradient(0, veilTop - 34, 0, veilTop + 30);
  g.addColorStop(0, 'rgba(36,22,41,0)'); g.addColorStop(1, 'rgba(36,22,41,0.66)');
  ctx.fillStyle = g; ctx.fillRect(0, veilTop - 34, W, H - veilTop + 34);
  if (show) drawMissions(top, gap);
  stickerText('yokuş aşağı  basılı tut', W / 2, hintTop, s, 'center');
  stickerText('yokuş yukarı  bırak', W / 2, hintTop + line, s, 'center');
  stickerText('yukarı kaydır  zıpla', W / 2, hintTop + line * 2, s, 'center', GOLD);
}

function drawOver() {
  var land = W > H, m = Math.min(W, H), a = clamp(overT * 2.2, 0, 1);
  ctx.globalAlpha = 0.76 * a; ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = a;
  var fs = clamp(m * 0.048, 15, 22), big = Math.min(m * 0.2, H * 0.12), gap = clamp(H * 0.046, 30, 38);
  var showM = H > 560;
  var total = big + fs * 6.4 + (showM ? 34 + gap * 3 : 0) + fs * 3.4;
  var y = Math.max(land ? 14 : 130, (H - total) / 2) + big * 0.8 + (1 - a) * 18;
  stickerText(String(sim.score()), W / 2, y, big, 'center');
  y += fs * 2.1;
  if (newBest) stickerText('yeni rekor!', W / 2, y, fs * 1.1, 'center', GOLD);
  else stickerText('en iyi ' + best, W / 2, y, fs, 'center');
  y += fs * 2.2;
  fitText(sim.gemCount + ' elmas' + (sim.bestCombo > 1 ? '   ·   en uzun seri ×' + sim.bestCombo : ''), y, fs * 0.82);
  y += fs * 1.5;
  fitText(ZONES[sim.zone % ZONES.length].name + ' · ' + (sim.zone + 1) + '. bölge', y, fs * 0.82);
  if (showM) { y += fs * 1.2 + 26; drawMissions(y, gap); y += gap * 3; }
  if (overT > 0.45) {
    ctx.globalAlpha = 0.65 + 0.35 * Math.sin(tNow * 4);
    stickerText('dokun', W / 2, Math.min(H - 24, y + fs * 2.8), fs * 1.25, 'center');
  }
  ctx.globalAlpha = 1;
}

function drawPops() {
  if (!pops.length || state !== 'play') return;
  var p = pops[pops.length - 1], t = p.t, a = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3, size = Math.max(15, 17 * K);
  ctx.font = '800 ' + size + 'px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
  var half = ctx.measureText(p.txt).width / 2 + 12;
  var x = clamp((p.x - camX) * K, half + (W > H ? 215 : 0), W - half), y = Math.max(W > H ? 120 : 310, (p.y - camY - t * 40) * K);
  ctx.globalAlpha = clamp(a, 0, 1); stickerText(p.txt, x, y, size, 'center', GOLD); ctx.globalAlpha = 1;
}

/* ---------- kare ---------- */
var last = performance.now(), acc = 0;
function frame(now) {
  if (!alive) return;
  raf = requestAnimationFrame(frame);
  var dt = (now - last) / 1000; last = now;
  if (!(dt > 0)) return;
  if (dt > 0.05) dt = 0.05;
  var paused = state === 'pause';
  if (paused) {
    pauseA = Math.min(1, pauseA + dt * 6);
    if (resumeT) { resumeT -= dt; if (resumeT <= 0) { resumeT = 0; state = 'play'; paused = false; } }
    if (paused) dt = 0;
  }
  tNow += dt;
  if (state === 'over') overT += dt;

  if (state === 'play') {
    acc += dt;
    while (acc >= STEP) { sim.step(STEP, hold); acc -= STEP; if (sim.over) { acc = 0; break; } }
    handleEvents();
    if (state === 'play') checkMissions();
  } else if (state !== 'pause') acc = 0;
  if (banner) { banner.t += dt; if (banner.t > 2.4) banner = null; }
  updateFx(dt);

  var alpha = state === 'play' || state === 'pause' ? acc / STEP : 1;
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

  drawSky(); if (state !== 'ready') drawLife(); drawFar(); drawGround(); drawProps();

  // iz
  if (state === 'play' && speed > 420) {
    trail.push({ x: bx, y: by, w: clamp((speed - 420) / 400, 0.2, 1.4) });
    if (trail.length > 16) trail.shift();
  } else if (trail.length && state !== 'pause') trail.shift();

  // toz
  if (state === 'play' && sim.grounded && sim.s > 330) {
    dustT -= dt;
    if (dustT <= 0) {
      dustT = 0.05;
      parts.push({ x: bx - 8, y: sim.y + R * 0.85, vx: -sim.s * 0.12 - 20 * Math.random(), vy: -30 - Math.random() * 40, life: 0.4, max: 0.4, g: -40,
        size: 3.2 + Math.random() * 2, col: C.stripe, rot: 0, vr: 0, shape: 2, drag: 2 });
    }
  }

  drawItems(false); drawGems(); drawRibbon();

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
  else if (stunT > 0) mood = 'dead';
  else if (happyT > 0) mood = 'happy';
  else if (hold && state === 'play') mood = 'dive';
  else if (blink < 0) mood = 'blink';
  else if (!sim.grounded) mood = 'wide';
  var look = clamp(speed / 1200, 0, 0.18);
  drawBall(X(bx), Y(by), rr, ang, sa, sp, look, mood);

  drawItems(true); drawFx(); drawPops();
  drawAmbient(dt, zoneAt(bx));

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (state === 'ready') drawReady();
  else if (state === 'over') drawOver();
  drawFever(); drawWarnings(); drawHUD();
  if (state === 'pause') drawPause(sim.score());
  if (state === 'play') drawMessage();
  if (fade > 0) { ctx.globalAlpha = fade * 0.6; ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }

  sndUpdate(state === 'pause' ? 0 : speed, hold);
}
raf = requestAnimationFrame(frame);
return function stop() {
  alive = false; cancelAnimationFrame(raf); if (ro) ro.disconnect();
  window.removeEventListener('resize', resize); window.removeEventListener('blur', release); window.removeEventListener('keydown', onKey);
  window.removeEventListener('blur', pauseGame); document.removeEventListener('visibilitychange', autoPause);
  document.removeEventListener('visibilitychange', release);
  if (cv.parentNode) cv.parentNode.removeChild(cv);
  if (snd.ctx) { try { snd.ctx.close(); } catch (e) {} }
};
} };

})();
