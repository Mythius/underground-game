import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { World } from '../src/game/World.js';
import { depthMap } from '../src/game/depths.js';
import { makeWeapon } from '../src/game/entities.js';
import { decodeClientMessage } from '../src/net/protocol.js';

config.player.healthRegenPerSec = 0;
const M = config.depths.mounts, C = config.depths.minecarts;

function level(theme) {
  const world = new World(config.world, config.player, config.weapons, depthMap(theme));
  const saved = [];
  world.onGearChange = (a) => saved.push(JSON.parse(JSON.stringify(a.gear)));
  const account = { id: 7, name: 'Ivan', bank: 0, guest: false, gear: { mask: 1, tank: 1, coat: 1 } };
  const join = (id = 'p', acc = account) => { const p = world.spawnPlayer(id); p.account = acc; return p; };
  let seq = 0;
  const step = (sec, each) => { const deaths = []; for (let t = 0; t < sec; t += 1 / 30) { each?.(); deaths.push(...world.step(1 / 30).deaths); } return deaths; };
  const input = (p, o) => p.applyInput({ seq: ++seq, angle: 0, throttle: 0, aim: 0, slot: p.selected, ...o });
  return { world, join, step, input, saved, account };
}
/** Alone with one wild creature of the kind this world has, on open ground. */
function wild(l, theme) {
  const { world } = l, kind = M[theme].kind, b = world.beasts.list.find((o) => o.kind === kind);
  world.beasts.list = [b];
  return b;
}
function beside(p, b) { Object.assign(p, { x: b.x, y: b.y + b.c.radius + p.radius + 10 }); }

test('tame one in the ocean, the jungle and the frozen world: with its food in your hand it lets you be; fed enough, it\'s yours, and saved', () => {
  for (const theme of ['ocean', 'jungle', 'frozen']) {
    const l = level(theme), { world } = l, c = M[theme], p = l.join(), b = wild(l, theme);
    assert.ok(config.depths[theme].trades[c.feed], 'its traders sell the food');
    beside(p, b);
    assert.equal(world.mounts.feed(p), 'no_feed');
    p.inventory[0] = { good: c.feed, qty: c.need + 1 };
    l.step(3, () => { beside(p, b); p.pace = 0; });
    assert.equal(p.health, p.maxHealth, `${theme}: calm`);
    for (let i = 1; i < c.need; i++) { beside(p, b); assert.deepEqual(world.mounts.feed(p), { mount: c.kind, left: c.need - i }); }
    assert.equal(world.mounts.ride(p), 'no_mount', 'not yet');
    assert.deepEqual(world.mounts.feed(p), { mount: c.kind, left: 0 });
    assert.equal(p.inventory[0].qty, 1);
    assert.equal(l.saved.at(-1).mounts[c.kind], 1);
    assert.equal(l.saved.at(-1).mask, 1, 'nothing else lost');
    assert.equal(world.mounts.feed(p), 'mount_full');
    assert.equal(world.beasts.waiting.length, 1, 'another wild one turns up some day');
    l.step(2);
    assert.equal(p.health, p.maxHealth, 'it never bites its owner');
  }
});

