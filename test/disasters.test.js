import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { World } from '../src/game/World.js';
import { depthMap } from '../src/game/depths.js';

config.player.healthRegenPerSec = 0;
const cfg = config.depths.disaster;

function level(theme) {
  const world = new World(config.world, config.player, config.weapons, depthMap(theme));
  const floor = world.beasts.floor;
  world.beasts.list.length = 0;
  const d = world.depths.disaster;
  /** Someone on open ground that `ok` likes. */
  const join = (id, gear, ok = () => true) => {
    const spot = floor.find(([x, y]) => !world.isBlocked(x, y, 60) && !world.depths.inLava(x, y) && ok(x, y));
    const p = world.spawnPlayer(id);
    Object.assign(p, { x: spot[0], y: spot[1], account: { id: 1, name: id, bank: 0, gear } });
    return p;
  };
  const deaths = [], events = [];
  const run = (sec, each) => { for (let t = 0; t < sec; t += 1 / 30) { each?.(); deaths.push(...world.step(1 / 30).deaths); events.push(...world.depths.events.splice(0)); } };
  return { world, d, join, run, deaths, events };
}

test('a disaster in every deep world: half an hour or more apart, a warning first, the traders gone before it starts', () => {
  for (const [theme, what] of [['ocean', 'quake'], ['jungle', 'rocks'], ['lava', 'eruption'], ['frozen', 'blizzard']]) {
    const { world, d, join, run, events } = level(theme);
    assert.ok(d.next > 300, `${theme}: not as soon as the server starts`);
    assert.equal(world.depths.state(null)[5], 0);
    const p = join('p', {});
    d.next = 0.01;
    run(0.1);
    assert.deepEqual(events.map((e) => [e.kind, e.what]), [['disaster_warning', what]]);
    assert.equal(d.start(), false, 'one at a time');
    const t = world.underground.layout.traders[0];
    const trade = () => { Object.assign(p, { x: t.x + 50, y: t.y + 20, health: p.maxHealth }); return world.underground.trade(p, 'bread'); };
    assert.notEqual(trade(), 'too_far', 'he waits a moment…');
    run(cfg.packSec + 0.5);
    assert.equal(trade(), 'too_far', '…and he\'s off');
    assert.ok(!d.on, 'the warning\'s still out');
    run(cfg.warnSec - cfg.packSec - 1, () => { p.health = p.maxHealth; });
    assert.ok(!d.on && !d.strikes.length);
    run(1);
    assert.ok(d.on);
    run(cfg[theme].sec + 0.5, () => { p.health = p.maxHealth; });
    assert.ok(!d.on);
    assert.equal(events.find((e) => e.kind === 'disaster_over')?.survived, true);
    run(cfg.backSec + 0.5);
    assert.notEqual(trade(), 'too_far', 'he\'s back');
    assert.ok(d.next >= cfg.everySec[0] - 5 && d.next <= cfg.everySec[1]);
  }
});

test('what comes down shows itself first, hurts whoever is under it, and nobody is blamed', () => {
  for (const theme of ['ocean', 'jungle', 'lava']) {
    const { d, join, run, deaths, events, world } = level(theme);
    const p = join('p', { mask: 1, tank: 1 });
    Object.assign(d, { phase: 1, left: 0.01 });
    run(0.03);
    const seen = [];
    run(cfg[theme].sec, () => { for (const h of d.strikes) if (!seen.includes(h)) { seen.push(h); assert.ok(h.t > h.s.warnSec - 0.05, 'nothing without its warning'); assert.ok(!world.isBlocked(h.x, h.y, 4), 'on the open floor'); } });
    assert.ok(events.filter((e) => e.kind === 'strikes').flatMap((e) => e.list).length > 2);
    assert.equal(deaths.length, 1, `${theme}: standing still, you're done for`);
    assert.ok([cfg[theme].killer, 'the fire', 'the lava'].includes(deaths[0].killer.name), deaths[0].killer.name);
    assert.equal(deaths[0].victim, p);
  }
});

test('the blizzard blows campfires out: a coat and a rock at your back, or a hot spring, or you freeze', () => {
  const fate = (gear, ok) => {
    const { world, d, join, run, deaths } = level('frozen');
    const p = join('p', gear, (x, y) => ok(x, y, world));
    Object.assign(d, { phase: 1, left: 0.01 });
    run(cfg.frozen.sec + 0.2);
    return deaths.length ? deaths[0].killer.name : p.health / p.maxHealth;
  };
  const near = (list, x, y, r) => list.some((w) => Math.hypot(w.x - x, w.y - y) < r);
  const open = (x, y, w) => !near(w.underground.layout.warms, x, y, 400) && !w.depths.disaster.sheltered(x, y);
  const fire = (x, y, w) => near(w.underground.layout.warms, x, y, 200) && !near(w.depths.springs, x, y, 600) && !w.depths.disaster.sheltered(x, y);
  assert.equal(fate({}, open), 'the blizzard');
  assert.equal(fate({}, fire), 'the blizzard', 'a campfire is no good');
  assert.equal(fate({ coat: 1 }, open), 'the blizzard', 'nor a coat alone');
  const lee = fate({ coat: 1 }, (x, y, w) => !near(w.underground.layout.warms, x, y, 400) && w.depths.disaster.sheltered(x, y));
  assert.ok(lee > 0 && lee < 0.6, `behind a rock in a coat, only just (${lee})`);
  assert.equal(fate({}, (x, y, w) => near(w.depths.springs, x, y, 120)), 1, 'a hot spring');
});

test('an earthquake empties the pockets of air, and an eruption brings the rivers over their banks', () => {
  const sea = level('ocean');
  const a = sea.world.underground.layout.airs[0];
  assert.ok(sea.world.depths.inAir(a.x, a.y));
  sea.d.phase = 2;
  assert.ok(!sea.world.depths.inAir(a.x, a.y));
  const { world, d, run } = level('lava');
  const flooded = () => world.beasts.floor.filter(([x, y]) => world.depths.inLava(x, y)).length;
  const before = flooded();
  Object.assign(d, { phase: 1, left: 0.01 });
  run(cfg.lava.surgeRiseSec + 1);
  assert.ok(flooded() > before * 1.1, `${before} → ${flooded()}`);
  run(cfg.lava.sec);
  run(cfg.backSec);
  assert.ok(world.depths.surge <= 1, 'and back');
});
