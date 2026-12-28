import { config } from '../config.js';
import { logger } from '../utils/logger.js';
import { loadSavedMap } from './mapFile.js';
import { depthMap } from './depths.js';
import { Room } from './Room.js';
import { undergroundMap } from './underground.js';
import { WinterMorning, tutorialMap } from './tutorial.js';

/** Places clients into rooms, creating new ones as existing rooms fill up. */
export class RoomManager {
  /**
   * onBankChange(account) is called whenever a player's bank balance changes, to save it.
   * `store` (an AccountStore) saves the first room's owned warehouses.
   */
  constructor({ onBankChange = null, store = null } = {}) {
    this.onBankChange = onBankChange;
    this.store = store;
    this.rooms = new Map();
    this.map = loadSavedMap(); // the admin-saved map, or null for random maps
    this.levels = new Map(); // the rooms for the worlds under the town ('underground', then config.depths.order), while anyone's in them
    this.idleTimers = new Map(); // (each stops a while after the last one leaves it)
    this.tutorial = null; // the newcomers' world (the cabin in the woods), while any newcomer's in it
    this.tutorialTimer = null;
    this.townTimer = null; // (pauses the town a while after the last one in it, or under it, goes)
  }

  /** The town room the underground lies under (the saved one). */
  get town() {
    return [...this.rooms.values()].find((r) => r.kind === 'town' && r.store) ?? [...this.rooms.values()].find((r) => r.kind === 'town') ?? null;
  }

  /** The room for the world right under the town, if it's running. */
  get underground() {
    return this.levels.get('underground') ?? null;
  }

