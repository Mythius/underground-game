import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { World } from '../src/game/World.js';
import { Vehicle } from '../src/game/vehicles.js';
import { validateMap } from '../src/game/mapFile.js';
import { makeWeapon } from '../src/game/entities.js';
import { depthMap } from '../src/game/depths.js';

config.player.healthRegenPerSec = 0;
config.gangsters.count = 0;
Object.assign(config.homeless, { sitters: 0, wanderers: 0 });
config.giantRats.count = 0;

/** Open ground with a road along it, nobody else about, and one hut to have walls (2000–2500 or so). */
function field(buildings = []) {
  const { map } = validateMap({ width: 6000, height: 4000, roads: [{ x: 0, y: 200, w: 6000, h: 200 }], buildings });
  const world = new World({ ...config.world, foodCount: 0, pickupStart: 0 }, config.player, config.weapons, map);
  world.townsfolk.people.length = 0;
  world.townsfolk.step = () => {};
  world.hires.list.length = 0;
  for (const u of world.police.units) u.officer.health = -1e9;
  world.police.policeSee = () => false;
  world.police.witnessed = () => false;
  return world;
}
function player(world, id, x, y) {
  const p = world.spawnPlayer(`p${id}`);
  p.account = { id, name: `p${id}`, bank: 0, guest: false };
  Object.assign(p, { x, y, trapsFrom: 0 });
  return p;
}
const run = (world, sec) => { for (let i = 0; i < Math.round(sec * 30); i++) world.step(1 / 30); };
let seq = 0;
function click(world, p, aim = 0, more = {}) {
  p.applyInput({ seq: ++seq, angle: 0, throttle: 0, aim, fire: true, ...more });
  world.step(1 / 30);
  p.applyInput({ seq: ++seq, angle: 0, throttle: 0, aim, fire: false });
}
const hold = (p, type, ammo) => { p.inventory[1] = { ...makeWeapon(type), illegal: true, ...(ammo === undefined ? {} : { ammo }) }; p.selected = 1; };

test('a grenade flies, waits out its fuse and hurts whoever is near, less the further off', () => {
  const world = field();
  const a = player(world, 1, 1000, 2000), near = player(world, 2, 1330, 2000), far = player(world, 3, 1330, 2130), clear = player(world, 4, 1330, 2700);
  for (const p of [near, far, clear]) p.mass = p.mass; // (all the same size)
  hold(a, 'grenade', 2);
  click(world, a, 0);
  assert.equal(world.ordnance.grenades.length, 1);
  assert.equal(a.inventory[1].ammo, 1, 'one gone');
  const g = world.ordnance.grenades[0];
  run(world, config.weapons.grenade.fuseSec - 0.3);
  assert.equal(world.ordnance.grenades.length, 1, 'still ticking');
  assert.equal(near.health, near.maxHealth);
  assert.ok(g.x > 1150, 'it went where he threw it');
  Object.assign(near, { x: g.x + 60, y: g.y }); Object.assign(far, { x: g.x, y: g.y + 140 });
  run(world, 0.6);
  assert.equal(world.ordnance.grenades.length, 0);
  const hurt = (p) => p.maxHealth - p.health;
  assert.ok(hurt(near) > 0 || !near.alive, 'the near one is hurt');
  assert.ok(far.alive && hurt(far) > 0 && hurt(far) < config.weapons.grenade.blast.damage / 2, 'the far one a little');
  assert.equal(hurt(clear), 0, 'and not someone well clear');
});

test('a grenade bounces off a wall instead of going through it, and walls stop the blast', () => {
  const world = field([{ type: 'house', x: 2000, y: 1800, rot: 0 }]);
  const wall = world.buildings[0].walls.toSorted((p, q) => p.x - q.x || q.h - p.h)[0];
  const y = wall.y + wall.h / 2;
  const a = player(world, 1, wall.x - 120, y);
  hold(a, 'grenade');
  click(world, a, 0);
  const g = world.ordnance.grenades[0];
  for (let i = 0; i < 60; i++) {
    world.step(1 / 30);
    assert.ok(g.x < wall.x, 'never past the wall');
  }
  const inside = player(world, 2, wall.x + wall.w + 40, y);
  Object.assign(a, { x: 500, y: 3500 });
  run(world, 1);
  assert.equal(world.ordnance.grenades.length, 0);
  assert.equal(inside.health, inside.maxHealth, 'safe behind the wall');
});

