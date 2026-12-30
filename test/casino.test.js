import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { World } from '../src/game/World.js';
import { validateMap } from '../src/game/mapFile.js';
import { BOARD, dartScore, swayAt } from '../src/game/casino.js';
import * as chance from '../src/game/chance.js';
import * as poker from '../src/game/poker.js';
import * as tafl from '../src/game/tafl.js';
import { decodeClientMessage } from '../src/net/protocol.js';

config.gangsters.count = 0;
const C = config.casino;
const { map } = validateMap({ width: 6000, height: 4000, roads: [{ x: 0, y: 1800, w: 6000, h: 270 }], buildings: [{ type: 'casino', x: 2500, y: 1300, rot: 0 }, { type: 'house', x: 500, y: 1300, rot: 0 }] });

function floor() {
  const world = new World({ ...config.world, foodCount: 0, mountains: null }, config.player, config.weapons, map);
  const casino = world.casino, at = (kind) => casino.tables.find((t) => t.kind === kind);
  let n = 0;
  const guest = (t, cash = 1000, bank = 0) => {
    const p = world.spawnPlayer(`p${++n}`);
    p.account = { id: 100 + n, name: `p${n}`, bank, guest: false };
    Object.assign(p, { x: t.x, y: t.y + t.h / 2 + 30, cash });
    return p;
  };
  const wait = (sec) => { for (let i = 0; i < sec * 30; i++) { world.economy.time += 1 / 30; casino.step(); } };
  const act = (p, t, a, extra = {}) => casino.action(p, { a, table: t.id, ...extra });
  const sit = (p, t, extra = {}) => act(p, t, 'sit', { bet: 100, vs: 'house', level: 0, side: 1, seats: 2, ...extra });
  return { world, casino, at, guest, wait, act, sit };
}

test('one in every town, with every game, room to stand at each, and a door into the back room', () => {
  const big = new World(config.world, config.player, config.weapons);
  assert.equal(big.buildings.filter((b) => b.type === 'casino').length, 1);
  for (const world of [big, floor().world]) {
    assert.deepEqual(world.casino.tables.map((t) => t.kind).sort(), ['darts', 'darts', 'memory', 'memory', 'poker', 'roulette', 'slots', 'slots', 'tafl', 'tafl', 'wheel']);
    // From just inside the front door you can walk to every table.
    const b = world.casino.building, door = b.doors.find((d) => d.exterior);
    const R = 21, start = [door.x + door.w / 2 - door.nx * 50, door.y + door.h / 2 - door.ny * 50];
    for (const d of b.doors) if (!d.exterior) d.open = true;
    const key = (x, y) => `${Math.round(x / 10)},${Math.round(y / 10)}`, seen = new Set([key(...start)]), todo = [start];
    while (todo.length) {
      const [x, y] = todo.pop();
      for (const [dx, dy] of [[10, 0], [-10, 0], [0, 10], [0, -10]]) {
        const q = [x + dx, y + dy];
        if (q[0] < b.x || q[1] < b.y || q[0] > b.x + b.w || q[1] > b.y + b.h || seen.has(key(...q)) || world.isBlocked(...q, R)) continue;
        seen.add(key(...q));
        todo.push(q);
      }
    }
    for (const t of world.casino.tables) assert.ok([...seen].some((k) => { const [x, y] = k.split(',').map((v) => v * 10); return world.casino.near({ x, y, radius: 20 }, t); }), `${t.kind} ${t.id}`);
  }
});

test('the bet comes out of your cash, then the bank; no money or a strange bet, no game', () => {
  const { at, guest, act, sit, casino } = floor(), t = at('memory');
  const p = guest(t, 30, 100);
  assert.equal(sit(p, t, { bet: 250 }), 'no_money');
  assert.equal(sit(p, t, { bet: 77 }), 'not_now');
  assert.equal(sit(p, t), null);
  assert.equal(p.cash, 0);
  assert.equal(p.account.bank, 30);
  assert.equal(sit(guest(t), t), 'table_taken');
  const far = guest(t);
  far.x += 600;
  assert.equal(act(far, t, 'open'), 'too_far');
  assert.equal(casino.view(p).cards.every((c) => c === 0), true, 'nothing shown');
  assert.ok(!JSON.stringify(casino.view(p)).includes('deck'));
});

