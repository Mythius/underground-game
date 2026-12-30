import { config } from '../config.js';
import { NAMES } from '../smalltalk.js';
import { SPOTS, covers, returns, slotPays, spinReels } from './chance.js';
import * as poker from './poker.js';
import * as tafl from './tafl.js';

// The casino (КАЗИНО), in town. Walk up to a table and press E. Memory (pairs against the clock), darts and Hnefatafl
// on the floor, against one of the house's players or someone you know; Russian roulette in the room behind the curtain,
// where whoever loses is dead, like any other death, and the last one alive takes the pot. Texas hold'em (poker.js) with
// the regulars or friends, for chips you may get up with whenever you like. A roulette wheel anyone standing round it bets
// on at once, and slot machines, each player at their own (chance.js).
//
// Everything's decided here: the browser never sees a card that's face down, or where the bullet is. A table has one
// game at a time (table.game):
//   { phase: 'waiting' | 'playing' | 'over', bet, vs: 'house' | 'player', level, seats, turn, until, result, …the game's own }
//   seat: { p (the player), npc (a name), out, … }
// Two kinds have no game: the wheel keeps table.wheel, the slots table.spins (see below).
// Money goes from your cash first and then the bank; what you win is cash in your hand, so mind who's outside.

const KINDS = { memotable: 'memory', dartboard: 'darts', tafltable: 'tafl', roulettetable: 'roulette', pokertable: 'poker', wheeltable: 'wheel', slots: 'slots' };
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const shuffle = (list) => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
const round2 = (v) => Math.round(v * 100) / 100;

// ---- darts: the board's radius (to the outside of the doubles) is 1 ----------------------------------

const RING = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
export const BOARD = { bull: 0.055, outer: 0.12, triple: [0.55, 0.635], double: [0.91, 1] };
/** What a dart at (x, y) scores: [points, what it's called]. */
export function dartScore(x, y) {
  const r = Math.hypot(x, y);
  if (r <= BOARD.bull) return [50, 'Bull'];
  if (r <= BOARD.outer) return [25, 'Outer bull'];
  if (r > 1) return [0, 'Miss'];
  const n = RING[Math.floor(((Math.atan2(x, -y) / (Math.PI * 2) + 1 + 1 / 40) % 1) * 20)];
  if (r >= BOARD.triple[0] && r <= BOARD.triple[1]) return [n * 3, `Triple ${n}`];
  if (r >= BOARD.double[0]) return [n * 2, `Double ${n}`];
  return [n, String(n)];
}
/** Your hand sways: how far off your aim it is `t` seconds after picking the dart up. (Keep in sync with public/index.html.) */
export function swayAt([ax, fx, px, ay, fy, py], t) {
  return [ax * (0.7 * Math.sin(fx * t + px) + 0.3 * Math.sin(fx * 2.3 * t + py)), ay * (0.7 * Math.sin(fy * t + py) + 0.3 * Math.sin(fy * 1.9 * t + px))];
}

export class Casino {
  constructor(world) {
    this.world = world;
    this.building = world.buildings.find((b) => b.type === 'casino') ?? null;
    const things = this.building ? [...this.building.walls, ...(this.building.decor ?? [])].filter((d) => KINDS[d.prop]) : [];
    this.tables = things.map((d, id) => ({ id, kind: KINDS[d.prop], x: d.x + d.w / 2, y: d.y + d.h / 2, w: d.w, h: d.h, game: null, version: 0, ...(d.prop === 'wheeltable' ? { wheel: { phase: 'bets', until: 0, bets: new Map(), ready: new Set(), won: new Map(), number: null, past: [], n: 0 } } : d.prop === 'slots' ? { spins: new Map() } : {}) }));
    this.kills = []; // who shot themselves (the World takes them away)
    this.bangs = []; // { x, y } for everyone near
  }

  get time() {
    return this.world.economy.time;
  }

  /** For the welcome message. */
  describe() {
    return { tables: this.tables.map(({ id, kind, x, y, w, h }) => ({ id, kind, x, y, w, h })), building: this.building?.id ?? null };
  }

