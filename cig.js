/* DD — Çığ: sonsuz kar inişi
 * Tek parmak: dokun = zıpla, havada basılı tut = ters takla, bırak = toparlan.
 * Katmanlar: createSim (DOM'suz fizik) + tarayıcı katmanı (çizim, ses, giriş).
 */
(function () {
'use strict';

/* ================================================================
 *  FİZİK
 * ================================================================ */
var G = 1750;          // yerçekimi
var STEP = 1 / 120;
var JUMP = 640;        // zıplama hızı
var SPIN = 8.6;        // takla hızı (rad/sn)
var TAU = Math.PI * 2;
var PHASE = 15000;     // gün döngüsünde her vaktin uzunluğu
var GAP_MAX = 720;     // çığ ile azami mesafe
var DEER_TIME = 14, WING_TIME = 6.5;

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function wrap(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }

function createSim() {
  var keys = [], voids = [], rocks = [], ropes = [], gems = [], picks = [], events = [];
  var rng = Math.random;
  var S = { keys: keys, voids: voids, rocks: rocks, ropes: ropes, gems: gems, picks: picks, events: events };
  var nextVoid, nextRock, nextRope, nextPick, lastPick, steep, clearUntil, pend;

  function rnd(a, b) { return a + (b - a) * rng(); }

  /* zemin: eğimi de saklanan anahtar noktalar arasında Hermite eğrisi (y aşağı pozitif) */
  function seg(x) {
    var lo = 0, hi = keys.length - 2;
    while (lo < hi) { var m = (lo + hi + 1) >> 1; if (keys[m].x <= x) lo = m; else hi = m - 1; }
    return lo;
  }
  function gy(x) {
    var i = seg(x), a = keys[i], b = keys[i + 1], L = b.x - a.x, t = clamp((x - a.x) / L, 0, 1), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a.y + (t3 - 2 * t2 + t) * L * a.m + (-2 * t3 + 3 * t2) * b.y + (t3 - t2) * L * b.m;
  }
  function slope(x) { return (gy(x + 3) - gy(x - 3)) / 6; }
  function voidAt(x) { for (var i = 0; i < voids.length; i++) if (x > voids[i].a && x < voids[i].b) return voids[i]; return null; }
  S.gy = gy; S.slope = slope; S.voidAt = voidAt;

  function addKey() {
    var k = keys[keys.length - 1], L, m, dy;
    steep = !steep;
    L = rnd(380, 560);
    m = steep ? rnd(0.36, 0.56) : rnd(-0.06, 0.1);
    if (keys.length < 5) { m = steep ? 0.34 : 0.1; L = 520; }
    dy = L * (k.m + m) / 2;
    var b = { x: k.x + L, y: k.y + dy, m: m };
    keys.push(b);
    decorate(k.x, b.x);
  }

  function free(a, b) {
    if (a < clearUntil) return false;
    for (var i = 0; i < voids.length; i++) if (b > voids[i].a - 420 && a < voids[i].b + 420) return false;
    return true;
  }
  function arc(x0, n, height) {          // zıplama yayını izleyen ışıklar
    for (var i = 0; i < n; i++) {
      var u = n > 1 ? i / (n - 1) : 0.5, x = x0 + u * 300;
      if (voidAt(x) && height < 60) continue;
      gems.push({ x: x, y: gy(x) - 46 - Math.sin(u * Math.PI) * height, got: false });
    }
  }
  function decorate(a, b) {
    var x, w, i;
    // uçurum
    if (a > nextVoid && !steep && a >= clearUntil) {
      x = a + 80; w = rnd(150, 215) + Math.min(50, a / 3000);
      voids.push({ a: x, b: x + w });
      // uzun bir atlayış oyuncuyu boşluğa düşürmesin: öncesi temiz bir koşu pisti
      while (rocks.length && rocks[rocks.length - 1].x > x - 1400) rocks.pop();
      arc(x + w / 2 - 150, 5, 120);
      nextVoid = x + rnd(4200, 6500); clearUntil = x + w + 460;
    }
    // bayrak ipi: önce yeri ayrılır, zemin o kadar üretilince gerilir
    if (!pend && a > nextRope && free(a, a + 120)) {
      pend = { x: a + 120, w: rnd(420, 660) };
      clearUntil = pend.x + pend.w + 1100;
    }
    if (pend && b >= pend.x + pend.w) {
      x = pend.x; w = pend.w; pend = null;
      var r = { x0: x, y0: gy(x) - 92, x1: x + w, y1: gy(x + w) - 118, sag: rnd(14, 26) }, lift = 0;
      for (i = 1; i < 20; i++) { var px = x + w * i / 20; lift = Math.max(lift, ropeY(r, px) - (gy(px) - 60)); }
      r.y0 -= lift; r.y1 -= lift;
      ropes.push(r);
      for (i = 1; i < 6; i++) gems.push({ x: x + w * i / 6, y: ropeY(r, x + w * i / 6) - 40, got: false });
      nextRope = x + w + rnd(3200, 5200);
    }
    // kayalar ve kütükler
    while (nextRock < b) {
      x = Math.max(nextRock, a);
      if (free(x - 80, x + 80)) {
        rocks.push({ x: x, kind: rng() < 0.6 ? 'rock' : 'stump', hit: false, s: rnd(0.85, 1.15) });
        if (rng() < 0.5) arc(x - 150, 5, 105);
      }
      nextRock = x + rnd(950, 1900) * (a > 40000 ? 0.75 : 1);
    }
    // geyik ve kanat
    if (a > nextPick && free(a, a + 100)) {
      x = a + 100; lastPick = lastPick === 'deer' ? 'wing' : 'deer';
      picks.push({ x: x, kind: lastPick, got: false });
      nextPick = x + rnd(5200, 8000);
    }
    // ara ışık dizileri
    if (rng() < 0.28 && free(a, b)) for (i = 0; i < 5; i++) { x = a + 60 + i * 56; gems.push({ x: x, y: gy(x) - 34, got: false }); }
  }
  function ropeY(r, x) {
    var t = clamp((x - r.x0) / (r.x1 - r.x0), 0, 1);
    return r.y0 + (r.y1 - r.y0) * t + Math.sin(t * Math.PI) * r.sag;
  }
  S.ropeY = ropeY;

  function ensure(x) { while (keys[keys.length - 1].x < x) addKey(); }

  S.reset = function (seed) {
    rng = mulberry32(seed || ((Math.random() * 1e9) | 0));
    keys.length = voids.length = rocks.length = ropes.length = gems.length = picks.length = events.length = 0;
    nextVoid = 8500; nextRock = 2600; nextRope = 4600; nextPick = 3600; lastPick = rng() < 0.5 ? 'wing' : 'deer'; steep = false; clearUntil = 1500; pend = null;
    keys.push({ x: -1200, y: -330, m: 0.3 }, { x: -500, y: -140, m: 0.22 }, { x: 0, y: 0, m: 0.3 });
    ensure(3200);
    S.x = 0; S.y = gy(0); S.px = 0; S.py = S.y; S.s = 420; S.vx = 420; S.vy = 0;
    S.ang = Math.atan(slope(0)); S.pang = S.ang; S.w = 0; S.rot = 0;
    S.grounded = true; S.rope = null; S.airT = 0; S.coyote = 0; S.buffer = 0; S.jumpFlip = false; S.dbl = false;
    S.t = 0; S.over = false; S.reason = ''; S.started = false; S.falling = false;
    S.boost = 0; S.stun = 0; S.deer = 0; S.wing = 0; S.safe = 0;
    S.chase = false; S.gap = GAP_MAX + 200;
    S.bonus = 0; S.combo = 0; S.comboT = 0; S.gemCount = 0; S.gemRun = 0; S.gemT = 0;
    S.flips = 0; S.bestTrick = 0; S.grind = 0; S.jumps = 0; S.voidsCrossed = 0; S.smashed = 0; S.deers = 0; S.wings = 0; S.perfects = 0; S.bestCombo = 0;
  };
  S.start = function () { S.started = true; };
  S.meters = function () { return Math.floor(Math.max(0, S.x) / 30); };
  S.score = function () { return S.meters() + S.bonus; };

  function emit(k, o) { o = o || {}; o.k = k; if (o.x === undefined) { o.x = S.x; o.y = S.y; } events.push(o); }
  function end(reason) { if (S.over) return; S.over = true; S.reason = reason; emit('over', { reason: reason }); }

  function doJump(vel, air) {
    var th = Math.atan(S.rope ? ropeSlope(S.rope, S.x) : slope(S.x));
    if (!air) { S.vx = Math.max(380, S.s * Math.cos(th)); S.vy = Math.min(0, S.s * Math.sin(th) * 0.35) - vel; S.rot = 0; S.airT = 0; }
    else { S.vy = -vel * 0.92; S.dbl = true; }
    S.grounded = false; S.rope = null; S.coyote = 0; S.buffer = 0; S.jumpFlip = false; S.jumps++;
    emit('jump', { air: !!air });
  }
  /* parmağın değdiği an */
  S.press = function () {
    if (!S.started || S.over || S.falling) return;
    if (S.wing > 0) return;
    if (S.grounded || S.rope || S.coyote > 0) doJump(S.deer > 0 ? JUMP * 1.08 : JUMP, false);
    else if (S.deer > 0 && !S.dbl) doJump(JUMP, true);
    else S.buffer = 0.14;                  // yere az kala basıldıysa inince zıpla
  };
  function ropeSlope(r, x) { return (ropeY(r, x + 4) - ropeY(r, x - 4)) / 8; }

  function crash(why) {
    if (S.safe > 0) return;
    S.combo = 0; S.comboT = 0; S.boost = 0;
    if (S.deer > 0) { S.deer = 0; S.safe = 1.2; emit('lostdeer'); return; }
    S.stun = 1.15; S.safe = 1.3; S.s = 230;
    if (S.chase) S.gap -= why === 'land' ? 170 : 130;
    emit('crash', { why: why });
  }

  function land(th) {
    var diff = Math.abs(wrap(S.ang - th)), flips = Math.floor((S.rot + 1.7) / TAU);
    var v = S.vx * Math.cos(th) + S.vy * Math.sin(th), air = S.airT;
    var impact = Math.abs(-S.vx * Math.sin(th) + S.vy * Math.cos(th));
    S.grounded = true; S.dbl = false; S.w = 0;
    S.s = clamp(Math.max(v, S.vx * 0.95), 380, 960);
    S.ang = th;
    var good = diff < 1.15 || S.deer > 0 || S.safe > 0 || S.stun > 0;
    if (!good) { crash('land'); S.rot = 0; return; }
    var perfect = diff < 0.3 && (air > 0.45 || flips > 0);
    if (flips > 0) {
      S.combo++; S.comboT = 5; if (S.combo > S.bestCombo) S.bestCombo = S.combo;
      var pts = 60 * flips * flips * Math.min(S.combo, 8) * (perfect ? 2 : 1);
      S.bonus += pts; S.flips += flips; if (flips > S.bestTrick) S.bestTrick = flips;
      S.boost = 1.5 + flips * 0.9;
      if (S.chase) S.gap = Math.min(GAP_MAX, S.gap + 90 * flips);
      emit('trick', { flips: flips, pts: pts, perfect: perfect, combo: S.combo });
    }
    if (perfect) { S.perfects++; S.s = Math.min(960, S.s + 70); }
    S.rot = 0;
    emit('land', { impact: impact, perfect: perfect, air: air });
    if (S.buffer > 0) doJump(JUMP, false);
  }

  S.step = function (dt, hold) {
    S.px = S.x; S.py = S.y; S.pang = S.ang;
    if (S.over || !S.started) return;
    S.t += dt;
    if (S.boost > 0) S.boost -= dt;
    if (S.stun > 0) S.stun -= dt;
    if (S.safe > 0) S.safe -= dt;
    if (S.buffer > 0) S.buffer -= dt;
    if (S.coyote > 0) S.coyote -= dt;
    if (S.gemT > 0) { S.gemT -= dt; if (S.gemT <= 0) S.gemRun = 0; }
    if (S.comboT > 0 && S.grounded) { S.comboT -= dt; if (S.comboT <= 0) S.combo = 0; }
    if (S.deer > 0) { S.deer -= dt; if (S.deer <= 0) { S.safe = 0.8; emit('lostdeer', { soft: true }); } }

    var cruise = Math.min(720, 560 + S.x / 500) + (S.boost > 0 ? 210 : 0) + (S.deer > 0 ? 110 : 0);
    var prevVoid = voidAt(S.x);

    if (S.wing > 0) {                                   // kanatla süzülme: basılı tut = yüksel
      S.wing -= dt; S.grounded = false; S.rope = null; S.airT += dt;
      var floor = gy(S.x), target = hold ? -330 : 240;
      if (S.y < floor - 560) target = Math.max(target, 80);
      S.vy += (target - S.vy) * Math.min(1, dt * 4.5);
      S.vx += (cruise + 120 - S.vx) * Math.min(1, dt * 2);
      S.x += S.vx * dt; S.y += S.vy * dt;
      if (S.y > gy(S.x) - 26 && !voidAt(S.x)) { S.y = gy(S.x) - 26; S.vy = Math.min(S.vy, -60); }
      else if (voidAt(S.x) && S.y > gy(S.x) - 26) S.vy = -260;
      S.ang += (clamp(S.vy / 900, -0.35, 0.35) - S.ang) * Math.min(1, dt * 8);
      S.rot = 0; S.w = 0;
      if (S.wing <= 0.05 && voids.some(function (v) { return v.b > S.x && v.a - S.x < 1300; })) S.wing = 0.3;   // uçurum yakınken kanat bitmez
      if (S.wing <= 0) { S.safe = 2.2; emit('wingoff'); }
    } else if (S.rope) {
      var r = S.rope;
      S.s += (cruise + 60 - S.s) * Math.min(1, dt * 1.5);
      var m = ropeSlope(r, S.x);
      S.x += S.s / Math.sqrt(1 + m * m) * dt; S.y = ropeY(r, S.x); S.ang = Math.atan(m);
      S.grind += S.s * dt / 30; S.ropeAcc = (S.ropeAcc || 0) + dt;
      if (S.ropeAcc > 0.1) { S.ropeAcc -= 0.1; S.bonus += 3; }
      if (S.x >= r.x1 - 2) { S.rope = null; S.vx = S.s; S.vy = -120; S.airT = 0; S.rot = 0; S.jumpFlip = false; }
    } else if (S.grounded) {
      var th = Math.atan(slope(S.x));
      var want = S.stun > 0 ? 330 : cruise;
      S.s += (G * 0.42 * Math.sin(th) + (want - S.s) * (S.s < want ? 1.25 : 0.7)) * dt;
      S.s = clamp(S.s, 200, 980);
      var nx = S.x + S.s * Math.cos(th) * dt, ny = gy(nx);
      var fy = S.y + S.s * Math.sin(th) * dt + 0.5 * G * dt * dt;
      if (voidAt(nx)) { S.grounded = false; S.coyote = 0.11; S.vx = S.s * Math.cos(th); S.vy = S.s * Math.sin(th) * 0.5; S.x = nx; S.y = fy; S.airT = 0; S.rot = 0; }
      else if (ny - fy > 0.55) {                          // tepeden doğal kopuş
        S.grounded = false; S.coyote = 0.11; S.vx = S.s * Math.cos(th); S.vy = S.s * Math.sin(th); S.x = nx; S.y = fy; S.airT = 0; S.rot = 0; S.jumpFlip = true;
      } else { S.x = nx; S.y = ny; S.ang = Math.atan(slope(nx)); }
      S.w = 0;
    } else {                                            // havada
      var prevY = S.y;
      S.airT += dt;
      S.vy += G * (hold && S.vy > 0 ? 0.9 : 1) * dt;
      S.vx += (cruise - S.vx) * 0.25 * dt;
      S.x += S.vx * dt; S.y += S.vy * dt;
      var spinning = hold && !S.falling && S.airT > 0.13 && (!S.jumpFlip || S.airT > 0.3);
      if (spinning) {
        S.w += (-SPIN - S.w) * Math.min(1, dt * 14);
        S.ang += S.w * dt; S.rot += -S.w * dt;
      } else {
        // bırakınca en yakın dik duruşa toparlan
        var aim = Math.atan(slope(S.x + S.vx * 0.12)), d = wrap(aim - S.ang);
        var stp = clamp(d, -6.2 * dt, 6.2 * dt);
        if (S.w < -0.5 && d > 0) stp = d - TAU;          // neredeyse tur tamam: aynı yöne devam
        stp = clamp(stp, -6.2 * dt, 6.2 * dt);
        S.ang += stp; if (stp < 0) S.rot += -stp; else S.rot = Math.max(0, S.rot - stp);
        S.w *= Math.exp(-dt * 12);
      }
      // ipe iniş
      if (S.vy > 0) for (var i = 0; i < ropes.length; i++) {
        var rp = ropes[i];
        if (S.x < rp.x0 + 4 || S.x > rp.x1 - 30) continue;
        var ry = ropeY(rp, S.x);
        if (prevY <= ropeY(rp, S.px) + 6 && S.y >= ry) {
          var flips = Math.floor((S.rot + 1.7) / TAU);
          if (Math.abs(wrap(S.ang - Math.atan(ropeSlope(rp, S.x)))) < 1.25 || S.deer > 0) {
            if (flips > 0) { S.combo++; S.comboT = 5; var p = 80 * flips * flips * Math.min(S.combo, 8); S.bonus += p; S.flips += flips; S.boost = 1.5 + flips; emit('trick', { flips: flips, pts: p, combo: S.combo }); }
            S.rope = rp; S.y = ry; S.s = clamp(S.vx, 420, 900); S.rot = 0; S.w = 0; S.dbl = false; emit('grind');
          }
          break;
        }
      }
      if (!S.rope) {
        var ground = gy(S.x), vd = voidAt(S.x);
        if (vd && S.y > ground + 34) S.falling = true;
        if (S.falling) {
          if (vd == null && S.y < ground + 46 && prevVoid) S.falling = false;
          else {
            var wall = prevVoid || vd;
            if (wall && S.x > wall.b - 6) { S.x = wall.b - 6; S.vx = 0; }
            if (S.y > ground + 330) end('void');
          }
        }
        if (!S.falling && !vd && S.y >= ground) {
          S.y = ground;
          land(Math.atan(slope(S.x)));
        }
        if (prevVoid && !voidAt(S.x) && !S.falling && S.x >= prevVoid.b) { S.voidsCrossed++; S.bonus += 40; emit('cleared'); }
      }
    }

    // ışıklar
    var cy = S.y - 30, i2;
    for (i2 = 0; i2 < gems.length; i2++) {
      var g = gems[i2];
      if (g.got || g.x < S.x - 140 || g.x > S.x + 160) continue;
      var dx = g.x - S.x, dy = g.y - cy, q = dx * dx + dy * dy;
      if (S.boost > 0 && q < 130 * 130) { g.x -= dx * Math.min(1, dt * 12); g.y -= dy * Math.min(1, dt * 12); }
      if (q < 42 * 42) { g.got = true; S.gemCount++; S.gemRun++; S.gemT = 0.8; S.bonus += 10; emit('gem', { x: g.x, y: g.y, n: S.gemRun }); }
    }
    // engeller
    for (i2 = 0; i2 < rocks.length; i2++) {
      var o = rocks[i2];
      if (o.hit || Math.abs(o.x - S.x) > 24 * o.s) continue;
      if (S.y < gy(o.x) - 26 * o.s) continue;
      if (S.boost > 0 || S.deer > 0) { o.hit = true; S.smashed++; S.bonus += 30; emit('smash', { x: o.x, y: gy(o.x) }); }
      else if (S.wing <= 0 && S.safe <= 0) { o.hit = true; if (!S.grounded) { S.vy = -200; S.rot = 0; } crash('rock'); }
    }
    // geyik / kanat
    for (i2 = 0; i2 < picks.length; i2++) {
      var pk = picks[i2];
      if (pk.got || Math.abs(pk.x - S.x) > 44 || Math.abs(gy(pk.x) - S.y) > 130) continue;
      pk.got = true;
      if (pk.kind === 'deer') { S.deer = DEER_TIME; S.deers++; S.stun = 0; S.wing = 0; }
      else { S.wing = WING_TIME; S.wings++; S.deer = 0; S.vy = -420; S.y -= 6; S.grounded = false; S.rope = null; S.stun = 0; S.falling = false; }
      emit('pick', { kind: pk.kind });
    }

    // çığ
    if (!S.chase && S.t > 11) { S.chase = true; S.gap = GAP_MAX; emit('chase'); }
    if (S.chase) {
      var av = Math.min(660, 505 + (S.t - 11) * 1.5);
      var mine = S.rope || S.grounded ? S.s : S.vx;
      S.gap = Math.min(GAP_MAX, S.gap + (mine - av) * dt);
      if (S.gap <= 14) end('avalanche');
    }

    ensure(S.x + 2800);
    while (keys.length > 6 && keys[2].x < S.x - 2200) keys.shift();
    while (rocks.length && rocks[0].x < S.x - 1400) rocks.shift();
    while (gems.length && gems[0].x < S.x - 1400) gems.shift();
    while (voids.length && voids[0].b < S.x - 1800) voids.shift();
    while (ropes.length && ropes[0].x1 < S.x - 1600) ropes.shift();
    while (picks.length && picks[0].x < S.x - 1200) picks.shift();
  };

  S.reset();
  return S;
}

if (typeof module !== 'undefined' && module.exports) module.exports = { createSim: createSim, STEP: STEP };
if (typeof document === 'undefined') return;
window.DD = window.DD || { games: {} };

/* ================================================================
 *  GÖKYÜZÜ TEMALARI: şafak → gündüz → gün batımı → gece → kutup ışıkları
 * ================================================================ */
function hex(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
var THEMES = [
  { name: 'şafak', top: '#4A5A8C', mid: '#C98BA0', low: '#FFD3A8', sun: '#FFF1D6', m1: '#B795B0', m2: '#85739C', m3: '#585680', tree: '#343A5E', snow: '#FFF3EE', shade: '#A9A6CB', night: 0, au: 0, sy: 0.44 },
  { name: 'gündüz', top: '#4F93C4', mid: '#9CCBDF', low: '#E4F1F0', sun: '#FFFFFF', m1: '#A3C3D8', m2: '#739CBB', m3: '#4A7598', tree: '#2A4A63', snow: '#FFFFFF', shade: '#AEC8E0', night: 0, au: 0, sy: 0.2 },
  { name: 'gün batımı', top: '#3B2B63', mid: '#C4567A', low: '#FFAE6B', sun: '#FFD79A', m1: '#AC5C7E', m2: '#77416E', m3: '#4C2D59', tree: '#2C1C40', snow: '#FFD9C4', shade: '#9C6F98', night: 0.15, au: 0, sy: 0.5 },
  { name: 'gece', top: '#070C24', mid: '#16244C', low: '#34507A', sun: '#EAF0FF', m1: '#283C66', m2: '#1B2B51', m3: '#121E3D', tree: '#0A132B', snow: '#A9BEE4', shade: '#3E5484', night: 1, au: 0, sy: 0.2 },
  { name: 'kutup ışıkları', top: '#06141F', mid: '#0E3A45', low: '#2E6E6A', sun: '#E8FFF4', m1: '#1F4F58', m2: '#153A46', m3: '#0D2834', tree: '#071922', snow: '#B5E3DA', shade: '#3B7078', night: 0.9, au: 1, sy: 0.24 }
];
var CKEYS = ['top', 'mid', 'low', 'sun', 'm1', 'm2', 'm3', 'tree', 'snow', 'shade'];
THEMES.forEach(function (t) { CKEYS.forEach(function (k) { t[k] = hex(t[k]); }); });
function mixC(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
function rgb(c, a) { return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a === undefined ? 1 : a) + ')'; }

DD.games.cig = { start: function () {

/* ================================================================
 *  TARAYICI KATMANI
 * ================================================================ */
var stage = document.getElementById('stage');
var cv = document.createElement('canvas');
cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:none';
stage.appendChild(cv);
var ctx = cv.getContext('2d', { alpha: false });
var W = 1, H = 1, DPR = 1;
function resize() {
  var r = stage.getBoundingClientRect();
  W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
}
resize();
var ro = window.ResizeObserver ? new ResizeObserver(resize) : null; if (ro) ro.observe(stage);
window.addEventListener('resize', resize);

function lsGet(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function lerp(a, b, t) { return a + (b - a) * t; }
function hash(i) {
  var h = Math.imul(i | 0, 0x27d4eb2d) ^ 0x165667b1;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13;
  return ((h >>> 0) % 10000) / 10000;
}
function noise(x) { var i = Math.floor(x), f = x - i; f = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), f); }
var FONT = '"Avenir Next", "Nunito", ui-rounded, system-ui, -apple-system, sans-serif';
function text(str, x, y, size, weight, align, color, spacing) {
  ctx.font = weight + ' ' + size + 'px ' + FONT; ctx.fillStyle = color || '#fff'; ctx.textBaseline = 'alphabetic';
  if (!spacing) { ctx.textAlign = align || 'center'; ctx.fillText(str, x, y); return; }
  ctx.textAlign = 'left';
  var w = 0, i; for (i = 0; i < str.length; i++) w += ctx.measureText(str[i]).width + spacing; w -= spacing;
  var cx = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
  for (i = 0; i < str.length; i++) { ctx.fillText(str[i], cx, y); cx += ctx.measureText(str[i]).width + spacing; }
}
function glowText(str, x, y, size, weight, align, color, spacing) {
  ctx.save(); ctx.shadowColor = 'rgba(8,12,32,0.55)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 1;
  text(str, x, y, size, weight, align, color, spacing); ctx.restore();
}
function circle(x, y, r, col) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = col; ctx.fill(); }
function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

/* yumuşak ışık lekesi: bir kez çizilip damga gibi kullanılır */
var glow = document.createElement('canvas'); glow.width = glow.height = 64;
(function () {
  var c = glow.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,236,180,0.9)'); g.addColorStop(0.35, 'rgba(255,205,120,0.35)'); g.addColorStop(1, 'rgba(255,190,110,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
})();
function lightAt(x, y, r, a) { ctx.globalAlpha = a; ctx.drawImage(glow, x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1; }

/* ---------- ses (uygulama genel ayarı; varsayılan kapalı) ---------- */
var snd = { ctx: null, on: lsGet('dd.snd', '0') === '1' };
function sndInit() {
  if (!snd.on) return;
  if (snd.ctx) { if (snd.ctx.state === 'suspended') snd.ctx.resume(); return; }
  var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  var c = snd.ctx = new AC();
  snd.master = c.createGain(); snd.master.gain.value = 0.85; snd.master.connect(c.destination);
  var len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  function loop(type, f, q) {
    var s = c.createBufferSource(); s.buffer = buf; s.loop = true;
    var fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    var gn = c.createGain(); gn.gain.value = 0; s.connect(fl); fl.connect(gn); gn.connect(snd.master); s.start();
    return { f: fl, g: gn };
  }
  snd.wind = loop('bandpass', 500, 0.6); snd.hiss = loop('highpass', 3200, 0.5); snd.rumble = loop('lowpass', 130, 1.1);
}
function tone(f, dur, type, vol, delay, to, attack) {
  if (!snd.on || !snd.ctx) return;
  var c = snd.ctx, t0 = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0); if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + (attack || 0.012)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(snd.master); o.start(t0); o.stop(t0 + dur + 0.05);
}
var PENT = [0, 2, 4, 7, 9];
function note(n, base) { return base * Math.pow(2, PENT[n % 5] / 12 + Math.floor(n / 5)); }
var sfx = {
  gem: function (n) { var f = note((n - 1) % 10, 587.33); tone(f, 0.4, 'sine', 0.11); tone(f * 2.01, 0.2, 'sine', 0.025); },
  jump: function () { tone(210, 0.16, 'sine', 0.09, 0, 390); },
  land: function (i) { tone(120, 0.18, 'sine', 0.22 * clamp(i / 700, 0.2, 1), 0, 45); },
  trick: function (n) { for (var i = 0; i < 3 + n; i++) tone(note(i, 392), 0.55, 'triangle', 0.07, i * 0.055); },
  crash: function () { tone(150, 0.35, 'square', 0.07, 0, 45); tone(80, 0.4, 'sine', 0.22, 0.02, 40); },
  smash: function () { tone(200, 0.16, 'square', 0.06, 0, 70); },
  pick: function () { [0, 2, 4, 7].forEach(function (s, i) { tone(note(s, 523), 0.5, 'sine', 0.09, i * 0.08); }); },
  chase: function () { tone(55, 1.8, 'sawtooth', 0.1, 0, 75, 0.5); },
  over: function () { tone(392, 0.9, 'sine', 0.09); tone(294, 1.1, 'sine', 0.09, 0.3); tone(196, 1.6, 'sine', 0.09, 0.65); }
};
var padT = 0, padN = 0, CHORDS = [[196, 293.66, 440], [174.61, 261.63, 392], [220, 329.63, 493.88], [146.83, 293.66, 369.99]];
function sndUpdate(dt, speed) {
  if (!snd.ctx || !snd.wind) return;
  var t = snd.ctx.currentTime, live = snd.on && state === 'play';
  snd.wind.g.gain.setTargetAtTime(live ? clamp(speed / 900, 0, 1) * (sim.grounded ? 0.035 : 0.075) : 0, t, 0.1);
  snd.wind.f.frequency.setTargetAtTime(300 + speed, t, 0.15);
  snd.hiss.g.gain.setTargetAtTime(live && sim.grounded ? 0.018 : 0, t, 0.05);
  snd.rumble.g.gain.setTargetAtTime(live && sim.chase ? Math.pow(1 - clamp(sim.gap / GAP_MAX, 0, 1), 1.6) * 0.6 + 0.03 : 0, t, 0.2);
  if (live || (snd.on && state === 'ready')) {          // sakin fon müziği
    padT -= dt;
    if (padT <= 0) {
      padT = 2.4; var ch = CHORDS[(padN >> 1) % CHORDS.length];
      if (padN % 2 === 0) ch.forEach(function (f) { tone(f, 4.6, 'sine', 0.022, 0, 0, 1.2); });
      tone(ch[(Math.random() * 3) | 0] * 2, 1.8, 'triangle', 0.025, 0.3 + Math.random() * 0.6, 0, 0.08); padN++;
    }
  }
}
function vib(ms) { if (snd.on && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} } }

/* ---------- durum ---------- */
var sim = createSim();
var state = 'ready', hold = false, tNow = 0, overT = 0, acc = 0, raf = 0, alive = true, last = performance.now();
var best = parseInt(lsGet('dd.cbest', '0'), 10) || 0, newBest = false;
var runs = parseInt(lsGet('dd.cruns', '0'), 10) || 0;
var cam = { x: 0, y: 0, z: 1, snap: true };
var parts = [], pops = [], rings = [], track = [], scarf = [], flakes = [];
var shake = 0, flash = 0, hitStop = 0, squash = 0, squashV = 0, lift = 0, banner = null, scorePop = 0;
var C = {};
for (var fi = 0; fi < 70; fi++) flakes.push({ x: Math.random(), y: Math.random(), z: 0.35 + Math.random() * 0.65, p: Math.random() * 6 });

/* ---------- görevler ---------- */
var MIS = {
  flips:  { base: 3, step: 2, text: function (n) { return n + ' takla at'; },           get: function () { return sim.flips; } },
  meters: { base: 600, step: 350, text: function (n) { return n + ' metre in'; },       get: function () { return sim.meters(); } },
  gems:   { base: 25, step: 10, text: function (n) { return n + ' ışık topla'; },       get: function () { return sim.gemCount; } },
  voids:  { base: 2, step: 1, text: function (n) { return n + ' uçurum atla'; },        get: function () { return sim.voidsCrossed; } },
  grind:  { base: 30, step: 20, text: function (n) { return 'iplerde ' + n + ' m kay'; }, get: function () { return Math.floor(sim.grind); } },
  trick:  { base: 2, step: 1, max: 3, text: function (n) { return 'tek atlayışta ' + n + ' takla'; }, get: function () { return sim.bestTrick; } },
  smash:  { base: 3, step: 2, text: function (n) { return n + ' engel parçala'; },      get: function () { return sim.smashed; } },
  deer:   { base: 1, step: 1, max: 3, text: function (n) { return n + ' kez geyiğe bin'; }, get: function () { return sim.deers; } },
  perfect:{ base: 4, step: 3, text: function (n) { return n + ' kusursuz iniş yap'; },  get: function () { return sim.perfects; } }
};
var MK = Object.keys(MIS);
var mis = null;
try { mis = JSON.parse(lsGet('dd.cmis', 'null')); } catch (e) {}
if (!mis || !Array.isArray(mis.list) || mis.list.length !== 3 || !mis.list.every(function (m) { return m && MIS[m.k] && m.n > 0; }))
  mis = { done: 0, tier: {}, list: [{ k: 'flips', n: 3 }, { k: 'gems', n: 25 }, { k: 'meters', n: 600 }] };
function saveMis() { lsSet('dd.cmis', JSON.stringify(mis)); }
function rotateMissions() {
  for (var i = 0; i < 3; i++) {
    if (!mis.list[i].ok) continue;
    var old = mis.list[i].k; mis.tier[old] = (mis.tier[old] || 0) + 1;
    var used = mis.list.map(function (m) { return m.k; });
    var freeK = MK.filter(function (k) { return used.indexOf(k) < 0; });
    var k = freeK[mis.done % freeK.length], n = MIS[k].base + MIS[k].step * Math.min(mis.tier[k] || 0, 8);
    mis.list[i] = { k: k, n: MIS[k].max ? Math.min(n, MIS[k].max) : n };
  }
  saveMis();
}
function checkMissions() {
  for (var i = 0; i < 3; i++) {
    var m = mis.list[i];
    if (m.ok || MIS[m.k].get() < m.n) continue;
    m.ok = true; mis.done++; sim.bonus += 150; saveMis();
    banner = { a: 'görev tamam', b: MIS[m.k].text(m.n) + '  +150', t: 0 }; sfx.pick(); vib(20);
  }
}
function level() { return 1 + Math.floor(mis.done / 3); }

function resetRun() {
  rotateMissions(); sim.reset(); hold = false; acc = 0;
  parts.length = pops.length = rings.length = track.length = scarf.length = 0;
  shake = flash = hitStop = squash = squashV = 0; banner = null; newBest = false; cam.snap = true;
}
resetRun();

function startRun() {
  state = 'play'; sim.start(); runs++; lsSet('dd.cruns', String(runs));
}

/* ---------- efektler ---------- */
function puff(x, y, n, vx, vy, spread, size, life, gold) {
  for (var i = 0; i < n; i++) {
    if (parts.length > 420) parts.shift();
    parts.push({ x: x, y: y, vx: vx + (Math.random() - 0.5) * spread, vy: vy + (Math.random() - 0.7) * spread,
      s: size * (0.5 + Math.random()), life: life * (0.6 + Math.random() * 0.6), max: life, gold: gold });
  }
}
function pop(str, sub) { pops.length = 0; pops.push({ a: str, b: sub, t: 0 }); }
function handle() {
  var ev = sim.events;
  for (var i = 0; i < ev.length; i++) {
    var e = ev[i];
    if (e.k === 'jump') { sfx.jump(); puff(e.x, e.y, e.air ? 6 : 14, -60, -40, 200, 3, 0.5); squash = -0.22; squashV = 0; }
    else if (e.k === 'land') {
      squash = clamp(e.impact / 1300, 0.08, 0.42); squashV = 0; sfx.land(e.impact);
      puff(e.x, e.y, 6 + (e.impact / 40 | 0), sim.s * 0.35, -90, 320, 3.4, 0.6);
      if (e.impact > 420) { shake = Math.min(7, e.impact / 110); vib(14); }
      if (e.perfect) { rings.push({ x: e.x, y: e.y - 20, t: 0 }); flash = 0.22; }
    } else if (e.k === 'trick') {
      sfx.trick(e.flips); hitStop = 0.07; flash = 0.35; scorePop = 1; vib(24);
      var name = e.flips >= 3 ? 'üçlü takla' : e.flips === 2 ? 'çifte takla' : 'ters takla';
      pop(e.perfect ? 'kusursuz ' + name : name, '+' + e.pts + (e.combo > 1 ? '   seri ×' + e.combo : ''));
      puff(e.x, e.y - 20, 22, sim.s * 0.5, -120, 420, 3, 0.8, true);
    } else if (e.k === 'gem') { sfx.gem(e.n); puff(e.x, e.y, 6, sim.s * 0.6, 0, 180, 2, 0.4, true); }
    else if (e.k === 'crash') {
      sfx.crash(); shake = 12; vib(60); hitStop = 0.1; puff(e.x, e.y - 15, 40, sim.s * 0.4, -140, 460, 5, 0.9);
      pop(e.why === 'rock' ? 'takıldın!' : 'sert iniş!', sim.chase ? 'çığ yaklaşıyor' : '');
    } else if (e.k === 'smash') { sfx.smash(); shake = 6; puff(e.x, e.y - 14, 24, sim.s * 0.8, -160, 420, 4.5, 0.8); pop('parçaladın', '+30'); }
    else if (e.k === 'pick') {
      sfx.pick(); flash = 0.3; vib(20);
      pop(e.kind === 'deer' ? 'geyik!' : 'kanat!', e.kind === 'deer' ? 'havada bir daha dokun: çift zıpla' : 'basılı tut: yüksel');
    } else if (e.k === 'lostdeer') { if (!e.soft) { sfx.crash(); shake = 9; puff(e.x, e.y - 15, 24, 100, -120, 360, 4, 0.7); } pop(e.soft ? 'geyik ayrıldı' : 'geyik kaçtı', ''); }
    else if (e.k === 'chase') { sfx.chase(); shake = 8; banner = { a: 'ÇIĞ!', b: 'hata yapma, yakalanma', t: 0 }; }
    else if (e.k === 'cleared') { puff(e.x, e.y - 20, 8, sim.vx * 0.7, -40, 200, 2.5, 0.5, true); }
    else if (e.k === 'over') {
      state = 'over'; overT = 0; hold = false; sfx.over(); shake = 10;
      if (e.reason === 'avalanche') puff(e.x, e.y - 20, 90, 300, -160, 600, 8, 1.4);
      var sc = sim.score(); if (sc > best) { best = sc; newBest = sc > 0; lsSet('dd.cbest', String(best)); }
    }
  }
  ev.length = 0;
}

/* ================================================================
 *  ÇİZİM
 * ================================================================ */
function palette() {
  var u = Math.max(0, sim.x) / PHASE, i = Math.floor(u), f = clamp((u - i - 0.7) / 0.3, 0, 1); f = f * f * (3 - 2 * f);
  var A = THEMES[i % THEMES.length], B = THEMES[(i + 1) % THEMES.length];
  CKEYS.forEach(function (k) { C[k] = mixC(A[k], B[k], f); });
  C.night = lerp(A.night, B.night, f); C.au = lerp(A.au, B.au, f); C.sy = lerp(A.sy, B.sy, f);
  C.name = f < 0.5 ? A.name : B.name;
}

function drawSky() {
  var g = ctx.createLinearGradient(0, 0, 0, H * 0.78), i;
  g.addColorStop(0, rgb(C.top)); g.addColorStop(0.55, rgb(C.mid)); g.addColorStop(1, rgb(C.low));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (C.night > 0.05) {
    ctx.fillStyle = '#fff';
    for (i = 0; i < 90; i++) {
      var sx = ((hash(i * 3 + 1) * W - cam.x * 0.008) % W + W) % W, sy = hash(i * 3 + 2) * H * 0.55, r = 0.5 + hash(i * 3 + 3) * 1.1;
      ctx.globalAlpha = C.night * (0.45 + 0.55 * Math.abs(Math.sin(tNow * 0.9 + i)));
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.fill();
    }
    // kayan yıldız
    var cyc = tNow % 7;
    if (cyc < 0.7) {
      var px = W * (0.9 - cyc * 0.8), py = H * (0.08 + cyc * 0.2);
      ctx.globalAlpha = C.night * (1 - cyc / 0.7); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 46, py - 14); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  if (C.au > 0.03) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    var cols = [[70, 255, 170], [80, 190, 255], [180, 120, 255]];
    for (var b = 0; b < 3; b++) {
      var y0 = H * (0.12 + b * 0.075);
      for (var x = -10; x < W + 10; x += 9) {
        var n = noise(x * 0.012 + b * 9 + tNow * 0.22), yy = y0 + Math.sin(x * 0.011 + tNow * 0.45 + b * 2) * 30 + n * 40, hh = 50 + noise(x * 0.04 - tNow * 0.5 + b) * 90;
        var ag = ctx.createLinearGradient(0, yy - hh, 0, yy + 12);
        ag.addColorStop(0, rgb(cols[b], 0)); ag.addColorStop(0.85, rgb(cols[b], 0.17 * C.au * (0.4 + n))); ag.addColorStop(1, rgb(cols[b], 0));
        ctx.fillStyle = ag; ctx.fillRect(x, yy - hh, 9.5, hh + 12);
      }
    }
    ctx.restore();
  }
  var R = Math.min(W, H) * 0.085, ox = W * 0.72, oy = H * C.sy;
  var hg = ctx.createRadialGradient(ox, oy, R * 0.6, ox, oy, R * 5);
  hg.addColorStop(0, rgb(C.sun, 0.42 * (1 - C.night * 0.5))); hg.addColorStop(1, rgb(C.sun, 0));
  ctx.fillStyle = hg; ctx.fillRect(ox - R * 5, oy - R * 5, R * 10, R * 10);
  circle(ox, oy, R * (1 - C.night * 0.3), rgb(C.sun));
  if (C.night > 0.3) {
    ctx.globalAlpha = 0.14 * C.night; var c2 = rgb(C.mid);
    circle(ox - R * 0.2, oy - R * 0.12, R * 0.14, c2); circle(ox + R * 0.2, oy + R * 0.15, R * 0.1, c2); circle(ox, oy + R * 0.35, R * 0.07, c2);
    ctx.globalAlpha = 1;
  }
  // ince uzun bulutlar
  ctx.fillStyle = rgb(C.sun, 0.13);
  for (i = 0; i < 5; i++) {
    var cw = 110 + hash(i + 40) * 170, per = W + cw * 2, cx = ((hash(i + 50) * per - tNow * (3 + i) - cam.x * 0.01) % per + per) % per - cw, cy = H * (0.1 + hash(i + 60) * 0.32);
    rrect(cx, cy, cw, 7, 3.5); ctx.fill(); rrect(cx + cw * 0.2, cy + 6, cw * 0.55, 6, 3); ctx.fill();
  }
}

/* sivri dağ katmanı: tepeler hücrelere bağlı, ışık sağdan */
function range(par, baseY, hMin, hMax, cell, col, seed, capA) {
  var off = cam.x * par * cam.z, i0 = Math.floor(off / cell) - 2, i1 = Math.floor((off + W) / cell) + 2, i;
  var pts = [];
  for (i = i0; i <= i1; i++) {
    var px = i * cell + hash(i * 5 + seed) * cell * 0.45 - off, ph = lerp(hMin, hMax, hash(i * 7 + seed));
    pts.push({ x: px, y: baseY - ph, h: ph, i: i });
    pts.push({ x: px + cell * (0.45 + hash(i * 9 + seed) * 0.15), y: baseY - ph * (0.15 + hash(i * 11 + seed) * 0.3), h: 0, i: i });
  }
  ctx.beginPath(); ctx.moveTo(pts[0].x, H);
  for (i = 0; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.lineTo(pts[pts.length - 1].x, H); ctx.closePath(); ctx.fillStyle = rgb(col); ctx.fill();
  for (i = 1; i < pts.length - 1; i += 1) {
    var p = pts[i]; if (!p.h) continue;
    var a = pts[i - 1], b = pts[i + 1];
    // gölgeli yamaç
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(a.x, a.y); ctx.lineTo(p.x - (p.x - a.x) * 0.15, baseY + 40); ctx.lineTo(p.x + 4, p.y + p.h * 0.5); ctx.closePath();
    ctx.fillStyle = 'rgba(10,12,40,0.13)'; ctx.fill();
    if (capA > 0) {                                    // karlı zirve
      var t = 0.3, lx = p.x + (a.x - p.x) * t, ly = p.y + (a.y - p.y) * t, rx = p.x + (b.x - p.x) * t, ry = p.y + (b.y - p.y) * t;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(rx, ry);
      ctx.lineTo(lerp(rx, lx, 0.25), lerp(ry, ly, 0.25) - 7); ctx.lineTo(lerp(rx, lx, 0.45), lerp(ry, ly, 0.45) + 9);
      ctx.lineTo(lerp(rx, lx, 0.7), lerp(ry, ly, 0.7) - 5); ctx.lineTo(lx, ly); ctx.closePath();
      ctx.fillStyle = rgb(mixC(C.snow, col, 0.25), capA); ctx.fill();
    }
  }
}
function mist(y, h, a) {
  var g = ctx.createLinearGradient(0, y - h, 0, y + h);
  g.addColorStop(0, rgb(C.low, 0)); g.addColorStop(0.5, rgb(C.low, a)); g.addColorStop(1, rgb(C.low, 0));
  ctx.fillStyle = g; ctx.fillRect(0, y - h, W, h * 2);
}
function pinePath(x, y, h) {
  var w = h * 0.3;
  ctx.moveTo(x, y - h);
  ctx.lineTo(x + w * 0.45, y - h * 0.66); ctx.lineTo(x + w * 0.22, y - h * 0.67);
  ctx.lineTo(x + w * 0.75, y - h * 0.38); ctx.lineTo(x + w * 0.4, y - h * 0.4);
  ctx.lineTo(x + w, y - h * 0.08); ctx.lineTo(x + w * 0.1, y - h * 0.1); ctx.lineTo(x + w * 0.1, y);
  ctx.lineTo(x - w * 0.1, y); ctx.lineTo(x - w * 0.1, y - h * 0.1); ctx.lineTo(x - w, y - h * 0.08);
  ctx.lineTo(x - w * 0.4, y - h * 0.4); ctx.lineTo(x - w * 0.75, y - h * 0.38);
  ctx.lineTo(x - w * 0.22, y - h * 0.67); ctx.lineTo(x - w * 0.45, y - h * 0.66); ctx.closePath();
}
function forest(par, baseY, col, size, seed, cabins) {
  var off = cam.x * par * cam.z, cell = size * 0.42, i, x;
  function hill(sx) { return baseY + (noise((sx + off) / 210 + seed) - 0.5) * size * 1.6 + (sx - W / 2) * 0.09; }
  ctx.fillStyle = rgb(col); ctx.beginPath(); ctx.moveTo(-20, H);
  for (x = -20; x <= W + 20; x += 16) ctx.lineTo(x, hill(x));
  ctx.lineTo(W + 20, H); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  var windows = [];
  for (i = Math.floor(off / cell) - 2; i <= (off + W) / cell + 2; i++) {
    var sx = i * cell - off + hash(i + seed) * cell * 0.7;
    if (cabins && ((i % 37) + 37) % 37 === 5) { windows.push(sx); continue; }
    if (cabins && (((i - 1) % 37) + 37) % 37 === 5) continue;
    if (noise(i * 0.19 + seed) < 0.42) continue;
    pinePath(sx, hill(sx) + 4, size * (0.45 + hash(i * 3 + seed) * 0.75));
  }
  ctx.fill();
  for (i = 0; i < windows.length; i++) {           // dağ evi
    var wx = windows[i], wy = hill(wx) + 3, s = size / 44;
    ctx.fillStyle = rgb(col); ctx.fillRect(wx - 15 * s, wy - 17 * s, 30 * s, 20 * s); ctx.fillRect(wx + 6 * s, wy - 30 * s, 4 * s, 10 * s);
    ctx.beginPath(); ctx.moveTo(wx - 20 * s, wy - 15 * s); ctx.lineTo(wx, wy - 31 * s); ctx.lineTo(wx + 20 * s, wy - 15 * s); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = rgb(C.snow, 0.75); ctx.lineWidth = 2.6 * s; ctx.beginPath(); ctx.moveTo(wx - 19 * s, wy - 16 * s); ctx.lineTo(wx, wy - 31 * s); ctx.lineTo(wx + 19 * s, wy - 16 * s); ctx.stroke();
    lightAt(wx, wy - 7 * s, 20 * s, 0.35 + C.night * 0.55);
    ctx.fillStyle = '#FFD58A'; ctx.fillRect(wx - 9 * s, wy - 10 * s, 6 * s, 6 * s); ctx.fillRect(wx + 3 * s, wy - 10 * s, 6 * s, 6 * s);
  }
}
function drawBackdrop() {
  var u = H / 800, ly = lift;
  range(0.035, H * 0.55 + ly * 0.25, 130 * u, 270 * u, Math.max(180, W * 0.46), mixC(C.m1, C.low, 0.2), 11, 0.85);
  mist(H * 0.54 + ly * 0.3, 70 * u, 0.5);
  range(0.08, H * 0.64 + ly * 0.45, 90 * u, 200 * u, Math.max(140, W * 0.34), C.m2, 57, 0.55);
  mist(H * 0.63 + ly * 0.5, 55 * u, 0.42);
  forest(0.17, H * 0.68 + ly * 0.65, C.m3, 46 * u, 3, true);
  mist(H * 0.73 + ly * 0.7, 50 * u, 0.3);
  forest(0.32, H * 0.76 + ly * 0.85, mixC(C.m3, C.tree, 0.65), 74 * u, 91, false);
}

/* ---------- dünya ---------- */
function drawWorld(bx, by) {
  var z = cam.z, vw = W / z, i, k;
  var x0 = Math.floor((cam.x - 40) / 12) * 12, x1 = cam.x + vw + 40;
  ctx.save(); ctx.scale(z, z); ctx.translate(-cam.x, -cam.y);
  var bottom = cam.y + H / z + 40;

  // zemindeki çamlar (oyuncunun arkasında)
  var cell = 330;
  for (i = Math.floor((x0 - 200) / cell); i <= Math.floor((x1 + 200) / cell); i++) {
    if (hash(i * 13 + 2) < 0.45) continue;
    var tx = i * cell + hash(i * 13 + 3) * 200;
    if (sim.voidAt(tx - 60) || sim.voidAt(tx + 60) || sim.voidAt(tx)) continue;
    var n = 1 + (hash(i + 77) * 3 | 0);
    ctx.fillStyle = rgb(mixC(C.tree, C.low, 0.12), 0.92); ctx.beginPath();
    for (k = 0; k < n; k++) { var px = tx + k * 34 - 20; pinePath(px, sim.gy(px) + 12, 70 + hash(i * 5 + k) * 90); }
    ctx.fill();
  }

  // kar zemini (uçurumlarda kesilir)
  var pieces = [], cur = x0;
  for (i = 0; i < sim.voids.length; i++) {
    var v = sim.voids[i]; if (v.b < x0 || v.a > x1) continue;
    pieces.push([cur, v.a]); cur = v.b;
    var ay = sim.gy(v.a), byy = sim.gy(v.b), cg = ctx.createLinearGradient(0, ay, 0, ay + 320);
    cg.addColorStop(0, rgb(mixC(C.shade, C.tree, 0.45))); cg.addColorStop(0.3, rgb(mixC(C.tree, [8, 8, 26], 0.45))); cg.addColorStop(1, rgb([8, 8, 24]));
    ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(v.a - 2, ay + 8); ctx.lineTo(v.b + 2, byy + 8); ctx.lineTo(v.b + 2, bottom); ctx.lineTo(v.a - 2, bottom); ctx.closePath(); ctx.fill();
    ctx.fillStyle = rgb(C.shade, 0.55);                  // kırık buz duvarları
    [[v.a, ay, 1], [v.b, byy, -1]].forEach(function (e) {
      ctx.beginPath(); ctx.moveTo(e[0], e[1] + 14);
      for (var q = 1; q <= 9; q++) ctx.lineTo(e[0] + e[2] * (4 + hash((e[0] | 0) + q) * 20), e[1] + 14 + q * 34);
      ctx.lineTo(e[0], bottom); ctx.closePath(); ctx.fill();
    });
  }
  pieces.push([cur, x1]);
  var lips = sim.voids.filter(function (v) { return v.b > x0 && v.a < x1; });
  var midY = sim.gy(cam.x + vw / 2);
  var sg = ctx.createLinearGradient(0, midY - 60, 0, midY + 420);
  sg.addColorStop(0, rgb(C.snow)); sg.addColorStop(0.35, rgb(mixC(C.snow, C.shade, 0.55))); sg.addColorStop(1, rgb(mixC(C.shade, C.tree, 0.55)));
  for (i = 0; i < pieces.length; i++) {
    var a = pieces[i][0], b = pieces[i][1]; if (b <= a) continue;
    var xs = [], x; for (x = a; x < b; x += 12) xs.push(x); xs.push(b);
    ctx.fillStyle = sg; ctx.beginPath(); ctx.moveTo(a, bottom);
    for (k = 0; k < xs.length; k++) ctx.lineTo(xs[k], sim.gy(xs[k]));
    ctx.lineTo(b, bottom); ctx.closePath(); ctx.fill();
    // gölge kıvrımı ve parlak sırt
    ctx.fillStyle = rgb(C.shade, 0.3); ctx.beginPath();
    for (k = 0; k < xs.length; k++) ctx.lineTo(xs[k], sim.gy(xs[k]) + 62 + noise(xs[k] / 190) * 60);
    for (k = xs.length - 1; k >= 0; k--) ctx.lineTo(xs[k], sim.gy(xs[k]) + 100 + noise(xs[k] / 190) * 60 + noise(xs[k] / 130 + 9) * 60);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 - C.night * 0.45) + ')'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.beginPath();
    for (k = 0; k < xs.length; k++) ctx.lineTo(xs[k], sim.gy(xs[k]) + 1);
    ctx.stroke();
  }
  // uçurum dudakları: kar saçağı ve buz sarkıtları
  lips.forEach(function (v) {
    [[v.a, -1], [v.b, 1]].forEach(function (e) {
      var ex = e[0], d = e[1], ey = sim.gy(ex), k;
      ctx.fillStyle = rgb(C.snow); ctx.beginPath(); ctx.moveTo(ex + d * 26, sim.gy(ex + d * 26));
      ctx.quadraticCurveTo(ex - d * 7, ey - 1, ex - d * 3, ey + 13); ctx.quadraticCurveTo(ex + d * 2, ey + 30, ex + d * 24, ey + 30); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(215,240,255,0.85)'; ctx.beginPath();
      for (k = 0; k < 4; k++) { var ix = ex + d * (3 + k * 7), len = 12 + hash((ex | 0) + k) * 24; ctx.moveTo(ix - 3, ey + 22); ctx.lineTo(ix, ey + 22 + len); ctx.lineTo(ix + 3, ey + 22); }
      ctx.fill();
    });
  });
  // kar pırıltısı
  ctx.fillStyle = '#fff';
  for (i = Math.floor(x0 / 46); i <= x1 / 46; i++) {
    var gx = i * 46 + hash(i) * 40; if (sim.voidAt(gx)) continue;
    var tw = Math.sin(tNow * 3 + i * 2.3); if (tw < 0.55) continue;
    ctx.globalAlpha = (tw - 0.55) * 1.6; ctx.fillRect(gx, sim.gy(gx) + 8 + hash(i + 4) * 46, 2.4, 2.4);
  }
  ctx.globalAlpha = 1;

  // tahta izi
  ctx.strokeStyle = rgb(C.shade, 0.85); ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.beginPath();
  var pen = false;
  for (i = 0; i < track.length; i++) {
    var t = track[i]; if (!t) { pen = false; continue; }
    if (pen) ctx.lineTo(t.x, t.y + 3); else ctx.moveTo(t.x, t.y + 3);
    pen = true;
  }
  ctx.stroke();

  drawRopes(x0, x1); drawRocks(x0, x1); drawPicks(x0, x1); drawGems(x0, x1);
  if (sim.wing <= 0 && !sim.falling && state !== 'ready') {
    var h = sim.gy(bx) - by;
    if (h > 6 && h < 320 && !sim.voidAt(bx)) {
      ctx.save(); ctx.translate(bx, sim.gy(bx) + 3); ctx.rotate(Math.atan(sim.slope(bx)));
      ctx.fillStyle = 'rgba(20,24,60,' + (0.28 * (1 - h / 320)) + ')'; ctx.beginPath(); ctx.ellipse(0, 0, 30 * (1 - h / 700), 5, 0, 0, TAU); ctx.fill(); ctx.restore();
    }
  }
  ctx.restore();
}
function drawRopes(x0, x1) {
  var FLAG = ['#E9604F', '#F6C453', '#5FBFA6', '#6E8FE0', '#F4EFE6'];
  for (var i = 0; i < sim.ropes.length; i++) {
    var r = sim.ropes[i]; if (r.x1 < x0 - 60 || r.x0 > x1 + 60) continue;
    ctx.strokeStyle = rgb(C.tree); ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath();
    ctx.moveTo(r.x0, r.y0 - 8); ctx.lineTo(r.x0, sim.gy(r.x0) + 8); ctx.moveTo(r.x1, r.y1 - 8); ctx.lineTo(r.x1, sim.gy(r.x1) + 8); ctx.stroke();
    ctx.lineWidth = 2.4; ctx.beginPath();
    for (var x = r.x0; x < r.x1; x += 16) ctx.lineTo(x, sim.ropeY(r, x));
    ctx.lineTo(r.x1, r.y1); ctx.stroke();
    var k = 0;
    for (x = r.x0 + 22; x < r.x1 - 14; x += 27, k++) {
      var y = sim.ropeY(r, x), sw = Math.sin(tNow * 5 + k * 0.9) * 4 - 3;
      ctx.fillStyle = FLAG[k % 5]; ctx.beginPath(); ctx.moveTo(x - 7, y + 1); ctx.lineTo(x + 7, y + 2); ctx.lineTo(x + sw, y + 17); ctx.closePath(); ctx.fill();
    }
    circle(r.x0, r.y0 - 10, 5, '#FFD58A'); lightAt(r.x0, r.y0 - 10, 30, 0.5 + C.night * 0.4);
  }
}
function drawRocks(x0, x1) {
  for (var i = 0; i < sim.rocks.length; i++) {
    var o = sim.rocks[i]; if (o.hit || o.x < x0 - 60 || o.x > x1 + 60) continue;
    ctx.save(); ctx.translate(o.x, sim.gy(o.x) + 4); ctx.rotate(Math.atan(sim.slope(o.x))); ctx.scale(o.s, o.s);
    var dark = rgb(mixC(C.tree, [40, 30, 45], 0.45)), lit = rgb(mixC(C.m2, C.tree, 0.35));
    if (o.kind === 'rock') {
      ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(-31, 3); ctx.lineTo(-22, -20); ctx.lineTo(-6, -35); ctx.lineTo(9, -27); ctx.lineTo(18, -31); ctx.lineTo(31, 3); ctx.closePath(); ctx.fill();
      ctx.fillStyle = lit; ctx.beginPath(); ctx.moveTo(-6, -35); ctx.lineTo(9, -27); ctx.lineTo(18, -31); ctx.lineTo(31, 3); ctx.lineTo(8, 3); ctx.closePath(); ctx.fill();
      ctx.fillStyle = rgb(C.snow); ctx.beginPath(); ctx.moveTo(-18, -23); ctx.lineTo(-6, -36); ctx.lineTo(9, -27); ctx.lineTo(18, -32); ctx.lineTo(23, -19); ctx.lineTo(14, -23); ctx.lineTo(7, -17); ctx.lineTo(-3, -26); ctx.lineTo(-10, -20); ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(-20, 3); ctx.quadraticCurveTo(-12, -4, -13, -28); ctx.lineTo(13, -28); ctx.quadraticCurveTo(12, -4, 21, 3); ctx.closePath(); ctx.fill();
      ctx.fillRect(10, -20, 14, 5);
      ctx.fillStyle = rgb(C.snow); rrect(-16, -36, 32, 11, 5.5); ctx.fill(); rrect(13, -24, 14, 5, 2.5); ctx.fill();
      ctx.strokeStyle = lit; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-5, -22); ctx.lineTo(-6, -4); ctx.moveTo(5, -18); ctx.lineTo(6, -2); ctx.stroke();
    }
    ctx.restore();
  }
}
function deerShape(run, col) {                        // orijin = ayakların altı
  var s = Math.sin(run), c = Math.cos(run);
  ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineWidth = 4.5; ctx.beginPath();
  [[-17, s], [-11, -c], [13, c], [19, -s]].forEach(function (l) { ctx.moveTo(l[0], -26); ctx.quadraticCurveTo(l[0] + l[1] * 9, -14, l[0] + l[1] * 13, -1 - Math.max(0, l[1]) * 5); });
  ctx.stroke();
  ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(1, -32, 25, 12, -0.06, 0, TAU); ctx.fill();
  ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(18, -36); ctx.lineTo(29, -53); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(35, -55, 10, 6, 0.3, 0, TAU); ctx.fill();
  ctx.lineWidth = 2.6; ctx.beginPath();
  ctx.moveTo(28, -59); ctx.quadraticCurveTo(18, -68, 20, -81); ctx.moveTo(23, -67); ctx.lineTo(13, -73); ctx.moveTo(20, -74); ctx.lineTo(27, -82);
  ctx.moveTo(32, -60); ctx.quadraticCurveTo(34, -72, 43, -78); ctx.moveTo(34, -68); ctx.lineTo(29, -77); ctx.stroke();
  circle(-24, -36, 5, '#F4EFE6'); circle(37, -57, 1.5, '#FFE9B8'); circle(44, -52, 2, '#1B1430');
}
function drawPicks(x0, x1) {
  for (var i = 0; i < sim.picks.length; i++) {
    var p = sim.picks[i]; if (p.got || p.x < x0 - 80 || p.x > x1 + 80) continue;
    var y = sim.gy(p.x);
    if (p.kind === 'deer') {
      lightAt(p.x, y - 38, 72, 0.6 + 0.2 * Math.sin(tNow * 4));
      ctx.save(); ctx.translate(p.x, y + 2); ctx.rotate(Math.atan(sim.slope(p.x))); deerShape(tNow * 2, '#5B3B3C'); ctx.restore();
    } else {
      var yy = y - 62 + Math.sin(tNow * 3) * 7;
      lightAt(p.x, yy, 60, 0.7);
      wingShape(p.x, yy, 0.75);
    }
  }
}
function wingShape(x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = '#E9604F'; ctx.beginPath(); ctx.moveTo(-44, 6); ctx.quadraticCurveTo(0, -34, 46, 2); ctx.quadraticCurveTo(22, -6, 14, 5); ctx.quadraticCurveTo(0, -9, -14, 5); ctx.quadraticCurveTo(-26, -5, -44, 6); ctx.fill();
  ctx.fillStyle = '#F6C453'; ctx.beginPath(); ctx.moveTo(-14, 5); ctx.quadraticCurveTo(-4, -20, 2, -16); ctx.quadraticCurveTo(12, -18, 14, 5); ctx.quadraticCurveTo(0, -9, -14, 5); ctx.fill();
  ctx.restore();
}
function drawGems(x0, x1) {
  for (var i = 0; i < sim.gems.length; i++) {
    var g = sim.gems[i]; if (g.got || g.x < x0 || g.x > x1) continue;
    var y = g.y + Math.sin(tNow * 3 + g.x * 0.02) * 3, p = 1 + Math.sin(tNow * 5 + g.x * 0.05) * 0.14;
    lightAt(g.x, y, 22 * p, 0.85);
    ctx.fillStyle = '#FFF4D0'; ctx.beginPath(); ctx.moveTo(g.x, y - 8 * p); ctx.quadraticCurveTo(g.x, y, g.x + 6 * p, y); ctx.quadraticCurveTo(g.x, y, g.x, y + 8 * p); ctx.quadraticCurveTo(g.x, y, g.x - 6 * p, y); ctx.quadraticCurveTo(g.x, y, g.x, y - 8 * p); ctx.fill();
    circle(g.x, y, 3 * p, '#FFE3A0');
  }
}

/* ---------- kayakçı ---------- */
var SCARF = ['#E9604F', '#E9604F', '#F6C453', '#5FBFA6', '#9A7BE0'];
function updateScarf(x, y, ang, dt) {
  var riding = sim.deer > 0 && sim.wing <= 0;
  var lx = 0, ly = riding ? -76 : -40;
  var ax = x + lx * Math.cos(ang) - ly * Math.sin(ang), ay = y + lx * Math.sin(ang) + ly * Math.cos(ang);
  var n = 9 + Math.min(10, sim.combo * 3), seg = 6.2;
  while (scarf.length < n) { var l = scarf[scarf.length - 1]; scarf.push(l ? { x: l.x - seg, y: l.y } : { x: ax, y: ay }); }
  if (scarf.length > n) scarf.length = n;
  if (dt <= 0) return;
  var speed = state === 'play' ? (sim.grounded || sim.rope ? sim.s : sim.vx) : 160;
  scarf[0].x = ax; scarf[0].y = ay;
  for (var i = 1; i < scarf.length; i++) {
    var p = scarf[i], q = scarf[i - 1];
    var tx = q.x - seg * clamp(speed / 420, 0.3, 1), ty = q.y + Math.sin(tNow * 13 - i * 0.75) * 2.6 + clamp(1 - speed / 500, 0, 1) * 5;
    var k = 1 - Math.exp(-dt * 26);
    p.x += (tx - p.x) * k + (state === 'play' ? speed * dt * (1 - k) * 0.9 : 0); p.y += (ty - p.y) * k;
    var dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1;
    if (d > seg) { p.x = q.x + dx / d * seg; p.y = q.y + dy / d * seg; }
  }
}
function drawScarf() {
  ctx.lineCap = 'round';
  var col = SCARF[Math.min(SCARF.length - 1, Math.floor((level() - 1) % SCARF.length))];
  for (var i = scarf.length - 1; i > 0; i--) {
    ctx.strokeStyle = sim.boost > 0 ? (i % 2 ? '#FFD58A' : col) : col; ctx.lineWidth = 6.5 - i / scarf.length * 3.5;
    ctx.beginPath(); ctx.moveTo(scarf[i].x, scarf[i].y); ctx.lineTo(scarf[i - 1].x, scarf[i - 1].y); ctx.stroke();
  }
}
function limb(pts, w, col) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (var i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.stroke(); }
function drawRider(x, y, ang) {
  var riding = sim.deer > 0 && sim.wing <= 0;
  var spinning = !sim.grounded && !sim.rope && sim.w < -2;
  var cr = clamp(squash + (spinning ? 0.45 : 0) + (sim.grounded && sim.boost > 0 ? 0.18 : 0), -0.25, 0.5);
  var night = '#1B1430', jacket = '#E9604F';
  if (sim.safe > 0 && sim.stun > 0 && Math.floor(tNow * 14) % 2) ctx.globalAlpha = 0.45;
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  if (sim.wing > 0) {
    limb([-8, -46, -20, -84], 1.4, night); limb([8, -46, 20, -84], 1.4, night);
    wingShape(0, -92, 1.25);
  }
  var base = 0;
  if (riding) { deerShape(sim.grounded ? tNow * 17 : 1.2, '#5B3B3C'); base = -40; }
  else {
    ctx.fillStyle = sim.boost > 0 ? '#FFD58A' : night;                         // tahta
    ctx.beginPath(); ctx.moveTo(-27, -7); ctx.quadraticCurveTo(-23, 0.5, -14, 0.5); ctx.lineTo(18, 0.5); ctx.quadraticCurveTo(28, 0, 31, -9); ctx.quadraticCurveTo(25, -4, 17, -4.5); ctx.lineTo(-15, -4.5); ctx.quadraticCurveTo(-21, -4, -27, -7); ctx.fill();
  }
  var hip = base - 21 + cr * 13;
  limb([-10, base - 4, -12, (base - 4 + hip) / 2 - 1, -3, hip], 6.5, night);
  limb([11, base - 4, 13 + cr * 7, (base - 4 + hip) / 2, 1, hip], 6.5, '#2B2147');
  var sx = 3 + cr * 9, sy = hip - 17 + cr * 6;
  limb([-1, hip, sx, sy], 12.5, jacket);
  limb([-1, hip - 2, sx - 2, sy + 2], 4, '#C4463F');
  var hx = sx + 2 + cr * 2, hy = sy - 11 + cr * 2;
  circle(hx, hy, 7, '#F2C4A4');
  ctx.fillStyle = '#2E6F8E'; ctx.beginPath(); ctx.arc(hx, hy - 1, 7.8, Math.PI * 0.93, Math.PI * 2.05); ctx.closePath(); ctx.fill();
  circle(hx - 5, hy - 9, 3.4, '#F4EFE6');
  limb([hx - 2, hy - 1.5, hx + 6.5, hy - 1], 3.2, night);                         // kar gözlüğü
  var armUp = sim.grounded ? 0 : 1;
  if (sim.wing > 0) { limb([sx, sy + 1, -8, sy - 8], 5, jacket); limb([sx, sy + 1, 10, sy - 9], 5, jacket); }
  else if (spinning) limb([sx, sy + 2, sx + 9, sy + 9, 9, hip + 4], 5, jacket);
  else limb([sx, sy + 2, sx + 9, sy + 8 - armUp * 9, sx + 18, sy + 7 - armUp * 15], 5, jacket);
  ctx.restore(); ctx.globalAlpha = 1;
}

/* ---------- çığ ---------- */
function drawAvalanche(bx) {
  if (!sim.chase || state === 'ready') return;
  var z = cam.z, front = bx - sim.gap - 40;
  var skierSX = (bx - cam.x) * z;
  var sx = (front - cam.x) * z;
  var near = 1 - clamp(sim.gap / GAP_MAX, 0, 1);
  // mesafe ekrana sıkıştırılır: uzakta sol kenardan görünür, yaklaştıkça kayakçıya uzanır
  var far = clamp(sim.gap / GAP_MAX, 0, 1);
  var shownFront = lerp(skierSX + 4, 22, Math.pow(far, 0.6));
  if (state === 'over' && sim.reason === 'avalanche') shownFront = lerp(shownFront, W * 1.5, clamp(overT * 1.4, 0, 1));
  var gyS = (sim.gy(bx - Math.min(sim.gap, 300)) - cam.y) * z;
  var top = gyS - (130 + near * 130) * z;
  var layers = [[mixC(C.shade, C.tree, 0.15), 30, -46, 1.6], [mixC(C.snow, C.shade, 0.5), 8, -10, 2.4], [C.snow, -18, 34, 3.2]];
  for (var l = 0; l < 3; l++) {
    var L = layers[l], f = shownFront + L[1] * z, ty = top + L[2] * z;
    ctx.fillStyle = rgb(L[0]); ctx.beginPath();
    ctx.rect(-20, ty + 60 * z, Math.max(0, f - 60 * z + 20), H);
    for (var i = 0; i < 15; i++) {
      var u = i / 14, ph = tNow * L[3] + i * 1.7 + l * 3;
      var cy = ty + 30 * z + u * u * (H - top) + Math.sin(ph) * 14 * z;
      var cx = f - 58 * z - (1 - Math.sin(Math.min(1, u * 1.8) * Math.PI / 2)) * 70 * z + Math.cos(ph * 1.3) * 16 * z;
      var r = (46 + hash(i + l * 20) * 34 + Math.sin(ph * 0.8) * 8) * z;
      ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, TAU);
    }
    for (var tx = f - 130 * z, k = 0; tx > -60; tx -= 55 * z, k++) {     // kabarık üst kenar
      var tr = (50 + hash(k + l * 9) * 30 + Math.sin(tNow * L[3] + k) * 8) * z, yy = ty + 62 * z + Math.sin(tNow * 2 + k * 2) * 12 * z;
      ctx.moveTo(tx + tr, yy); ctx.arc(tx, yy, tr, 0, TAU);
    }
    ctx.fill();
  }
  if (state === 'play' && Math.random() < 0.6)
    parts.push({ x: cam.x + shownFront / z - 20, y: cam.y + (top + Math.random() * 220 * z) / z, vx: sim.s * 1.15, vy: -60 - Math.random() * 90, s: 5 + Math.random() * 7, life: 0.55, max: 0.55 });
}

