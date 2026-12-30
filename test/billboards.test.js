import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { World } from '../src/game/World.js';
import { FEED, LEG, POWER, feetOf } from '../src/game/billboards.js';
import { inBox } from '../src/game/placement.js';
import { undergroundMap } from '../src/game/underground.js';
import { waterDistance } from '../src/game/water.js';

const world = new World(config.world, config.player, config.weapons);
const boards = world.billboards, ground = boards.filter((b) => !b.roof), roofs = boards.filter((b) => b.roof);
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('billboards stand in and around the town, of both kinds', () => {
  const town = boards.filter((b) => inBox(world.city, b.x + b.w / 2, b.y + b.h / 2));
  assert.ok(town.length >= 4 && town.length <= config.world.billboards.town, `${town.length} in town`);
  assert.ok(boards.length - town.length >= 10, `${boards.length - town.length} in the country`);
  assert.ok(boards.some((b) => FEED.includes(b.art)) && boards.some((b) => POWER.includes(b.art)));
  assert.ok(boards.every((b) => [...FEED, ...POWER].includes(b.art)));
});

test('those on the ground keep off roads, buildings, parking, cash machines, trees and water', () => {
  const things = [...world.roads, ...world.buildings, ...world.lots, ...world.bays, ...world.pads, ...world.dumpsters, ...world.atms.map((a) => ({ x: a.x - 16, y: a.y - 16, w: 32, h: 32 })), ...world.trees.map((t) => t.trunk)];
  for (const b of ground) {
    const all = { ...b, h: b.h + LEG };
    assert.ok(!things.some((o) => overlap(all, o)), 'nothing under it');
    for (const [x, y] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + all.h], [b.x + b.w, b.y + all.h]]) assert.ok(waterDistance(world.water, x, y).d > 0, 'dry');
  }
});

test('those on roofs fit their roof', () => {
  for (const r of roofs) {
    const b = world.buildings.find((o) => o.id === r.roof);
    assert.ok(r.x >= b.x && r.y >= b.y && r.x + r.w <= b.x + b.w && r.y + r.h <= b.y + b.h);
  }
});

test('you bump into the posts, but can walk behind the panel', () => {
  for (const b of ground) {
    for (const f of feetOf(b)) assert.ok(world.isBlocked(f.x + f.w / 2, f.y + f.h / 2, 5));
    assert.ok(!world.isBlocked(b.x + b.w / 2, b.y + b.h / 2, 20));
  }
  for (const b of roofs) assert.deepEqual(feetOf(b), []);
});

test('a saved map gets the same billboards back', () => {
  const again = new World(config.world, config.player, config.weapons, JSON.parse(JSON.stringify(world.toMap())));
  assert.deepEqual(again.billboards, boards);
});

test('there are none underground', () => {
  const under = new World(config.world, config.player, config.weapons, undergroundMap({ width: world.width, height: world.height, buildings: [], trapdoorOf: () => null }));
  assert.deepEqual(under.billboards, []);
});
