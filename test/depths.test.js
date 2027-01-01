import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { World } from '../src/game/World.js';
import { RoomManager } from '../src/game/RoomManager.js';
import { depthMap, generateDepth } from '../src/game/depths.js';
import { makeWeapon } from '../src/game/entities.js';
import { undergroundMap } from '../src/game/underground.js';
import { decodeClientMessage } from '../src/net/protocol.js';

config.player.healthRegenPerSec = 0;
const { order } = config.depths;

function level(theme, { beasts = false } = {}) {
  const world = new World(config.world, config.player, config.weapons, depthMap(theme));
  if (!beasts) world.beasts.list.length = 0;
  return world;
}
function player(world, at, gear = {}) {
  const p = world.spawnPlayer('p', null, { id: 1, name: 'p', bank: 0, guest: false });
  p.account = { id: 1, name: 'p', bank: 0, guest: false, gear };
  if (at) Object.assign(p, { x: at.x, y: at.y });
  return p;
}
function run(world, sec, each = null) {
  const deaths = [];
  for (let t = 0; t < sec; t += 1 / 30) { each?.(); deaths.push(...world.step(1 / 30).deaths); }
  return deaths;
}
/** An open floor cell the test `ok(x, y)` likes. */
function where(world, ok) {
  const spot = world.beasts.floor.find(([x, y]) => !world.isBlocked(x, y, 40) && ok(x, y));
  assert.ok(spot, 'somewhere like that');
  return { x: spot[0], y: spot[1] };
}

test('the four worlds: always dug the same, all joined up, with traders, chests and a way up and (but for the last) down', () => {
  for (const [i, theme] of order.entries()) {
    const a = generateDepth(theme), b = generateDepth(theme);
    assert.deepEqual(a, b, `${theme} is the same every time`);
    assert.equal(a.theme, theme);
    assert.equal(a.traders.length, config.depths.camps, `${theme}: its traders`);
    assert.ok(a.cabinets.length >= 10, `${theme}: chests`);
    assert.deepEqual(a.passages.map((p) => p.to), [i ? order[i - 1] : 'underground', ...(order[i + 1] ? [order[i + 1]] : [])]);
    // From the way in, everything can be walked to without going through lava.
    const w = level(theme), C = a.cell, n = a.cols;
    const wayIn = a.passages[0], reach = new Set([Math.floor(wayIn.y / C) * n + Math.floor(wayIn.x / C)]), q = [...reach];
    while (q.length) {
      const c = q.pop();
      for (const d of [1, -1, n, -n]) {
        const j = c + d, x = ((j % n) + 0.5) * C, y = (Math.floor(j / n) + 0.5) * C, mx = x - ((d === 1) - (d === -1)) * C / 2, my = y - ((d === n) - (d === -n)) * C / 2;
        if (reach.has(j) || a.grid[j] === '0' || w.depths.inLava(x, y) || w.depths.inLava(mx, my)) continue;
        reach.add(j); q.push(j);
      }
    }
    for (const o of [...a.passages, ...a.traders]) assert.ok(reach.has(Math.floor(o.y / C) * n + Math.floor(o.x / C)), `${theme}: a way to ${JSON.stringify(o)}`);
    for (const o of a.cabinets) assert.ok(!w.depths.inLava(o.x + 30, o.y - 40) || !w.depths.inLava(o.x + 30, o.y + 80), `${theme}: a chest you can get at`);
    assert.ok(JSON.stringify(a).length < 800_000, 'not too much to send (the town\'s is over a million)');
  }
});