test('a mine: spares whoever set it, hidden from strangers till they are close, and kills or maims whoever treads on it', () => {
  const world = field();
  const a = player(world, 1, 1000, 2000), b = player(world, 2, 1400, 2000);
  hold(a, 'mine', 2);
  click(world, a, 0);
  assert.equal(world.ordnance.traps.length, 1);
  const t = world.ordnance.traps[0];
  assert.equal(a.inventory[1].ammo, 1);
  run(world, config.weapons.mine.armSec + 0.2);
  Object.assign(a, { x: t.x, y: t.y });
  run(world, 0.3);
  assert.equal(world.ordnance.traps.length, 1, 'his own foot does not set it off');
  Object.assign(a, { x: 1000, y: 2600 });
  const seen = (p) => (world.ordnance.visible(p.x, p.y, 1500, p) || [[], [], []])[1].length;
  assert.equal(seen(a), 1, 'he sees his own');
  assert.equal(seen(b), 0, 'she is not told about it');
  Object.assign(b, { x: t.x + 90, y: t.y });
  assert.equal(seen(b), 1, 'till she is right by it');
  Object.assign(b, { x: t.x, y: t.y });
  world.step(1 / 30);
  assert.equal(world.ordnance.traps.length, 0, 'bang');
  assert.ok(!b.alive || b.health < b.maxHealth * 0.5);
});

test('a teammate is spared, a car is not, and a bullet or another blast sets a mine off', () => {
  const world = field();
  const a = player(world, 1, 1000, 2000), mate = player(world, 2, 1400, 2600);
  world.areTeammates = (x, y) => [a, mate].includes(x) && [a, mate].includes(y);
  const lay = (x, y) => { Object.assign(a, { x, y, shotCooldown: 0 }); hold(a, 'mine'); click(world, a, 0); const t = world.ordnance.traps.at(-1); t.arm = 0; Object.assign(a, { x: 300, y: 3800 }); return t; };
  const t = lay(1000, 2000);
  Object.assign(mate, { x: t.x, y: t.y });
  run(world, 0.3);
  assert.ok(world.ordnance.traps.includes(t), 'a teammate knows where it is');
  Object.assign(mate, { x: 300, y: 3000 });
  const car = new Vehicle(9001, 'sedan', t.x - 160, t.y, 0);
  world.vehicles.set(car.id, car);
  car.vx = 500;
  run(world, 0.5);
  assert.ok(!world.ordnance.traps.includes(t), 'driven over');
  assert.ok(car.health < car.stats.health, 'and the car took it');
  world.vehicles.delete(car.id);
  // Any kind of car, and whoever drives it: a stranger, a teammate, or whoever laid it.
  for (const type of Object.keys(config.vehicles.types)) for (const driver of [a, mate]) {
    const m = lay(1000, 2000), c = new Vehicle(9002, type, m.x - 160, m.y, 0);
    a.x = mate.x = 300;
    world.vehicles.set(c.id, c);
    c.driver = driver; driver.vehicle = c;
    c.vx = 300;
    world.ordnance.events.length = 0;
    run(world, 0.6);
    assert.ok(!world.ordnance.traps.includes(m), `a ${type} sets it off`);
    assert.ok(c.health < c.stats.health, `and the ${type} is hurt`);
    assert.ok(world.ordnance.events.some((e) => e.player === driver && e.kind === 'trap_off' && e.how === 'car' && e.own === (driver === a)));
    if (c.driver) c.driver = null;
    driver.vehicle = null; driver.health = driver.maxHealth;
    world.vehicles.delete(c.id);
  }
  // Shot from a way off.
  const u = lay(2000, 2000);
  Object.assign(a, { x: u.x - 300, y: u.y, shotCooldown: 0 });
  a.inventory[1] = makeWeapon('rifle');
  const spread = config.weapons.rifle.spread;
  config.weapons.rifle.spread = 0;
  try { click(world, a, 0); } finally { config.weapons.rifle.spread = spread; }
  run(world, 0.6);
  assert.ok(!world.ordnance.traps.includes(u), 'a bullet sets it off');
  // Two together: one takes the other with it.
  const v = lay(3000, 2000), w = lay(3000, 2060);
  world.ordnance.setOff(v, [], []);
  assert.ok(!world.ordnance.traps.includes(w), 'a chain');
});

