import { config } from '../config.js';
import { WAREHOUSE_GRIDS, WAREHOUSE_SIZES, WAREHOUSE_TILE } from './buildings.js';
import { hotbarOf } from './cargo.js';

// Player-built factories inside warehouses.
//
// A warehouse's floor is a grid of tiles. On it sit two fixed 2×2 docks (IN and OUT) and whatever the
// owner places: 2×2 machines and 1-tile belt pieces. Every piece faces one of four directions
// (0 east, 1 south, 2 west, 3 north — clockwise, in world space).
//
// Items ride belts one per tile. When an item reaches the end of its tile it's handed to the tile it
// points at, which may refuse (full, wrong side, not wanted) — then it waits. "Moving in direction m"
// means entering the next tile from its side opposite m.
//   belt     takes items from behind only;           passes them out of the front
//   turnL/R  takes items arriving from its left/right side (they turn left/right) and passes them forward
//   merger   takes from behind and both sides;     passes forward
//   splitter takes from behind;                    deals items out left, forward and right in turn (only ways
//            something can take them; a way that's full at the time is skipped)
//   filter   takes from behind;                    everything else goes forward, its chosen good left and right in turn
//   invfilter takes from behind;                   the opposite: its chosen good goes forward, everything else left and right
//   unloader pulls its chosen good, and nothing else, out of the pallet, container or machine behind it (a
//            machine's finished goods, from any side of it), and passes it forward like a belt
// Each item remembers the way it came in (`from`) and, on a splitter or filter, the way it's going out
// (`to`, picked as it comes in) — so the client can draw it flowing from that side, through the middle,
// and out the other.
//   machine  takes recipe inputs moving its way (into its back half); puts outputs out of its front
//   IN dock  puts the goods unloaded into it out onto any belt leading away from it
//   OUT dock takes anything, from any side
//   container takes anything from any side (up to its capacity) and puts it out onto any belt pointing away
//            from it (a plain belt running past its side is left alone; pallets and machines too)
// The docks (drawn as wooden pallets) and containers can also be loaded and emptied by hand.

export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const turn = (d, by) => (((d + by) % 4) + 4) % 4;

/** p's hotbar stacks of shop food that counts as `good` (energy drinks bought in a shop are the 'energy' good). */
function foodAs(p, good) {
  return p.inventory.filter((s) => s?.food && config.economy.menu[s.food]?.good === good);
}

/** 'foundry:1' -> that recipe plus its factory's time per batch ('illegal:vodka' -> config.illegalRecipes). */
export function recipeOf(key) {
  if (!key) return null; // (a scrapper: nothing to choose)
  const [factory, index] = key.split(':');
  if (factory === 'illegal') {
    const r = config.illegalRecipes[index];
    return r ? { ...r, key, illegal: true } : null;
  }
  if (factory === 'car') {
    const r = config.carRecipes[index];
    return r ? { ...r, key, out: {}, vehicle: index } : null; // (a real car, not a good: see Warehouses.deliver)
  }
  const def = config.factories[factory];
  const recipe = def?.recipes[Number(index)];
  return recipe ? { ...recipe, sec: def.sec, key } : null;
}

const add = (bag, good, qty) => {
  bag[good] = (bag[good] ?? 0) + qty;
  if (bag[good] <= 0) delete bag[good];
};
/** How many tiles `kind` covers when it faces `dir`: [w, h]. */
export function tilesOf(kind, dir = 0) {
  const m = config.machines[kind];
  if (!m) return kind?.startsWith('dock') ? [2, 2] : [1, 1];
  const w = m.w ?? 2, h = m.h ?? 2;
  return turn(dir, 0) % 2 ? [h, w] : [w, h];
}
/** Kinds that sort by a chosen good (`filter`). */
const SORTS = new Set(['filter', 'invfilter', 'unloader']);
/** The way goods are moving as they come into a belt piece of `kind` facing `dir`. */
const wayIn = (kind, dir) => (kind === 'turnL' ? turn(dir, 1) : kind === 'turnR' ? turn(dir, -1) : dir);
/** The plain belt piece that takes goods moving `m` and sends them out moving `out` (null: straight back isn't a way). */
function beltFor(m, out) {
  if (m === out) return 'belt';
  return out === turn(m, -1) ? 'turnL' : out === turn(m, 1) ? 'turnR' : null;
}
/** The most of one input a machine's slot holds by hand. */
const slotMax = (recipe, good) => Math.max(config.warehouses.machineSlot, recipe.in[good]);
const total = (bag) => Object.values(bag).reduce((a, b) => a + b, 0);

export class Warehouse {
  /** `building` is a warehouse building (buildBuilding output with `grid` and `docks`). */
  constructor(building) {
    this.id = building.id;
    this.building = building;
    this.type = building.type;
    this.size = WAREHOUSE_SIZES[building.type];
    const T = WAREHOUSE_TILE;
    const grid = building.grid; // already rotated into world space
    this.origin = { x: grid.x, y: grid.y };
    this.cols = Math.round(grid.w / T);
    this.rows = Math.round(grid.h / T);
    this.owner = null; // a live account object
    this.ownerId = null;
    this.spent = 0; // what the owner has paid for the warehouse and its contents (for selling back)
    this.taxOwed = 0;
    this.unpaid = false; // tax couldn't be paid: everything stops until it can
    this.unlockedUntil = -Infinity; // a picked lock lasts until this (world time)
    this.heat = 0; // from illegal production; at 100 the Militsiya raid it
    this.version = 1; // bumped whenever the layout changes, so clients re-fetch it
    this.nextPieceId = 1;
    this.reset();
  }

  /** Empties it: just the two docks, no stock. */
  reset() {
    this.cells = new Array(this.cols * this.rows).fill(null);
    this.pieces = new Map();
    const T = WAREHOUSE_TILE;
    for (const [kind, rect] of [['dockIn', this.building.docks.in], ['dockOut', this.building.docks.out]]) {
      const x = Math.round((rect.x - this.origin.x) / T);
      const y = Math.round((rect.y - this.origin.y) / T);
      this.#put({ id: this.nextPieceId++, kind, x, y, w: 2, h: 2, dir: 0, stock: {}, emitTimer: 0, next: 0 });
    }
    this.version++;
  }