test('memory: match them all in time and win, more for being quick; too slow and it\'s lost', () => {
  const { at, guest, wait, act, sit, casino } = floor(), t = at('memory'), p = guest(t);
  const clear = () => { const { deck } = t.game; for (let f = 1; f <= deck.length / 2; f++) deck.forEach((c, i) => { if (c === f) act(p, t, 'flip', { i }); }); };
  sit(p, t);
  act(p, t, 'flip', { i: 0 });
  assert.equal(casino.view(p).cards[0], 0, 'not before the clock starts');
  wait(C.readySec + 0.1);
  const a = 0, b = t.game.deck.findIndex((c) => c !== t.game.deck[0]);
  act(p, t, 'flip', { i: a });
  act(p, t, 'flip', { i: b });
  assert.equal(casino.view(p).cards.filter((c) => c > 0).length, 2, 'both up');
  wait(C.showSec + 0.1);
  assert.equal(casino.view(p).cards.filter(Boolean).length, 0, 'and back');
  clear();
  assert.equal(t.game.result.winner, p.name);
  assert.equal(p.cash, 900 + Math.round(100 * C.memory[0].pays[1]), 'as quick as can be');
  assert.equal(sit(p, t), null, 'and again');
  wait(C.memory[0].sec + C.readySec - 0.5);
  const before = p.cash;
  clear();
  assert.ok(p.cash - before <= 100 * C.memory[0].pays[0] + 2, 'at the last second: the least');
  sit(p, t);
  wait(C.memory[0].sec + C.readySec + 0.1);
  assert.equal(t.game.result.winner, null);
  assert.equal(t.game.result.won, 0);
});

test('memory with a friend: the same cards for both, whoever has more takes both bets', () => {
  const { at, guest, wait, act, sit, casino } = floor(), t = at('memory'), a = guest(t), b = guest(t);
  assert.equal(sit(a, t, { vs: 'player' }), null);
  assert.equal(t.game.phase, 'waiting');
  assert.equal(act(b, t, 'join'), null);
  assert.equal(t.game.phase, 'playing');
  wait(C.readySec + 0.1);
  const { deck } = t.game;
  deck.forEach((c, i) => { if (c === 1) act(b, t, 'flip', { i }); });
  assert.equal(casino.view(b).cards.filter((c) => c < 0).length, 2);
  assert.equal(casino.view(a).cards.filter(Boolean).length, 0, 'you don\'t see theirs');
  wait(C.memory[0].sec + 1);
  assert.equal(t.game.result.winner, b.name);
  assert.deepEqual([a.cash, b.cash], [900, 1100]);
});

test('changed your mind before anyone came: the bet back. Leaving in the middle: lost', () => {
  const { at, guest, wait, act, sit } = floor(), t = at('darts'), a = guest(t), b = guest(t);
  sit(a, t, { vs: 'player' });
  a.x += 500; // (walks off)
  wait(0.1);
  assert.equal(a.cash, 1000);
  assert.equal(t.game, null);
  a.x -= 500;
  sit(a, t, { vs: 'player' });
  act(b, t, 'join');
  act(a, t, 'close');
  assert.equal(t.game.result.how, 'left');
  assert.deepEqual([a.cash, b.cash], [900, 1100]);
});

test('darts: the scores round the board, a steady aim, and a full game against the house', () => {
  assert.deepEqual(dartScore(0, 0), [50, 'Bull']);
  assert.deepEqual(dartScore(0, -(BOARD.triple[0] + 0.03)), [60, 'Triple 20']);
  assert.deepEqual(dartScore(0.3, 0), [6, '6']);
  assert.deepEqual(dartScore(0, 0.95), [6, 'Double 3']);
  assert.deepEqual(dartScore(-0.3, 0), [11, '11']);
  assert.equal(dartScore(1.1, 0)[0], 0);
  const { at, guest, wait, act, sit } = floor(), t = at('darts'), p = guest(t);
  sit(p, t);
  for (let i = 0; i < 400 && t.game.phase === 'playing'; i++) {
    const g = t.game;
    if (g.seats[g.turn].p !== p) { wait(0.2); continue; }
    wait(0.5);
    const [dx, dy] = swayAt(g.sway, 0.5);
    assert.equal(act(p, t, 'throw', { x: -dx, y: -0.59 - dy, at: 0.5, n: g.dart }), null); // (allowing for the sway)
  }
  assert.equal(t.game.phase, 'over');
  const [me] = t.game.seats.filter((s) => s.p);
  assert.ok(me.score > 300, `aimed at the triple twenty: ${me.score}`);
  assert.equal(me.turns, C.darts.turns);
  assert.equal(p.cash, 900 + Math.round(100 * C.darts.pays[0]));
});