test('only so many mines each; E takes one back up, and all or nothing of a rigged wire', () => {
  const world = field();
  const a = player(world, 1, 1000, 2000);
  for (let i = 0; i < config.weapons.mine.max + 1; i++) {
    Object.assign(a, { y: 1000 + i * 200, shotCooldown: 0 });
    hold(a, 'mine', 1);
    click(world, a, 0);
  }
  assert.equal(world.ordnance.traps.length, config.weapons.mine.max);
  assert.ok(world.ordnance.events.some((e) => e.code === 'too_many_traps'));
  a.inventory[1] = null;
  const t = world.ordnance.traps[0];
  Object.assign(a, { x: t.x - 30, y: t.y });
  a.input.use = true;
  world.step(1 / 30);
  assert.ok(!world.ordnance.traps.includes(t));
  assert.equal(a.inventory[1].type, 'mine');
  // A wire on a grenade gives back both: with room for one, it stays.
  a.inventory = [makeWeapon('knife'), { ...makeWeapon('tripwire'), ammo: 1 }, { ...makeWeapon('grenade'), ammo: 1 }, makeWeapon('pistol'), makeWeapon('pistol')];
  Object.assign(a, { x: 4000, y: 2000, selected: 1, shotCooldown: 0 });
  click(world, a, 0);
  const wire = world.ordnance.traps.find((x) => x.kind === 'wire');
  assert.ok(wire);
  assert.equal(a.inventory[1], null);
  assert.equal(a.inventory[2], null, 'the grenade is on it');
  a.inventory[1] = makeWeapon('pistol');
  a.input.use = true;
  world.step(1 / 30);
  assert.ok(world.ordnance.traps.includes(wire), 'no room for it all');
  assert.equal(a.inventory[2], null, 'and nothing handed over');
  a.inventory[1] = null;
  a.input.use = true;
  world.step(1 / 30);
  assert.ok(!world.ordnance.traps.includes(wire));
  assert.deepEqual(a.inventory.slice(1, 3).map((s) => s.type), ['tripwire', 'grenade']);
});

test('a tripwire rigged to a grenade goes off a moment after someone crosses it', () => {
  const world = field();
  const a = player(world, 1, 1000, 2000), b = player(world, 2, 1300, 2000);
  hold(a, 'tripwire');
  click(world, a, 0);
  assert.equal(world.ordnance.traps.length, 0, 'nothing to rig it to');
  assert.ok(world.ordnance.events.some((e) => e.code === 'wire_needs_rig'));
  a.inventory[2] = { ...makeWeapon('grenade'), ammo: 1 };
  a.shotCooldown = 0;
  click(world, a, 0);
  const t = world.ordnance.traps[0];
  assert.equal(t.rig, 'grenade');
  assert.ok(Math.abs(t.ay - t.by) > 200 && Math.abs(t.ax - t.bx) < 1, 'strung across in front of him');
  run(world, config.weapons.tripwire.armSec + 0.1);
  Object.assign(a, { x: 300, y: 3000 });
  Object.assign(b, { x: t.x, y: t.y + 80 }); // (across it, off to one side)
  world.step(1 / 30);
  assert.equal(world.ordnance.traps.length, 0);
  assert.equal(world.ordnance.grenades.length, 1, 'the pin is out');
  assert.equal(b.health, b.maxHealth, 'a moment yet');
  const told = (p) => world.ordnance.events.filter((e) => e.player === p && ['trap_off', 'trap_sprung'].includes(e.kind));
  assert.deepEqual(told(b).map((e) => e.kind), ['trap_off'], 'whoever crossed it is told so');
  assert.deepEqual(told(a).map((e) => [e.kind, e.trap, e.who]), [['trap_sprung', 'wire', b.name]], 'whoever set it hears who');
  run(world, config.weapons.tripwire.fuseSec + 0.1);
  assert.ok(!b.alive || b.health < b.maxHealth);
});

