// Three moving propaganda posters, drawn on a 1280 x 720 canvas. SCENES[name](g, t): t in seconds.
const RED = '#b3231b', DEEP = '#7d1512', HOT = '#d8402a', CREAM = '#f0dcb4', SAND = '#e3b981', INK = '#1d1512', GREY = '#5d5650', PALE = '#cfc0a2';
const TAU = Math.PI * 2;
const poly = (g, c, pts) => { g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
const path = (g, c, d) => { g.fillStyle = c; g.fill(PATHS[d] ??= new Path2D(d)); };
const PATHS = {};
const disc = (g, c, x, y, r) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const grad = (g, x0, y0, x1, y1, ...stops) => { const a = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => a.addColorStop(i / (stops.length - 1), s)); return a; };
function star(g, c, x, y, r, turn = 0) { const p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + turn + (i * Math.PI) / 5, q = i % 2 ? r * 0.4 : r; p.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); } poly(g, c, p); }
const ease = (x) => x * x * (3 - 2 * x), clamp = (x) => Math.max(0, Math.min(1, x));
const seeded = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

function rays(g, x, y, t, a, b, n = 18, r = 1700) {
  g.fillStyle = a; g.fillRect(0, 0, 1280, 720);
  g.fillStyle = b; g.beginPath();
  for (let i = 0; i < n; i++) { const u = (i / n) * TAU + t * 0.03; g.moveTo(x, y); g.arc(x, y, r, u, u + Math.PI / n); }
  g.fill();
}
/** A flag on a pole, its cloth rippling away from the wind. */
function flag(g, x, y, h, w, t, c = RED, dark = DEEP, lean = 0.12, mark = true) {
  g.save(); g.translate(x, y); g.rotate(lean);
  g.fillStyle = '#4b2c1a'; g.fillRect(-2.5, -h, 5, h);
  const H = w * 0.62, wave = (u) => Math.sin(u * 5.2 - t * 4.2) * u * w * 0.075, N = 14;
  g.fillStyle = c; g.beginPath(); g.moveTo(0, -h);
  for (let i = 0; i <= N; i++) g.lineTo((i / N) * w, -h + wave(i / N) - (i / N) * w * 0.05);
  for (let i = N; i >= 0; i--) g.lineTo((i / N) * w, -h + H + wave(i / N - 0.08) - (i / N) * w * 0.05);
  g.fill();
  g.fillStyle = dark; // the folds
  for (const k of [0.3, 0.62, 0.92]) { const u = ((k - t * 0.42) % 0.9 + 0.9) % 0.9 + 0.05; g.beginPath(); g.moveTo(u * w, -h + wave(u) - u * w * 0.05); g.quadraticCurveTo((u + 0.05) * w, -h + H * 0.5, u * w - w * 0.03, -h + H + wave(u - 0.08) - u * w * 0.05); g.lineTo((u + 0.075) * w, -h + H + wave(u) - u * w * 0.05); g.quadraticCurveTo((u + 0.1) * w, -h + H * 0.5, (u + 0.045) * w, -h + wave(u) - u * w * 0.05); g.fill(); }
  if (mark) star(g, '#f2c14b', w * 0.2, -h + H * 0.36 + wave(0.2), w * 0.09);
  star(g, '#f2c14b', 0, -h - 6, 7);
  g.restore();
}
/** A Stalin-era tower: stepped, with a spire and a star. */
function tower(g, x, base, s, c, lit = null) {
  const r = (dx, w, h, y) => { g.fillStyle = c; g.fillRect(x + (dx - w / 2) * s, base - (y + h) * s, w * s, h * s); };
  r(0, 190, 60, 0); r(0, 130, 120, 0); r(-78, 26, 86, 0); r(78, 26, 86, 0); r(0, 84, 190, 0); r(-34, 16, 214, 0); r(34, 16, 214, 0); r(0, 50, 236, 0); r(0, 26, 262, 0);
  poly(g, c, [[x - 11 * s, base - 260 * s], [x, base - 356 * s], [x + 11 * s, base - 260 * s]]);
  for (const k of [-78, 78]) poly(g, c, [[x + (k - 13) * s, base - 86 * s], [x + k * s, base - 118 * s], [x + (k + 13) * s, base - 86 * s]]);
  star(g, HOT, x, base - 362 * s, 11 * s);
  if (lit) { g.fillStyle = lit; for (let i = 0; i < 46; i++) if (seeded(i + x) > 0.45) g.fillRect(x + (-38 + (i % 8) * 10.4) * s, base - (24 + Math.floor(i / 8) * 28) * s, 4 * s, 9 * s); }
}
/** Old film: grain, dust, a scratch, a flicker, dark corners. */
const GRAIN = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), d = g.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() < 0.5 ? 0 : 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = Math.random() * 26; } g.putImageData(d, 0, 0); return c; })();
const EDGE = (() => { const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d'), a = g.createRadialGradient(160, 90, 70, 160, 90, 190); a.addColorStop(0, 'rgba(20,8,4,0)'); a.addColorStop(1, 'rgba(20,8,4,.62)'); g.fillStyle = a; g.fillRect(0, 0, 320, 180); return c; })();
function film(g, t) {
  const f = Math.floor(t * 14), ox = seeded(f) * 256, oy = seeded(f + 9) * 256;
  for (let x = -ox; x < 1280; x += 256) for (let y = -oy; y < 720; y += 256) g.drawImage(GRAIN, Math.round(x), Math.round(y));
  g.drawImage(EDGE, 0, 0, 1280, 720);
  g.fillStyle = `rgba(255,236,200,${seeded(f + 3) * 0.05})`; g.fillRect(0, 0, 1280, 720);
  if (seeded(Math.floor(t * 2)) > 0.55) { g.fillStyle = 'rgba(255,240,215,.16)'; g.fillRect(seeded(Math.floor(t * 2) + 5) * 1280 + seeded(f) * 3, 0, 1.3, 720); }
  if (seeded(f + 17) > 0.8) disc(g, 'rgba(20,10,5,.55)', seeded(f + 1) * 1280, seeded(f + 2) * 720, 1 + seeded(f + 4) * 3);
}
/** Lettering on a slanted ribbon. */
function ribbon(g, text, x, y, size, turn, slide, c = RED, ink = CREAM) {
  g.save(); g.translate(x, y); g.rotate(turn);
  g.font = `700 ${size}px Oswald, "Arial Narrow", sans-serif`;
  const w = g.measureText(text).width + size * 1.4;
  g.beginPath(); g.rect(-10, -size, (w + 20) * slide, size * 2); g.clip();
  poly(g, 'rgba(20,8,4,.35)', [[6, -size * 0.72 + 9], [w + 6, -size * 0.72 + 9], [w - size * 0.3, size * 0.72 + 9], [6, size * 0.72 + 9]]);
  poly(g, c, [[0, -size * 0.72], [w, -size * 0.72], [w - size * 0.35, size * 0.72], [0, size * 0.72]]);
  g.fillStyle = ink; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(text, size * 0.45, size * 0.04);
  g.restore();
}

// ---- the leader, and the troops marching ---------------------------------------------------------------------
const SOLDIERS = {};
/** One soldier marching left, drawn once for each of 12 steps. */
function soldier(step, coat, dark, skin) {
  const key = step + coat;
  if (SOLDIERS[key]) return SOLDIERS[key];
  const c = SOLDIERS[key] = document.createElement('canvas'); c.width = 150; c.height = 230;
  const g = c.getContext('2d'), a = Math.sin((step / 12) * TAU), limb = (x, y, u, l1, l2, bend, w, col, boot) => {
    const kx = x - Math.sin(u) * l1, ky = y + Math.cos(u) * l1, v = u - bend, ex = kx - Math.sin(v) * l2, ey = ky + Math.cos(v) * l2;
    g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(kx, ky); g.lineTo(ex, ey); g.stroke();
    if (boot) { g.strokeStyle = INK; g.lineWidth = w * 1.05; g.beginPath(); g.moveTo(kx + (ex - kx) * 0.25, ky + (ey - ky) * 0.25); g.lineTo(ex, ey); g.lineTo(ex - 13, ey + 1); g.stroke(); }
    return [ex, ey];
  };
  g.translate(82, 14 - Math.abs(a) * 3);
  limb(0, 118, -a * 0.6, 42, 42, Math.max(0, a) * 0.7, 15, dark, true);
  limb(2, 62, a * 0.6, 28, 26, -0.5, 12, dark);
  limb(0, 118, a * 0.62, 42, 42, Math.max(0, -a) * 0.7, 16, coat, true);
  path(g, coat, 'M-20 52 Q0 42 20 52 L24 96 L32 148 Q6 158 -24 148 L-17 96 Z');
  path(g, dark, 'M6 47 Q18 48 20 52 L24 96 L32 148 Q22 153 12 153 L10 96 Z');
  g.fillStyle = '#3a2417'; g.fillRect(-18, 92, 42, 7);
  g.strokeStyle = '#3a2417'; g.lineWidth = 4; g.beginPath(); g.moveTo(-14, 54); g.lineTo(20, 92); g.stroke();
  g.save(); g.translate(14, 74); g.rotate(0.2); g.fillStyle = '#4a2c18'; g.fillRect(-3, -48, 8, 74); g.fillStyle = '#23201e'; g.fillRect(-1, -92, 4, 50); poly(g, '#d9d2c4', [[-1, -92], [1, -128], [3, -92]]); g.restore();
  limb(-4, 62, -a * 0.35 - 0.2, 26, 24, 1.5, 12, coat);
  path(g, skin, 'M-12 24 Q-16 34 -11 42 Q-2 48 8 42 L9 24 Z');
  path(g, dark, 'M-18 27 Q-18 4 2 3 Q22 4 21 28 L15 26 Q2 21 -18 27 Z');
  path(g, coat, 'M-18 27 Q-18 4 2 3 Q8 4 9 6 Q-7 8 -9 25 Z');
  star(g, HOT, -8, 17, 5);
  g.fillStyle = INK; g.fillRect(-11, 28, 4, 3); g.fillRect(-13, 27, 8, 1.4); path(g, skin, 'M-13 29 L-17 35 L-12 36 Z');
  return c;
}
const FRAME = (t, k) => ((Math.floor((t * 1.05 + k) * 12) % 12) + 12) % 12;
function troops(g, t, y, size, gap, speed, coat, dark, skin, off) {
  const w = 150 * size, h = 230 * size, shift = (t * speed + off) % gap;
  for (let x = 1280 + gap; x > -w - gap; x -= gap) g.drawImage(soldier(FRAME(t, 0), coat, dark, skin), x - shift, y - h, w, h);
}
function leader(g, t) {
  g.save(); g.translate(0, Math.sin(t * 0.9) * 2);
  // The coat: light from the left, a shadow side to the right.
  path(g, '#4a4642', 'M742 720 L752 470 Q756 372 846 336 L906 316 L1010 322 Q1104 344 1124 440 L1168 720 Z');
  path(g, '#34302d', 'M968 326 L1010 322 Q1104 344 1124 440 L1168 720 L1010 720 Q1046 520 968 326 Z');
  path(g, '#67625b', 'M752 470 Q756 372 846 336 L880 326 Q812 392 806 520 L800 720 L742 720 Z');
  // The far arm, down, in a pocket.
  path(g, '#2a2624', 'M1064 372 Q1118 392 1130 460 L1150 596 Q1130 626 1096 612 L1070 470 Z');
  path(g, '#1d1a19', 'M1070 470 L1096 612 L1086 612 L1056 470 Z');
  // Buttons and the fall of the coat.
  g.strokeStyle = '#2a2624'; g.lineWidth = 4; g.beginPath(); g.moveTo(902, 392); g.quadraticCurveTo(912, 540, 900, 720); g.stroke();
  for (const [y, x] of [[430, 880], [500, 884], [570, 884], [640, 882]]) { disc(g, '#1d1a19', x + 1, y + 2, 8); disc(g, '#d6b26a', x, y, 7); }
  // The collar and a star on it.
  path(g, '#2a2624', 'M858 336 L884 300 L972 300 L1000 332 L934 398 Z');
  path(g, '#7a746b', 'M858 336 L884 300 L932 372 L912 408 Z');
  path(g, '#57524c', 'M1000 332 L972 300 L934 372 L946 410 Z');
  star(g, '#d6b26a', 890, 350, 9);
  // The head, looking the way the arm points.
  path(g, '#a9794f', 'M880 250 L968 240 L980 318 Q930 352 890 314 Z');
  path(g, '#d9a878', 'M856 170 Q848 196 846 210 L828 236 Q826 244 842 246 L846 262 Q842 270 850 276 Q848 300 870 308 Q906 314 944 288 L974 236 L980 168 Z');
  path(g, '#b98556', 'M914 170 Q924 226 902 262 Q894 294 906 306 Q930 300 944 288 L974 236 L980 168 Z');
  path(g, '#c08d5e', 'M948 204 Q966 196 968 218 Q968 240 952 246 Z');
  path(g, '#2a201b', 'M826 258 Q838 246 858 250 Q884 254 896 272 Q878 268 862 270 Q844 276 830 270 Q824 264 826 258 Z'); // the moustache
  path(g, '#3a2c25', 'M842 262 Q858 256 888 266 Q872 266 858 268 Z');
  path(g, '#2a201b', 'M852 200 Q868 188 894 198 L892 204 Q870 196 853 206 Z');
  path(g, '#2a201b', 'M860 214 Q870 208 884 214 Q872 220 860 214 Z');
  path(g, '#2a201b', 'M936 168 Q980 160 984 190 Q984 236 966 252 L962 214 Q948 200 940 206 Z'); // hair and sideburn
  g.strokeStyle = '#a06d42'; g.lineWidth = 3; g.beginPath(); g.moveTo(876, 236); g.quadraticCurveTo(888, 252, 898, 258); g.stroke();
  // The cap.
  path(g, '#1b1715', 'M806 176 Q840 158 900 160 L900 174 Q846 176 820 190 Q806 186 806 176 Z');
  path(g, '#8c2018', 'M846 150 Q910 134 990 152 L988 178 Q912 158 848 172 Z');
  path(g, '#6a655d', 'M830 126 Q850 92 924 88 Q1006 90 1018 128 Q1016 148 990 156 Q910 138 846 154 Q828 146 830 126 Z');
  path(g, '#4a4642', 'M930 88 Q1006 90 1018 128 Q1016 148 990 156 Q960 148 936 146 Q960 116 930 88 Z');
  star(g, '#f2c14b', 866, 148, 13); star(g, RED, 866, 148, 8);
  // The arm, held out over everyone, never quite still.
  g.save(); g.translate(836, 398); g.rotate(-0.035 + Math.sin(t * 0.7) * 0.022);
  path(g, '#2a2624', 'M10 62 Q-120 58 -262 6 L-266 -16 L-240 -44 L0 -46 Z');
  path(g, '#5d5750', 'M22 44 Q-110 34 -258 -6 L-268 -48 Q-150 -58 10 -62 Q56 -30 22 44 Z');
  path(g, '#7a746b', 'M10 -62 Q-150 -58 -268 -48 L-264 -30 Q-130 -34 20 -30 Z');
  path(g, '#34302d', 'M-240 -51 L-270 -48 L-260 -4 L-232 2 Z');
  path(g, '#d9a878', 'M-266 -44 Q-300 -52 -330 -50 L-404 -56 Q-414 -52 -404 -46 L-356 -38 L-398 -34 Q-406 -28 -396 -24 L-346 -20 L-372 -14 Q-376 -6 -364 -6 L-318 -4 Q-286 4 -262 -8 Z');
  path(g, '#b98556', 'M-346 -20 L-372 -14 Q-376 -6 -364 -6 L-318 -4 Q-286 4 -262 -8 L-263 -18 Q-300 -8 -346 -20 Z');
  path(g, '#c89566', 'M-318 -48 Q-322 -70 -306 -78 Q-296 -78 -298 -66 L-284 -46 Z');
  g.restore();
  g.restore();
}
function parade(g, t) {
  rays(g, 930, 240, t, '#e9b873', '#f2d59d');
  g.fillStyle = grad(g, 0, 330, 0, 720, 'rgba(216,64,42,0)', 'rgba(179,35,27,.75)'); g.fillRect(0, 330, 1280, 390);
  // The great banner behind him, breathing in the wind.
  const s = (k) => Math.sin(t * 1.1 + k) * 12;
  g.fillStyle = grad(g, 420, 0, 1280, 500, '#c42a1e', '#8c1713'); g.beginPath(); g.moveTo(500, -20); g.bezierCurveTo(640 + s(0), 90, 560 + s(1), 250, 760, 560); g.lineTo(1300, 640); g.lineTo(1300, -20); g.fill();
  for (const [x, k] of [[640, 0], [1080, 1.3], [1210, 2.4]]) { g.fillStyle = 'rgba(70,8,8,.3)'; g.beginPath(); g.moveTo(x, -20); g.bezierCurveTo(x + 90 + s(k), 160, x - 20 + s(k + 1), 330, x + 170, 640); g.lineTo(x + 225, 640); g.bezierCurveTo(x + 60 + s(k + 1), 330, x + 160 + s(k), 160, x + 60, -20); g.fill(); }
  star(g, '#e8b04a', 1120, 120, 62); star(g, '#a11d17', 1120, 120, 46);
  tower(g, 150, 560, 0.86, '#c9562f'); tower(g, 360, 560, 0.5, '#d4743f'); 
  g.fillStyle = '#c9562f'; g.fillRect(0, 520, 620, 60); for (let x = 0; x < 620; x += 26) { g.fillRect(x, 508, 15, 14); }
  for (let i = 0; i < 9; i++) { const x = ((t * 42 + i * 0) % 1500) - 220 + (i % 3) * 70 - Math.floor(i / 3) * 90, y = 120 + (i % 3) * 30 + Math.floor(i / 3) * 14; poly(g, '#7a2a1a', [[x + 20, y], [x + 6, y - 2], [x + 2, y - 16], [x - 4, y - 16], [x - 3, y - 2], [x - 16, y - 1], [x - 20, y - 6], [x - 20, y + 6], [x - 16, y + 1], [x - 3, y + 2], [x - 4, y + 16], [x + 2, y + 16], [x + 6, y + 2]]); }
  leader(g, t);
  for (let i = 0; i < 9; i++) flag(g, ((1420 - i * 168 - t * 26) % 1512 + 1512) % 1512 - 130, 640 - (i % 2) * 16, 170 + (i % 3) * 18, 130, t + i * 0.7, i % 2 ? '#c42a1e' : '#a81f18', '#6f110e', -0.1);
  troops(g, t, 640, 0.52, 40, 26, '#8a5a3c', '#5d3423', '#c08d5e', 0);
  g.fillStyle = 'rgba(125,21,18,.35)'; g.fillRect(0, 520, 1280, 200);
  troops(g, t, 706, 0.8, 66, 46, '#6b5a44', '#43372a', '#c99a6b', 20);
  troops(g, t, 800, 1.18, 108, 74, '#4a4033', '#2b241d', '#d9a878', 50);
}

// ---- airships over the city ------------------------------------------------------------------------------------
function airship(g, x, y, s, t, name, turn = -0.1, dim = 0) {
  g.save(); g.translate(x, y + Math.sin(t * 0.6 + x * 0.002) * 6 * s); g.rotate(turn); g.scale(s, s);
  const hull = 'M-250 0 C-236 -66 -70 -92 60 -84 C180 -76 262 -34 276 0 C262 34 180 76 60 84 C-70 92 -236 66 -250 0 Z';
  for (const k of [1, -1]) poly(g, k > 0 ? '#6f110e' : RED, [[180, k * 40], [292, k * 108], [318, k * 100], [292, k * 6]]);
  g.fillStyle = grad(g, 0, -90, 0, 90, '#f6e2b8', '#cf9d68', '#7a4a34'); g.fill(PATHS[hull] ??= new Path2D(hull));
  g.save(); g.clip(PATHS[hull]);
  g.strokeStyle = 'rgba(90,45,30,.4)'; g.lineWidth = 2.5; for (const k of [-0.75, -0.42, -0.1, 0.24, 0.58]) { g.beginPath(); g.moveTo(-250, 0); g.bezierCurveTo(-200, 120 * k, 160, 124 * k, 276, 0); g.stroke(); }
  g.fillStyle = 'rgba(60,20,12,.32)'; g.beginPath(); g.moveTo(-250, 6); g.bezierCurveTo(-160, 60, 160, 56, 276, 4); g.lineTo(276, 100); g.lineTo(-250, 100); g.fill();
  g.restore();
  poly(g, HOT, [[190, -8], [308, -5], [308, 5], [190, 8]]);
  star(g, RED, -160, -8, 30); g.fillStyle = RED; g.font = '700 58px Oswald, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 20, -10);
  path(g, '#3a2018', 'M-90 86 L50 86 L38 116 L-74 116 Z'); g.fillStyle = '#ffd98a'; for (let i = 0; i < 6; i++) g.fillRect(-70 + i * 18, 94, 10, 9);
  for (const k of [-126, 86]) { g.fillStyle = '#3a2018'; g.fillRect(k, 82, 26, 13); g.fillStyle = 'rgba(40,20,14,.45)'; const p = Math.abs(Math.sin(t * 21 + k)); g.fillRect(k - 6, 88 - 26 * p, 4, 52 * p); }
  g.restore();
  if (dim) { /* (far ones are drawn smaller and first; the haze goes over them) */ }
}
function blimps(g, t) {
  g.fillStyle = grad(g, 0, 0, 0, 720, '#8f1b16', '#d8552f', '#f0b46a', '#f6d9a0'); g.fillRect(0, 0, 1280, 720);
  disc(g, '#f8dfa6', 860, 470, 150); disc(g, 'rgba(248,223,166,.35)', 860, 470, 215);
  const far = [[0.24, 30, 130, 'МИР'], [0.2, 640, 250, 'ТРУД'], [0.28, 1040, 90, 'МАЙ']];
  far.forEach(([s, o, y, n], i) => airship(g, 1480 - ((t * (11 + i * 3) + o) % 1760), y, s, t + i, n));
  g.fillStyle = 'rgba(236,150,90,.35)'; g.fillRect(0, 0, 1280, 480);
  // Clouds, long and flat.
  for (let i = 0; i < 6; i++) { const x = ((i * 290 - t * (5 + i % 3 * 3)) % 1700 + 1700) % 1700 - 250, y = 190 + (i * 67) % 250; g.fillStyle = `rgba(250,226,180,${0.3 + (i % 3) * 0.12})`; g.beginPath(); g.ellipse(x, y, 170, 15, 0, 0, TAU); g.ellipse(x + 60, y - 13, 95, 15, 0, 0, TAU); g.ellipse(x - 50, y - 8, 70, 11, 0, 0, TAU); g.fill(); }
  for (let i = 0; i < 26; i++) { const w = 56 + seeded(i) * 34, h = 60 + seeded(i + 40) * 90; g.fillStyle = '#c85a35'; g.fillRect(i * 52 - 20, 600 - h, w, h + 120); }
  tower(g, 300, 640, 1.0, '#a63a24'); tower(g, 1130, 640, 0.86, '#a63a24');
  // Searchlights up from the streets.
  for (const [x, k, w] of [[210, 0, 0.09], [640, 2, 0.075], [1020, 4, 0.09]]) { const a = -Math.PI / 2 + Math.sin(t * 0.35 + k) * 0.55, q = g.createRadialGradient(x, 660, 20, x, 660, 760); q.addColorStop(0, 'rgba(255,240,190,.55)'); q.addColorStop(1, 'rgba(255,240,190,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(x, 660); g.arc(x, 660, 760, a - w, a + w); g.fill(); }
  airship(g, 1700 - ((t * 27 + 420) % 2250), 330, 0.62, t + 2, 'ПОБЕДА', -0.07);
  airship(g, 1900 - ((t * 44 + 1050) % 2900), 190, 1.12, t, 'РОДИНА', -0.1);
  // The near roofs, flags on them, and the crowd.
  for (let i = 0; i < 17; i++) { const w = 74 + seeded(i + 7) * 40, h = 50 + seeded(i + 90) * 92, x = i * 82 - 30; g.fillStyle = i % 2 ? '#5d1a15' : '#4a1411'; g.fillRect(x, 690 - h, w, h + 40); g.fillStyle = '#f2b45c'; for (let k = 0; k < 9; k++) if (seeded(k * 3 + i * 17) > 0.52) g.fillRect(x + 12 + (k % 3) * 22, 702 - h + Math.floor(k / 3) * 26, 9, 13); }
  for (const [x, h, k] of [[96, 150, 0], [472, 176, 1], [838, 140, 2], [1196, 168, 3]]) flag(g, x, 640, h, 104, t + k, '#c42a1e', '#7d1512', -0.05);
  g.fillStyle = '#24100d'; for (let i = 0; i < 76; i++) { const x = i * 17.4 - 6, y = 704 + seeded(i) * 12 + Math.sin(t * 2 + i * 1.7) * 2; g.beginPath(); g.arc(x, y, 9, 0, TAU); g.rect(x - 12, y + 6, 24, 30); g.fill(); if (i % 9 === 4) { g.save(); g.translate(x, y); g.rotate(Math.sin(t * 2.4 + i) * 0.3); g.fillRect(-3, -34, 6, 36); g.beginPath(); g.ellipse(0, -36, 11, 5, 0, 0, TAU); g.fill(); g.restore(); } } // caps in the air
}

// ---- the forge: one hammer after another --------------------------------------------------------------------------
const BEAT = 2.4;
function gear(g, x, y, r, n, turn, c) {
  g.save(); g.translate(x, y); g.rotate(turn); g.fillStyle = c; g.beginPath();
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU, w = Math.PI / n; for (const [u, q] of [[-0.55, r], [-0.32, r * 1.13], [0.32, r * 1.13], [0.55, r]]) g.lineTo(Math.cos(a + u * w) * q, Math.sin(a + u * w) * q); }
  g.closePath(); g.moveTo(r * 0.66, 0); g.arc(0, 0, r * 0.66, 0, TAU, true); g.fill();
  for (let i = 0; i < 6; i++) { g.rotate(TAU / 6); g.fillRect(-r * 0.07, 0, r * 0.14, r * 0.7); }
  g.beginPath(); g.arc(0, 0, r * 0.22, 0, TAU); g.fill(); g.restore();
}
/** A smith, facing right. `u`: how far through his swing (0 up … 0.5 comes down … strikes at 0.6 … back up). */
function smith(g, x, y, s, u, tone) {
  const up = u < 0.5 ? ease(clamp(u / 0.42)) : u < 0.6 ? 1 - ((u - 0.5) / 0.1) ** 2 : 0; // 1: hammer over the shoulder
  g.save(); g.translate(x, y); g.scale(s, s); g.rotate(0.16 - up * 0.26);
  const [coat, dark, skin, shade] = tone;
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = dark; g.lineWidth = 44; g.beginPath(); g.moveTo(-14, -150); g.lineTo(-52, -76); g.lineTo(-60, 6); g.stroke();
  g.strokeStyle = coat; g.beginPath(); g.moveTo(6, -150); g.lineTo(44, -84); g.lineTo(34, 6); g.stroke();
  path(g, INK, 'M-88 14 L-84 -14 L-40 -14 L-28 14 Z'); path(g, INK, 'M8 14 L12 -14 L58 -14 L76 14 Z');
  path(g, coat, 'M-44 -140 Q-58 -240 -34 -300 Q10 -330 46 -296 Q56 -220 40 -138 Z');
  path(g, dark, 'M-44 -140 Q-58 -240 -34 -300 Q-14 -316 0 -314 Q-26 -230 -10 -139 Z');
  path(g, '#3a2116', 'M-4 -286 L36 -288 L52 -112 Q20 -92 -24 -112 Z'); // the leather apron
  path(g, '#5d3521', 'M20 -288 L36 -288 L52 -112 Q44 -106 34 -104 Z');
  path(g, shade, 'M-6 -318 L24 -322 L28 -292 L-6 -290 Z');
  path(g, skin, 'M-14 -368 Q-18 -326 6 -316 Q34 -308 40 -330 L48 -342 L42 -350 Q46 -380 20 -388 Q-10 -390 -14 -368 Z');
  path(g, shade, 'M-14 -368 Q-18 -326 6 -316 Q18 -312 26 -314 Q6 -330 12 -386 Q-10 -388 -14 -368 Z');
  path(g, dark, 'M-24 -372 Q-20 -408 18 -406 Q46 -402 46 -376 L62 -368 L60 -362 Q20 -374 -24 -366 Z');
  // Both hands on the hammer.
  const sx = 14, sy = -278, a = -2.36 * up + 0.5 * (1 - up), hx = sx + Math.cos(a) * 92, hy = sy + Math.sin(a) * 92, b = a - 0.62 * up + 0.26 * (1 - up);
  g.save(); g.translate(hx, hy); g.rotate(b); g.fillStyle = '#6b4326'; g.fillRect(-46, -7, 176, 13); g.fillStyle = '#9a6a3f'; g.fillRect(-46, -7, 176, 5);
  g.fillStyle = '#3d3a3a'; g.fillRect(112, -42, 46, 84); g.fillStyle = '#77716c'; g.fillRect(112, -42, 14, 84); g.fillStyle = '#d9d2c4'; g.fillRect(112, 32, 46, 10); g.restore();
  const arm = (ox, oy, w, c1, c2) => { const mx = (ox + hx) / 2 + Math.sin(a) * 26, my = (oy + hy) / 2 - Math.cos(a) * -22; g.strokeStyle = c1; g.lineWidth = w; g.beginPath(); g.moveTo(ox, oy); g.lineTo(mx, my); g.stroke(); g.strokeStyle = c2; g.lineWidth = w * 0.8; g.beginPath(); g.moveTo(mx, my); g.lineTo(hx, hy); g.stroke(); disc(g, c2, hx, hy, w * 0.52); };
  arm(sx - 26, sy + 2, 30, dark, shade); arm(sx + 10, sy, 34, coat, skin);
  g.restore();
}
function anvil(g, x, y, s, hot) {
  g.save(); g.translate(x, y); g.scale(s, s);
  path(g, '#24191a', 'M-34 0 L-26 -44 L26 -44 L34 0 Z'); path(g, '#3d3233', 'M-92 -92 Q-52 -92 -40 -88 L62 -88 L62 -58 L30 -44 L-28 -44 Q-40 -64 -92 -92 Z'); g.fillStyle = '#8a7a72'; g.fillRect(-42, -90, 104, 6);
  g.fillStyle = `rgb(255,${Math.round(110 + hot * 130)},${Math.round(40 + hot * 150)})`; g.fillRect(-26, -103, 74, 14);
  if (hot > 0.02) { const q = g.createRadialGradient(10, -98, 4, 10, -98, 90 + 170 * hot); q.addColorStop(0, `rgba(255,232,165,${Math.min(1, 1.3 * hot)})`); q.addColorStop(1, 'rgba(255,140,40,0)'); g.fillStyle = q; g.fillRect(-230, -330, 480, 470); }
  g.restore();
}
function sparks(g, x, y, s, since, seed) {
  if (since < 0 || since > 1.1) return;
  g.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const a = -Math.PI * (0.04 + seeded(i + seed) * 0.92), v = (260 + seeded(i * 3 + seed) * 620) * s, life = 0.35 + seeded(i * 7 + seed) * 0.75;
    if (since > life) continue;
    const at = (q) => [x + Math.cos(a) * v * q, y + Math.sin(a) * v * q + 700 * s * q * q], [x1, y1] = at(since), [x0, y0] = at(Math.max(0, since - 0.035)), k = 1 - since / life;
    g.strokeStyle = `rgba(255,${Math.round(150 + 105 * k)},${Math.round(60 + 150 * k)},${0.35 + 0.65 * k})`; g.lineWidth = (1.4 + 3.2 * k) * s * 1.4; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  }
}
function forge(g, t) {
  rays(g, 640, 640, t * 0.8, '#8f1b16', '#a62a1b', 16);
  gear(g, 210, 190, 170, 16, t * 0.25, '#74150f'); gear(g, 470, 70, 112, 11, -t * 0.36 + 0.2, '#7d1a12'); gear(g, 1090, 150, 200, 18, -t * 0.2, '#74150f');
  g.fillStyle = grad(g, 0, 380, 0, 720, 'rgba(240,140,50,0)', 'rgba(246,176,84,.95)'); g.fillRect(0, 380, 1280, 340);
  for (const [x, h, w] of [[70, 330, 46], [160, 270, 40], [1000, 350, 50], [1100, 290, 42], [1200, 370, 52]]) { // chimneys, smoking
    poly(g, '#5d1510', [[x - w / 2, 640], [x - w / 3, 640 - h], [x + w / 3, 640 - h], [x + w / 2, 640]]); g.fillStyle = CREAM; g.fillRect(x - w * 0.36, 640 - h + 22, w * 0.72, 9);
    for (let i = 0; i < 7; i++) { const q = ((t * 0.16 + i / 7 + x * 0.01) % 1); disc(g, `rgba(60,22,16,${0.5 * (1 - q)})`, x + q * 120 + Math.sin(q * 7 + x) * 10, 640 - h - q * 210, 14 + q * 46); }
  }
  g.fillStyle = '#4a120e'; for (let x = -40; x < 1300; x += 128) poly(g, '#4a120e', [[x, 660], [x, 560], [x + 88, 522], [x + 88, 560], [x + 128, 560], [x + 128, 660]]);
  g.fillStyle = '#ffce73'; for (let x = -10; x < 1300; x += 32) g.fillRect(x, 588, 16, 24);
  g.fillStyle = grad(g, 0, 610, 0, 720, '#3a100c', '#1d0906'); g.fillRect(0, 610, 1280, 110);
  // Smiths in a line, each striking just after the one before.
  const N = 4, tones = [['#3d4f63', '#26323f', '#d9a878', '#a8734a'], ['#8c5a34', '#5d3a20', '#c98f60', '#935f38'], ['#4d5a3f', '#313a28', '#e0b184', '#ad7a50'], ['#6b2f2a', '#43201d', '#cf9a6a', '#98663e']];
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) {
    const s = 1.02, x = 60 + i * 322, y = 690, clock = t - i * (BEAT / N), u = ((clock / BEAT) % 1 + 1) % 1, since = (u - 0.6) * BEAT, ax = x + 158, ay = y + 4;
    if (!pass) { smith(g, x, y, s, u, tones[i]); anvil(g, ax, ay, s, since >= 0 ? Math.exp(-since * 4.5) : 0.03); } else sparks(g, ax + 10, ay - 104, s, since, i * 100 + Math.floor(clock / BEAT) * 7);
  }
  const hit = ((t % (BEAT / N)) / (BEAT / N)); g.fillStyle = `rgba(255,214,130,${0.1 * Math.exp(-((hit + 0.6 * N) % 1) * 7)})`; g.fillRect(0, 0, 1280, 720);
}
const SCENES = { parade, blimps, forge };
const SLOGANS = { parade: 'ВПЕРЁД!', blimps: 'ВЫШЕ ВСЕХ!', forge: 'КУЙ СЧАСТЬЕ!' };
function playScene(g, name, t, words = true) {
  g.save(); g.translate(seeded(Math.floor(t * 9)) * 1.2, seeded(Math.floor(t * 9) + 2) * 1.4); // (the film isn't quite steady in the gate)
  SCENES[name](g, t); g.restore();
  if (words) ribbon(g, SLOGANS[name], ...words, clamp((t - 0.4) * 2));
  film(g, t);
}