test('Hnefatafl: how pieces move, take and win', () => {
  const b = tafl.newBoard();
  assert.deepEqual([b.filter((x) => x === 1).length, b.filter((x) => x === 2).length, b[60]], [24, 12, 3]);
  assert.equal(tafl.movesFrom(b, 60).length, 0, 'the king\'s hemmed in at the start');
  assert.ok(!tafl.movesFrom(b, 3).includes(0), 'no corners for the attackers');
  const at = (pieces) => { const e = new Int8Array(121); for (const [i, p] of pieces) e[i] = p; return e; };
  let e = at([[50, 1], [51, 2], [85, 1], [60, 3]]);
  assert.deepEqual(tafl.play(e, 85, 52), { taken: [51], win: 0 }, 'between two');
  assert.equal(e[51], 0);
  e = at([[50, 1], [52, 1], [84, 2], [60, 3]]);
  assert.deepEqual(tafl.play(e, 84, 51).taken, [], 'stepping in between is safe');
  assert.equal(tafl.play(at([[1, 1], [35, 2], [60, 3]]), 35, 2).taken[0], 1, 'against a corner');
  assert.equal(tafl.play(at([[22, 3], [50, 1]]), 22, 0).win, 2, 'the king in a corner');
  assert.equal(tafl.play(at([[36, 3], [25, 1], [47, 1], [35, 1], [38, 1]]), 38, 37).win, 1, 'the king, on four sides');
  assert.equal(tafl.play(at([[3, 3], [2, 1], [14, 1], [5, 1]]), 5, 4).win, 0, 'not against the edge');
  assert.ok(tafl.movesFrom(at([[59, 1]]), 59).includes(61) && !tafl.movesFrom(at([[59, 1]]), 59).includes(60), 'over the empty throne, not on to it');
  assert.equal(tafl.shutIn(tafl.newBoard()), false);
  assert.equal(tafl.shutIn(at([[36, 3], [25, 1], [47, 1], [35, 1], [37, 1], [24, 1], [26, 1], [46, 1], [48, 1]])), true);
});

test('Hnefatafl against the house: it answers with a proper move, without holding anything up', () => {
  const { at, guest, wait, act, sit } = floor(), t = at('tafl'), p = guest(t);
  for (const level of [0, 1, 2]) {
    assert.equal(sit(p, t, { level, side: 1 }), null);
    const g = t.game;
    assert.equal(act(p, t, 'move', { from: 60, to: 61 }), 'bad_move');
    assert.equal(act(p, t, 'move', { from: 3, to: 25 }), null);
    assert.equal(act(p, t, 'move', { from: 25, to: 24 }), 'not_your_turn');
    let worst = 0;
    for (let i = 0; i < 30 * 30 && g.turn !== 0; i++) { const s = performance.now(); wait(1 / 30); worst = Math.max(worst, performance.now() - s); }
    assert.equal(g.turn, 0, 'it moved');
    assert.ok(worst < 80, `${worst} ms`);
    assert.equal(tafl.sideOf(g.board[g.last[1]]), 2);
    act(p, t, 'leave');
    assert.equal(g.result.how, 'left');
  }
});

test('Russian roulette: one bullet; the loser\'s dead for good, the last one alive takes the pot', () => {
  let died = 0, won = 0;
  for (let k = 0; k < 40; k++) {
    const { world, casino, at, guest, act, sit } = floor(), t = at('roulette'), a = guest(t), b = guest(t);
    assert.equal(sit(a, t, { vs: 'player', seats: 2 }), null);
    assert.equal(act(a, t, 'begin'), 'need_company');
    assert.equal(act(b, t, 'join'), null, 'the last chair: it starts');
    const g = t.game;
    assert.ok(!('bullet' in casino.view(a)));
    for (let i = 0; i < 6 && g.phase === 'playing'; i++) {
      const s = g.seats[g.turn], o = s.p === a ? b : a;
      assert.equal(act(o, t, 'pull'), 'not_your_turn');
      assert.equal(act(s.p, t, 'pull'), null);
    }
    assert.equal(g.phase, 'over', 'six chambers, one bullet');
    const loser = g.seats.find((s) => s.out === 'dead').p, winner = loser === a ? b : a;
    assert.equal(winner.cash, 1100);
    const { deaths } = world.step(1 / 30);
    assert.ok(deaths.some((d) => d.victim === loser && d.killer.name === 'Russian roulette'));
    assert.ok(!loser.alive && winner.alive);
    if (loser === a) died++; else won++;
  }
  assert.ok(died > 5 && won > 5, 'either way');
});

