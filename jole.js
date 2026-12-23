/* DD — Jöle Odası
 * Kaydır: tüm jöleler o yöne kayar. Aynı renk çarpışınca birleşir, 5'e ulaşan patlar.
 * Gerçek zamanlı: yeni jöleler sürekli gelir, oda dolarsa oyun biter. Sürpriz olaylar çıkar.
 */
(function () {
'use strict';
window.DD = window.DD || { games: {} };
DD.games.jole = { start: function () {

var COLS = 5, ROWS = 7;
var BODY = ['#FF6A4D', '#3DB89E', '#F2B632', '#3A2A45'];
var SHADE = ['#D4432E', '#27806C', '#C98A12', '#1E1424'];
var LIGHT = ['#FF9078', '#6FD6BC', '#FFD36A', '#5A4468'];
var INK = '#241629', CREAM = '#FFF6E6', GOLD = '#FFC83D', PAPER = '#F3E4CA', BOARD = '#E3CDA8', CELL = '#ECDBBA';
var BURST_LV = 5;

var stage = document.getElementById('stage');
var cv = document.createElement('canvas');
cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:none';
stage.appendChild(cv);
var ctx = cv.getContext('2d', { alpha: false });

var W = 1, H = 1, DPR = 1, cs = 60, bx0 = 0, by0 = 0;
function layout() {
  var r = stage.getBoundingClientRect();
  W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  var land = W > H;
  cs = Math.floor(Math.min((W - 28) / COLS, (H * (land ? 0.8 : 0.66)) / ROWS));
  bx0 = Math.round((W - cs * COLS) / 2);
  by0 = Math.round(land ? (H - cs * ROWS) / 2 + 10 : Math.max(H * 0.22, 120));
  if (by0 + cs * ROWS > H - 12) by0 = H - 12 - cs * ROWS;
  snapAll = true;
}
var snapAll = true;
var ro = window.ResizeObserver ? new ResizeObserver(layout) : null; if (ro) ro.observe(stage);
window.addEventListener('resize', layout);
var raf = 0, alive = true;

function lsGet(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

/* ---------- ses (varsayılan kapalı) ---------- */
var snd = { ctx: null, on: lsGet('dd.snd', '0') === '1', master: null };
function sndInit() {
  if (!snd.on) return;
  if (snd.ctx) { if (snd.ctx.state === 'suspended') snd.ctx.resume(); return; }
  var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  snd.ctx = new AC(); snd.master = snd.ctx.createGain(); snd.master.gain.value = 0.85; snd.master.connect(snd.ctx.destination);
}
function tone(freq, dur, type, vol, delay, slideTo) {
  if (!snd.on || !snd.ctx) return;
  var c = snd.ctx, t0 = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(snd.master); o.start(t0); o.stop(t0 + dur + 0.05);
}
var PENT = [0, 2, 4, 7, 9];
var sfx = {
  slide: function () { tone(260, 0.07, 'sine', 0.04, 0, 190); },
  merge: function (lv) { var f = 392 * Math.pow(2, PENT[(lv - 2 + 5) % 5] / 12); tone(f, 0.28, 'triangle', 0.11); tone(f * 2, 0.15, 'sine', 0.03); },
  burst: function (n) { tone(180, 0.2, 'sine', 0.2, 0, 60); tone(523, 0.5, 'sine', 0.06, 0.02); tone(659, 0.5, 'sine', 0.05, 0.05); tone(784 + n * 40, 0.5, 'sine', 0.05, 0.08); },
  spawn: function () { tone(520, 0.05, 'sine', 0.03, 0, 700); },
  event: function () { tone(440, 0.15, 'triangle', 0.07); tone(660, 0.25, 'triangle', 0.07, 0.1); },
  over: function () { tone(330, 0.4, 'triangle', 0.09); tone(247, 0.6, 'triangle', 0.09, 0.2); },
  bump: function () { tone(110, 0.08, 'sine', 0.08); }
};
function vib(ms) { if (snd.on && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} } }

/* ---------- durum ---------- */
var grid = [], ghosts = [], parts = [], rings = [], pops = [], bursts = [];
var state = 'ready', tNow = 0, overT = 0, score = 0, shown = 0, best = parseInt(lsGet('dd.jbest', '0'), 10) || 0, newBest = false;
var runT = 0, spawnT = 1, eventT = 22, slowT = 0, rainbowLeft = 0, banner = null, shake = 0, chain = 0, chainT = 0, lastDir = null, lookT = 0, wobble = 0, bestChain = 0;
var btn = { x: 0, y: 0 }, homeB = { x: 0, y: 0 };

function newGrid() { grid = []; for (var r = 0; r < ROWS; r++) { var row = []; for (var c = 0; c < COLS; c++) row.push(null); grid.push(row); } }
function cx(c) { return bx0 + (c + 0.5) * cs; }
function cy(r) { return by0 + (r + 0.5) * cs; }

function emptyCells() { var e = []; for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) if (!grid[r][c]) e.push([r, c]); return e; }

function mk(r, c, col, lv, pop) {
  var j = { c: col, lv: lv, r: r, cl: c, x: cx(c), y: cy(r), vx: 0, vy: 0, sc: pop ? 0.2 : 1, scV: pop ? 9 : 0, ph: Math.random() * 6.28, bq: false };
  grid[r][c] = j; return j;
}
function spawn(forceCol, forceLv) {
  var e = emptyCells(); if (!e.length) return false;
  var p = e[(Math.random() * e.length) | 0], col, lv = 1;
  if (forceCol !== undefined) col = forceCol;
  else if (rainbowLeft > 0) { col = 4; rainbowLeft--; }
  else if (Math.random() < Math.min(0.22, runT / 450)) col = 3;
  else col = (Math.random() * 3) | 0;
  if (forceLv) lv = forceLv; else if (col < 3 && Math.random() < 0.12) lv = 2;
  mk(p[0], p[1], col, col >= 3 ? 0 : lv, true); sfx.spawn();
  return true;
}

function resetGame() {
  newGrid(); ghosts.length = 0; parts.length = 0; rings.length = 0; pops.length = 0; bursts.length = 0;
  score = 0; shown = 0; runT = 0; spawnT = 1.2; eventT = 20; slowT = 0; rainbowLeft = 0; banner = null; chain = 0; chainT = 0; bestChain = 0; newBest = false; wobble = 0;
  for (var i = 0; i < 5; i++) spawn(undefined, 1);
}

/* ---------- hareket ---------- */
var DIRS = { left: [0, -1], right: [0, 1], up: [-1, 0], down: [1, 0] };
function posOf(dir, i, p) {
  if (dir === 'left') return [i, p];
  if (dir === 'right') return [i, COLS - 1 - p];
  if (dir === 'up') return [p, i];
  return [ROWS - 1 - p, i];
}
function canMerge(a, b) {
  if (a.c === 3 || b.c === 3) return false;
  return a.c === b.c || a.c === 4 || b.c === 4;
}
function move(dir) {
  var lines = (dir === 'left' || dir === 'right') ? ROWS : COLS, len = (dir === 'left' || dir === 'right') ? COLS : ROWS;
  var moved = false, merges = 0, i, p, k;
  var next = []; for (i = 0; i < ROWS; i++) { next.push([]); for (k = 0; k < COLS; k++) next[i].push(null); }
  for (i = 0; i < lines; i++) {
    var out = [];
    for (p = 0; p < len; p++) {
      var q = posOf(dir, i, p), j = grid[q[0]][q[1]]; if (!j) continue;
      var last = out.length ? out[out.length - 1] : null;
      if (last && !last.m && canMerge(last.j, j)) {
        var tgt = posOf(dir, i, out.length - 1);
        last.j.lv += j.lv; if (last.j.c === 4) last.j.c = j.c; else if (j.c === 4) { /* renk korunur */ }
        last.m = true; merges++;
        ghosts.push({ j: j, tx: cx(tgt[1]), ty: cy(tgt[0]), t: 0 });
        last.j.sc = 1.35; last.j.scV = 0; last.j.pulse = true; moved = true;
        score += last.j.lv * 4; sfx.merge(last.j.lv);
      } else out.push({ j: j, m: false });
    }
    for (k = 0; k < out.length; k++) {
      var d = posOf(dir, i, k), jj = out[k].j;
      if (jj.r !== d[0] || jj.cl !== d[1]) moved = true;
      jj.r = d[0]; jj.cl = d[1]; next[d[0]][d[1]] = jj;
    }
  }
  if (!moved) { wobble = 1; sfx.bump(); return false; }
  grid = next; lastDir = dir; lookT = 0.5; sfx.slide(); vib(5);
  scan(0.16);
  return true;
}

function scan(delay) {
  var n = 0;
  for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
    var j = grid[r][c];
    if (j && j.lv >= BURST_LV && !j.bq) { j.bq = true; bursts.push({ j: j, t: delay + n * 0.12 }); n++; }
  }
}

function burstAt(j) {
  if (grid[j.r][j.cl] !== j) return;
  chain = chainT > 0 ? chain + 1 : 1; chainT = 1.4; if (chain > bestChain) bestChain = chain;
  var cleared = 0;
  for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++) {
    var r = j.r + dr, c = j.cl + dc;
    if (r < 0 || c < 0 || r >= ROWS || c >= COLS) continue;
    var o = grid[r][c]; if (!o) continue;
    grid[r][c] = null; cleared++;
    var pts = (o.c === 3 ? 25 : 10) * chain; score += pts;
    spray(o.x, o.y, o.c === 4 ? 0 : o.c, 9);
  }
  rings.push({ x: cx(j.cl), y: cy(j.r), t: 0, dur: 0.55 });
  shake = 7 + chain * 2; sfx.burst(chain); vib(18);
  pops.push({ x: cx(j.cl), y: cy(j.r) - cs * 0.4, t: 0, txt: chain > 1 ? 'zincir ×' + chain : '+' + cleared * 10 * chain });
  scan(0.14);
}

function spray(x, y, col, n) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * 6.283, v = cs * (2.2 + Math.random() * 3.2);
    parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - cs * 1.2, life: 0.55 + Math.random() * 0.3, max: 0.8,
      s: cs * (0.045 + Math.random() * 0.05), col: i % 3 === 0 ? CREAM : BODY[col], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14 });
  }
}