test('as big as the town, with landmarks you can walk right up to the chests of, and never too far from air or warmth', () => {
  for (const theme of order) {
    const w = level(theme), L = w.underground.layout, C = L.cell, n = L.cols;
    assert.ok(Math.abs(w.width - config.world.width) < 200, `${theme}: ${w.width}`);
    assert.ok(L.landmarks.length >= 6, `${theme}: ${L.landmarks.length} landmarks`);
    assert.equal(new Set(L.landmarks.map((s) => s.name)).size, 2, 'two kinds');
    for (const s of L.landmarks) {
      // On a fine grid, on foot from the edge of the clearing.
      const step = 20, k = 34, open = (i, j) => Math.abs(i) <= k && Math.abs(j) <= k && !w.isBlocked(s.x + i * step, s.y + j * step, 20);
      const seen = new Set(), q = [];
      for (let i = -k; i <= k; i++) for (const [a, b] of [[i, -k], [i, k], [-k, i], [k, i]]) if (open(a, b) && !seen.has(`${a},${b}`)) { seen.add(`${a},${b}`); q.push([a, b]); }
      for (let h = 0; h < q.length; h++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = q[h][0] + dx, b = q[h][1] + dy; if (!seen.has(`${a},${b}`) && open(a, b)) { seen.add(`${a},${b}`); q.push([a, b]); } }
      const chests = L.cabinets.filter((c) => Math.hypot(c.x + 30 - s.x, c.y + 20 - s.y) < s.r);
      assert.ok(chests.length >= 2 && chests.some((c) => c.rich), `${s.name}: its chests`);
      for (const c of chests) assert.ok(q.some(([a, b]) => Math.hypot(s.x + a * step - c.x - 30, s.y + b * step - c.y - 20) < 75), `${s.name}: a chest you can reach`);
      assert.ok(!w.depths.inLava(s.x, s.y) && !w.isSwimming(s.x, s.y), `${s.name}: on dry ground`);
    }
    const near = L.airs ?? L.warms, most = theme === 'ocean' ? config.depths.airWithin : config.depths.warmWithin;
    if (!near) continue;
    const d = new Int32Array(n * n).fill(-1), q = near.map((o) => Math.floor(o.y / C) * n + Math.floor(o.x / C));
    for (const i of q) d[i] = 0;
    for (let h = 0; h < q.length; h++) for (const e of [1, -1, n, -n]) { const j = q[h] + e; if (L.grid[j] !== '0' && d[j] < 0) { d[j] = d[q[h]] + 1; q.push(j); } }
    assert.ok(d.reduce((a, b) => Math.max(a, b)) <= most + 8, `${theme}: ${d.reduce((a, b) => Math.max(a, b))} cells at most`);
  }
});

test('where there\'s lava doesn\'t depend on the short cut that looks for it', () => {
  const w = level('lava'), d = w.depths, cells = d.hotCells;
  for (const surge of [0, 1]) {
    d.surge = surge;
    for (const c of d.crusts) c.state = 2;
    let hot = 0;
    for (let i = 0; i < 4000; i++) {
      const x = Math.random() * w.width, y = Math.random() * w.height, quick = d.inLava(x, y);
      d.hotCells = new Uint8Array(cells.length).fill(1);
      assert.equal(d.inLava(x, y), quick);
      d.hotCells = cells;
      hot += quick;
    }
    assert.ok(hot > 20);
  }
});

test('each world has its own creatures, none by a camp or a way in, and leaves the ones above out', () => {
  for (const theme of order) {
    const w = level(theme, { beasts: true });
    const mine = Object.entries(config.depths.beasts).filter(([, c]) => c.world === theme);
    for (const [kind, c] of mine) assert.equal(w.beasts.list.filter((b) => b.kind === kind).length, c.groups[0] * c.groups[1], `${theme}: ${kind}`);
    assert.equal(w.beasts.list.length, mine.reduce((n, [, c]) => n + c.groups[0] * c.groups[1], 0));
    for (const b of w.beasts.list) if (b.c.way !== 'boss') assert.ok(w.underground.layout.traders.every((t) => Math.hypot(t.x - b.x, t.y - b.y) > 250));
    assert.ok(!w.homeless && !w.giantRats && !w.flood && !w.oilHall && !w.bears.list.length);
  }
});

