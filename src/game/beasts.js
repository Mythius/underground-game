import { config } from '../config.js';
import { Pickup, makeWeapon } from './entities.js';
import { UG } from './underground.js';

// What lives in the deep worlds (see depths.js): config.depths.beasts has each kind's numbers and its `way`:
//   pack    they hunt together: spread out round you, then dart in for a bite and out again
//   giant   slow, huge, hard to kill; goes after what it sees
//   ambush  lies hidden (all you see is its lure) till you're close, strikes, then slinks back
//   grazer  minds its own business unless you hurt it or crowd it: then it charges
//   hunter  hears rather than sees you: running and gunfire bring it, creeping doesn't
//   boss    never leaves its lair, and stamps the ground when you're near

const rand = ([lo, hi]) => lo + Math.random() * (hi - lo);
const turn = (from, to, most) => { const d = Math.atan2(Math.sin(to - from), Math.cos(to - from)); return from + Math.max(-most, Math.min(most, d)); };
const STATES = { roam: 0, hunt: 1, strike: 2, hide: 3, warn: 4 };

export class Beasts {
  constructor(world, layout) {
    this.world = world;
    this.layout = layout;
    this.kinds = Object.keys(config.depths.beasts); // (their index is what the client gets)
    this.list = [];
    this.events = []; // { player, kind, … } for the room to pass on
    this.kills = []; // [player, name of what killed them]
    this.waiting = []; // [kind, home, seconds]: killed, and coming back
    this.nextId = 1;
    this.time = 0;
    this.heard = new WeakSet(); // bullets already heard
    this.lastPos = new Map();
    const { cell: C, cols, grid, bunkers, passages } = layout;
    this.floor = [];
    for (let i = 0; i < grid.length; i++) {
      if (grid.charCodeAt(i) - 48 !== UG.CAVE) continue;
      const x = ((i % cols) + 0.5) * C, y = (Math.floor(i / cols) + 0.5) * C;
      this.floor.push([x, y]);
    }
    this.camps = bunkers.map((b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2, r: 420 }));
    this.quiet = [...this.camps, ...passages.map((p) => ({ x: p.x, y: p.y, r: 650 }))]; // (nothing lives right by a camp or a way in)
    for (const kind of this.kinds) {
      const c = config.depths.beasts[kind];
      if (c.world !== layout.theme) continue;
      const [groups, size] = c.groups;
      // Every other landmark has a pack (or in the lava land, a golem) about it.
      const guards = c.way === 'pack' || kind === 'golem' ? (layout.landmarks ?? []).filter((_, k) => k % 2 === 0) : [];
      for (let g = 0; g < groups; g++) {
        const home = c.way === 'boss' ? layout.lair : (guards[g] && this.#homeBy(guards[g], c)) ?? this.#findHome(c);
        if (home) for (let i = 0; i < size; i++) this.#spawn(kind, { x: home.x, y: home.y, pack: `${kind}${g}` });
      }
    }
  }

  ok(x, y, c, r = c.radius) {
    const w = this.world, d = w.depths;
    if (w.isBlocked(x, y, r)) return false;
    if (w.isSwimming(x, y) && !c.swims) return false;
    return c.fireproof || !d.inLava(x, y);
  }