  get dockIn() {
    return [...this.pieces.values()].find((p) => p.kind === 'dockIn');
  }

  get dockOut() {
    return [...this.pieces.values()].find((p) => p.kind === 'dockOut');
  }

  /** Tile coordinates -> world centre. */
  tileCenter(x, y) {
    return { x: this.origin.x + (x + 0.5) * WAREHOUSE_TILE, y: this.origin.y + (y + 0.5) * WAREHOUSE_TILE };
  }

  /** World rect of a piece. */
  rectOf(piece) {
    const T = WAREHOUSE_TILE;
    return { x: this.origin.x + piece.x * T, y: this.origin.y + piece.y * T, w: piece.w * T, h: piece.h * T };
  }

  contains(x, y) {
    const b = this.building;
    return x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h;
  }

  at(x, y) {
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return undefined; // off the floor
    return this.cells[y * this.cols + x];
  }

  #put(piece) {
    this.pieces.set(piece.id, piece);
    for (let dy = 0; dy < piece.h; dy++) for (let dx = 0; dx < piece.w; dx++) this.cells[(piece.y + dy) * this.cols + piece.x + dx] = piece;
  }

  #remove(piece) {
    this.pieces.delete(piece.id);
    for (let i = 0; i < this.cells.length; i++) if (this.cells[i] === piece) this.cells[i] = null;
  }

  // ---- building (each returns an error code, or null) ---------------------------------

  /** What placing `kind` costs, or null if it isn't a thing. */
  static price(kind) {
    return config.machines[kind]?.price ?? config.belts[kind]?.price ?? null;
  }

  /** Is there room for it? (`moving`: a piece that's about to leave, being turned.) */
  canPlace(kind, x, y, dir = 0, moving = null) {
    const [w, h] = tilesOf(kind, dir);
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) { const there = this.at(x + dx, y + dy); if (there !== null && (!there || there !== moving)) return false; }
    const T = WAREHOUSE_TILE;
    return !this.covered?.({ x: this.origin.x + x * T, y: this.origin.y + y * T, w: w * T, h: h * T }); // (a cabinet or bed in the way)
  }

  /** Puts a new piece down (already paid for). */
  place(kind, x, y, dir) {
    const machine = config.machines[kind];
    if (!machine && !config.belts[kind]) return 'unknown';
    if (machine && !machine.illegal && !machine.inShack && config.warehouses.sizes[this.size].illegalOnly) return 'shack_illegal_only';
    if (!this.canPlace(kind, x, y, dir)) return 'blocked';
    const [w, h] = tilesOf(kind, dir);
    const piece = { id: this.nextPieceId++, kind, x, y, dir: turn(dir, 0), w, h, item: null, alt: 0 };
    if (machine) Object.assign(piece, { recipe: machine.recipes[0] ?? null, job: null, in: {}, out: {}, progress: 0, emitTimer: 0, next: 0 });
    if (SORTS.has(kind)) piece.filter = Object.keys(config.goods)[0];
    if (kind === 'unloader') piece.filter = Object.keys(this.#behind(piece) ?? {}).find((g) => config.goods[g]) ?? piece.filter; // (something that's there to pull)
    if (kind === 'container') Object.assign(piece, { stock: {}, emitTimer: 0, next: 0 });
    this.#put(piece);
    this.version++;
    return null;
  }

  /**
   * A run of belts dragged over the floor: from (x, y) one tile at a time the ways in `path` ('0011': twice
   * east, twice south), each belt or turn facing the way the run goes. Tiles with something on them are left
   * alone, except that a belt the run starts on, with nothing in front of it, turns to feed it. Returns
   * [{ piece | null (a new one), kind, x, y, dir }], which run() puts down.
   */
  planRun(x, y, path) {
    const ways = [...path].map(Number), out = [];
    for (let i = 0; i <= ways.length; i++) {
      if (i) { x += DIRS[ways[i - 1]][0]; y += DIRS[ways[i - 1]][1]; }
      const there = this.at(x, y), dir = ways[i] ?? ways[i - 1];
      if (there === undefined) break; // off the floor
      if (there) {
        if (i || !['belt', 'turnL', 'turnR'].includes(there.kind)) continue;
        const ahead = this.at(x + DIRS[there.dir][0], y + DIRS[there.dir][1]);
        const next = this.at(x + DIRS[dir][0], y + DIRS[dir][1]), kind = beltFor(wayIn(there.kind, there.dir), dir);
        if (!ahead && next === null && kind && there.dir !== dir) out.push({ piece: there, kind, x, y, dir });
        continue;
      }
      let m = ways[i - 1];
      if (m === undefined) { // the first: whatever already points at it feeds it
        m = [dir, turn(dir, 1), turn(dir, -1)].find((d) => {
          const from = this.at(x - DIRS[d][0], y - DIRS[d][1]);
          return from && from.dir === d && from.kind !== 'container' && !from.kind.startsWith('dock');
        }) ?? dir;
      }
      const kind = beltFor(m, dir);
      if (kind && !out.some((b) => b.x === x && b.y === y) && this.canPlace(kind, x, y, dir)) out.push({ piece: null, kind, x, y, dir });
    }
    return out;
  }

  /** Puts a planned run down (already paid for). */
  run(plan) {
    for (const { piece, kind, x, y, dir } of plan) {
      if (!piece) { this.place(kind, x, y, dir); continue; }
      Object.assign(piece, { kind, dir });
      if (piece.item) piece.item.to = dir;
    }
    this.version++;
  }

  /** What an unloader can pull from: the goods on the pallet or in the container behind it, or a machine's finished ones. */
  #behind(piece) {
    const [dx, dy] = DIRS[piece.dir], from = this.at(piece.x - dx, piece.y - dy);
    return from?.stock ?? from?.out ?? null;
  }

  /** Takes a piece away; returns it (its contents are lost), or an error code. */
  removeAt(x, y) {
    const piece = this.at(x, y);
    if (!piece) return 'nothing_there';
    if (piece.kind === 'dockIn' || piece.kind === 'dockOut') return 'cant_remove_dock';
    if (piece.kind === 'container' && total(piece.stock) >= 1) return 'not_empty'; // empty it first
    this.#remove(piece);
    this.version++;
    return piece;
  }

  rotateAt(x, y) {
    const piece = this.at(x, y);
    if (!piece || piece.kind.startsWith('dock')) return 'nothing_there';
    const dir = turn(piece.dir, 1), [w, h] = tilesOf(piece.kind, dir);
    if (w !== piece.w) { // a long machine: it may need other tiles
      if (!this.canPlace(piece.kind, piece.x, piece.y, dir, piece)) return 'blocked';
      this.#remove(piece);
      Object.assign(piece, { w, h });
      this.#put(piece);
    }
    piece.dir = dir;
    this.version++;
    return null;
  }

  /** Choose a machine's recipe or a filter's good. */
  configure(x, y, value, holder = null) {
    const piece = this.at(x, y);
    if (!piece) return 'nothing_there';
    if (config.machines[piece.kind]) {
      if (!config.machines[piece.kind].recipes.includes(value)) return 'unknown';
      if (piece.recipe === value) return null;
      const left = piece.in; // what was loaded goes back into p's hands; what doesn't fit comes out of the front
      Object.assign(piece, { recipe: value, in: {}, progress: 0 });
      for (const [good, qty] of Object.entries(left)) {
        const back = holder ? Math.min(Math.floor(qty), holder.room(good)) : 0;
        if (back > 0) holder.add(good, back);
        if (qty - back > 0) add(piece.out, good, qty - back);
      }
    } else if (SORTS.has(piece.kind)) {
      if (!config.goods[value]) return 'unknown';
      piece.filter = value;
    } else return 'unknown';
    this.version++;
    return null;
  }

  // ---- simulation ----------------------------------------------------------------------

  step(dt) {
    if (this.heat > 0) this.heat = Math.max(0, this.heat - (config.warehouses.heatDecayPerMin * dt) / 60);
    if (!this.owner || this.unpaid) return;
    const { beltSpeed, emitEverySec } = config.warehouses;
    for (const piece of this.pieces.values()) {
      if (piece.kind === 'container') {
        piece.emitTimer += dt;
        if (piece.emitTimer >= emitEverySec) {
          piece.emitTimer = 0;
          this.#emit(piece, piece.stock, this.#around(piece));
        }
      } else if (piece.w === 1) {
        if (!piece.item) {
          const bag = piece.kind === 'unloader' && this.#behind(piece);
          if (!bag || !(bag[piece.filter] >= 1)) continue;
          add(bag, piece.filter, -1);
          piece.item = { good: piece.filter, p: 0, from: piece.dir, to: piece.dir };
          continue;
        }
        piece.item.p = Math.min(1, piece.item.p + beltSpeed * dt);
        if (piece.item.p >= 1) this.#forward(piece);
      } else if (piece.kind === 'dockIn') {
        piece.emitTimer += dt;
        if (piece.emitTimer >= emitEverySec) {
          piece.emitTimer = 0;
          this.#emitFromDock(piece);
        }
      } else if (piece.kind !== 'dockOut') {
        this.#runMachine(piece, dt);
        piece.emitTimer += dt;
        if (piece.emitTimer >= emitEverySec) {
          piece.emitTimer = 0;
          this.#emitFromMachine(piece);
        }
      }
    }
  }

  /** The ways an item can leave `piece`, in the order to try them (its planned way first). */
  #exits(piece, item) {
    const left = turn(piece.dir, -1), right = turn(piece.dir, 1);
    const planned = item.to ?? piece.dir;
    if (piece.kind === 'splitter') return [planned, ...[left, piece.dir, right].filter((m) => m !== planned)];
    if (piece.kind === 'filter' || piece.kind === 'invfilter') {
      const sideways = (item.good === piece.filter) === (piece.kind === 'filter');
      return sideways ? (planned === right ? [right, left] : [left, right]) : [piece.dir];
    }
    return [piece.dir];
  }

  /**
   * An item coming onto a splitter or filter: which way it'll go out. A splitter deals left, forward,
   * right in turn — skipping ways with nothing there to take it; a filter sends what goes sideways to
   * each side in turn.
   */
  #plan(piece, good) {
    const left = turn(piece.dir, -1), right = turn(piece.dir, 1);
    const open = (m) => this.#couldTake(piece.x + DIRS[m][0], piece.y + DIRS[m][1], m, good);
    if (piece.kind === 'splitter') {
      const ways = [left, piece.dir, right];
      for (let k = 0; k < 3; k++) {
        const i = ((piece.alt ?? 0) + k) % 3;
        if (!open(ways[i])) continue;
        piece.alt = (i + 1) % 3;
        return ways[i];
      }
      return piece.dir;
    }
    if (piece.kind === 'filter' || piece.kind === 'invfilter') {
      if ((good === piece.filter) !== (piece.kind === 'filter')) return piece.dir;
      const sides = piece.alt ? [right, left] : [left, right];
      const m = sides.find(open) ?? sides[0];
      piece.alt = m === left ? 1 : 0; // the other side next
      return m;
    }
    return piece.dir;
  }

  /** A belt item at the end of its tile tries to move on. */
  #forward(piece) {
    const item = piece.item;
    for (const m of this.#exits(piece, item)) {
      if (this.#handTo(piece.x + DIRS[m][0], piece.y + DIRS[m][1], m, item.good)) {
        piece.item = null;
        return;
      }
    }
  }

  /** Would whatever's at (x, y) ever take `good` moving in direction m? (Ignoring whether it's busy right now.) */
  #couldTake(x, y, m, good) {
    const target = this.at(x, y);
    if (!target) return false;
    if (target.kind === 'container' || target.kind === 'dockOut') return true;
    if (target.w === 1) return this.#entersFrom(target, m, good);
    if (target.kind === 'dockIn') return false;
    return m === target.dir && Boolean(recipeOf(target.recipe)?.in[good]);
  }

  /** Does belt piece `target` take `good` moving in direction m (into it)? */
  #entersFrom(target, m, good) {
    const d = target.dir;
    if (target.kind === 'unloader') return m === d && good === target.filter; // (a belt can run into one too: only its good gets on)
    if (target.kind === 'turnL') return m === turn(d, 1);
    if (target.kind === 'turnR') return m === turn(d, -1);
    if (target.kind === 'merger') return m !== turn(d, 2); // from behind or either side
    return m === d; // belts, splitters and filters: from behind only (out of the front)
  }

  /** Offer `good`, moving in direction m, to whatever is at tile (x, y). True if it was taken. */
  #handTo(x, y, m, good) {
    const target = this.at(x, y);
    if (!target) return false;
    if (target.kind === 'container') {
      if (total(target.stock) >= config.warehouses.containerCapacity) return false;
      add(target.stock, good, 1);
      return true;
    }
    if (target.w === 1) {
      if (target.item || !this.#entersFrom(target, m, good)) return false;
      target.item = { good, p: 0, from: m };
      target.item.to = this.#plan(target, good);
      return true;
    }
    if (target.kind === 'dockOut') {
      if (total(target.stock) >= config.warehouses.dockCapacity) return false;
      add(target.stock, good, 1);
      return true;
    }
    if (target.kind === 'dockIn') return false;
    // A machine: only recipe inputs, only into its back, only while there's room.
    const recipe = recipeOf(target.recipe);
    if (m !== target.dir || !recipe?.in[good]) return false;
    if ((target.in[good] ?? 0) >= recipe.in[good] * (recipe.vehicle ? 1 : config.warehouses.machineBuffer)) return false; // (a car takes plenty: one at a time)
    add(target.in, good, 1);
    return true;
  }

  /** The tiles just outside a piece, with the direction an item would move to get there. */
  #around(piece, sides = [0, 1, 2, 3]) {
    const out = [];
    for (const side of sides) {
      const [dx, dy] = DIRS[side];
      for (let i = 0; i < (dx ? piece.h : piece.w); i++) {
        const x = dx === 1 ? piece.x + piece.w : dx === -1 ? piece.x - 1 : piece.x + i;
        const y = dy === 1 ? piece.y + piece.h : dy === -1 ? piece.y - 1 : piece.y + i;
        out.push({ x, y, m: side });
      }
    }
    return out;
  }

  /** Puts one unit out of a bag into the next free neighbour that takes it. Round-robin over goods and exits. */
  #emit(piece, bag, exits) {
    const goods = Object.keys(bag).filter((g) => bag[g] >= 1);
    if (!goods.length || !exits.length) return;
    for (let i = 0; i < exits.length * goods.length; i++) {
      const k = (piece.next + i) % (exits.length * goods.length);
      const exit = exits[k % exits.length];
      const good = goods[Math.floor(k / exits.length) % goods.length];
      if (this.#handTo(exit.x, exit.y, exit.m, good)) {
        add(bag, good, -1);
        piece.next = k + 1;
        return;
      }
    }
  }

  #emitFromDock(piece) {
    this.#emit(piece, piece.stock, this.#around(piece));
  }

  #emitFromMachine(piece) {
    this.#emit(piece, piece.out, this.#around(piece, [piece.dir]));
  }

  #runMachine(piece, dt) {
    if (piece.kind === 'scrapper') {
      if (!piece.job) return void (piece.progress = 0);
      piece.progress += dt;
      if (piece.progress < config.warehouses.scrapSec) return void this.grind?.(piece);
      for (const [g, q] of Object.entries(piece.job)) add(piece.out, g, q);
      Object.assign(piece, { job: null, progress: 0, car: null });
      return;
    }
    const recipe = recipeOf(piece.recipe);
    const ready = recipe && !(recipe.illegal && this.owner?.cop) && Object.entries(recipe.in).every(([g, q]) => (piece.in[g] ?? 0) >= q) && total(piece.out) < config.warehouses.machineSlot;
    if (!ready) {
      piece.progress = 0;
      return;
    }
    piece.progress += dt;
    if (piece.progress < recipe.sec) return;
    if (recipe.vehicle && !this.deliver?.(piece, recipe.vehicle)) return void (piece.progress = recipe.sec); // (finished, but there's a car in the way)
    piece.progress = 0;
    for (const [g, q] of Object.entries(recipe.in)) add(piece.in, g, -q);
    for (const [g, q] of Object.entries(recipe.out)) add(piece.out, g, q);
    if (recipe.illegal) {
      // Contraband production draws attention, much less out in a shack in the woods.
      const value = Object.entries(recipe.out).reduce((sum, [g, q]) => sum + config.goods[g].base * q, 0);
      this.heat += (value / config.warehouses.heatPerValue) * (this.size === 'shack' ? config.warehouses.shackHeat : 1);
      if (this.owner) for (const g of Object.keys(recipe.out)) (this.owner.madeIllegal ??= new Set()).add(g); // (for the achievements)
    }
  }

  /** Anything illegal inside: an illegal machine, or contraband anywhere on the floor? */
  hasIllegal() {
    const bad = (bag) => Object.keys(bag ?? {}).some((g) => config.goods[g]?.illegal && bag[g] >= 1);
    for (const p of this.pieces.values()) {
      if (config.machines[p.kind]?.illegal) return true;
      if (bad(p.stock) || bad(p.in) || bad(p.out) || (p.item && config.goods[p.item.good]?.illegal)) return true;
    }
    return false;
  }

  /** The Militsiya raid: every bit of contraband inside is seized. Returns { good: qty } taken. */
  raid() {
    const seized = {};
    const strip = (bag) => {
      for (const g of Object.keys(bag ?? {})) {
        if (!config.goods[g]?.illegal) continue;
        seized[g] = (seized[g] ?? 0) + Math.floor(bag[g]);
        delete bag[g];
      }
    };
    for (const p of this.pieces.values()) {
      strip(p.stock);
      strip(p.in);
      strip(p.out);
      if (p.item && config.goods[p.item.good]?.illegal) {
        seized[p.item.good] = (seized[p.item.good] ?? 0) + 1;
        p.item = null;
      }
    }
    this.heat = 0;
    return seized;
  }

  /** Property tax, by the minute, from the owner's bank. Returns what was paid (0: the bank didn't change). */
  chargeTax(dt) {
    if (!this.owner) return false;
    this.taxOwed += (config.warehouses.sizes[this.size].taxPerHour * dt) / 3600;
    if (this.taxOwed < 1) return false;
    const due = Math.floor(this.taxOwed);
    if (this.owner.bank < due) {
      this.unpaid = true;
      this.taxOwed = Math.min(this.taxOwed, config.warehouses.sizes[this.size].taxPerHour); // at most an hour behind
      return false;
    }
    this.owner.bank -= due;
    this.taxOwed -= due;
    this.unpaid = false;
    return due;
  }

  // ---- what clients see, and saving ----------------------------------------------------

  /** The layout (changes rarely): pieces without their moving contents. */
  layout() {
    return {
      id: this.id,
      version: this.version,
      owner: this.owner?.name ?? null,
      size: this.size,
      cols: this.cols,
      rows: this.rows,
      origin: this.origin,
      pieces: [...this.pieces.values()].map((p) => ({ id: p.id, kind: p.kind, x: p.x, y: p.y, w: p.w, h: p.h, dir: p.dir, recipe: p.recipe, filter: p.filter })),
    };
  }

  /** What's moving: belt items, machine progress and buffers, dock stock. */
  live() {
    const items = [];
    const machines = [];
    for (const p of this.pieces.values()) {
      if (p.kind === 'container') {
        machines.push([p.id, 0, p.stock]);
      } else if (p.w === 1) {
        if (p.item) items.push([p.x, p.y, p.item.good, Math.round(p.item.p * 100) / 100, p.item.from ?? p.dir, p.item.to ?? p.dir]); // [x, y, good, progress, came in moving, goes out]
      } else if (p.kind.startsWith('dock')) {
        machines.push([p.id, 0, p.stock]);
      } else {
        const recipe = recipeOf(p.recipe);
        const sec = p.kind === 'scrapper' ? config.warehouses.scrapSec : recipe?.sec;
        machines.push([p.id, sec ? Math.round((p.progress / sec) * 100) / 100 : 0, p.in, p.out, ...(p.car ? [p.car] : [])]); // (the car in the scrapper: [type, colour, angle])
      }
    }
    return { id: this.id, items, machines, unpaid: this.unpaid, heat: Math.round(this.heat) };
  }

  /** Everything needed to rebuild it after a restart. */
  save() {
    return {
      size: this.size,
      spent: this.spent,
      taxOwed: this.taxOwed,
      heat: this.heat,
      pieces: [...this.pieces.values()].map(({ kind, x, y, dir, recipe, filter, stock, in: input, out, item, job }) => ({ kind, x, y, dir, recipe, filter, stock, in: input, out, item, job })),
    };
  }

  load(data) {
    this.reset();
    this.spent = data.spent ?? 0;
    this.taxOwed = data.taxOwed ?? 0;
    this.heat = data.heat ?? 0;
    const fit = this.#turnToFit(data.pieces ?? []);
    for (const saved of data.pieces ?? []) {
      if (saved.kind === 'dockIn' || saved.kind === 'dockOut') {
        Object.assign(saved.kind === 'dockIn' ? this.dockIn : this.dockOut, { stock: { ...saved.stock } });
        continue;
      }
      const p = fit(saved);
      if (this.place(p.kind, p.x, p.y, p.dir) !== null) continue;
      const piece = this.at(p.x, p.y);
      if (p.recipe && config.machines[p.kind]?.recipes.includes(p.recipe)) piece.recipe = p.recipe;
      if (p.filter && config.goods[p.filter]) piece.filter = p.filter;
      if (piece.in && p.in && piece.recipe === p.recipe) piece.in = { ...p.in }; // (a recipe no longer allowed resets, inputs and all)
      if (piece.out && p.out) piece.out = { ...p.out };
      if (piece.kind === 'scrapper' && p.job) piece.job = { ...p.job };
      if (piece.w === 1 && p.item && config.goods[p.item.good]) piece.item = { good: p.item.good, p: p.item.p, from: piece.dir, to: piece.dir }; // (it carries on straight)
      if (piece.kind === 'container' && p.stock) piece.stock = { ...p.stock };
    }
    this.version++;
  }

  /**
   * A saved layout may come from a warehouse of this size facing another way (a different map, or a
   * different building after a reset). Finds the quarter turns that put its IN and OUT pallets on
   * this one's, and returns a function turning each saved piece (place and facing) to match.
   */
  #turnToFit(pieces) {
    const savedIn = pieces.find((p) => p.kind === 'dockIn'), savedOut = pieces.find((p) => p.kind === 'dockOut');
    const turned = (p, k) => {
      let { x, y } = p, [w, h] = tilesOf(p.kind, p.dir);
      let rows = k % 2 ? this.cols : this.rows; // the saved floor's height (sizes swap each turn)
      for (let i = 0; i < k; i++) {
        [x, y, w, h] = [rows - y - h, x, h, w]; // 90° clockwise, as buildings turn
        rows = rows === this.rows ? this.cols : this.rows;
      }
      return { ...p, x, y, dir: turn(p.dir ?? 0, k) };
    };
    let k = 0;
    if (savedIn && savedOut) {
      const same = (a, b) => a.x === b.x && a.y === b.y;
      k = [0, 1, 2, 3].find((n) => same(turned(savedIn, n), this.dockIn) && same(turned(savedOut, n), this.dockOut)) ?? 0;
    }
    return (p) => turned(p, k);
  }
}

