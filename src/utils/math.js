export const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

export const distSq = (ax, ay, bx, by) => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
};

export const randRange = (min, max) => min + Math.random() * (max - min);

export const round1 = (v) => Math.round(v * 10) / 10;

/** The point of the segment (ax, ay)-(bx, by) closest to (x, y). */
export const closestOnSegment = (ax, ay, bx, by, x, y) => {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq ? clamp(((x - ax) * dx + (y - ay) * dy) / lenSq, 0, 1) : 0;
  return { x: ax + t * dx, y: ay + t * dy };
};

/** Squared distance from point (x, y) to the segment (ax, ay)-(bx, by). */
export const segmentDistSq = (ax, ay, bx, by, x, y) => {
  const p = closestOnSegment(ax, ay, bx, by, x, y);
  return distSq(x, y, p.x, p.y);
};

/**
 * E uses what you're facing: how much further away something counts for being off to the side of `aim`, seen from
 * (x, y). `spots` are the circles { x, y, r } it's made of. Nothing if you look straight at it, a little up to about 45° off
 * it, and past that so much that it's only used if you aren't facing anything else (the closest, then).
 * Keep in sync with unfaced() and rectSpots() in public/index.html.
 */
export function unfaced(x, y, aim, spots) {
  let off = Math.PI;
  for (const s of spots) {
    const d = Math.hypot(s.x - x, s.y - y), r = s.r ?? 0;
    if (d <= r) return 0; // (on top of it)
    const a = Math.atan2(s.y - y, s.x - x) - aim;
    off = Math.min(off, Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) - Math.asin(r / d));
  }
  return off < 0.8 ? Math.max(0, off) * 60 : 1000;
}

/** A rectangle (a door, a dumpster) as spots for unfaced(): the point of it closest to (x, y), and along its length. */
export function rectSpots(o, x, y) {
  const n = 4, thick = Math.min(o.w, o.h) / 2, out = [{ x: Math.min(Math.max(x, o.x), o.x + o.w), y: Math.min(Math.max(y, o.y), o.y + o.h) }];
  for (let i = 0; i <= n; i++) out.push({ x: o.x + thick + ((o.w - 2 * thick) * i) / n, y: o.y + thick + ((o.h - 2 * thick) * i) / n, r: thick });
  return out;
}

/**
 * Pushes circle `p` (with `x`, `y`) of radius r out of rectangle `rect`. Returns true if it moved.
 * Keep in sync with pushOut() in public/index.html.
 */
export function pushCircleOutOfRect(p, r, rect) {
  const cx = clamp(p.x, rect.x, rect.x + rect.w);
  const cy = clamp(p.y, rect.y, rect.y + rect.h);
  const dx = p.x - cx;
  const dy = p.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return false;
  if (d2 > 0) {
    const d = Math.sqrt(d2);
    p.x += (dx / d) * (r - d);
    p.y += (dy / d) * (r - d);
    return true;
  }
  // Centre is inside the rectangle: leave by the nearest edge.
  const left = p.x - rect.x;
  const right = rect.x + rect.w - p.x;
  const top = p.y - rect.y;
  const bottom = rect.y + rect.h - p.y;
  const m = Math.min(left, right, top, bottom);
  if (m === left) p.x = rect.x - r;
  else if (m === right) p.x = rect.x + rect.w + r;
  else if (m === top) p.y = rect.y - r;
  else p.y = rect.y + rect.h + r;
  return true;
}

/** Where along segment (x0,y0)-(x1,y1), as 0..1, it first touches `rect` grown by `pad`; null if it misses. */
export function segmentRectHit(x0, y0, x1, y1, rect, pad = 0) {
  let tmin = 0;
  let tmax = 1;
  const axes = [
    [x0, x1 - x0, rect.x - pad, rect.x + rect.w + pad],
    [y0, y1 - y0, rect.y - pad, rect.y + rect.h + pad],
  ];
  for (const [p0, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (p0 < lo || p0 > hi) return null;
      continue;
    }
    let t1 = (lo - p0) / d;
    let t2 = (hi - p0) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}
