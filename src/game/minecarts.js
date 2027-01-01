import { config } from '../config.js';

// The minecarts of the lava land. The tracks (layout.rails: lines of points from one end or fork to the next) run from
// the way in to the camps, the landmarks and the way down, and over the lava too. In a cart the way you'd walk is the
// way it goes: with the track, and at a fork down whichever one's nearest to it. It can't be burnt by the lava, and
// it flattens whatever's on the line.

export class Minecarts {
  constructor(world, layout) {
    this.world = world;
    this.events = [];
    this.lines = (layout.rails ?? []).map(({ points }) => {
      const at = [0];
      for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
      return { points, at, len: at.at(-1) };
    });
    this.ends = new Map(); // where lines meet: 'x y' -> [[line, 0 (its start) or 1 (its end)], …]
    this.lines.forEach((l, i) => { for (const e of [0, 1]) { const k = this.#key(i, e); if (!this.ends.has(k)) this.ends.set(k, []); this.ends.get(k).push([i, e]); } });
    this.list = [];
    (layout.cartStops ?? []).forEach(([line, d], i) => { const o = { id: i + 1, line, d, v: 0, x: 0, y: 0, angle: 0, rider: null, home: [line, d], left: 0 }; this.#put(o); this.list.push(o); });
  }

  #key(line, end) {
    return this.lines[line].points.at(end ? -1 : 0).join(' ');
  }

  /** Where along line i is d: [x, y, angle]. */
  where(i, d) {
    const { points, at } = this.lines[i];
    let k = 1;
    while (k < points.length - 1 && at[k] < d) k++;
    const [ax, ay] = points[k - 1], [bx, by] = points[k], t = Math.max(0, Math.min(1, (d - at[k - 1]) / (at[k] - at[k - 1] || 1)));
    return [ax + (bx - ax) * t, ay + (by - ay) * t, Math.atan2(by - ay, bx - ax)];
  }

  #put(o) {
    const [x, y, a] = this.where(o.line, o.d);
    Object.assign(o, { x, y, angle: a });
  }

  near(p) {
    const c = config.depths.minecarts;
    return this.list.filter((o) => !o.rider && Math.hypot(o.x - p.x, o.y - p.y) < c.reach + p.radius).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0] ?? null;
  }

  ride(p) {
    const o = this.near(p);
    if (!o) return 'too_far';
    if (p.carrying || p.holdingCat || p.vehicle || p.mount) return 'hands_full';
    o.rider = p;
    Object.assign(p, { cart: o, x: o.x, y: o.y, vx: 0, vy: 0, kx: 0, ky: 0 });
    return null;
  }

  /** Out, onto the nearest bit of ground that isn't lava. An error code, or null. */
  off(p) {
    const o = p.cart;
    if (!o) return null;
    for (const d of [46, 64, 84, 110]) for (let k = 0; k < 12; k++) {
      const a = o.angle + Math.PI / 2 + (k * Math.PI) / 6, x = o.x + Math.cos(a) * d, y = o.y + Math.sin(a) * d;
      if (this.world.isBlocked(x, y, p.radius) || this.world.depths.inLava(x, y)) continue;
      Object.assign(p, { cart: null, x, y });
      o.rider = null;
      return null;
    }
    return 'cart_lava';
  }

  step(dt) {
    const c = config.depths.minecarts;
    for (const o of this.list) {
      const p = o.rider;
      if (p && (this.world.players.get(p.id) !== p || p.cart !== o)) { o.rider = null; if (p.cart === o) p.cart = null; }
      const push = o.rider && p.input.throttle > 0.1 ? [Math.cos(p.input.angle), Math.sin(p.input.angle)] : null;
      if (push) {
        const along = push[0] * Math.cos(o.angle) + push[1] * Math.sin(o.angle);
        if (Math.abs(along) > 0.25) o.v += (Math.sign(along) !== Math.sign(o.v) && Math.abs(o.v) > 20 ? c.brake : c.accel * Math.abs(along)) * Math.sign(along) * dt; // (the other way: the brake)
        else if (Math.abs(o.v) > 60) o.v += Math.sign(o.v) * c.accel * 0.5 * dt; // (round a bend: it keeps its speed)
      }
      const drag = (push ? 20 : c.drag) * dt;
      o.v = Math.abs(o.v) <= drag ? 0 : Math.max(-c.speed, Math.min(c.speed, o.v - Math.sign(o.v) * drag));
      if (o.v) this.#roll(o, o.v * dt, push);
      if (o.rider) { Object.assign(o.rider, { x: o.x, y: o.y, vx: 0, vy: 0, kx: 0, ky: 0 }); o.left = 0; this.#ram(o); continue; }
      // Left somewhere: once nobody's about, it's back where it belongs.
      if (o.line === o.home[0] && Math.abs(o.d - o.home[1]) < 5) continue;
      if ((o.left += dt) < c.returnSec || [...this.world.players.values()].some((q) => Math.hypot(q.x - o.x, q.y - o.y) < 1100)) continue;
      Object.assign(o, { line: o.home[0], d: o.home[1], v: 0, left: 0 });
      this.#put(o);
    }
  }

  /** Along the track by `go` (either way), choosing at the forks. */
  #roll(o, go, push) {
    o.d += go;
    for (let guard = 0; guard < 8; guard++) {
      const len = this.lines[o.line].len, end = o.d > len ? 1 : o.d < 0 ? 0 : -1;
      if (end < 0) break;
      const over = end ? o.d - len : -o.d, heading = o.angle + (o.v < 0 ? Math.PI : 0);
      const want = push ? push : [Math.cos(heading), Math.sin(heading)];
      let best = null, bs = -Infinity;
      for (const [line, e] of this.ends.get(this.#key(o.line, end))) {
        if (line === o.line && e === end) continue; // (not back the way it came)
        const [x0, y0] = this.where(line, e ? this.lines[line].len : 0), [x1, y1] = this.where(line, e ? this.lines[line].len - 120 : 120), d = Math.hypot(x1 - x0, y1 - y0) || 1;
        const s = ((x1 - x0) * want[0] + (y1 - y0) * want[1]) / d;
        if (s > bs) [best, bs] = [[line, e], s];
      }
      if (!best) { Object.assign(o, { d: end ? len : 0, v: 0 }); break; } // the end of the line
      const speed = Math.abs(o.v), [line, e] = best;
      Object.assign(o, { line, d: e ? this.lines[line].len - over : over, v: e ? -speed : speed });
    }
    this.#put(o);
  }

  /** Whatever's on the line gets it. */
  #ram(o) {
    const c = config.depths.minecarts, speed = Math.abs(o.v);
    if (speed < c.ramSpeed) return;
    for (const b of [...(this.world.beasts?.list ?? [])]) {
      if (Math.hypot(b.x - o.x, b.y - o.y) > b.c.radius + 22 || (o.rammed?.get(b) ?? -9) > this.world.beasts.time - 0.6) continue;
      (o.rammed ??= new WeakMap()).set(b, this.world.beasts.time);
      this.world.beasts.damage(b, c.ramDamage * (speed / c.speed), o.rider);
      o.v *= 0.55;
      this.events.push({ player: o.rider, kind: 'cart_hit' });
    }
  }

  /** Within `range` of (x, y): [id, x, y, angle, who's in it (0: nobody), speed]. */
  visible(x, y, range) {
    return this.list.filter((o) => Math.abs(o.x - x) < range + 50 && Math.abs(o.y - y) < range + 50).map((o) => [o.id, Math.round(o.x * 10) / 10, Math.round(o.y * 10) / 10, Math.round(o.angle * 100) / 100, o.rider?.id ?? 0, Math.round(o.v)]);
  }
}

/**
 * The tracks for a map whose ways (`paths`: lists of cells, each from the same place to somewhere) are known: one line
 * from every end or fork to the next, its corners rounded off, and where the carts stand: [line, how far along].
 */
export function layRails(paths, mid, every, start) {
  const next = new Map(), link = (a, b) => { if (!next.has(a)) next.set(a, new Set()); next.get(a).add(b); };
  for (const path of paths) for (let i = 0; i + 1 < path.length; i++) { link(path[i], path[i + 1]); link(path[i + 1], path[i]); }
  const fork = (i) => next.get(i).size !== 2, rails = [], done = new Set();
  for (const a of next.keys()) {
    if (!fork(a)) continue;
    for (const first of next.get(a)) {
      if (done.has(`${a} ${first}`)) continue;
      const cells = [a, first];
      while (!fork(cells.at(-1))) cells.push([...next.get(cells.at(-1))].find((j) => j !== cells.at(-2)));
      done.add(`${cells.at(-1)} ${cells.at(-2)}`);
      let pts = cells.map((i) => { const p = mid(i); return [p.x, p.y]; });
      for (let k = 0; k < 2; k++) { // (each corner cut twice)
        const cut = [pts[0]];
        for (let i = 0; i + 1 < pts.length; i++) { const [ax, ay] = pts[i], [bx, by] = pts[i + 1]; if (i) cut.push([ax + (bx - ax) * 0.25, ay + (by - ay) * 0.25]); if (i + 2 < pts.length) cut.push([ax + (bx - ax) * 0.75, ay + (by - ay) * 0.75]); }
        cut.push(pts.at(-1));
        pts = cut;
      }
      pts = pts.filter(([x, y], i) => { if (!i || i === pts.length - 1) return true; const [ax, ay] = pts[i - 1], [bx, by] = pts[i + 1]; return Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) > 1; }); // (none needed along a straight)
      rails.push({ points: pts.map(([x, y]) => [Math.round(x), Math.round(y)]) });
    }
  }
  const stops = [];
  rails.forEach(({ points }, i) => {
    let len = 0;
    for (let k = 1; k < points.length; k++) len += Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]);
    const dead = (p) => rails.filter((r) => [r.points[0], r.points.at(-1)].some((q) => q[0] === p[0] && q[1] === p[1])).length === 1;
    const off = (p) => Math.min(p[0] === start.x && p[1] === start.y ? 220 : 40, len / 2); // (clear of the way in)
    if (dead(points[0])) stops.push([i, Math.round(off(points[0]))]);
    if (dead(points.at(-1))) stops.push([i, Math.round(len - off(points.at(-1)))]);
    for (let d = every; d < len - every / 2; d += every) stops.push([i, Math.round(d)]);
  });
  return { rails, cartStops: stops };
}
