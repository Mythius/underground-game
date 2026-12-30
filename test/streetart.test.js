import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { Vehicle } from '../src/game/vehicles.js';
import { World, createWorld } from '../src/game/World.js';
import { undergroundMap } from '../src/game/underground.js';
import { decodeClientMessage } from '../src/net/protocol.js';

const person = (world, id, name = `p${id}`) => {
  const account = { id, name, bank: 0, guest: false };
  if (!world.underground) world.homes.assign(account);
  const p = world.spawnPlayer(name, null, account);
  p.account = account;
  p.inventory = [{ good: 'paint', qty: 2 }, { good: 'poster', qty: 5 }, null, null, null];
  p.selected = 0;
  return p;
};
const open = (world, p) => { // somewhere with nothing within reach
  for (const clear of [400, 300, 230]) {
    for (let y = 600; y < world.height - 600; y += 90) for (let x = 600; x < world.width - 600; x += 90) {
      if (!world.isSwimming(x, y) && !world.wallsNear(x, y, clear).length) return Object.assign(p, { x, y });
    }
  }
  throw new Error('no open ground');
};

const onStreet = (world, p) => { // on a town street, nothing in the way
  for (const r of world.roads.filter((o) => o.w > o.h)) for (let t = 0.05; t < 0.95; t += 0.005) {
    const x = r.x + r.w * t, y = r.y + r.h / 2;
    if (Math.abs(x - world.width / 2) < 3500 && Math.abs(y - world.height / 2) < 3500 && !world.wallsNear(x, y, 40).length && world.lineOfSight(x, y, x + 125, y) && world.lineOfSight(x, y, x - 125, y)) return Object.assign(p, { x, y });
  }
  throw new Error('no clear street');
};

test('a can of paint draws where you point, runs out, and only as fast and as far as a hand goes', () => {
  const world = createWorld(config.world, config.player, config.weapons), art = world.streetArt, p = onStreet(world, person(world, 1));
  const line = (dx, now) => art.spray(p, { c: 1, w: 1, pts: [p.x + dx, p.y, p.x + dx + 100, p.y] }, now);
  assert.equal(line(20, 0), null);
  assert.equal(art.strokes.size, 1);
  assert.equal(line(400, 1000), 'too_far');
  let now = 2000;
  while (line(20, now) === null) { if (art.strokes.size > 40) break; }
  assert.ok(art.strokes.size < 30, 'too fast for a hand');
  while (p.inventory[0]?.qty === 2) { now += 1000; assert.equal(line(0, now), null); }
  assert.equal(p.inventory[0].qty, 1, 'one can empty');
  p.selected = 1;
  assert.equal(line(0, now + 5000), 'no_paint');
});

test('paint does not go through walls, and there is only so much of it: your oldest goes first', () => {
  const world = createWorld(config.world, config.player, config.weapons), art = world.streetArt, p = person(world, 1), q = person(world, 2);
  let wall = null;
  for (const b of world.buildings.filter((o) => config.factories[o.type])) for (const o of b.walls) { // inside a factory, by its far wall, with nothing in between
    const x = o.x + o.w / 2, y = o.y - 40;
    if (!wall && o.w > 80 && Math.abs(o.y + o.h - b.y - b.h) < 2 && !world.isBlocked(x, y, 10) && world.lineOfSight(x, y, x, o.y - 5)) { wall = o; Object.assign(p, { x, y }); }
  }
  assert.ok(wall, 'a factory wall');
  assert.equal(art.spray(p, { c: 0, w: 0, pts: [p.x, wall.y + 2] }, 0), null, 'on the wall');
  assert.notEqual(art.spray(p, { c: 0, w: 0, pts: [p.x, wall.y + wall.h + 60] }, 1000), null, 'not through it');
  onStreet(world, p); onStreet(world, q);
  assert.equal(art.spray(q, { c: 2, w: 0, pts: [q.x, q.y] }, 0), null);
  for (let i = 1; i < 700; i++) { p.inventory[0].qty = 2; assert.equal(art.spray(p, { c: 0, w: 0, pts: [p.x, p.y, p.x + 100, p.y] }, i * 1000), null); }
  const mine = [...art.strokes.values()].filter((s) => s.by.id === 1);
  assert.ok(mine.reduce((n, s) => n + s.len, 0) <= config.streetArt.perPlayer);
  assert.ok([...art.strokes.values()].some((s) => s.by.id === 2), "someone else's stays");
  assert.equal(art.nearest(q.x, q.y).by.name, 'p2');
  assert.ok(art.wipe((s) => s.by.id === 1) > 0);
  assert.equal(art.strokes.size, 1);
});

