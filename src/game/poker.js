// Texas hold'em: the rules and the house's players, and nothing about money or time (src/game/casino.js has those).
//
// A card is 0–51: rank = card % 13 (0 is a two, 12 an ace), suit = floor(card / 13) (♠ ♥ ♦ ♣).
// A table: { seats, button, board, street, toCall, minRaise, turn, stage, sb, bb, won, … }
//   seat: { chips, cards (null: not in this hand), bet (this street), put (this hand), folded, acted, did }
//   stage: 'bet' (someone's turn) | 'runout' (everyone's all in: the rest of the board comes) | 'done'

export const rankOf = (c) => c % 13;
const RANKS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
const many = (r) => (r === 4 ? 'sixes' : `${RANKS[r]}s`);

// ---- how good a hand is --------------------------------------------------------------------------------

const pack = (kind, a = 0, b = 0, c = 0, d = 0, e = 0) => ((((kind * 13 + a) * 13 + b) * 13 + c) * 13 + d) * 13 + e;
/** The highest card of a straight in a set of ranks (as bits), or -1. */
function straight(bits) {
  for (let hi = 12; hi >= 4; hi--) if (((bits >> (hi - 4)) & 31) === 31) return hi;
  return (bits & 0b1000000001111) === 0b1000000001111 ? 3 : -1; // (ace, two, three, four, five)
}
const top = (bits, n, skip = -1, skip2 = -1) => {
  const out = [];
  for (let r = 12; r >= 0 && out.length < n; r--) if (bits & (1 << r) && r !== skip && r !== skip2) out.push(r);
  return out;
};

/** The best five of these (5 to 7) cards, as a number: higher is better, the same is a tie. */
export function score(cards) {
  const n = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], suits = [0, 0, 0, 0], count = [0, 0, 0, 0];
  let all = 0;
  for (const c of cards) {
    const r = c % 13, s = (c / 13) | 0;
    n[r]++;
    count[s]++;
    suits[s] |= 1 << r;
    all |= 1 << r;
  }
  const f = count.findIndex((k) => k >= 5);
  if (f >= 0 && straight(suits[f]) >= 0) return pack(8, straight(suits[f]));
  let four = -1, three = -1, pair = -1, pair2 = -1;
  for (let r = 12; r >= 0; r--) {
    if (n[r] === 4) four = Math.max(four, r);
    else if (n[r] === 3 && three < 0) three = r;
    else if (n[r] >= 2) { if (pair < 0) pair = r; else if (pair2 < 0) pair2 = r; }
  }
  if (four >= 0) return pack(7, four, ...top(all, 1, four));
  if (three >= 0 && pair >= 0) return pack(6, three, pair);
  if (f >= 0) return pack(5, ...top(suits[f], 5));
  const run = straight(all);
  if (run >= 0) return pack(4, run);
  if (three >= 0) return pack(3, three, ...top(all, 2, three));
  if (pair2 >= 0) return pack(2, pair, pair2, ...top(all, 1, pair, pair2));
  if (pair >= 0) return pack(1, pair, ...top(all, 3, pair));
  return pack(0, ...top(all, 5));
}

/** …and what it's called. */
export function handName(points) {
  const d = [];
  for (let i = 0; i < 6; i++) { d.unshift(points % 13); points = Math.floor(points / 13); }
  const [kind, a, b] = d, cap = (s) => s[0].toUpperCase() + s.slice(1);
  switch (kind) {
    case 8: return a === 12 ? 'Royal flush' : `Straight flush, ${RANKS[a]} high`;
    case 7: return `Four ${many(a)}`;
    case 6: return `Full house, ${many(a)} over ${many(b)}`;
    case 5: return `Flush, ${RANKS[a]} high`;
    case 4: return `Straight, ${RANKS[a]} high`;
    case 3: return `Three ${many(a)}`;
    case 2: return `Two pair, ${many(a)} and ${many(b)}`;
    case 1: return `Pair of ${many(a)}`;
    default: return `${cap(RANKS[a])} high`;
  }
}

// ---- a hand ------------------------------------------------------------------------------------------------

export const inHand = (s) => Boolean(s.cards) && !s.folded;
const canAct = (s) => inHand(s) && s.chips > 0;
export const potOf = (g) => g.seats.reduce((sum, s) => sum + s.put, 0);