  /** What anyone can see across the room: [table, phase, bet, [names]] for each table in use. */
  overview() {
    return this.tables.flatMap((t) => (t.game && t.game.phase !== 'over' ? [[t.id, t.game.stage === 'idle' && t.game.vs === 'player' ? 'waiting' : t.game.phase, t.game.bet, t.game.seats.map((s) => [this.#name(s), s.p ? 1 : 0, s.out ? 1 : 0])]] : []));
  }

  #name(seat) {
    return seat.p ? seat.name : seat.npc;
  }

  near(p, t) {
    const dx = Math.max(Math.abs(p.x - t.x) - t.w / 2, 0), dy = Math.max(Math.abs(p.y - t.y) - t.h / 2, 0);
    return Math.hypot(dx, dy) < config.casino.reach + p.radius;
  }

  // ---- money -----------------------------------------------------------------------------------------

  #take(p, amount) {
    const cash = Math.max(0, Math.floor(p.cash)), bank = Math.max(0, Math.floor(p.account?.bank ?? 0));
    if (cash + bank < amount) return false;
    const fromCash = Math.min(cash, amount);
    p.cash -= fromCash;
    if (amount > fromCash) {
      p.account.bank -= amount - fromCash;
      this.world.onBankChange?.(p.account);
    }
    return true;
  }

  // ---- sitting down, joining, leaving -------------------------------------------------------------------

  /** Everything a player does at a table. Returns an error, or null. */
  action(p, msg) {
    if (msg.a === 'close') { this.#walkAway(p); return null; }
    const t = this.tables[msg.table];
    if (!t || !this.near(p, t)) return 'too_far';
    if (p.vehicle || p.jailed || p.robbing) return 'busy';
    if (p.atTable && p.atTable !== t) this.#walkAway(p);
    p.atTable = t;
    const g = t.game, seat = this.#seatOf(g, p);
    let error = null;
    if (msg.a === 'open') { /* just looking */ }
    else if (t.wheel) error = this.#atWheel(t, p, msg);
    else if (t.spins) error = msg.a === 'pull' ? this.#pullLever(t, p, msg.bet) : 'not_now';
    else if (msg.a === 'sit') error = this.#sit(t, p, msg);
    else if (msg.a === 'join') error = this.#join(t, p);
    else if (msg.a === 'begin') error = !g || g.phase !== 'waiting' || g.seats[0].p !== p ? 'not_now' : t.kind === 'poker' ? this.#beginPoker(t) : t.kind !== 'roulette' ? 'not_now' : this.#beginRoulette(t);
    else if (msg.a === 'leave') { if (seat) this.#quit(t, seat); }
    else if (!seat || g.phase !== 'playing') error = 'not_now';
    else if (t.kind === 'poker') error = this.#pokerMove(t, seat, msg);
    else if (msg.a === 'flip' && t.kind === 'memory') error = this.#flip(g, seat, msg.i);
    else if (msg.a === 'throw' && t.kind === 'darts') error = this.#throw(t, seat, msg);
    else if (msg.a === 'move' && t.kind === 'tafl') error = this.#move(t, seat, msg.from, msg.to);
    else if (['pull', 'spin', 'fold'].includes(msg.a) && t.kind === 'roulette') error = this.#trigger(t, seat, msg.a);
    else error = 'not_now';
    t.version++;
    return error;
  }

  #sit(t, p, { bet, vs, level = 0, side = 1, seats = 2 }) {
    const c = config.casino;
    if (t.game && t.game.phase !== 'over') return 'table_taken';
    if (!c.bets.includes(bet)) return 'not_now';
    const house = vs === 'house';
    if (!this.#take(p, bet)) return 'no_money';
    const me = { p, name: p.name, side };
    t.game = { phase: 'waiting', bet, vs: house ? 'house' : 'player', level, seats: [me], size: t.kind === 'roulette' || t.kind === 'poker' ? Math.max(2, Math.min(c[t.kind].seats, seats)) : 2, turn: 0, until: 0, result: null, serial: (t.serial = (t.serial ?? 0) + 1) };
    if (t.kind === 'roulette') { // the house fills the chairs, or you wait for company
      if (house) { while (t.game.seats.length < t.game.size) this.#npc(t.game); return this.#beginRoulette(t); }
      return null;
    }
    if (t.kind === 'poker') {
      me.chips = bet;
      return house ? this.#beginPoker(t) : null;
    }
    if (!house) return null;
    if (t.kind !== 'memory') { this.#npc(t.game); t.game.seats[1].side = 3 - side; }
    this.#begin(t);
    return null;
  }

  #npc(g, more = {}) {
    const names = NAMES.filter((n) => !g.seats.some((s) => s.npc === n));
    g.seats.push({ npc: pick(names), ...more });
  }

  #seatOf(g, p) {
    return g?.seats.find((s) => s.p === p && !s.left) ?? g?.queue?.find((s) => s.p === p);
  }

  #join(t, p) {
    const g = t.game;
    if (t.kind === 'poker' && g?.phase === 'playing') return this.#queue(g, p);
    if (!g || g.phase !== 'waiting' || g.seats.some((s) => s.p === p) || g.seats.length >= g.size) return 'table_taken';
    if (!this.#take(p, g.bet)) return 'no_money';
    g.seats.push({ p, name: p.name, side: 3 - (g.seats[0].side ?? 1) });
    if (t.kind === 'poker') {
      g.seats.at(-1).chips = g.bet;
      if (g.seats.length === g.size) this.#beginPoker(t);
    } else if (t.kind !== 'roulette') this.#begin(t);
    else if (g.seats.length === g.size) this.#beginRoulette(t);
    return null;
  }

  /** p's left the table (closed it, walked off, died, was arrested…). */
  #walkAway(p) {
    const t = p.atTable;
    p.atTable = null;
    if (t?.wheel) this.#fromWheel(t, p);
    const seat = this.#seatOf(t?.game, p);
    if (seat && t.game.phase !== 'over') this.#quit(t, seat);
  }

  /** p's going from this world (logging off, or dead): what's theirs in here is cash again, before that's counted. */
  leaving(p) {
    this.#walkAway(p);
    for (const t of this.tables) {
      if (t.wheel?.phase === 'spin' && t.wheel.bets.has(p)) { p.cash += this.#wheelPays(t.wheel, p); t.wheel.bets.delete(p); }
      const spin = t.spins?.get(p);
      if (spin && !spin.paid) p.cash += spin.won;
      t.spins?.delete(p);
    }
  }

  /** Up from the table: the bet back if nothing had started, otherwise it's lost. */
  #quit(t, seat) {
    const g = t.game;
    t.version++;
    if (g.phase === 'waiting') {
      seat.p.cash += g.bet;
      g.seats.splice(g.seats.indexOf(seat), 1);
      if (!g.seats.length) t.game = null;
      return;
    }
    if (g.phase !== 'playing') return;
    if (t.kind === 'poker') return this.#cashOut(t, seat);
    seat.left = true;
    if (t.kind === 'roulette') this.#outOf(t, seat, 'folded');
    else this.#finish(t, g.seats.find((s) => s !== seat) ?? null, 'left');
  }

  // ---- the start and the end of a game --------------------------------------------------------------------

  #begin(t) {
    const g = t.game, c = config.casino;
    g.phase = 'playing';
    if (t.kind === 'memory') {
      const rule = c.memory[g.level];
      g.deck = shuffle(Array.from({ length: rule.pairs * 2 }, (_, i) => (i >> 1) + 1)); // (the same one for both, if there are two)
      g.sec = rule.sec;
      g.ends = this.time + rule.sec + c.readySec;
      for (const s of g.seats) Object.assign(s, { found: new Set(), up: [], shutAt: 0, pairs: 0 });
    } else if (t.kind === 'darts') {
      g.turn = Math.random() < 0.5 ? 0 : 1;
      g.first = g.turn;
      for (const s of g.seats) Object.assign(s, { score: 0, turns: 0, darts: [] });
      g.last = null;
      this.#handDart(g);
    } else {
      g.board = tafl.newBoard();
      g.turn = g.seats.findIndex((s) => s.side === 1); // the attackers move first
      g.seen = new Map();
      g.last = null;
      g.until = this.time + c.tafl.moveSec;
    }
  }

  /** It's over: `winner` (a seat, or null for the house) takes the money; 'draw' gives the bets back. */
  #finish(t, winner, how) {
    const g = t.game, c = config.casino;
    if (g.phase === 'over') return;
    g.phase = 'over';
    g.clearAt = this.time + c.clearSec;
    g.think = null;
    const players = g.seats.filter((s) => s.p);
    let won = 0;
    if (winner === 'draw') for (const s of players) if (s.p.alive) s.p.cash += g.bet;
    if (winner?.p?.alive) {
      if (t.kind === 'roulette') won = g.bet * g.seats.length;
      else if (g.vs === 'player') won = g.bet * 2;
      else won = Math.round(g.bet * this.#pays(t));
      winner.p.cash += won;
    }
    g.result = { how, won, draw: winner === 'draw', winner: winner && winner !== 'draw' ? this.#name(winner) : null, seat: g.seats.indexOf(winner) };
    t.version++;
  }

  /** How many times the bet the house pays for what p's just won. */
  #pays(t) {
    const g = t.game, c = config.casino;
    if (t.kind === 'darts') return c.darts.pays[g.level];
    if (t.kind === 'tafl') return c.tafl.pays[g.seats[0].side === 1 ? 'attack' : 'defend'][g.level];
    const rule = c.memory[g.level], left = Math.max(0, g.ends - this.time) / rule.sec; // memory: more, the more time was left
    return round2(rule.pays[0] + (rule.pays[1] - rule.pays[0]) * Math.min(1, left / c.quick));
  }

  // ---- memory --------------------------------------------------------------------------------------------

  #flip(g, s, i) {
    if (!(i >= 0 && i < g.deck.length) || s.found.has(i) || this.time < g.ends - g.sec) return null;
    if (s.up.length === 2) s.up = []; // (they didn't match: back they go)
    if (s.up.includes(i)) return null;
    s.up.push(i);
    s.shutAt = this.time + config.casino.showSec;
    if (s.up.length < 2 || g.deck[s.up[0]] !== g.deck[s.up[1]]) return null;
    for (const k of s.up) s.found.add(k);
    s.up = [];
    s.pairs++;
    if (s.pairs === g.deck.length / 2) this.#finish(this.tables.find((t) => t.game === g), s, 'all');
    return null;
  }

  #stepMemory(t, g) {
    for (const s of g.seats) if (s.up.length === 2 && this.time > s.shutAt) { s.up = []; t.version++; }
    if (this.time < g.ends) return;
    if (g.seats.length === 1) return this.#finish(t, null, 'time');
    const [a, b] = g.seats;
    this.#finish(t, a.pairs === b.pairs ? 'draw' : a.pairs > b.pairs ? a : b, 'time');
  }

  // ---- darts ---------------------------------------------------------------------------------------------

  /** The next dart, into the hand of whoever's turn it is. */
  #handDart(g) {
    const c = config.casino.darts, s = g.seats[g.turn], tipsy = s.p?.buzz > 0 ? c.tipsy : 1, r = () => 0.8 + Math.random() * 0.4;
    g.dart = (g.dart ?? 0) + 1;
    g.sway = [c.sway * tipsy * r(), 2.1 * r(), Math.random() * 6.28, c.sway * tipsy * r(), 2.7 * r(), Math.random() * 6.28].map((v) => Math.round(v * 1000) / 1000);
    g.handed = this.time;
    g.until = this.time + (s.p ? c.throwSec : 0.9 + Math.random() * 0.7);
  }

  #throw(t, s, { x, y, at, n }) {
    const g = t.game;
    if (g.seats[g.turn] !== s || n !== g.dart) return null; // (an old click)
    const gone = this.time - g.handed;
    const when = Math.max(gone - config.skill.lagSec, Math.min(gone + 0.2, at));
    const [dx, dy] = swayAt(g.sway, when), scatter = () => (Math.random() - 0.5) * config.casino.darts.scatter;
    this.#dartIn(t, Math.max(-1.3, Math.min(1.3, x)) + dx + scatter(), Math.max(-1.3, Math.min(1.3, y)) + dy + scatter());
    return null;
  }