test('paint only sticks to roads, sidewalks, the factory you are in and the roofs of cars', () => {
  const world = createWorld(config.world, config.player, config.weapons), art = world.streetArt, p = person(world, 1);
  let now = 0;
  const dot = (x, y, from = [x, y]) => { Object.assign(p, { x: from[0], y: from[1] }); return art.spray(p, { c: 0, w: 0, pts: [Math.round(x), Math.round(y)] }, now += 2000); };
  onStreet(world, p);
  assert.equal(dot(p.x, p.y), null, 'a street');
  const free = (x, y) => !world.wallsNear(x, y, 60).length && !world.buildings.some((b) => x > b.x - 5 && x < b.x + b.w + 5 && y > b.y - 5 && y < b.y + b.h + 5) && !world.roads.some((o) => x > o.x - 5 && x < o.x + o.w + 5 && y > o.y - 5 && y < o.y + o.h + 5);
  const town = (x, y) => x > world.city.x + 50 && x < world.city.x + world.city.w - 50 && y > world.city.y + 50 && y < world.city.y + world.city.h - 50;
  let side = null, grass = null;
  for (const r of world.roads) for (let t = 0.02; t < 0.98 && !(side && grass); t += 0.005) {
    const at = (off) => (r.w > r.h ? [r.x + r.w * t, r.y - off] : [r.x - off, r.y + r.h * t]);
    if (!side && town(...at(20)) && free(...at(20))) side = at(20);
    if (!grass && !town(...at(60)) && free(...at(60)) && !world.roads.some((o) => Math.abs(at(60)[0] - o.x) < 45 || Math.abs(at(60)[1] - o.y) < 45)) grass = at(60);
  }
  assert.equal(dot(...side), null, 'a sidewalk');
  assert.equal(dot(...grass), 'paint_wont_stick', 'grass');
  const house = world.buildings.find((b) => b.type === 'house'), mill = world.buildings.find((b) => config.factories[b.type]), store = world.buildings.find((b) => b.type === 'warehouse');
  assert.equal(dot(house.x + house.w / 2, house.y + house.h / 2), 'paint_wont_stick', 'a house');
  assert.equal(dot(mill.x + mill.w / 2, mill.y + mill.h / 2), null, 'inside a factory');
  if (store) assert.equal(dot(store.x + store.w / 2, store.y + store.h / 2), null, 'or a warehouse');
  assert.notEqual(dot(mill.x + 3, mill.y + mill.h / 2, [mill.x - 40, mill.y + mill.h / 2]), null, 'not its outside');
  // Off the edge halfway: none of it.
  const wall = mill.walls.filter((w) => w.w > 150).sort((u, v) => u.y - v.y)[0];
  Object.assign(p, { x: wall.x + wall.w / 2, y: mill.y + 60 });
  assert.equal(art.spray(p, { c: 0, w: 0, pts: [p.x, p.y, p.x, mill.y - 30] }, now += 2000), 'paint_wont_stick', 'out through the wall');
  onStreet(world, p);

  // A car's roof: it rides along, comes back from the garage with it, and a repaint covers it.
  for (const type of Object.keys(config.vehicles.types)) {
    const v = new Vehicle(world.nextEntityId++, type, p.x + 70, p.y, 1);
    world.vehicles.set(v.id, v);
    const roof = v.stats.roof[0], x = ((roof[0] + roof[1]) / 2) * v.stats.length;
    assert.equal(art.spray(p, { c: 1, w: 0, pts: [x - 3, 0, x + 3, 2], car: v.id }, now += 2000), null, `the roof of a ${type}`);
    assert.equal(art.spray(p, { c: 1, w: 0, pts: [v.stats.length / 2 - 2, 0], car: v.id }, now += 2000), 'paint_wont_stick', `not the bonnet of a ${type}`);
    const s = [...art.strokes.values()].at(-1), [[ax, ay]] = art.whereIs(s);
    assert.equal(s.cell, `v${v.id}`);
    assert.ok(Math.hypot(ax - v.x, ay - v.y) < v.stats.length / 2);
    v.x += 500;
    assert.ok(Math.abs(art.whereIs(s)[0][0] - ax - 500) < 1e-6, 'it goes with the car');
    assert.ok(art.cellsRound(p.x, p.y).includes(s.cell));
    assert.equal(art.spray(p, { c: 1, w: 0, pts: [x, 0], car: v.id }, now += 2000), 'too_far');
    world.vehicles.delete(v.id);
    art.sweep();
    assert.ok(!art.strokes.has(s.id), 'gone with the car');
  }
  const mine = new Vehicle(world.nextEntityId++, 'sedan', p.x + 70, p.y, 0);
  mine.carId = 77;
  world.vehicles.set(mine.id, mine);
  assert.equal(art.spray(p, { c: 1, w: 0, pts: [-5, 0], car: mine.id }, now += 2000), null);
  art.sweep();
  world.vehicles.delete(mine.id); // into the garage
  art.sweep();
  const again = new Vehicle(world.nextEntityId++, 'sedan', p.x + 70, p.y, 0);
  again.carId = 77;
  world.vehicles.set(again.id, again);
  art.carBack(again);
  assert.equal(art.cells.get(`v${again.id}`)?.size, 1, 'still on it');
  art.cleanCar(77);
  assert.ok(!art.cells.has(`v${again.id}`), 'a repaint covers it');
});

