// The roulette wheel and the slot machines: what a bet pays. (Who bet what, and when: src/game/casino.js.)

// ---- the wheel: one zero ---------------------------------------------------------------------------------

/** The numbers in the order they go round. (Keep in sync with public/index.html.) */
export const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
/** What you can bet on: 0–36 the number itself, then the outside of the cloth. */
export const SPOTS = { red: 37, black: 38, odd: 39, even: 40, low: 41, high: 42, dozen: 43, column: 46, count: 49 };

/** Does a bet on `spot` win when the ball's in `n`? */
export function covers(spot, n) {
  if (spot < 37) return spot === n;
  if (n === 0) return false; // the house's number
  switch (spot) {
    case 37: return RED.has(n);
    case 38: return !RED.has(n);
    case 39: return n % 2 === 1;
    case 40: return n % 2 === 0;
    case 41: return n <= 18;
    case 42: return n >= 19;
    default: return spot < 46 ? Math.ceil(n / 12) === spot - 42 : (n - 1) % 3 === spot - 46;
  }
}
/** What comes back for each rouble on it, the rouble included. */
export const returns = (spot) => (spot < 37 ? 36 : spot < 43 ? 2 : 3);

// ---- the slot machines -------------------------------------------------------------------------------------

/** The pictures on a reel, worst to best: how many of each on it, and what three in a row pay (times the bet). */
export const REEL = [
  { face: '🍒', on: 6, pays: 5 },
  { face: '🍋', on: 5, pays: 10 },
  { face: '🔔', on: 4, pays: 15 },
  { face: '⭐', on: 3, pays: 30 },
  { face: '🐻', on: 2, pays: 100 },
  { face: '💎', on: 1, pays: 500 },
];
export const CHERRIES = [0, 0, 2]; // two cherries (on any reels) pay 2
const STRIP = REEL.flatMap((s, i) => Array(s.on).fill(i));

export const spinReels = (rng = Math.random) => [0, 0, 0].map(() => STRIP[Math.floor(rng() * STRIP.length)]);
/** What three pictures pay, times the bet. */
export function slotPays([a, b, c]) {
  if (a === b && b === c) return REEL[a].pays;
  return CHERRIES[(a === 0) + (b === 0) + (c === 0)];
}
/** How much of what goes in comes out again, in the long run. */
export function slotReturn() {
  let sum = 0;
  for (const a of STRIP) for (const b of STRIP) for (const c of STRIP) sum += slotPays([a, b, c]);
  return sum / STRIP.length ** 3;
}
