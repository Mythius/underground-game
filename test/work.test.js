import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { World } from '../src/game/World.js';
import { validateMap } from '../src/game/mapFile.js';
import { hotbarOf } from '../src/game/cargo.js';

config.gangsters.count = 0; // (no gangsters wandering in; they have their own tests)
config.labour.workers = 0; // (nor the site's own hands: see labour.test.js)

function site(type) {
  const { map, error } = validateMap({
    width: 6000, height: 6000,
    buildings: [{ type, x: 1000, y: 1000, rot: 0, size: { w: 1600, h: 1600 } }],
  });
  assert.equal(error, undefined);
  const world = new World({ ...config.world, foodCount: 0, pickupStart: 0, parkingLots: 0 }, config.player, config.weapons, map);
  const b = world.buildings[0];
  const p = world.spawnPlayer('worker');
  p.account = { id: 1, name: 'worker', bank: 100000, guest: false };
  p.cash = 0;
  Object.assign(p, { x: b.npc.x, y: b.npc.y - 50 });
  world.police.witnessed = () => false;
  return { world, b, p, act: (action) => world.economy.workAction(p, b.id, action) };
}

/** Stand next to a node, aim at it and swing until it's worked out (from another side, if something's in the way of that one). */
function workOut(world, p, node) {
  for (let a = 0; a < Math.PI * 2 && node.hp > 0; a += Math.PI / 4) {
    const d = node.r + p.radius + 10;
    Object.assign(p, { x: node.x - Math.cos(a) * d, y: node.y - Math.sin(a) * d });
    p.applyInput({ seq: 1, angle: 0, throttle: 0, aim: a, fire: true });
    for (let i = 0; i < 30 * config.work.swingSec * (node.max + 1) && node.hp > 0; i++) world.step(1 / 30);
    p.applyInput({ seq: 2, angle: 0, throttle: 0, aim: a, fire: false });
  }
}

test('the mine fills its block with rocks and ore veins; borrow a pickaxe, mine, and sell the ore to the foreman', () => {
  const { world, b, p, act } = site('mine');
  const nodes = [...world.work.nodes.values()];
  assert.ok(nodes.length > 100, `${nodes.length} rocks`);
  assert.ok(nodes.some((n) => n.kind === 'vein') && nodes.some((n) => n.kind === 'rock'));
  assert.ok(nodes.every((n) => n.x > b.x && n.x < b.x + b.w && n.y > b.y && n.y < b.y + b.h), 'inside the site');
  assert.deepEqual(act('tool'), { borrowed: 'pickaxe' });
  assert.equal(p.tool.type, 'pickaxe');
  assert.equal(p.weapon, null, 'a pickaxe is not a gun');
  const alone = (n) => Math.min(...nodes.filter((o) => o !== n).map((o) => Math.hypot(o.x - n.x, o.y - n.y) - o.r));
  const rock = nodes.filter((n) => n.kind === 'vein').sort((m, n) => alone(n) - alone(m))[0]; // (the one furthest from the next: no swings go to a neighbour)
  workOut(world, p, rock);
  assert.equal(rock.hp, 0, 'worked out');
  assert.equal(hotbarOf(p).count('ore'), config.work.yield.vein.ore);
  assert.equal(world.drop(p, p.selected), 'cant_drop_tool');
  Object.assign(p, { x: b.npc.x, y: b.npc.y - 50 });
  const ore = hotbarOf(p).count('ore');
  assert.deepEqual(act('haul'), { qty: ore, paid: ore * world.work.wage('ore') });
  assert.equal(p.cash, ore * Math.round(config.goods.ore.base * config.work.wageShare));
  assert.equal(act('haul'), 'nothing_to_sell');
  // It grows back.
  for (let i = 0; i < config.work.regrowSec.vein + 2; i++) world.step(1);
  assert.equal(rock.hp, rock.max);
});

test('trees at the lumberyard, wheat on the farm; the tool goes back if you walk off the site', () => {
  for (const [type, kind, good] of [['logging', 'tree', 'logs'], ['farm', 'wheat', 'wheat']]) {
    const { world, b, p, act } = site(type);
    act('tool');
    const node = [...world.work.nodes.values()].find((n) => n.kind === kind);
    workOut(world, p, node);
    assert.equal(hotbarOf(p).count(good), config.work.yield[kind][good], `${type}: gathered`);
    p.x = b.x + b.w + config.work.leaveRange + 100;
    world.step(1.1);
    assert.equal(p.tool, null, `${type}: tool returned`);
    assert.ok(!p.inventory.some((s) => s?.tool));
  }
});

