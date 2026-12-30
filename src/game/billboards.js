import { inBox, SIDEWALK } from './placement.js';
import { nearPath } from './terrain.js';
import { waterDistance } from './water.js';

// The big propaganda billboards in and around the town: panels on two posts beside the roads, and on the flat
// roofs of apartment blocks and offices where the town has no room for one on the ground. They're worked out from
// the map (not saved with it): the same map always gets the same billboards. The pictures are the client's.

/** The designs (client: BILLBOARDS): about feeding the nation, and about standing by the government. */
export const FEED = [0, 1, 2, 3], POWER = [4, 5, 6, 7];
const LARGE = { w: 440, h: 275 }, MEDIUM = { w: 330, h: 206 };
export const LEG = 40; // how far below the panel its posts come down
const FOOT = 16;
const ROOFS = new Set(['panelka', 'office']); // flat, with no sign of their own

const overlap = (a, b, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** A number from 0 to 1 that only depends on (x, y): what order the spots are tried in. */
function luck(x, y) {
  let t = Math.imul(Math.round(x) + 0x9e37, 0x6c8e9cf5) ^ Math.imul(Math.round(y) + 0x79b9, 0x2545f491);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** The two feet of a billboard standing on the ground: what you walk (and drive) into. */
export const feetOf = (b) => (b.roof ? [] : [0.2, 0.8].map((k) => ({ x: Math.round(b.x + b.w * k - FOOT / 2), y: b.y + b.h + LEG - FOOT, w: FOOT, h: FOOT })));

/**
 * Where they stand: [{ x, y, w, h, art, roof? }], the panel as it's seen from above (it leans back, so it always
 * reads the right way up) and `roof` the building it's on. `avoid`: lots, bays, cash machines and other things on the ground.
 */
export function placeBillboards({ width, height, roads, city, buildings, water, paths, lamps = [], railway = null, avoid = [] }, cfg) {
  const out = [];
  const centre = (r) => [r.x + r.w / 2, r.y + r.h / 2];
  const near = (r, d) => out.some((o) => Math.hypot(centre(o)[0] - centre(r)[0], centre(o)[1] - centre(r)[1]) < d);
  const inTown = (r) => inBox(city, ...centre(r));
  const posts = lamps.map((l) => ({ x: l.x - 10, y: l.y - 10, w: 20, h: 20 }));

  const fits = (r) => {
    const all = { x: r.x, y: r.y, w: r.w, h: r.h + LEG };
    if (all.x < 80 || all.y < 80 || all.x + all.w > width - 80 || all.y + all.h > height - 80) return false;
    if (railway && overlap(all, railway, 20)) return false;
    if (roads.some((o) => overlap(all, o, inTown(o) || inTown(r) ? SIDEWALK + 2 : 20))) return false;
    if (buildings.some((b) => overlap(all, b, 16)) || avoid.some((o) => overlap(all, o, 12)) || posts.some((o) => overlap(all, o))) return false;
    if (feetOf(r).some((f) => nearPath(f.x + FOOT / 2, f.y + FOOT / 2, paths, 30))) return false; // (not on the way to someone's door)
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) if (waterDistance(water, all.x + (all.w * i) / 4, all.y + (all.h * j) / 4).d < 30) return false;
    return true;
  };
  /** Spots beside every road for a panel of this size: over the far side of a road running across, or to either side of one running down. */
  const beside = (size, town) => {
    const spots = [];
    for (const r of roads) {
      const across = r.w > r.h, len = across ? r.w : r.h, gap = town ? SIDEWALK + 6 : 34;
      for (let s = 160; s < len - 160 - size.w; s += town ? 60 : 150) for (const side of [-1, 1]) {
        const x = across ? r.x + s : side < 0 ? r.x - gap - size.w : r.x + r.w + gap;
        const y = across ? (side < 0 ? r.y - gap - size.h - LEG : r.y + r.h + gap) : r.y + s;
        const spot = { x: Math.round(x), y: Math.round(y), ...size };
        if (inTown(spot) === town) spots.push(spot);
      }
    }
    return spots;
  };
  const take = (spots, most, apart, order, ok) => {
    const ranked = spots.map((s) => [order(s), s]).sort((a, b) => a[0] - b[0]);
    for (const [, s] of ranked) {
      if (out.length >= most) return;
      if (!near(s, apart) && ok(s)) out.push(s);
    }
  };

  // In town: big ones where there's room, then on the roofs, then smaller ones in what gaps are left.
  const shuffled = (s) => luck(s.x, s.y);
  if (city) {
    take(beside(LARGE, true), Math.ceil(cfg.town / 2), cfg.townApart, shuffled, fits);
    const roofs = buildings.filter((b) => ROOFS.has(b.type) && inTown(b) && b.w >= MEDIUM.w + 20 && b.h >= MEDIUM.h + 8)
      .map((b) => ({ x: Math.round(b.x + (b.w - MEDIUM.w) / 2), y: Math.round(b.y + (b.h - MEDIUM.h) / 2), ...MEDIUM, roof: b.id }));
    take(roofs, cfg.town, cfg.townApart, shuffled, () => true);
    take(beside(MEDIUM, true), cfg.town, cfg.townApart, shuffled, fits);
  }
  // Out in the country: the roads into town first, thinning out with distance.
  const away = (s) => {
    if (!city) return luck(s.x, s.y);
    const [x, y] = centre(s), dx = Math.max(city.x - x, 0, x - city.x - city.w), dy = Math.max(city.y - y, 0, y - city.y - city.h);
    return Math.hypot(dx, dy) / cfg.countryReach + luck(s.x, s.y);
  };
  take(beside(LARGE, false), out.length + cfg.country, cfg.countryApart, away, fits);

  // The pictures: bread out by the fields, the government in town (and some of each everywhere), never the same one as those nearby.
  const farms = buildings.filter((b) => b.type === 'farm');
  const used = new Map();
  out.forEach((b, i) => {
    const [x, y] = centre(b), farm = farms.some((f) => Math.hypot(centre(f)[0] - x, centre(f)[1] - y) < 2200);
    const feed = farm || (inTown(b) ? i % 5 < 2 : i % 5 < 3);
    const close = out.slice(0, i).filter((o) => Math.hypot(centre(o)[0] - x, centre(o)[1] - y) < 3000).map((o) => o.art);
    const rank = (n) => (close.includes(n) ? 100 : 0) + (used.get(n) ?? 0) + luck(x + n * 31, y) / 2;
    b.art = [...(feed ? FEED : POWER)].sort((a, c) => rank(a) - rank(c))[0];
    used.set(b.art, (used.get(b.art) ?? 0) + 1);
  });
  return out;
}