/* ---------- olaylar (sürpriz) ---------- */
var EVENTS = [
  { n: 'gökkuşağı jöleler', f: function () { rainbowLeft = 3; } },
  { n: 'bomba geldi', f: function () { spawn(Math.random() * 3 | 0, 4); } },
  { n: 'sağanak', f: function () { for (var i = 0; i < 4; i++) spawn(undefined, 1); } },
  { n: 'sakin zaman', f: function () { slowT = 9; } },
  { n: 'tatlı yağmur', f: function () { spawn(Math.random() * 3 | 0, 2); spawn(Math.random() * 3 | 0, 2); spawn(Math.random() * 3 | 0, 2); } }
];
function fireEvent() {
  var e = EVENTS[(Math.random() * EVENTS.length) | 0];
  e.f(); banner = { txt: e.n, t: 0 }; sfx.event(); eventT = 20 + Math.random() * 10; scan(0.2);
}

/* ---------- güncelleme ---------- */
function update(dt) {
  var i, j;
  if (state === 'play') {
    runT += dt;
    spawnT -= dt;
    if (spawnT <= 0) {
      var iv = Math.max(1.05, 2.5 - runT * 0.011) * (slowT > 0 ? 2.4 : 1);
      spawnT = iv;
      if (!spawn()) { endGame(); }
      else scan(0.16);
    }
    eventT -= dt; if (eventT <= 0) fireEvent();
    if (slowT > 0) slowT -= dt;
    for (i = bursts.length - 1; i >= 0; i--) {
      bursts[i].t -= dt;
      if (bursts[i].t <= 0) { var b = bursts.splice(i, 1)[0]; burstAt(b.j); }
    }
    if (chainT > 0) { chainT -= dt; if (chainT <= 0) chain = 0; }
  }
  // görsel animasyon
  var k = 1 - Math.exp(-dt * 24);
  for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
    j = grid[r][c]; if (!j) continue;
    var tx = cx(c), ty = cy(r), ox = j.x, oy = j.y;
    if (snapAll) { j.x = tx; j.y = ty; } else { j.x += (tx - j.x) * k; j.y += (ty - j.y) * k; }
    if (dt > 0) { j.vx = (j.x - ox) / dt; j.vy = (j.y - oy) / dt; }
    j.scV += (-300 * (j.sc - 1) - 17 * j.scV) * dt; j.sc += j.scV * dt;
  }
  snapAll = false;
  for (i = ghosts.length - 1; i >= 0; i--) {
    var g = ghosts[i]; g.t += dt; g.j.x += (g.tx - g.j.x) * k; g.j.y += (g.ty - g.j.y) * k;
    g.j.vx = 0; g.j.vy = 0;
    if (g.t > 0.13) { spray(g.tx, g.ty, g.j.c === 4 ? 0 : g.j.c, 3); ghosts.splice(i, 1); }
  }
  for (i = parts.length - 1; i >= 0; i--) {
    var p = parts[i]; p.life -= dt; if (p.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
    p.vy += cs * 9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
  }
  for (i = rings.length - 1; i >= 0; i--) { rings[i].t += dt; if (rings[i].t > rings[i].dur) rings.splice(i, 1); }
  for (i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t > 1.1) pops.splice(i, 1); }
  if (banner) { banner.t += dt; if (banner.t > 2.2) banner = null; }
  if (lookT > 0) lookT -= dt;
  if (wobble > 0) wobble = Math.max(0, wobble - dt * 5);
  if (shake > 0) shake = Math.max(0, shake - dt * 36);
  shown += (score - shown) * (1 - Math.exp(-dt * 10)); if (Math.abs(score - shown) < 0.5) shown = score;
}

