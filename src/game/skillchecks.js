import { config } from '../config.js';

// The minigame for picking pockets and locks, and robbing: a marker moves round a dial ('spin') or to and fro along a
// bar ('slide'), and has to be stopped in the green. The browser draws it and says how far in you clicked; whether that
// was a hit is worked out here (keep markerAt() in sync with the one in public/index.html).
//
//   check: { n, look, lap (seconds round, or there and back), from, wide (the green, as a share of the dial or bar), start, at }

export const READY = 0.4; // seconds the marker waits before it sets off
const SLACK = 0.008; // (a hair's breadth either side is a hit)

/** Where the marker is `t` seconds in: 0 to 1 round the dial, or along the bar. */
export function markerAt(check, t) {
  const at = check.start + Math.max(0, t - READY) / check.lap;
  if (check.look === 'spin') return at % 1;
  const k = (at % 1) * 2;
  return k <= 1 ? k : 2 - k;
}

export const inGreen = (check, x) => {
  if (check.look === 'slide') return x >= check.from - SLACK && x <= check.from + check.wide + SLACK;
  const past = (x - check.from + SLACK + 1) % 1; // (the green may run over the top of the dial)
  return past <= check.wide + SLACK * 2;
};

/** The next one of a job of this kind: each hit makes it a little smaller and quicker. */
function makeCheck(rule, n, hits, ease = 1) {
  const wide = rule.green * ease * config.skill.shrink ** hits, lap = rule.lap * config.skill.quicker ** hits;
  if (rule.look === 'spin') {
    const start = Math.random();
    return { n, look: 'spin', lap, wide, start, from: (start + 0.35 + Math.random() * (0.6 - wide)) % 1 };
  }
  return { n, look: 'slide', lap, wide, start: 0, from: 0.22 + Math.random() * (0.74 - wide) };
}

/** Starts the minigame for `job` (what p is robbing): see config.skill.kinds. `ease`: how much bigger the green is. */
export function startChecks(job, time, ease = 1) {
  const rule = config.skill.kinds[job.kind];
  Object.assign(job, { hits: 0, misses: 0, need: rule.hits, allowed: rule.misses ?? config.skill.misses, ease });
  job.check = { ...makeCheck(rule, 1, 0, ease), at: time };
  return job;
}

/**
 * p stopped the marker `t` seconds in (by their own clock), at check `n`. Null if that can't be (an old one, or a time
 * that doesn't fit), otherwise 'hit', 'miss', 'done' or 'failed'.
 */
export function stopMarker(job, n, t, time) {
  const c = job.check, gone = time - c.at;
  if (n !== c.n || t < READY || t > gone + 0.2 || t < gone - config.skill.lagSec) return null;
  return settle(job, inGreen(c, markerAt(c, t)), time);
}

/** Left too long: counts as a miss. */
export const tooSlow = (job, time) => (time - job.check.at > config.skill.limitSec ? settle(job, false, time) : null);

function settle(job, hit, time) {
  if (hit) job.hits++;
  else job.misses++;
  if (job.hits >= job.need) return 'done';
  if (job.misses >= job.allowed) return 'failed';
  job.check = { ...makeCheck(config.skill.kinds[job.kind], job.check.n + 1, job.hits, job.ease), at: time };
  return hit ? 'hit' : 'miss';
}

/** For the tests: when to click to hit (or, with `hit` false, to miss). */
export function whenToClick(check, hit = true) {
  for (let t = READY; t < 10; t += 0.01) {
    const x = markerAt(check, t), mid = check.look === 'spin' ? (x - check.from + 1) % 1 : x - check.from;
    if (hit ? mid > check.wide * 0.3 && mid < check.wide * 0.7 : !inGreen(check, x)) return t;
  }
  return null;
}

/** For the tests: press F and stop every marker in the green (or, with `hit` false, none), till it's over. */
export function playSkill(world, p, hit = true) {
  p.input.rob = true;
  world.step(1 / 30);
  p.input.rob = false;
  for (let i = 0; i < 20 && p.robbing; i++) {
    const { check } = p.robbing, t = whenToClick(check, hit);
    for (let s = 0; s < t && p.robbing; s += 1 / 30) world.step(1 / 30);
    if (p.robbing) world.police.skillClick(p, check.n, t);
  }
}

/** What p's browser needs to draw it. */
export const checkFor = (job) => {
  const c = job.check, r = (v) => Math.round(v * 10000) / 10000;
  return [job.kind, c.n, c.look, r(c.lap), r(c.from), r(c.wide), r(c.start), job.hits, job.need, job.misses, job.allowed];
};
