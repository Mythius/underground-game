import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
config.crime.newcomer.crimes = 0;
import { World } from '../src/game/World.js';
import { validateMap } from '../src/game/mapFile.js';
import { READY, checkFor, inGreen, markerAt, playSkill, startChecks, stopMarker, whenToClick } from '../src/game/skillchecks.js';
import { decodeClientMessage } from '../src/net/protocol.js';

config.gangsters.count = 0;

function town() {
  const { map } = validateMap({ width: 6000, height: 4000, roads: [{ x: 0, y: 1800, w: 6000, h: 270 }],
    buildings: [{ type: 'police', x: 400, y: 1300, rot: 0 }, { type: 'shop', x: 2500, y: 1400, rot: 0 }], atms: [{ x: 2400, y: 1700, angle: 0 }] });
  const world = new World({ ...config.world, foodCount: 0, mountains: null }, config.player, config.weapons, map);
  world.townsfolk.people.length = 0;
  world.police.units.length = 0;
  const p = world.spawnPlayer('crook');
  p.account = { id: 7, name: 'crook', bank: 0, guest: false };
  Object.assign(p, { x: 1000, y: 3000 });
  return { world, p, police: world.police, atm: world.atms[0] };
}
const person = (x, y, extra = {}) => ({ id: Math.random(), x, y, angle: 0, inside: 0, route: [], speed: 0, side: 1, mood: 0.7, wallet: 100, health: 40, ...extra });

test('every check can be hit and missed, and the green is always on the dial or bar', () => {
  for (const kind of Object.keys(config.skill.kinds)) for (let i = 0; i < 200; i++) {
    const job = startChecks({ kind }, 0, i % 2 ? 1 : config.skill.fromBehind), c = job.check;
    const hit = whenToClick(c), miss = whenToClick(c, false);
    assert.ok(hit > READY + 0.15 && hit < 3, `${kind}: ${hit}`); // (time to see it coming)
    assert.ok(inGreen(c, markerAt(c, hit)) && !inGreen(c, markerAt(c, miss)));
    if (c.look === 'slide') assert.ok(c.from >= 0 && c.from + c.wide <= 1);
  }
});

test('as many hits as the job needs; each one smaller and quicker', () => {
  const job = startChecks({ kind: 'bank' }, 0);
  const first = job.check;
  let last, time = 0;
  for (let i = 0; i < config.skill.kinds.bank.hits; i++) {
    const t = whenToClick(job.check);
    time += t;
    last = stopMarker(job, job.check.n, t, time);
    if (i < config.skill.kinds.bank.hits - 1) assert.equal(last, 'hit');
  }
  assert.equal(last, 'done');
  assert.ok(job.check.wide < first.wide && job.check.lap < first.lap);
});

test('a click is judged by the player\'s own clock, within reason', () => {
  const job = startChecks({ kind: 'atm' }, 0), t = whenToClick(job.check);
  assert.equal(stopMarker(job, 2, t, t), null, 'not this check');
  assert.equal(stopMarker(job, 1, t, t - 0.5), null, 'from the future');
  assert.equal(stopMarker(job, 1, t, t + config.skill.lagSec + 0.1), null, 'too long ago');
  assert.equal(stopMarker(job, 1, 0.1, 0.1), null, 'before it set off');
  assert.equal(stopMarker(job, 1, t, t + 0.4), 'hit', 'a slow connection is fine');
});

test('three misses and it fails, with a wait before the next go', () => {
  const { world, p, police, atm } = town();
  Object.assign(p, { x: atm.x, y: atm.y + 30 });
  playSkill(world, p, false);
  assert.equal(p.robbing, null);
  const failed = police.events.find((e) => e.kind === 'pick_failed');
  assert.equal(failed.sec, config.skill.retrySec);
  assert.ok(p.cash < config.robbery.atm.min);
  assert.equal(police.startRobbery(p), 'hands_shaking');
  world.economy.time += config.skill.retrySec + 1;
  assert.equal(police.startRobbery(p), null, 'and then again');
  assert.equal(checkFor(p.robbing).length, 11);
});