/** What a car comes apart into, its trunk included. */
export function scrapOf(car, stolen) {
  const { chopParts, scrapParts } = config.warehouses;
  if (car.broken) return { scrap: Math.round((scrapParts[car.type] ?? scrapParts.sedan).scrap / 2) }; // (there's nothing else left in it)
  const bag = stolen ? { hotparts: chopParts[car.type] ?? 6 } : { ...(scrapParts[car.type] ?? scrapParts.sedan) };
  for (const s of car.cargo) if (s?.good) add(bag, s.good, s.qty);
  return bag;
}

/** Every warehouse in a world, and what players do with them. */
export class Warehouses {
  constructor(world) {
    this.world = world;
    this.all = new Map(); // building id -> Warehouse
    for (const b of world.buildings) if (WAREHOUSE_SIZES[b.type] && b.grid) this.all.set(b.id, new Warehouse(b));
    for (const w of this.all.values()) {
      w.covered = (r) => world.furnishings?.covers(r) ?? false;
      w.deliver = (piece, type) => this.#deliver(w, piece, type);
      w.grind = (piece) => this.world.grinders.push({ r: w.rectOf(piece), sec: piece.progress });
    }
    this.taxTimer = 0;
    this.changed = false; // something worth saving happened
    this.events = []; // raids, for the room to tell the owner about
    // Factories saved before a restart (the map is new each time): [{ accountId, slot, data }]. Each
    // waits here until its owner loads it into a free warehouse of the same size (see 'bring').
    this.stored = [];
  }