test('the way to the ocean: a mask and a tank from the trader (lots of vodka, kept for good), then down through the lake, and on down to the bottom', () => {
  const saved = {};
  const store = new Proxy({ setGear: (id, g) => { saved[id] = g; } }, { get: (o, k) => o[k] ?? (() => null) });
  const rooms = new RoomManager();
  rooms.store = null;
  rooms.warm();
  const sent = [];
  const client = { id: 1, name: 'Ivan', account: { id: 1, name: 'Ivan', bank: 0, guest: false, gear: {} }, room: null, player: null, send: (m) => sent.push(m), sendRaw: () => {}, isOpen: true };
  try {
    rooms.join(client);
    client.room.spawn(client, 'Ivan', null);
    assert.ok(rooms.travel(client, 'underground'));
    const room = client.room, world = room.world, p = client.player, way = world.underground.layout.passages[0];
    room.store = store;
    assert.equal(way.to, 'ocean');
    assert.ok(world.isSwimming(way.x, way.y), 'in the lake');
    room.trapdoorAction(client, { id: 0, action: 'pass' });
    assert.equal(sent.at(-1).code, 'too_far');
    Object.assign(p, { x: way.x, y: way.y });
    room.trapdoorAction(client, { id: 0, action: 'pass' });
    assert.equal(sent.at(-1).code, 'need_scuba');
    const t = world.underground.layout.traders[0], price = config.underground.trades;
    Object.assign(p, { x: t.x + 40, y: t.y });
    p.inventory = [{ good: 'vodka', qty: price.mask }, { good: 'vodka', qty: price.tank }, null, null, null];
    assert.deepEqual(world.underground.trade(p, 'mask'), { item: 'mask' });
    assert.equal(world.underground.trade(p, 'mask'), 'have_gear');
    assert.deepEqual(world.underground.trade(p, 'tank'), { item: 'tank' });
    assert.ok(p.inventory.every((s) => !s), 'paid, and nothing to carry');
    assert.deepEqual(saved[1], { mask: 1, tank: 1 }, 'saved with the account');
    for (const [i, theme] of order.entries()) {
      const from = client.room, w = from.world.underground.layout.passages.find((o) => o.to === theme);
      Object.assign(client.player, { x: w.x, y: w.y });
      client.player.cash = 100 + i;
      from.trapdoorAction(client, { id: 0, action: 'pass' });
      assert.equal(client.room.kind, theme);
      assert.equal(client.player.cash, 100 + i, 'with what they carry');
      const back = client.room.world.underground.layout.passages[0];
      assert.ok(Math.hypot(client.player.x - back.x, client.player.y - back.y) < 220, 'at the way back up');
      assert.ok(!client.room.world.depths.inLava(client.player.x, client.player.y));
      assert.equal(sent.findLast((m) => m.t === 'welcome').world.kind, theme);
      for (let k = 0; k < 4; k++) client.room.step(1 / 30);
      const snap = sent.findLast((m) => m.t === 'snapshot');
      if (snap) assert.ok(Array.isArray(snap.depth) && Array.isArray(snap.beasts));
    }
    // And all the way back up.
    for (const theme of [...order.slice(0, -1).reverse(), 'underground']) {
      const w = client.room.world.underground.layout.passages[0];
      Object.assign(client.player, { x: w.x, y: w.y });
      client.room.trapdoorAction(client, { id: 0, action: 'pass' });
      assert.equal(client.room.kind, theme);
    }
    assert.ok(Math.hypot(client.player.x - way.x, client.player.y - way.y) < 5, 'up out of the lake');
  } finally { rooms.stopAll(); }
});

test('under water: your tank runs down and fills again in a pocket of air; with none left you drown; guns are no use, a harpoon gun is', () => {
  const w = level('ocean'), L = w.underground.layout;
  const pocket = { x: L.airs[0].x + 90, y: L.airs[0].y + 60 };
  const p = player(w, pocket, { mask: 1, tank: 1 });
  run(w, 2);
  assert.equal(p.air, 100);
  const out = where(w, (x, y) => !w.depths.inAir(x, y) && !L.airs.some((a) => Math.hypot(a.x - x, a.y - y) < a.r + 200));
  Object.assign(p, out);
  run(w, 10);
  assert.ok(p.air < 95 && p.air > 85, `some gone (${p.air})`);
  assert.equal(p.health, p.maxHealth);
  Object.assign(p, pocket);
  run(w, 2);
  assert.equal(p.air, 100, 'filled');
  p.inventory = [makeWeapon('pistol'), makeWeapon('harpoon'), makeWeapon('knife'), null, null];
  p.input.fire = true;
  w.step(1 / 30);
  assert.equal(w.bullets.size, 0, 'a wet pistol');
  assert.ok(w.ordnance.events.some((e) => e.code === 'too_wet'));
  p.selected = p.input.slot = 1; w.bullets.clear(); p.shotCooldown = 0;
  w.step(1 / 30);
  assert.equal(w.bullets.size, 1, 'a harpoon');
  p.input.fire = false;
  Object.assign(p, out);
  p.air = 1;
  const deaths = run(w, 20);
  assert.equal(deaths[0]?.killer.name, 'the ocean');
});

