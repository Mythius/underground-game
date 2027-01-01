import { config } from '../config.js';

// A natural disaster in each of the deep worlds, at random about every 40 minutes (config.depths.disaster): an
// earthquake under the sea, rocks coming down in the jungle, an eruption in the lava land and a blizzard in the
// frozen world. The traders pack up as the warning goes out, warnSec before it; then it's on for a while, and with
// luck you live through it (or you've got out: the ways up and down stay open).
//   earthquake: no pocket of air holds any, the sea bed splits open under people, rocks fall, everyone's thrown about
//   rockfall:   rocks on and round everyone, each with its shadow on the ground first
//   eruption:   the rivers burst their banks, and burning rocks rain down
//   blizzard:   campfires blow out, and the cold bites several times as fast, but for a hot spring, a fire you've
//               lit yourself, or a wall of rock between you and the wind

const rand = ([a, b]) => a + Math.random() * (b - a);
const due = new Map(); // theme -> when its next one is (ms): a world's clock runs on while nobody's down there
/** The wind in a blizzard: which way it blows. */
export const WIND = Math.PI * 0.8;
/** What falls (or opens): the first number of a strike, for the clients. */
export const STRIKE = { rock: 0, bomb: 1, crack: 2 };

export class Disaster {
  constructor(world, layout, depths) {
    Object.assign(this, { world, layout, depths, theme: layout.theme });
    this.c = config.depths.disaster[this.theme];
    this.phase = 0; // 0 quiet, 1 the warning, 2 it's on, 3 over, but the traders aren't back yet
    this.left = 0; // seconds of this phase
    this.strikes = []; // { type, x, y, r, a, t (seconds till it lands), burn (a crack: how long it goes on scalding) }
    this.owed = {}; // type -> strikes due (a fraction of one at a time)
    this.moved = new Map(); // player -> where they were and how fast they're going
    this.nextJolt = 0;
    const now = Date.now();
    let at = due.get(this.theme) ?? now + rand(config.depths.disaster.firstSec) * 1000;
    while (at <= now) at += rand(config.depths.disaster.everySec) * 1000; // (it came and went with nobody here)
    due.set(this.theme, at);
    this.next = (at - now) / 1000;
  }

  /** It's happening now. */
  get on() {
    return this.phase === 2;
  }

  get tradersGone() {
    return this.phase > 1 || (this.phase === 1 && this.left < config.depths.disaster.warnSec - config.depths.disaster.packSec);
  }

