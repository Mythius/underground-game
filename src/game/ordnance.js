// Things that go bang: hand grenades, land mines, tripwires (rigged to a grenade or a shotgun) and the
// flamethrower. They're all contraband weapons held in the hotbar (config.weapons) and used with a click.
//
//   grenade      thrown: it bounces off walls, rolls to a stop, and goes off when its fuse runs out.
//   mine         set down in front of you. Whoever next treads on it or drives over it, but for you and your
//                team, sets it off (the townsfolk, the Militsiya and the beasts too).
//   tripwire     strung across in front of you, from wall to wall (or from a stake, out in the open), with a grenade
//                or a loaded shotgun out of your hotbar on the end: R swaps which. Crossing it pulls the pin,
//                or fires the shotgun along the wire (it goes on firing till it's empty).
//   flamethrower hold to spray: burns everyone in a cone in front of you and leaves the ground alight. A can
//                of fuel from your hotbar fills it. It won't light in water.
//
// Mines and wires are only sent to those who may see them: their owner and team always, anyone else from
// close by (spotRange) with nothing in the way. E takes one up (yours or not); a bullet sets it off. They go
// goneSec after their owner logs off.
import { config } from '../config.js';
import { clamp, closestOnSegment, pushCircleOutOfRect, segmentDistSq, segmentRectHit, unfaced } from '../utils/math.js';
import { Bullet, makeWeapon } from './entities.js';
import { vehicleCircles } from './vehicles.js';

const GRENADE_SIZE = 7;

export class Ordnance {
  constructor(world) {
    this.world = world;
    this.grenades = []; // { id, x, y, vx, vy, h, left (seconds of fuse), owner }
    this.traps = []; // { id, kind: 'mine' | 'wire', x, y, owner, account, arm, … } a wire: ax, ay, bx, by, rig: 'grenade' | 'shotgun', ammo, wait
    this.flames = new Map(); // player -> { aim, range } spraying a flamethrower this tick
    this.events = []; // { player, kind, … } for the room to pass on
    this.time = 0;
    this.check = 0;
    this.nextId = 1;
    this.online = (account) => [...world.players.values()].some((p) => p.account === account); // (the room knows better: set there)
  }

  /** Using one of these (a click). True if it was used up (or needs no ammo: the flamethrower). */
  use(p, stats) {
    if (stats.use === 'grenade') return this.#throw(p, stats);
    if (stats.use === 'mine') return this.#setMine(p, stats);
    if (stats.use === 'tripwire') return this.#setWire(p, stats);
    return false;
  }

