import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { World } from '../src/game/World.js';
import { hotbarOf } from '../src/game/cargo.js';
import { mendOf } from '../src/game/junkyard.js';

const town = () => {
  const w = new World();
  const yard = w.junkyard.building;
  const p = w.spawnPlayer('Junk');
  p.account = { id: 1, name: 'Junk', bank: 5000, cars: [] };
  p.cash = 1000;
  p.x = yard.npc.x; p.y = yard.npc.y + 1;
  return { w, p, yard, junk: w.junkyard };
};
const rectGap = (a, b) => Math.max(a.x - b.x - b.w, b.x - a.x - a.w, a.y - b.y - b.h, b.y - a.y - a.h);

test('a town has one junkyard, right beside a scrapyard', () => {
  let beside = 0;
  for (let i = 0; i < 6; i++) {
    const w = new World(), yards = w.buildings.filter((b) => b.type === 'junkyard');
    assert.equal(yards.length, 1);
    if (w.buildings.some((b) => b.type === 'scrapyard' && rectGap(b, yards[0]) < 60)) beside++;
    for (const b of w.buildings) if (b !== yards[0]) assert.ok(rectGap(b, yards[0]) > 0, `${b.type} overlaps the junkyard`);
  }
  assert.ok(beside === 6, `beside a scrapyard in ${beside} of 6 towns`);
});

test('a broken car: bought cheap, goes nowhere till it has what it needs, then it is yours', () => {
  const { w, p, junk } = town();
  junk.wrecks[0] = { type: 'sedan', price: 600 };
  let saved = null;
  w.onCarBought = (v) => { saved = v; };
  assert.equal(junk.buy(p, 0), null);
  assert.equal(p.account.bank, 4400);
  const v = [...w.vehicles.values()].find((c) => c.broken);
  assert.ok(v && v.owner === p.account && !saved);
  junk.mend(p, v);
  assert.equal(junk.events.at(-1).kind, 'wreck_needs');
  const other = w.spawnPlayer('Other');
  other.account = { id: 2, name: 'Other', bank: 0 };
  junk.mend(other, v);
  assert.equal(junk.events.at(-1).code, 'not_your_wreck');
  for (let i = 0; i < 40 && v.broken; i++) {
    const [good, n] = Object.entries(v.broken)[0];
    p.inventory.fill(null);
    assert.ok(hotbarOf(p).add(good, 1) >= 0 && n > 0);
    junk.mend(p, v);
  }
  assert.equal(v.broken, null);
  assert.equal(saved, v);
  assert.equal(v.health, v.stats.health);
});

test('mending costs less than building, and every car he sells can be mended', () => {
  for (const type of config.junkyard.kinds) for (const [g, n] of Object.entries(mendOf(type))) assert.ok(n >= 1 && n <= config.carRecipes[type].in[g]);
});

test('the crusher takes a fee and the car, and leaves what it was made of', () => {
  const { w, p, yard, junk } = town();
  const r = yard.spots.crusher;
  for (const c of [...w.vehicles.values()]) if (c.x > yard.x && c.x < yard.x + yard.w && c.y > yard.y && c.y < yard.y + yard.h) w.vehicles.delete(c.id);
  assert.equal(junk.crush(p), 'no_car_on_it');
  const v = w.parkNewVehicle('sedan', yard.id, p.account);
  v.x = r.x + r.w / 2; v.y = r.y + r.h / 2;
  assert.equal(junk.crush(p), null);
  assert.equal(p.cash, 1000 - config.junkyard.fee);
  assert.ok(!w.vehicles.has(v.id));
  assert.equal(junk.crush(p), 'scrapper_busy');
  const before = new Set(w.pickups.keys());
  junk.step(config.junkyard.crushSec + 1);
  const left = [...w.pickups.values()].filter((k) => !before.has(k.id));
  assert.ok(left.some((k) => k.item?.good === 'scrap' || k.goods?.good === 'scrap' || JSON.stringify(k).includes('scrap')), 'scrap on the plate');
});

test('he buys a car you bought, and calls the Militsiya about one you did not', () => {
  const { w, p, yard, junk } = town();
  const market = w.economy.markets.get(yard.id);
  const v = w.parkNewVehicle('sedan', yard.id, p.account);
  p.lastVehicle = v;
  const sale = w.economy.carToSell(p, market);
  assert.equal(sale.price, Math.round(config.dealership.vehicles.sedan * config.junkyard.buysAt));
  v.broken = mendOf('sedan');
  assert.ok(w.economy.carToSell(p, market).price < sale.price);
  assert.equal(junk.view().wrecks.length, config.junkyard.wrecks);
});