  get time() {
    return this.world.economy.time;
  }

  step(dt) {
    for (const w of this.all.values()) {
      if (w.heat >= 100) this.events.push({ account: w.owner, kind: 'raid', building: w.id, seized: w.raid() });
      w.step(dt);
    }
    this.taxTimer += dt;
    if (this.taxTimer < 1) return;
    for (const w of this.all.values()) {
      const paid = w.chargeTax(this.taxTimer);
      if (!paid) continue;
      this.world.onBankChange?.(w.owner);
      this.world.hires?.collectTax(paid); // (to whoever rules in the governor's place)
    }
    this.taxTimer = 0;
  }

  /** Property tax on account's warehouses, an hour. */
  taxOf(account) {
    return account ? [...this.all.values()].reduce((sum, w) => sum + (w.owner === account ? config.warehouses.sizes[w.size].taxPerHour : 0), 0) : 0;
  }

  /** The warehouse a point is inside, if any. */
  containing(x, y) {
    for (const w of this.all.values()) if (w.contains(x, y)) return w;
    return null;
  }

  /** Is `door` a locked warehouse door, as far as player p is concerned? */
  lockedFor(door, p) {
    const w = this.all.get(door.building);
    // Anyone inside can always get out.
    return Boolean(w?.owner && w.owner !== p.account && w.unlockedUntil < this.time && !w.contains(p.x, p.y));
  }

