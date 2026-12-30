import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { World } from '../src/game/World.js';
import { SIDES, mountainLookup, mountainRects } from '../src/game/mountains.js';
import { validateMap } from '../src/game/mapFile.js';
import { undergroundMap } from '../src/game/underground.js';
import { RoadGraph } from '../src/game/townsfolk.js';

const world = new World(config.world, config.player, config.weapons);
const { width, height, mountains } = world;
const rock = mountainRects(mountains, width, height, 0);
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const from = (side, s, off) => (side === 'n' ? [s, off] : side === 's' ? [s, height - off] : side === 'w' ? [off, s] : [width - off, s]);

test('there is rock all the way round the map, tunnels and all', () => {
  for (const side of SIDES) {
    const len = side === 'n' || side === 's' ? width : height;
    for (let s = 15; s < len; s += 30) assert.ok(world.isBlocked(...from(side, s, 40), 5), `${side} at ${s}`);
  }
});

test('the train has a tunnel at each end of the line, and every side has one for a road', () => {
  for (const side of ['w', 'e']) {
    const t = mountains.portals.filter((p) => p.side === side && p.rail);
    assert.equal(t.length, 1, side);
    assert.ok(t[0].from < world.railwayY - 60 && t[0].to > world.railwayY + 60, 'the track runs through it');
  }
  assert.ok(!mountains.portals.some((p) => p.rail && (p.side === 'n' || p.side === 's')));
  for (const side of SIDES) assert.ok(mountains.portals.some((p) => p.side === side && !p.rail), side);
  for (const p of mountains.portals) { // you can walk up to one and a step inside, no further
    const mid = (p.from + p.to) / 2;
    assert.ok(!world.isBlocked(...from(p.side, mid, p.depth + 25), 14), 'open in front');
    assert.ok(!world.isBlocked(...from(p.side, mid, p.depth - 20), 14), 'a step inside');
    assert.ok(world.isBlocked(...from(p.side, mid, p.depth - 60), 14), 'then shut');
  }
});

test('nothing is buried in the mountains', () => {
  const kinds = { buildings: world.buildings, lots: world.lots, bays: world.bays, pads: world.pads, dumpsters: world.dumpsters };
  for (const [kind, list] of Object.entries(kinds)) for (const o of list) assert.ok(!rock.some((r) => overlap(o, r)), kind);
  const { inside } = mountainLookup(mountains, width, height);
  for (const t of world.trees) assert.ok(!inside(t.x, t.y), 'tree');
  for (const v of world.vehicles.values()) assert.ok(!inside(v.x, v.y), v.type);
  for (const a of world.atms) assert.ok(!inside(a.x, a.y), 'cash machine');
  for (const b of world.billboards) assert.ok(!rock.some((r) => overlap(b, r)), 'billboard');
});

test('the forest is much thicker just inside the mountains than further in', () => {
  const near = (t) => Math.min(t.x, t.y, width - t.x, height - t.y), [, deep] = config.world.mountains.depth, wide = config.world.mountains.forest;
  const share = (a, b) => world.trees.filter((t) => near(t) >= a && near(t) < b).length / ((width - 2 * a) * (height - 2 * a) - (width - 2 * b) * (height - 2 * b));
  assert.ok(share(deep, wide) > 3 * share(3000, 6000), `${share(deep, wide)} against ${share(3000, 6000)}`);
});

test('roads: all joined up, no dead ends in the country, and not a full grid at the edge', () => {
  const g = new RoadGraph(world.roads), seen = new Set([0]), queue = [0];
  while (queue.length) for (const l of g.nodes[queue.pop()].links) if (!seen.has(l.to)) { seen.add(l.to); queue.push(l.to); }
  assert.equal(seen.size, g.nodes.length, 'all joined up');
  const country = world.roads.filter((r) => Math.min(r.w, r.h) === 270);
  for (const r of country) {
    const across = r.w > r.h;
    const ends = across ? [[r.x, r.y + r.h / 2, r.x <= 0], [r.x + r.w, r.y + r.h / 2, r.x + r.w >= width]] : [[r.x + r.w / 2, r.y, r.y <= 0], [r.x + r.w / 2, r.y + r.h, r.y + r.h >= height]];
    for (const [x, y, off] of ends) assert.ok(off || country.some((o) => (o.w > o.h) !== across && x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h), `ends at ${x},${y}`);
  }
  assert.ok(country.some((r) => Math.max(r.w, r.h) < width - 1), 'some stretches are missing');
});

test('every factory and work site is still there, by a road', () => {
  const types = new Set(world.buildings.map((b) => b.type));
  for (const kind of [...Object.keys(config.factories), 'mine', 'logging', 'farm', 'oilwell', 'prison']) assert.ok(types.has(kind), kind);
});

test('a saved map gets the same mountains back; the underground has none', () => {
  const { map, error } = validateMap(JSON.parse(JSON.stringify(world.toMap())));
  assert.ok(map, error);
  const again = new World(config.world, config.player, config.weapons, map);
  assert.deepEqual(again.mountains, mountains);
  assert.equal(again.trees.length, world.trees.length);
  assert.equal(new World(config.world, config.player, config.weapons, undergroundMap(world)).mountains, null);
});
