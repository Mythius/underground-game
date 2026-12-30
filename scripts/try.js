// A private copy to try things in: everyone who joins is signed in and an admin, so every page and world is open.
//   node scripts/try.js            then http://localhost:5055
// In the chat, "give grenade 5" puts that in your hotbar (any weapon or good), "skip season" goes on to the
// next one ("skip season 4": a year), and "give money 5000" is cash in hand (most shops only take cash) and the same in your bank.
// It only answers this machine, and won't start in the live game's folder. Its accounts are in this copy's data/.
import { sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url));
if (process.platform !== 'win32' && here.includes(`${sep}Github${sep}underground-game${sep}`)) {
  console.error("This is the live game's folder. Run it in a test copy.");
  process.exit(1);
}
process.env.HOST = '127.0.0.1'; // (never open to the network: everyone's an admin)
process.env.PORT ??= '5055';

const { config } = await import('../src/config.js');
const { AccountStore } = await import('../src/accounts.js');
const { Room } = await import('../src/game/Room.js');
const { makeWeapon } = await import('../src/game/entities.js');

AccountStore.prototype.linkedLogin = () => ({ provider: 'google', email: config.adminEmails[0] });

const chat = Room.prototype.chat;
Room.prototype.chat = function (client, text) {
  const skip = /^skip seasons? ?(\d+)?$/i.exec(text.trim());
  if (skip) { this.env.time += Number(skip[1] ?? 1) * config.environment.seasonSec; return; }
  const [, what, n] = /^give (\w+) ?(\d+)?$/i.exec(text.trim()) ?? [];
  const p = client.player;
  if (!what || !p?.alive) return chat.call(this, client, text);
  const say = (line) => chat.call(this, client, line);
  if (what === 'money') { p.cash += Number(n ?? 1000); p.account.bank += Number(n ?? 1000); return; }
  const gear = config.depths.gear[what];
  if (gear) return say('(masks, tanks and coats come from the traders: "give vodka 20" and buy one)');
  const slot = p.inventory.findIndex((s) => !s);
  if (slot < 0) return say('(my hotbar is full)');
  const weapon = config.weapons[what];
  if (weapon) p.inventory[slot] = { ...makeWeapon(what), ...(weapon.contraband ? { illegal: true } : {}) };
  else if (config.goods[what]) p.inventory[slot] = { good: what, qty: Number(n ?? 5) };
  else say(`(there's no "${what}")`);
};

await import('../src/index.js');
console.log(`\nTry it at http://localhost:${process.env.PORT}\n`);