test('paint fades away over two years: all the seasons, twice', () => {
  const world = createWorld(config.world, config.player, config.weapons), art = world.streetArt, p = onStreet(world, person(world, 1));
  const year = config.environment.seasons.length * config.environment.seasonSec;
  world.gameTime = 500;
  assert.equal(art.spray(p, { c: 0, w: 0, pts: [p.x, p.y] }, 0), null);
  const car = new Vehicle(world.nextEntityId++, 'sedan', p.x + 70, p.y, 0);
  world.vehicles.set(car.id, car);
  assert.equal(art.spray(p, { c: 0, w: 0, pts: [-5, 0], car: car.id }, 2000), null);
  assert.equal(art.view([...art.strokes.values()][0])[4], 500, 'clients are told when');
  world.gameTime = 500 + year;
  art.sweep();
  assert.equal(art.spray(p, { c: 1, w: 0, pts: [p.x, p.y] }, 4000), null);
  world.gameTime = 495 + year * 2;
  art.sweep();
  assert.equal(art.strokes.size, 3, 'nearly two years on');
  art.removed.length = 0;
  world.gameTime = 501 + year * 2;
  art.sweep();
  assert.deepEqual([...art.strokes.values()].map((s) => s.c), [1], 'the two year old paint is gone, not the newer');
  assert.equal(art.removed.length, 2, 'and clients hear of it');
});

test('seen spraying: a small fine and nothing more, not every moment, and none if nobody sees', () => {
  const world = createWorld(config.world, config.player, config.weapons), art = world.streetArt, police = world.police, p = onStreet(world, person(world, 1)), fine = config.streetArt.fine;
  let seen = false;
  police.witnessed = () => seen;
  const spray = (now) => assert.equal(art.spray(p, { c: 0, w: 0, pts: [p.x, p.y] }, now), null), fined = () => police.events.filter((e) => e.kind === 'paint_fined').map((e) => e.amount);
  p.cash = 20; p.account.bank = 500;
  spray(0);
  assert.deepEqual(fined(), [], 'nobody about');
  seen = true;
  spray(2000);
  assert.deepEqual(fined(), [fine]);
  assert.deepEqual([p.cash, p.account.bank], [0, 520 - fine], 'cash first, then the bank');
  spray(6000);
  assert.equal(fined().length, 1, 'not again so soon');
  spray(2100 + config.streetArt.fineEverySec * 1000);
  assert.equal(fined().length, 2);
  p.account.bank = 3;
  spray(4200 + config.streetArt.fineEverySec * 2000);
  assert.deepEqual([fined().at(-1), p.account.bank], [3, 0], 'no more than they have');
  assert.ok(!p.wanted && !police.events.some((e) => e.kind === 'crime'), 'and no stars');
});