test('riding: faster than on foot, it takes most of what hits you, it bites, and nothing you do hurts it', () => {
  const l = level('jungle'), { world } = l, p = l.join(), b = wild(l, 'jungle');
  p.account.gear.mounts = { raptor: 1 };
  world.beasts.list.length = 0;
  const open = world.beasts.floor.find(([x, y]) => [0, 100, 200, 300, 400].every((d) => !world.isBlocked(x + d, y, 50) && !world.depths.inLeaves(x + d, y)) && !world.isSwimming(x, y) && !world.isSwimming(x + 300, y));
  Object.assign(p, { x: open[0], y: open[1] });
  l.step(0.1);
  const mine = world.mounts.of(p);
  assert.ok(mine && Math.hypot(mine.x - p.x, mine.y - p.y) < 250, 'waiting by the way in');
  const far = (go) => { Object.assign(p, { x: open[0], y: open[1] }); l.input(p, { throttle: 1 }); l.step(1); const d = p.x - open[0]; l.input(p, {}); go?.(); return d; };
  const foot = far();
  Object.assign(mine, { x: p.x, y: p.y });
  assert.equal(world.mounts.ride(p), null);
  const ridden = far();
  assert.ok(ridden > foot * 1.5, `${foot} → ${ridden}`);
  assert.ok(Math.hypot(mine.x - p.x, mine.y - p.y) < 1, 'it goes where you do');
  p.hurt(50);
  assert.ok(Math.abs(p.maxHealth - p.health - 50 * (1 - M.shield)) < 0.01);
  assert.ok(mine.health < mine.c.health);
  // Bites with a knife in hand.
  const foe = world.beasts.add('raptor', { x: p.x + 50, y: p.y });
  foe.health = 95;
  Object.assign(foe, { x: p.x + 55, y: p.y });
  l.input(p, { fire: true });
  l.step(0.1);
  assert.ok(foe.health <= 95 - 90 * M.jungle.bite.share + 0.01, 'bitten');
  const hp = mine.health;
  assert.equal(world.beasts.damage(mine, 50, p), false);
  assert.equal(mine.health, hp, 'not by its owner');
  world.beasts.damage(mine, 50, null);
  assert.equal(mine.health, hp - 50, 'but by anyone else');
  world.mounts.off(p);
  assert.equal(p.mount, null);
  p.inventory[1] = { good: 'meat', qty: 2 }; p.selected = 1;
  beside(p, mine);
  assert.ok(world.mounts.feed(p).healed > 0, 'fed, it gets better');
});

test('it\'s kept till it dies: put away while you\'re gone, back when you are, and gone for good once it\'s killed', () => {
  const l = level('frozen'), { world, account } = l, p = l.join();
  world.beasts.list.length = 0;
  account.gear.mounts = { mammoth: 0.5 };
  l.step(0.1);
  const mine = world.mounts.of(p);
  assert.ok(Math.abs(mine.health / mine.c.health - 0.5) < 0.01, 'as hurt as it was');
  Object.assign(p, { x: mine.x, y: mine.y });
  world.mounts.ride(p);
  world.removePlayer(p.id);
  l.step(1);
  assert.equal(mine.rider, null);
  l.step(M.awaySec + 1);
  assert.equal(world.beasts.list.length, 0, 'put away');
  assert.ok(account.gear.mounts.mammoth >= 0.5);
  const again = l.join('p2');
  l.step(0.1);
  const back = world.mounts.of(again);
  assert.ok(back);
  Object.assign(again, { x: back.x, y: back.y });
  world.mounts.ride(again);
  world.beasts.damage(back, 1e6, null);
  l.step(0.1);
  assert.equal(again.mount, null, 'on foot');
  assert.equal(account.gear.mounts.mammoth, undefined);
  assert.ok(world.mounts.events.some((e) => e.kind === 'mount_died'));
  l.step(1);
  assert.equal(world.mounts.of(again), null);
});