test('Russian roulette: one spin each, and you can walk out — without your bet; the house\'s lot play too', () => {
  const { at, guest, act, sit, wait } = floor(), t = at('roulette'), a = guest(t), b = guest(t);
  sit(a, t, { vs: 'player' });
  act(b, t, 'join');
  const g = t.game, first = g.seats[0].p, other = first === a ? b : a;
  assert.equal(act(first, t, 'spin'), null);
  assert.equal(act(first, t, 'spin'), 'spun_already');
  assert.equal(act(first, t, 'fold'), null);
  assert.deepEqual([first.alive, first.cash, other.cash], [true, 900, 1100]);
  wait(C.clearSec + 1);
  assert.equal(t.game, null, 'the table\'s free again');
  assert.equal(sit(a, t, { seats: 6 }), null);
  assert.equal(t.game.seats.length, 6);
  for (let i = 0; i < 400 && t.game?.phase === 'playing'; i++) { const s = t.game.seats[t.game.turn]; if (s.p) act(a, t, 'fold'); else wait(0.5); }
  assert.equal(t.game.phase, 'over');
  assert.ok(t.game.seats.filter((s) => !s.out).length === 1);
});

test('however much you win, the house plays on', () => {
  const { at, guest, act, sit, wait } = floor(), t = at('memory'), p = guest(t, 20000);
  sit(p, t, { bet: 5000, level: 2 });
  wait(C.readySec + 0.1);
  const { deck } = t.game;
  for (let f = 1; f <= deck.length / 2; f++) deck.forEach((c, i) => { if (c === f) act(p, t, 'flip', { i }); });
  assert.equal(p.cash, 15000 + 5000 * C.memory[2].pays[1]);
  assert.equal(sit(p, t, { bet: 5000, level: 2 }), null);
});

test('what the browser may send', () => {
  const read = (m) => decodeClientMessage(JSON.stringify({ t: 'casino', table: 1, ...m })).msg ?? null;
  assert.ok(read({ a: 'open' }) && read({ a: 'sit', bet: 100, vs: 'house', level: 1, side: 2, seats: 3 }) && read({ a: 'throw', x: 0.1, y: 0, at: 1, n: 2 }));
  for (const bad of [{ a: 'cheat' }, { a: 'sit', bet: -5, vs: 'house', level: 0, side: 1, seats: 2 }, { a: 'move', from: 1, to: 500 }, { a: 'throw', x: 'a', y: 0, at: 1, n: 1 }, { a: 'flip', i: 1.5 }, { a: 'open', table: 'x' }]) assert.equal(read(bad), null);
});

// ---- poker, the wheel and the slots ------------------------------------------------------------------------

const card = (s) => '23456789TJQKA'.indexOf(s[0]) + 13 * 'shdc'.indexOf(s[1]);
const cards = (s) => s.split(' ').map(card);

test('poker hands: each beats the one below it, kickers count, and a tie is a tie', () => {
  const best = ['As Ks Qs Js Ts 2h 3d', '9s 8s 7s 6s 5s Ah Ad', 'As 2s 3s 4s 5s Kd Kh', '4s 4h 4d 4c Kd Qd 2s', '7s 7h 7d Kc Kd 2h 3h', 'As Js 9s 5s 2s Kh Qd', 'Ts Jh Qd Kc As 2h 2d', 'As 2h 3d 4c 5s Kh 9d',
    '8s 8h 8d Kc 4d 2h 3s', 'As Ah Kd Kc 9s 9h 2d', 'As Ah Kd Qc 9s 4h 2d', 'As Kh Jd 9c 7s 4h 2d'];
  const names = ['Royal flush', 'Straight flush, nine high', 'Straight flush, five high', 'Four fours', 'Full house, sevens over kings', 'Flush, ace high', 'Straight, ace high', 'Straight, five high', 'Three eights', 'Two pair, aces and kings', 'Pair of aces', 'Ace high'];
  const points = best.map((h) => poker.score(cards(h)));
  assert.deepEqual(points.map(poker.handName), names);
  for (let i = 1; i < points.length; i++) assert.ok(points[i - 1] > points[i], names[i]);
  assert.ok(poker.score(cards('As Ah Kd 7c 5s 4h 2d')) > poker.score(cards('Ad Ac Qd Jc Ts 4h 2d')), 'the kicker');
  assert.equal(poker.score(cards('As Ks 9d 9c 5s 5h 2d')), poker.score(cards('Ah Qd 9d 9c 5s 5h 2d')), 'the same five');
  assert.equal(poker.score(cards('Ks Kh Kd Qs Qh Qd 2c')), poker.score(cards('Ks Kh Kd Qs Qh 3d 2c')), 'two threes make a full house');
});

