import { config } from '../config.js';
import { CELL, UG } from './underground.js';
import { Disaster } from './disasters.js';
import { layRails } from './minecarts.js';

// The worlds beneath the underground, each deeper than the last: the ocean, the jungle, the lava land and the
// frozen world (config.depths.order). They're built like the underground (a grid of square cells, anything that
// isn't floor is solid rock) and its layout object is the same shape, with a `theme`, so walls, darkness, the
// minimap, traders, cabinets and bottles all work as they do up there. What's special to each is here: the air
// in your tank, lava, crumbling ground, ice and the cold. Who lives there is in beasts.js.

/** A small seeded random generator (mulberry32): the same seed, the same world. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * The landmarks of each world: places worth finding, with a clearing dug round them and chests in it (one of them
 * rich). `build(put, chest, out, x, y)` sets one out about (x, y), all of it within SITE of there.
 */
const SITE = 560;
const LANDMARKS = {
  ocean: [
    { name: 'The wreck of the “Kolkhoznik”', build(put, chest, out) { put('wreck', -300, -36, 440, 176, { solid: true, part: 0 }); put('wreck', 300, 40, 440, 176, { solid: true, part: 1 }); chest(0, -60, true); chest(6, 70); out.airs.push({ x: 0, y: 0, r: 150 }); } },
    { name: 'The drowned village', build(put, chest, out) { put('dome', 0, -210, 210, 210, { solid: true }); for (const [x, y] of [[-330, -60], [320, -40], [-210, 230], [230, 240]]) put('ruin', x, y, 180, 136, { solid: true }); chest(0, -60, true); chest(-90, 110); chest(100, 120); out.airs.push({ x: 0, y: 30, r: 150 }); } },
  ],
  jungle: [
    { name: 'The lost Antonov', build(put, chest) { put('plane', 0, 0, 560, 600); put('blocker', 0, 0, 520, 84, { solid: true }); chest(-170, 110, true); chest(150, -110); } },
    { name: 'The nesting ground', build(put, chest) { put('greatnest', 0, 0, 280, 250); for (let k = 0; k < 7; k++) put('nest', Math.cos(k * 0.898) * 340, Math.sin(k * 0.898) * 300, 100, 90); put('dinobones', -190, -160, 150, 80, { a: 0.6 }); put('dinobones', 210, 170, 150, 80, { a: 2.4 }); chest(0, -190, true); chest(-210, 90); chest(220, 40); } },
  ],
  lava: [
    { name: 'The ruined fortress', build(put, chest) {
      for (const [x, y, w, h] of [[0, -300, 520, 46], [-300, 0, 46, 520], [300, 0, 46, 520], [-190, 300, 140, 46], [190, 300, 140, 46]]) put('rampart', x, y, w, h, { solid: true });
      for (const [x, y] of [[-300, -300], [300, -300], [-300, 300], [300, 300]]) put('tower', x, y, 116, 116, { solid: true });
      chest(0, -200, true); chest(-190, -60); chest(190, -60);
    } },
    { name: 'Drilling rig No. 13', build(put, chest) { put('rig', 0, -40, 260, 260, { solid: true }); put('hut', -320, 120, 190, 110, { solid: true }); put('hut', 330, 60, 190, 110, { solid: true }); chest(-10, 190, true); chest(210, -200); } },
  ],
  frozen: [
    { name: 'Polar station “Vostok-9”', build(put, chest, out) {
      for (const [x, y] of [[-280, -170], [0, -240], [280, -160]]) put('hut', x, y, 190, 110, { solid: true });
      put('mast', -330, 150, 64, 64, { solid: true }); put('crawler', 270, 170, 190, 100, { solid: true }); put('campfire', 0, 40, 40, 40, { solid: true });
      chest(-110, -80, true); chest(120, -70); out.warms.push({ x: 0, y: 40, r: 230 });
    } },
    { name: 'The icebreaker “Lenin’s Path”', build(put, chest, out) { put('wreck', -300, -30, 440, 176, { solid: true, part: 0, ice: true }); put('wreck', 300, 34, 440, 176, { solid: true, part: 1, ice: true }); chest(0, -60, true); chest(6, 70); out.ices.push({ x: 0, y: 0, r: 520 }); } },
  ],
};

/** Is (x, y) within `reach` of the line through `points`? */
function nearLine(points, x, y, reach) {
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, ay] = points[i], [bx, by] = points[i + 1];
    if ((ax < x - reach && bx < x - reach) || (ax > x + reach && bx > x + reach) || (ay < y - reach && by < y - reach) || (ay > y + reach && by > y + reach)) continue;
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    if ((x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2 < reach * reach) return true;
  }
  return false;
}

/**
 * Digs out one of the deep worlds. The same shape as generateUnderground()'s layout, plus:
 *   theme, passages: [{ x, y, to, k }] (ways up and down), pace: { base, … } (how fast you get about),
 *   and, by theme: airs [{ x, y, r }] (pockets to breathe in), leaves [{ x, y, r }] (cover: kelp or undergrowth),
 *   lavas [{ x, y, r }], lavaRivers [{ points, width }], bridges [rect], crusts [rect] (ground that gives way),
 *   ices [{ x, y, r }] (frozen lakes), warms [{ x, y, r }] (fires and hot springs), lair { x, y, r } (the boss's).
 */