test('a poster hangs on a wall outdoors or underground, anyone can tear it down, and nobody has more than their share up', () => {
  const town = { width: 27000, height: 27000, buildings: [], trapdoorOf: () => null };
  for (const world of [createWorld(config.world, config.player, config.weapons), new World(config.world, config.player, config.weapons, undergroundMap(town))]) {
    const f = world.furnishings, p = person(world, 1), q = person(world, 2);
    if (!world.underground) open(world, p);
    p.selected = 1;
    if (!world.underground) assert.equal(f.place(p, 0, { x: p.x + 50, y: p.y, rot: 0 }, 3), 'no_wall');
    let up = 0;
    const spots = world.underground
      ? world.underground.layout.decor.filter((d) => d.k === 'bones' || d.k === 'lantern').map((d) => ({ x: d.x, y: d.y }))
      : world.buildings.filter((b) => !world.homes.isHomeType(b.type)).map((b) => ({ x: b.x + b.w / 2, y: b.y - 60 }));
    for (const s of spots) {
      Object.assign(p, s);
      p.inventory[1] = { good: 'poster', qty: 5 };
      for (let a = 0; a < 6.28; a += 0.8) if (!f.place(p, a, { x: s.x + Math.cos(a) * 100, y: s.y + Math.sin(a) * 100, rot: 0 }, 3)) { up++; break; }
      if (up > 15) break;
    }
    assert.ok(up > 12, `hung ${up}`);
    const mine = [...f.items.values()].filter((it) => it.kind === 'poster');
    assert.equal(mine.length, config.streetArt.posters, 'the oldest come down');
    const one = mine[0];
    assert.equal(one.art, 3);
    assert.equal(f.list().find((r) => r[0] === one.id)[9], 3, 'clients are told which design');
    Object.assign(q, { x: one.x + one.w / 2, y: one.y + one.h / 2 });
    assert.equal(f.pickUp(q, one.id), null);
    assert.ok(!f.items.has(one.id));
    assert.equal(q.inventory[1].qty, 5, 'torn, not taken');
  }
});

test('posters in your own home are saved with its furniture, design and all, and take up no floor', () => {
  const world = createWorld(config.world, config.player, config.weapons), f = world.furnishings, p = person(world, 1);
  const home = world.homes.homeOf(p.account);
  assert.ok(home, 'a starter home');
  f.restoreHome(p.account, undefined);
  Object.assign(p, { x: home.x + home.w / 2, y: home.y + home.h / 2 });
  p.selected = 1;
  let error = 'x';
  for (let a = 0; a < 6.28 && error; a += 0.3) error = f.place(p, a, null, 7);
  for (let r = 20; r < 200 && error; r += 15) for (let a = 0; a < 6.28 && error; a += 0.3) error = f.place(p, a, { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, rot: 0 }, 7);
  assert.equal(error, null);
  const up = [...f.items.values()].find((it) => it.kind === 'poster');
  assert.equal(up.building, home.id);
  const saved = JSON.parse(JSON.stringify(f.saveHome(p.account)));
  assert.equal(saved.find((s) => s.kind === 'poster').art, 7);
  f.unloadHome(p.account);
  assert.ok(![...f.items.values()].some((it) => it.kind === 'poster'));
  f.restoreHome(p.account, saved);
  const back = [...f.items.values()].find((it) => it.kind === 'poster');
  assert.deepEqual([back.x, back.y, back.art, back.rot], [up.x, up.y, 7, up.rot], 'just where it was');
});

test('paint and poster messages are checked', () => {
  const msg = (m) => decodeClientMessage(JSON.stringify(m));
  assert.ok(msg({ t: 'paint', c: 0, w: 2, pts: [1, 2, 3, 4] }));
  for (const bad of [{ c: 99 }, { w: 3 }, { pts: [] }, { pts: [1] }, { pts: ['a', 2] }, { pts: Array(60).fill(1) }]) assert.ok(!msg({ t: 'paint', c: 0, w: 0, pts: [1, 2], ...bad })?.t, JSON.stringify(bad));
});
