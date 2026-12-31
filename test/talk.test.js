import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../src/config.js';
import { World } from '../src/game/World.js';
import { DialogueStore } from '../src/dialogue.js';
import { NAMES, PEOPLE, TALK_GROUP } from '../src/smalltalk.js';

config.gangsters.count = 0;
const world = new World({ ...config.world, foodCount: 0 }, config.player, config.weapons);
const folk = world.townsfolk;
const step = (sec) => { for (let i = 0; i < sec * 30; i++) { world.chats.step(1 / 30); folk.step(1 / 30); } };

/** Someone out walking, and a player beside them. */
function meet() {
  const person = folk.people.find((o) => !o.job && !o.fight && !o.flee && !o.talk);
  if (person.inside > 0) { person.inside = 0.01; folk.step(1 / 30); step(3); }
  const p = world.spawnPlayer('me');
  Object.assign(p, { x: person.x + 50, y: person.y });
  return { p, person };
}

test('stopped for a talk they stand still and face you; afterwards they walk on', () => {
  const { p, person } = meet();
  assert.equal(world.chats.start(p, person.id), null);
  const at = [person.x, person.y];
  step(3);
  assert.deepEqual([person.x, person.y], at);
  assert.ok(Math.abs(person.angle) < 0.01, 'looking at you');
  assert.equal(p.talkingTo, person);
  world.chats.stop(p);
  assert.equal(person.talk, null);
  step(4);
  assert.ok(Math.hypot(person.x - at[0], person.y - at[1]) > 40 || person.inside > 0, 'on their way');
});

test('it ends when you walk off, get in a car, or have kept them long enough', () => {
  for (const end of [(p) => { p.x += config.talk.leave + 10; }, (p) => { p.vehicle = {}; }, () => step(config.talk.sec + 1), (p) => { p.alive = false; }]) {
    const { p, person } = meet();
    assert.equal(world.chats.start(p, person.id), null);
    end(p);
    step(0.1);
    assert.equal(p.talkingTo, null);
    assert.equal(person.talk, null);
    p.vehicle = null;
    world.players.delete(p.id);
  }
});

test('the governor, his guards, Katya and the Militsiya stop for a talk too, unless there is trouble', () => {
  const p = world.spawnPlayer('caller');
  const beside = (o) => Object.assign(p, { x: o.x + 40, y: o.y, wanted: 0 });
  const governor = world.hires.list.find((h) => h.role === 'governor');
  beside(governor);
  assert.equal(world.chats.start(p, `crew:${governor.id}`), null);
  assert.equal(world.chats.keyOf(p), `crew:${governor.id}`);
  const at = [governor.x, governor.y];
  for (let i = 0; i < 90; i++) { world.chats.step(1 / 30); world.hires.step(1 / 30); }
  assert.deepEqual([governor.x, governor.y], at);
  assert.ok(Math.abs(governor.angle) < 0.01, 'looking at you');
  governor.foes.set(p, world.hires.time + 10); // somebody hurts him
  world.chats.step(1 / 30);
  assert.equal(world.chats.keyOf(p), 0);
  assert.equal(world.chats.start(p, `crew:${governor.id}`), 'no_talk');
  governor.foes.clear();
  const cop = world.police.units.find((u) => u.post?.guard)?.officer;
  if (cop) {
    beside(cop);
    assert.equal(world.chats.start(p, `cop:${cop.id}`), null);
    p.wanted = 1;
    world.chats.step(1 / 30);
    assert.equal(world.chats.keyOf(p), 0, 'wanted: no chat');
  }
  assert.equal(world.chats.start(p, 'crew:99999'), 'nobody_there');
  world.players.delete(p.id);
});

test('one at a time, close up, and not with someone fighting or running', () => {
  const { p, person } = meet();
  const other = world.spawnPlayer('other');
  Object.assign(other, { x: person.x, y: person.y + 50 });
  assert.equal(world.chats.start(p, 999999), 'nobody_there');
  assert.equal(world.chats.start(p, person.id), null);
  assert.equal(world.chats.start(other, person.id), 'talking_already');
  folk.provoke(person, other);
  step(0.1);
  assert.equal(p.talkingTo, null, 'hit: the talk is over');
  assert.equal(world.chats.start(p, person.id), 'no_talk');
  person.fight = null;
  person.flee = null;
  p.x += 400;
  assert.equal(world.chats.start(p, person.id), 'nobody_there');
});

test('the lines: everyone has a life, nothing mentions keys, and long ones can be edited', () => {
  const kinds = new Map(TALK_GROUP.kinds.map((k) => [k.id, k]));
  for (const who of PEOPLE) assert.ok(kinds.get(`life${who.id}`)?.lines.length >= 3, who.id);
  for (const id of ['talkHello', 'talkHelloNight', 'talkHelloWanted', 'talkHelloAgain', 'talkWinter', 'talkSpring', 'talkSummer', 'talkAutumn', 'talkTip', 'talkGossip', 'talkMoney', 'talkHide', 'talkDone', 'talkWay', 'talkHere', 'talkNoWay', 'talkBye', 'talkWorker', 'lifeWorker', 'workerTip', 'talkConvict', 'lifeConvict', 'convictTip']) assert.ok(kinds.has(id), id);
  for (const k of kinds.values()) for (const l of k.lines) {
    assert.ok(/^[A-Za-z]+$/.test(k.id) && l.length <= 240, l);
    assert.ok(!/\b(press|click|hotbar|server|player|key [A-Z]|[A-Z] key|hold [A-Z]|map)\b/.test(l), l);
  }
  assert.equal(new Set(NAMES).size, NAMES.length);
  const store = new DialogueStore(join(mkdtempSync(join(tmpdir(), 'talk-')), 'd.json'));
  assert.equal(store.set('talkTip', ['x'.repeat(400)]), null);
  assert.equal(store.list().custom.talkTip[0].length, 240);
  assert.deepEqual(store.list().people, PEOPLE);
});