export function generateDepth(theme, seed = config.depths.seed) {
  const cfg = config.depths, order = cfg.order, level = order.indexOf(theme);
  const rnd = seeded(seed + level * 7919), ri = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
  const n = cfg.size, at = (x, y) => y * n + x;
  const inside = (x, y) => x >= 2 && y >= 2 && x < n - 2 && y < n - 2;

  // ---- the caves: a maze dug through solid rock. Caverns on a rough lattice, winding passages from one to the next
  // (every one reached, some by two ways), and plenty that go nowhere ----
  const g = new Uint8Array(n * n), M = cfg.maze;
  const dig = (x, y, r) => { for (let cy = Math.floor(y - r); cy <= y + r; cy++) for (let cx = Math.floor(x - r); cx <= x + r; cx++) if (inside(cx, cy) && Math.hypot(cx - x, cy - y) <= r) g[at(cx, cy)] = 1; };
  /** A passage from (x, y) to (tx, ty), swaying to one side and the other on the way. */
  const burrow = (x, y, tx, ty, r) => {
    const len = Math.hypot(tx - x, ty - y), nx = -(ty - y) / len, ny = (tx - x) / len, a = (rnd() - 0.5) * 2 * M.sway, b = (rnd() - 0.5) * M.sway;
    for (let k = 0, steps = Math.ceil(len * 2); k <= steps; k++) { const t = k / steps, off = a * Math.sin(Math.PI * t) + b * Math.sin(2 * Math.PI * t); dig(x + (tx - x) * t + nx * off, y + (ty - y) * t + ny * off, r); }
  };
  const side0 = Math.floor((n - 14) / M.spacing) + 1, nodes = [];
  for (let j = 0; j < side0; j++) for (let i = 0; i < side0; i++) nodes.push({ i, j, x: 7 + i * M.spacing + ri(-M.jitter, M.jitter), y: 7 + j * M.spacing + ri(-M.jitter, M.jitter), ways: 0, r: 0 });
  for (const o of nodes) { o.x = Math.max(7, Math.min(n - 8, o.x)); o.y = Math.max(7, Math.min(n - 8, o.y)); }
  const nodeAt = (i, j) => (i >= 0 && j >= 0 && i < side0 && j < side0 ? nodes[j * side0 + i] : null), joined = new Set();
  const join = (a, b) => { joined.add(`${nodes.indexOf(a)} ${nodes.indexOf(b)}`).add(`${nodes.indexOf(b)} ${nodes.indexOf(a)}`); a.ways++; b.ways++; burrow(a.x, a.y, b.x, b.y, M.wide[0] + rnd() * (M.wide[1] - M.wide[0])); };
  const live = [nodes[ri(0, nodes.length - 1)]], got = new Set(live);
  while (live.length) { // (mostly on from the last one dug, which makes long passages; now and then from any of them, which makes forks)
    const k = rnd() < 0.62 ? live.length - 1 : ri(0, live.length - 1), a = live[k];
    const on = SIDES.map(([dx, dy]) => nodeAt(a.i + dx, a.j + dy)).filter((b) => b && !got.has(b));
    if (!on.length) { live.splice(k, 1); continue; }
    const b = on[ri(0, on.length - 1)];
    join(a, b); got.add(b); live.push(b);
  }
  for (const a of nodes) for (const [dx, dy] of [[1, 0], [0, 1]]) { const b = nodeAt(a.i + dx, a.j + dy); if (b && !joined.has(`${nodes.indexOf(a)} ${nodes.indexOf(b)}`) && rnd() < M.loops) join(a, b); }
  const ends = nodes.filter((o) => o.ways === 1);
  for (const a of nodes) if (rnd() < M.stubs) { // a passage off to nowhere
    const t = rnd() * Math.PI * 2, d = 4 + rnd() * 3, x = Math.max(4, Math.min(n - 5, a.x + Math.cos(t) * d)), y = Math.max(4, Math.min(n - 5, a.y + Math.sin(t) * d));
    burrow(a.x, a.y, x, y, 1.05); ends.push({ x: Math.round(x), y: Math.round(y) });
  }
  // The caverns: clearings for the landmarks, well apart; big ones for the camps, lakes and the like; and small ones.
  const more = (n / 84) ** 2, side = n / 84; // (how much more room than the 84 cells the numbers below were worked out for)
  const shuffled = [...nodes];
  for (let k = shuffled.length - 1; k > 0; k--) { const j = ri(0, k); [shuffled[k], shuffled[j]] = [shuffled[j], shuffled[k]]; }
  let sites = [];
  for (const apart of [30, 20]) for (const o of shuffled) {
    if (sites.length >= cfg.landmarks + 2 || o.r || o.x < 9 || o.y < 9 || o.x > n - 10 || o.y > n - 10 || sites.some((s) => (s.cx - o.x) ** 2 + (s.cy - o.y) ** 2 < apart ** 2)) continue;
    sites.push({ cx: o.x, cy: o.y });
    o.r = 6;
    for (let y = o.y - 6; y <= o.y + 6; y++) for (let x = o.x - 6; x <= o.x + 6; x++) if (inside(x, y) && Math.hypot(x - o.x, y - o.y) < 5.2 + rnd() * 1.2) g[at(x, y)] = 1;
  }
  const halls = [];
  for (const o of shuffled) {
    if (o.r || halls.length >= M.halls || halls.some((h) => Math.hypot(h.x - o.x, h.y - o.y) < M.spacing * 1.6)) continue;
    o.r = halls.length < 3 ? 6 : M.hall[0] + rnd() * (M.hall[1] - M.hall[0]);
    dig(o.x, o.y, o.r); halls.push(o);
  }
  for (const o of shuffled) if (!o.r && rnd() < M.caverns) { o.r = M.cavern[0] + rnd() * (M.cavern[1] - M.cavern[0]); dig(o.x, o.y, o.r); }
  for (let pass = 0; pass < 2; pass++) { // ragged edges, and no lone pillars
    const next = Uint8Array.from(g);
    for (let y = 2; y < n - 2; y++) for (let x = 2; x < n - 2; x++) if (!g[at(x, y)]) { let open = 0; for (const [dx, dy] of SIDES) open += g[at(x + dx, y + dy)]; if (open === 4 || (open && rnd() < (pass ? 0.05 : 0.16))) next[at(x, y)] = 1; }
    g.set(next);
  }
  const seen = new Uint8Array(n * n);
  let biggest = [];
  for (let i = 0; i < g.length; i++) {
    if (!g[i] || seen[i]) continue;
    const part = [i];
    seen[i] = 1;
    for (let h = 0; h < part.length; h++) for (const [dx, dy] of SIDES) { const j = part[h] + dy * n + dx; if (g[j] && !seen[j]) { seen[j] = 1; part.push(j); } }
    if (part.length > biggest.length) biggest = part;
  }
  g.fill(0);
  for (const i of biggest) g[i] = 1;
  sites = sites.filter((s) => g[at(s.cx, s.cy)]).slice(0, cfg.landmarks).map((s) => ({ ...s, x: (s.cx + 0.5) * CELL, y: (s.cy + 0.5) * CELL }));

  // How many cells each floor cell is from the rock.
  const nowhere = new Uint8Array(n * n); // (the far end of a passage that goes nowhere: where the chests are)
  for (const o of ends) for (let y = o.y - 2; y <= o.y + 2; y++) for (let x = o.x - 2; x <= o.x + 2; x++) if (inside(x, y)) nowhere[at(x, y)] = 1;
  const clear = new Int16Array(n * n).fill(-1), q = [];
  for (let i = 0; i < g.length; i++) if (!g[i]) { clear[i] = 0; q.push(i); }
  for (let h = 0; h < q.length; h++) for (const [dx, dy] of SIDES) { const x = (q[h] % n) + dx, y = ((q[h] / n) | 0) + dy; if (x >= 0 && y >= 0 && x < n && y < n && clear[at(x, y)] < 0) { clear[at(x, y)] = clear[q[h]] + 1; q.push(at(x, y)); } }
  /** Steps from cell i (or whichever's nearest of several) to everywhere, but not through `shut` cells. */
  const walk = (i, shut = null) => {
    const d = new Int32Array(n * n).fill(-1), w = Array.isArray(i) ? [...i] : [i];
    for (const j of w) d[j] = 0;
    for (let h = 0; h < w.length; h++) for (const [dx, dy] of SIDES) { const j = w[h] + dy * n + dx; if (g[j] && d[j] < 0 && !shut?.[j]) { d[j] = d[w[h]] + 1; w.push(j); } }
    return d;
  };
  const roomy = (i) => clear[i] >= 2 || (clear[i] === 1 && (i * 7) % 5 === 0); // (things in the way mostly stand where there's a way round them)
  const mid = (i) => ({ x: ((i % n) + 0.5) * CELL, y: (((i / n) | 0) + 0.5) * CELL });

  // ---- what goes where: each thing keeps its distance from the ones before it ----
  const taken = sites.map((s) => ({ x: s.x, y: s.y, r: SITE + 160 })); // { x, y, r }
  const free = (x, y, r) => { // (asked hundreds of thousands of times: plain sums)
    for (let k = 0; k < taken.length; k++) { const t = taken[k], dx = t.x - x, dy = t.y - y, reach = t.r + r; if (dx * dx + dy * dy < reach * reach) return false; }
    return true;
  };
  const atSite = (x, y, m = 0) => sites.some((s) => (s.x - x) ** 2 + (s.y - y) ** 2 < (SITE + m) ** 2);
  const shut = new Uint8Array(n * n); // rivers keep out of the clearings
  for (const i of biggest) { const x = ((i % n) + 0.5) * CELL, y = (((i / n) | 0) + 0.5) * CELL; if (atSite(x, y, 180)) shut[i] = 1; }
  const cells = [...biggest];
  for (let i = cells.length - 1; i > 0; i--) { const j = ri(0, i); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  /** An open spot at least `room` cells from the rock and `r` clear of everything placed so far, best by `score`; it's taken, then. */
  const spot = (room, r, score = null, keep = r) => {
    let best = -1, bs = -Infinity;
    for (const i of cells) {
      if (clear[i] < room) continue;
      const s = score ? score(i) : 0;
      if (s <= bs) continue; // (the sum's cheaper than looking round, so that's first)
      const p = mid(i);
      if (!free(p.x, p.y, r)) continue;
      [best, bs] = [i, s];
      if (!score) break;
    }
    if (best < 0) return null;
    const p = mid(best);
    taken.push({ ...p, r: keep });
    return { ...p, i: best };
  };

  const decor = [], cabinets = [], traders = [], bunkers = [], passages = [], out = {};
  const thing = (k, x, y, w, h, extra = {}) => { const d = { k, x: Math.round(x - w / 2), y: Math.round(y - h / 2), w, h, seed: ri(0, 9999), ...extra }; decor.push(d); return d; };

  // The way up, and the way on down: as far from each other as can be, that one tucked away.
  const up = spot(2, 0, (i) => -clear[i] + rnd() * 3, 420);
  const steps = walk(up.i), below = order[level + 1] ?? null;
  passages.push({ x: up.x, y: up.y, to: level > 0 ? order[level - 1] : 'underground', k: 'up' });
  const far = (i) => steps[i] - Math.abs(clear[i] - 2) * 4;
  const down = below ? spot(2, 500, far, 520) : null;
  if (down) passages.push({ x: down.x, y: down.y, to: below, k: 'down' });
  if (theme === 'frozen') { const l = spot(4, 420, (i) => steps[i] + Math.hypot(mid(i).x - up.x, mid(i).y - up.y) / 40 + clear[i] * 9, 1000); out.lair = { x: l.x, y: l.y, r: 760, i: l.i }; }

  // The traders' camps: a man, his tent and a lantern, a few cells of safe ground round them.
  for (let c = 0; c < cfg.camps; c++) {
    // (the first near the way in, the others spread about)
    const s = c === 0 ? spot(3, 500, (i) => -Math.abs(steps[i] - 14), 520) : spot(3, 1900, null, 520) ?? spot(3, 1300, null, 520) ?? spot(3, 700, null, 520);
    if (!s) break;
    traders.push({ x: s.x, y: s.y });
    thing('blocker', s.x, s.y, 32, 32, { solid: true });
    thing('tent', s.x, s.y - 108, 124, 104, { solid: true, seed: c * 97 + 13 });
    thing('lantern', s.x + 56, s.y - 50, 24, 24, { lit: true });
    if (theme !== 'ocean') thing('campfire', s.x - 90, s.y + 40, 40, 40, { solid: true });
    bunkers.push({ x: s.x - CELL * 1.5, y: s.y - CELL * 1.5, w: CELL * 3, h: CELL * 3, name: '', entrance: null });
  }

  // ---- each world's own ground ----
  const river = (from, to, width) => { // winding from one cell to another, cell by cell (their middles, a corner cut here and there)
    let d = walk(to, shut);
    if (d[from] < 0) d = walk(to);
    const points = [];
    let i = from;
    for (let guard = 0; i !== to && guard < 4000; guard++) {
      points.push(mid(i));
      const next = SIDES.map(([dx, dy]) => i + dy * n + dx).filter((j) => g[j] && d[j] >= 0 && d[j] < d[i]);
      if (!next.length) break;
      i = next.sort((a, b) => clear[b] + rnd() * 2 - clear[a] - rnd() * 2)[0];
    }
    points.push(mid(to));
    return { points: points.filter((p, k) => k === 0 || k === points.length - 1 || k % 2 === 0).map((p) => [Math.round(p.x), Math.round(p.y)]), width };
  };
  const rivers = [], lakes = [];
  /** Adds to `list` ({ x, y, r }) till nowhere's more than `most` cells' walk from one. */
  const within = (list, most, make) => {
    for (let guard = 0; guard < 300; guard++) {
      const d = walk(list.map((o) => at(Math.floor(o.x / CELL), Math.floor(o.y / CELL))));
      let worst = -1;
      for (const i of cells) if (clear[i] >= 1 && !shut[i] && d[i] > most && (worst < 0 || d[i] > d[worst])) worst = i;
      if (worst < 0) return;
      const p = mid(worst);
      taken.push({ ...p, r: 190 });
      make(p);
    }
  };
  /** The landmarks, one kind and the other by turns, their chests with them. */
  const build = () => {
    out.landmarks = sites.map((s, k) => {
      const L = LANDMARKS[theme][k % LANDMARKS[theme].length], here = { airs: [], warms: [], ices: [] };
      L.build((k2, x, y, w, h, extra) => thing(k2, s.x + x, s.y + y, w, h, extra), (x, y, rich = false) => {
        const c = { x: Math.round(s.x + x - 30), y: Math.round(s.y + y - 20), w: 60, h: 40 };
        decor.push({ k: 'chest', ...c, solid: true, seed: ri(0, 9999), rich });
        cabinets.push({ ...c, rot: 0, rich });
      }, here);
      for (const key of ['airs', 'warms', 'ices']) for (const o of here[key]) out[key]?.push({ x: s.x + o.x, y: s.y + o.y, r: o.r });
      return { x: s.x, y: s.y, r: SITE, name: L.name };
    });
  };

  if (theme === 'ocean') {
    out.airs = traders.map((t) => ({ x: t.x, y: t.y, r: 270 }));
    out.airs.push({ x: up.x, y: up.y, r: 170 });
    build();
    for (let k = 0; k < 14 * more; k++) { const s = spot(1, 420, null, 190); if (s) out.airs.push({ x: s.x, y: s.y, r: ri(100, 140) }); }
    within(out.airs, cfg.airWithin, (p) => out.airs.push({ x: p.x, y: p.y, r: ri(100, 140) }));
    if (down) thing('sub', down.x + 40, down.y - 330 < CELL * 3 ? down.y + 330 : down.y - 330, 520, 130); // the submarine that found the trench first
    out.leaves = [];
    for (const i of cells) if (out.leaves.length < 120 * more && rnd() < 0.16) { const p = mid(i), r = ri(60, 105); if (free(p.x, p.y, r)) out.leaves.push({ x: p.x, y: p.y, r }); }
    for (const i of cells) {
      const p = mid(i), x = p.x + (rnd() - 0.5) * 90, y = p.y + (rnd() - 0.5) * 90, r = rnd();
      if (!free(x, y, 60)) continue;
      if (r < 0.1) thing('coral', x, y, ri(40, 80), ri(40, 80));
      else if (r < 0.14 && roomy(i)) { const s = ri(40, 70); thing('seastone', x, y, s, s, { solid: true }); }
      else if (r < 0.17) thing('bones', x, y, 48, 32);
      else if (r < 0.185) thing('skeleton', x, y, 90, 90, { a: rnd() * 6.28 });
    }
  }
  if (theme === 'jungle') {
    build();
    const ends = [];
    for (let k = 0; k < 6 * side; k++) { const s = spot(1, 300, null, 0); if (s) ends.push(s.i); }
    for (let k = 0; k + 1 < ends.length; k += 2) rivers.push(river(ends[k], ends[k + 1], 96));
    rivers.push(river(up.i, ends[0] ?? down.i, 96)); // (the trench comes out in the river)
    for (let k = 0; k < 4 * more; k++) { const s = spot(3, 380, null, 330); if (s) lakes.push({ x: s.x, y: s.y, r: ri(190, 270) }); }
    const wet = (x, y, m) => rivers.some((r) => nearLine(r.points, x, y, r.width / 2 + m)) || lakes.some((l) => (l.x - x) ** 2 + (l.y - y) ** 2 < (l.r + m) ** 2);
    out.leaves = [];
    for (const i of cells) {
      const p = mid(i), x = p.x + (rnd() - 0.5) * 80, y = p.y + (rnd() - 0.5) * 80, r = rnd();
      if (traders.some((t) => Math.hypot(t.x - x, t.y - y) < 260) || passages.some((t) => Math.hypot(t.x - x, t.y - y) < 230) || atSite(x, y, 60)) continue;
      if (r < 0.17 && out.leaves.length < 170 * more) { const s = ri(65, 120); if (!wet(x, y, s * 0.4)) out.leaves.push({ x: Math.round(x), y: Math.round(y), r: s }); }
      else if (r < 0.28) { if (!wet(x, y, 50) && roomy(i)) thing('jungletree', x, y, 54, 54, { solid: true, r: ri(120, 190) }); }
      else if (r < 0.4) thing('fern', x, y, ri(50, 80), ri(50, 80));
      else if (r < 0.43) { if (!wet(x, y, 40)) thing('glowshroom', x, y, 44, 44); }
      else if (r < 0.44) { if (!wet(x, y, 60)) thing('nest', x, y, 100, 90); }
      else if (r < 0.455) { if (!wet(x, y, 60)) thing('dinobones', x, y, 150, 80, { a: rnd() * 6.28 }); }
    }
    if (down) thing('volcano', down.x, down.y, 560, 560);
  }
  if (theme === 'lava') {
    out.lavas = [];
    build();
    for (let k = 0; k < 34 * more; k++) { const s = spot(2, 260, null, 0); if (s) { const r = Math.min(ri(130, 340), clear[s.i] * CELL * 0.75); if (!taken.slice(0, -1).some((t) => t.r > 0 && Math.hypot(t.x - s.x, t.y - s.y) < r + 330)) { out.lavas.push({ x: s.x, y: s.y, r: Math.round(r) }); taken.at(-1).r = r * 0.7; } } }
    const ends = [];
    for (let k = 0; k < 8 * side; k++) { const s = spot(1, 320, null, 0); if (s) ends.push(s.i); }
    out.lavaRivers = [];
    for (let k = 0; k + 1 < ends.length; k += 2) out.lavaRivers.push(river(ends[k], ends[k + 1], 90));
    const hot = (x, y, m) => out.lavas.some((l) => (l.x - x) ** 2 + (l.y - y) ** 2 < (l.r + m) ** 2) || out.lavaRivers.some((r) => nearLine(r.points, x, y, (r.width / 2) * cfg.lava.surge + m));
    out.hot = hot;
    const hotCell = new Uint8Array(n * n); // (cells too near it to walk through)
    for (const i of biggest) { const p = mid(i); hotCell[i] = hot(p.x, p.y, 70) ? 1 : 0; }
    // Rock bridges, wherever the way to a camp, the way down or a chest has to cross it.
    out.bridges = [];
    const bridged = new Map(), trod = (out.trod = new Set()); // cell -> its slab; the cells you've got to be able to walk through
    const built = new Uint8Array(n * n); // round a landmark: gone round, if there's any other way
    for (const i of biggest) { const p = mid(i); if (atSite(p.x, p.y, -60)) built[i] = 1; }
    out.span = (to) => {
      const cost = new Int32Array(n * n).fill(1e9), from = new Int32Array(n * n).fill(-1), queue = [[up.i]]; // (queue[c]: the cells that cost c)
      cost[up.i] = 0;
      for (let c = 0; c < queue.length && cost[to] >= c; c++) {
        for (const i of queue[c] ?? []) {
          if (cost[i] < c) continue;
          for (const [dx, dy] of SIDES) {
            const j = i + dy * n + dx;
            if (!g[j]) continue;
            const next = c + (hotCell[j] && !bridged.has(j) ? 18 : 2) + (clear[j] < 2 ? 1 : 0) + (built[j] ? 40 : 0);
            if (next < cost[j]) { cost[j] = next; from[j] = i; (queue[next] ??= []).push(j); }
          }
        }
      }
      const path = [];
      for (let i = to; i >= 0; i = from[i]) path.unshift(i);
      for (const [k, i] of path.entries()) {
        const p = mid(i);
        trod.add(i);
        if (!hot(p.x, p.y, 80)) continue;
        const a = path[k - 1] ?? i, b = path[k + 1] ?? i, across = Math.abs(a - i) === 1 || Math.abs(b - i) === 1, along = Math.abs(a - i) === n || Math.abs(b - i) === n;
        const old = bridged.get(i), w = across || old?.w > CELL ? CELL + 2 : 104, h = along || old?.h > CELL ? CELL + 2 : 104; // (overlapping a little; a slab the way you're going; a whole square at a turn, or where two ways cross)
        const slab = { x: p.x - w / 2, y: p.y - h / 2, w, h };
        if (old) Object.assign(old, slab); else { bridged.set(i, slab); out.bridges.push(slab); }
      }
      return path;
    };
    out.crusts = [];
  }
  if (theme === 'frozen') {
    out.ices = [];
    out.warms = traders.map((t) => ({ x: t.x, y: t.y, r: 300 }));
    build();
    for (let k = 0; k < 20 * more; k++) { const s = spot(3, 330, null, 0); if (s) { const r = Math.min(ri(200, 430), clear[s.i] * CELL * 0.85); if (!traders.some((t) => Math.hypot(t.x - s.x, t.y - s.y) < r + 330)) { out.ices.push({ x: s.x, y: s.y, r: Math.round(r) }); taken.at(-1).r = r; } } }
    const warm = (s) => { out.warms.push({ x: s.x, y: s.y, r: 210 }); if (out.warms.length % 2) thing('hotspring', s.x, s.y, 170, 150); else thing('campfire', s.x, s.y, 40, 40, { solid: true }); };
    for (let k = 0; k < 11 * more; k++) { const s = spot(1, 480, null, 260); if (s) warm(s); }
    within(out.warms, cfg.warmWithin, warm);
    for (const i of cells) {
      const p = mid(i), x = p.x + (rnd() - 0.5) * 90, y = p.y + (rnd() - 0.5) * 90, r = rnd();
      if (!free(x, y, 40) || out.ices.some((l) => Math.hypot(l.x - x, l.y - y) < l.r + 40)) continue;
      if (r < 0.09 && roomy(i)) { const s = ri(34, 60); thing('icespike', x, y, s, s, { solid: true }); }
      else if (r < 0.2) thing('drift', x, y, ri(90, 150), ri(60, 100));
      else if (r < 0.215) thing('frozenman', x, y, 60, 60, { solid: true });
      else if (r < 0.23) thing('dinobones', x, y, 150, 80, { a: rnd() * 6.28 });
    }
  }
  // The lava land's tracks: from the way in to the way down, the camps and the landmarks (stopping short of what stands there).
  const ways = new Set();
  if (theme === 'lava') {
    const cellOf = (t) => at(Math.floor(t.x / CELL), Math.floor(t.y / CELL));
    const lines = [[down.i, 1], ...traders.map((t) => [cellOf(t), 2]), ...sites.map((t) => [cellOf(t), 4])].map(([i, short]) => { const path = out.span(i); for (const j of path) ways.add(j); return path.slice(0, -short); });
    Object.assign(out, layRails(lines.filter((l) => l.length > 3), mid, cfg.minecarts.every, mid(up.i)));
  }
  // Chests, in against the rock, further in the better; the frozen world's best are in the lair.
  const hot = out.hot;
  const lairSpots = out.lair ? 4 : 0;
  for (let k = 0; k < cfg.chests; k++) {
    const s = k < lairSpots ? { x: out.lair.x + (k - 1.5) * 110, y: out.lair.y - 230, i: -1 } : spot(1, 420, (i) => (ways.has(i) ? -500 : 0) + (clear[i] === 1 ? 20 : 0) + (nowhere[i] ? 90 : 0) + steps[i] * 0.12 + rnd() * 60, 240);
    if (!s || (hot?.(s.x, s.y, 90))) continue;
    const c = { x: Math.round(s.x - 30), y: Math.round(s.y - 20), w: 60, h: 40 };
    decor.push({ k: 'chest', ...c, solid: true, seed: ri(0, 9999), rich: k < lairSpots });
    cabinets.push({ ...c, rot: 0, rich: k < lairSpots });
    if (theme === 'lava') out.span(s.i);
  }
  if (theme === 'lava') {
    // Thin crust beside the lava, off the beaten track: it holds you a moment, then it doesn't.
    for (const i of cells) {
      const p = mid(i);
      if (out.crusts.length < 70 * more && !ways.has(i) && rnd() < 0.5 && hot(p.x, p.y, 120) && !hot(p.x, p.y, 10) && free(p.x, p.y, 80)) out.crusts.push({ x: p.x - CELL / 2, y: p.y - CELL / 2, w: CELL, h: CELL });
      else if (!ways.has(i)) {
        const r = rnd(), x = p.x + (rnd() - 0.5) * 80, y = p.y + (rnd() - 0.5) * 80;
        if (hot(x, y, 50) || !free(x, y, 40) || out.bridges.some((b) => x > b.x - 40 && x < b.x + b.w + 40 && y > b.y - 40 && y < b.y + b.h + 40)) continue;
        if (r < 0.08 && roomy(i) && !out.trod.has(i)) { const s = ri(34, 64); thing('basalt', x, y, s, s, { solid: true }); }
        else if (r < 0.12) thing('vent', x, y, 40, 40);
        else if (r < 0.14) thing('bones', x, y, 48, 32);
      }
    }
  }
  const { hot: _h, span: _s, trod: _t, lair, ...rest } = out;
  let grid = '';
  for (let i = 0; i < g.length; i++) grid += g[i] ? UG.CAVE : UG.ROCK;
  return {
    theme, cell: CELL, cols: n, rows: n, grid, lines: [], stations: [], bunkers, decor, cabinets, ladders: [], caves: [], lakes, channels: [], rivers, halls: [], gold: [], miner: null, traders, doors: [],
    passages, pace: cfg[theme].pace, ...rest, ...(lair ? { lair: { x: lair.x, y: lair.y, r: lair.r } } : {}),
  };
}

const dug = new Map(); // (always the same, so each is only dug once)

/** One of the deep worlds, as a map the World can be built from. */
export function depthMap(theme) {
  const key = `${theme} ${config.depths.size} ${config.depths.seed}`;
  if (!dug.has(key)) dug.set(key, generateDepth(theme));
  const layout = structuredClone(dug.get(key)), size = layout.cols * CELL;
  return { version: 1, width: size, height: size, roads: [], rivers: layout.rivers, lakes: layout.lakes, trails: [], buildings: [], trees: [], forests: [], lamps: [], vehicles: [], npcs: [], atms: [], lots: [], underground: layout };
}

const inCircle = (list, x, y) => Boolean(list?.some((c) => Math.hypot(c.x - x, c.y - y) < c.r));
const inRect = (r, x, y) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;

/** What the ground (or the water) does to whoever's down there. */
export class Depths {
  constructor(world, layout) {
    this.world = world;
    this.layout = layout;
    this.theme = layout.theme;
    this.wet = layout.theme === 'ocean'; // (under water, all of it)
    this.events = []; // { player, kind, … } for the room to pass on
    this.kills = []; // [player, what of]
    this.crusts = (layout.crusts ?? []).map((r) => ({ ...r, state: 0, t: 0 })); // 0 firm, 1 cracking, 2 gone
    this.burnt = new Map(); // leaves burnt off (their index) -> seconds till they've grown back
    this.surge = 0; // 0–1: how far the lava rivers have risen
    this.time = 0;
    this.disaster = new Disaster(world, layout, this); // (an earthquake, falling rocks, an eruption or a blizzard, now and then)
    this.springs = (layout.warms ?? []).filter((w) => layout.decor.some((d) => d.k === 'hotspring' && Math.hypot(d.x + d.w / 2 - w.x, d.y + d.h / 2 - w.y) < w.r)); // (still warm in a blizzard)
    // Cells with lava in them, or that a risen river could reach: only there is it worth working out.
    this.hotCells = null;
    if (layout.lavas) {
      const { cols, rows } = layout, reach = CELL * 0.71, wide = (1 + (config.depths.lava.surge - 1) * config.depths.disaster.lava.surge) / 2; // (an eruption's the furthest they come)
      this.hotCells = new Uint8Array(cols * rows);
      const mark = (x0, y0, x1, y1, near) => {
        for (let cy = Math.max(0, Math.floor(y0 / CELL)); cy <= Math.min(rows - 1, Math.floor(y1 / CELL)); cy++) for (let cx = Math.max(0, Math.floor(x0 / CELL)); cx <= Math.min(cols - 1, Math.floor(x1 / CELL)); cx++) if (near((cx + 0.5) * CELL, (cy + 0.5) * CELL)) this.hotCells[cy * cols + cx] = 1;
      };
      for (const l of layout.lavas) mark(l.x - l.r, l.y - l.r, l.x + l.r, l.y + l.r, (x, y) => Math.hypot(l.x - x, l.y - y) < l.r + reach);
      for (const r of layout.lavaRivers) for (let i = 0; i + 1 < r.points.length; i++) {
        const ends = r.points.slice(i, i + 2), xs = ends.map((p) => p[0]), ys = ends.map((p) => p[1]), m = r.width * wide;
        mark(Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m, (x, y) => nearLine(ends, x, y, m + reach));
      }
      for (const c of layout.crusts) mark(c.x + 1, c.y + 1, c.x + c.w - 1, c.y + c.h - 1, () => true);
    }
  }

  /** Where someone coming in from `from` arrives: beside that passage (or the way up, by default). */
  arrival(from = null) {
    const p = this.layout.passages.find((o) => o.to === from) ?? this.layout.passages[0];
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, d = 60 + i * 3, x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
      if (!this.world.isBlocked(x, y, 24) && !this.inLava(x, y) && this.world.lineOfSight(p.x, p.y, x, y)) return { x, y };
    }
    return { x: p.x, y: p.y };
  }

  hasGear(p, id) {
    return Boolean(p.account?.gear?.[id]);
  }

  /** In a pocket of air (the ocean): there's none in an earthquake. */
  inAir(x, y) {
    return !this.disaster.on && inCircle(this.layout.airs, x, y);
  }

  /** Under cover: kelp, or undergrowth that hasn't burnt off. */
  inLeaves(x, y) {
    return Boolean(this.layout.leaves?.some((l, i) => Math.hypot(l.x - x, l.y - y) < l.r && !this.burnt.has(i)));
  }

  inLava(x, y) {
    const l = this.layout;
    if (!l.lavas || !this.hotCells[Math.floor(y / CELL) * l.cols + Math.floor(x / CELL)] || l.bridges.some((b) => inRect(b, x, y))) return false;
    if (this.crusts.some((c) => c.state === 2 && inRect(c, x, y))) return true;
    if (inCircle(l.lavas, x, y)) return true;
    const wide = 1 + (config.depths.lava.surge - 1) * this.surge;
    return l.lavaRivers.some((r) => nearLine(r.points, x, y, (r.width / 2) * wide));
  }

  onIce(x, y) {
    return inCircle(this.layout.ices, x, y);
  }

  /** How fast you get about at (x, y), as a share of walking pace. Keep in sync with depthPace() in public/index.html. */
  pace(x, y) {
    const o = this.layout.pace;
    if (this.wet) return this.inAir(x, y) ? 1 : o.base;
    if (this.theme === 'lava' && this.inLava(x, y)) return o.lava;
    if (this.theme === 'jungle' && this.inLeaves(x, y)) return o.leaves;
    return o.base * (this.theme === 'frozen' && this.disaster.on ? config.depths.disaster.frozen.slow : 1);
  }

  /** The way on that p's standing at, if any. */
  passageNear(p) {
    return this.layout.passages.find((o) => Math.hypot(o.x - p.x, o.y - p.y) < config.depths.passReach + p.radius) ?? null;
  }

  /** Takes `share` of p's max health; `what`'s to blame if that's the end of them. */
  hurt(p, share, what) {
    if (!p.alive || p.health <= 0) return;
    p.hurt(p.maxHealth * share, what === 'the ocean' || what === 'the cold' || what === 'the blizzard');
    if (p.health <= 0) this.kills.push([p, what]);
  }

  step(dt) {
    this.time += dt;
    const cfg = config.depths[this.theme], people = [...this.world.players.values()].filter((p) => p.alive);
    this.disaster.step(dt, people);
    if (this.wet) this.#breathe(cfg, people, dt);
    if (this.theme === 'lava') this.#lava(cfg, people, dt);
    if (this.theme === 'frozen') this.#cold(cfg, people, dt);
    if (this.theme === 'jungle') this.#undergrowth(cfg, dt);
  }

  /** The ocean: the tank runs down (faster if you hurry), and fills in a pocket of air. */
  #breathe(c, people, dt) {
    for (const p of people) {
      p.air ??= 100;
      if (this.inAir(p.x, p.y)) p.air = Math.min(100, p.air + c.refillPerSec * dt);
      else {
        const geared = this.hasGear(p, 'tank') && this.hasGear(p, 'mask');
        p.air = Math.max(0, p.air - (100 / c.airSec) * (p.input.boost ? c.hurry : 1) * (geared ? 1 : c.noGear) * (p.mount ? config.depths.mounts.ocean.air : 1) * dt);
      }
      if (p.air < 25 && !p.airTold) { p.airTold = true; this.events.push({ player: p, kind: 'air_low' }); }
      if (p.air > 40) p.airTold = false;
      if (p.air <= 0) this.hurt(p, c.drownPerSec * dt, 'the ocean');
    }
  }

  #lava(c, people, dt) {
    // The rivers rise now and then, a warning first.
    const cycle = this.time % c.surgeEverySec, at = c.surgeEverySec - c.surgeSec;
    const was = this.surge;
    this.surge = Math.max(this.disaster.surge(), cycle < at ? 0 : Math.min(1, (cycle - at) / c.surgeRiseSec, (c.surgeEverySec - cycle) / c.surgeRiseSec));
    if (was === 0 && this.surge > 0 && !this.disaster.on) for (const p of people) this.events.push({ player: p, kind: 'lava_rising' });
    for (const k of this.crusts) {
      if (k.state === 0) { if (people.some((p) => !p.cart && inRect(k, p.x, p.y))) Object.assign(k, { state: 1, t: c.crackSec }); continue; }
      if ((k.t -= dt) > 0) continue;
      if (k.state === 1) Object.assign(k, { state: 2, t: c.goneSec }); else k.state = 0;
    }
    for (const p of people) if (!p.cart && this.inLava(p.x, p.y)) this.hurt(p, c.burnPerSec * dt, 'the lava');
  }

  /** The frozen world: you lose your warmth, slower in a sheepskin coat, and get it back by a fire or a hot spring. */
  #cold(c, people, dt) {
    const storm = this.disaster.on ? this.disaster.c : null;
    for (const p of people) {
      p.warmth ??= 100;
      const spring = storm && inCircle(this.springs, p.x, p.y), warm = (storm ? spring : inCircle(this.layout.warms, p.x, p.y)) || this.world.fires.some((f) => Math.hypot(f.x - p.x, f.y - p.y) < f.r + 130);
      if (warm) p.warmth = Math.min(100, p.warmth + c.warmPerSec * (spring ? storm.springX : 1) * dt);
      else p.warmth = Math.max(0, p.warmth - (100 / c.coldSec) * (this.hasGear(p, 'coat') ? c.coat : 1) * (p.mount ? config.depths.mounts.frozen.cold : 1) * (storm ? storm.coldX * (this.disaster.sheltered(p.x, p.y) ? storm.lee : 1) : 1) * dt);
      if (p.warmth < 25 && !p.coldTold) { p.coldTold = true; this.events.push({ player: p, kind: 'cold' }); }
      if (p.warmth > 40) p.coldTold = false;
      if (p.warmth <= 0) this.hurt(p, c.freezePerSec * (storm?.freezeX ?? 1) * dt, storm?.killer ?? 'the cold');
    }
  }

  /** The jungle: fire takes hold in the undergrowth and jumps to what's next to it; it grows back. */
  #undergrowth(c, dt) {
    for (const [i, left] of this.burnt) if (left - dt <= 0) this.burnt.delete(i); else this.burnt.set(i, left - dt);
    if ((this.kindle = (this.kindle ?? 0) - dt) > 0) return;
    this.kindle = 0.5;
    for (const f of [...this.world.fires]) {
      for (const [i, l] of this.layout.leaves.entries()) {
        if (this.burnt.has(i) || Math.hypot(l.x - f.x, l.y - f.y) > l.r + f.r * 0.8) continue;
        this.burnt.set(i, c.regrowSec);
        this.world.addFire(l.x, l.y, { radius: l.r, sec: c.fireSec, dps: c.fireDps }, f.owner);
      }
    }
  }

  /** For `p`'s snapshot: [air, warmth (null where there's no such thing), how far the lava's risen, crusts not firm [i, state], leaves burnt off, the disaster (Disaster.state)]. */
  state(p) {
    return [
      this.wet && p ? Math.round(p.air ?? 100) : null,
      this.theme === 'frozen' && p ? Math.round(p.warmth ?? 100) : null,
      Math.round(this.surge * 100) / 100,
      this.crusts.flatMap((c, i) => (c.state ? [[i, c.state]] : [])),
      [...this.burnt.keys()],
      this.disaster.state(),
    ];
  }
}
