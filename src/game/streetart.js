import { config } from '../config.js';
import { hotbarOf } from './cargo.js';
import { WAREHOUSE_SIZES } from './buildings.js';
import { SIDEWALK, inBox } from './placement.js';

// Spray paint: with a can in hand you draw freehand near you, on what it sticks to: roads, the town's sidewalks,
// the roofs of cars (it goes along with them) and the inside of factories (the town's, and warehouses). A drawing is a lot of
// short strokes, each remembering who sprayed it, so it can be reported and wiped. It fades (the client draws it by
// its age) and is gone after two years of the game's seasons. Before that it goes if the server restarts, or if there's too much of it (the oldest goes first: yours when you're over your share, anyone's
// when the town is). The room sends each client only the paint in the squares around them (see Room#sendPaint).
// (Posters, which are furniture that hangs on walls, are in furnishing.js.)

/** A point on a car (from its middle, x to the front), in the world. */
const onCar = (v, x, y) => { const cos = Math.cos(v.angle), sin = Math.sin(v.angle); return [v.x + x * cos - y * sin, v.y + x * sin + y * cos]; };
/** Is `ok(x, y)` true all the way along a line? */
function along(pts, ok) {
  if (!ok(pts[0], pts[1])) return false;
  for (let i = 2; i < pts.length; i += 2) {
    const dx = pts[i] - pts[i - 2], dy = pts[i + 1] - pts[i - 1], n = Math.min(60, Math.max(1, Math.ceil(Math.hypot(dx, dy) / 10)));
    for (let k = 1; k <= n; k++) if (!ok(pts[i - 2] + (dx * k) / n, pts[i - 1] + (dy * k) / n)) return false;
  }
  return true;
}

/** How long paint lasts, in seconds of game time. */
export const paintLife = () => config.streetArt.years * config.environment.seasons.length * config.environment.seasonSec;

export class StreetArt {
  constructor(world) {
    this.world = world;
    this.strokes = new Map(); // id -> { id, by: { id, name }, c: colour, w: width, pts: [x, y, …], cell, len }
    this.cells = new Map(); // 'cx,cy' -> Set of strokes
    this.added = []; // strokes for the room to send on
    this.removed = []; // [id, cell] likewise
    this.nextId = 1;
    this.savedCars = new Map(); // a player's own car (carId) -> its square, 'v' + vehicle id: the paint's still on it when it's back from the garage
  }

  /** A few points of a line, as they're drawn. Returns an error code, or null. */
  spray(p, { c, w, pts, car = null }, now = Date.now()) {
    const cfg = config.streetArt, slot = p.inventory[p.selected];
    if (slot?.good !== 'paint') return 'no_paint';
    if (p.vehicle || p.hidden || p.jailed || p.carrying || !p.alive) return 'busy';
    if (this.world.depths?.theme === 'ocean') return 'too_wet';
    const v = car === null ? null : this.world.vehicles.get(car); // (on a car: points from its middle, x to the front)
    if (car !== null && !v) return 'too_far';
    if (v ? !this.#onRoof(v, pts) : !this.#sticks(p, pts)) return 'paint_wont_stick';
    let len = 0;
    for (let i = 0; i < pts.length; i += 2) {
      const [x, y] = v ? onCar(v, pts[i], pts[i + 1]) : [pts[i], pts[i + 1]], d = Math.hypot(x - p.x, y - p.y);
      if (d > cfg.reach + p.radius + 40) return 'too_far'; // (a little slack: they've walked on since)
      const t = d > 12 ? (d - 12) / d : 0; // (up to a wall's face, and on it, but not through it)
      if (!this.world.lineOfSight(p.x, p.y, p.x + (x - p.x) * t, p.y + (y - p.y) * t)) return 'too_far';
      if (i) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    }
    len = Math.max(len, 6); // (a dot)
    // No faster than a hand can go.
    const s = (p.spray ??= { left: cfg.pxPerSec, at: now, used: 0, looked: -Infinity, fined: -Infinity });
    s.left = Math.min(cfg.pxPerSec * 1.5, s.left + ((now - s.at) / 1000) * cfg.pxPerSec);
    s.at = now;
    if (len > s.left) return 'too_fast';
    s.left -= len;
    const by = { id: p.account?.guest ? null : p.account?.id ?? null, name: p.account?.name ?? p.name ?? '?' };
    this.#put({ at: this.world.gameTime, by, c, w, pts: pts.map(v ? (n) => Math.round(n * 10) / 10 : Math.round), len, cell: v ? `v${v.id}` : this.cellOf(pts[0], pts[1]) });
    this.#trim(by);
    s.used += len;
    if (s.used >= cfg.canLength) { // that can's empty
      s.used = 0;
      hotbarOf(p).add('paint', -1);
    }
    if (!this.world.underground && now - s.fined > cfg.fineEverySec * 1000 && now - s.looked >= 1000) { // (a look round once a second)
      s.looked = now;
      if (this.world.police.paintFine(p)) s.fined = now;
    }
    return null;
  }

  #put(s) {
    const stroke = { ...s, id: this.nextId++ };
    this.strokes.set(stroke.id, stroke);
    if (!this.cells.has(stroke.cell)) this.cells.set(stroke.cell, new Set());
    this.cells.get(stroke.cell).add(stroke);
    this.added.push(stroke);
  }

