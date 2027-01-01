import { config } from '../config.js';

// Riding in the deep worlds: a turtle in the ocean, a raptor in the jungle, a mammoth in the frozen world. Hold out
// what it likes to eat (that world's traders sell it) and it calms down; feed it enough and it's yours till it dies.
// One of each to a person. It's one of the world's creatures still (beasts.js), only tame: it stands where you got
// off, can be hurt and killed by anyone but you, and takes most of what hits you while you're riding. It's kept on
// the account (gear.mounts: how much health it has left, 0–1), and it's there beside you whenever you come back.

export class Mounts {
  constructor(world, layout) {
    this.world = world;
    this.beasts = world.beasts;
    this.c = config.depths.mounts[layout.theme]; // (there's nothing to ride but the carts in the lava land)
    this.events = []; // { player, kind, … } for the room
    this.fed = new Map(); // wild creature -> [who's feeding it, how many it's had]
    this.time = 0;
    this.beasts.calmed = (b, p) => this.calmed(b, p);
    this.beasts.onTameDeath = (b) => this.#died(b);
  }

  /** Does b leave p alone: p's holding out its food and not running about. (Not when p has just hurt it.) */
  calmed(b, p) {
    const slot = p.inventory[p.selected];
    return b.kind === this.c.kind && slot?.good === this.c.feed && !p.mount && (p.pace ?? 0) < this.c.calmPace && this.beasts.time - b.hurtAt > 8;
  }

  /** p's own one, if it's out here. */
  of(p) {
    return p.account ? this.beasts.list.find((b) => b.owner && b.owner.id === p.account.id) ?? null : null;
  }

  #gear(account, mounts) {
    account.gear = { ...account.gear, mounts };
    this.world.onGearChange?.(account);
  }

  #save(b) {
    this.#gear(b.owner, { ...b.owner.gear?.mounts, [b.kind]: Math.round((b.health / b.c.health) * 100) / 100 });
  }

  #make(b, account, share) {
    const c = this.c;
    Object.assign(b, { c: { ...b.c, way: 'tame', radius: b.c.radius * (c.size ?? 1), health: c.health, sight: 0, drops: [] }, owner: account, ownerName: account.name, health: c.health * share, state: 'roam', target: null, rider: null, awaySec: 0 });
    return b;
  }

  /** Feed the one p's at with what's in p's hand. An error code, or { mount, left } (left: how many more it wants; 0: it's yours). */
  feed(p) {
    const c = this.c, slot = p.inventory[p.selected];
    if (slot?.good !== c.feed) return 'no_feed';
    const own = this.of(p), near = (b) => Math.hypot(b.x - p.x, b.y - p.y) < b.c.radius + p.radius + config.depths.mounts.reach;
    const eat = () => { if (--slot.qty <= 0) p.inventory[p.selected] = null; };
    if (own && near(own)) { // your own: it gets its strength back
      if (own.health >= own.c.health) return 'mount_full';
      eat();
      own.health = Math.min(own.c.health, own.health + own.c.health * 0.35);
      this.#save(own);
      return { mount: own.kind, healed: Math.round((own.health / own.c.health) * 100) };
    }
    const b = this.beasts.list.filter((o) => o.kind === c.kind && !o.owner && near(o)).sort((q, r) => Math.hypot(q.x - p.x, q.y - p.y) - Math.hypot(r.x - p.x, r.y - p.y))[0];
    if (!b) return 'too_far';
    if (!p.account) return 'bad_item';
    if (own || p.account.gear?.mounts?.[b.kind]) return 'have_mount';
    eat();
    const was = this.fed.get(b), n = was?.[0] === p ? was[1] + 1 : 1;
    if (n < c.need) { this.fed.set(b, [p, n]); return { mount: b.kind, left: c.need - n }; }
    this.fed.delete(b);
    this.beasts.replace(b); // (another wild one turns up there later)
    this.#save(this.#make(b, p.account, 1));
    p.mountSeen = true;
    return { mount: b.kind, left: 0 };
  }

  /** Up on your own. An error code, or null. */
  ride(p) {
    const b = this.of(p);
    if (!b) return 'no_mount';
    if (p.carrying || p.holdingCat || p.vehicle || p.cart) return 'hands_full';
    if (Math.hypot(b.x - p.x, b.y - p.y) > b.c.radius + p.radius + config.depths.mounts.reach) return 'too_far';
    Object.assign(p, { mount: b, x: b.x, y: b.y });
    b.rider = p;
    return null;
  }

  off(p) {
    const b = p.mount;
    if (!b) return;
    p.mount = null;
    b.rider = null;
    b.home = { ...b.home, x: b.x, y: b.y };
    this.#save(b);
  }

  #died(b) {
    if (b.rider) { b.rider.mount = null; b.rider = null; }
    const { [b.kind]: _gone, ...rest } = b.owner.gear?.mounts ?? {};
    this.#gear(b.owner, rest);
    for (const p of this.world.players.values()) if (p.account?.id === b.owner.id) this.events.push({ player: p, kind: 'mount_died', beast: b.kind });
  }

  step(dt) {
    this.time += dt;
    for (const [b, [p]] of this.fed) if (!this.beasts.list.includes(b) || this.world.players.get(p.id) !== p || Math.hypot(b.x - p.x, b.y - p.y) > 1500) this.fed.delete(b);
    for (const b of this.beasts.list.filter((o) => o.owner)) {
      const p = b.rider;
      if (p && (this.world.players.get(p.id) !== p || p.mount !== b)) { b.rider = null; if (p.mount === b) p.mount = null; }
      if (b.rider) {
        Object.assign(b, { x: p.x, y: p.y, state: b.bitAt && this.time - b.bitAt < 0.35 ? 'strike' : 'roam' });
        if (Math.hypot(p.vx, p.vy) > 10) b.angle = Math.atan2(p.vy, p.vx); else if (b.state === 'strike') b.angle = p.input.aim ?? b.angle;
        if (b.sore) b.hurtAt = this.beasts.time;
      } else b.health = Math.min(b.c.health, b.health + b.c.health * config.depths.mounts.healPerSec * dt);
      b.sore = false;
      if (b.health <= 0) { this.beasts.list.splice(this.beasts.list.indexOf(b), 1); this.#died(b); continue; }
      // Its owner's gone (up, or home, or dead): in a while it's put away, and comes out again when they do.
      const here = [...this.world.players.values()].some((o) => o.account?.id === b.owner.id);
      b.awaySec = here ? 0 : b.awaySec + dt;
      if (b.awaySec > config.depths.mounts.awaySec) { this.#save(b); this.beasts.list.splice(this.beasts.list.indexOf(b), 1); }
    }
    for (const p of this.world.players.values()) { // whoever has one put away: it's been waiting for them
      const share = p.account?.gear?.mounts?.[this.c.kind];
      if (!share || !p.alive || p.mountSeen) continue;
      p.mountSeen = true;
      let own = this.of(p);
      if (own && Math.hypot(own.x - p.x, own.y - p.y) < 900) continue; // (back already: it's where you left it)
      own ??= this.#make(this.beasts.add(this.c.kind, { x: p.x, y: p.y }), p.account, share);
      for (let i = 0; i < 60; i++) {
        const a = Math.random() * Math.PI * 2, d = 90 + i * 2, x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
        if (this.world.isBlocked(x, y, 40) || !this.world.lineOfSight(p.x, p.y, x, y)) continue;
        Object.assign(own, { x, y });
        break;
      }
      this.events.push({ player: p, kind: 'mount_waiting', beast: own.kind });
    }
  }
}