test('left alone, a check runs out: that\'s a miss', () => {
  const { world, p, atm } = town();
  Object.assign(p, { x: atm.x, y: atm.y + 30 });
  p.input.rob = true;
  for (let i = 0; i < 30 * (config.skill.limitSec + 0.5); i++) world.step(1 / 30);
  assert.equal(p.robbing.misses, 1);
});

test('a miss is heard: someone looking the other way turns round and calls it in', () => {
  const { world, p, police, atm } = town();
  Object.assign(p, { x: atm.x, y: atm.y + 30 });
  const by = person(p.x + 200, p.y, { angle: 0 });
  assert.equal(police.startRobbery(p), null);
  world.townsfolk.people.push(by);
  assert.equal(p.wanted, 0, 'nobody saw');
  const t = whenToClick(p.robbing.check, false);
  world.economy.time += t;
  police.skillClick(p, 1, t);
  assert.equal(p.wanted, config.crime.stars.rob_atm);
  assert.ok(Math.abs(Math.abs(by.angle) - Math.PI) < 0.1, 'looking at you');
});

test('a pocket: hit it and the money\'s yours, even as they walk; miss and they feel it', () => {
  const { world, p, police } = town();
  assert.equal(police.startPickpocket(p), 'nobody_to_rob');
  const mark = person(p.x + 30, p.y);
  world.townsfolk.people.push(mark);
  assert.equal(police.startPickpocket(p), null);
  let t = whenToClick(p.robbing.check);
  mark.x += 60; // (walking on)
  world.economy.time += t;
  police.skillClick(p, 1, t);
  const stole = police.events.find((e) => e.kind === 'stole');
  assert.ok(stole.amount > 0 && stole.unnoticed, 'from behind: never noticed');
  assert.equal(p.cash, stole.amount);
  assert.ok(!mark.fight);
  assert.equal(police.startPickpocket(p), 'too_soon');

  world.economy.time += config.pickpocket.cooldownSec + 1;
  Object.assign(mark, { x: p.x + 30, wallet: 100 });
  assert.equal(police.startPickpocket(p), null);
  t = whenToClick(p.robbing.check, false);
  world.economy.time += t;
  police.skillClick(p, 1, t);
  assert.equal(p.robbing, null, 'one go');
  assert.equal(p.cash, stole.amount, 'nothing more');
  assert.ok(mark.fight, 'and they come at you');
});

test('walk away from someone and it\'s off; a player whose pocket you miss is told', () => {
  const { world, p, police } = town();
  const other = world.spawnPlayer('mark');
  other.account = { id: 8, name: 'mark', bank: 0, guest: false };
  Object.assign(other, { x: p.x + 30, y: p.y, cash: 1000 });
  assert.equal(police.startPickpocket(p), null);
  const t = whenToClick(p.robbing.check, false);
  world.economy.time += t;
  police.skillClick(p, 1, t);
  assert.ok(police.events.some((e) => e.player === other && e.kind === 'pocket_felt'));
  assert.equal(other.cash, 1000);
  world.economy.time += 5;
  assert.equal(police.startPickpocket(p), null);
  other.x += 500;
  world.step(1 / 30);
  assert.equal(p.robbing, null);
});

test('the message: a check and a time, or no time to give up', () => {
  const read = (m) => decodeClientMessage(JSON.stringify(m)).msg ?? null;
  assert.deepEqual(read({ t: 'skill', n: 2, at: 1.5 }), { t: 'skill', n: 2, at: 1.5 });
  assert.deepEqual(read({ t: 'skill', n: 2 }), { t: 'skill', n: 2, at: null });
  for (const bad of [{ t: 'skill' }, { t: 'skill', n: 1, at: 'x' }, { t: 'skill', n: 1, at: -1 }, { t: 'skill', n: 1.5, at: 1 }]) assert.equal(read(bad), null);
});