test('any kind of car sets off a tripwire, grenade or shotgun, whoever is driving', () => {
  const world = field();
  const a = player(world, 1, 1000, 2000), mate = player(world, 2, 1400, 2600), stranger = player(world, 3, 1400, 3000);
  world.areTeammates = (x, y) => [a, mate].includes(x) && [a, mate].includes(y);
  for (const type of Object.keys(config.vehicles.types)) for (const rig of ['grenade', 'shotgun']) for (const driver of [a, mate, stranger]) {
    Object.assign(a, { x: 1000, y: 2000, shotCooldown: 0, wireRig: rig });
    hold(a, 'tripwire');
    a.inventory[2] = { ...makeWeapon(rig), ammo: rig === 'shotgun' ? 2 : 1 };
    click(world, a, 0);
    const t = world.ordnance.traps[0], what = `${type}, ${rig}, driver ${driver.id}`;
    assert.equal(t?.rig, rig, what);
    t.arm = 0;
    a.x = mate.x = stranger.x = 300;
    const c = new Vehicle(9003, type, t.x - 140, t.y, 0);
    world.vehicles.set(c.id, c);
    c.driver = driver; driver.vehicle = c; c.vx = 300;
    world.ordnance.events.length = 0;
    let off = false;
    for (let i = 0; i < 40; i++) { world.step(1 / 30); off ||= !world.ordnance.traps.includes(t) || t.ammo < 2 && rig === 'shotgun'; }
    assert.ok(off, `${what}: goes off`);
    assert.ok(c.health < c.stats.health, `${what}: and the car is hurt`);
    assert.ok(world.ordnance.events.some((e) => e.player === driver && e.kind === 'trap_off' && e.how === 'car'), what);
    c.driver = null; driver.vehicle = null;
    world.vehicles.delete(c.id);
    world.ordnance.traps.length = world.ordnance.grenades.length = 0; world.bullets.clear();
    for (const p of [a, mate, stranger]) p.health = p.maxHealth;
  }
});

test('a tripwire rigged to a shotgun fires along itself each time, till it is empty; R picks which to rig', () => {
  const world = field();
  const a = player(world, 1, 1000, 2000), b = player(world, 2, 1300, 2600);
  hold(a, 'tripwire');
  a.inventory[2] = { ...makeWeapon('shotgun'), ammo: 2 };
  a.inventory[3] = { ...makeWeapon('grenade'), ammo: 1 };
  click(world, a, 0, { fire: false, reload: true });
  assert.equal(a.wireRig, 'shotgun');
  a.shotCooldown = 0;
  click(world, a, 0);
  const t = world.ordnance.traps[0];
  assert.equal(t.rig, 'shotgun');
  assert.equal(t.ammo, 2);
  assert.equal(a.inventory[2], null, 'the shotgun is on the wire');
  assert.equal(a.inventory[3].ammo, 1, 'and the grenade is not');
  Object.assign(a, { x: 300, y: 3000 });
  t.arm = 0;
  for (let i = 0; i < 2; i++) {
    b.health = b.maxHealth;
    Object.assign(b, { x: t.x, y: t.y });
    run(world, 0.4);
    assert.ok(b.health < b.maxHealth, `shot ${i + 1}`);
    Object.assign(b, { x: 1300, y: 2600 });
    run(world, config.weapons.tripwire.cockSec);
  }
  assert.equal(t.ammo, 0);
  b.health = b.maxHealth;
  Object.assign(b, { x: t.x, y: t.y });
  run(world, 0.4);
  assert.equal(b.health, b.maxHealth, 'empty');
});

test('traps go a while after their owner logs off, and stay if they come back in time; nobody is blown up as they spawn', () => {
  const world = field();
  const a = player(world, 1, 1000, 2000);
  hold(a, 'mine');
  click(world, a, 0);
  let online = false;
  world.ordnance.online = () => online;
  const o = world.ordnance;
  for (let i = 0; i < config.ordnance.goneSec - 5; i++) o.step(1, [], []);
  assert.equal(o.traps.length, 1);
  online = true;
  o.step(1, [], []); o.step(1, [], []);
  online = false;
  for (let i = 0; i < 20; i++) o.step(1, [], []);
  assert.equal(o.traps.length, 1, 'the clock started over');
  for (let i = 0; i < config.ordnance.goneSec; i++) o.step(1, [], []);
  assert.equal(o.traps.length, 0, 'gone');
  a.shotCooldown = 0;
  hold(a, 'mine');
  click(world, a, 0);
  const t = o.traps[0];
  t.arm = 0;
  const b = world.spawnPlayer('new');
  Object.assign(b, { x: t.x, y: t.y });
  run(world, 1);
  assert.equal(b.health, b.maxHealth, 'a moment to get your bearings');
  run(world, config.ordnance.spawnSafeSec);
  assert.ok(!b.alive || b.health < b.maxHealth);
});

