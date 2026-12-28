import { config } from '../config.js';
import { CELL, UG } from './underground.js';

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
/** How much of each world starts as rock (before it's smoothed into caverns): less, and it's more open. */
const ROCK = { ocean: 0.41, jungle: 0.42, lava: 0.41, frozen: 0.43 };

/** How far (x, y) is from the line through `points`. */
function lineDistance(points, x, y) {
  let best = Infinity;
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, ay] = points[i], [bx, by] = points[i + 1], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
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

  // ---- the caverns: random rock, smoothed; only the biggest of them kept ----
  let g = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) g[at(x, y)] = inside(x, y) && rnd() > ROCK[theme] ? 1 : 0;
  for (let step = 0; step < 5; step++) {
    const next = new Uint8Array(n * n);
    for (let y = 2; y < n - 2; y++) {
      for (let x = 2; x < n - 2; x++) {
        let open = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) open += g[at(x + dx, y + dy)];
        next[at(x, y)] = open >= 5 ? 1 : 0;
      }
    }
    g = next;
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

  // How many cells each floor cell is from the rock.
  const clear = new Int16Array(n * n).fill(-1), q = [];
  for (let i = 0; i < g.length; i++) if (!g[i]) { clear[i] = 0; q.push(i); }
  for (let h = 0; h < q.length; h++) for (const [dx, dy] of SIDES) { const x = (q[h] % n) + dx, y = ((q[h] / n) | 0) + dy; if (x >= 0 && y >= 0 && x < n && y < n && clear[at(x, y)] < 0) { clear[at(x, y)] = clear[q[h]] + 1; q.push(at(x, y)); } }
  /** Steps from cell i to everywhere. */
  const walk = (i) => {
    const d = new Int32Array(n * n).fill(-1), w = [i];
    d[i] = 0;
    for (let h = 0; h < w.length; h++) for (const [dx, dy] of SIDES) { const j = w[h] + dy * n + dx; if (g[j] && d[j] < 0) { d[j] = d[w[h]] + 1; w.push(j); } }
    return d;
  };
  const mid = (i) => ({ x: ((i % n) + 0.5) * CELL, y: (((i / n) | 0) + 0.5) * CELL });

  // ---- what goes where: each thing keeps its distance from the ones before it ----
  const taken = []; // { x, y, r }
  const free = (x, y, r) => taken.every((t) => Math.hypot(t.x - x, t.y - y) >= t.r + r);
  const cells = [...biggest];
  for (let i = cells.length - 1; i > 0; i--) { const j = ri(0, i); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  /** An open spot at least `room` cells from the rock and `r` clear of everything placed so far, best by `score`; it's taken, then. */
  const spot = (room, r, score = null, keep = r) => {
    let best = -1, bs = -Infinity;
    for (const i of cells) {
      if (clear[i] < room) continue;
      const p = mid(i);
      if (!free(p.x, p.y, r)) continue;
      if (!score) { best = i; break; }
      const s = score(i);
      if (s > bs) [best, bs] = [i, s];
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
  if (theme === 'frozen') { const l = spot(4, 900, (i) => steps[i] + clear[i] * 9, 1000); out.lair = { x: l.x, y: l.y, r: 760, i: l.i }; }

  // The traders' camps: a man, his tent and a lantern, a few cells of safe ground round them.
  for (let c = 0; c < cfg.camps; c++) {
    const s = spot(3, 700, c === 0 ? (i) => -Math.abs(steps[i] - 14) : null, 520);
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
    const d = walk(to), points = [];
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
  const keepClear = (r) => ({ x, y }, m) => taken.every((t) => Math.hypot(t.x - x, t.y - y) > r + m);

  if (theme === 'ocean') {
    out.airs = traders.map((t) => ({ x: t.x, y: t.y, r: 270 }));
    out.airs.push({ x: up.x, y: up.y, r: 170 });
    for (let k = 0; k < 16; k++) { const s = spot(1, 420, null, 190); if (s) out.airs.push({ x: s.x, y: s.y, r: ri(100, 140) }); }
    if (down) thing('sub', down.x + 40, down.y - 330 < CELL * 3 ? down.y + 330 : down.y - 330, 520, 130); // the submarine that found the trench first
    out.leaves = [];
    for (const i of cells) if (out.leaves.length < 120 && rnd() < 0.16) { const p = mid(i), r = ri(60, 105); if (free(p.x, p.y, r)) out.leaves.push({ x: p.x, y: p.y, r }); }
    for (const i of cells) {
      const p = mid(i), x = p.x + (rnd() - 0.5) * 90, y = p.y + (rnd() - 0.5) * 90, r = rnd();
      if (!free(x, y, 60)) continue;
      if (r < 0.1) thing('coral', x, y, ri(40, 80), ri(40, 80));
      else if (r < 0.14) { const s = ri(40, 70); thing('seastone', x, y, s, s, { solid: true }); }
      else if (r < 0.17) thing('bones', x, y, 48, 32);
      else if (r < 0.185) thing('skeleton', x, y, 90, 90, { a: rnd() * 6.28 });
    }
  }
  if (theme === 'jungle') {
    const ends = [];
    for (let k = 0; k < 6; k++) { const s = spot(1, 300, null, 0); if (s) ends.push(s.i); }
    for (let k = 0; k + 1 < ends.length; k += 2) rivers.push(river(ends[k], ends[k + 1], 96));
    rivers.push(river(up.i, ends[0] ?? down.i, 96)); // (the trench comes out in the river)
    for (let k = 0; k < 4; k++) { const s = spot(3, 380, null, 330); if (s) lakes.push({ x: s.x, y: s.y, r: ri(190, 270) }); }
    const wet = (x, y, m) => rivers.some((r) => lineDistance(r.points, x, y) < r.width / 2 + m) || lakes.some((l) => Math.hypot(l.x - x, l.y - y) < l.r + m);
    const onCamp = keepClear(0);
    out.leaves = [];
    for (const i of cells) {
      const p = mid(i), x = p.x + (rnd() - 0.5) * 80, y = p.y + (rnd() - 0.5) * 80, r = rnd();
      if (traders.some((t) => Math.hypot(t.x - x, t.y - y) < 260) || passages.some((t) => Math.hypot(t.x - x, t.y - y) < 230) || !onCamp({ x: -9e9, y: -9e9 }, 0)) continue;
      if (r < 0.17 && out.leaves.length < 170) { const s = ri(65, 120); if (!wet(x, y, s * 0.4)) out.leaves.push({ x: Math.round(x), y: Math.round(y), r: s }); }
      else if (r < 0.28) { if (!wet(x, y, 50) && clear[i] >= 1) thing('jungletree', x, y, 54, 54, { solid: true, r: ri(120, 190) }); }
      else if (r < 0.4) thing('fern', x, y, ri(50, 80), ri(50, 80));
      else if (r < 0.43) { if (!wet(x, y, 40)) thing('glowshroom', x, y, 44, 44); }
      else if (r < 0.44) { if (!wet(x, y, 60)) thing('nest', x, y, 100, 90); }
      else if (r < 0.455) { if (!wet(x, y, 60)) thing('dinobones', x, y, 150, 80, { a: rnd() * 6.28 }); }
    }
    if (down) thing('volcano', down.x, down.y, 560, 560);
  }
  if (theme === 'lava') {
    out.lavas = [];
    for (let k = 0; k < 34; k++) { const s = spot(2, 260, null, 0); if (s) { const r = Math.min(ri(130, 340), clear[s.i] * CELL * 0.75); if (!taken.slice(0, -1).some((t) => t.r > 0 && Math.hypot(t.x - s.x, t.y - s.y) < r + 330)) { out.lavas.push({ x: s.x, y: s.y, r: Math.round(r) }); taken.at(-1).r = r * 0.7; } } }
    const ends = [];
    for (let k = 0; k < 8; k++) { const s = spot(1, 320, null, 0); if (s) ends.push(s.i); }
    out.lavaRivers = [];
    for (let k = 0; k + 1 < ends.length; k += 2) out.lavaRivers.push(river(ends[k], ends[k + 1], 90));
    const hot = (x, y, m) => out.lavas.some((l) => Math.hypot(l.x - x, l.y - y) < l.r + m) || out.lavaRivers.some((r) => lineDistance(r.points, x, y) < (r.width / 2) * cfg.lava.surge + m);
    out.hot = hot;
    const hotCell = new Uint8Array(n * n); // (cells too near it to walk through)
    for (const i of biggest) { const p = mid(i); hotCell[i] = hot(p.x, p.y, 70) ? 1 : 0; }
    // Rock bridges, wherever the way to a camp, the way down or a chest has to cross it.
    out.bridges = [];
    const bridged = new Set();
    out.span = (to) => {
      const cost = new Int32Array(n * n).fill(1e9), from = new Int32Array(n * n).fill(-1), queue = [[up.i]]; // (queue[c]: the cells that cost c)
      cost[up.i] = 0;
      for (let c = 0; c < queue.length && cost[to] >= c; c++) {
        for (const i of queue[c] ?? []) {
          if (cost[i] < c) continue;
          for (const [dx, dy] of SIDES) {
            const j = i + dy * n + dx;
            if (!g[j]) continue;
            const next = c + (hotCell[j] && !bridged.has(j) ? 18 : 2) + (clear[j] < 2 ? 1 : 0);
            if (next < cost[j]) { cost[j] = next; from[j] = i; (queue[next] ??= []).push(j); }
          }
        }
      }
      const path = [];
      for (let i = to; i >= 0; i = from[i]) path.unshift(i);
      for (const [k, i] of path.entries()) {
        const p = mid(i);
        if (bridged.has(i) || !hot(p.x, p.y, 80)) continue;
        bridged.add(i);
        const a = path[k - 1] ?? i, b = path[k + 1] ?? i, across = Math.abs(a - i) === 1 || Math.abs(b - i) === 1, along = Math.abs(a - i) === n || Math.abs(b - i) === n;
        const w = across ? CELL : 104, h = along ? CELL : 104; // (a slab the way you're going; a whole square at a turn)
        out.bridges.push({ x: p.x - w / 2, y: p.y - h / 2, w, h });
      }
      return path;
    };
    out.crusts = [];
  }
  if (theme === 'frozen') {
    out.ices = [];
    for (let k = 0; k < 20; k++) { const s = spot(3, 330, null, 0); if (s) { const r = Math.min(ri(200, 430), clear[s.i] * CELL * 0.85); if (!traders.some((t) => Math.hypot(t.x - s.x, t.y - s.y) < r + 330)) { out.ices.push({ x: s.x, y: s.y, r: Math.round(r) }); taken.at(-1).r = r; } } }
    out.warms = traders.map((t) => ({ x: t.x, y: t.y, r: 300 }));
    for (let k = 0; k < 12; k++) {
      const s = spot(1, 480, null, 260);
      if (!s) continue;
      out.warms.push({ x: s.x, y: s.y, r: 210 });
      if (k % 2) thing('hotspring', s.x, s.y, 170, 150); else thing('campfire', s.x, s.y, 40, 40, { solid: true });
    }
    for (const i of cells) {
      const p = mid(i), x = p.x + (rnd() - 0.5) * 90, y = p.y + (rnd() - 0.5) * 90, r = rnd();
      if (!free(x, y, 40) || out.ices.some((l) => Math.hypot(l.x - x, l.y - y) < l.r + 40)) continue;
      if (r < 0.09) { const s = ri(34, 60); thing('icespike', x, y, s, s, { solid: true }); }
      else if (r < 0.2) thing('drift', x, y, ri(90, 150), ri(60, 100));
      else if (r < 0.215) thing('frozenman', x, y, 60, 60, { solid: true });
      else if (r < 0.23) thing('dinobones', x, y, 150, 80, { a: rnd() * 6.28 });
    }
  }
  // Chests, in against the rock, further in the better; the frozen world's best are in the lair.
  const hot = out.hot;
  const lairSpots = out.lair ? 4 : 0;
  for (let k = 0; k < cfg.chests; k++) {
    const s = k < lairSpots ? { x: out.lair.x + (k - 1.5) * 110, y: out.lair.y - 230, i: -1 } : spot(1, 240, (i) => (clear[i] === 1 ? 40 : 0) + steps[i] * 0.4 * rnd(), 150);
    if (!s || (hot?.(s.x, s.y, 90))) continue;
    const c = { x: Math.round(s.x - 30), y: Math.round(s.y - 20), w: 60, h: 40 };
    decor.push({ k: 'chest', ...c, solid: true, seed: ri(0, 9999), rich: k < lairSpots });
    cabinets.push({ ...c, rot: 0, rich: k < lairSpots });
    if (theme === 'lava') out.span(s.i);
  }
  if (theme === 'lava') {
    const ways = new Set();
    for (const i of [down?.i, ...traders.map((t) => at(Math.floor(t.x / CELL), Math.floor(t.y / CELL)))]) if (i !== undefined) for (const j of out.span(i)) ways.add(j);
    // Thin crust beside the lava, off the beaten track: it holds you a moment, then it doesn't.
    for (const i of cells) {
      const p = mid(i);
      if (out.crusts.length < 70 && !ways.has(i) && rnd() < 0.5 && hot(p.x, p.y, 120) && !hot(p.x, p.y, 10) && free(p.x, p.y, 80)) out.crusts.push({ x: p.x - CELL / 2, y: p.y - CELL / 2, w: CELL, h: CELL });
      else {
        const r = rnd(), x = p.x + (rnd() - 0.5) * 80, y = p.y + (rnd() - 0.5) * 80;
        if (hot(x, y, 50) || !free(x, y, 40) || out.bridges.some((b) => x > b.x - 40 && x < b.x + b.w + 40 && y > b.y - 40 && y < b.y + b.h + 40)) continue;
        if (r < 0.08) { const s = ri(34, 64); thing('basalt', x, y, s, s, { solid: true }); }
        else if (r < 0.12) thing('vent', x, y, 40, 40);
        else if (r < 0.14) thing('bones', x, y, 48, 32);
      }
    }
  }
  const { hot: _h, span: _s, lair, ...rest } = out;
  let grid = '';
  for (let i = 0; i < g.length; i++) grid += g[i] ? UG.CAVE : UG.ROCK;
  return {
    theme, cell: CELL, cols: n, rows: n, grid, lines: [], stations: [], bunkers, decor, cabinets, ladders: [], caves: [], lakes, channels: [], rivers, halls: [], gold: [], miner: null, traders, doors: [],
    passages, pace: cfg[theme].pace, ...rest, ...(lair ? { lair: { x: lair.x, y: lair.y, r: lair.r } } : {}),
  };
}

/** One of the deep worlds, as a map the World can be built from. */
export function depthMap(theme) {
  const layout = generateDepth(theme), size = layout.cols * CELL;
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

  /** In a pocket of air (the ocean). */
  inAir(x, y) {
    return inCircle(this.layout.airs, x, y);
  }

  /** Under cover: kelp, or undergrowth that hasn't burnt off. */
  inLeaves(x, y) {
    return Boolean(this.layout.leaves?.some((l, i) => Math.hypot(l.x - x, l.y - y) < l.r && !this.burnt.has(i)));
  }

  inLava(x, y) {
    const l = this.layout;
    if (!l.lavas || l.bridges.some((b) => inRect(b, x, y))) return false;
    if (this.crusts.some((c) => c.state === 2 && inRect(c, x, y))) return true;
    if (inCircle(l.lavas, x, y)) return true;
    const wide = 1 + (config.depths.lava.surge - 1) * this.surge;
    return l.lavaRivers.some((r) => lineDistance(r.points, x, y) < (r.width / 2) * wide);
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
    return o.base;
  }

  /** The way on that p's standing at, if any. */
  passageNear(p) {
    return this.layout.passages.find((o) => Math.hypot(o.x - p.x, o.y - p.y) < config.depths.passReach + p.radius) ?? null;
  }

  #hurt(p, share, what) {
    if (!p.alive || p.health <= 0) return;
    p.hurt(p.maxHealth * share);
    if (p.health <= 0) this.kills.push([p, what]);
  }

  step(dt) {
    this.time += dt;
    const cfg = config.depths[this.theme], people = [...this.world.players.values()].filter((p) => p.alive);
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
        p.air = Math.max(0, p.air - (100 / c.airSec) * (p.input.boost ? c.hurry : 1) * (geared ? 1 : c.noGear) * dt);
      }
      if (p.air < 25 && !p.airTold) { p.airTold = true; this.events.push({ player: p, kind: 'air_low' }); }
      if (p.air > 40) p.airTold = false;
      if (p.air <= 0) this.#hurt(p, c.drownPerSec * dt, 'the ocean');
    }
  }

  #lava(c, people, dt) {
    // The rivers rise now and then, a warning first.
    const cycle = this.time % c.surgeEverySec, at = c.surgeEverySec - c.surgeSec;
    const was = this.surge;
    this.surge = cycle < at ? 0 : Math.min(1, (cycle - at) / c.surgeRiseSec, (c.surgeEverySec - cycle) / c.surgeRiseSec);
    if (was === 0 && this.surge > 0) for (const p of people) this.events.push({ player: p, kind: 'lava_rising' });
    for (const k of this.crusts) {
      if (k.state === 0) { if (people.some((p) => inRect(k, p.x, p.y))) Object.assign(k, { state: 1, t: c.crackSec }); continue; }
      if ((k.t -= dt) > 0) continue;
      if (k.state === 1) Object.assign(k, { state: 2, t: c.goneSec }); else k.state = 0;
    }
    for (const p of people) if (this.inLava(p.x, p.y)) this.#hurt(p, c.burnPerSec * dt, 'the lava');
  }

  /** The frozen world: you lose your warmth, slower in a sheepskin coat, and get it back by a fire or a hot spring. */
  #cold(c, people, dt) {
    for (const p of people) {
      p.warmth ??= 100;
      const warm = inCircle(this.layout.warms, p.x, p.y) || this.world.fires.some((f) => Math.hypot(f.x - p.x, f.y - p.y) < f.r + 130);
      if (warm) p.warmth = Math.min(100, p.warmth + c.warmPerSec * dt);
      else p.warmth = Math.max(0, p.warmth - (100 / c.coldSec) * (this.hasGear(p, 'coat') ? c.coat : 1) * dt);
      if (p.warmth < 25 && !p.coldTold) { p.coldTold = true; this.events.push({ player: p, kind: 'cold' }); }
      if (p.warmth > 40) p.coldTold = false;
      if (p.warmth <= 0) this.#hurt(p, c.freezePerSec * dt, 'the cold');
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

  /** For `p`'s snapshot: [air, warmth (null where there's no such thing), how far the lava's risen, crusts not firm [i, state], leaves burnt off]. */
  state(p) {
    return [
      this.wet && p ? Math.round(p.air ?? 100) : null,
      this.theme === 'frozen' && p ? Math.round(p.warmth ?? 100) : null,
      Math.round(this.surge * 100) / 100,
      this.crusts.flatMap((c, i) => (c.state ? [[i, c.state]] : [])),
      [...this.burnt.keys()],
    ];
  }
}
