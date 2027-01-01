import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { World } from '../src/game/World.js';
import { validateMap } from '../src/game/mapFile.js';
import { hotbarOf } from '../src/game/cargo.js';

config.gangsters.count = 0; // (no gangsters wandering in; they have their own tests)

function town() {
  const { map } = validateMap({
    width: 5000,
    height: 4000,
    buildings: [
      { type: 'gunstore', x: 300, y: 300, rot: 0 },
      { type: 'dealership', x: 1200, y: 300, rot: 0 },
      { type: 'logging', x: 300, y: 2500, rot: 0 },
      { type: 'market', x: 3800, y: 2500, rot: 0 },
    ],
  });
  const world = new World({ ...config.world, foodCount: 0 }, config.player, config.weapons, map);
  const byType = (t) => world.buildings.find((b) => b.type === t);
  const p = world.spawnPlayer('buyer');
  p.account = { id: 1, name: 'buyer', bank: 20000, guest: false };
  const standAt = (b) => { p.x = b.npc.x; p.y = b.npc.y + 40; };
  return { world, eco: world.economy, p, byType, standAt };
}

test('gun stores sell guns for cash (as many as you like), using their stock', () => {
  const { eco, p, byType, standAt } = town();
  const store = byType('gunstore');
  standAt(store);
  const market = eco.markets.get(store.id);
  const before = market.goods.guns.stock;
  const price = eco.gunPrice(market, 'rifle') + eco.gunTax(market, 'rifle'); // plus the licence tax
  assert.equal(eco.gunTax(market, 'rifle'), Math.round(eco.gunPrice(market, 'rifle') * config.gunstore.taxRate));
  p.cash = price - 1;
  assert.equal(eco.buyGun(p, store.id, 'rifle'), 'not_enough_cash');
  p.cash = 5000;
  assert.equal(eco.buyGun(p, store.id, 'rifle'), null);
  assert.ok(p.hasWeapon('rifle'));
  assert.equal(p.cash, 5000 - price);
  assert.equal(market.goods.guns.stock, before - 1);
  assert.equal(eco.buyGun(p, store.id, 'rifle'), null, 'a second one is fine');
  assert.equal(p.inventory.filter((s) => s?.type === 'rifle').length, 2);
  // Gun factories restock the store by selling it crates of guns.
  hotbarOf(p).add('guns', 2);
  assert.equal(eco.trade(p, store.id, 'guns', 2, 'sell'), null);
  assert.equal(market.goods.guns.stock, before, '(two bought, two crates in)');
});

test('dealerships sell new vehicles from the bank, parked outside with your name', () => {
  const { world, eco, p, byType, standAt } = town();
  const dealer = byType('dealership');
  standAt(dealer);
  const market = eco.markets.get(dealer.id);
  const price = eco.vehiclePrice(market, 'truck');
  const cars = world.vehicles.size;
  assert.equal(eco.buyVehicle(p, dealer.id, 'truck'), null);
  assert.equal(world.vehicles.size, cars + 1);
  const truck = [...world.vehicles.values()].at(-1);
  assert.equal(truck.type, 'truck');
  assert.equal(truck.owner, p.account);
  assert.equal(truck.fuel, 100);
  assert.equal(p.account.bank, 20000 - price);
  assert.ok(!world.isBlocked(truck.x, truck.y, 10), 'parked somewhere clear');
  market.goods.car.stock = 0;
  assert.equal(eco.buyVehicle(p, dealer.id, 'sedan'), 'sold_out');
});

