import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { World } from '../src/game/World.js';

const world = new World({ ...config.world, foodCount: 0 }, config.player, config.weapons);
const { ledger } = world;

test('the money book: what came in, what went out, and nothing for putting it in the bank', () => {
  const p = world.spawnPlayer('me');
  p.account = { id: 1, name: 'me', bank: 1000 };
  ledger.open(p);
  p.account.bank += 300; ledger.mark('jobs');
  p.account.bank -= 50; ledger.mark('shopping');
  p.account.bank += 20; ledger.mark('jobs');
  p.cash += 500; p.account.bank -= 500; ledger.mark('robbery');
  assert.deepEqual(ledger.view(p), { in: [['jobs', 320]], out: [['shopping', 50]], hourly: [] });
});

test('dying: what was on you is gone, and it says so', () => {
  const p = world.spawnPlayer('me');
  p.account = { id: 2, name: 'me', bank: 1000 };
  p.cash = 200;
  ledger.open(p);
  world.removePlayer(p.id);
  const again = world.spawnPlayer('me');
  Object.assign(again, { account: p.account, cash: 0 });
  ledger.mark('found');
  assert.deepEqual(ledger.view(again).out, [['died', 200]]);
});

test('through to the other world and back: the same book, nothing earned or lost', () => {
  const p = world.spawnPlayer('me');
  p.account = { id: 3, name: 'me', bank: 10 };
  p.cash = 90;
  ledger.open(p);
  p.cash = 0;
  world.removePlayer(p.id);
  const there = world.spawnPlayer('me');
  Object.assign(there, { account: p.account, cash: 90 });
  ledger.carryOn(there);
  there.cash += 5; ledger.mark('trade');
  assert.deepEqual(ledger.view(there), { in: [['trade', 5]], out: [], hourly: [] });
});
