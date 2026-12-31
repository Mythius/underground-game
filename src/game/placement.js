import { buildBuilding, BUILDING_TYPES } from './buildings.js';
import { randRange } from '../utils/math.js';
import { makeLot } from './parking.js';

// Town planning: a city in the middle (asphalt streets with sidewalks) and countryside around it
// (gravel roads). Every building fronts onto a road with its main door facing it — close in the city,
// anywhere from close to well back in the country (a gravel path leads up to the door). Businesses and
// warehouses get a few parking spaces beside them. Shacks hide in the woods, far from any road.

export const SIDEWALK = 40;

/** Building types that belong in the city; everything else goes in the countryside. */
export const CITY_TYPES = new Set(['laundry', 'shop', 'kiosk', 'bar', 'casino', 'bank', 'police', 'market', 'gunstore', 'dealership', 'panelka', 'office', 'church', 'garages', 'house', 'garage']);
/** Types that get parking spaces of their own. */
export const BUSINESS_TYPES = new Set([
  'shop', 'kiosk', 'casino', 'bank', 'police', 'market', 'gunstore', 'dealership', 'office', 'gas',
  'logging', 'farm', 'mine', 'oilwell', 'scrapyard', 'junkyard', 'quarry', 'smallwarehouse', 'warehouse', 'bigwarehouse',
  'sawmill', 'furniture', 'flourmill', 'bakery', 'foundry', 'machineshop', 'refinery', 'glassworks', 'carfactory', 'gunfactory',
]);

/** The city: a square of `size` in the middle of the map. */
export const cityBox = (width, height, size) => ({ x: Math.round(width / 2 - size / 2), y: Math.round(height / 2 - size / 2), w: size, h: size });
export const inBox = (box, x, y) => Boolean(box) && x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;

/** Is (x, y) on an asphalt (city) road? Everywhere else — gravel roads, grass, snow — has less grip. */
export function onAsphalt(roads, city, x, y) {
  if (city && !inBox(city, x, y)) return false;
  return roads.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
}

/**
 * The outskirts, less like graph paper: of a grid of long roads (`ys`, `xs`: where they start across the map), drops
 * stretches of the outer ones at random, and most of the ends that run off the map. What's left is all joined up, with no
 * dead ends (but for the tunnels at the edge). Returns the roads, each as long as it runs without a gap.
 */
function wildEdges(ys, xs, width, height, wide) {
  const R = ys.length, C = xs.length, ring = (i, n) => Math.min(i, n - 1 - i), node = (r, c) => r * C + c;
  const links = []; // { across, line (which road), k (which stretch of it), a, b (the crossings it joins; b null: off the map) }
  const add = (across, line, k, n, lines, at) => {
    const off = k === 0 || k === n, outer = ring(line, lines), end = off ? 0 : ring(k - 1, n - 1); // (0: at the very edge)
    const chance = off ? (outer ? 0.32 : 0.1) : outer === 0 ? 0.48 : end === 0 ? 0.7 : outer === 1 ? 0.86 : 1;
    const ends = [k - 1, k].filter((i) => i >= 0 && i < n).map(at);
    links.push({ across, line, k, a: ends[0], b: ends[1] ?? null, keep: Math.random() < chance });
  };
  for (let r = 0; r < R; r++) for (let k = 0; k <= C; k++) add(true, r, k, C, R, (c) => node(r, c));
  for (let c = 0; c < C; c++) for (let k = 0; k <= R; k++) add(false, c, k, R, C, (r) => node(r, c));
  // A way through the mountains on every side.
  for (const [across, lines, n] of [[true, R, C], [false, C, R]]) for (const k of [0, n]) {
    const line = 2 + Math.floor(Math.random() * Math.max(1, lines - 4));
    for (const l of links) if (l.across === across && l.line === line && (l.k === k || l.k === (k ? n - 1 : 1))) l.keep = true;
  }
  // Dead ends go, till there are none; then anything not joined to the middle.
  for (let again = true; again;) {
    again = false;
    const meet = new Map();
    for (const l of links) if (l.keep) for (const e of [l.a, l.b]) if (e !== null) meet.set(e, (meet.get(e) ?? 0) + 1);
    for (const l of links) if (l.keep && [l.a, l.b].some((e) => e !== null && meet.get(e) < 2)) { l.keep = false; again = true; }
  }
  const reached = new Set([node(R >> 1, C >> 1)]);
  for (let grew = true; grew;) {
    grew = false;
    for (const l of links) if (l.keep && l.b !== null && reached.has(l.a) !== reached.has(l.b)) { reached.add(l.a).add(l.b); grew = true; }
  }
  const roads = [];
  for (const [across, lines, n, starts, crossed, size] of [[true, R, C, ys, xs, width], [false, C, R, xs, ys, height]]) {
    for (let line = 0; line < lines; line++) {
      const kept = links.filter((l) => l.across === across && l.line === line).map((l) => l.keep && reached.has(l.a)); // (in order along it)
      for (let k = 0; k <= n; k++) {
        if (!kept[k]) continue;
        const first = k;
        while (kept[k + 1]) k++;
        const from = first === 0 ? 0 : crossed[first - 1], to = k === n ? size : crossed[k] + wide;
        roads.push(across ? { x: from, y: starts[line], w: to - from, h: wide } : { x: starts[line], y: from, w: wide, h: to - from });
      }
    }
  }
  return roads;
}