/** The next seat round from i that `ok` holds for, or -1 (i itself comes last). */
function after(g, i, ok) {
  const n = g.seats.length;
  for (let k = 1; k <= n; k++) { const j = (((i + k) % n) + n) % n; if (ok(g.seats[j])) return j; }
  return -1;
}

function pay(s, amount) {
  const a = Math.min(amount, s.chips);
  s.chips -= a;
  s.bet += a;
  s.put += a;
  return a;
}

/** Cards to everyone with chips. False if there aren't two. */
export function deal(g, rng = Math.random) {
  for (const s of g.seats) Object.assign(s, { cards: null, bet: 0, put: 0, folded: false, acted: false, did: '', hand: null });
  Object.assign(g, { board: [], street: 0, won: null, shown: false, turn: -1 });
  const live = g.seats.filter((s) => s.chips > 0);
  if (live.length < 2) return false;
  g.deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [g.deck[i], g.deck[j]] = [g.deck[j], g.deck[i]]; }
  for (const s of live) s.cards = [g.deck.pop(), g.deck.pop()];
  g.button = after(g, g.button, inHand);
  const small = live.length === 2 ? g.button : after(g, g.button, inHand), big = after(g, small, inHand); // (just two: the button posts the small blind)
  pay(g.seats[small], g.sb);
  pay(g.seats[big], g.bb);
  g.seats[small].did = 'small blind';
  g.seats[big].did = 'big blind';
  g.toCall = g.bb;
  g.minRaise = g.bb;
  g.raises = 0;
  g.stage = 'bet';
  g.turn = big;
  advance(g);
  return true;
}

/** What the one whose turn it is may do: { need (to call), min, max (to raise to; none if min > max) }. */
export function options(g, s) {
  const need = Math.min(s.chips, Math.max(0, g.toCall - s.bet)), max = s.bet + s.chips;
  return { need, min: Math.min(max, g.toCall + g.minRaise), max: max > g.toCall ? max : 0 };
}

/** 'fold' | 'check' | 'call' | 'raise' (to: their whole bet on this street). False if they can't. */
export function act(g, i, what, to = 0) {
  const s = g.seats[i];
  if (g.stage !== 'bet' || g.turn !== i || !s) return false;
  const { need, min, max } = options(g, s);
  if (what === 'fold') { s.folded = true; s.did = 'folds'; }
  else if (what === 'check') { if (need) return false; s.did = 'checks'; }
  else if (what === 'call') { if (!need) return false; pay(s, need); s.did = s.chips ? 'calls' : 'all in'; }
  else if (what === 'raise') {
    if (!max || !Number.isInteger(to) || to > max || (to < min && to !== max)) return false;
    const by = to - g.toCall, first = !g.toCall;
    pay(s, to - s.bet);
    g.minRaise = Math.max(g.minRaise, by);
    g.toCall = to;
    g.raises++;
    for (const o of g.seats) if (o !== s) o.acted = false;
    s.did = !s.chips ? 'all in' : first ? 'bets' : 'raises';
  } else return false;
  s.acted = true;
  advance(g);
  return true;
}

/** Someone gets up in the middle of a hand: what they put in stays in the pot. */
export function leaveHand(g, i) {
  const s = g.seats[i];
  if (!inHand(s) || g.stage === 'done') return;
  s.folded = true;
  s.did = 'leaves';
  if (g.turn === i || g.seats.filter(inHand).length === 1) advance(g);
}

function advance(g) {
  const left = g.seats.filter(inHand);
  if (left.length === 1) return settle(g);
  const able = g.seats.filter(canAct).length;
  const next = after(g, g.turn, (s) => canAct(s) && (s.bet < g.toCall || (!s.acted && able > 1)));
  if (g.stage === 'bet' && next >= 0) { g.turn = next; return undefined; }
  // Everyone's in for the same: the next street.
  for (const s of g.seats) { s.bet = 0; s.acted = false; }
  g.toCall = 0;
  g.minRaise = g.bb;
  g.raises = 0;
  g.turn = -1;
  if (g.street === 3) return settle(g);
  if (able < 2) { g.stage = 'runout'; g.shown = true; return undefined; } // nobody left to bet: the cards go face up
  street(g);
  g.turn = after(g, g.button, canAct);
  return undefined;
}

function street(g) {
  g.street++;
  for (let k = g.street === 1 ? 3 : 1; k > 0; k--) g.board.push(g.deck.pop());
  for (const s of g.seats) if (canAct(s)) s.did = '';
}

/** Everyone's all in: the next street, or the end. */
export function runOut(g) {
  if (g.street < 3) street(g);
  else settle(g);
}