function endGame() {
  state = 'over'; overT = 0; sfx.over(); shake = 6;
  if (score > best) { best = score; newBest = score > 0; lsSet('dd.jbest', String(best)); }
}

/* ---------- duraklatma: ses ve lobi düğmeleri yalnızca burada ---------- */
var pauseB = { x: 0, y: 0 }, resumeB = { x: 0, y: 0, w: 0, h: 58 }, pSnd = { x: 0, y: 0 }, pHome = { x: 0, y: 0 };
var resumeT = 0, pauseA = 0;
function near(px, py, b) { var dx = px - b.x, dy = py - b.y; return dx * dx + dy * dy < 34 * 34; }
function pauseGame() { if (state !== 'play') { resumeT = 0; return; } state = 'pause'; resumeT = 0; pauseA = 0; shake = 0; active = false; }
function resumeGame() { if (state === 'pause' && !resumeT) resumeT = 1.2; }
function pauseTap(px, py) {
  if (resumeT) return;
  if (Math.abs(px - resumeB.x) < resumeB.w / 2 && Math.abs(py - resumeB.y) < resumeB.h / 2) { resumeGame(); return; }
  if (near(px, py, pSnd)) { snd.on = !snd.on; lsSet('dd.snd', snd.on ? '1' : '0'); if (snd.on) { sndInit(); sfx.merge(3); } return; }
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
var sx = 0, sy = 0, fired = false, active = false;
function dirFrom(dx, dy) { return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'); }
cv.addEventListener('pointerdown', function (e) {
  e.preventDefault();
  var r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  if (state === 'pause') { pauseTap(px, py); return; }
  if (state === 'play') { if (near(px, py, pauseB)) { pauseGame(); return; } }
  else {
    if (near(px, py, btn)) { snd.on = !snd.on; lsSet('dd.snd', snd.on ? '1' : '0'); if (snd.on) { sndInit(); sfx.merge(3); } return; }
    if (near(px, py, homeB)) { DD.home(); return; }
  }
  try { cv.setPointerCapture(e.pointerId); } catch (er) {}
  sndInit();
  if (state === 'ready') { resetGame(); state = 'play'; }
  else if (state === 'over') { if (overT > 0.5) { resetGame(); state = 'play'; } return; }
  sx = px; sy = py; fired = false; active = true;
}, { passive: false });
cv.addEventListener('pointermove', function (e) {
  if (!active || fired || state !== 'play') return;
  var r = cv.getBoundingClientRect(), dx = e.clientX - r.left - sx, dy = e.clientY - r.top - sy;
  if (dx * dx + dy * dy > 22 * 22) { fired = true; move(dirFrom(dx, dy)); }
});
function up() { active = false; }
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
function autoPause() { if (document.hidden) pauseGame(); }
window.addEventListener('blur', pauseGame);
document.addEventListener('visibilitychange', autoPause);
function onKey(e) {
  if (e.key === 'Escape' || e.key === 'p') { if (state === 'pause') resumeGame(); else pauseGame(); return; }
  var m = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key];
  if (!m) return;
  if (state === 'ready') { resetGame(); state = 'play'; }
  if (state === 'play') move(m);
}
window.addEventListener('keydown', onKey);

/* ---------- çizim ---------- */
function rrect(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function stickerText(txt, x, y, size, align, fill) {
  ctx.font = '800 ' + size + 'px ui-rounded, "SF Pro Rounded", "Nunito", system-ui, -apple-system, sans-serif';
  ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, size * 0.2); ctx.strokeStyle = INK; ctx.strokeText(txt, x, y);
  ctx.fillStyle = fill || CREAM; ctx.fillText(txt, x, y);
}

function drawJelly(j) {
  var base = j.c === 3 ? 0.8 : 0.6 + 0.075 * Math.min(j.lv, 5), s = cs * base;
  var br = 1 + Math.sin(tNow * 2.4 + j.ph) * 0.02;
  var ax = Math.abs(j.vx), ay = Math.abs(j.vy), st = Math.min(0.28, (ax + ay) / (cs * 26));
  var sxs = j.sc * br * (1 + (ax > ay ? st : -st * 0.5)), sys = j.sc * br * (1 + (ay >= ax ? st : -st * 0.5));
  if (wobble > 0 && lastDir !== null) sxs *= 1 + Math.sin(wobble * 14) * 0.04 * wobble;
  ctx.save(); ctx.translate(j.x, j.y); ctx.scale(sxs, sys);
  var h = s / 2, rad = s * 0.34, col = j.c;
  if (col === 3) {                       // dikenli
    ctx.fillStyle = INK;
    for (var q = 0; q < 8; q++) {
      var a = q * Math.PI / 4 + Math.PI / 8; ctx.save(); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(-s * 0.11, -h * 0.82); ctx.lineTo(0, -h * 1.22); ctx.lineTo(s * 0.11, -h * 0.82); ctx.closePath(); ctx.fill(); ctx.restore();
    }
  }
  rrect(-h, -h, s, s, rad);
  if (col === 4) {                       // gökkuşağı
    ctx.fillStyle = CREAM; ctx.fill(); ctx.save(); ctx.clip();
    for (var b = 0; b < 3; b++) { ctx.fillStyle = BODY[b]; ctx.fillRect(-h, -h + b * s / 3 + s / 12, s, s / 6); }
    ctx.restore();
  } else {
    ctx.fillStyle = SHADE[col]; ctx.fill(); ctx.save(); ctx.clip();
    rrect(-h - s * 0.05, -h - s * 0.07, s * 1.02, s * 0.98, rad); ctx.fillStyle = BODY[col]; ctx.fill();
    ctx.beginPath(); ctx.ellipse(-h * 0.5, -h * 0.55, s * 0.12, s * 0.07, -0.6, 0, 6.2832); ctx.fillStyle = LIGHT[col]; ctx.fill();
    ctx.restore();
  }
  rrect(-h, -h, s, s, rad); ctx.lineWidth = Math.max(2.5, s * 0.07); ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke();
  // yüz: kaydırma yönüne bakar
  var lx = 0, ly = 0;
  if (lookT > 0 && lastDir) { var dv = DIRS[lastDir]; lx = dv[1] * s * 0.05; ly = dv[0] * s * 0.04; }
  var ey = -s * 0.1 + ly, er = s * 0.065, blink = Math.sin(tNow * 0.9 + j.ph * 7) > 0.985 ? 0.15 : 1;
  ctx.fillStyle = col === 3 ? CREAM : INK;
  ctx.beginPath(); ctx.ellipse(-s * 0.16 + lx, ey, er, er * 1.4 * blink, 0, 0, 6.2832); ctx.fill();
  ctx.beginPath(); ctx.ellipse(s * 0.16 + lx, ey, er, er * 1.4 * blink, 0, 0, 6.2832); ctx.fill();
  if (col === 3) {                       // kızgın kaş
    ctx.strokeStyle = CREAM; ctx.lineWidth = s * 0.05; ctx.lineCap = 'round'; ctx.beginPath();
    ctx.moveTo(-s * 0.26, ey - s * 0.12); ctx.lineTo(-s * 0.08, ey - s * 0.07); ctx.moveTo(s * 0.26, ey - s * 0.12); ctx.lineTo(s * 0.08, ey - s * 0.07); ctx.stroke();
  } else if (j.lv >= 2) {
    ctx.fillStyle = INK; ctx.font = '800 ' + (s * 0.3) + 'px ui-rounded, "SF Pro Rounded", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(j.lv), 0, s * 0.22);
  }
  ctx.restore();
}

function drawBoard() {
  var crowded = emptyCells().length <= 2 && state === 'play';
  var pad = cs * 0.12;
  rrect(bx0 - pad, by0 - pad, cs * COLS + pad * 2, cs * ROWS + pad * 2, cs * 0.3);
  ctx.fillStyle = BOARD; ctx.fill();
  ctx.lineWidth = Math.max(3, cs * 0.07); ctx.strokeStyle = crowded && Math.sin(tNow * 12) > 0 ? BODY[0] : INK; ctx.stroke();
  for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) { rrect(bx0 + c * cs + cs * 0.06, by0 + r * cs + cs * 0.06, cs * 0.88, cs * 0.88, cs * 0.22); ctx.fillStyle = CELL; ctx.fill(); }
}