  /** How many are down in any of the worlds under the town. */
  get #below() {
    return [...this.levels.values()].reduce((n, r) => n + r.size, 0);
  }

  /** Whoever's playing `account`, in whichever world. */
  #clientOf(account) {
    for (const r of this.rooms.values()) for (const c of r.clients) if (c.account === account) return c;
    return null;
  }

  /** The room for a world under the town, started up the first time someone needs it. */
  #levelRoom(kind) {
    clearTimeout(this.idleTimers.get(kind));
    if (this.levels.has(kind)) return this.levels.get(kind);
    const town = this.town;
    const t = performance.now();
    const room = new Room(kind === 'underground' ? undergroundMap(town.world) : depthMap(kind), this.store, { kind, env: town.env });
    room.onBankChange = this.onBankChange;
    room.townHires = () => this.town?.world.hires ?? null; // (whoever rules up in town can be killed down here too)
    room.clientOf = (account) => this.#clientOf(account);
    room.onTravel = (client, to, at) => this.travel(client, to, at);
    this.rooms.set(room.id, room);
    room.start();
    this.levels.set(kind, room);
    logger.info(`${kind} loaded`, { room: room.id, ms: Math.round(performance.now() - t) });
    return room;
  }

  /** The tutorial's room, started up when a newcomer needs it (always winter, always morning). */
  #tutorialRoom() {
    clearTimeout(this.tutorialTimer);
    if (this.tutorial) return this.tutorial;
    const t = performance.now();
    const room = new Room(tutorialMap(), this.store, { kind: 'tutorial', env: new WinterMorning() });
    room.onBankChange = this.onBankChange;
    room.onTravel = (client, to, at) => this.travel(client, to, at);
    room.onTutorialDone = (client, how) => this.leaveTutorial(client, how);
    this.rooms.set(room.id, room);
    room.start();
    this.tutorial = room;
    logger.info('tutorial loaded', { room: room.id, ms: Math.round(performance.now() - t) });
    return room;
  }

  /** No newcomers left in it: stop it after a while. */
  #idleTutorial() {
    const room = this.tutorial;
    if (!room || room.size) return;
    clearTimeout(this.tutorialTimer);
    this.tutorialTimer = setTimeout(() => {
      if (this.tutorial !== room || room.size) return;
      room.stop();
      this.rooms.delete(room.id);
      this.tutorial = null;
      logger.info('tutorial unloaded', { room: room.id });
    }, config.tutorial.idleSec * 1000);
    this.tutorialTimer.unref?.();
  }

  #roomFor(to) {
    if (to !== 'tutorial') this.#wakeTown(); // (the underground runs on the town's clock)
    return to === 'underground' || config.depths.order.includes(to) ? this.#levelRoom(to) : to === 'tutorial' ? this.#tutorialRoom() : this.town;
  }

  #left(room) {
    if (this.levels.get(room.kind) === room) this.#idleLevel(room);
    if (room === this.tutorial) this.#idleTutorial();
    this.#idleTown();
  }

  /** Someone's coming to town (or under it): carry on where it paused. */
  #wakeTown() {
    clearTimeout(this.townTimer);
    const town = this.town;
    if (town && !town.timer) {
      town.start();
      logger.info('town resumed', { room: town.id });
    }
  }

  /** Nobody in town or under it: pause it after a while (it all stays just as it was). */
  #idleTown() {
    const town = this.town;
    if (!town?.timer || town.size || this.#below) return;
    clearTimeout(this.townTimer);
    this.townTimer = setTimeout(() => {
      if (this.town !== town || town.size || this.#below || !town.timer) return;
      town.stop();
      logger.info('town paused', { room: town.id });
    }, config.town.idleSec * 1000);
    this.townTimer.unref?.();
  }

  /**
   * Out of the tutorial for good, on to town: they skipped it (`how` 'skip': home, as usual), or the black
   * ice put them into a tree ('crash': they wake up in the gulag, owing more coal than they'll ever dig).
   * Nothing from the tutorial comes along.
   */
  leaveTutorial(client, how) {
    const from = client.room, account = client.account;
    if (!from || from !== this.tutorial || !this.town) return false;
    if (account?.id && !account.guest && this.store) {
      this.store.setTutorial(account.id, true); // (what they had saved from before the tutorial is untouched: it never saves anything)
      if (how === 'crash' && !account.prison) this.store.setPrison(account.id, { quota: config.tutorial.quota, coal: 0, bail: config.tutorial.bail, lyosha: true });
    } else if (account) account.tutorial = true;
    from.removeClient(client, { travel: true });
    this.#wakeTown();
    this.town.addClient(client);
    if (client.name) this.town.spawn(client, client.name, client.look ?? null);
    this.#idleTutorial();
    return true;
  }

  /** Nobody down there: stop it after a while (loot and all start afresh next time). */
  #idleLevel(room) {
    if (room.size) return;
    clearTimeout(this.idleTimers.get(room.kind));
    const timer = setTimeout(() => {
      if (this.levels.get(room.kind) !== room || room.size) return;
      this.#closeLevel(room);
      logger.info(`${room.kind} unloaded`, { room: room.id });
    }, (room.kind === 'underground' ? config.underground : config.depths).idleSec * 1000);
    timer.unref?.();
    this.idleTimers.set(room.kind, timer);
  }

  #closeLevel(room) {
    clearTimeout(this.idleTimers.get(room.kind));
    room.stop();
    this.rooms.delete(room.id);
    this.levels.delete(room.kind);
  }

  /**
   * A player goes to the other world ('underground' or 'town') with what they carry: down a trapdoor
   * (`at`: where it is in town), up a ladder (`at`: where it is down there), by a passage between the worlds
   * under it (`at`: { passage: the world they've come from }), or the admin's switch.
   */
  travel(client, to, at = null) {
    const from = client.room;
    if (!from || from.kind === to) return false;
    const dest = this.#roomFor(to);
    if (!dest) return false;
    const carry = from.takeOut(client);
    if (!carry) {
      this.#left(from);
      if (dest !== from && !dest.size) this.#left(dest);
      return false;
    }
    dest.addClient(client);
    // (the admin's switch: at the foot of any ladder down there; in town, wherever they'd spawn)
    const ladders = to === 'underground' && !at ? dest.world.underground.layout.ladders.filter((l) => !l.vent) : [];
    if (ladders.length) {
      const l = ladders[Math.floor(Math.random() * ladders.length)];
      at = { x: l.x / config.underground.scale, y: l.y / config.underground.scale };
    }
    const w = dest.world, way = at?.passage && w.underground?.layout.passages?.find((o) => o.to === at.passage);
    const spot = w.depths ? w.depths.arrival(at?.passage) : at?.passage ? way ?? w.underground?.arrival(0, 0) : !at ? null : to === 'underground' ? dest.world.underground.arrival(at.x, at.y) : at.vent ? dest.world.ventArrival() : dest.world.trapdoorArrival(at.x, at.y); // (the oil hall office's ladder: up out of a sewer vent)
    dest.bringIn(client, carry, spot);
    this.#left(from);
    return true;
  }

  /** Not playing just now (in the menu, or dead): over to the other world's room, ready to spawn there. */
  place(client, to) {
    const from = client.room;
    if (!from || from.kind === to) return;
    const dest = this.#roomFor(to);
    if (!dest) return;
    from.removeClient(client, { travel: true });
    dest.addClient(client);
    this.#left(from);
  }

  /** The map the editor should start from: the saved one, or what the first room is using. */
  currentMap() {
    return this.map ?? this.town?.world.toMap() ?? null;
  }

  /** Use a newly saved map everywhere, right away. */
  applyMap(map) {
    this.map = map;
    // Anyone underground comes back up to the new town (the underground is dug again under it next time).
    for (const under of [...this.levels.values()]) {
      for (const c of [...under.clients]) if (!this.travel(c, 'town')) this.place(c, 'town'); // (with what they carry)
      this.#closeLevel(under);
    }
    for (const room of this.rooms.values()) room.loadMap(map);
  }

  #openRoom() {
    const persistent = this.store && ![...this.rooms.values()].some((r) => r.store);
    const room = new Room(this.map, persistent ? this.store : null);
    room.onBankChange = this.onBankChange;
    room.everyone = (msg) => this.broadcastAll(msg);
    room.clientOf = (account) => this.#clientOf(account);
    room.onTravel = (client, to, at) => this.travel(client, to, at);
    this.rooms.set(room.id, room);
    room.start();
    return room;
  }

  /** Keep one room running even with nobody in it, so the editor always has the live map to load. */
  warm() {
    if (this.rooms.size === 0) this.#openRoom();
    this.#idleTown(); // (nobody's on yet)
  }

  join(client) {
    const room = [...this.rooms.values()].find((r) => r.kind === 'town' && !r.isFull) ?? this.#openRoom();
    if (room === this.town) this.#wakeTown();
    room.addClient(client);
    return room;
  }

  leave(client) {
    const room = client.room;
    if (!room) return;
    room.removeClient(client);
    if (this.levels.get(room.kind) === room || room === this.tutorial) {
      this.town?.release(client.account); // (logged off down there: their things up in town are put away)
      return this.#left(room);
    }
    // Keep one room warm (paused while nobody's about); tear down extra empty rooms.
    if (room.size === 0 && [...this.rooms.values()].filter((r) => r.kind === 'town').length > 1) {
      room.stop();
      this.rooms.delete(room.id);
    }
    this.#idleTown();
  }

  /** A message to everyone in every room. */
  broadcastAll(msg) {
    for (const room of this.rooms.values()) room.broadcast(msg);
  }

  stats() {
    return [...this.rooms.values()].map((r) => ({
      id: r.id,
      kind: r.kind,
      clients: r.size,
      players: r.world.players.size,
      tick: r.world.tick,
      avgTickMs: Math.round(r.stats.avgTickMs * 100) / 100,
      maxTickMs: Math.round(r.stats.maxTickMs * 100) / 100,
    }));
  }

  stopAll() {
    for (const t of this.idleTimers.values()) clearTimeout(t);
    clearTimeout(this.tutorialTimer);
    clearTimeout(this.townTimer);
    for (const room of this.rooms.values()) room.stop();
    this.rooms.clear();
  }
}