test('a flamethrower burns whoever is in front of you, not behind or past a wall, empties its tank and takes a can of fuel', () => {
  const world = field();
  const a = player(world, 1, 1000, 2000), front = player(world, 2, 1130, 2000), back = player(world, 3, 870, 2000), side = player(world, 4, 1000, 2130);
  hold(a, 'flamethrower');
  a.applyInput({ seq: ++seq, angle: 0, throttle: 0, aim: 0, fire: true });
  run(world, 0.5);
  assert.ok(front.health < front.maxHealth);
  assert.equal(back.health, back.maxHealth);
  assert.equal(side.health, side.maxHealth);
  assert.equal(a.health, a.maxHealth, 'not himself');
  const [, , flames] = world.ordnance.visible(a.x, a.y, 500, back);
  assert.equal(flames[0][0], a.id, 'everyone sees the jet');
  Object.assign(front, { x: 4000, y: 3000 });
  const s = config.weapons.flamethrower;
  a.health = 1e6;
  run(world, s.magazineSize / s.perSec);
  assert.equal(a.inventory[1].ammo, 0, 'dry');
  assert.equal(world.ordnance.visible(a.x, a.y, 500, a)?.[2]?.length ?? 0, 0);
  a.applyInput({ seq: ++seq, angle: 0, throttle: 0, aim: 0, fire: false, reload: true });
  world.step(1 / 30);
  assert.equal(a.inventory[1].ammo, 0, 'nothing to fill it with');
  a.inventory[2] = { good: 'fuel', qty: 1 };
  a.applyInput({ seq: ++seq, angle: 0, throttle: 0, aim: 0, fire: false, reload: true });
  world.step(1 / 30);
  assert.equal(a.inventory[1].ammo, s.magazineSize, 'full');
  assert.equal(a.inventory[2], null, 'the can is empty');
});

test('seen throwing a grenade: a star, as for a gunshot; seen killing someone with it: murder', () => {
  const world = field();
  const a = player(world, 1, 1000, 2000), b = player(world, 2, 1330, 2000);
  hold(a, 'grenade');
  click(world, a, 0);
  assert.equal(a.wanted, 0, 'nobody saw');
  world.police.witnessed = () => true;
  a.shotCooldown = 0;
  a.nextFireCrime = 0;
  click(world, a, 0);
  assert.equal(a.wanted, config.crime.stars.fire);
  b.health = 1;
  run(world, 1.5); // (till it's rolled to a stop)
  const g = world.ordnance.grenades.at(-1);
  Object.assign(b, { x: g.x + 50, y: g.y });
  run(world, 3);
  assert.ok(!b.alive);
  assert.equal(a.wanted, config.crime.stars.murder);
});

test('the traders down there: a flamethrower for its price in vodka, and nothing that goes bang for an officer', () => {
  const world = new World(config.world, config.player, config.weapons, depthMap('lava'));
  const t = world.underground.layout.traders[0];
  const p = world.spawnPlayer('p', null, { id: 1, name: 'p', bank: 0, guest: false });
  p.account = { id: 1, name: 'p', bank: 0, guest: false };
  Object.assign(p, { x: t.x + 40, y: t.y });
  const cost = config.depths.lava.trades.flamethrower;
  p.inventory = [makeWeapon('knife'), { good: 'vodka', qty: 5 }, { good: 'vodka', qty: cost - 6 }, null, null];
  assert.equal(world.underground.trade(p, 'flamethrower'), 'more_vodka');
  assert.equal(p.inventory[1].qty, 5, 'nothing taken');
  p.inventory[2].qty++;
  assert.deepEqual(world.underground.trade(p, 'flamethrower'), { item: 'flamethrower' });
  assert.ok(p.inventory[1].type === 'flamethrower' && p.inventory[1].illegal && p.inventory[2] === null);
  p.inventory[2] = { good: 'vodka', qty: 5 };
  assert.deepEqual(world.underground.trade(p, 'molotov'), { item: 'molotov' });
  assert.deepEqual(world.underground.trade(p, 'molotov'), { item: 'molotov' });
  assert.equal(p.inventory[3].ammo, 2);
  p.account.cop = true;
  assert.equal(world.underground.trade(p, 'molotov'), 'cop_no_illegal');
});