/** Who gets what. Someone who's all in for less can only win that much from each of the others. */
function settle(g) {
  const left = g.seats.map((s, i) => ({ s, i })).filter(({ s }) => inHand(s)), show = left.length > 1, won = new Map();
  if (show) for (const { s } of left) { s.points = score([...s.cards, ...g.board]); s.hand = handName(s.points); }
  const levels = [...new Set(left.map(({ s }) => s.put))].sort((a, b) => a - b);
  let below = 0, paid = 0;
  const pot = potOf(g);
  for (const [k, level] of levels.entries()) {
    const amount = k === levels.length - 1 ? pot - paid : g.seats.reduce((sum, s) => sum + Math.max(0, Math.min(s.put, level) - below), 0);
    const able = left.filter(({ s }) => s.put >= level), best = show ? Math.max(...able.map(({ s }) => s.points)) : 0;
    const winners = able.filter(({ s }) => !show || s.points === best).sort((a, b) => ((a.i - g.button - 1 + g.seats.length) % g.seats.length) - ((b.i - g.button - 1 + g.seats.length) % g.seats.length));
    winners.forEach(({ s, i }, w) => {
      const share = Math.floor(amount / winners.length) + (w < amount % winners.length ? 1 : 0); // (an odd chip goes to whoever's first round from the button)
      s.chips += share;
      if (able.length > 1 || !show) won.set(i, (won.get(i) ?? 0) + share); // (a bet nobody could match just comes back)
    });
    paid += amount;
    below = level;
  }
  g.won = [...won].map(([i, amount]) => [i, amount]);
  g.shown = show;
  g.stage = 'done';
  g.turn = -1;
}

// ---- the house's players -------------------------------------------------------------------------------------

/** Each has their own way: how wrong they read their cards, how easily they call, how bold they are. */
export const temper = (rng = Math.random) => ({ blur: 0.04 + rng() * 0.12, loose: rng() * 0.1 - 0.02, bold: rng() });

/** How often these two cards win against `others` hands nobody's seen. */
export function chances(cards, board, others, tries = 90, rng = Math.random) {
  const deck = [];
  for (let c = 0; c < 52; c++) if (!cards.includes(c) && !board.includes(c)) deck.push(c);
  let won = 0;
  for (let t = 0; t < tries; t++) {
    let n = deck.length;
    const draw = () => { const j = Math.floor(rng() * n--); [deck[j], deck[n]] = [deck[n], deck[j]]; return deck[n]; };
    const all = [...board];
    while (all.length < 5) all.push(draw());
    const mine = score([...cards, ...all]);
    let share = 1;
    for (let o = 0; o < others && share; o++) { const p = score([draw(), draw(), ...all]); if (p > mine) share = 0; else if (p === mine) share /= 2; }
    won += share;
  }
  return won / tries;
}

/** What a house player does, from their own cards and what anyone can see: [what, to]. */
export function decide(g, i, rng = Math.random) {
  const s = g.seats[i], { need, min, max } = options(g, s), pot = potOf(g), others = g.seats.filter(inHand).length - 1;
  const { blur, loose, bold } = s.temper ?? temper(rng);
  let e = chances(s.cards, g.board, others, 90, rng) + (rng() - 0.5) * 2 * blur;
  const fair = 1 / (others + 1), chip = g.sb;
  const raiseTo = (part) => { const to = Math.round((g.toCall + Math.max(g.minRaise, (pot + need) * part)) / chip) * chip; return to >= max * 0.8 ? max : Math.max(min, to); };
  const strong = e > Math.max(0.52, fair * (1.75 - bold * 0.3)), bluff = rng() < bold * 0.13 && g.raises === 0;
  if (!need) return max && (strong || bluff) && rng() < 0.75 ? ['raise', raiseTo(0.35 + rng() * 0.4)] : ['check'];
  if (need > pot * 0.4) e -= 0.07; // (someone betting that much has something)
  if (max > g.toCall && g.raises < 3 && e > Math.max(0.62, fair * 2.1) && rng() < 0.45 + bold * 0.35) return ['raise', raiseTo(0.5 + rng() * 0.5)];
  if (max > g.toCall && bluff && need < s.chips * 0.1 && rng() < 0.5) return ['raise', raiseTo(0.5)];
  return e + loose > need / (pot + need) + (need > s.chips * 0.5 ? 0.06 : 0) ? ['call'] : ['fold'];
}
