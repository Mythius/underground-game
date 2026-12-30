// Hnefatafl on the 11 x 11 board, close to the Copenhagen rules: 24 attackers come from the edges for a king and his 12
// defenders in the middle. The king gets away if he reaches a corner; the attackers win by closing in on him.
//
// - Everyone moves like a rook. Only the king may stop on the throne (the middle) or a corner; others may cross an empty throne.
// - A man is taken when two enemies stand either side of him, moved there by the enemy. Corners count as an enemy to
//   everyone, and so does the empty throne; the king may help to take.
// - The king is taken when attackers stand on all four sides of him (the throne counts as one). Never against the edge.
// - The attackers also win if they shut the king and every defender in, with no way left to the edge.
// - Someone who can't move loses. The same position a third time: a draw.
//
// The board is 121 squares, row by row: 0 empty, 1 attacker, 2 defender, 3 the king. Sides: 1 attack, 2 defend.

export const N = 11;
export const THRONE = 60;
const CORNERS = new Set([0, 10, 110, 120]);
const SPECIAL = new Uint8Array(121);
for (const c of [...CORNERS, THRONE]) SPECIAL[c] = 1;
/** For every square, the squares in each direction from it, nearest first. */
const RAYS = Array.from({ length: 121 }, (_, i) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => {
  const out = [];
  for (let x = (i % N) + dx, y = Math.floor(i / N) + dy; x >= 0 && y >= 0 && x < N && y < N; x += dx, y += dy) out.push(y * N + x);
  return out;
}));

const START = [
  '...11111...',
  '.....1.....',
  '...........',
  '1....2....1',
  '1...222...1',
  '11.22322.11',
  '1...222...1',
  '1....2....1',
  '...........',
  '.....1.....',
  '...11111...',
].join('');
export const newBoard = () => Int8Array.from(START, (c) => (c === '.' ? 0 : Number(c)));

export const sideOf = (piece) => (piece === 0 ? 0 : piece === 1 ? 1 : 2);

/** Where the piece at `from` may go. */
export function movesFrom(b, from) {
  const king = b[from] === 3, out = [];
  if (!b[from]) return out;
  for (const ray of RAYS[from]) for (const to of ray) {
    if (b[to]) break;
    if (!SPECIAL[to] || king) out.push(to);
    else if (to !== THRONE) break;
  }
  return out;
}

export function allMoves(b, side) {
  const out = [];
  for (let i = 0; i < 121; i++) if (sideOf(b[i]) === side) for (const to of movesFrom(b, i)) out.push([i, to]);
  return out;
}

const enemyTo = (b, sq, side) => sideOf(b[sq]) === 3 - side || (b[sq] === 0 && SPECIAL[sq] === 1);

function kingTaken(b, k) {
  for (const ray of RAYS[k]) {
    if (!ray.length) return false; // against the edge
    if (b[ray[0]] !== 1 && !(ray[0] === THRONE && b[THRONE] === 0)) return false;
  }
  return true;
}

/** Plays a move on `b` itself. Returns { taken: [squares], win: 0 | 1 | 2 }. */
export function play(b, from, to) {
  const piece = b[from], side = sideOf(piece), taken = [];
  b[from] = 0;
  b[to] = piece;
  if (piece === 3 && CORNERS.has(to)) return { taken, win: 2 };
  for (const ray of RAYS[to]) {
    const next = ray[0], beyond = ray[1];
    if (next === undefined || sideOf(b[next]) !== 3 - side) continue;
    if (b[next] === 3) {
      if (kingTaken(b, next)) return { taken: [next], win: 1 };
    } else if (beyond !== undefined && enemyTo(b, beyond, 3 - side)) taken.push(next);
  }
  for (const t of taken) b[t] = 0;
  if (side === 2 && taken.length && !b.includes(1)) return { taken, win: 2 };
  return { taken, win: 0 };
}

/** Shut in: neither the king nor any defender can get to the edge, even through each other. */
export function shutIn(b) {
  const seen = new Uint8Array(121), todo = [];
  for (let i = 0; i < 121; i++) if (b[i] >= 2) { seen[i] = 1; todo.push(i); }
  while (todo.length) {
    const i = todo.pop(), x = i % N, y = Math.floor(i / N);
    if (x === 0 || y === 0 || x === N - 1 || y === N - 1) return false;
    for (const ray of RAYS[i]) { const n = ray[0]; if (!seen[n] && b[n] !== 1) { seen[n] = 1; todo.push(n); } }
  }
  return true;
}