  #dartIn(t, x, y) {
    const g = t.game, c = config.casino.darts, s = g.seats[g.turn], [points, name] = dartScore(x, y);
    if (s.darts.length >= 3) s.darts = [];
    s.darts.push([round2(x), round2(y), points, name]);
    s.score += points;
    g.last = [g.turn, points, name];
    if (s.darts.length === 3) {
      s.turns++;
      const other = g.seats[1 - g.turn];
      if (s.turns >= c.turns && s.turns === other.turns && s.score !== other.score) return this.#finish(t, s.score > other.score ? s : other, 'score'); // (level: one more turn each)
      g.turn = 1 - g.turn;
      g.seats[g.turn].darts = [];
    }
    this.#handDart(g);
    t.version++;
  }

  #stepDarts(t, g) {
    if (this.time < g.until) return;
    const s = g.seats[g.turn];
    if (s.p) return this.#dartIn(t, 9, 9); // (took too long: that one's on the floor)
    const err = config.casino.darts.house[g.level], a = Math.random() * 6.28, r = err * Math.sqrt(-2 * Math.log(1 - Math.random()));
    this.#dartIn(t, Math.cos(a) * r, -0.59 + Math.sin(a) * r); // the house goes for the triple twenty
  }

  // ---- Hnefatafl -----------------------------------------------------------------------------------------

  #move(t, s, from, to) {
    const g = t.game;
    if (g.seats[g.turn] !== s) return 'not_your_turn';
    if (tafl.sideOf(g.board[from]) !== s.side || !tafl.movesFrom(g.board, from).includes(to)) return 'bad_move';
    this.#play(t, from, to);
    return null;
  }

  #play(t, from, to) {
    const g = t.game, s = g.seats[g.turn], other = g.seats[1 - g.turn];
    const { taken, win } = tafl.play(g.board, from, to);
    g.last = [from, to, taken];
    g.think = null;
    t.version++;
    if (win) return this.#finish(t, g.seats.find((x) => x.side === win), win === 2 ? (g.board.includes(1) ? 'corner' : 'taken') : 'king');
    if (s.side === 1 && tafl.shutIn(g.board)) return this.#finish(t, s, 'shut');
    const key = g.board.join('') + g.turn, times = (g.seen.get(key) ?? 0) + 1;
    g.seen.set(key, times);
    if (times >= 3) return this.#finish(t, 'draw', 'repeat');
    g.turn = 1 - g.turn;
    g.until = this.time + config.casino.tafl.moveSec;
    if (!tafl.allMoves(g.board, other.side).length) this.#finish(t, s, 'stuck');
  }

  #stepTafl(t, g) {
    const s = g.seats[g.turn], c = config.casino.tafl;
    if (s.p) { if (this.time > g.until) this.#finish(t, g.seats[1 - g.turn], 'slow'); return; }
    // The house thinks a little each step (never long enough to hold the town up), for a few seconds at most.
    g.think ??= { it: tafl.think(g.board, s.side, g.level), choice: null, spent: 0, from: this.time };
    const k = g.think, start = performance.now();
    while (!k.done && performance.now() - start < c.thinkMs) {
      const r = k.it.next();
      if (r.done) { k.done = true; k.choice = r.value; } else if (r.value?.choice) k.choice = r.value.choice;
    }
    k.spent += performance.now() - start;
    if (!k.done && k.spent > c.thinkMost && k.choice) k.done = true;
    if (!k.done || this.time < k.from + c.pauseSec) return;
    if (k.choice) this.#play(t, ...k.choice);
    else this.#finish(t, g.seats[1 - g.turn], 'stuck');
  }

  // ---- Russian roulette ------------------------------------------------------------------------------------

  #beginRoulette(t) {
    const g = t.game;
    if (g.seats.length < 2) return 'need_company';
    g.phase = 'playing';
    g.size = g.seats.length;
    shuffle(g.seats);
    g.turn = 0;
    g.said = null;
    this.#load(g);
    this.#next(t, 0);
    return null;
  }

  /** One round in, and a spin. */
  #load(g) {
    g.bullet = Math.floor(Math.random() * 6);
    g.clicks = 0;
  }

  #next(t, turn) {
    const g = t.game;
    g.turn = turn;
    while (g.seats[g.turn].out) g.turn = (g.turn + 1) % g.seats.length;
    const c = config.casino.roulette;
    g.until = this.time + (g.seats[g.turn].p ? c.turnSec : c.pauseSec + Math.random() * 1.6);
    t.version++;
  }

  #trigger(t, s, what) {
    const g = t.game;
    if (g.seats[g.turn] !== s) return 'not_your_turn';
    if (what === 'fold') this.#outOf(t, s, 'folded');
    else if (what === 'spin') {
      if (s.spun) return 'spun_already';
      s.spun = true;
      this.#load(g);
      g.said = [g.turn, 'spin'];
      g.until += 5;
    } else if (g.clicks === g.bullet) {
      this.bangs.push({ x: t.x, y: t.y });
      this.#load(g);
      this.#outOf(t, s, 'dead');
    } else {
      g.clicks++;
      g.said = [g.turn, 'click'];
      this.#next(t, (g.turn + 1) % g.seats.length);
    }
    return null;
  }

  /** Dead, or up and out of the door with the bet left on the table. */
  #outOf(t, s, how) {
    const g = t.game, i = g.seats.indexOf(s);
    if (s.out) return;
    s.out = how;
    g.said = [i, how === 'dead' ? 'bang' : 'fold'];
    if (how === 'dead' && s.p?.alive) this.kills.push(s.p);
    const left = g.seats.filter((x) => !x.out);
    if (left.length === 1) this.#finish(t, left[0], how === 'dead' ? 'alive' : 'nerve');
    else if (g.turn === i) this.#next(t, (i + 1) % g.seats.length);
    t.version++;
  }

  #stepRoulette(t, g) {
    if (this.time < g.until) return;
    const s = g.seats[g.turn];
    if (s.p) return void this.#trigger(t, s, 'fold'); // (sat there too long: shown the door)
    const odds = 1 / (6 - g.clicks);
    if (!s.spun && Math.random() < (odds >= 0.5 ? 0.9 : odds > 0.3 ? 0.5 : 0)) { this.#trigger(t, s, 'spin'); g.until = this.time + config.casino.roulette.pauseSec; t.version++; return; }
    this.#trigger(t, s, odds === 1 || (odds >= 0.5 && Math.random() < 0.5) ? 'fold' : 'pull');
  }

  // ---- Texas hold'em ----------------------------------------------------------------------------------------
  // game: also { …poker.js's table, queue (friends who sit down at the next hand), hand (its number), stage: + 'idle' (too few with chips) }.
  // A seat's chips are roubles. They're the player's to walk off with, but what's in the pot stays there.

  #beginPoker(t) {
    const g = t.game, c = config.casino.poker;
    if (g.vs === 'player' && g.seats.length < 2) return 'need_company';
    g.phase = 'playing';
    g.bb = Math.max(2, Math.round(g.bet * c.blind / 2) * 2);
    g.sb = g.bb / 2;
    g.queue = [];
    g.hand = 0;
    if (g.vs === 'house') while (g.seats.length < g.size) this.#regular(g);
    shuffle(g.seats);
    g.button = Math.floor(Math.random() * g.seats.length);
    this.#dealPoker(t);
    return null;
  }

  #regular(g) {
    this.#npc(g, { chips: Math.round(g.bet * (0.7 + Math.random() * 0.8) / g.sb) * g.sb, temper: poker.temper() });
  }

  #queue(g, p) {
    if (this.#seatOf(g, p) || g.seats.filter((s) => s.p && !s.left).length + g.queue.length >= g.size) return 'table_taken';
    if (!this.#take(p, g.bet)) return 'no_money';
    g.queue.push({ p, name: p.name, side: 1, chips: g.bet });
    return null;
  }

  /** Between hands: who's gone, who's come; then the cards. */
  #dealPoker(t) {
    const g = t.game;
    const stays = (s) => (s.p ? !s.left : s.chips >= g.bb);
    let button = g.button;
    while (button >= 0 && !stays(g.seats[button])) button--; // (the button's gone home: it moves on from there)
    const from = g.seats[button];
    g.seats = g.seats.filter(stays);
    while (g.queue.length) {
      const npc = g.seats.findIndex((s) => !s.p);
      if (g.seats.length < g.size) g.seats.push(g.queue.shift());
      else if (npc >= 0) g.seats[npc] = g.queue.shift(); // one of the regulars makes room
      else break;
    }
    if (g.vs === 'house') while (g.seats.length < g.size) this.#regular(g);
    g.button = from ? g.seats.indexOf(from) : -1;
    t.version++;
    if (!g.seats.some((s) => s.p && s.chips > 0) || !poker.deal(g)) { // nobody to play, or nobody to play with
      for (const s of g.seats) Object.assign(s, { cards: null, bet: 0, put: 0, did: '' });
      Object.assign(g, { stage: 'idle', board: [], won: null, turn: -1, until: this.time + 1 });
      return;
    }
    g.hand++;
    this.#pokerClock(g);
  }

  #pokerClock(g) {
    const c = config.casino.poker, s = g.seats[g.turn];
    g.until = this.time + (g.stage === 'done' ? (g.shown ? c.showSec : c.foldSec) : g.stage === 'runout' ? c.streetSec : s.p ? c.turnSec : c.npcSec[0] + Math.random() * (c.npcSec[1] - c.npcSec[0]));
  }

  #pokerMove(t, s, { a, to }) {
    const g = t.game, i = g.seats.indexOf(s);
    if (a === 'rebuy') {
      if (s.chips > 0 || (poker.inHand(s) && g.stage !== 'done')) return 'not_now';
      if (!this.#take(s.p, g.bet)) return 'no_money';
      s.chips = g.bet;
      return null;
    }
    if (i < 0 || !['fold', 'check', 'call', 'raise'].includes(a)) return 'not_now';
    if (g.turn !== i) return 'not_your_turn';
    if (!poker.act(g, i, a, to)) return 'bad_bet';
    s.slow = 0;
    this.#pokerClock(g);
    return null;
  }

  /** Up from the poker table, chips back into cash. */
  #cashOut(t, s) {
    const g = t.game, i = g.seats.indexOf(s);
    if (i < 0) g.queue.splice(g.queue.indexOf(s), 1);
    else {
      const turn = g.turn, stage = g.stage;
      s.left = true;
      poker.leaveHand(g, i);
      if (g.turn !== turn || g.stage !== stage) this.#pokerClock(g);
    }
    s.p.cash += s.chips;
    s.chips = 0;
    if (!g.queue.length && !g.seats.some((x) => x.p && !x.left)) t.game = null;
  }

  #stepPoker(t, g) {
    if (this.time < g.until) return;
    if (g.stage === 'idle' || g.stage === 'done') return this.#dealPoker(t);
    t.version++;
    if (g.stage === 'runout') poker.runOut(g);
    else {
      const i = g.turn, s = g.seats[i];
      if (s.p) { // sat there too long: check or fold; twice running and they're asked to leave
        s.slow = (s.slow ?? 0) + 1;
        if (s.slow > 1) return this.#cashOut(t, s);
        if (!poker.act(g, i, 'check')) poker.act(g, i, 'fold');
      } else { const [what, to] = poker.decide(g, i); if (!poker.act(g, i, what, to) && !poker.act(g, i, 'check')) poker.act(g, i, 'fold'); }
    }
    this.#pokerClock(g);
  }

  #pokerView(g, p, out) {
    const mine = g.seats[out.me], done = g.stage === 'done';
    Object.assign(out, {
      stage: g.stage, hand: g.hand, button: g.button, board: g.board ?? [], pot: poker.potOf(g), blinds: [g.sb, g.bb], won: g.won ?? null, left: Math.max(0, round2(g.until - this.time)),
      queued: g.queue.some((s) => s.p === p), room: g.seats.filter((s) => s.p && !s.left).length + g.queue.length < g.size,
      may: mine && g.stage === 'bet' && g.turn === out.me ? poker.options(g, mine) : null,
      best: mine && poker.inHand(mine) && g.board?.length ? poker.handName(poker.score([...mine.cards, ...g.board])) : null,
    });
    g.seats.forEach((s, i) => Object.assign(out.seats[i], {
      chips: s.chips, bet: s.bet ?? 0, did: s.did ?? '', out: s.left ? 1 : 0, folded: Boolean(s.folded), hand: done && g.shown ? s.hand ?? null : null,
      cards: !s.cards ? null : i === out.me || (g.shown && !s.folded) ? s.cards : [-1, -1], // (-1: face down)
    }));
    return out;
  }

  // ---- the roulette wheel -----------------------------------------------------------------------------------
  // table.wheel: { phase: 'bets' | 'spin' | 'done', until (0: nobody's bet yet), bets: player -> spot -> roubles, ready, number, won, past, n }

  #atWheel(t, p, { a, i, bet }) {
    const w = t.wheel, c = config.casino.wheel;
    if (!['bet', 'clear', 'spin'].includes(a) || w.phase !== 'bets') return 'not_now';
    if (a === 'clear') { this.#fromWheel(t, p); return null; }
    if (a === 'spin') {
      if (!w.bets.has(p)) return 'not_now';
      w.ready.add(p);
      if ([...w.bets.keys()].every((q) => w.ready.has(q))) this.#spinWheel(t, w); // nobody left to wait for
      return null;
    }
    const mine = w.bets.get(p) ?? new Map(), on = mine.get(i) ?? 0;
    if (!config.casino.bets.includes(bet) || !(i >= 0 && i < SPOTS.count)) return 'not_now';
    if (on + bet > (i < 37 ? c.inside : c.outside)) return 'table_most';
    if (!this.#take(p, bet)) return 'no_money';
    mine.set(i, on + bet);
    w.bets.set(p, mine);
    w.ready.delete(p);
    if (!w.until) w.until = this.time + c.betSec;
    return null;
  }

  /** Bets back, if the wheel isn't turning. (If it is, they stay on.) */
  #fromWheel(t, p) {
    const w = t.wheel, mine = w.bets.get(p);
    if (!mine || w.phase !== 'bets') return;
    for (const amount of mine.values()) p.cash += amount;
    w.bets.delete(p);
    w.ready.delete(p);
    if (!w.bets.size) w.until = 0;
    t.version++;
  }

  #spinWheel(t, w) {
    w.phase = 'spin';
    w.number = Math.floor(Math.random() * 37);
    w.n++;
    w.until = this.time + config.casino.wheel.spinSec;
    t.version++;
  }

  #wheelPays(w, p) {
    return [...w.bets.get(p)].reduce((sum, [spot, amount]) => sum + (covers(spot, w.number) ? amount * returns(spot) : 0), 0);
  }

  #stepWheel(t, w) {
    if (!w.until || this.time < w.until) return;
    if (w.phase === 'bets') return this.#spinWheel(t, w);
    t.version++;
    if (w.phase === 'spin') {
      w.phase = 'done';
      w.until = this.time + config.casino.wheel.showSec;
      w.past = [w.number, ...w.past].slice(0, 12);
      for (const p of w.bets.keys()) { const won = this.#wheelPays(w, p); p.cash += won; w.won.set(p, won); }
      return;
    }
    Object.assign(w, { phase: 'bets', until: 0, bets: new Map(), ready: new Set(), won: new Map() });
  }

  #wheelView(w, p) {
    return {
      phase: w.phase, n: w.n, left: w.until ? Math.max(0, round2(w.until - this.time)) : 0, number: w.phase === 'bets' ? null : w.number, past: w.past,
      bets: [...(w.bets.get(p) ?? [])], others: [...w.bets].flatMap(([q, on]) => (q === p ? [] : [...on].map(([spot, amount]) => [q.name, spot, amount]))),
      ready: w.ready.has(p), waiting: [...w.bets.keys()].filter((q) => q !== p && !w.ready.has(q)).length, won: w.won.get(p) ?? null,
    };
  }

  // ---- the slot machines --------------------------------------------------------------------------------------
  // table.spins: player -> { n, bet, reels, won, until, paid }

  #pullLever(t, p, bet) {
    const c = config.casino.slots, was = t.spins.get(p);
    if (was && !was.paid) return 'not_now';
    if (!c.bets.includes(bet)) return 'not_now';
    if (!this.#take(p, bet)) return 'no_money';
    const reels = spinReels();
    t.spins.set(p, { n: (was?.n ?? 0) + 1, bet, reels, won: bet * slotPays(reels), until: this.time + c.spinSec, paid: false });
    return null;
  }

  #stepSlots(t) {
    for (const [p, s] of t.spins) {
      if (s.paid) { if (p.atTable !== t) t.spins.delete(p); continue; }
      if (this.time < s.until) continue;
      p.cash += s.won; // (once the reels have stopped)
      s.paid = true;
      t.version++;
    }
  }

  // ---- every step ------------------------------------------------------------------------------------------

  step() {
    for (const t of this.tables) {
      if (t.wheel) this.#stepWheel(t, t.wheel);
      if (t.spins) this.#stepSlots(t);
      const g = t.game;
      if (!g) continue;
      for (const s of [...g.seats, ...(g.queue ?? [])]) if (s.p && !s.left && !s.out && g.phase !== 'over' && !this.#here(s.p, t)) { if (s.p.atTable === t) s.p.atTable = null; this.#quit(t, s); }
      if (t.game !== g) continue;
      if (g.phase === 'playing') {
        if (t.kind === 'memory') this.#stepMemory(t, g);
        else if (t.kind === 'darts') this.#stepDarts(t, g);
        else if (t.kind === 'tafl') this.#stepTafl(t, g);
        else if (t.kind === 'poker') this.#stepPoker(t, g);
        else this.#stepRoulette(t, g);
      } else if (g.phase === 'over' && this.time > g.clearAt) { t.game = null; t.version++; }
    }
    for (const p of this.world.players.values()) if (p.atTable && !this.#here(p, p.atTable)) this.#walkAway(p);
  }

  #here(p, t) {
    return p.alive && !p.vehicle && !p.jailed && p.atTable === t && this.world.players.get(p.id) === p && this.near(p, { ...t, w: t.w + 80, h: t.h + 80 });
  }

  /** The table as p sees it. */
  view(p) {
    const t = p.atTable, g = t.game;
    const out = { table: t.id, kind: t.kind };
    if (t.wheel) return { ...out, ...this.#wheelView(t.wheel, p) };
    if (t.spins) { const s = t.spins.get(p); return { ...out, spin: s ? { n: s.n, bet: s.bet, reels: s.reels, won: s.won, done: s.paid } : null }; }
    if (!g) return out;
    const me = g.seats.findIndex((s) => s.p === p), left = (until) => Math.max(0, round2(until - this.time)), mine = g.seats[me];
    Object.assign(out, {
      phase: g.phase, serial: g.serial, bet: g.bet, vs: g.vs, level: g.level, size: g.size, me, turn: g.turn, result: g.result,
      seats: g.seats.map((s) => ({ name: this.#name(s), npc: !s.p, out: s.out ?? 0, side: s.side ?? 0, pairs: s.pairs ?? 0, score: s.score ?? 0, turns: s.turns ?? 0, darts: s.darts ?? 0, spun: Boolean(s.spun) })),
    });
    if (g.phase === 'waiting') return out;
    if (t.kind === 'poker') return this.#pokerView(g, p, out);
    if (t.kind === 'memory') {
      const s = mine ?? g.seats[0]; // (looking on: over the first one's shoulder)
      Object.assign(out, { left: left(g.ends), sec: g.sec, cards: g.deck.map((face, i) => (s.found.has(i) ? -face : s.up.includes(i) ? face : 0)) });
    } else if (t.kind === 'darts') Object.assign(out, { dart: g.dart, sway: mine && g.turn === me ? g.sway : null, left: left(g.until), last: g.last, of: config.casino.darts.turns });
    else if (t.kind === 'tafl') Object.assign(out, { board: g.board.join(''), last: g.last, left: left(g.until) });
    else Object.assign(out, { clicks: g.clicks, said: g.said, left: left(g.until) });
    return out;
  }
}