function drawSpeaker(cx0, cy0, on) {
  ctx.beginPath(); ctx.arc(cx0, cy0, 22, 0, 6.2832); ctx.fillStyle = CREAM; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = INK; ctx.beginPath();
  ctx.moveTo(cx0 - 9, cy0 - 4); ctx.lineTo(cx0 - 4, cy0 - 4); ctx.lineTo(cx0 + 2, cy0 - 9); ctx.lineTo(cx0 + 2, cy0 + 9); ctx.lineTo(cx0 - 4, cy0 + 4); ctx.lineTo(cx0 - 9, cy0 + 4); ctx.closePath(); ctx.fill();
  ctx.lineCap = 'round'; ctx.lineWidth = 2.4; ctx.beginPath();
  if (on) { ctx.arc(cx0 + 2, cy0, 6, -0.9, 0.9); ctx.moveTo(cx0 + 2 + 11 * Math.cos(-0.85), cy0 + 11 * Math.sin(-0.85)); ctx.arc(cx0 + 2, cy0, 11, -0.85, 0.85); }
  else { ctx.moveTo(cx0 + 7, cy0 - 4); ctx.lineTo(cx0 + 14, cy0 + 4); ctx.moveTo(cx0 + 14, cy0 - 4); ctx.lineTo(cx0 + 7, cy0 + 4); }
  ctx.stroke();
}