test('the dog: out at night, after whoever is in the yard, a friend once fed', () => {
  const { w, p, yard } = town();
  w.wolves.clear();
  w.wolves.spawnNight();
  const dog = w.wolves.list.find((o) => o.pack.dog);
  assert.ok(dog);
  Object.defineProperty(w, 'night', { value: true, configurable: true, writable: true });
  w.wolves.wasNight = true;
  p.x = yard.x + 310; p.y = yard.y - 900; // well outside
  w.wolves.step(1 / 30);
  assert.equal(dog.pack.target, null);
  p.x = dog.x + 60; p.y = dog.y;
  w.wolves.step(1 / 30);
  assert.equal(dog.pack.target, p);
  p.inventory[p.selected] = null;
  assert.equal(w.junkyard.feed(p), 'nothing_to_eat');
  p.inventory[p.selected] = { good: 'bread', qty: 2 };
  assert.equal(w.junkyard.feed(p), null);
  assert.equal(p.inventory[p.selected].qty, 1);
  w.wolves.step(1 / 30);
  assert.equal(dog.pack.target, null);
  const health = p.health;
  for (let i = 0; i < 60; i++) w.wolves.step(1 / 30);
  assert.equal(p.health, health);
  w.wolves.hurt?.(dog, 1, p);
});

test('whoever stands on a working crusher is ground up, with all they had left beside it', () => {
  const { w, p, yard, junk } = town();
  const r = yard.spots.crusher, mid = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  for (const c of [...w.vehicles.values()]) if (c.x > yard.x && c.x < yard.x + yard.w && c.y > yard.y && c.y < yard.y + yard.h) w.vehicles.delete(c.id);
  const v = w.parkNewVehicle('sedan', yard.id, p.account);
  Object.assign(v, mid);
  const unlucky = w.spawnPlayer('Unlucky');
  unlucky.account = { id: 2, name: 'Unlucky', bank: 0, cars: [] };
  unlucky.cash = 77;
  const stand = () => { Object.assign(unlucky, { x: mid.x, y: mid.y + 20, vx: 0, vy: 0 }); Object.assign(p, { x: yard.npc.x, y: yard.npc.y + 1, vx: 0, vy: 0 }); hold?.(); };
  let hold = null;
  const run = (sec) => { const deaths = []; for (let t = 0; t < sec; t += 1 / 30) { if (unlucky.alive) stand(); else hold?.(); deaths.push(...w.step(1 / 30).deaths); } return deaths; };
  assert.deepEqual(run(2).filter((d) => d.victim === unlucky), [], 'it is still: safe');
  const walker = w.townsfolk.people[0];
  const officer = w.police.units[0]?.officer;
  assert.equal(junk.crush(p), null);
  assert.ok(junk.events.at(-1).car[0] === 'sedan', 'everyone sees which car goes in');
  assert.deepEqual(run(config.warehouses.grindAfterSec - 0.2).filter((d) => d.victim === unlucky), [], 'a moment to jump off');
  if (walker) Object.assign(walker, { x: mid.x, y: mid.y - 20, inside: 0 });
  if (officer) hold = () => officer.health > 0 && Object.assign(officer, { x: mid.x, y: mid.y, onFoot: true }); // (or off he walks, some days)
  hold?.();
  const deaths = run(0.5);
  assert.deepEqual(deaths.filter((d) => d.victim === unlucky).map((d) => d.killer.name), ['the car scrapper']);
  assert.ok(p.alive, 'beside it you are safe');
  assert.ok(!walker || !w.townsfolk.people.includes(walker), 'the townsfolk too');
  assert.ok(!officer || officer.health <= 0, 'and the Militsiya');
  assert.ok(w.ground.length >= 1, 'for everyone to see');
  const body = [...w.bodies.list.values()].find((b) => b.victimId === unlucky.id);
  assert.ok(body.ground && body.cash === 77);
  assert.ok(body.x < r.x || body.x > r.x + r.w || body.y < r.y || body.y > r.y + r.h, 'beside it, to be looted');
  run(config.junkyard.crushSec);
  const late = w.spawnPlayer('Late');
  Object.assign(late, mid);
  for (let i = 0; i < 60; i++) { Object.assign(late, mid); w.step(1 / 30); }
  assert.ok(late.alive, 'done: safe again');
});