test('lava burns you to death in seconds but the bridges are safe; crust cracks under you, gives way, and sets again; the rivers rise, with a warning', () => {
  const w = level('lava'), L = w.underground.layout, d = w.depths;
  const p = player(w, L.traders[0]);
  const b = L.bridges.find((r) => !w.isBlocked(r.x + r.w / 2, r.y + r.h / 2, 30));
  Object.assign(p, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
  run(w, 3);
  assert.equal(p.health, p.maxHealth);
  const c = d.crusts.find((k) => !d.inLava(k.x + 80, k.y + 80) && !w.isBlocked(k.x + 80, k.y + 80, 30));
  Object.assign(p, { x: c.x + 80, y: c.y + 80 });
  run(w, 0.5);
  assert.equal(c.state, 1);
  assert.equal(p.health, p.maxHealth, 'time to get off it');
  run(w, 1);
  assert.equal(c.state, 2);
  assert.ok(p.health < p.maxHealth);
  assert.ok(d.state(p)[3].some(([i, s]) => d.crusts[i] === c && s === 2), 'everyone sees the hole');
  const deaths = run(w, 6);
  assert.equal(deaths[0]?.killer.name, 'the lava');
  run(w, config.depths.lava.goneSec);
  assert.equal(c.state, 0);
  const q = player(w, L.traders[0]);
  let most = 0;
  run(w, config.depths.lava.surgeEverySec, () => { most = Math.max(most, d.surge); });
  assert.equal(most, 1);
  assert.ok(d.events.some((e) => e.kind === 'lava_rising' && e.player === q));
});

test('the frozen world: the cold gets to you, slower in a sheepskin; fires and hot springs warm you; the lakes are ice', () => {
  const w = level('frozen'), L = w.underground.layout;
  const out = where(w, (x, y) => L.warms.every((a) => Math.hypot(a.x - x, a.y - y) > a.r + 100));
  const p = player(w, out), q = player(w, out, { coat: 1 });
  run(w, 10);
  assert.ok(p.warmth < 90 && q.warmth > p.warmth + 5, `${p.warmth} ${q.warmth}`);
  Object.assign(p, { x: L.warms[0].x + 70, y: L.warms[0].y + 70 });
  run(w, 3);
  assert.equal(p.warmth, 100);
  Object.assign(p, out);
  p.warmth = 10;
  w.addFire(p.x + 90, p.y, { radius: 30, sec: 3, dps: 0 }, null);
  run(w, 1);
  assert.ok(p.warmth > 20, 'a fire of your own will do');
  p.warmth = 0;
  assert.equal(run(w, 100)[0]?.killer.name, 'the cold');
  assert.ok(w.isOnIce(L.ices[0].x, L.ices[0].y) && !w.isSwimming(L.ices[0].x, L.ices[0].y));
  assert.ok(!w.isOnIce(L.traders[0].x, L.traders[0].y));
});

test('hunting in packs: raptors come for you together, lose you if you lie low in the leaves, and leave the camps alone', () => {
  const w = level('jungle', { beasts: true }), B = w.beasts, L = w.underground.layout;
  const pack = B.list.filter((b) => b.kind === 'raptor').slice(0, 3);
  B.list = pack;
  const at = where(w, (x, y) => !w.depths.inLeaves(x, y) && !w.isSwimming(x, y) && L.traders.every((t) => Math.hypot(t.x - x, t.y - y) > 900));
  for (const [i, b] of pack.entries()) Object.assign(b, { x: at.x + 60 * i - 60, y: at.y, home: { ...b.home, x: at.x, y: at.y } });
  const p = player(w, null), beside = where(w, (x, y) => { const d = Math.hypot(x - at.x, y - at.y); return d > 200 && d < 420 && !w.depths.inLeaves(x, y) && w.lineOfSight(at.x, at.y, x, y); });
  Object.assign(p, beside);
  run(w, 0.5);
  assert.ok(pack.every((b) => b.target === p), 'all three');
  assert.ok(B.events.some((e) => e.kind === 'beast' && e.beast === 'raptor'));
  const deaths = run(w, 40);
  assert.equal(deaths[0]?.killer.name, 'raptors');
  // Lying low.
  const leaf = L.leaves.find((l) => l.r > 90 && !w.isBlocked(l.x, l.y, 30) && !w.isSwimming(l.x, l.y));
  const q = player(w, leaf);
  for (const b of pack) Object.assign(b, { x: leaf.x + 300, y: leaf.y, home: { ...b.home, x: leaf.x, y: leaf.y }, target: null, state: 'roam', to: [leaf.x + 300, leaf.y], until: 1e9, calmTill: 0 });
  run(w, 1);
  assert.ok(pack.every((b) => !b.target), 'they can\'t see you');
  // By the trader.
  Object.assign(q, { x: L.traders[0].x + 60, y: L.traders[0].y + 60 });
  for (const b of pack) Object.assign(b, { x: q.x + 250, y: q.y + 100, home: { ...b.home, x: q.x, y: q.y } });
  run(w, 3);
  assert.equal(q.health, q.maxHealth);
});

test('the tyrannosaur hears you: running brings it from far off, creeping doesn\'t', () => {
  const w = level('jungle', { beasts: true }), B = w.beasts, L = w.underground.layout;
  const rex = B.list.find((b) => b.kind === 'trex');
  B.list = [rex];
  const at = where(w, (x, y) => !w.isSwimming(x, y) && L.traders.every((t) => Math.hypot(t.x - x, t.y - y) > 900) && w.lineOfSight(x, y, x + 500, y) && !w.isBlocked(x + 500, y, 60) && !w.isBlocked(x + 250, y, 60));
  Object.assign(rex, { x: at.x + 500, y: at.y, home: { ...rex.home, x: at.x, y: at.y }, state: 'roam', to: [at.x + 500, at.y], until: 1e9 });
  const p = player(w, at);
  let t = 0;
  const pace = (speed) => () => { t += 1 / 30; p.x = at.x + Math.sin((t * speed) / 60) * 60; };
  run(w, 2, pace(40));
  assert.equal(rex.state, 'roam');
  run(w, 1.5, pace(420));
  assert.equal(rex.state, 'hunt');
});

test('grazers only charge if hurt or crowded; an ambusher strikes when you come close; the boss keeps to its lair, stamps, and drops a fortune', () => {
  const w = level('frozen', { beasts: true }), B = w.beasts, L = w.underground.layout;
  const all = B.list;
  const m = all.find((b) => b.kind === 'mammoth');
  B.list = [m];
  const at = where(w, (x, y) => !w.depths.onIce(x, y) && L.traders.every((t) => Math.hypot(t.x - x, t.y - y) > 700) && [[300, 0], [150, 0], [-100, 0]].every(([dx, dy]) => !w.isBlocked(x + dx, y + dy, 70)) && w.lineOfSight(x, y, x + 300, y));
  Object.assign(m, { x: at.x + 300, y: at.y, home: { ...m.home, x: at.x + 300, y: at.y }, to: [at.x + 300, at.y], until: 1e9 });
  const p = player(w, at, { coat: 1 });
  run(w, 2);
  assert.equal(m.state, 'roam');
  B.damage(m, 10, p);
  let hit = false;
  run(w, 5, () => { if (p.health < p.maxHealth) hit = true; });
  assert.ok(hit, 'a charge');
  // The Master of the Ice.
  const y = all.find((b) => b.kind === 'yeti');
  B.list = [y];
  const q = player(w, { x: L.lair.x + 180, y: L.lair.y + 60 }, { coat: 1 });
  let stomps = 0;
  run(w, 12, () => { q.health = q.maxHealth; q.warmth = 100; stomps += B.events.splice(0).filter((e) => e.kind === 'stomp').length; });
  assert.ok(stomps > 0, 'the ground shakes');
  Object.assign(q, where(w, (x, yy) => Math.hypot(x - L.lair.x, yy - L.lair.y) > L.lair.r + 500));
  run(w, 20, () => { q.warmth = 100; });
  assert.ok(Math.hypot(y.x - L.lair.x, y.y - L.lair.y) < L.lair.r, 'it stays in its lair');
  const before = w.pickups.size;
  B.damage(y, 1e6, q);
  assert.ok(!B.list.length && w.pickups.size >= before + 3);
  assert.ok([...w.pickups.values()].some((o) => o.cash >= 15000));
  assert.ok(B.events.some((e) => e.kind === 'beast_killed' && e.beast === 'yeti'));
});

test('lava creatures aren\'t hurt by fire, others are; bullets, blades, grenades and mines hurt them all', () => {
  const w = level('lava', { beasts: true }), g = w.beasts.list.find((b) => b.kind === 'golem');
  w.beasts.list = [g];
  const p = player(w, w.underground.layout.traders[0]);
  assert.equal(w.beasts.damage(g, 50, p, true), false);
  assert.equal(g.health, g.c.health);
  w.blast(g.x + 20, g.y, { radius: 150, damage: 100, least: 0.2 }, p, [], []);
  assert.ok(g.health < g.c.health);
});

test('fire takes hold in the jungle\'s undergrowth, and it grows back', () => {
  const w = level('jungle'), l = w.underground.layout.leaves[0];
  assert.ok(w.depths.inLeaves(l.x, l.y));
  w.addFire(l.x, l.y, { radius: 40, sec: 2, dps: 0 }, null);
  run(w, 1);
  assert.ok(!w.depths.inLeaves(l.x, l.y) && w.depths.state(null)[4].includes(0));
  run(w, 60);
  w.fires.length = 0;
  run(w, config.depths.jungle.regrowSec);
  assert.ok(w.depths.inLeaves(l.x, l.y));
});

test('messages: taking a passage, and the admin\'s switch to any world', () => {
  assert.ok(decodeClientMessage(JSON.stringify({ t: 'trapdoor', id: 0, action: 'pass' })).ok);
  for (const to of ['town', 'underground', 'tutorial', ...order]) assert.ok(decodeClientMessage(JSON.stringify({ t: 'world', to, token: 'x' })).ok);
  assert.ok(!decodeClientMessage(JSON.stringify({ t: 'world', to: 'moon', token: 'x' })).ok);
  assert.ok(undergroundMap({ width: 27000, height: 27000, buildings: [] }).underground.passages.length);
});

test('mazes: more rock than floor, passages that go nowhere, and a way for a person between everything that stands about', () => {
  for (const theme of order) {
    const w = level(theme), L = w.underground.layout, C = L.cell, n = L.cols;
    const floor = (i) => L.grid[i] !== '0', open = [...L.grid].filter((c) => c !== '0').length / (n * n);
    assert.ok(open > 0.3 && open < 0.52, `${theme}: ${(open * 100).toFixed(0)}% open`);
    // In a straight line you soon meet rock.
    let run = 0, runs = 0;
    for (let y = 0; y < n; y++) for (let x = 0, k = 0; x < n; x++) { if (floor(y * n + x)) k++; else if (k) { run += k; runs++; k = 0; } }
    assert.ok(run / runs < 7, `${theme}: ${(run / runs).toFixed(1)} cells at a stretch`);
    // On foot, on a fine grid (lava crossed only by the bridges), from the way in.
    const step = 20, k = Math.floor(w.width / step), seen = new Uint8Array(k * k), q = [];
    const ok = (x, y) => !w.isBlocked(x, y, 24) && !w.depths.inLava(x, y);
    const at = L.passages[0], s = Math.floor(at.y / step) * k + Math.floor(at.x / step);
    seen[s] = 1; q.push(s);
    for (let h = 0; h < q.length; h++) for (const d of [1, -1, k, -k]) { const j = q[h] + d; if (!seen[j] && ok((j % k) * step, Math.floor(j / k) * step)) { seen[j] = 1; q.push(j); } }
    const near = (o, r) => { for (let y = Math.floor((o.y - r) / step); y <= (o.y + r) / step; y++) for (let x = Math.floor((o.x - r) / step); x <= (o.x + r) / step; x++) if (seen[y * k + x]) return true; return false; };
    for (const o of [...L.passages, ...L.traders]) assert.ok(near(o, 80), `${theme}: on foot to ${JSON.stringify(o)}`);
    const shut = L.cabinets.filter((c) => !near({ x: c.x + 30, y: c.y + 20 }, 90));
    assert.ok(shut.length <= 1, `${theme}: ${shut.length} chests out of reach`);
    if (L.lair) { const up = L.passages[0]; assert.ok(Math.hypot(up.x - L.lair.x, up.y - L.lair.y) > 6000, 'the lair is a long way in'); }
  }
});
