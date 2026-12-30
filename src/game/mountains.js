// The mountains round the edge of the map: solid rock, a few hundred units deep and never the same depth for long,
// with a tunnel wherever the railway (or a road) runs off the map. They're worked out from the map, not saved with it:
// the same map always gets the same mountains, and anything already standing near the edge is left clear.
//
//   sides: { n, s, w, e }, each a list of [from, to, depth] along that edge
//   portals: [{ side, from, to, depth, rail }], the tunnel mouths (each is one of the stretches in `sides`)

export const SIDES = ['n', 's', 'w', 'e'];
const STEP = 110; // about how long a stretch at one depth is
const MOUTH = 46; // how far into a tunnel's mouth you can step before it's shut

/** The rect from an edge, `depth` deep, between `from` and `to` along it. */
function edgeRect(side, from, to, depth, width, height) {
  if (side === 'n') return { x: from, y: 0, w: to - from, h: depth };
  if (side === 's') return { x: from, y: height - depth, w: to - from, h: depth };
  if (side === 'w') return { x: 0, y: from, w: depth, h: to - from };
  return { x: width - depth, y: from, w: depth, h: to - from };
}

/** Four strips along the edges, `deep` deep: kept clear of buildings when a town's laid out. */
export const edgeStrips = (width, height, deep) => SIDES.map((s) => edgeRect(s, 0, s === 'n' || s === 's' ? width : height, deep, width, height));

/** `things`: buildings and their parking, that the mountains stay well off; `lots`: other parking, that they just don't cover. */
export function placeMountains({ width, height, roads, railwayY = null, things = [], lots = [] }, cfg) {
  let seed = roads.reduce((h, r) => (Math.imul(h, 31) + Math.round(r.x * 7 + r.y * 13)) | 0, 17);
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), seed | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const [lo, hi] = cfg.depth;
  const sides = {}, portals = [];
  for (const side of SIDES) {
    const across = side === 'n' || side === 's', len = across ? width : height, deepest = across ? height : width;
    // A rect as this edge sees it: how far off it is, and between where and where along.
    const seen = (r) => {
      const [a, b] = across ? [r.x, r.x + r.w] : [r.y, r.y + r.h];
      return { a, b, off: side === 'n' ? r.y : side === 's' ? height - r.y - r.h : side === 'w' ? r.x : width - r.x - r.w };
    };
    const inWay = [];
    const mouths = [];
    for (const r of roads) {
      const v = seen(r), ends = (r.w > r.h) !== across; // (does it run into this edge, or along it?)
      if (ends && v.off <= 0) mouths.push({ from: v.a - 34, to: v.b + 34, rail: false });
      else inWay.push({ ...v, off: v.off - 30 });
    }
    if (railwayY !== null && !across) mouths.push({ from: railwayY - 84, to: railwayY + 84, rail: true });
    for (const t of things) { const v = seen(t); if (v.off < hi + 400) inWay.push({ a: v.a - 120, b: v.b + 120, off: v.off - 150 }); }
    for (const t of lots) { const v = seen(t); inWay.push({ a: v.a + 20, b: v.b - 20, off: v.off - 4 }); }
    const room = (a, b) => inWay.reduce((m, v) => (v.a < b && v.b > a ? Math.min(m, v.off) : m), deepest / 3);
    // Three waves of different lengths, and a bit of roughness: peaks and hollows.
    const waves = [[2900, 0.5], [1130, 0.32], [430, 0.18]].map(([l, k]) => [l * (0.85 + rnd() * 0.3), k, rnd() * 6.28]);
    const deep = (s) => {
      const wave = waves.reduce((n, [l, k, p]) => n + k * Math.sin((s / l) * 6.28 + p), 0);
      const corner = Math.max(0, 1 - Math.min(s, len - s) / 1100) ** 2 * (hi - lo);
      return lo + (hi - lo) * (0.5 + wave * 0.5) + corner;
    };
    const list = [];
    const stretch = (from, to) => { // rock from one tunnel to the next
      const n = Math.max(1, Math.round((to - from) / STEP));
      for (let k = 0; k < n; k++) {
        const a = Math.round(from + ((to - from) * k) / n), b = Math.round(from + ((to - from) * (k + 1)) / n);
        const d = Math.min(deep((a + b) / 2) + (rnd() - 0.5) * 70, room(a - 20, b + 20));
        if (b > a && d >= 60) list.push([a, b, Math.round(d)]);
      }
    };
    let at = 0;
    for (const m of mouths.sort((a, b) => a.from - b.from)) {
      const from = Math.round(Math.max(at, m.from)), to = Math.round(Math.min(len, m.to));
      if (to - from < 60) continue;
      if (from > at) stretch(at, from);
      const d = Math.round(Math.max(110, Math.min(lo + 60, room(from, to))));
      list.push([from, to, d]);
      portals.push({ side, from, to, depth: d, rail: m.rail });
      at = to;
    }
    if (at < len) stretch(at, len);
    sides[side] = list;
  }
  return { sides, portals };
}

/** What you can't walk through; with `mouth` 0, all of it, tunnel fronts too. (Keep in sync with mountainRects() in public/index.html.) */
export function mountainRects({ sides, portals }, width, height, mouth = MOUTH) {
  const mouths = new Set(portals.map((p) => `${p.side}${p.from}`));
  return SIDES.flatMap((side) => sides[side].map(([a, b, d]) => edgeRect(side, a, b, mouths.has(`${side}${a}`) ? d - mouth : d, width, height)));
}

/** A quick `inside(x, y, margin)`, and how deep the rock is at a point along an edge. */
export function mountainLookup({ sides }, width, height) {
  const CELL = 20, table = {};
  for (const side of SIDES) {
    table[side] = new Float32Array(Math.ceil((side === 'n' || side === 's' ? width : height) / CELL) + 1);
    for (const [a, b, d] of sides[side]) for (let i = Math.floor(a / CELL); i <= Math.floor((b - 1) / CELL); i++) table[side][i] = Math.max(table[side][i], d);
  }
  const depth = (side, s) => table[side][Math.max(0, Math.min(table[side].length - 1, Math.floor(s / CELL)))];
  return { depth, inside: (x, y, m = 0) => y < depth('n', x) + m || height - y < depth('s', x) + m || x < depth('w', y) + m || width - x < depth('e', y) + m };
}
