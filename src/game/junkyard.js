import { config } from '../config.js';
import { hotbarOf } from './cargo.js';
import { Pickup } from './entities.js';
import { scrapOf } from './warehouse.js';

// The junkyard (АВТОСВАЛКА), next to a scrapyard: its owner trades scrap and parts (an ordinary market: economy.js),
// sells broken cars cheap, and buys cars you bought or built. A broken car can't be driven: carry it what it needs and
// put it in by hand (E beside it), and it's a car like any other. The crusher by the gate takes a car apart for a small
// fee and drops what it was made of. At night the dog is loose in the yard (wolves.js): something to eat makes friends.

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const inRect = (r, x, y, by = 0) => x > r.x - by && x < r.x + r.w + by && y > r.y - by && y < r.y + r.h + by;

/** What it takes to mend a broken car: a share of what building one does. */
export const mendOf = (type) => Object.fromEntries(Object.entries(config.carRecipes[type].in).map(([g, q]) => [g, Math.max(1, Math.round(q * config.junkyard.mendShare))]));

export class Junkyard {
  constructor(world) {
    this.world = world;
    this.building = world.buildings.find((b) => b.type === 'junkyard') ?? null;
    this.wrecks = Array.from({ length: config.junkyard.wrecks }, () => this.#wreck());
    this.restock = 0;
    this.job = null; // what the crusher's on: { left, bag }
    this.events = []; // for the room: { all, id, sec } (the crusher starts), { player, kind, … }
  }

  #wreck() {
    const type = pick(config.junkyard.kinds);
    return { type, price: Math.round((config.dealership.vehicles[type] * config.junkyard.wreckPrice * (0.85 + Math.random() * 0.3)) / 10) * 10 };
  }

  #near(p) {
    const n = this.building?.npc;
    return Boolean(n) && Math.hypot(p.x - n.x, p.y - n.y) < config.markets.reach + p.radius;
  }

  /** One of his broken cars, from p's bank; it's put outside the gate. Returns an error, or null. */
  buy(p, i) {
    if (!this.#near(p)) return 'too_far';
    const w = this.wrecks[i];
    if (!w) return 'sold_out';
    if (!p.account || p.account.bank < w.price) return 'not_enough_bank';
    const v = this.world.parkNewVehicle(w.type, this.building.id, p.account);
    if (!v) return 'no_parking';
    Object.assign(v, { broken: mendOf(w.type), fuel: config.junkyard.fuel, health: Math.round(v.health * 0.5) });
    p.account.bank -= w.price;
    this.wrecks.splice(i, 1);
    this.world.onBankChange?.(p.account);
    return null;
  }

  /** E at a broken car: whatever p carries that it still needs goes in. */
  mend(p, v) {
    if (v.owner !== p.account) return this.events.push({ player: p, kind: 'error', code: 'not_your_wreck' });
    const bar = hotbarOf(p);
    let put = 0;
    for (const good of Object.keys(v.broken)) {
      const n = Math.min(v.broken[good], bar.count(good));
      if (n <= 0) continue;
      bar.add(good, -n);
      put += n;
      if ((v.broken[good] -= n) <= 0) delete v.broken[good];
    }
    if (Object.keys(v.broken).length) return this.events.push({ player: p, kind: put ? 'wreck_part' : 'wreck_needs', needs: { ...v.broken } });
    v.broken = null;
    v.health = v.stats.health;
    p.lastVehicle = v;
    this.world.onCarBought?.(v); // (in the garage from now on)
    this.events.push({ player: p, kind: 'wreck_mended', type: v.type });
  }

  /** The car standing on the crusher, or null. */
  onCrusher() {
    const r = this.building?.spots?.crusher;
    return r ? [...this.world.vehicles.values()].find((v) => !v.driver && !v.passenger && !v.roadblock && inRect(r, v.x, v.y)) ?? null : null;
  }

  /** Crush it, for a fee in cash. Returns an error, or null. */
  crush(p) {
    const { fee, crushSec } = config.junkyard;
    if (!this.#near(p)) return 'too_far';
    if (this.job) return 'scrapper_busy';
    const car = this.onCrusher(), world = this.world;
    if (!car) return 'no_car_on_it';
    if (p.cash < fee) return 'not_enough_cash';
    p.cash -= fee;
    const stolen = world.isStolenFor(car, p);
    this.job = { left: crushSec, bag: scrapOf(car, stolen) };
    if (stolen) world.police.crime(p, car.police ? 'steal_police_car' : 'steal_car'); // (only if someone sees)
    world.takeCarAway(car, car.owner === p.account);
    if (p.lastVehicle === car) p.lastVehicle = null;
    this.events.push({ all: true, id: this.building.id, sec: crushSec, car: [car.type, car.color, Math.round(car.angle * 100) / 100] });
    return null;
  }

  /** Something to eat for the dog, out of p's hand: it's a friend till morning. */
  feed(p) {
    const dog = this.world.wolves.dogNear(p, config.junkyard.dog.feedReach);
    if (!dog) return 'too_far';
    const slot = p.inventory[p.selected];
    if (!slot || !(slot.food || slot.good === 'bread' || slot.good === 'fish')) return 'nothing_to_eat';
    slot.qty -= 1;
    if (slot.qty <= 0) p.inventory[p.selected] = null;
    dog.pack.fed = true;
    dog.pack.target = null;
    return null;
  }

  step(dt) {
    if (!this.building) return;
    if (this.wrecks.length < config.junkyard.wrecks && (this.restock += dt) > config.junkyard.restockSec) {
      this.restock = 0;
      this.wrecks.push(this.#wreck());
    }
    if (!this.job) return;
    const w = this.world, r = this.building.spots.crusher;
    if ((this.job.left -= dt) > 0) return void w.grinders.push({ r, sec: config.junkyard.crushSec - this.job.left });
    let i = 0;
    for (const [good, qty] of Object.entries(this.job.bag)) { // what's left of it, on the plate
      const k = new Pickup(w.nextEntityId++, r.x + r.w / 2 + (i % 2 ? 30 : -30), r.y + r.h / 2 + (Math.floor(i / 2) - 0.5) * 50, null, 0, { good, qty });
      w.pickups.set(k.id, k);
      w.grid.insert(k);
      i++;
    }
    this.job = null;
  }

  /** For his sheet: { wrecks: [{ type, price, needs }], crush: { fee, type (what's on it, or null), busy } }. */
  view() {
    return { wrecks: this.wrecks.map((w) => ({ ...w, needs: mendOf(w.type) })), crush: { fee: config.junkyard.fee, type: this.onCrusher()?.type ?? null, busy: Boolean(this.job) } };
  }
}