/* ---------- ön katman: parçacık, kar, hız çizgileri ---------- */
function drawParts() {
  var z = cam.z, i;
  for (i = 0; i < parts.length; i++) {
    var p = parts[i], a = clamp(p.life / p.max, 0, 1), x = (p.x - cam.x) * z, y = (p.y - cam.y) * z;
    if (p.gold) lightAt(x, y, p.s * 4 * z, a);
    ctx.globalAlpha = a * 0.9; circle(x, y, p.s * z * (0.6 + (1 - a) * 0.6), p.gold ? '#FFE6A8' : rgb(C.snow));
  }
  ctx.globalAlpha = 1;
  for (i = 0; i < rings.length; i++) {
    var r = rings[i], t = r.t / 0.5;
    ctx.globalAlpha = 1 - t; ctx.strokeStyle = '#FFF4D0'; ctx.lineWidth = 3 * (1 - t) + 0.5;
    ctx.beginPath(); ctx.ellipse((r.x - cam.x) * z, (r.y - cam.y) * z, (20 + t * 90) * z, (12 + t * 50) * z, 0, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
  }
}
function drawWeather(dt, speed) {
  var storm = 0.5 - 0.5 * Math.cos(Math.max(0, sim.x) / 9000);
  ctx.fillStyle = '#fff';
  var n = 26 + (storm * 44 | 0);
  for (var i = 0; i < n; i++) {
    var f = flakes[i];
    f.x -= (18 + speed * 0.2) * f.z * dt / W; f.y += (28 + 40 * storm) * f.z * dt / H;
    f.x -= Math.floor(f.x); f.y -= Math.floor(f.y);
    ctx.globalAlpha = 0.25 + f.z * 0.55;
    ctx.beginPath(); ctx.arc(f.x * W + Math.sin(tNow + f.p) * 8, f.y * H, f.z * f.z * 2.8, 0, TAU); ctx.fill();
  }
  if (sim.boost > 0 && state === 'play') {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.6; ctx.beginPath();
    for (i = 0; i < 9; i++) {
      var y = hash(i * 31 + 3) * H, x = W - ((tNow * (1100 + i * 90) + hash(i * 31) * W * 2) % (W * 1.5));
      ctx.moveTo(x, y); ctx.lineTo(x + 60 + hash(i) * 60, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
/* yaklaşan tehlike işareti (ekrana girmeden önce) */
function drawWarnings() {
  if (state !== 'play') return;
  var z = cam.z, edge = cam.x + W / z, i, list = [];
  sim.voids.forEach(function (v) { if (v.a > edge && v.a - edge < 520) list.push({ x: v.a, t: 'uçurum' }); });
  sim.rocks.forEach(function (o) { if (!o.hit && o.x > edge && o.x - edge < 320) list.push({ x: o.x, t: '' }); });
  for (i = 0; i < list.length && i < 2; i++) {
    var y = clamp((sim.gy(list[i].x) - cam.y) * z - 46, H * 0.25, H * 0.82), x = W - 24;
    ctx.globalAlpha = 0.65 + 0.35 * Math.sin(tNow * 14);
    ctx.fillStyle = list[i].t ? '#E9604F' : 'rgba(27,20,48,0.75)'; circle(x, y, 13, ctx.fillStyle);
    text('!', x, y + 6, 17, '700', 'center', '#fff');
    if (list[i].t) glowText(list[i].t, W - 8, y + 30, 12, '700', 'right', '#fff', 1);
    ctx.globalAlpha = 1;
  }
}

/* ---------- arayüz ---------- */
var pauseB = { x: 0, y: 0 }, resumeB = { x: 0, y: 0, w: 0, h: 56 }, sndB = { x: 0, y: 0 }, homeB = { x: 0, y: 0 };
var resumeT = 0, pauseA = 0;
function hit(px, py, b) { var dx = px - b.x, dy = py - b.y; return dx * dx + dy * dy < 34 * 34; }
function roundBtn(b, x, y, kind) {
  b.x = x; b.y = y;
  circle(x, y, 21, 'rgba(20,18,46,0.38)');
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, 21, 0, TAU); ctx.stroke();
  ctx.fillStyle = ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
  if (kind === 'pause') { ctx.fillRect(x - 5.5, y - 7, 3.5, 14); ctx.fillRect(x + 2, y - 7, 3.5, 14); }
  else if (kind === 'home') { ctx.moveTo(x - 9, y); ctx.lineTo(x, y - 8); ctx.lineTo(x + 9, y); ctx.moveTo(x - 6, y - 1); ctx.lineTo(x - 6, y + 8); ctx.lineTo(x + 6, y + 8); ctx.lineTo(x + 6, y - 1); ctx.stroke(); }
  else {
    ctx.moveTo(x - 9, y - 3); ctx.lineTo(x - 4, y - 3); ctx.lineTo(x + 1, y - 8); ctx.lineTo(x + 1, y + 8); ctx.lineTo(x - 4, y + 3); ctx.lineTo(x - 9, y + 3); ctx.closePath(); ctx.fill(); ctx.beginPath();
    if (snd.on) ctx.arc(x + 1, y, 8, -0.8, 0.8); else { ctx.moveTo(x + 5, y - 4); ctx.lineTo(x + 11, y + 4); ctx.moveTo(x + 11, y - 4); ctx.lineTo(x + 5, y + 4); }
    ctx.stroke();
  }
}
function margins() { var land = W > H; return { x: land ? 56 : 24, y: land ? 24 : 62 }; }
function drawHUD() {
  var m = margins(), land = W > H;
  if (state === 'play' || state === 'pause') {
    glowText(String(sim.score()), m.x, m.y + 34, 38 * (1 + 0.14 * scorePop), '300', 'left');
    glowText(sim.meters() + ' m', m.x, m.y + 56, 13, '600', 'left', 'rgba(255,255,255,0.85)', 2);
    lightAt(m.x + 5, m.y + 73, 11, 1); circle(m.x + 5, m.y + 73, 3, '#FFE3A0');
    glowText(String(sim.gemCount), m.x + 17, m.y + 78, 14, '600', 'left');
    var y = m.y + 98;
    [['geyik', sim.deer, DEER_TIME, '#F6C453'], ['kanat', sim.wing, WING_TIME, '#E9604F'], ['hız', sim.boost, 4, '#FFF4D0']].forEach(function (b) {
      if (!(b[1] > 0)) return;
      glowText(b[0], m.x, y + 4, 11, '700', 'left', '#fff', 1.5);
      rrect(m.x + 50, y - 3, 70, 5, 2.5); ctx.fillStyle = 'rgba(20,18,46,0.35)'; ctx.fill();
      rrect(m.x + 50, y - 3, Math.max(5, 70 * clamp(b[1] / b[2], 0, 1)), 5, 2.5); ctx.fillStyle = b[3]; ctx.fill();
      y += 18;
    });
    if (sim.chase) {                                   // çığ mesafesi
      var w = Math.min(170, W * 0.4), bx = W / 2 - w / 2, by = land ? m.y + 8 : m.y + 128, f = clamp(sim.gap / GAP_MAX, 0, 1);
      var hot = f < 0.4;
      rrect(bx, by, w, 4, 2); ctx.fillStyle = 'rgba(20,18,46,0.35)'; ctx.fill();
      rrect(bx + w * f - 2, by, w * (1 - f) + 2, 4, 2); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fill();
      circle(bx + w * (1 - f), by + 2, 6 + (hot ? Math.sin(tNow * 12) * 1.5 : 0), '#fff');
      circle(bx + w, by + 2, 5, hot ? '#E9604F' : '#F6C453');
    }
  }
  if (state === 'play') roundBtn(pauseB, W - m.x - 21, m.y + 22, 'pause');
  else if (state !== 'pause') { roundBtn(sndB, W - m.x - 21, m.y + 22, 'snd'); roundBtn(homeB, W - m.x - 73, m.y + 22, 'home'); }
}
function drawMessages() {
  if (state !== 'play') return;
  var y = W > H ? H * 0.24 : H * 0.29;
  if (banner) {
    var a = clamp(banner.t < 0.3 ? banner.t / 0.3 : (banner.t > 1.9 ? 1 - (banner.t - 1.9) / 0.5 : 1), 0, 1);
    ctx.globalAlpha = a; glowText(banner.a, W / 2, y, 30, '300', 'center', '#fff', 6); glowText(banner.b, W / 2, y + 24, 13, '600', 'center', '#FFE3A0', 1); ctx.globalAlpha = 1;
  } else if (pops.length) {
    var p = pops[0], al = clamp(p.t < 0.15 ? p.t / 0.15 : (p.t > 1.1 ? 1 - (p.t - 1.1) / 0.4 : 1), 0, 1);
    ctx.globalAlpha = al; var yy = y - p.t * 12;
    glowText(p.a, W / 2, yy, Math.min(25, W * 0.064), '600', 'center', '#fff', 1.5);
    if (p.b) glowText(p.b, W / 2, yy + 23, 14, '600', 'center', '#FFE3A0', 1); ctx.globalAlpha = 1;
  } else if (runs <= 3 && sim.t < 10) {
    var tip = sim.t < 4.5 ? 'dokun: zıpla' : 'havada basılı tut: takla · inmeden bırak';
    ctx.globalAlpha = 0.7 + 0.3 * Math.sin(tNow * 4); glowText(tip, W / 2, y, Math.min(17, W * 0.042), '600', 'center', '#fff', 0.5); ctx.globalAlpha = 1;
  }
}
function missionRows(y) {
  var w = Math.min(W - 48, 320), x = (W - w) / 2;
  glowText('SEVİYE ' + level(), W / 2, y, 11, '700', 'center', '#FFE3A0', 3);
  for (var i = 0; i < 3; i++) {
    var m = mis.list[i], yy = y + 12 + i * 34;
    rrect(x, yy, w, 28, 14); ctx.fillStyle = m.ok ? 'rgba(95,191,166,0.75)' : 'rgba(20,18,46,0.42)'; ctx.fill();
    text(MIS[m.k].text(m.n), x + 16, yy + 19, 13, '600', 'left');
    text(m.ok ? '✓' : (state === 'ready' ? '○' : Math.min(m.n, MIS[m.k].get()) + ' / ' + m.n), x + w - 16, yy + 19, 13, '600', 'right', 'rgba(255,255,255,0.8)');
  }
}
function drawReady() {
  var land = W > H, ty = land ? H * 0.2 : H * 0.2;
  glowText('ÇIĞ', W / 2, ty + 10, Math.min(W * 0.2, H * 0.11), '200', 'center', '#fff', 14);
  glowText('dağdan in, arkana bakma', W / 2, ty + 40, 13, '600', 'center', 'rgba(255,255,255,0.9)', 2);
  if (best > 0) glowText('en iyi ' + best, W / 2, ty + 62, 13, '600', 'center', '#FFE3A0', 1);
  ctx.globalAlpha = 0.65 + 0.35 * Math.sin(tNow * 3.4);
  glowText('başlamak için dokun', W / 2, land ? H * 0.5 : ty + 100, 15, '600', 'center', '#fff', 1.5); ctx.globalAlpha = 1;
  if (!land && H > 640) missionRows(H - 150);
}
function drawOver() {
  var a = clamp((overT - 0.35) * 2, 0, 1); if (a <= 0) return;
  ctx.globalAlpha = a * 0.55; ctx.fillStyle = '#0D0B24'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = a;
  var short = H < 520, y = short ? 70 : H * 0.24;
  text(sim.reason === 'void' ? 'uçuruma düştün' : 'çığ seni yakaladı', W / 2, y, 14, '600', 'center', 'rgba(255,255,255,0.8)', 2);
  text(String(sim.score()), W / 2, y + (short ? 56 : 76), short ? 54 : 72, '200', 'center');
  text(newBest ? 'yeni rekor' : 'en iyi ' + best, W / 2, y + (short ? 82 : 108), 14, '600', 'center', '#FFE3A0', 2);
  text(sim.meters() + ' m  ·  ' + sim.flips + ' takla  ·  ' + sim.gemCount + ' ışık', W / 2, y + (short ? 108 : 140), 13, '600', 'center', 'rgba(255,255,255,0.85)', 0.5);
  if (!short) missionRows(y + 180);
  if (overT > 1) { ctx.globalAlpha = a * (0.65 + 0.35 * Math.sin(tNow * 3.4)); text('tekrar için dokun', W / 2, Math.min(H - 34, y + (short ? 150 : 350)), 15, '600', 'center', '#fff', 1.5); }
  ctx.globalAlpha = 1;
}
function drawPause() {
  if (resumeT) { glowText(String(Math.ceil(resumeT / 0.4)), W / 2, H * 0.42, 72, '200', 'center'); return; }
  ctx.globalAlpha = 0.6 * pauseA; ctx.fillStyle = '#0D0B24'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = pauseA;
  var cy = H * 0.46;
  text('DURAKLATILDI', W / 2, cy - 78, 18, '600', 'center', '#fff', 5);
  text(String(sim.score()), W / 2, cy - 38, 30, '200', 'center', '#FFE3A0');
  var bw = Math.min(220, W * 0.6); resumeB.x = W / 2; resumeB.y = cy + 14; resumeB.w = bw;
  rrect(W / 2 - bw / 2, cy - 14, bw, 56, 28); ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();
  text('devam', W / 2, cy + 21, 19, '600', 'center', '#1B1430', 2);
  roundBtn(sndB, W / 2 - 40, cy + 92, 'snd'); roundBtn(homeB, W / 2 + 40, cy + 92, 'home');
  ctx.globalAlpha = 1;
}

/* ---------- giriş ---------- */
function pauseGame() { if (state !== 'play') { resumeT = 0; return; } state = 'pause'; resumeT = 0; pauseA = 0; shake = 0; hold = false; }
function resumeGame() { if (state === 'pause' && !resumeT) resumeT = 1.2; }
function toggleSnd() { snd.on = !snd.on; lsSet('dd.snd', snd.on ? '1' : '0'); if (snd.on) { sndInit(); sfx.gem(3); } else if (snd.wind) { snd.wind.g.gain.value = snd.hiss.g.gain.value = snd.rumble.g.gain.value = 0; } }
function press() {
  sndInit();
  if (state === 'ready') { startRun(); hold = false; }
  else if (state === 'play') { hold = true; sim.press(); }
  else if (state === 'over' && overT > 1) { resetRun(); startRun(); }
}
function onDown(e) {
  e.preventDefault();
  var r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  if (state === 'pause') {
    if (resumeT) return;
    if (Math.abs(px - resumeB.x) < resumeB.w / 2 && Math.abs(py - resumeB.y) < 30) resumeGame();
    else if (hit(px, py, sndB)) toggleSnd();
    else if (hit(px, py, homeB)) DD.home();
    return;
  }
  if (state === 'play') { if (hit(px, py, pauseB)) { pauseGame(); return; } }
  else { if (hit(px, py, sndB)) { toggleSnd(); return; } if (hit(px, py, homeB)) { DD.home(); return; } }
  try { cv.setPointerCapture(e.pointerId); } catch (er) {}
  press();
}
function release() { hold = false; }
function onKey(e) {
  if (e.key === ' ' || e.key === 'ArrowUp') { e.preventDefault(); if (!e.repeat) press(); }
  else if (e.key === 'Escape' || e.key === 'p') { if (state === 'pause') resumeGame(); else pauseGame(); }
}
function onKeyUp(e) { if (e.key === ' ' || e.key === 'ArrowUp') release(); }
function autoPause() { if (document.hidden) { pauseGame(); release(); } }
function onBlur() { pauseGame(); release(); }
cv.addEventListener('pointerdown', onDown, { passive: false });
cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release); cv.addEventListener('lostpointercapture', release);
cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKeyUp); window.addEventListener('blur', onBlur);
document.addEventListener('visibilitychange', autoPause);

/* ---------- kare ---------- */
function updateFx(dt) {
  var i, p;
  for (i = parts.length - 1; i >= 0; i--) {
    p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.vy += 420 * dt; p.vx *= Math.exp(-dt * 2); p.x += p.vx * dt; p.y += p.vy * dt;
  }
  for (i = rings.length - 1; i >= 0; i--) { rings[i].t += dt; if (rings[i].t > 0.5) rings.splice(i, 1); }
  for (i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t > 1.5) pops.splice(i, 1); }
  if (banner) { banner.t += dt; if (banner.t > 2.4) banner = null; }
  squashV += (-260 * squash - 17 * squashV) * dt; squash += squashV * dt;
  if (shake > 0) shake = Math.max(0, shake - dt * 30);
  if (flash > 0) flash = Math.max(0, flash - dt * 1.6);
  if (scorePop > 0) scorePop = Math.max(0, scorePop - dt * 3);
}
function camera(bx, by, speed, dt) {
  var land = W > H;
  var base = land ? H / 540 : W / 560;
  var height = Math.max(0, sim.gy(bx) - by);
  var wide = 1 + clamp((speed - 450) / 500, 0, 1) * 0.3 + clamp((height - 90) / 500, 0, 1) * 0.35;
  if (state === 'ready') wide = 0.8;
  var zt = base / wide;
  cam.z = cam.snap ? zt : cam.z + (zt - cam.z) * (1 - Math.exp(-dt * 2.2));
  var vw = W / cam.z, vh = H / cam.z;
  cam.x = bx - vw * (state === 'ready' ? 0.4 : (land ? 0.3 : 0.27));
  var ground = sim.gy(bx + 160) - 90;
  var focus = lerp(by, ground, 0.45);
  var ty = focus - vh * (state === 'ready' ? (land ? 0.68 : 0.64) : (land ? 0.62 : 0.66));
  cam.y = cam.snap ? ty : cam.y + (ty - cam.y) * (1 - Math.exp(-dt * 5));
  cam.y = clamp(cam.y, by - vh * 0.78, by - vh * 0.3);
  var lt = clamp(height * 0.12, 0, 46);
  lift = cam.snap ? lt : lift + (lt - lift) * (1 - Math.exp(-dt * 3));
  cam.snap = false;
}
function frame(now) {
  if (!alive) return;
  raf = requestAnimationFrame(frame);
  var dt = (now - last) / 1000; last = now;
  if (!(dt > 0)) return; if (dt > 0.05) dt = 0.05;
  if (state === 'pause') {
    pauseA = Math.min(1, pauseA + dt * 6);
    if (resumeT) { resumeT -= dt; if (resumeT <= 0) { resumeT = 0; state = 'play'; } }
    if (state === 'pause') dt = 0;
  }
  tNow += dt;
  if (state === 'over') overT += dt;
  if (state === 'play') {
    if (hitStop > 0) { hitStop -= dt; }
    acc += hitStop > 0 ? dt * 0.25 : dt;
    while (acc >= STEP) { sim.step(STEP, hold); acc -= STEP; if (sim.over) { acc = 0; break; } }
    handle(); if (state === 'play') checkMissions();
  }
  updateFx(dt);

  var al = state === 'play' || state === 'pause' ? acc / STEP : 1;
  var bx = lerp(sim.px, sim.x, al), by = lerp(sim.py, sim.y, al), ang = sim.pang + wrap(sim.ang - sim.pang) * al;
  var speed = state === 'play' ? (sim.grounded || sim.rope ? sim.s : sim.vx) : 0;
  camera(bx, by, speed, dt || 0);
  palette();

  if (dt > 0) {                                        // tahta izi ve kar spreyi
    if (state === 'play' && sim.grounded && sim.deer <= 0) track.push({ x: bx, y: by });
    else if (track.length && track[track.length - 1]) track.push(null);
    while (track.length > 90) track.shift();
    if (state === 'play' && sim.grounded) puff(bx - 16, by - 2, sim.boost > 0 ? 3 : 1 + (Math.random() < sim.s / 900 ? 1 : 0), sim.s * 0.45, -50 - sim.s * 0.05, 90, sim.stun > 0 ? 4 : 2.4, 0.45);
    if (state === 'play' && sim.rope) puff(bx - 10, by, 1, sim.s * 0.5, 30, 120, 1.6, 0.35, true);
  }
  updateScarf(bx, by, ang, dt);

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawSky(); drawBackdrop();
  if (shake > 0) ctx.setTransform(DPR, 0, 0, DPR, (Math.random() - 0.5) * shake * DPR, (Math.random() - 0.5) * shake * DPR);
  drawWorld(bx, by);
  if (!(state === 'over' && sim.reason === 'avalanche' && overT > 0.3)) {
    ctx.save(); ctx.scale(cam.z, cam.z); ctx.translate(-cam.x, -cam.y);
    if (C.night > 0.3) lightAt(bx + 30, by - 30, 90, 0.35 * C.night);
    drawScarf(); drawRider(bx, by, ang);
    ctx.restore();
  }
  drawParts(); drawAvalanche(bx);
  drawWeather(dt, speed);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (flash > 0) { ctx.globalAlpha = flash * 0.45; ctx.fillStyle = '#FFF4D0'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  if (sim.chase && state === 'play' && sim.gap < 260) {     // tehlike karartısı
    var k = 1 - sim.gap / 260, vg = ctx.createLinearGradient(0, 0, W * 0.6, 0);
    vg.addColorStop(0, 'rgba(120,30,50,' + (k * (0.4 + 0.15 * Math.sin(tNow * 9))) + ')'); vg.addColorStop(1, 'rgba(120,30,50,0)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }
  drawWarnings();
  if (state === 'ready') drawReady();
  else if (state === 'over') drawOver();
  drawHUD(); drawMessages();
  if (state === 'pause') drawPause();
  sndUpdate(dt, speed);
}
raf = requestAnimationFrame(frame);

/* test kancası */
DD.games.cig.debug = { sim: sim, press: press, release: release, state: function () { return state; } };

return function stop() {
  alive = false; cancelAnimationFrame(raf); if (ro) ro.disconnect();
  window.removeEventListener('resize', resize); window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKeyUp);
  window.removeEventListener('blur', onBlur); document.removeEventListener('visibilitychange', autoPause);
  if (cv.parentNode) cv.parentNode.removeChild(cv);
  if (snd.ctx) { try { snd.ctx.close(); } catch (e) {} }
};
} };

})();