test('delivery jobs: offered, accepted, picked up into your cargo, delivered for pay', () => {
  const { world, eco, p, byType, standAt } = town();
  for (let i = 0; i < 20 && !eco.jobs.size; i++) world.step(config.jobs.everySec);
  const offer = [...eco.jobs.values()].find((j) => eco.markets.get(j.from).type === 'logging');
  assert.ok(offer, 'a logging → market job was offered');
  assert.ok(offer.reward > 0 && offer.qty >= config.jobs.minQty);

  assert.equal(eco.jobAction(p, 'accept', offer.id), null);
  assert.equal(eco.jobAction(p, 'deliver'), 'not_picked');
  standAt(byType('logging'));
  p.inventory = [p.inventory[0], null, null, null, null];
  const hotbarRoom = hotbarOf(p).room(offer.good);
  if (hotbarRoom < offer.qty) assert.equal(eco.jobAction(p, 'pickup'), 'no_room');
  // Bring a truck.
  const dealer = byType('dealership');
  standAt(dealer);
  assert.equal(eco.buyVehicle(p, dealer.id, 'truck'), null);
  const truck = p.lastVehicle;
  standAt(byType('logging'));
  truck.x = p.x + 150;
  truck.y = p.y;
  assert.equal(eco.jobAction(p, 'pickup'), null);
  assert.equal(eco.cargoOf(p).count(offer.good), offer.qty);

  const bank = p.account.bank;
  standAt(byType('market'));
  truck.x = p.x + 150;
  truck.y = p.y;
  assert.equal(eco.jobAction(p, 'deliver'), null);
  assert.equal(p.account.bank, bank + offer.reward);
  assert.equal(eco.jobOf(p), null);
  assert.equal(eco.cargoOf(p).count(offer.good), 0);
});

test('jobs run out: offers expire, and accepted ones have a time limit', () => {
  const { world, eco, p } = town();
  for (let i = 0; i < 20 && !eco.jobs.size; i++) world.step(config.jobs.everySec);
  const job = [...eco.jobs.values()][0];
  eco.jobAction(p, 'accept', job.id);
  world.step(config.jobs.timeLimitSec + 1);
  assert.equal(eco.jobOf(p), null);
});

test('no guns lie around on a fresh map any more', () => {
  const world = new World({ ...config.world, foodCount: 0 });
  for (let i = 0; i < 30; i++) world.step(1);
  assert.equal([...world.pickups.values()].filter((g) => g.weapon).length, 0);
  assert.ok(world.buildings.some((b) => b.type === 'gunstore') && world.buildings.some((b) => b.type === 'dealership'));
});

test('nobody can have licensed guns made: not at the gun factory, not on a warehouse machine', () => {
  const { map } = validateMap({ width: 4000, height: 3000, buildings: [{ type: 'gunfactory', x: 500, y: 500, rot: 0 }] });
  const world = new World({ ...config.world, foodCount: 0 }, config.player, config.weapons, map);
  const factory = world.buildings.find((b) => b.type === 'gunfactory');
  const p = world.spawnPlayer('maker');
  const f = world.economy.factories.get(factory.id);
  Object.assign(p, { x: f.x, y: f.y + 40, cash: 10000 });
  hotbarOf(p).add('steel', 3);
  hotbarOf(p).add('parts', 2);
  assert.equal(world.economy.process(p, factory.id), 'licensed_only');
  assert.equal(hotbarOf(p).count('steel'), 3, 'nothing used');
  assert.ok(!Object.values(config.machines).some((m) => m.recipes.includes('gunfactory:0')), 'no machine makes them');
  assert.ok(config.machines.gunsmith.recipes.includes('illegal:blackguns'), 'unregistered ones still can be');
});

test('the dealer buys a car you bought or built, and calls the Militsiya over any other', () => {
  const { world, eco, p, byType, standAt } = town();
  const dealer = byType('dealership');
  standAt(dealer);
  assert.equal(eco.sellVehicle(p, dealer.id), 'no_car_to_sell');
  const bank = p.account.bank;
  assert.equal(eco.buyVehicle(p, dealer.id, 'sedan'), null);
  p.lastVehicle.carId = 41;
  const gone = [];
  world.onCarGone = (v) => gone.push(v.carId);
  p.lastVehicle.cargo[0] = { good: 'logs', qty: 1 };
  assert.equal(eco.sellVehicle(p, dealer.id), 'trunk_not_empty');
  p.lastVehicle.cargo[0] = null;
  const offer = eco.describe(dealer.id, p.account, p).sells;
  assert.deepEqual(eco.sellVehicle(p, dealer.id), offer);
  assert.deepEqual(gone, [41], 'out of the garage too');
  assert.ok(p.account.bank < bank, 'buying one and selling it back loses money');
  assert.equal(p.wanted, 0);
  for (const [owner, police] of [[null, false], [{ id: 9, name: 'other' }, false], [null, true]]) {
    p.wanted = 0;
    const before = p.account.bank;
    p.lastVehicle = world.addVehicle(police ? 'police' : 'pickup', p.x + 200, p.y, 0, owner);
    p.lastVehicle.police = police;
    assert.ok(eco.describe(dealer.id, p.account, p).sells.price > 0, 'he does not warn you');
    assert.equal(eco.sellVehicle(p, dealer.id), 'car_not_yours');
    assert.ok(world.vehicles.has(p.lastVehicle.id), 'you still have it');
    assert.equal(p.account.bank, before);
    assert.equal(p.wanted, 2);
  }
});