function drawHome(x, y) {
  ctx.beginPath(); ctx.arc(x, y, 22, 0, 6.2832); ctx.fillStyle = CREAM; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(x - 10, y + 1); ctx.lineTo(x, y - 9); ctx.lineTo(x + 10, y + 1); ctx.lineTo(x + 7, y + 1); ctx.lineTo(x + 7, y + 9); ctx.lineTo(x - 7, y + 9); ctx.lineTo(x - 7, y + 1); ctx.closePath(); ctx.fill();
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
  tNow += dt; if (state === 'over') overT += dt;
  update(dt);

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
  if (shake > 0) ctx.setTransform(DPR, 0, 0, DPR, (Math.random() - 0.5) * shake * DPR, (Math.random() - 0.5) * shake * DPR);
  drawBoard();
  var r, c, i;
  for (i = 0; i < ghosts.length; i++) drawJelly(ghosts[i].j);
  for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) if (grid[r][c]) drawJelly(grid[r][c]);
  for (i = 0; i < parts.length; i++) {
    var p = parts[i], a = clamp(p.life / p.max, 0, 1), z = p.s * (0.4 + a);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.col; ctx.fillRect(-z, -z, z * 2, z * 2); ctx.restore();
  }
  for (i = 0; i < rings.length; i++) {
    var rg = rings[i], t = rg.t / rg.dur, e = 1 - Math.pow(1 - t, 3);
    ctx.globalAlpha = 1 - t; ctx.strokeStyle = INK; ctx.lineWidth = cs * 0.1 * (1 - t) + 1;
    ctx.beginPath(); ctx.arc(rg.x, rg.y, cs * (0.4 + e * 1.8), 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 1;
  }
  for (i = 0; i < pops.length; i++) {
    var pp = pops[i], al = pp.t < 0.8 ? 1 : 1 - (pp.t - 0.8) / 0.3;
    ctx.globalAlpha = clamp(al, 0, 1); stickerText(pp.txt, pp.x, pp.y - pp.t * cs * 0.8, Math.max(16, cs * 0.3), 'center', GOLD); ctx.globalAlpha = 1;
  }
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  // HUD
  var land = W > H, mx = land ? 56 : 24, my = land ? 22 : 62, m = Math.min(W, H);
  btn.x = W - mx - 22; btn.y = my + 24;
  if (state === 'play' || state === 'pause') {
    stickerText(String(Math.round(shown)), mx, my + 44, 46, 'left');
    if (chain > 1) stickerText('zincir ×' + chain, mx, my + 74, 20, 'left', GOLD);
    else if (slowT > 0) stickerText('sakin zaman', mx, my + 74, 18, 'left', GOLD);
    if (banner) {
      var ba = banner.t < 0.3 ? banner.t / 0.3 : (banner.t > 1.8 ? 1 - (banner.t - 1.8) / 0.4 : 1);
      ctx.globalAlpha = clamp(ba, 0, 1); stickerText(banner.txt, W / 2, by0 - cs * 0.35 - (1 - clamp(ba, 0, 1)) * 10, Math.max(20, cs * 0.34), 'center', GOLD); ctx.globalAlpha = 1;
    }
  }
  homeB.x = btn.x - 54; homeB.y = btn.y;
  if (state === 'play') drawPauseButton(btn.x, btn.y);
  else if (state !== 'pause') { drawSpeaker(btn.x, btn.y, snd.on); drawHome(homeB.x, homeB.y); }
  else drawPause(Math.round(shown));

  if (state === 'ready') {
    var bo = Math.sin(tNow * 2.2) * 4;
    stickerText('DD', W / 2, by0 - cs * 0.7 + bo, Math.min(cs * 1.5, 130), 'center');
    stickerText('kaydır: hepsi kayar', W / 2, by0 + cs * ROWS + cs * 0.5, Math.max(16, cs * 0.26), 'center');
    stickerText('aynı renk birleşir · 5\'e ulaşan patlar', W / 2, by0 + cs * ROWS + cs * 0.85, Math.max(14, cs * 0.22), 'center');
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(tNow * 4);
    stickerText('dokun ve başla', W / 2, by0 + cs * 3.6, Math.max(18, cs * 0.3), 'center', GOLD); ctx.globalAlpha = 1;
  } else if (state === 'over') {
    var oa = clamp(overT * 2.2, 0, 1), fs = Math.max(16, m * 0.05);
    ctx.globalAlpha = 0.5 * oa; ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = oa;
    stickerText(String(score), W / 2, H * 0.36 + (1 - oa) * 18, m * 0.2, 'center');
    var yy = H * 0.36 + m * 0.08;
    if (newBest) stickerText('yeni rekor!', W / 2, yy, fs * 1.1, 'center', GOLD); else stickerText('en iyi ' + best, W / 2, yy, fs, 'center');
    if (bestChain > 1) stickerText('en uzun zincir ×' + bestChain, W / 2, yy + fs * 1.9, fs * 0.8, 'center');
    if (overT > 0.5) { ctx.globalAlpha = 0.65 + 0.35 * Math.sin(tNow * 4); stickerText('dokun', W / 2, H * 0.74, fs * 1.3, 'center'); }
    ctx.globalAlpha = 1;
  }
}

var last = performance.now();
layout(); newGrid(); resetGame(); state = 'ready';
raf = requestAnimationFrame(frame);
return function stop() {
  alive = false; cancelAnimationFrame(raf); if (ro) ro.disconnect();
  window.removeEventListener('resize', layout); window.removeEventListener('keydown', onKey);
  window.removeEventListener('blur', pauseGame); document.removeEventListener('visibilitychange', autoPause);
  if (cv.parentNode) cv.parentNode.removeChild(cv);
  if (snd.ctx) { try { snd.ctx.close(); } catch (e) {} }
};
} };
})();