test('poker: side pots, a bet nobody can match comes back, and blinds go round', () => {
  const table = (chips) => ({ seats: chips.map((c) => ({ chips: c })), button: -1, sb: 1, bb: 2 });
  const g = table([50, 200, 500]);
  assert.ok(poker.deal(g));
  assert.deepEqual([g.button, g.turn, g.seats.map((s) => s.bet)], [0, 0, [0, 1, 2]]);
  g.seats[0].cards = cards('As Ah'); g.seats[1].cards = cards('Ks Kh'); g.seats[2].cards = cards('7s 2h');
  g.deck = cards('3c 9d 8d 4c Jd');
  assert.equal(poker.act(g, 1, 'call'), false, 'not their turn');
  assert.equal(poker.act(g, 0, 'raise', 3), false, 'too little');
  assert.equal(poker.act(g, 0, 'check'), false);
  assert.ok(poker.act(g, 0, 'raise', 50) && poker.act(g, 1, 'raise', 200) && poker.act(g, 2, 'raise', 500));
  assert.equal(g.stage, 'runout');
  while (g.stage === 'runout') poker.runOut(g);
  assert.deepEqual(g.seats.map((s) => s.chips), [150, 300, 300], 'aces take the first pot, kings the second, and 300 comes back');
  assert.deepEqual(g.won, [[0, 150], [1, 300]]);
  const two = table([100, 100]);
  poker.deal(two);
  assert.deepEqual([two.button, two.turn], [0, 0], 'just two: the button posts the small blind and speaks first');
  assert.ok(poker.act(two, 0, 'call'));
  assert.equal(two.turn, 1, 'the big blind may still raise');
  assert.ok(poker.act(two, 1, 'check'));
  assert.deepEqual([two.board.length, two.turn], [3, 1]);
  assert.ok(poker.act(two, 1, 'raise', 10) && poker.act(two, 0, 'fold'));
  assert.deepEqual([two.stage, two.shown, two.seats.map((s) => s.chips)], ['done', false, [98, 102]], 'no need to show');
});

test('poker: thousands of hands between the regulars, and never a rouble too many', () => {
  const g = { seats: Array.from({ length: 6 }, () => ({ chips: 200, temper: poker.temper() })), button: -1, sb: 2, bb: 4 };
  let hands = 0, shown = 0;
  for (let h = 0; h < 400 && poker.deal(g); h++) {
    for (let n = 0; g.stage !== 'done'; n++) {
      assert.ok(n < 200, 'a hand ends');
      if (g.stage === 'runout') { poker.runOut(g); continue; }
      const i = g.turn, [what, to] = poker.decide(g, i);
      assert.ok(poker.act(g, i, what, to), `${what} ${to} ${JSON.stringify(poker.options(g, g.seats[i]))}`);
    }
    hands++;
    shown += g.shown ? 1 : 0;
    assert.equal(g.seats.reduce((s, x) => s + x.chips, 0), 1200);
    assert.ok(g.seats.every((s) => Number.isInteger(s.chips) && s.chips >= 0));
    for (const s of g.seats) if (h % 10 === 9) s.chips = 200;
  }
  assert.ok(hands > 100 && shown > hands * 0.1 && shown < hands * 0.95, `${shown} of ${hands} shown`);
});

