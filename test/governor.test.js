import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { World } from '../src/game/World.js';

const governor = (world) => world.hires.list.find((h) => h.role === 'governor' && !h.oil);
/** Makes a town (now and then a random map has no room for the governor's residence: then another). */
function withGovernor(make, worldOf = (x) => x) {
  for (;;) {
    const made = make();
    if (governor(worldOf(made))) return made;
  }
}
const kill = (world, h, by) => { while (world.hires.list.includes(h)) world.hires.damage(h, 50, by); };

test('kill the governor and you rule: the crown, the taxes and his household are yours till the Militsiya or another player kill you, or you leave', () => {
  const world = withGovernor(() => new World());
  const a = Object.assign(world.spawnPlayer('a'), { account: { id: 1, name: 'a', bank: 0, guest: false } });
  const b = Object.assign(world.spawnPlayer('b'), { account: { id: 2, name: 'b', bank: 0, guest: false } });
  kill(world, governor(world), a);
  const events = world.hires.events.splice(0);
  assert.ok(events.some((e) => e.kind === 'governor_killed' && e.account === a.account), 'the crown');
  assert.ok(events.some((e) => e.kind === 'new_governor' && e.all && e.name === 'a'));
  assert.equal(world.hires.ruler.account, a.account);
  assert.equal(governor(world), undefined);
  for (let t = 0; t < config.governor.respawnSec + 5; t++) world.hires.step?.(1);
  assert.equal(governor(world), undefined, 'no new governor while someone rules');
  // The taxes come to them.
  world.hires.collectTax(120);
  assert.equal(a.account.bank, 120);
  // The household is on their side.
  const guard = world.hires.list.find((h) => h.role === 'govguard' && !h.oil);
  assert.ok(world.hires.friendly(guard, a));
  // A wolf (or anything else) killing them: they still rule.
  world.hires.playerDied(a, { name: 'the wolves' });
  assert.equal(world.hires.ruler.account, a.account);
  // Another player kills them: no crown for it, but the chair.
  world.hires.playerDied(a, b);
  const ev2 = world.hires.events.splice(0);
  assert.ok(ev2.some((e) => e.kind === 'ruler_killed' && e.account === b.account));
  assert.ok(!ev2.some((e) => e.kind === 'governor_killed'));
  assert.equal(world.hires.ruler.account, b.account);
  // The Militsiya kill them: a governor's sent at once.
  world.hires.playerDied(b, { kind: 'officer', name: 'Police' });
  assert.equal(world.hires.ruler, null);
  assert.ok(governor(world));
  world.hires.collectTax(50);
  assert.equal(b.account.bank, 0, '(the NPC governor keeps the taxes)');
  // Kill him again and log off: a governor's back.
  kill(world, governor(world), b);
  assert.equal(world.hires.ruler.account, b.account);
  world.hires.release(b.account);
  assert.equal(world.hires.ruler, null);
  assert.ok(governor(world));
});

test("the governor brought down by your goon, or dying after you've hurt him (fire): still your crown", () => {
  const world = withGovernor(() => new World());
  const a = Object.assign(world.spawnPlayer('a'), { account: { id: 1, name: 'a', bank: 0, guest: false } });
  const g = governor(world);
  world.hires.damage(g, 10, a); // a shot from you…
  kill(world, g, null); // …and then something else finishes him
  assert.ok(world.hires.events.some((e) => e.kind === 'governor_killed' && e.account === a.account));
  assert.equal(world.hires.ruler.account, a.account);
});

test('in the room: killing the governor wins the crown and puts it on (everyone sees it); a player governor killed wins no crown', async () => {
  const { AccountStore } = await import('../src/accounts.js');
  const { Room } = await import('../src/game/Room.js');
  const decode = (data) => JSON.parse(data);
  const store = new AccountStore(':memory:');
  const room = withGovernor(() => new Room(null, store), (r) => r.world);
  const join = (id, name) => {
    const sent = [];
    const client = { id, account: store.live(store.createDeviceAccount().account.id), sent, sendRaw: (data) => sent.push(decode(data)), chatLimiter: { tryConsume: () => true } };
    client.send = (msg) => { sent.push(msg); client.onSend?.(msg); };
    room.addClient(client);
    room.spawn(client, name, null);
    return client;
  };
  const a = join(1, 'a'), b = join(2, 'b');
  kill(room.world, governor(room.world), a.player);
  room.step(1 / config.tickRate);
  const crown = config.looks.hats.indexOf('crown');
  assert.ok(a.sent.some((m) => m.t === 'unlock' && m.id === 'crown'), 'the crown is won');
  assert.equal(a.player.look.hat, crown, 'and worn');
  assert.ok(a.sent.some((m) => m.t === 'police' && m.kind === 'wear' && m.hat === 'crown'), '(their game keeps it on)');
  assert.ok(b.sent.some((m) => m.t === 'player_joined' && m.id === a.player.id && m.look.hat === crown), 'everyone sees it');
  assert.ok(b.sent.some((m) => m.t === 'police' && m.kind === 'new_governor' && m.name === 'a'));
  // b kills a (who rules): b rules, but no crown for b.
  room.world.hires.playerDied(a.player, b.player);
  room.step(1 / config.tickRate);
  assert.equal(room.world.hires.ruler.account, b.account);
  assert.ok(!b.sent.some((m) => m.t === 'unlock' && m.id === 'crown'));
  assert.ok(b.sent.some((m) => m.t === 'police' && m.kind === 'ruler_killed'));
  // b logs off: a governor's back.
  room.removeClient(b);
  assert.equal(room.world.hires.ruler, null);
  assert.ok(governor(room.world));
  room.stop?.();
});