  #tell(kind, extra = {}) {
    for (const p of this.world.players.values()) this.depths.events.push({ player: p, kind, what: this.c.what, ...extra });
  }

  /** The warning goes out now (its time's up, or an admin says so). False if there's one on already. */
  start() {
    if (this.phase === 1 || this.phase === 2) return false;
    Object.assign(this, { phase: 1, left: config.depths.disaster.warnSec });
    this.#tell('disaster_warning', { sec: config.depths.disaster.warnSec });
    return true;
  }

  step(dt, people) {
    if (this.phase === 0) {
      if ((this.next -= dt) <= 0) this.start();
      return;
    }
    this.left -= dt;
    if (this.phase === 2) this.#rage(dt, people);
    this.#land(dt, people);
    if (this.left > 0) return;
    if (this.phase === 1) {
      Object.assign(this, { phase: 2, left: this.c.sec, owed: {}, nextJolt: 0 });
      this.here = new Set(people); // (who was here for all of it)
      this.#tell('disaster', { sec: this.c.sec });
    } else if (this.phase === 2) {
      Object.assign(this, { phase: 3, left: config.depths.disaster.backSec });
      for (const p of people) this.depths.events.push({ player: p, kind: 'disaster_over', what: this.c.what, survived: this.here?.has(p) ?? false });
      this.moved.clear();
    } else {
      this.phase = 0;
      this.next = rand(config.depths.disaster.everySec);
      due.set(this.theme, Date.now() + this.next * 1000);
      this.#tell('disaster_traders_back');
    }
  }

  /** A moment of it: what's coming down, and where. */
  #rage(dt, people) {
    const c = this.c, told = new Map();
    for (const p of people) {
      const m = this.moved.get(p) ?? { x: p.x, y: p.y, vx: 0, vy: 0 }, k = Math.min(1, dt * 6);
      m.vx += ((p.x - m.x) / dt - m.vx) * k; m.vy += ((p.y - m.y) / dt - m.vy) * k;
      Object.assign(m, { x: p.x, y: p.y });
      this.moved.set(p, m);
    }
    if (c.joltSec && (this.nextJolt -= dt) <= 0) { // the ground heaves, all at once
      this.nextJolt = rand(c.joltSec);
      const a = Math.random() * Math.PI * 2;
      for (const p of people) { p.kx = Math.cos(a) * c.joltForce; p.ky = Math.sin(a) * c.joltForce; }
      this.#tell('disaster_jolt');
    }
    const crowd = new Map(people.map((p) => [p, people.filter((q) => q !== p && Math.hypot(q.x - p.x, q.y - p.y) < 500).length])); // (huddled together, they share what's coming)
    const worse = 0.6 + 0.9 * (1 - this.left / c.sec); // (it builds up)
    for (const [name, s] of Object.entries(c.strikes ?? {})) {
      if (this.left < s.warnSec) continue; // (nothing new that'd land after it's over)
      for (const p of people) {
        const owed = (this.owed[name] ??= new Map());
        owed.set(p, (owed.get(p) ?? Math.random()) + (s.perSec * worse * dt * (0.5 + Math.random())) / (1 + 0.7 * crowd.get(p)));
        if (owed.get(p) < 1) continue;
        owed.set(p, owed.get(p) - 1);
        const o = this.#aim(p, s);
        if (!o) continue;
        const hit = { type: STRIKE[name], s, ...o, r: s.radius, a: Math.random() * Math.PI, t: s.warnSec, burn: s.burnSec ?? 0 };
        this.strikes.push(hit);
        for (const q of people) if (Math.hypot(q.x - hit.x, q.y - hit.y) < 1400) { if (!told.has(q)) told.set(q, []); told.get(q).push([hit.type, hit.x, hit.y, hit.r, Math.round(hit.a * 100) / 100, Math.round(hit.t * 1000), s.length ?? 0]); }
      }
    }
    for (const [player, list] of told) this.depths.events.push({ player, kind: 'strikes', list });
  }

  /** Where one comes down for p: now and then right where they're heading, otherwise anywhere near. On open ground. */
  #aim(p, s) {
    const m = this.moved.get(p);
    for (let i = 0; i < 12; i++) {
      const aimed = i === 0 && Math.random() < s.aimed, a = Math.random() * Math.PI * 2, d = aimed ? Math.random() * 50 : 60 + Math.sqrt(Math.random()) * s.reach;
      const x = Math.round(p.x + (aimed ? m.vx * s.warnSec * 0.8 : 0) + Math.cos(a) * d), y = Math.round(p.y + (aimed ? m.vy * s.warnSec * 0.8 : 0) + Math.sin(a) * d);
      if (!this.world.isBlocked(x, y, 6)) return { x, y };
    }
    return null;
  }

  /** How far (x, y) is from a strike's middle (a crack: from anywhere along it). */
  #off(h, x, y) {
    const dx = x - h.x, dy = y - h.y, half = (h.s.length ?? 0) / 2;
    const along = Math.max(-half, Math.min(half, dx * Math.cos(h.a) + dy * Math.sin(h.a)));
    return Math.hypot(dx - Math.cos(h.a) * along, dy - Math.sin(h.a) * along);
  }

  #land(dt, people) {
    for (const h of this.strikes) {
      const landed = h.t > 0 && (h.t -= dt) <= 0, scalding = !landed && h.t <= 0 && h.burn > 0;
      if (!landed && !scalding) continue;
      if (scalding) h.burn -= dt;
      for (const p of people) {
        const d = this.#off(h, p.x, p.y);
        if (d > h.r + p.radius * 0.6) continue;
        this.depths.hurt(p, scalding ? h.s.burnShare * dt : h.s.share * (1 - 0.4 * Math.min(1, d / h.r)), this.c.killer);
        if (landed && h.s.knock) { const k = Math.hypot(p.x - h.x, p.y - h.y) || 1; p.kx = ((p.x - h.x) / k) * h.s.knock; p.ky = ((p.y - h.y) / k) * h.s.knock; }
      }
      if (!landed) continue;
      for (const b of [...(this.world.beasts?.list ?? [])]) if (this.#off(h, b.x, b.y) < h.r + b.c.radius * 0.6) this.world.beasts.damage(b, h.s.beast, null);
      if (h.s.fire) this.world.addFire(h.x, h.y, h.s.fire, null);
    }
    this.strikes = this.strikes.filter((h) => h.t > 0 || h.burn > 0);
  }

  // ---- what it does to the ground's own dangers (Depths asks) ----

  /** How far the lava rivers have risen for it (1 is an ordinary rise). */
  surge() {
    if (this.theme !== 'lava' || this.phase < 2) return 0;
    if (this.phase === 3) return Math.max(0, this.c.surge * (this.left / config.depths.disaster.backSec));
    return this.c.surge * Math.min(1, (this.c.sec - this.left) / this.c.surgeRiseSec);
  }

  /** In a blizzard, is there rock just upwind of (x, y)? */
  sheltered(x, y) {
    return [70, 130].some((d) => this.world.isBlocked(x - Math.cos(WIND) * d, y - Math.sin(WIND) * d, 4));
  }

  /** For the snapshots: [phase, seconds left, traders gone], or 0. */
  state() {
    return this.phase ? [this.phase, Math.ceil(this.left), this.tradersGone ? 1 : 0] : 0;
  }
}