/** A road at random: short ones (stretches out at the edge) come up less often than long ones. */
export function pickRoad(roads) {
  for (let i = 0; i < 50; i++) { const r = roads[Math.floor(Math.random() * roads.length)]; if (!r || Math.random() < Math.max(r.w, r.h) / 8000) return r; }
  return roads[0];
}

/**
 * Roads: long country roads across the whole map every ~2200 (gravel outside the city), plus a ring
 * road round the city and a tighter grid of city streets inside it.
 */
export function generateTownRoads(width, height, city, { mainWidth = 270, streetWidth = 220, spacing = 2200, streetSpacing = 900, wild = false } = {}) {
  let roads = [];
  const across = (size) => {
    const n = Math.max(2, Math.round(size / spacing));
    return Array.from({ length: n }, (_, k) => Math.round(((k + 0.5) / n + randRange(-0.12, 0.12) / n) * size - mainWidth / 2));
  };
  const ys = across(height), xs = across(width);
  for (const y of ys) roads.push({ x: 0, y, w: width, h: mainWidth });
  for (const x of xs) roads.push({ x, y: 0, w: mainWidth, h: height });
  if (wild && ys.length > 5 && xs.length > 5) roads = wildEdges(ys, xs, width, height, mainWidth);
  if (!city) return roads;
  const main = [...roads];
  const clear = (r, gap) => !main.concat(roads).some((o) => (o.w > o.h) === (r.w > r.h) && (r.w > r.h ? Math.abs(o.y - r.y) < gap : Math.abs(o.x - r.x) < gap));
  // Ring road (streets end on it, so every street has a junction at both ends).
  const { x, y, w, h } = city;
  // (Inside the city box, so the whole town — ring included — is asphalt.)
  const ring = [
    { x, y, w, h: streetWidth },
    { x, y: y + h - streetWidth, w, h: streetWidth },
    { x, y, w: streetWidth, h },
    { x: x + w - streetWidth, y, w: streetWidth, h },
  ];
  for (const r of ring) if (clear(r, 500)) roads.push(r);
  // Streets between the ring roads, skipping any too close to a road already there.
  for (let sy = y + streetSpacing; sy < y + h - streetSpacing / 2; sy += streetSpacing) {
    const r = { x, y: Math.round(sy + randRange(-60, 60)), w, h: streetWidth };
    if (clear(r, 560)) roads.push(r);
  }
  for (let sx = x + streetSpacing; sx < x + w - streetSpacing / 2; sx += streetSpacing) {
    const r = { x: Math.round(sx + randRange(-60, 60)), y, w: streetWidth, h };
    if (clear(r, 560)) roads.push(r);
  }
  return roads;
}

/**
 * Work sites (mine, lumberyards, farms, oil fields), each filling a whole country block between the
 * long gravel roads, its gate facing one of them. `counts`: { type: n }. Returns the buildings.
 */
