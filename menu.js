/* DD — oyun seçme sayfası: kaydırılan posterler, canlı önizlemeler */
(function () {
'use strict';
window.DD = window.DD || { games: {} };

var INK = '#241629', CREAM = '#FFF6E6';
var GAMES = [
  { id: 'jole', name: 'Jöle Odası', sub: 'kaydır · birleştir · patlat', bg: '#F5DFC0', card: '#FF6A4D', deep: '#D4432E', win: '#F3E4CA', best: 'dd.jbest' },
  { id: 'tepe', name: 'Süzül', sub: 'dal · bırak · uç', bg: '#A9DDD4', card: '#2F807F', deep: '#1D5457', win: '#9AD8D2', best: 'dd.best' },
  { id: 'cig', name: 'Çığ', sub: 'zıpla · takla at · kaç', bg: '#C9D3EE', card: '#4B4F8F', deep: '#2C2E5E', win: '#C98BA0', best: 'dd.cbest' },
  { id: null, name: 'Yakında', sub: 'sıradaki oyun yolda', bg: '#DDD2EA', card: '#6B5483', deep: '#3A2A45', win: '#7D6595', best: null }
];
var N = GAMES.length;
var BODY = ['#FF6A4D', '#3DB89E', '#F2B632', '#3A2A45'], SHADE = ['#D4432E', '#27806C', '#C98A12', '#1E1424'];

function lsGet(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function hex(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
function mix(a, b, t) { a = hex(a); b = hex(b); return 'rgb(' + ((a[0] + (b[0] - a[0]) * t) | 0) + ',' + ((a[1] + (b[1] - a[1]) * t) | 0) + ',' + ((a[2] + (b[2] - a[2]) * t) | 0) + ')'; }
function easeOutBack(t) { var c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
function easeSoft(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function easeIO(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

DD.menu = { start: function () {
  var stage = document.getElementById('stage');
  var cv = document.createElement('canvas');
  cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:none';
  stage.appendChild(cv);
  var ctx = cv.getContext('2d', { alpha: false });
  var W = 1, H = 1, DPR = 1, cw = 240, ch = 360, sp = 260, cyc = 300, hs = 60, dotGap = 34, btnGap = 30, btnH = 58;

  function layout() {
    var r = stage.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    var land = W > H;
    cw = Math.min(W * 0.72, H * (land ? 0.5 : 0.46), 380);
    ch = Math.min(H * (land ? 0.66 : 0.6), cw * 1.5);
    hs = Math.min(Math.min(W, H) * 0.17, H * 0.1);
    dotGap = land ? 18 : 34; btnGap = land ? 14 : 28; btnH = land ? 44 : 58;
    var top = hs + (land ? 26 : 56), under = dotGap + btnGap + btnH + (land ? 12 : 22);
    ch = Math.min(ch, H - top - under); cw = Math.min(cw, ch / 1.22);
    sp = cw * 1.1; cyc = clamp(H * 0.47, top + ch / 2, H - under - ch / 2);
  }
  layout();
  var ro = window.ResizeObserver ? new ResizeObserver(layout) : null; if (ro) ro.observe(stage);
  window.addEventListener('resize', layout);

  var idx0 = clamp(parseInt(lsGet('dd.last', '0'), 10) || 0, 0, N - 1);
  var pos = idx0, target = idx0, drag = null, shakeT = 0, launching = null, t = 0, raf = 0, alive = true, last = performance.now();
  var bests = GAMES.map(function (g) { return g.best ? (parseInt(lsGet(g.best, '0'), 10) || 0) : 0; });
  var shapes = []; for (var si = 0; si < 9; si++) shapes.push({ x: Math.random(), y: Math.random(), s: 14 + Math.random() * 30, k: (Math.random() * 3) | 0, r: Math.random() * 6, p: 0.15 + Math.random() * 0.5 });

  /* --- çizim yardımcıları --- */
  function rrect(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function sticker(txt, x, y, size, align, fill) {
    ctx.font = '800 ' + size + 'px ui-rounded, "SF Pro Rounded", "Nunito", system-ui, -apple-system, sans-serif';
    ctx.textAlign = align || 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, size * 0.2); ctx.strokeStyle = INK; ctx.strokeText(txt, x, y);
    ctx.fillStyle = fill || CREAM; ctx.fillText(txt, x, y);
  }
  function miniJelly(x, y, s, col, lv, sc) {
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    var h = s / 2, rad = s * 0.34;
    rrect(-h, -h, s, s, rad); ctx.fillStyle = SHADE[col]; ctx.fill(); ctx.save(); ctx.clip();
    rrect(-h - s * 0.05, -h - s * 0.07, s * 1.02, s * 0.98, rad); ctx.fillStyle = BODY[col]; ctx.fill(); ctx.restore();
    rrect(-h, -h, s, s, rad); ctx.lineWidth = Math.max(2.5, s * 0.07); ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.fillStyle = INK; var er = s * 0.065;
    ctx.beginPath(); ctx.ellipse(-s * 0.16, -s * 0.1, er, er * 1.4, 0, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.ellipse(s * 0.16, -s * 0.1, er, er * 1.4, 0, 0, 6.2832); ctx.fill();
    if (lv > 1) { ctx.font = '800 ' + (s * 0.3) + 'px ui-rounded, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(lv), 0, s * 0.22); }
    ctx.restore();
  }

  /* --- önizlemeler (pencere merkezi orijin) --- */
  function previewJole(w, h, tt) {
    var cols = 4, rows = 3, cell = Math.min(w / (cols + 0.5), h / (rows + 0.6)), ox = -cell * cols / 2, oy = -cell * rows / 2;
    var i, j;
    for (i = 0; i < rows; i++) for (j = 0; j < cols; j++) { rrect(ox + j * cell + cell * 0.06, oy + i * cell + cell * 0.06, cell * 0.88, cell * 0.88, cell * 0.22); ctx.fillStyle = '#E3CDA8'; ctx.fill(); }
    var T = 4.2, lt = (tt % T) / T, sf = lt < 0.08 ? easeOutBack(lt / 0.08) : (lt > 0.93 ? 1 - (lt - 0.93) / 0.07 : 1);
    function cx(c) { return ox + (c + 0.5) * cell; } function cy(r) { return oy + (r + 0.5) * cell; }
    var s = cell * 0.74;
    var mv = easeIO(clamp((lt - 0.25) / 0.14, 0, 1)), merged = lt > 0.39;
    var pop = merged ? 1 + 0.35 * Math.exp(-(lt - 0.39) * 22) * Math.cos((lt - 0.39) * 60) : 1;
    // tek turuncu ikiz → birleşir
    if (!merged) {
      miniJelly(cx(0), cy(1), s, 0, 1, sf); miniJelly(cx(2) + (cx(0) + cell - cx(2)) * mv + (mv > 0 ? 0 : 0), cy(1), s, 0, 1, sf);
    } else miniJelly(cx(1) - cell * 0.0 + (cx(0) - cx(1)) * 0 + 0, cy(1), s, 0, 2, sf * pop);
    // yeşil aşağı kayar
    var mv2 = easeIO(clamp((lt - 0.55) / 0.14, 0, 1));
    miniJelly(cx(3), cy(0) + (cy(2) - cy(0)) * mv2, s, 1, 1, sf);
    // sarı sola
    var mv3 = easeIO(clamp((lt - 0.72) / 0.14, 0, 1));
    miniJelly(cx(2) + (cx(1) - cx(2)) * mv3 + cell * 0, cy(2), s, 2, 1, sf);
  }
  function previewTepe(w, h, tt) {
    var x0 = -w / 2, y0 = -h / 2, i, x;
    ctx.fillStyle = '#C0EACF'; ctx.fillRect(x0, y0 + h * 0.55, w, h);
    ctx.fillStyle = '#FFF5D2'; ctx.beginPath(); ctx.arc(w * 0.18, -h * 0.2, h * 0.13, 0, 6.2832); ctx.fill();
    var layers = [['#68B7B0', 0.5, 0.18, 0.012, 0.3], ['#4A9C9A', 0.62, 0.16, 0.018, 0.55]];
    for (i = 0; i < 2; i++) {
      var L = layers[i]; ctx.fillStyle = L[0]; ctx.beginPath(); ctx.moveTo(x0, y0 + h);
      for (x = 0; x <= w; x += 8) ctx.lineTo(x0 + x, y0 + h * L[1] + Math.sin((x + tt * 40 * L[4]) * L[3]) * h * L[2] * 0.5);
      ctx.lineTo(x0 + w, y0 + h); ctx.closePath(); ctx.fill();
    }
    function gy(xx) { return y0 + h * 0.8 + Math.sin((xx + tt * 150) * 0.026) * h * 0.1; }
    ctx.fillStyle = '#1D5457'; ctx.beginPath(); ctx.moveTo(x0, y0 + h);
    for (x = 0; x <= w; x += 6) ctx.lineTo(x0 + x, gy(x));
    ctx.lineTo(x0 + w, y0 + h); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#EBD47C'; ctx.lineWidth = Math.max(3, h * 0.03); ctx.lineJoin = 'round'; ctx.beginPath();
    for (x = 0; x <= w; x += 6) { if (x) ctx.lineTo(x0 + x, gy(x) + 1.5); else ctx.moveTo(x0 + x, gy(x) + 1.5); }
    ctx.stroke();
    var bx = w * 0.32, r = h * 0.075, g1 = gy(bx), g2 = gy(bx + 4), sl = Math.atan2(g2 - g1, 4);
    var by = g1 - r * 1.05 - Math.max(0, Math.sin(tt * 2.3)) * h * 0.04;
    ctx.save(); ctx.translate(x0 + bx, by); ctx.rotate(sl);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.2832); ctx.fillStyle = '#D4432E'; ctx.fill(); ctx.save(); ctx.clip();
    ctx.beginPath(); ctx.arc(-r * 0.16, -r * 0.18, r, 0, 6.2832); ctx.fillStyle = '#FF6A4D'; ctx.fill(); ctx.restore();
    ctx.lineWidth = Math.max(2.5, r * 0.16); ctx.strokeStyle = INK; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.2832); ctx.stroke();
    ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(r * 0.18, -r * 0.1, r * 0.12, r * 0.18, 0, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.ellipse(r * 0.6, -r * 0.1, r * 0.12, r * 0.18, 0, 0, 6.2832); ctx.fill(); ctx.restore();
    // havada elmas
    var gxp = w * 0.04 + ((tt * 60) % (w * 0.9)) - w * 0.45;
    ctx.fillStyle = '#FFC83D'; ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(gxp, -h * 0.02 - 12); ctx.lineTo(gxp + 8, -h * 0.02); ctx.lineTo(gxp, -h * 0.02 + 12); ctx.lineTo(gxp - 8, -h * 0.02); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  function previewCig(w, h, tt) {
    var x0 = -w / 2, y0 = -h / 2, i, x;
    var sky = ctx.createLinearGradient(0, y0, 0, y0 + h * 0.8);
    sky.addColorStop(0, '#4A5A8C'); sky.addColorStop(0.55, '#C98BA0'); sky.addColorStop(1, '#FFD3A8');
    ctx.fillStyle = sky; ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = '#FFF1D6'; ctx.beginPath(); ctx.arc(w * 0.22, -h * 0.2, h * 0.09, 0, 6.2832); ctx.fill();
    [['#B795B0', 0.62, 0.34, 0.62, 8], ['#75658F', 0.74, 0.26, 0.45, 18]].forEach(function (L) {
      var cell = w * L[3], off = (tt * L[4]) % (cell * 2);
      ctx.fillStyle = L[0]; ctx.beginPath(); ctx.moveTo(x0, y0 + h);
      for (var k = -1; k < 6; k++) { var px = x0 + k * cell - off; ctx.lineTo(px, y0 + h * L[1]); ctx.lineTo(px + cell * 0.5, y0 + h * (L[1] - L[2] * (k % 2 ? 0.75 : 1))); }
      ctx.lineTo(x0 + w * 3, y0 + h); ctx.closePath(); ctx.fill();
    });
    function gy(xx) { return y0 + h * 0.64 + xx / w * h * 0.24 + Math.sin((xx + tt * 120) * 0.028) * h * 0.035; }
    ctx.fillStyle = '#343A5E';
    for (i = 0; i < 4; i++) {
      var tx = x0 + ((i * w * 0.34 - tt * 70) % (w * 1.36) + w * 1.36) % (w * 1.36) - w * 0.12, th = h * (0.14 + (i % 2) * 0.07), ty = gy(tx - x0) + 6;
      ctx.beginPath(); ctx.moveTo(tx, ty - th); ctx.lineTo(tx + th * 0.3, ty); ctx.lineTo(tx - th * 0.3, ty); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#FFF3EE'; ctx.beginPath(); ctx.moveTo(x0, y0 + h);
    for (x = 0; x <= w; x += 6) ctx.lineTo(x0 + x, gy(x));
    ctx.lineTo(x0 + w, y0 + h); ctx.closePath(); ctx.fill();
    // çığ bulutu
    ctx.fillStyle = '#E4DDF0';
    for (i = 0; i < 6; i++) { var r = h * (0.07 + (i % 3) * 0.022) + Math.sin(tt * 4 + i) * 2; ctx.beginPath(); ctx.arc(x0 + (i % 2) * w * 0.07 + Math.cos(tt * 3 + i) * 3, gy(0) - h * 0.1 + i * h * 0.07, r, 0, 6.2832); ctx.fill(); }
    // takla atan kayakçı
    var cyc = (tt % 2.4) / 2.4, air = cyc < 0.45 ? Math.sin(cyc / 0.45 * Math.PI) : 0, bx = w * 0.52, u = h / 200;
    var py = gy(bx) - air * h * 0.24, rot = air > 0 ? -cyc / 0.45 * 6.2832 : 0.16;
    ctx.strokeStyle = '#E9604F'; ctx.lineWidth = 4 * u; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0 + bx, py - 24 * u);
    ctx.quadraticCurveTo(x0 + bx - 18 * u, py - (28 + Math.sin(tt * 11) * 6) * u, x0 + bx - 40 * u, py - (20 + Math.sin(tt * 9) * 5) * u); ctx.stroke();
    ctx.save(); ctx.translate(x0 + bx, py - 12 * u); ctx.rotate(rot); ctx.translate(0, 12 * u);
    ctx.strokeStyle = '#1B1430'; ctx.lineWidth = 3.5 * u; ctx.beginPath(); ctx.moveTo(-17 * u, -3 * u); ctx.lineTo(-12 * u, 0); ctx.lineTo(13 * u, 0); ctx.lineTo(19 * u, -5 * u); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-6 * u, -2 * u); ctx.lineTo(0, -13 * u); ctx.lineTo(6 * u, -2 * u); ctx.stroke();
    ctx.strokeStyle = '#E9604F'; ctx.lineWidth = 8 * u; ctx.beginPath(); ctx.moveTo(0, -13 * u); ctx.lineTo(2 * u, -23 * u); ctx.stroke();
    ctx.fillStyle = '#F2C4A4'; ctx.beginPath(); ctx.arc(3 * u, -30 * u, 4.8 * u, 0, 6.2832); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#fff';
    for (i = 0; i < 16; i++) { ctx.beginPath(); ctx.arc(x0 + ((i * 53 - tt * 24) % w + w) % w, y0 + (i * 37 + tt * 30) % (h * 0.8), 1 + (i % 3) * 0.6, 0, 6.2832); ctx.fill(); }
  }
  var PREVIEW = { jole: previewJole, tepe: previewTepe, cig: previewCig };
  function previewMystery(w, h, tt) {
    ctx.setLineDash([10, 10]); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,246,230,0.5)';
    rrect(-w * 0.4, -h * 0.4, w * 0.8, h * 0.8, 18); ctx.stroke(); ctx.setLineDash([]);
    var b = Math.abs(Math.sin(tt * 2.4));
    sticker('?', 0, h * 0.14 - b * h * 0.1, h * 0.5, 'center');
    ctx.fillStyle = INK; ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.ellipse(0, h * 0.22, h * 0.1 * (1 - b * 0.4), h * 0.025, 0, 0, 6.2832); ctx.fill(); ctx.globalAlpha = 1;
  }

  function drawCard(i, d) {
    var g = GAMES[i], ad = Math.abs(d); if (ad > 2.2) return;
    var sc = 1 - 0.14 * Math.min(1, ad), x = W / 2 + d * sp, y = cyc + Math.min(1, ad) * 16;
    var intro = 1 - Math.pow(1 - clamp((t - Math.min(2, ad) * 0.07) / 0.6, 0, 1), 3); y += (1 - intro) * 46; sc *= 0.94 + 0.06 * intro;
    if (!g.id && ad < 0.5 && shakeT > 0) x += Math.sin(shakeT * 40) * 9 * shakeT;
    if (launching && launching.i === i) sc *= 1 + easeSoft(clamp(launching.t * 2.5, 0, 1)) * 0.03;
    ctx.save(); ctx.translate(x, y); ctx.rotate(d * 0.07); ctx.scale(sc, sc);
    rrect(-cw / 2 + 9, -ch / 2 + 11, cw, ch, 30); ctx.fillStyle = INK; ctx.fill();
    rrect(-cw / 2, -ch / 2, cw, ch, 30); ctx.fillStyle = g.card; ctx.fill(); ctx.lineWidth = 4.5; ctx.strokeStyle = INK; ctx.stroke();
    var wx = -cw / 2 + 16, wy = -ch / 2 + 16, ww = cw - 32, wh = ch * 0.56;
    rrect(wx, wy, ww, wh, 22); ctx.fillStyle = g.win; ctx.fill();
    ctx.save(); rrect(wx, wy, ww, wh, 22); ctx.clip(); ctx.translate(0, wy + wh / 2 + 0);
    ctx.translate(-d * cw * 0.12, 0);
    var pt = t + i * 1.3;
    (PREVIEW[g.id] || previewMystery)(ww, wh, pt);
    ctx.restore();
    rrect(wx, wy, ww, wh, 22); ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke();
    var ty = wy + wh + ch * 0.13;
    sticker(g.name, 0, ty, cw * 0.125, 'center');
    ctx.font = '700 ' + (cw * 0.052) + 'px ui-rounded, "SF Pro Rounded", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = CREAM;
    ctx.fillText(g.sub, 0, ty + cw * 0.085);
    if (g.best && bests[i] > 0) {
      var tw = cw * 0.4, bh = cw * 0.1, by = ch / 2 - bh - 14;
      rrect(-tw / 2, by, tw, bh, bh / 2); ctx.fillStyle = g.deep; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
      ctx.font = '800 ' + (bh * 0.52) + 'px ui-rounded, system-ui, sans-serif'; ctx.fillStyle = '#FFC83D'; ctx.textBaseline = 'middle';
      ctx.fillText('en iyi ' + bests[i], 0, by + bh / 2 + 1); ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();
  }

  var btnRect = { x: 0, y: 0, w: 0, h: 0 };
  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    var dt = (now - last) / 1000; last = now; if (!(dt > 0)) return; if (dt > 0.05) dt = 0.05;
    t += dt; if (shakeT > 0) shakeT = Math.max(0, shakeT - dt * 3);
    if (!drag) pos += (target - pos) * (1 - Math.exp(-dt * 11));
    var near = clamp(Math.round(pos), 0, N - 1), i;

    // arka plan: kartlar arası düz renk geçişi
    var f = clamp(pos, 0, N - 1), a = Math.floor(f), b = Math.min(N - 1, a + 1), ft = f - a;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = mix(GAMES[a].bg, GAMES[b].bg, ft); ctx.fillRect(0, 0, W, H);
    // süzülen düz şekiller
    for (i = 0; i < shapes.length; i++) {
      var sh = shapes[i], sx = ((sh.x * (W + 120) - pos * 60 * sh.p * 3 + t * 6 * sh.p) % (W + 120) + W + 120) % (W + 120) - 60;
      var sy = sh.y * H + Math.sin(t * 0.6 + sh.r) * 8;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(sh.r + t * 0.1 * sh.p);
      ctx.fillStyle = ctx.strokeStyle = mix(mixHex(GAMES[a].bg, GAMES[a].card, 0.24), mixHex(GAMES[b].bg, GAMES[b].card, 0.24), ft);
      var q = sh.s * 0.5;
      if (sh.k === 0) {          // yaprak
        ctx.beginPath(); ctx.moveTo(-q, 0); ctx.quadraticCurveTo(0, -q * 0.9, q, 0); ctx.quadraticCurveTo(0, q * 0.9, -q, 0); ctx.fill();
        ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-q * 1.35, 0); ctx.lineTo(-q * 0.6, 0); ctx.stroke();
      } else if (sh.k === 1) {   // minik jöle
        ctx.beginPath(); ctx.moveTo(-q * 0.8, q * 0.55); ctx.bezierCurveTo(-q * 0.9, -q * 0.9, q * 0.9, -q * 0.9, q * 0.8, q * 0.55); ctx.quadraticCurveTo(0, q * 0.85, -q * 0.8, q * 0.55); ctx.fill();
      } else {                   // elmas
        ctx.beginPath(); ctx.moveTo(0, -q); ctx.lineTo(q * 0.66, 0); ctx.lineTo(0, q); ctx.lineTo(-q * 0.66, 0); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }

    // başlık
    sticker('DD', W / 2, cyc - ch / 2 - (W > H ? 14 : 24), hs, 'center');

    // kartlar (uzaktan yakına)
    var order = GAMES.map(function (_, k) { return k; }).sort(function (p, q) { return Math.abs(q - pos) - Math.abs(p - pos); });
    for (i = 0; i < order.length; i++) drawCard(order[i], order[i] - pos);

    // noktalar
    var dy = cyc + ch / 2 + dotGap;
    for (i = 0; i < N; i++) {
      var act = clamp(1 - Math.abs(i - pos), 0, 1), dw = 9 + act * 20, dx = W / 2 + (i - (N - 1) / 2) * 30;
      rrect(dx - dw / 2, dy - 5, dw, 10, 5); ctx.fillStyle = act > 0.5 ? INK : mix('#FFFFFF', '#241629', 0.35); ctx.fill();
    }

    // oyna düğmesi
    var g = GAMES[near], bw = Math.min(cw * 0.78, 260), bh2 = btnH, bxx = W / 2 - bw / 2, byy = dy + btnGap;
    btnRect.x = bxx; btnRect.y = byy; btnRect.w = bw; btnRect.h = bh2;
    var pulse = g.id ? 1 + Math.sin(t * 3.2) * 0.015 : 1;
    ctx.save(); ctx.translate(W / 2, byy + bh2 / 2); ctx.scale(pulse, pulse);
    rrect(-bw / 2 + 5, -bh2 / 2 + 7, bw, bh2, bh2 / 2); ctx.fillStyle = INK; ctx.fill();
    rrect(-bw / 2, -bh2 / 2, bw, bh2, bh2 / 2); ctx.fillStyle = g.id ? '#FFC83D' : '#CFC6BC'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke();
    ctx.font = '800 26px ui-rounded, "SF Pro Rounded", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = INK;
    ctx.fillText(g.id ? 'oyna' : 'yakında', 0, 1); ctx.textBaseline = 'alphabetic';
    ctx.restore();

    // açılış geçişi: kartın penceresi yumuşakça tüm ekrana açılır
    if (launching) {
      launching.t = Math.min(1, launching.t + dt / 0.62); drawLaunch(launching.i, launching.t);
      if (launching.t >= 1 && !launching.done) { launching.done = true; DD.launch(GAMES[launching.i].id, GAMES[launching.i].bg); }
    }
  }
  function drawLaunch(i, lt) {
    var g = GAMES[i], e = easeSoft(lt), sc = 1.03;
    var ww = (cw - 32) * sc, wh = ch * 0.56 * sc, wx = W / 2 - ww / 2, wy = cyc + (-ch / 2 + 16) * sc;
    var x = wx * (1 - e), y = wy * (1 - e), w = ww + (W - ww) * e, h = wh + (H - wh) * e, rad = 22 * (1 - e) + 0.01;
    ctx.save();
    ctx.globalAlpha = 0.35 * e; ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    rrect(x, y, w, h, rad); ctx.fillStyle = g.win; ctx.fill(); ctx.clip();
    ctx.translate(x + w / 2, y + h / 2);
    var z = 1 + e * (Math.max(1, Math.min(W / ww, H / wh)) - 1); ctx.scale(z, z);
    var pt2 = t + i * 1.3;
    if (g.id === 'tepe') previewTepe(ww, Math.max(wh, h / z), pt2); else PREVIEW[g.id](ww, wh, pt2);
    ctx.restore();
    // sonda oyunun zemin rengine erir
    var k = easeSoft(clamp((lt - 0.45) / 0.55, 0, 1));
    ctx.globalAlpha = k; rrect(x, y, w, h, rad); ctx.fillStyle = g.bg; ctx.fill(); ctx.globalAlpha = 1;
  }
  function mixHex(a, b, tt) { var A = hex(a), B = hex(b); var r = (A[0] + (B[0] - A[0]) * tt) | 0, g2 = (A[1] + (B[1] - A[1]) * tt) | 0, bl = (A[2] + (B[2] - A[2]) * tt) | 0; return '#' + ((1 << 24) | (r << 16) | (g2 << 8) | bl).toString(16).slice(1); }

  /* --- giriş --- */
  function pt(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function launch(i) {
    if (!GAMES[i].id) { shakeT = 1; return; }
    lsSet('dd.last', String(i)); launching = { i: i, t: 0 };
  }
  cv.addEventListener('pointerdown', function (e) {
    e.preventDefault(); if (launching) return;
    var p = pt(e); drag = { x: p.x, y: p.y, t: performance.now(), startPos: pos, lx: p.x, lt: performance.now(), v: 0, moved: 0 };
    try { cv.setPointerCapture(e.pointerId); } catch (er) {}
  }, { passive: false });
  cv.addEventListener('pointermove', function (e) {
    if (!drag) return; var p = pt(e), now = performance.now(), dx = p.x - drag.x;
    drag.moved = Math.max(drag.moved, Math.abs(dx) + Math.abs(p.y - drag.y));
    var np = drag.startPos - dx / sp;
    if (np < 0) np *= 0.35; else if (np > N - 1) np = N - 1 + (np - (N - 1)) * 0.35;
    pos = np;
    var dts = Math.max(1, now - drag.lt) / 1000; drag.v = drag.v * 0.6 + ((drag.lx - p.x) / sp / dts) * 0.4; drag.lx = p.x; drag.lt = now;
  });
  function release(e) {
    if (!drag) return; var d = drag; drag = null; var p = pt(e);
    if (d.moved < 10 && performance.now() - d.t < 400) {
      var near = clamp(Math.round(pos), 0, N - 1);
      if (p.x > btnRect.x && p.x < btnRect.x + btnRect.w && p.y > btnRect.y && p.y < btnRect.y + btnRect.h) { launch(near); return; }
      var rel = (p.x - W / 2) / sp + near;
      if (Math.abs(p.y - cyc) < ch / 2 + 20) {
        if (Math.abs(p.x - W / 2) < cw / 2) launch(near);
        else target = clamp(rel > near ? near + 1 : near - 1, 0, N - 1);
        return;
      }
      target = near; return;
    }
    var tg = Math.round(pos + clamp(d.v, -6, 6) * 0.18);
    target = clamp(tg, Math.max(0, Math.round(d.startPos) - 1), Math.min(N - 1, Math.round(d.startPos) + 1));
  }
  cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  function onKey(e) {
    if (launching) return;
    if (e.key === 'ArrowLeft') target = clamp(Math.round(target) - 1, 0, N - 1);
    else if (e.key === 'ArrowRight') target = clamp(Math.round(target) + 1, 0, N - 1);
    else if (e.key === 'Enter') launch(clamp(Math.round(pos), 0, N - 1));
  }
  window.addEventListener('keydown', onKey);

  raf = requestAnimationFrame(frame);
  return function stop() {
    alive = false; cancelAnimationFrame(raf); if (ro) ro.disconnect();
    window.removeEventListener('resize', layout); window.removeEventListener('keydown', onKey);
    if (cv.parentNode) cv.parentNode.removeChild(cv);
  };
} };

/* --- denetleyici: her ekran değişimi bir perdenin altında yapılır --- */
var stopCurrent = null, busy = false;
var veil = document.createElement('div');
veil.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:var(--full-h,100%);z-index:10;opacity:0;pointer-events:none';
document.body.appendChild(veil);
function fadeVeil(to, ms, done) {
  veil.style.transition = 'opacity ' + ms + 'ms cubic-bezier(.45,0,.25,1)';
  void veil.offsetWidth; veil.style.opacity = to;
  setTimeout(done, ms + 20);
}
function mount(start) {
  if (stopCurrent) stopCurrent();
  stopCurrent = start();
  var el = document.getElementById('stage').lastElementChild;
  if (el && el.animate) el.animate([{ transform: 'scale(1.035)' }, { transform: 'scale(1)' }], { duration: 650, easing: 'cubic-bezier(.2,.7,.2,1)' });
}
function reveal() {
  // oyun ilk karesini çizdikten sonra perdeyi kaldır
  requestAnimationFrame(function () { requestAnimationFrame(function () {
    fadeVeil(0, 480, function () { busy = false; veil.style.pointerEvents = 'none'; });
  }); });
}
function go(start, color, coverMs) {
  if (busy) return;
  busy = true; veil.style.pointerEvents = 'auto'; veil.style.background = color;
  fadeVeil(1, coverMs, function () { mount(start); reveal(); });
}
DD.home = function () {
  if (!stopCurrent) { mount(DD.menu.start); return; }
  go(DD.menu.start, '#241629', 280);
};
DD.launch = function (id, color) { go(DD.games[id].start, color || '#241629', 90); };
DD.home();
})();