  /** Does paint stick all along a line on the ground? On roads, town sidewalks, and in the factory p's in. (The client has the same: paintSticks.) */
  #sticks(p, pts) {
    const w = this.world, holds = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    const near = (o, m = 0) => o.x - m < p.x + 400 && o.x + o.w + m > p.x - 400 && o.y - m < p.y + 400 && o.y + o.h + m > p.y - 400;
    const buildings = w.buildings.filter((b) => near(b)), roads = (w.roads ?? []).filter((r) => near(r, SIDEWALK));
    return along(pts, (x, y) => {
      const b = buildings.find((o) => holds(o, x, y));
      if (b) return Boolean(config.factories[b.type] || WAREHOUSE_SIZES[b.type]) && holds(b, p.x, p.y);
      const m = inBox(w.city, x, y) ? SIDEWALK : 0;
      return roads.some((r) => x >= r.x - m && x <= r.x + r.w + m && y >= r.y - m && y <= r.y + r.h + m);
    });
  }

  #onRoof(v, pts) {
    const { length: L, width: W, roof } = v.stats;
    return along(pts, (x, y) => roof.some(([from, to, side]) => x >= from * L - 1 && x <= to * L + 1 && Math.abs(y) <= W / 2 - side + 1));
  }

  /** Each time paint's sent out: takes away what's faded altogether, notes which of the painted cars are players' own, and forgets the paint on cars that are gone for good. */
  sweep() {
    const now = this.world.gameTime;
    if (now - (this.agedAt ?? -Infinity) >= 2) {
      this.agedAt = now;
      const gone = now - paintLife();
      for (const s of [...this.strokes.values()]) if (s.at <= gone) this.#remove(s);
    }
    for (const [cell, strokes] of this.cells) {
      if (cell[0] !== 'v') continue;
      const v = this.world.vehicles.get(Number(cell.slice(1)));
      if (v?.carId) this.savedCars.set(v.carId, cell);
      else if (!v && ![...this.savedCars.values()].includes(cell)) for (const s of [...strokes]) this.#remove(s);
    }
  }

  /** A player's own car is out of the garage (as vehicle v): its paint's still on it. */
  carBack(v) {
    this.sweep();
    const was = this.savedCars.get(v.carId), cell = `v${v.id}`;
    if (!was || was === cell) return;
    for (const s of [...(this.cells.get(was) ?? [])]) { this.#remove(s); this.#put({ ...s, cell }); }
    this.savedCars.set(v.carId, cell);
  }

  /** Repainted at the dealer's: clean. */
  cleanCar(carId) {
    this.sweep();
    const cell = this.savedCars.get(carId);
    if (cell) this.wipe((s) => s.cell === cell);
    this.savedCars.delete(carId);
  }

  /** Where a stroke is now: [x, y] of each point (none if it's on a car that's in the garage). */
  whereIs(s) {
    const v = s.cell[0] === 'v' ? this.world.vehicles.get(Number(s.cell.slice(1))) : null, out = [];
    if (s.cell[0] === 'v' && !v) return out;
    for (let i = 0; i < s.pts.length; i += 2) out.push(v ? onCar(v, s.pts[i], s.pts[i + 1]) : [s.pts[i], s.pts[i + 1]]);
    return out;
  }

  cellOf(x, y) {
    const C = config.streetArt.cell;
    return `${Math.floor(x / C)},${Math.floor(y / C)}`;
  }

  /** The squares someone at (x, y) can see paint in; a painted car near them counts as one too. */
  cellsRound(x, y) {
    const C = config.streetArt.cell, cx = Math.floor(x / C), cy = Math.floor(y / C), out = [];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) out.push(`${cx + i},${cy + j}`);
    for (const k of this.cells.keys()) {
      const v = k[0] === 'v' && this.world.vehicles.get(Number(k.slice(1)));
      if (v && Math.hypot(v.x - x, v.y - y) < C * 1.3) out.push(k);
    }
    return out;
  }

  /** What clients draw: [id, colour, width, points, when it was sprayed (game time)]. */
  view(s) {
    return [s.id, s.c, s.w, s.pts, Math.round(s.at)];
  }

  #same(a, b) {
    return a.id !== null || b.id !== null ? a.id === b.id : a.name === b.name;
  }

  #trim(by) {
    const cfg = config.streetArt;
    let mine = 0;
    for (const s of this.strokes.values()) if (this.#same(s.by, by)) mine += s.len;
    for (const s of this.strokes.values()) { // (oldest first)
      if (mine <= cfg.perPlayer) break;
      if (!this.#same(s.by, by)) continue;
      mine -= s.len;
      this.#remove(s);
    }
    for (const s of this.strokes.values()) {
      if (this.strokes.size <= cfg.total) break;
      this.#remove(s);
    }
  }

  #remove(s) {
    this.strokes.delete(s.id);
    this.cells.get(s.cell)?.delete(s);
    if (!this.cells.get(s.cell)?.size) this.cells.delete(s.cell);
    this.removed.push([s.id, s.cell]);
  }

  /** The stroke nearest (x, y), within `r`: whose drawing that is, for a report. */
  nearest(x, y, r = 500) {
    let best = null, bestD = r;
    for (const s of this.strokes.values()) {
      for (const [sx, sy] of this.whereIs(s)) {
        const d = Math.hypot(sx - x, sy - y);
        if (d < bestD) [best, bestD] = [s, d];
      }
    }
    return best;
  }

  /** The admin's: wipe everything `test(stroke)` says. Returns how many strokes went. */
  wipe(test) {
    let n = 0;
    for (const s of [...this.strokes.values()]) if (test(s)) { this.#remove(s); n++; }
    return n;
  }
}