export function placeSites({ width, height, roads, city, counts, avoid = [], isWet = () => false, prison = false }) {
  // (The long country roads, stretches of which may be missing out at the edge: each once, all the way across.)
  const once = (list) => list.filter((r, i) => list.findIndex((o) => o.x === r.x && o.y === r.y) === i);
  const outside = (r) => !city || r.x < city.x || r.y < city.y || r.x + r.w > city.x + city.w || r.y + r.h > city.y + city.h;
  const horizontal = once(roads.filter((r) => r.w > r.h && outside(r)).map((r) => ({ x: 0, y: r.y, w: width, h: r.h }))).sort((a, b) => a.y - b.y);
  const vertical = once(roads.filter((r) => r.h > r.w && outside(r)).map((r) => ({ x: r.x, y: 0, w: r.w, h: height }))).sort((a, b) => a.x - b.x);
  const M = 70; // keep off the roads
  const blocks = [];
  for (let i = 0; i + 1 < vertical.length; i++) {
    for (let j = 0; j + 1 < horizontal.length; j++) {
      const b = { x: vertical[i].x + vertical[i].w + M, y: horizontal[j].y + horizontal[j].h + M, w: 0, h: 0 };
      b.w = vertical[i + 1].x - M - b.x;
      b.h = horizontal[j + 1].y - M - b.y;
      if (b.w < 900 || b.h < 900) continue;
      if (city && overlaps(b, city, 400)) continue;
      if (avoid.some((a) => overlaps(b, a, 20)) || isWet(b)) continue;
      // Which sides of it have a road all along (as rotations: 0 = south, 1 = west, 2 = north, 3 = east).
      const has = (strip) => roads.some((r) => strip.x >= r.x && strip.y >= r.y && strip.x + strip.w <= r.x + r.w && strip.y + strip.h <= r.y + r.h);
      const gates = [{ x: b.x, y: b.y + b.h + M + 9, w: b.w, h: 1 }, { x: b.x - M - 9, y: b.y, w: 1, h: b.h }, { x: b.x, y: b.y - M - 9, w: b.w, h: 1 }, { x: b.x + b.w + M + 9, y: b.y, w: 1, h: b.h }]
        .flatMap((strip, rot) => (has(strip) ? [rot] : []));
      if (gates.length) blocks.push({ ...b, gates });
    }
  }
  blocks.sort(() => Math.random() - 0.5);
  const out = [];
  // One of each kind first (so a map short of blocks drops extras, never a whole resource), then the rest.
  // The mine gets the biggest block.
  const kinds = Object.keys(counts).filter((t) => counts[t] > 0).sort((a, b) => (b === 'mine') - (a === 'mine'));
  const order = [...kinds, ...Object.entries(counts).flatMap(([t, n]) => Array(Math.max(0, n - 1)).fill(t))];
  if (prison) order.splice(order[0] === 'mine' ? 1 : 0, 0, 'prison'); // right after the mine
  if (order[0] === 'mine') blocks.sort((a, b) => b.w * b.h - a.w * a.h);
  // The prison: on the edge of town (the free block nearest the middle of it).
  const town = city ? { x: city.x + city.w / 2, y: city.y + city.h / 2 } : { x: width / 2, y: height / 2 };
  const nearTown = (b) => Math.hypot(b.x + b.w / 2 - town.x, b.y + b.h / 2 - town.y);
  for (const type of order) {
    const block = type === 'prison' && blocks.length ? blocks.splice(blocks.indexOf(blocks.reduce((a, b) => (nearTown(b) < nearTown(a) ? b : a))), 1)[0] : blocks.shift();
    if (!block) break;
    // Gate toward one of its roads: rot 0 = south, 1 = west, 2 = north, 3 = east.
    const rot = block.gates[Math.floor(Math.random() * block.gates.length)];
    let size = rot % 2 ? { w: Math.round(block.h), h: Math.round(block.w) } : { w: Math.round(block.w), h: Math.round(block.h) };
    let { x, y } = block;
    if (type === 'oilwell' || type === 'prison') {
      // Oil fields take a quarter of the block (half each way), against the road their gate faces; the
      // prison is about the mine's size at most.
      size = type === 'prison'
        ? { w: Math.min(size.w, 1900), h: Math.min(size.h, 1900) }
        : { w: Math.round(Math.min(size.w, Math.max(700, size.w / 2))), h: Math.round(Math.min(size.h, Math.max(700, size.h / 2))) };
      const fw = rot % 2 ? size.h : size.w, fh = rot % 2 ? size.w : size.h; // its footprint on the map
      x += [(block.w - fw) / 2, 0, (block.w - fw) / 2, block.w - fw][rot];
      y += [block.h - fh, (block.h - fh) / 2, 0, (block.h - fh) / 2][rot];
    }
    out.push(buildBuilding(type, Math.round(x), Math.round(y), rot, out.length + 1, size));
    if (order[0] === 'mine' && type === 'mine') blocks.sort(() => Math.random() - 0.5); // the rest anywhere
  }
  return out;
}