  /** A picked lock: anyone can open the doors for a while. */
  unlock(door) {
    const w = this.all.get(door.building);
    if (w) w.unlockedUntil = this.time + config.warehouses.unlockedSec;
  }

  /** Does `account` already own a warehouse of this size? (One of each size per player.) */
  #ownsSize(account, size) {
    return [...this.all.values()].some((x) => x.owner && x.ownerId === account.id && x.size === size);
  }

  #nearDock(p, w, dock) {
    const r = w.rectOf(dock);
    const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
    const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
    return Math.hypot(dx, dy) < config.warehouses.dockReach + p.radius;
  }

  /**
   * Everything players do: buy, sell, place, remove, rotate, configure (building, owner only, from
   * inside); load (cargo -> IN dock), take (OUT dock -> cargo; or IN dock with `dock: 'in'`).
   * Returns an error code, or null.
   */
  action(p, msg) {
    const w = this.all.get(msg.id);
    if (!w) return 'unknown';
    const account = p.account;
    const mine = Boolean(account && w.owner === account);
    const size = config.warehouses.sizes[w.size];
    const result = (() => {
      if (msg.action === 'buy') {
        if (w.owner) return 'already_owned';
        if (!w.contains(p.x, p.y) && Math.hypot(w.building.x + w.building.w / 2 - p.x, w.building.y + w.building.h / 2 - p.y) > Math.max(w.building.w, w.building.h)) return 'too_far';
        if (!account || account.guest) return 'need_account';
        if (this.#ownsSize(account, w.size)) return 'one_per_size';
        if (size.illegalOnly && account.cop) return 'cop_no_illegal'; // (a shack only takes illegal machines)
        if (this.stored.some((r) => r.accountId === account.id && r.data.size === w.size)) return 'load_saved_instead'; // (you've a saved one of this size: load it)
        if (account.bank < size.price) return 'not_enough_bank';
        account.bank -= size.price;
        w.reset();
        Object.assign(w, { owner: account, ownerId: account.id, spent: size.price, taxOwed: 0, unpaid: false });
        this.world.onBankChange?.(account);
        return null;
      }
      if (msg.action === 'bring') {
        // Your factory from before the restart, moved into this free warehouse of the same size (no charge).
        if (w.owner) return 'already_owned';
        if (!w.contains(p.x, p.y) && Math.hypot(w.building.x + w.building.w / 2 - p.x, w.building.y + w.building.h / 2 - p.y) > Math.max(w.building.w, w.building.h)) return 'too_far';
        const row = account?.id ? this.stored.find((r) => r.accountId === account.id && r.data.size === w.size) : null;
        if (!row) return 'nothing_stored';
        if (this.#ownsSize(account, w.size)) return 'one_per_size';
        this.stored.splice(this.stored.indexOf(row), 1);
        w.load(row.data);
        Object.assign(w, { owner: account, ownerId: account.id, unpaid: false });
        this.world.furnishings.loadIn(w.building, row.data.furnishings, account); // its cabinets and all
        return null;
      }
      if (msg.action === 'load' || msg.action === 'take') {
        const dock = msg.action === 'load' || msg.dock === 'in' ? w.dockIn : w.dockOut;
        const stealing = !mine;
        if (stealing && (msg.action === 'load' || !w.owner)) return 'not_owner';
        if (stealing && w.unlockedUntil < this.time) return 'locked';
        if (!this.#nearDock(p, w, dock)) return 'too_far';
        const holder = this.world.economy.cargoOf(p);
        let moved = 0;
        if (msg.action === 'load') {
          for (const [good, have] of Object.entries(holder.items)) {
            const qty = Math.min(have, config.warehouses.dockCapacity - total(dock.stock));
            if (qty <= 0) continue;
            holder.add(good, -qty);
            add(dock.stock, good, qty);
            moved += qty;
          }
          return moved ? null : 'nothing_to_load';
        }
        for (const [good, have] of Object.entries(dock.stock)) {
          const qty = Math.min(Math.floor(have), holder.room(good));
          if (qty <= 0) continue;
          add(dock.stock, good, -qty);
          holder.add(good, qty);
          moved += qty;
        }
        if (!moved) return total(dock.stock) ? 'no_room' : 'nothing_to_take';
        if (stealing) this.world.police.crime(p, 'break_in');
        return null;
      }
      if (msg.action === 'ptake' || msg.action === 'pput') return this.#byHand(p, w, mine, msg);
      if (!mine) return 'not_owner';
      if (msg.action === 'sell') {
        if (this.world.furnishings.anyIn(w.building)) return 'remove_furniture_first';
        account.bank += Math.floor(w.spent * config.warehouses.sellBack);
        w.reset();
        Object.assign(w, { owner: null, ownerId: null, spent: 0, taxOwed: 0, unpaid: false });
        this.world.onBankChange?.(account);
        return null;
      }
      if (!w.contains(p.x, p.y)) return 'go_inside';
      const x = msg.x | 0;
      const y = msg.y | 0;
      if (msg.action === 'grab') { // the item riding a belt, into your cargo
        const piece = w.at(x, y);
        if (!piece?.item) return 'nothing_there';
        const holder = this.world.economy.cargoOf(p);
        if (holder.room(piece.item.good) < 1) return 'no_room';
        holder.add(piece.item.good, 1);
        piece.item = null;
        return null;
      }
      if (msg.action === 'place') {
        const price = Warehouse.price(msg.kind);
        if (price === null) return 'unknown';
        if (config.machines[msg.kind]?.illegal && account.cop) return 'cop_no_illegal';
        if (!w.canPlace(msg.kind, x, y, msg.dir | 0)) return 'blocked';
        if (account.bank < price) return 'not_enough_bank';
        const error = w.place(msg.kind, x, y, msg.dir | 0);
        if (error) return error;
        account.bank -= price;
        w.spent += price;
        this.world.onBankChange?.(account);
        return null;
      }
      if (msg.action === 'run') { // belts dragged over the floor: all of it, or none if it costs too much
        const plan = w.planRun(x, y, msg.path);
        if (!plan.length) return 'blocked';
        const price = plan.reduce((sum, b) => sum + Warehouse.price(b.kind) - (b.piece ? Warehouse.price(b.piece.kind) : 0), 0);
        if (account.bank < price) return 'not_enough_bank';
        w.run(plan);
        account.bank -= price;
        w.spent += price;
        this.world.onBankChange?.(account);
        return null;
      }
      if (msg.action === 'remove') {
        const piece = w.removeAt(x, y);
        if (typeof piece === 'string') return piece;
        const price = Warehouse.price(piece.kind); // moving things around is free: full refund
        account.bank += price;
        w.spent = Math.max(0, w.spent - price);
        this.world.onBankChange?.(account);
        return null;
      }
      if (msg.action === 'mload' || msg.action === 'mtake') {
        const piece = w.at(x, y);
        if (!piece || !config.machines[piece.kind]) return 'nothing_there';
        if (!this.#nearPiece(p, w, piece)) return 'too_far';
        return msg.action === 'mload' ? this.#loadMachine(p, piece, msg.slot | 0) : this.#takeFromMachine(p, piece, msg.dock === 'in' ? 'in' : 'out');
      }
      if (msg.action === 'scrap') return this.#scrap(p, w, w.at(x, y));
      if (msg.action === 'rotate') return w.rotateAt(x, y);
      if (msg.action === 'configure') return w.configure(x, y, String(msg.value ?? ''), hotbarOf(p));
      return 'unknown';
    })();
    if (result === null) this.changed = true;
    return result;
  }

  /** A finished car: standing on the builder, its owner's name on it (and in their garage). False if something's in the way. */
  #deliver(w, piece, type) {
    const r = w.rectOf(piece);
    if (this.#carsOn(r, 40).length) return false;
    const v = this.world.addVehicle(type, r.x + r.w / 2, r.y + r.h / 2, Math.atan2(DIRS[piece.dir][1], DIRS[piece.dir][0]), w.owner);
    this.world.onCarBought?.(v);
    this.events.push({ account: w.owner, kind: 'car_built', building: w.id, type });
    this.changed = true;
    return true;
  }

  /** Vehicles whose middle is on (or within `margin` of) a rect. */
  #carsOn(r, margin = 0) {
    return [...this.world.vehicles.values()].filter((v) => v.x > r.x - margin && v.x < r.x + r.w + margin && v.y > r.y - margin && v.y < r.y + r.h + margin);
  }

  /**
   * The car scrapper: the car standing on it is taken apart. One of your own, or one nobody owns, gives scrap,
   * glass and a few parts; a stolen one gives stolen parts (contraband). What was in its trunk comes out too.
   */
  #scrap(p, w, piece) {
    if (piece?.kind !== 'scrapper') return 'nothing_there';
    if (piece.job || total(piece.out) >= config.warehouses.machineSlot) return piece.job ? 'scrapper_busy' : 'scrapper_full';
    const car = this.#carsOn(w.rectOf(piece)).find((v) => !v.driver && !v.passenger && !v.roadblock);
    if (!car) return 'no_car_on_it';
    const world = this.world;
    piece.job = scrapOf(car, world.isStolenFor(car, p));
    piece.progress = 0;
    piece.car = [car.type, car.color, Math.round(car.angle * 100) / 100]; // (to be seen going in)
    if (car.police) world.police.crime(p, 'steal_police_car'); // only if someone sees
    world.takeCarAway(car, car.owner === p.account);
    return null;
  }

  /**
   * By hand at a pallet (dock) or container: 'ptake' moves up to `qty` of `good` into your cargo,
   * 'pput' moves up to `qty` of it from your cargo onto it. Taking from someone else's (lock picked) is a break-in.
   */
  #byHand(p, w, mine, msg) {
    const piece = w.at(msg.x | 0, msg.y | 0);
    if (!piece || !(piece.kind === 'dockIn' || piece.kind === 'dockOut' || piece.kind === 'container')) return 'nothing_there';
    if (!mine && (msg.action === 'pput' || !w.owner)) return 'not_owner';
    if (!mine && w.unlockedUntil < this.time) return 'locked';
    if (!(piece.kind === 'container' ? this.#nearPiece(p, w, piece) : this.#nearDock(p, w, piece))) return 'too_far';
    const good = msg.good;
    if (!config.goods[good]) return 'unknown';
    const holder = this.world.economy.cargoOf(p);
    if (msg.action === 'pput') {
      const room = (piece.kind === 'container' ? config.warehouses.containerCapacity : config.warehouses.dockCapacity) - total(piece.stock);
      const food = foodAs(p, good); // shop food that counts as this good (energy drinks)
      const have = holder.count(good) + food.reduce((n, s) => n + s.qty, 0);
      const qty = Math.min(msg.qty, have, Math.floor(room));
      if (qty <= 0) return have ? 'no_room' : 'not_carrying';
      let left = qty - Math.min(qty, holder.count(good));
      holder.add(good, -(qty - left));
      for (const s of food) {
        const n = Math.min(left, s.qty);
        s.qty -= n;
        left -= n;
        if (s.qty <= 0) p.inventory[p.inventory.indexOf(s)] = null;
      }
      add(piece.stock, good, qty);
      return null;
    }
    const qty = Math.min(msg.qty, Math.floor(piece.stock[good] ?? 0), holder.room(good));
    if (qty <= 0) return piece.stock[good] >= 1 ? 'no_room' : 'nothing_to_take';
    add(piece.stock, good, -qty);
    holder.add(good, qty);
    if (!mine) this.world.police.crime(p, 'break_in');
    return null;
  }

  #nearPiece(p, w, piece) {
    const r = w.rectOf(piece);
    return Math.hypot(Math.max(r.x - p.x, 0, p.x - (r.x + r.w)), Math.max(r.y - p.y, 0, p.y - (r.y + r.h))) < 140 + p.radius;
  }

  /** By hand: a hotbar slot of one of the recipe's inputs into the machine's input slot. */
  #loadMachine(p, piece, index) {
    const stack = p.inventory[index];
    const good = stack?.good ?? config.economy.menu[stack?.food]?.good; // (a shop energy drink is an energy drink)
    if (!good) return 'nothing_there';
    const recipe = recipeOf(piece.recipe);
    if (!recipe?.in[good]) return 'wrong_input';
    const qty = Math.min(stack.qty, slotMax(recipe, good) - (piece.in[good] ?? 0));
    if (qty <= 0) return 'machine_full';
    stack.qty -= qty;
    if (stack.qty <= 0) p.inventory[index] = null;
    add(piece.in, good, qty);
    return null;
  }

  /** By hand: everything in the machine's output (or input) slot into your cargo, as much as fits. */
  #takeFromMachine(p, piece, which) {
    const bag = piece[which];
    const holder = this.world.economy.cargoOf(p);
    let moved = 0;
    for (const [good, have] of Object.entries(bag)) {
      const qty = Math.min(Math.floor(have), holder.room(good));
      if (qty <= 0) continue;
      add(bag, good, -qty);
      holder.add(good, qty);
      moved += qty;
    }
    if (!moved) return total(bag) >= 1 ? 'no_room' : 'nothing_to_take';
    return null;
  }

  /** Owner names, for map labels. */
  ownership() {
    return [...this.all.values()].map((w) => [w.id, w.owner?.name ?? null]);
  }

  /** Logged off: each factory they own is put away as after a restart, to bring back into a free warehouse of its size. */
  unload(account) {
    if (!account?.id) return;
    const furn = this.world.furnishings;
    for (const [slot, w] of this.slots()) {
      if (w.ownerId !== account.id) continue;
      this.stored.push({ slot, accountId: w.ownerId, data: { ...w.save(), furnishings: furn.saveIn(w.building) } });
      furn.removeIn(w.building);
      w.reset();
      Object.assign(w, { owner: null, ownerId: null, spent: 0, taxOwed: 0, unpaid: false, heat: 0 });
      this.changed = true;
    }
  }

  // ---- saving ---------------------------------------------------------------------

  /** Sizes of the saved factories account has waiting to be loaded into a free warehouse. */
  storedFor(account) {
    return account?.id ? this.stored.filter((r) => r.accountId === account.id).map((r) => r.data.size) : [];
  }

  /** slot name -> warehouse; a slot is "<size>-<n>", the n-th warehouse of that size by building id. */
  slots() {
    const out = new Map();
    const seen = {};
    for (const w of [...this.all.values()].sort((a, b) => a.id - b.id)) {
      seen[w.size] = (seen[w.size] ?? 0) + 1;
      out.set(`${w.size}-${seen[w.size]}`, w);
    }
    return out;
  }

  slotOf(w) {
    for (const [slot, x] of this.slots()) if (x === w) return slot;
    return null;
  }

  /** Rows to save: one per owned warehouse, and the ones still waiting to be loaded. */
  toSave() {
    return [...[...this.slots()].filter(([, w]) => w.owner).map(([slot, w]) => ({ slot, accountId: w.ownerId, data: { ...w.save(), furnishings: this.world.furnishings.saveIn(w.building) } })), ...this.stored];
  }
}