test('poker at the table: your chips are your money, nobody sees your cards, and you can always get up', () => {
  const { casino, at, guest, act, sit, wait } = floor(), t = at('poker'), p = guest(t, 1000);
  assert.equal(sit(p, t, { bet: 500, seats: 4 }), null);
  assert.equal(p.cash, 500);
  const g = t.game, seat = () => t.game.seats.find((s) => s.p === p);
  assert.equal(g.seats.length, 4);
  assert.equal(seat().chips + seat().put, 500);
  const v = casino.view(p);
  assert.ok(v.seats[v.me].cards.every((c) => c >= 0) && v.seats.every((s, i) => i === v.me || s.cards.every((c) => c === -1)));
  assert.ok(!JSON.stringify(v).includes('deck'));
  // A friend sits down in place of a regular at the next hand.
  const f = guest(t, 600);
  assert.equal(act(f, t, 'open'), null);
  assert.equal(act(f, t, 'join'), null);
  assert.deepEqual([f.cash, casino.view(f).queued, casino.view(f).seats.every((s) => !s.cards || s.cards.every((c) => c === -1))], [100, true, true]);
  for (let i = 0; i < 400 && !t.game.seats.some((s) => s.p === f); i++) { if (t.game.turn >= 0 && t.game.seats[t.game.turn].p) act(p, t, casino.view(p).may?.need ? 'fold' : 'check'); wait(0.5); }
  assert.equal(t.game.seats.filter((s) => s.p).length, 2);
  assert.equal(t.game.seats.length, 4);
  const had = seat().chips;
  act(p, t, 'close');
  assert.equal(p.cash, 500 + had, 'up with what was in front of them');
  const fs = t.game.seats.find((s) => s.p === f), left = fs.chips;
  casino.leaving(f);
  assert.equal(f.cash, 100 + left);
  assert.equal(t.game, null, 'nobody left: the regulars go back to the bar');
});

test('poker between friends: it starts when there are two, a player asleep is folded and then shown the door', () => {
  const { at, guest, act, sit, wait } = floor(), t = at('poker'), a = guest(t), b = guest(t);
  assert.equal(sit(a, t, { vs: 'player', seats: 6 }), null);
  assert.equal(act(a, t, 'begin'), 'need_company');
  assert.equal(act(b, t, 'join'), null);
  assert.equal(act(a, t, 'begin'), null);
  assert.equal(t.game.seats.length, 2, 'no regulars');
  wait(C.poker.turnSec * 4 + C.poker.showSec * 4);
  const seats = t.game?.seats ?? [];
  assert.ok(seats.filter((s) => !s.left).length < 2);
  for (const p of [a, b]) act(p, t, 'close');
  assert.equal(a.cash + b.cash, 2000, 'and nothing went missing');
  assert.equal(t.game, null);
});

test('poker: out of chips, buy in again or stay out', () => {
  const { at, guest, act, sit, wait, casino } = floor(), t = at('poker'), p = guest(t, 250);
  sit(p, t, { seats: 2 });
  const seat = () => t.game.seats.find((s) => s.p === p);
  assert.equal(act(p, t, 'rebuy'), 'not_now');
  Object.assign(t.game, { stage: 'done', until: 0 });
  seat().chips = 0;
  wait(3);
  assert.equal(t.game.stage, 'idle');
  assert.equal(act(p, t, 'rebuy'), null);
  assert.deepEqual([p.cash, seat().chips], [50, 100]);
  wait(1.2);
  assert.notEqual(t.game.stage, 'idle');
  seat().chips = 0; seat().cards = null;
  assert.equal(act(p, t, 'rebuy'), 'no_money');
  assert.ok(casino.view(p));
});

test('the wheel: every bet is worth the same in the long run, and the house has the zero', () => {
  for (let spot = 0; spot < chance.SPOTS.count; spot++) {
    let back = 0;
    for (let n = 0; n < 37; n++) if (chance.covers(spot, n)) back += chance.returns(spot);
    assert.equal(back, 36, `spot ${spot}`);
  }
  assert.equal(new Set(chance.WHEEL).size, 37);
  assert.ok(chance.WHEEL.every((n, i) => !n || !chance.WHEEL[(i + 1) % 37] || chance.RED.has(n) !== chance.RED.has(chance.WHEEL[(i + 1) % 37])), 'red and black by turns');
});