/** For each rotation: which way the main (widest outside) door — or the seller — faces, and the size. Cached per type. */
const facingCache = new Map();
function facings(type) {
  if (facingCache.has(type)) return facingCache.get(type);
  const out = [0, 1, 2, 3].map((rot) => {
    const b = buildBuilding(type, 0, 0, rot, 0);
    const doors = b.doors.filter((d) => d.exterior).sort((a, c) => Math.max(c.w, c.h) - Math.max(a.w, a.h));
    // No doors (kiosk window, gas forecourt, open farm): face the way the seller looks out.
    const look = b.npc ? [Math.round(Math.cos(b.npc.angle)), Math.round(Math.sin(b.npc.angle))] : [null, null];
    return { rot, w: b.w, h: b.h, nx: doors[0]?.nx ?? look[0], ny: doors[0]?.ny ?? look[1] };
  });
  facingCache.set(type, out);
  return out;
}

const overlaps = (a, b, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/**
 * Places `count` buildings (types in `fixed` first, exactly that many; then cycling through the rest)
 * along the roads. Returns { buildings, lots } (lots: the parking beside businesses, with `building`).
 */
export function placeTown({ width, height, roads, city, count, fixed = {}, remote = new Set(), avoid = [], isWet = () => false, pre = [] }) {
  const others = Object.keys(BUILDING_TYPES).filter((t) => !(t in fixed) && t !== 'station');
  // One of each fixed type first, so a crowded map drops extras rather than a whole kind (a quarry, a scrapyard).
  const order = [...Object.keys(fixed).filter((t) => fixed[t] > 0), ...Object.entries(fixed).flatMap(([t, n]) => Array(Math.max(0, n - 1)).fill(t))];
  for (let i = 0; order.length < count; i++) order.push(others[i % others.length]);
  const placed = [...pre]; // already placed (the work sites)
  const lots = [];
  const cityRoads = city ? roads.filter((r) => overlaps(r, city, -1)) : roads;
  const roadGap = (r) => (city && overlaps(r, city, -1) ? SIDEWALK + 8 : 20); // keep off roads (and city sidewalks)
  const blocked = (r, gap, ignoreRoad = null) =>
    r.x < 100 || r.y < 100 || r.x + r.w > width - 100 || r.y + r.h > height - 100 ||
    placed.some((b) => overlaps(r, b, gap)) || lots.some((l) => overlaps(r, l, 12)) || avoid.some((a) => overlaps(r, a, 30)) ||
    roads.some((o) => o !== ignoreRoad && overlaps(r, o, roadGap(o))) || isWet(r);

  /** A free spot for a `type` right beside building (or rect) s, the same way round and as near the road; or undefined. */
  const besideOf = (type, s) => {
    const f = facings(type).find((o) => o.rot === s.rot);
    const x = f.nx > 0 ? s.x + s.w - f.w : s.x, y = f.ny > 0 ? s.y + s.h - f.h : s.y;
    return (f.nx ? [[x, s.y + s.h + 30], [x, s.y - f.h - 30]] : [[s.x + s.w + 30, y], [s.x - f.w - 30, y]])
      .map(([ax, ay]) => ({ x: Math.round(ax), y: Math.round(ay), w: f.w, h: f.h, rot: s.rot }))
      .find((r) => !blocked(r, 25) && !(city && overlaps(r, city, 20)));
  };

  for (const type of order.slice(0, Math.max(count, 0))) {
    const id = placed.length + 1;
    if (remote.has(type)) {
      // Out in the woods, well away from any road.
      const { w, h } = facings(type)[0];
      for (let attempt = 0; attempt < 300; attempt++) {
        const r = { x: Math.round(randRange(150, width - 150 - w)), y: Math.round(randRange(150, height - 150 - h)), w, h };
        if (blocked(r, 120) || roads.some((o) => overlaps(r, o, 700)) || inBox(city, r.x + w / 2, r.y + h / 2)) continue;
        placed.push(buildBuilding(type, r.x, r.y, Math.floor(Math.random() * 4), id));
        break;
      }
      continue;
    }
    if (type === 'junkyard') { // (it went in with a scrapyard; if not: beside any of them, or wherever there's room)
      if (placed.some((b) => b.type === type)) continue;
      const spot = placed.filter((b) => b.type === 'scrapyard').map((b) => besideOf(type, b)).find(Boolean);
      if (spot) { placed.push(buildBuilding(type, spot.x, spot.y, spot.rot, id)); continue; }
    }
    const withJunkyard = type === 'scrapyard' && fixed.junkyard > 0 && !placed.some((b) => b.type === 'junkyard');
    const inCityType = Boolean(city) && CITY_TYPES.has(type);
    const pool = inCityType ? cityRoads : roads;
    for (let attempt = 0; attempt < (inCityType ? 1500 : 500); attempt++) {
      const road = inCityType ? pool[Math.floor(Math.random() * pool.length)] : pickRoad(pool);
      if (!road) break;
      const horizontal = road.w > road.h;
      const side = Math.random() < 0.5 ? -1 : 1; // which side of the road (−1: above / left)
      const toRoad = horizontal ? [0, -side] : [-side, 0]; // the way the front door must face
      const options = facings(type).filter((f) => (f.nx === null ? (horizontal ? f.w >= f.h : f.h >= f.w) : f.nx === toRoad[0] && f.ny === toRoad[1]));
      if (!options.length) break;
      const f = options[Math.floor(Math.random() * options.length)];
      const sidewalk = inCityType ? SIDEWALK : 0;
      // Setback from the road edge: snug in town; in the country often well back up a gravel path.
      const yard = /warehouse|^farm$|logging|mine|oilwell|scrapyard|junkyard|quarry/.test(type) ? 200 : 100;
      // Warehouses need room in front for a truck at the loading bay; other suppliers for a bay by the door.
      const near = /warehouse/.test(type) ? 195 : BUSINESS_TYPES.has(type) ? 100 : yard * 0.4;
      const setback = type === 'governor' ? Math.round(randRange(170, 220)) : Math.round(sidewalk + (inCityType ? randRange(8, 70) : Math.random() < 0.55 ? randRange(near, Math.max(near, yard) + 40) : randRange(Math.max(near, yard), 650)));
      const span = horizontal ? road.w : road.h;
      const along = (horizontal ? road.x : road.y) + randRange(150, span - 150);
      const r = horizontal
        ? { x: Math.round(along - f.w / 2), y: side > 0 ? road.y + road.h + setback : road.y - setback - f.h, w: f.w, h: f.h }
        : { x: side > 0 ? road.x + road.w + setback : road.x - setback - f.w, y: Math.round(along - f.h / 2), w: f.w, h: f.h };
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      if (city && inCityType !== (inBox(city, r.x, r.y) && inBox(city, r.x + r.w, r.y + r.h))) continue; // city types fully in town, the rest out of it
      if (city && !inCityType && overlaps(r, city, 60)) continue;
      if (city && type === 'governor' && !overlaps(r, city, 1200)) continue; // the governor lives just outside town
      if (blocked(r, inCityType ? 40 : 110)) continue;
      const junk = withJunkyard ? besideOf('junkyard', { ...r, rot: f.rot }) : null;
      if (withJunkyard && !junk && attempt < 400) continue; // (somewhere with room for both)
      const building = buildBuilding(type, r.x, r.y, f.rot, id);
      placed.push(building);
      if (junk) placed.push(buildBuilding('junkyard', junk.x, junk.y, junk.rot, id + 1));
      if (BUSINESS_TYPES.has(type)) addParking(building, road, horizontal, side, sidewalk);
      break;
    }
  }

  /** A few parking spaces right beside a business, against its road. */
  function addParking(b, road, horizontal, side, sidewalk) {
    const deep = 130;
    for (const spaces of [4, 3, 2]) {
      const long = spaces * 72;
      for (const end of Math.random() < 0.5 ? [1, -1] : [-1, 1]) {
        const lot = horizontal
          ? { x: Math.round(end > 0 ? b.x + b.w + 14 : b.x - 14 - long), y: side > 0 ? road.y + road.h + sidewalk : road.y - sidewalk - deep, w: long, h: deep }
          : { x: side > 0 ? road.x + road.w + sidewalk : road.x - sidewalk - deep, y: Math.round(end > 0 ? b.y + b.h + 14 : b.y - 14 - long), w: deep, h: long };
        if (lot.x < 50 || lot.y < 50 || lot.x + lot.w > width - 50 || lot.y + lot.h > height - 50) continue;
        if (placed.some((o) => o !== b && overlaps(lot, o, 10)) || overlaps(lot, b, 4) || lots.some((l) => overlaps(lot, l, 10))) continue;
        if (roads.some((o) => o !== road && overlaps(lot, o, roadGap(o))) || avoid.some((a) => overlaps(lot, a, 10)) || isWet(lot)) continue;
        lots.push({ ...makeLot({ ...lot, horizontal, side }), building: b.id });
        return;
      }
    }
  }

  return { buildings: placed, lots };
}