  /** Somewhere open round a landmark. */
  #homeBy(site, c) {
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2, d = 250 + Math.random() * 450, x = site.x + Math.cos(a) * d, y = site.y + Math.sin(a) * d;
      if (!this.quiet.some((q) => Math.hypot(q.x - x, q.y - y) < q.r) && this.ok(x, y, c, c.radius + 6)) return { x, y };
    }
    return null;
  }

  #findHome(c) {
    for (let i = 0; i < 400; i++) {
      const [x, y] = this.floor[Math.floor(Math.random() * this.floor.length)];
      if (this.quiet.some((q) => Math.hypot(q.x - x, q.y - y) < q.r) || !this.ok(x, y, c, c.radius + 6)) continue;
      if (this.list.some((b) => b.c.way === c.way && Math.hypot(b.home.x - x, b.home.y - y) < 900)) continue; // (spread about)
      return { x, y };
    }
    return null;
  }

  /** One more of `kind`, living at `home`. */
  add(kind, home) {
    return this.#spawn(kind, home);
  }

  /** b isn't wild any more: in time another is. */
  replace(b) {
    this.waiting.push([b.kind, b.home, config.depths.beasts[b.kind].respawnSec]);
  }

  #spawn(kind, home) {
    const c = config.depths.beasts[kind];
    let at = null;
    for (let i = 0; i < 30 && !at; i++) {
      const x = home.x + (Math.random() - 0.5) * c.radius * 5, y = home.y + (Math.random() - 0.5) * c.radius * 5;
      if (this.ok(x, y, c)) at = { x, y };
    }
    const b = {
      id: this.nextId++, kind, c, home, ...(at ?? { x: home.x, y: home.y }), angle: Math.random() * 6.28, health: c.health, state: c.way === 'ambush' ? 'hide' : 'roam',
      target: null, seenAt: -99, lastX: 0, lastY: 0, to: null, until: 0, bite: 0, hurtAt: -99, strikeAt: 0, side: Math.random() * 6.28, wedged: 0, dodge: 0, dodgeSide: 1, stomp: 3,
    };
    this.list.push(b);
    return b;
  }

  #prey(p) {
    return p && p.alive && !p.hidden && !p.jailed && this.world.players.get(p.id) === p;
  }

  /** Can b make p out? In front of it or not, but not through rock, and not lying low in the leaves (unless it's on top of them). */
  #sees(b, p) {
    const d = Math.hypot(p.x - b.x, p.y - b.y);
    if (d > b.c.sight || !this.world.lineOfSight(b.x, b.y, p.x, p.y)) return false;
    return d < 110 || (p.pace ?? 0) > config.depths.creep || !this.world.depths.inLeaves(p.x, p.y);
  }

  step(dt) {
    this.time += dt;
    const people = [...this.world.players.values()].filter((p) => this.#prey(p));
    for (const p of people) { // how fast each is going, eased (for creeping past things)
      const was = this.lastPos.get(p) ?? [p.x, p.y];
      this.lastPos.set(p, [p.x, p.y]);
      p.pace = (p.pace ?? 0) + (Math.min(600, Math.hypot(p.x - was[0], p.y - was[1]) / dt) - (p.pace ?? 0)) * Math.min(1, dt * 6);
    }
    if (this.lastPos.size > people.length + 20) for (const p of [...this.lastPos.keys()]) if (!people.includes(p)) this.lastPos.delete(p);
    for (const w of [...this.waiting]) {
      if ((w[2] -= dt) > 0) continue;
      if (people.some((p) => Math.hypot(p.x - w[1].x, p.y - w[1].y) < 1500)) { w[2] = 15; continue; } // (not in front of anyone)
      this.waiting.splice(this.waiting.indexOf(w), 1);
      this.#spawn(w[0], w[1]);
    }
    this.#listen(people);
    for (const b of this.list) {
      if (b.c.way !== 'boss' && !people.some((p) => Math.abs(p.x - b.x) < 1900 && Math.abs(p.y - b.y) < 1900)) { b.target = null; if (b.state !== 'hide') b.state = b.c.way === 'ambush' ? 'hide' : 'roam'; continue; } // (nobody about: it keeps still)
      b.bite = Math.max(0, b.bite - dt);
      if (b.target && (!this.#prey(b.target) || this.calmed?.(b, b.target))) Object.assign(b, { target: null, state: b.c.way === 'ambush' ? b.state : 'roam' });
      this[`_${b.c.way}`](b, this.calmed ? people.filter((p) => !this.calmed(b, p)) : people, dt);
    }
  }

  // ---- how each kind goes about it ------------------------------------------------------------------

  _pack(b, people, dt) {
    if (!this.#chase(b, people, dt)) return;
    const p = b.target, c = b.c, d = Math.hypot(p.x - b.x, p.y - b.y);
    if (b.state !== 'strike' && this.time > b.strikeAt && d < c.radius + 260) { // its turn to dart in
      b.state = 'strike';
      b.until = this.time + 1.1;
    }
    if (b.state === 'strike') {
      this.#toward(b, p.x, p.y, c.speed * 1.3, dt);
      if (this.#biting(b, p) || this.time > b.until) { b.state = 'hunt'; b.strikeAt = this.time + rand(c.pause); b.side += Math.PI * (0.6 + Math.random() * 0.8); }
      return;
    }
    const a = b.side + this.time * 0.8, far = c.radius + 150; // circling
    this.#toward(b, p.x + Math.cos(a) * far, p.y + Math.sin(a) * far, c.speed, dt);
  }

  _tame() {} // (somebody's: it stands where it was left, or goes where it's ridden. See mounts.js)

  _giant(b, people, dt) {
    if (!this.#chase(b, people, dt)) return;
    this.#upTo(b, b.target, b.c.speed, dt);
    this.#biting(b, b.target);
  }

  _hunter(b, people, dt) {
    const c = b.c;
    for (const p of people) if (Math.hypot(p.x - b.x, p.y - b.y) < c.radius + p.radius + c.reach) { b.target = p; b.seenAt = this.time; this.#biting(b, p); }
    if (b.state === 'hunt' && b.to) {
      const p = b.target;
      if (p && Math.hypot(p.x - b.x, p.y - b.y) < 260 && this.world.lineOfSight(b.x, b.y, p.x, p.y) && (p.pace ?? 0) > 20) b.to = [p.x, p.y]; // (this close, it can't miss you moving)
      const d = this.#toward(b, b.to[0], b.to[1], c.speed, dt);
      if (d < 40 || this.time > b.until) Object.assign(b, { state: 'roam', to: null, until: this.time + 3, target: null });
      return;
    }
    this.#wander(b, dt);
  }

  _ambush(b, people, dt) {
    const c = b.c;
    if (b.state === 'hide') {
      const p = people.find((o) => Math.hypot(o.x - b.x, o.y - b.y) < c.sight && this.world.lineOfSight(b.x, b.y, o.x, o.y));
      if (p && this.time > b.strikeAt) { Object.assign(b, { state: 'strike', target: p, until: this.time + 1.6 }); this.events.push({ player: p, kind: 'beast', beast: b.kind }); }
      return;
    }
    if (b.state === 'strike' && b.target) {
      this.#toward(b, b.target.x, b.target.y, c.speed * 1.5, dt);
      if (this.#biting(b, b.target) || this.time > b.until) Object.assign(b, { state: 'hunt', target: null });
      return;
    }
    if (this.#toward(b, b.home.x, b.home.y, c.speed * 0.6, dt) < 30 || this.time > b.until + 14) Object.assign(b, { state: 'hide', strikeAt: this.time + rand(c.pause), home: this.time > b.until + 14 ? { ...b.home, x: b.x, y: b.y } : b.home });
  }

  _grazer(b, people, dt) {
    const c = b.c;
    if (b.state === 'warn') { // pawing at the ground, facing you
      const p = b.target;
      if (p) b.angle = turn(b.angle, Math.atan2(p.y - b.y, p.x - b.x), dt * 6);
      if (this.time > b.until) { if (p) Object.assign(b, { state: 'strike', until: this.time + 2.4, to: [p.x + (p.x - b.x) * 0.7, p.y + (p.y - b.y) * 0.7] }); else b.state = 'roam'; }
      return;
    }
    if (b.state === 'strike') { // a charge: straight on, it doesn't turn well
      const d = this.#toward(b, b.to[0], b.to[1], c.speed, dt);
      for (const p of people) this.#biting(b, p);
      if (d < 30 || this.time > b.until) {
        const angry = this.time - b.hurtAt < 12 && b.target;
        Object.assign(b, angry ? { state: 'warn', until: this.time + 0.8 } : { state: 'roam', to: null, target: null, strikeAt: this.time + 4 });
      }
      return;
    }
    const p = people.find((o) => Math.hypot(o.x - b.x, o.y - b.y) < c.radius + c.sight && this.world.lineOfSight(b.x, b.y, o.x, o.y));
    if ((p && this.time > b.strikeAt) || (b.target && this.time - b.hurtAt < 0.5)) {
      Object.assign(b, { state: 'warn', target: b.target ?? p, until: this.time + 1 });
      this.events.push({ player: b.target, kind: 'beast', beast: b.kind });
      return;
    }
    this.#wander(b, dt);
  }

  _boss(b, people, dt) {
    const c = b.c, lair = this.layout.lair ?? b.home;
    const near = people.filter((p) => Math.hypot(p.x - lair.x, p.y - lair.y) < (lair.r ?? 700));
    if (!near.length) { // nobody in there: back to the middle, licking its wounds
      b.target = null;
      b.state = 'roam';
      b.health = Math.min(c.health, b.health + c.health * 0.02 * dt);
      if (Math.hypot(b.x - lair.x, b.y - lair.y) > 60) this.#toward(b, lair.x, lair.y, c.roam, dt);
      return;
    }
    if (!near.includes(b.target)) {
      b.target = near.sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0];
      this.events.push({ player: b.target, kind: 'beast', beast: b.kind });
    }
    b.stomp -= dt;
    if (b.state === 'warn') { // arms up… and down
      if (this.time < b.until) return;
      for (const p of near) {
        const d = Math.hypot(p.x - b.x, p.y - b.y);
        if (d > c.stomp.radius + p.radius) continue;
        this.#hurt(b, p, c.stomp.share);
        this.#knock(p, b, 520);
      }
      for (const p of people) this.events.push({ player: p, kind: 'stomp', x: Math.round(b.x), y: Math.round(b.y), r: c.stomp.radius });
      Object.assign(b, { state: 'hunt', stomp: rand(c.stomp.every) });
      return;
    }
    b.state = 'hunt';
    if (b.stomp <= 0 && Math.hypot(b.target.x - b.x, b.target.y - b.y) < c.stomp.radius) { Object.assign(b, { state: 'warn', until: this.time + c.stomp.warnSec }); return; }
    const rage = b.health < c.health * 0.4 ? 1.25 : 1; // (hurt badly, it's faster)
    this.#upTo(b, b.target, c.speed * rage, dt);
    this.#biting(b, b.target);
  }

  // ---- shared -----------------------------------------------------------------------------------------

  /** Pick someone it can see and keep after them (their last known spot, once out of sight). False: nobody, so it wandered. */
  #chase(b, people, dt) {
    const c = b.c;
    if (b.target) {
      if (this.#sees(b, b.target)) { b.seenAt = this.time; b.lastX = b.target.x; b.lastY = b.target.y; }
      const strayed = Math.hypot(b.x - b.home.x, b.y - b.home.y) > c.leash, safe = this.camps.some((q) => Math.hypot(q.x - b.target.x, q.y - b.target.y) < q.r * 0.7);
      if (strayed || safe || this.time - b.seenAt > c.giveUpSec) { Object.assign(b, { target: null, state: 'roam', to: [b.home.x, b.home.y], until: this.time + 12, calmTill: this.time + (strayed || safe ? 6 : 0) }); }
      else if (this.time - b.seenAt > 0.6) { // round a corner after you
        b.state = 'hunt';
        this.#toward(b, b.lastX, b.lastY, c.speed, dt);
        return false;
      }
    }
    if (!b.target && this.time > (b.calmTill ?? 0)) {
      const p = people.find((o) => this.#sees(b, o) && !this.camps.some((q) => Math.hypot(q.x - o.x, q.y - o.y) < q.r));
      if (p) for (const m of this.list) if (m === b || (m.home.pack === b.home.pack && !m.target && Math.hypot(m.x - b.x, m.y - b.y) < 900)) this.#rouse(m, p);
    }
    if (b.target) return true;
    this.#wander(b, dt);
    return false;
  }

  #rouse(b, p) {
    if (b.c.way === 'ambush') { if (b.state === 'hide') Object.assign(b, { state: 'strike', target: p, until: this.time + 1.6 }); return; }
    if (!b.target) this.events.push({ player: p, kind: 'beast', beast: b.kind });
    Object.assign(b, { target: p, seenAt: this.time, lastX: p.x, lastY: p.y, strikeAt: this.time + Math.random() * 1.2 });
    if (b.state === 'roam') b.state = 'hunt';
  }

  #wander(b, dt) {
    b.state = 'roam';
    if (!b.to || this.time > b.until) {
      const a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 480;
      b.to = [b.home.x + Math.cos(a) * d, b.home.y + Math.sin(a) * d];
      b.until = this.time + 4 + Math.random() * 6;
    }
    if (Math.hypot(b.to[0] - b.x, b.to[1] - b.y) > 30) this.#toward(b, b.to[0], b.to[1], b.c.roam, dt);
  }

  #hurt(b, p, share) {
    p.hurt(p.maxHealth * share);
    if (p.health <= 0) this.kills.push([p, b.c.name]);
  }

  #knock(p, b, force) {
    if (p.vehicle) return;
    const d = Math.hypot(p.x - b.x, p.y - b.y) || 1;
    p.kx = ((p.x - b.x) / d) * force;
    p.ky = ((p.y - b.y) / d) * force;
  }

  /** Bites p if it's near enough and ready to. */
  #biting(b, p) {
    const c = b.c;
    if (b.bite > 0 || !p.alive || p.health <= 0 || Math.hypot(p.x - b.x, p.y - b.y) > c.radius + p.radius + c.reach) return false;
    b.bite = c.cooldown;
    b.angle = Math.atan2(p.y - b.y, p.x - b.x);
    this.#hurt(b, p, c.share);
    if (c.knock) this.#knock(p, b, c.knock);
    if (c.fire) this.world.addFire(p.x, p.y, c.fire, null);
    return true;
  }

  /** Whatever hunts by ear: running, walking and gunfire bring it. */
  #listen(people) {
    const ears = this.list.filter((b) => b.c.hear);
    if (!ears.length) return;
    const noise = (x, y, who, key) => {
      for (const b of ears) {
        const d = Math.hypot(x - b.x, y - b.y);
        if (d > b.c.hear[key] || Math.hypot(x - b.home.x, y - b.home.y) > b.c.leash || this.camps.some((q) => Math.hypot(q.x - x, q.y - y) < q.r * 0.7)) continue;
        if (b.state === 'hunt' && b.to && Math.hypot(b.to[0] - b.x, b.to[1] - b.y) < d - 60) continue; // (already after something nearer)
        if (b.state !== 'hunt' && who) this.events.push({ player: who, kind: 'beast', beast: b.kind });
        Object.assign(b, { state: 'hunt', to: [x, y], target: who, until: this.time + 9 });
      }
    };
    for (const p of people) {
      const key = p.pace > config.depths.loud.sprint ? 'sprint' : p.pace > config.depths.loud.walk ? 'walk' : null;
      if (key) noise(p.x, p.y, p, key);
    }
    for (const s of this.world.bullets.values()) {
      if (this.heard.has(s)) continue;
      this.heard.add(s);
      if (s.owner && Number.isFinite(s.owner.x)) noise(s.owner.x, s.owner.y, s.owner.kind === 'player' ? s.owner : null, 'gunshot');
    }
  }

  /** After p, but not on top of them. */
  #upTo(b, p, speed, dt) {
    if (Math.hypot(p.x - b.x, p.y - b.y) > b.c.radius + p.radius - 6) this.#toward(b, p.x, p.y, speed, dt);
    else b.angle = turn(b.angle, Math.atan2(p.y - b.y, p.x - b.x), dt * 5);
  }

  /** A step toward (tx, ty), pushed off the rock, sidling round whatever it's caught on. Returns how far there is to go. */
  #toward(b, tx, ty, speed, dt) {
    const c = b.c, w = this.world, d = Math.hypot(tx - b.x, ty - b.y);
    if (d < 2) return d;
    let a = Math.atan2(ty - b.y, tx - b.x);
    if (b.dodge > 0) { b.dodge -= dt; a += b.dodgeSide * 1.4; }
    b.angle = turn(b.angle, a, dt * (c.turn ?? 7));
    const x0 = b.x, y0 = b.y, go = Math.min(speed * dt, d);
    b.x += Math.cos(a) * go;
    b.y += Math.sin(a) * go;
    const rad = Math.min(c.radius, 56); // (the biggest squeeze through a gap a little smaller than they are)
    for (const wall of w.wallsNear(b.x, b.y, rad)) {
      const cx = Math.min(Math.max(b.x, wall.x), wall.x + wall.w), cy = Math.min(Math.max(b.y, wall.y), wall.y + wall.h);
      const ex = b.x - cx, ey = b.y - cy, dd = Math.hypot(ex, ey);
      if (dd > 0 && dd < rad) { b.x += (ex / dd) * (rad - dd); b.y += (ey / dd) * (rad - dd); }
    }
    if ((!c.swims && w.isSwimming(b.x, b.y) && !w.isSwimming(x0, y0)) || (!c.fireproof && w.depths.inLava(b.x, b.y) && !w.depths.inLava(x0, y0)) || w.isBlocked(b.x, b.y, 8)) [b.x, b.y] = [x0, y0];
    if (Math.hypot(b.x - x0, b.y - y0) > go * 0.3) b.wedged = 0;
    else if ((b.wedged += dt) > 0.25) Object.assign(b, { wedged: 0, dodge: 0.4 + Math.random() * 0.7, dodgeSide: Math.random() < 0.5 ? 1 : -1 });
    return d;
  }

  // ---- getting hurt -------------------------------------------------------------------------------------

  hitBy(ax, ay, bx, by, r, segmentDistSq, shooter = null) {
    for (const b of this.list) if (!this.owns(shooter, b) && segmentDistSq(ax, ay, bx, by, b.x, b.y) < (b.c.radius + r) ** 2) return b;
    return null;
  }

  /** Is b p's own, tamed? (Then nothing p does hurts it.) */
  owns(p, b) {
    return Boolean(b.owner && p && (b.rider === p || p.account?.id === b.owner.id));
  }

  damage(b, amount, attacker, burning = false) {
    if (!this.list.includes(b) || this.owns(attacker, b) || (burning && b.c.fireproof)) return false;
    b.health -= amount;
    b.hurtAt = this.time;
    if (attacker?.kind === 'player' && this.#prey(attacker)) {
      if (b.c.way === 'grazer') { b.target = attacker; for (const m of this.list) if (m !== b && m.home.pack === b.home.pack && Math.hypot(m.x - b.x, m.y - b.y) < 500 && m.state === 'roam') Object.assign(m, { target: attacker, hurtAt: this.time }); }
      else if (b.c.way === 'hunter') Object.assign(b, { state: 'hunt', to: [attacker.x, attacker.y], target: attacker, until: this.time + 9 });
      else if (b.c.way !== 'boss' && b.c.way !== 'tame') this.#rouse(b, attacker);
    }
    if (b.health > 0) return false;
    this.list.splice(this.list.indexOf(b), 1);
    if (b.owner) this.onTameDeath?.(b); else this.waiting.push([b.kind, b.home, b.c.respawnSec]);
    const w = this.world, drop = (weapon, cash, goods) => {
      const p = new Pickup(w.nextEntityId++, b.x + (Math.random() - 0.5) * 60, b.y + (Math.random() - 0.5) * 60, weapon, cash, goods);
      w.pickups.set(p.id, p);
      w.grid.insert(p);
    };
    for (const [good, chance, lo, hi] of b.c.drops ?? []) {
      if (Math.random() >= chance) continue;
      const qty = lo + Math.floor(Math.random() * (hi - lo + 1));
      if (good === 'cash') drop(null, qty); else if (config.weapons[good]) drop(makeWeapon(good), 0); else drop(null, 0, { good, qty });
    }
    if (attacker?.kind === 'player') this.events.push({ player: attacker, kind: 'beast_killed', beast: b.kind });
    return true;
  }

  /** Within `range` of (x, y): [id, kind (its index in `kinds`), x, y, angle, health 0–1, state (0 calm, 1 hunting, 2 striking, 3 lying hidden, 4 about to charge or stamp), hurt lately], and if it's somebody's, [whose name, who's riding it (0: nobody)]. */
  visible(x, y, range) {
    const out = [], n = Math.round;
    for (const b of this.list) {
      if (Math.abs(b.x - x) > range + b.c.radius || Math.abs(b.y - y) > range + b.c.radius) continue;
      out.push([b.id, this.kinds.indexOf(b.kind), n(b.x), n(b.y), n(b.angle * 100) / 100, n((b.health / b.c.health) * 100) / 100, STATES[b.state], this.time - b.hurtAt < 4 ? 1 : 0, ...(b.owner ? [[b.ownerName, b.rider?.id ?? 0]] : [])]);
    }
    return out;
  }
}