test('minecarts: tracks from the way in to every camp and the way down, joined up; over the lava unhurt; out only onto firm ground', () => {
  const l = level('lava'), { world } = l, carts = world.minecarts, L = world.underground.layout;
  assert.ok(carts.list.length > 15, `${carts.list.length} carts`);
  assert.equal(world.mounts, null, 'nothing else to ride here');
  const seen = new Set([0]), q = [0];
  while (q.length) { const i = q.pop(); for (const e of [0, 1]) for (const [j] of carts.ends.get(carts.lines[i].points.at(e ? -1 : 0).join(' '))) if (!seen.has(j)) { seen.add(j); q.push(j); } }
  assert.equal(seen.size, carts.lines.length, 'all one railway');
  const near = (o, r) => carts.lines.some((li) => li.points.some(([x, y]) => Math.hypot(x - o.x, y - o.y) < r));
  for (const o of [...L.passages, ...L.traders]) assert.ok(near(o, 420), JSON.stringify(o));
  let hot = 0;
  for (const [i, li] of carts.lines.entries()) for (let d = 0; d < li.len; d += 20) { const [x, y] = carts.where(i, d); assert.ok(!world.isBlocked(x, y, 16), 'nothing on the line'); for (const r of [0, 60]) hot += world.depths.inLava(x + r, y); }
  assert.ok(hot > 0, 'close by the lava');
  world.beasts.list.length = 0;
  const p = l.join(), o = carts.list[0];
  assert.equal(carts.ride(p), 'too_far');
  Object.assign(p, { x: o.x, y: o.y + 20 });
  assert.equal(carts.ride(p), null);
  assert.equal(carts.near(l.join('q')), null);
  // Ten thousand units down the line, steering whichever way the track goes.
  let gone = 0, top = 0;
  l.step(25, () => { const a = o.angle + (o.v < 0 ? Math.PI : 0), x = o.x, y = o.y; l.input(p, { angle: o.v === 0 && o.d > carts.lines[o.line].len / 2 ? o.angle + Math.PI : a, throttle: 1 }); gone += Math.hypot(o.px - x || 0, o.py - y || 0); o.px = x; o.py = y; top = Math.max(top, Math.abs(o.v)); });
  assert.ok(gone > 5000, `${gone}`);
  assert.ok(top > C.speed * 0.9 && top <= C.speed);
  assert.deepEqual([p.x, p.y], [o.x, o.y]);
  assert.equal(p.health, p.maxHealth);
  // Right over a lava lake: no burning, and no getting out.
  const was = L.lavas.slice();
  L.lavas.push({ x: o.x, y: o.y, r: 400 }); world.depths.hotCells.fill(1); const bridges = L.bridges.splice(0);
  l.input(p, {}); o.v = 0; l.step(1);
  assert.equal(p.health, p.maxHealth, 'safe in the cart');
  assert.equal(carts.off(p), 'cart_lava');
  L.lavas = was; L.bridges.push(...bridges);
  // It flattens what's on the line.
  const b = world.beasts.add('salamander', { x: o.x, y: o.y });
  Object.assign(b, { x: o.x, y: o.y }); o.v = 500;
  l.step(0.1);
  assert.ok(b.health < b.c.health);
  world.beasts.list.length = 0;
  o.v = 0; l.step(0.1);
  assert.equal(carts.off(p), null);
  assert.ok(!world.depths.inLava(p.x, p.y) && p.cart === null && o.rider === null);
  Object.assign(p, { x: 400, y: 400 });
  for (const other of world.players.values()) Object.assign(other, { x: 400, y: 400, health: 1e6 });
  if (Math.hypot(carts.where(...o.home)[0] - 400, carts.where(...o.home)[1] - 400) > 1200) { l.step(C.returnSec + 2, () => { for (const other of world.players.values()) Object.assign(other, { x: 400, y: 400 }); }); assert.deepEqual([o.line, o.d], o.home, 'home again'); }
});

test('the food: three helpings a bottle, on top of what you have; nobody in town deals in it; and the messages', () => {
  const l = level('jungle'), { world } = l, p = l.join(), t = world.underground.layout.traders[0];
  Object.assign(p, { x: t.x + 50, y: t.y });
  p.inventory = [{ good: 'vodka', qty: 2 }, makeWeapon('knife'), null, null, null];
  assert.deepEqual(world.underground.trade(p, 'meat'), { item: 'meat' });
  assert.deepEqual(world.underground.trade(p, 'meat'), { item: 'meat' });
  assert.deepEqual(p.inventory.filter((s) => s?.good), [{ good: 'meat', qty: 2 * M.feedPerVodka }]);
  const town = new World({ ...config.world, foodCount: 0, pickupStart: 0 }, config.player, config.weapons);
  for (const m of town.economy.markets.values()) for (const g of ['kelp', 'meat', 'hay']) assert.ok(!m.goods?.[g]);
  for (const action of ['feed', 'mount', 'cart', 'off']) assert.deepEqual(decodeClientMessage(JSON.stringify({ t: 'ride', action })).msg, { t: 'ride', action });
  assert.ok(!decodeClientMessage(JSON.stringify({ t: 'ride', action: 'fly' })).ok);
});
