import { config } from '../config.js';

// Stopping somebody for a talk (E): they stand still and look at you till it's over. What is said is the browser's
// business (src/smalltalk.js, src/characters.js); this only keeps them there. Whoever moves people about leaves
// anyone with a `talk` where they are. People go by a key: a number (townspeople) or 'crew:5' (the governor's
// household, gangsters, goons, guards), 'cop:5', 'sister:5' (Katya at home), 'oil:5' (the oil hall's people).

export class Chats {
  constructor(world) {
    this.world = world;
    this.time = 0;
    this.on = new Set(); // everyone being talked to
  }

  #find(key) {
    if (typeof key === 'number') return this.world.townsfolk.people.find((o) => o.id === key && !(o.inside > 0));
    const [kind, n] = key.split(':'), id = Number(n);
    if (kind === 'crew') return this.world.hires.list.find((h) => h.id === id);
    if (kind === 'cop') return this.world.police.units.find((u) => u.officer.id === id)?.officer;
    if (kind === 'sister') return [...this.world.sisters.homes.values()].find((s) => s.id === id);
    if (kind === 'oil') return this.world.oilHall?.folk.find((f) => f.id === id);
    return null;
  }

  /** Has `person` something better to do than talk to p? */
  #busy(key, person, p) {
    if (typeof key === 'number') return Boolean(person.fight || person.flee || person.job?.kind === 'cook');
    if (person.health <= 0) return true;
    if (key.startsWith('crew')) return Boolean(person.vehicle || person.aiming || person.holdup || person.stealing || person.jailed || person.role === 'hitman' || [...(person.foes?.values() ?? [])].some((t) => t > this.world.hires.time) || (person.oil && !person.employer));
    if (key.startsWith('cop')) {
      const u = this.world.police.units.find((x) => x.officer === person);
      return !u || Boolean(u.target || p.wanted || person.vehicle || (u.car && !person.onFoot && !u.post?.guard));
    }
    if (key.startsWith('sister')) return person.account !== p.account;
    return person.state !== 'pump' && person.state !== 'sit';
  }

  /** E: p stops them for a talk. Returns an error, or null. */
  start(p, key) {
    const c = config.talk, person = this.#find(key);
    if (p.vehicle || p.hidden || p.robbing) return 'busy';
    if (!person || Math.hypot(person.x - p.x, person.y - p.y) > c.reach + p.radius + 40) return 'nobody_there';
    if (this.#busy(key, person, p)) return 'no_talk';
    if (person.talk && person.talk.with !== p && this.#still(person)) return 'talking_already';
    this.stop(p);
    person.talk = { with: p, key, until: this.time + c.sec };
    p.talkingTo = person;
    this.on.add(person);
    return null;
  }

  /** p's done talking. */
  stop(p) {
    if (p.talkingTo?.talk?.with === p) this.#over(p.talkingTo);
    p.talkingTo = null;
  }

  #over(person) {
    this.on.delete(person);
    if (person.talk?.with.talkingTo === person) person.talk.with.talkingTo = null;
    person.talk = null;
  }

  /** Still talking? (Not once either's gone, p's in a car or dead, they've been hurt, or it's gone on too long.) */
  #still(person) {
    const { with: p, key, until } = person.talk;
    return p.talkingTo === person && p.alive && !p.vehicle && !p.hidden && this.world.players.get(p.id) === p && this.time < until
      && Math.hypot(p.x - person.x, p.y - person.y) < config.talk.leave && this.#find(key) === person && !this.#busy(key, person, p);
  }

  step(dt) {
    this.time += dt;
    for (const person of this.on) {
      if (!person.talk) this.on.delete(person);
      else if (this.#still(person)) person.angle = Math.atan2(person.talk.with.y - person.y, person.talk.with.x - person.x);
      else this.#over(person);
    }
  }

  /** Who p's talking to, for the browser: their key, or 0. */
  keyOf(p) {
    return p.talkingTo?.talk?.key ?? 0;
  }
}