// ---- the house's players -----------------------------------------------------------------------------

const WIN = 100000;
const GUARD = [2, 12, 22, 8, 20, 32, 88, 100, 112, 98, 108, 118]; // the squares that cut off the corners

const MARK = new Uint32Array(121), QUEUE = new Uint8Array(121);
let stamp = 0;

/** How good it looks for the defenders. `next`: whose move it is. */
function score(b, next) {
  let men = 0, attackers = 0, k = -1;
  for (let i = 0; i < 121; i++) { const p = b[i]; if (p === 1) attackers++; else if (p === 2) men++; else if (p === 3) k = i; }
  let s = men * 22 - attackers * 12;
  const x = k % N, y = Math.floor(k / N);
  let ways = 0, edges = 0;
  for (const ray of RAYS[k]) {
    let open = true;
    for (let i = 0; i < ray.length; i++) { if (b[ray[i]]) { open = false; if (i === 0) s -= b[ray[i]] === 1 ? 14 : 3; break; } }
    if (open && ray.length) {
      edges++;
      if (x === 0 || y === 0 || x === N - 1 || y === N - 1) ways += CORNERS.has(ray.at(-1)) ? 1 : 0;
    }
  }
  if (ways && next === 2) return WIN / 2;
  if (ways > 1) return WIN / 3;
  s += ways * 300 + edges * 45;
  s -= Math.min(x, N - 1 - x) * 5 + Math.min(y, N - 1 - y) * 5;
  for (let c = 0; c < 12; c += 3) { // a corner's worth guarding once all three squares are held
    const held = (b[GUARD[c]] === 1) + (b[GUARD[c + 1]] === 1) + (b[GUARD[c + 2]] === 1);
    s -= [0, 10, 26, 70][held];
  }
  // How much of the board is still open to the king, and how much of the edge: the attackers draw the ring in.
  stamp++;
  let head = 0, tail = 0, room = 0, edge = 0;
  QUEUE[tail++] = k;
  MARK[k] = stamp;
  while (head < tail) {
    const i = QUEUE[head++], cx = i % N;
    room++;
    if (cx === 0 || cx === N - 1 || i < N || i >= 110) edge++;
    for (const ray of RAYS[i]) { const n = ray[0]; if (n !== undefined && MARK[n] !== stamp && b[n] !== 1) { MARK[n] = stamp; QUEUE[tail++] = n; } }
  }
  return s + room * 2 + edge * 7 - (edge ? 0 : 500);
}

/**
 * Works out a move for `side`, a little at a time: a generator that yields now and then and returns [from, to].
 * `level` 0 is careless, 1 looks one reply ahead, 2 looks further for as long as it's given.
 */
export function* think(board, side, level) {
  const sign = side === 2 ? 1 : -1;
  let nodes = 0;
  const ordered = (b, who) => allMoves(b, who).map((m) => { // taking moves first
    const c = b.slice(), r = play(c, m[0], m[1]);
    return { m, c, win: r.win, rank: r.win ? 1000 : r.taken.length };
  }).sort((p, q) => q.rank - p.rank);
  function* search(b, who, depth, alpha, beta) {
    const mine = who === 2 ? 1 : -1;
    if (depth === 0) return score(b, who) * mine;
    let best = -Infinity;
    for (const { c, win } of ordered(b, who)) {
      if (++nodes % 60 === 0) yield;
      const v = win ? (win === who ? WIN + depth : -WIN - depth) : -(yield* search(c, 3 - who, depth - 1, -beta, -alpha));
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best === -Infinity ? -WIN : best;
  }
  let first = ordered(board, side);
  if (!first.length) return null;
  const won = first.find((f) => f.win === side);
  if (won) return won.m;
  for (const f of first) f.v = score(f.c, 3 - side) * sign + Math.random() * (level === 0 ? 60 : 6);
  if (level === 0 && Math.random() < 0.25) return first[Math.floor(Math.random() * first.length)].m;
  let choice = first.reduce((a, f) => (f.v > a.v ? f : a)).m;
  for (let depth = 1; depth <= level + (level === 2 ? 1 : 0); depth++) { // deeper each time round; the best so far stands if time runs out
    first.sort((p, q) => q.v - p.v);
    let best = -Infinity;
    for (const f of first) {
      yield { choice };
      f.v = -(yield* search(f.c, 3 - side, depth, -Infinity, -best)) + Math.random() * 0.9;
      if (f.v > best) { best = f.v; choice = f.m; }
    }
  }
  return choice;
}