test('the gun shop lends you a gun for its range: free, no crime to fire there, and it never leaves the shop', () => {
  const { map } = validateMap({ width: 4000, height: 3000, roads: [{ x: 0, y: 1400, w: 4000, h: 200 }], buildings: [{ type: 'gunstore', x: 300, y: 300, rot: 0 }, { type: 'gunstore', x: 2000, y: 1100, rot: 1 }, { type: 'gunstore', x: 1400, y: 300, rot: 1 }] });
  const world = new World({ ...config.world, foodCount: 0, pickupStart: 0 }, config.player, config.weapons, map);
  const [store, noRoom, turned] = world.buildings;
  assert.ok(store.spots.range && turned.spots.range);
  assert.deepEqual([noRoom.w, noRoom.h, noRoom.spots], [220, 280, undefined], 'a saved map with a road in the way keeps the small shop');
  const crimes = [];
  world.police.crime = (p, kind) => crimes.push(kind);
  const p = world.spawnPlayer('shooter');
  const eco = world.economy;
  const step = (n, input = {}) => { for (let i = 0; i < n; i++) { p.applyInput({ seq: (p.seqNo = (p.seqNo ?? 0) + 1), angle: 0, throttle: 0, aim: 0, slot: p.selected, ...input }); world.step(1 / 30); } };
  assert.equal(eco.borrowGun(p, store.id, 'rifle'), 'too_far');
  Object.assign(p, { x: store.npc.x, y: store.npc.y + 60 });
  p.cash = 0;
  assert.equal(eco.borrowGun(p, store.id, 'bat'), 'unknown');
  assert.equal(eco.borrowGun(p, store.id, 'rifle'), null);
  assert.equal(eco.borrowGun(p, store.id, 'smg'), null);
  assert.deepEqual(p.inventory.filter((s) => s?.loan).map((s) => s.type), ['smg'], 'one at a time');
  assert.equal(world.drop(p), 'on_loan');
  assert.equal(world.rob(p), 'on_loan');
  const shots = () => p.inventory[p.selected].ammo;
  step(10, { fire: true });
  assert.equal(shots(), 25, 'not in the shop');
  const { range, bench } = store.spots;
  Object.assign(p, { x: bench.x - 40, y: bench.y });
  step(10, { fire: true });
  assert.ok(shots() < 25, 'at the range: bang');
  assert.ok([...world.bullets.values()].some((b) => b.x > bench.x + 20), 'over the bench');
  assert.deepEqual(crimes, []);
  p.input.fire = false;
  Object.assign(p, { x: bench.x - 30, y: bench.y });
  step(30, { throttle: 1 });
  assert.ok(p.x < bench.x && p.x > range.x, 'the bench stops you, not the bullets');
  Object.assign(p, { x: store.x + 140, y: store.y + store.h + 60 });
  step(6);
  assert.ok(!p.inventory.some((s) => s?.loan), 'out of the door: back on the rack');
  Object.assign(p, { x: store.npc.x, y: store.npc.y + 60 });
  eco.borrowGun(p, store.id, 'sniper');
  p.health = 0;
  world.removePlayer(p.id);
  assert.ok(![...world.bodies.list.values()].at(-1).items.some((s) => s?.type === 'sniper'), 'nor does it stay on your body');
});