test('buying a site: hauls cost the owner nothing, others pay 1 ₽ a load to gather, and the owner takes the sales', () => {
  const { world, p, act } = site('farm');
  assert.deepEqual(act('buy'), { bought: 'farm' });
  assert.equal(p.account.bank, 100000 - config.work.prices.farm);
  const market = world.economy.markets.get(world.buildings[0].id);
  assert.equal(market.owner, p.account);
  // Another worker sells wheat: the town pays, not the owner.
  const other = world.spawnPlayer('hand');
  other.account = { id: 2, name: 'hand', bank: 0, guest: false };
  Object.assign(other, { x: p.x, y: p.y, cash: 0 });
  hotbarOf(other).add('wheat', 10);
  const bank = p.account.bank;
  assert.deepEqual(world.economy.workAction(other, market.id, 'haul'), { qty: 10, paid: 10 * world.work.wage('wheat') });
  assert.equal(p.account.bank, bank);
  assert.equal(other.cash, 10 * world.work.wage('wheat'));
  // They gather wheat: 1 ₽ a unit to the owner, out of their cash.
  assert.deepEqual(world.economy.workAction(other, market.id, 'tool'), { borrowed: 'scythe' });
  const [a, b2] = [...world.work.nodes.values()].filter((n) => n.kind === 'wheat');
  const units = Object.values(config.work.yield.wheat).reduce((x, q) => x + q, 0);
  let cash = other.cash;
  workOut(world, other, a);
  assert.equal(hotbarOf(other).count('wheat'), config.work.yield.wheat.wheat);
  assert.equal(other.cash, cash - units * config.work.ownerFee);
  assert.equal(p.account.bank, bank + units * config.work.ownerFee);
  // Broke (no cash, no bank): the last hit doesn't come off.
  other.cash = 0;
  hotbarOf(other).add('wheat', -hotbarOf(other).count('wheat'));
  workOut(world, other, b2);
  assert.equal(b2.hp, 1);
  assert.equal(hotbarOf(other).count('wheat'), 0);
  // The owner gathers at their own site for free.
  assert.deepEqual(act('tool'), { borrowed: 'scythe' });
  cash = p.cash;
  workOut(world, p, b2);
  assert.equal(hotbarOf(p).count('wheat'), config.work.yield.wheat.wheat);
  assert.equal(p.cash, cash);
  // Someone buys wheat from the farm: the owner gets it.
  Object.assign(other, { x: world.buildings[0].npc.x, y: world.buildings[0].npc.y - 50, cash: 10000 });
  const before = p.account.bank;
  assert.equal(world.economy.trade(other, market.id, 'wheat', 5, 'buy'), null);
  assert.ok(p.account.bank > before);
});

test('an owned site pays its owner: an hourly lease, the takings plus a bonus, the trucks; its stock is the owner\'s, free; it\'s saved', () => {
  const { world, b, p, act } = site('farm');
  const market = world.economy.markets.get(b.id);
  assert.deepEqual(act('buy'), { bought: 'farm' });
  const bank0 = p.account.bank;
  for (let t = 0; t < 600; t++) world.economy.step(1); // ten minutes
  assert.ok(Math.abs(p.account.bank - bank0 - config.work.income.farm / 6) <= 2, 'a sixth of an hour\'s lease');
  // Someone else buys: the owner gets the takings and the bonus.
  const other = world.spawnPlayer('buyer');
  Object.assign(other, { x: p.x, y: p.y, cash: 10000, account: { id: 2, name: 'buyer', bank: 0 } });
  const price = world.economy.buyPrice(market, 'wheat');
  const before = p.account.bank;
  assert.equal(world.economy.trade(other, b.id, 'wheat', 2, 'buy'), null);
  assert.equal(p.account.bank - before, 2 * price + Math.round(2 * price * config.work.saleBonus));
  // The town's truck fetching from it pays too.
  const b2 = p.account.bank;
  world.economy.truckTook(market, 'wheat', 10);
  assert.equal(p.account.bank - b2, 10 * config.goods.wheat.base);
  // The owner buys for nothing, and takes the lot.
  const cash = p.cash = 5;
  assert.equal(world.economy.trade(p, b.id, 'wheat', 1, 'buy'), null);
  assert.equal(p.cash, cash);
  assert.equal(world.economy.describe(b.id, p.account, p).goods.find((g) => g.good === 'wheat').buy, 0);
  const left = Math.floor(market.goods.wheat.stock);
  const took = act('take');
  assert.ok(took.took.wheat > 0 && took.took.wheat <= left);
  assert.equal(other.account && world.economy.workAction(other, b.id, 'take'), 'not_owner');
  // Saved and back after a restart.
  const rows = world.economy.sitesToSave();
  assert.deepEqual(rows, [{ accountId: 1, kind: 'site', slot: null, data: { type: 'farm', n: 0 } }]);
  market.owner = null;
  world.economy.restoreSites(rows, (id) => (id === 1 ? p.account : null));
  assert.equal(market.owner, p.account);
});
