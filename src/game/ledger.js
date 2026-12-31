// Where everybody's money came from and went, since they came in (hover over your money to see it). Nothing that
// moves money has to say so: `mark(what)` is called after each thing that might have, and whatever a player's
// cash and bank together changed by since the last mark goes down under that. (Between cash and bank: no change.)

/** What a message from a player that moved their money was about. */
export const MESSAGE_KINDS = {
  buy: 'shopping', buygun: 'shopping', trader: 'shopping', trade: 'trade', gangster: 'trade', train: 'trade', factory: 'factory', wh: 'factory', work: 'sites',
  buycar: 'cars', sellcar: 'cars', junk: 'cars', garage: 'cars', refuel: 'cars', job: 'jobs', hire: 'crew', crew: 'crew', casino: 'casino', home: 'home', furnish: 'home',
  launder: 'fees', body: 'found', bribe: 'fines', prison: 'fines', pickpocket: 'robbery', skill: 'robbery', cop: 'fines', drop: 'lost',
};

const books = new WeakMap(); // account (or player) -> { last, player, in: { what: roubles }, out: { … } } (one book, town and underground alike)

export class Ledger {
  constructor(world) {
    this.world = world;
  }

  #total(p) {
    return p.cash + (p.account?.bank ?? 0);
  }

  /** A clean page for p: they've just come in, with what they have. */
  open(p) {
    books.set(p.account ?? p, { last: this.#total(p), player: p, in: {}, out: {} });
  }

  /** p's come through from the other world with what they carried: nothing earned, nothing lost. */
  carryOn(p) {
    const book = books.get(p.account ?? p);
    if (book) Object.assign(book, { last: this.#total(p), player: p });
  }

  mark(what) {
    for (const p of this.world.players.values()) {
      const book = books.get(p.account ?? p);
      if (!book) { this.open(p); continue; }
      const now = this.#total(p), d = now - book.last;
      if (book.player !== p) { book.player = p; if (d < 0) { this.#write(book, 'died', d); book.last = now; continue; } } // (back on their feet: what they carried is lying where they fell)
      if (!d) continue;
      this.#write(book, what, d);
      book.last = now;
    }
  }

  #write(book, what, d) {
    const side = d > 0 ? book.in : book.out;
    side[what] = (side[what] ?? 0) + Math.abs(d);
  }

  /** For the browser: { in: [[what, roubles]], out: [[…]], hourly: [[what, roubles]] (what it costs from here on) }, biggest first. */
  view(p) {
    const book = books.get(p.account ?? p);
    const rows = (bag) => Object.entries(bag ?? {}).map(([k, v]) => [k, Math.round(v)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    return { in: rows(book?.in), out: rows(book?.out), hourly: rows({ tax: this.world.warehouses.taxOf(p.account), crew: this.world.hires.wagesOf(p.account) * 60 }) };
  }
}