test('the wheel: everyone bets, it spins when all are ready or the time\'s up, and pays what it should', () => {
  const { casino, at, guest, act, wait } = floor(), t = at('wheel'), a = guest(t, 1000), b = guest(t, 1000);
  assert.equal(act(a, t, 'spin'), 'not_now');
  assert.equal(act(a, t, 'bet', { i: 37, bet: 100 }), null);
  assert.equal(act(a, t, 'bet', { i: 38, bet: 100 }), null);
  assert.equal(act(a, t, 'bet', { i: 7, bet: 500 }), null);
  assert.equal(act(a, t, 'bet', { i: 7, bet: 50 }), 'table_most');
  assert.equal(act(a, t, 'bet', { i: 0, bet: 500 }), 'no_money');
  assert.equal(a.cash, 300);
  assert.equal(act(a, t, 'clear'), null);
  assert.equal(a.cash, 1000, 'all back');
  for (const i of [37, 38]) act(a, t, 'bet', { i, bet: 100 });
  act(b, t, 'bet', { i: 43, bet: 250 });
  assert.equal(act(a, t, 'spin'), null);
  assert.deepEqual([t.wheel.phase, casino.view(a).number, casino.view(a).waiting], ['bets', null, 1], 'b isn\'t ready');
  act(b, t, 'spin');
  assert.equal(t.wheel.phase, 'spin');
  assert.equal(act(b, t, 'bet', { i: 1, bet: 50 }), 'not_now', 'no more bets');
  t.wheel.number = 8;
  wait(C.wheel.spinSec + 0.1);
  assert.deepEqual([a.cash, b.cash], [1000, 1500]);
  casino.leaving(b);
  assert.equal(b.cash, 1500, 'not paid twice');
  wait(C.wheel.showSec + 0.1);
  assert.deepEqual([t.wheel.phase, casino.view(a).bets, casino.view(a).past], ['bets', [], [8]]);
  // Time runs out for whoever's slow; walking off takes your bet back; logging off while it turns still pays.
  act(a, t, 'bet', { i: 37, bet: 100 });
  act(a, t, 'close');
  assert.deepEqual([a.cash, t.wheel.until], [1000, 0]);
  act(a, t, 'bet', { i: 37, bet: 100 });
  wait(C.wheel.betSec + 0.1);
  assert.equal(t.wheel.phase, 'spin');
  t.wheel.number = 1;
  casino.leaving(a);
  assert.equal(a.cash, 1100);
  wait(C.wheel.spinSec + 0.1);
  assert.equal(a.cash, 1100);
});

test('the slots: a little less comes out than goes in; you\'re paid when the reels stop', () => {
  const back = chance.slotReturn();
  assert.ok(back > 0.9 && back < 0.97, String(back));
  assert.deepEqual([[0, 0, 0], [5, 5, 5], [0, 0, 3], [0, 1, 0], [0, 1, 2], [1, 2, 3]].map(chance.slotPays), [5, 500, 2, 2, 0, 0]);
  const { casino, at, guest, act, wait } = floor(), t = at('slots'), a = guest(t, 1000), b = guest(t, 1000);
  assert.equal(act(a, t, 'pull', { bet: 77 }), 'not_now');
  assert.equal(act(a, t, 'pull', { bet: 100 }), null);
  assert.equal(act(a, t, 'pull', { bet: 100 }), 'not_now', 'one at a time');
  assert.equal(act(b, t, 'pull', { bet: 100 }), null, 'each at their own machine');
  assert.equal(a.cash, 900);
  t.spins.get(a).won = 500;
  wait(C.slots.spinSec + 0.1);
  assert.deepEqual([a.cash, casino.view(a).spin.done], [1400, true]);
  act(a, t, 'pull', { bet: 100 });
  t.spins.get(a).won = 250;
  casino.leaving(a);
  assert.equal(a.cash, 1550, 'logged off with the reels still turning');
  assert.equal(sitAt(casino, b, t), 'not_now');
});
const sitAt = (casino, p, t) => casino.action(p, { a: 'sit', table: t.id, bet: 100, vs: 'house', level: 0, side: 1, seats: 2 });

test('what the browser may send to the new tables', () => {
  const read = (m) => decodeClientMessage(JSON.stringify({ t: 'casino', table: 1, ...m })).msg ?? null;
  assert.ok(read({ a: 'raise', to: 40 }) && read({ a: 'bet', i: 48, bet: 100 }) && read({ a: 'pull', bet: 10 }) && read({ a: 'pull' }) && read({ a: 'rebuy' }) && read({ a: 'clear' }) && read({ a: 'check' }));
  for (const bad of [{ a: 'raise' }, { a: 'raise', to: 1.5 }, { a: 'raise', to: -4 }, { a: 'bet', i: 49, bet: 100 }, { a: 'bet', i: 3, bet: -100 }, { a: 'pull', bet: 0.5 }]) assert.equal(read(bad), null);
});