  #tell(player, kind, extra = {}) {
    this.events.push({ player, kind, ...extra });
  }

  /** Who set trap t, as they are now (they may have died and come back since). */
  #ownerOf(t) {
    if (t.owner?.alive) return t.owner;
    for (const p of this.world.players.values()) if (p.account && p.account === t.account) return p;
    return t.owner;
  }

  /** p set trap t, or is on the team of whoever did. */
  #friendly(t, p) {
    const o = this.#ownerOf(t);
    return o === p || Boolean(t.account && t.account === p.account) || Boolean(o?.alive && p.kind === 'player' && this.world.areTeammates(o, p));
  }

  // ---- grenades -----------------------------------------------------------------------------------

  #throw(p, stats) {
    const aim = p.input.aim ?? 0;
    const g = { id: this.world.nextEntityId++, x: p.x, y: p.y, vx: Math.cos(aim) * stats.speed, vy: Math.sin(aim) * stats.speed, h: 0, left: stats.fuseSec, air: 0, owner: p };
    this.grenades.push(g);
    this.#roll(g, (p.radius + GRENADE_SIZE) / stats.speed); // (out of the hand: not through a wall he's pressed against)
    this.#noise(p);
    return true;
  }

  /** Throwing or setting one of these draws attention like gunfire (at most once a second). */
  #noise(p) {
    if ((p.nextFireCrime ?? 0) > this.world.economy.time) return;
    p.nextFireCrime = this.world.economy.time + 1;
    this.world.police.crime(p, 'fire');
  }

  /** A grenade on its way for dt: bouncing off walls (in small steps, so it can't skip through one). */
  #roll(g, dt) {
    const steps = Math.max(1, Math.ceil((Math.hypot(g.vx, g.vy) * dt) / GRENADE_SIZE));
    for (let i = 0; i < steps; i++) {
      g.x += (g.vx * dt) / steps;
      g.y += (g.vy * dt) / steps;
      for (const w of this.world.wallsNear(g.x, g.y, GRENADE_SIZE, true)) {
        const was = { x: g.x, y: g.y };
        if (!pushCircleOutOfRect(g, GRENADE_SIZE, w)) continue;
        const nx = g.x - was.x, ny = g.y - was.y, n = Math.hypot(nx, ny);
        if (!n) continue;
        const into = (g.vx * nx + g.vy * ny) / n;
        if (into >= 0) continue;
        const k = config.weapons.grenade.bounce;
        g.vx = (g.vx - (2 * into * nx) / n) * k;
        g.vy = (g.vy - (2 * into * ny) / n) * k;
      }
    }
    g.x = clamp(g.x, 0, this.world.width);
    g.y = clamp(g.y, 0, this.world.height);
  }

  #stepGrenades(dt, deaths, explosions) {
    const c = config.weapons.grenade;
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      this.#roll(g, dt);
      g.air += dt;
      g.h = Math.max(0, Math.sin(Math.min(1, g.air / c.flightSec) * Math.PI));
      const drag = Math.exp(-(g.air < c.flightSec ? c.airDrag : c.groundDrag) * dt);
      g.vx *= drag;
      g.vy *= drag;
      if ((g.left -= dt) > 0) continue;
      this.grenades.splice(i, 1);
      this.world.blast(g.x, g.y, c.blast, g.owner, deaths, explosions, 'their own grenade');
    }
  }

  // ---- setting traps ------------------------------------------------------------------------------

  #count(p, kind) {
    return this.traps.filter((t) => t.kind === kind && (t.account ? t.account === p.account : t.owner === p)).length;
  }

  #setMine(p, stats) {
    const aim = p.input.aim ?? 0, d = p.radius + 24, w = this.world;
    const x = p.x + Math.cos(aim) * d, y = p.y + Math.sin(aim) * d;
    if (this.#count(p, 'mine') >= stats.max) return this.#refuse(p, 'too_many_traps');
    if (w.isBlocked(x, y, 12) || !w.lineOfSight(p.x, p.y, x, y) || w.isSwimming(x, y)) return this.#refuse(p, 'no_trap_here');
    if (this.traps.some((t) => t.kind === 'mine' && Math.hypot(t.x - x, t.y - y) < 30)) return this.#refuse(p, 'no_trap_here');
    this.traps.push({ id: this.nextId++, kind: 'mine', x, y, owner: p, account: p.account, arm: stats.armSec, gone: null });
    this.#tell(p, 'trap_set', { trap: 'mine' });
    this.#noise(p);
    return true;
  }

  #refuse(p, code) {
    if ((p.trapToldAt ?? -9) + 1 > this.time) return false; // (the button's held: once is enough)
    p.trapToldAt = this.time;
    this.#tell(p, 'error', { code });
    return false;
  }

  /** From (x, y) toward angle a: how far to the first wall, up to `most` (a stake there, if there's none). */
  #reachTo(x, y, a, most) {
    const ex = x + Math.cos(a) * most, ey = y + Math.sin(a) * most;
    let t = 1;
    for (const w of this.world.wallsNear((x + ex) / 2, (y + ey) / 2, most / 2 + 4, true)) {
      const hit = segmentRectHit(x, y, ex, ey, w, 0);
      if (hit !== null && hit < t) t = hit;
    }
    return most * t;
  }

  /** What p's next wire is rigged to: 'grenade' or 'shotgun' (R swaps), whichever they have. */
  rigOf(p) {
    const has = (type) => p.inventory.some((s) => s?.type === type && s.ammo > 0);
    const want = p.wireRig === 'shotgun' ? ['shotgun', 'grenade'] : ['grenade', 'shotgun'];
    return want.find(has) ?? null;
  }

  /** R with a tripwire in hand. */
  swapRig(p) {
    p.wireRig = p.wireRig === 'shotgun' ? 'grenade' : 'shotgun';
    this.#tell(p, 'trap_rig', { rig: p.wireRig, have: this.rigOf(p) === p.wireRig });
  }

  #setWire(p, stats) {
    const aim = p.input.aim ?? 0, d = p.radius + 24, w = this.world;
    const x = p.x + Math.cos(aim) * d, y = p.y + Math.sin(aim) * d;
    if (this.#count(p, 'wire') >= stats.max) return this.#refuse(p, 'too_many_traps');
    if (w.isBlocked(x, y, 6) || !w.lineOfSight(p.x, p.y, x, y) || w.isSwimming(x, y)) return this.#refuse(p, 'no_trap_here');
    const rig = this.rigOf(p);
    if (!rig) return this.#refuse(p, 'wire_needs_rig');
    const side = aim + Math.PI / 2;
    const l = this.#reachTo(x, y, side, stats.halfLength), r = this.#reachTo(x, y, side + Math.PI, stats.halfLength);
    if (l + r < 30) return this.#refuse(p, 'no_trap_here');
    const slot = p.inventory.findIndex((s) => s?.type === rig && s.ammo > 0), used = p.inventory[slot];
    if (rig === 'grenade') { if (--used.ammo <= 0) p.inventory[slot] = null; } else p.inventory[slot] = null;
    const cos = Math.cos(side), sin = Math.sin(side);
    this.traps.push({
      id: this.nextId++, kind: 'wire', x, y, ax: x + cos * l, ay: y + sin * l, bx: x - cos * r, by: y - sin * r,
      rig, ammo: rig === 'grenade' ? 1 : used.ammo, illegal: Boolean(used.illegal), wait: 0, owner: p, account: p.account, arm: stats.armSec, gone: null,
    });
    this.#tell(p, 'trap_set', { trap: 'wire', rig });
    this.#noise(p);
    return true;
  }

  /** How far (x, y) is from trap t. */
  #distance(t, x, y) {
    return t.kind === 'mine' ? Math.hypot(t.x - x, t.y - y) : Math.sqrt(segmentDistSq(t.ax, t.ay, t.bx, t.by, x, y));
  }

  /** The trap p could take up with E: of those within reach that they can see, the one they're facing, or the nearest. { trap, dist (with what's added for not facing it) } or null. */
  near(p) {
    let best = null;
    for (const t of this.traps) {
      const away = this.#distance(t, p.x, p.y) - p.radius;
      if (away >= config.ordnance.takeReach) continue;
      const dist = away + unfaced(p.x, p.y, p.input.aim, [t.kind === 'mine' ? { x: t.x, y: t.y, r: 10 } : closestOnSegment(t.ax, t.ay, t.bx, t.by, p.x, p.y)]);
      if ((!best || dist < best.dist) && this.#canSee(t, p)) best = { trap: t, dist };
    }
    return best;
  }

  /** E on a trap: up it comes, with what's rigged to it, into p's hotbar. */
  take(p, t) {
    const back = [];
    if (t.kind === 'mine') back.push({ ...makeWeapon('mine'), ammo: 1, illegal: true });
    else {
      back.push({ ...makeWeapon('tripwire'), ammo: 1, illegal: true });
      back.push(t.rig === 'grenade' ? { ...makeWeapon('grenade'), ammo: 1, illegal: true } : { ...makeWeapon('shotgun'), ammo: t.ammo, ...(t.illegal ? { illegal: true } : {}) });
    }
    if (p.account?.cop) { // (an officer makes it safe and hands it in)
      this.traps.splice(this.traps.indexOf(t), 1);
      this.#tell(p, 'trap_taken', { trap: t.kind, handedIn: true });
      return;
    }
    const was = p.inventory.map((s) => s && { ...s });
    if (!back.every((s) => p.addWeapon(s))) {
      p.inventory = was; // (all of it, or none)
      this.#tell(p, 'error', { code: 'trap_no_room' });
      return;
    }
    this.traps.splice(this.traps.indexOf(t), 1);
    this.#tell(p, 'trap_taken', { trap: t.kind });
  }

  // ---- setting them off ---------------------------------------------------------------------------

  /** Everyone about who could tread on one: { x, y, r, who, what (what to call them) }. */
  #walkers() {
    const w = this.world, out = [];
    for (const p of w.players.values()) {
      p.trapsFrom ??= this.time + config.ordnance.spawnSafeSec; // (a moment's grace after turning up)
      if (p.alive && !p.vehicle && !p.hidden && !p.sleeping && this.time >= p.trapsFrom) out.push({ x: p.x, y: p.y, r: p.radius, who: p, what: p.name });
    }
    const add = (list, r, what) => { for (const o of list ?? []) out.push({ x: o.x, y: o.y, r: o.radius ?? r, who: o, what: what ?? o.name ?? 'someone' }); };
    add(w.hires.list.filter((h) => !h.vehicle), 18);
    add(w.homeless?.list, config.homeless.radius, 'someone living down there');
    add(w.giantRats?.list, config.giantRats.radius, 'a giant rat');
    add(w.bears.list, config.bear.radius, 'a bear');
    for (const b of w.beasts?.list ?? []) add([b], b.c.radius, b.c.name);
    add(w.wolves.list, config.wolves.radius, 'a wolf');
    add(w.townsfolk.people.filter((t) => t.inside <= 0), 17, 'someone from town');
    add(w.police.units.filter((u) => u.officer.onFoot && u.officer.health > 0).map((u) => u.officer), 20, 'an officer of the Militsiya');
    return out;
  }

  /** Does `o` set off trap t? Its owner, their team and their hired muscle know where it is. */
  #spares(t, o) {
    if (o.who?.kind === 'player') return this.#friendly(t, o.who);
    return Boolean(o.who?.employer && t.account && o.who.employer === t.account);
  }

  /** On foot a trap spares its owner's side (#spares); any moving car sets it off, whoever's driving. */
  #stepTraps(dt, deaths, explosions) {
    if (!this.traps.length) return;
    const walkers = this.#walkers();
    for (const t of [...this.traps]) {
      if (!this.traps.includes(t)) continue; // (another went off and took it along)
      t.arm = Math.max(0, t.arm - dt);
      if (t.wait > 0) t.wait -= dt;
      if (t.arm > 0 || t.wait > 0 || (t.kind === 'wire' && t.ammo <= 0)) continue;
      const near = t.kind === 'mine' ? 8 : 0; // (a boot on the plate; a shin on the wire)
      const trod = walkers.find((o) => this.#distance(t, o.x, o.y) < near + o.r * 0.6 && !this.#spares(t, o));
      const driven = !trod && [...this.world.vehicles.values()].find((v) => Math.hypot(v.x - t.x, v.y - t.y) < 400 && (Math.abs(v.vx) + Math.abs(v.vy) > 5)
        && vehicleCircles(v, v.stats).some((c) => this.#distance(t, c.x, c.y) < c.r));
      if (trod) this.setOff(t, deaths, explosions, { who: trod.who, what: trod.what });
      else if (driven) this.setOff(t, deaths, explosions, { who: driven.driver, what: driven.driver?.kind === 'player' ? driven.driver.name : 'someone', how: 'car' });
    }
  }

  /**
   * Trap t goes off. `by`: who did it ({ who, what: what to call them, how: 'car' | 'shot', or trod on }), or null for a blast.
   * They're told what they've walked into; whoever set it hears that someone did.
   */
  setOff(t, deaths, explosions, by = null) {
    const i = this.traps.indexOf(t);
    if (i < 0) return;
    const owner = this.#ownerOf(t);
    if (t.kind === 'mine') {
      this.traps.splice(i, 1);
      this.world.blast(t.x, t.y, config.weapons.mine.blast, owner, deaths, explosions, 'their own mine');
    } else if (t.rig === 'grenade') { // the pin's pulled: a moment to run
      this.traps.splice(i, 1);
      this.grenades.push({ id: this.world.nextEntityId++, x: t.x, y: t.y, vx: 0, vy: 0, h: 0, air: 9, left: config.weapons.tripwire.fuseSec, owner });
    } else {
      t.ammo--;
      t.wait = config.weapons.tripwire.cockSec;
      const g = config.weapons.shotgun, a = Math.atan2(t.by - t.ay, t.bx - t.ax);
      for (let k = 0; k < g.pellets; k++) {
        const b = new Bullet(this.world.nextEntityId++, owner, t.ax + Math.cos(a) * 6, t.ay + Math.sin(a) * 6, a + (Math.random() - 0.5) * g.spread * 0.6, 'shotgun');
        b.fromTrap = true;
        this.world.bullets.set(b.id, b);
      }
    }
    const victim = by?.who?.kind === 'player' && by.how !== 'shot' ? by.who : null;
    if (victim) this.#tell(victim, 'trap_off', { trap: t.kind, how: by.how, own: victim === owner });
    if (owner?.kind === 'player' && owner !== victim) this.#tell(owner, 'trap_sprung', { trap: t.kind, rig: t.rig, who: by && (by.who === owner ? 'you' : by.what), how: by ? by.how : 'blast', left: t.ammo });
  }

  /** Every trap within r of (x, y) with nothing in between: a blast there sets them off. */
  chain(x, y, r, deaths, explosions) {
    for (const t of [...this.traps]) if (this.#distance(t, x, y) < r && !(t.kind === 'wire' && t.rig === 'shotgun') && this.world.lineOfSight(x, y, t.x, t.y)) this.setOff(t, deaths, explosions);
  }

  /** The mine a bullet going from (ax, ay) to (bx, by) hits, or null. */
  hitBy(ax, ay, bx, by, r) {
    return this.traps.find((t) => t.kind === 'mine' && t.arm <= 0 && segmentDistSq(ax, ay, bx, by, t.x, t.y) < (9 + r) ** 2) ?? null;
  }

  // ---- the flamethrower ---------------------------------------------------------------------------

  /** Trigger held for dt. The tank (gun.ammo) empties perSec a second. */
  spray(p, gun, stats, dt, deaths, explosions) {
    if (gun.ammo <= 0 || this.world.isSwimming(p.x, p.y) || this.world.flood?.deepAt(p.x, p.y)) return false;
    gun.burnt = (gun.burnt ?? 0) + dt * stats.perSec;
    while (gun.burnt >= 1) { gun.burnt--; gun.ammo = Math.max(0, gun.ammo - 1); }
    const aim = p.input.aim ?? 0, range = this.#reachTo(p.x, p.y, aim, stats.range);
    this.flames.set(p, { aim, range });
    p.flamePulse = (p.flamePulse ?? 0) - dt;
    if (p.flamePulse > 0) return true;
    p.flamePulse = stats.pulseSec;
    this.world.burnCone(p, aim, stats.range, stats.halfAngle, stats.dps * stats.pulseSec, deaths, explosions);
    this.#noise(p);
    p.flameFire = (p.flameFire ?? 0) + 1;
    if (p.flameFire % stats.fireEvery === 0) { // the ground catches here and there
      const d = Math.max(p.radius + stats.fire.radius, range * (0.55 + Math.random() * 0.4)), a = aim + (Math.random() - 0.5) * stats.halfAngle;
      const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
      if (d < range + 5 && !this.world.isSwimming(x, y) && this.world.lineOfSight(p.x, p.y, x, y)) this.world.addFire(x, y, stats.fire, p);
    }
    return true;
  }

  /** R with a flamethrower in hand: a can of fuel out of the hotbar fills the tank. */
  refill(p, gun, stats) {
    if (gun.ammo >= stats.magazineSize || p.shotCooldown > 0) return;
    const i = p.inventory.findIndex((s) => s?.good === 'fuel' && s.qty > 0);
    if (i < 0) return void this.#refuse(p, 'flamethrower_fuel');
    if (--p.inventory[i].qty <= 0) p.inventory[i] = null;
    gun.ammo = stats.magazineSize;
    p.shotCooldown = stats.refillSec;
    this.#tell(p, 'tank_filled');
  }

  // ---- the simulation -----------------------------------------------------------------------------

  step(dt, deaths, explosions) {
    this.time += dt;
    this.#stepGrenades(dt, deaths, explosions);
    this.#stepTraps(dt, deaths, explosions);
    if ((this.check -= dt) > 0) return;
    this.check = 1;
    for (const t of [...this.traps]) { // their owner's logged off: they go, a while later
      if (this.online(t.account)) { t.gone = null; continue; }
      t.gone ??= this.time + config.ordnance.goneSec;
      if (this.time >= t.gone) this.traps.splice(this.traps.indexOf(t), 1);
    }
  }

  #canSee(t, p) {
    if (this.#friendly(t, p)) return true;
    return this.#distance(t, p.x, p.y) < config.ordnance.spotRange + p.radius && this.world.lineOfSight(p.x, p.y, t.x, t.y);
  }

  /** What `viewer` can see near (x, y), or 0: [grenades [id, x, y, height], traps [id, kind, x, y, ax, ay, bx, by, rig, mine], flames [player id, angle, length]]. */
  visible(x, y, range, viewer) {
    const near = (o) => Math.abs(o.x - x) < range && Math.abs(o.y - y) < range;
    const n = Math.round;
    const traps = viewer ? this.traps.filter((t) => near(t) && this.#canSee(t, viewer)) : [];
    const grenades = this.grenades.filter(near), flames = [...this.flames].filter(([p]) => p.alive && near(p));
    if (!traps.length && !grenades.length && !flames.length) return 0;
    return [
      grenades.map((g) => [g.id, n(g.x), n(g.y), n(g.h * 100) / 100]),
      traps.map((t) => (t.kind === 'mine' ? [t.id, 0, n(t.x), n(t.y), 0, 0, 0, 0, 0, this.#friendly(t, viewer) ? 1 : 0]
        : [t.id, 1, n(t.x), n(t.y), n(t.ax), n(t.ay), n(t.bx), n(t.by), t.rig === 'grenade' ? 1 : t.ammo > 0 ? 2 : 3, this.#friendly(t, viewer) ? 1 : 0])),
      flames.map(([p, f]) => [p.id, n(f.aim * 100) / 100, n(f.range)]),
    ];
  }
}
