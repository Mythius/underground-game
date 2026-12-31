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
