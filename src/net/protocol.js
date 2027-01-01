import { config } from '../config.js';

// Everything any trader has, underground or in the worlds below it.
const TRADES = new Set([config.underground.trades, ...config.depths.order.map((w) => config.depths[w].trades)].flatMap(Object.keys));
import { censor, rudeName } from '../moderation.js';

// Every message is a JSON object with a `t` (type) field.

export const ClientMsg = Object.freeze({
  JOIN: 'join', // { t, name, look: { skin, shirt, pants, hat, coat?, shades?, goggles? }, token? } -> spawn or respawn (token = logged-in session)
  INPUT: 'input', // { t, seq, angle, throttle, boost (sprint), aim, fire, reload, use (E: doors/vehicles), slot, gas, steer, drift, rob (F held), light (flashlight on, underground) }
  PING: 'ping', // { t, ts }
  CHAT: 'chat', // { t, text }
  REPORT: 'report', // { t, id (player id), reason, text } report a player to the admin
  FEEDBACK: 'feedback', // { t, kind ('bug' | 'request'), text } a bug report or an update request, for the admin
  BUY: 'buy', // { t, item } from a shopkeeper you're standing next to (it goes into your hotbar)
  EAT: 'eat', // { t } E with food selected: eat one (heals over a few seconds)
  BANK: 'bank', // { t, action: 'deposit' | 'withdraw', amount } at an ATM or bank teller
  INSPECT: 'inspect', // { t, id } -> PLACE: what a market or factory (by building id) has
  TRADE: 'trade', // { t, id, good, qty, side: 'buy' | 'sell' | 'under' (contraband over a shop counter) } at a market
  FACTORY: 'factory', // { t, id, action: 'process' } toll processing at a city factory
  WAREHOUSE: 'wh', // { t, id, action: 'buy' | 'bring' (load your saved factory into this free one) | 'sell' | 'place' | 'run' (belts from x,y the ways in `path`: '0011' is twice east, twice south) | 'remove' | 'rotate' | 'configure' | 'load' | 'take' | 'mload' (hotbar slot -> machine at x,y) | 'mtake' (machine's 'in'/'out' slot -> cargo, via dock) | 'ptake' / 'pput' (qty of good off / onto the pallet or container at x,y, by hand) | 'grab' (the item riding the belt at x,y -> cargo), kind?, x?, y?, dir?, value?, slot?, dock?, good?, qty? }
  REFUEL: 'refuel', // { t, can? } fill your car at a gas station, or (can) pour the fuel in your hand into the car beside you
  DROP: 'drop', // { t, slot? } Q (the selected hotbar slot) or dragging a slot out of the hotbar; { t, cash } X: drop cash on the ground
  TEAM: 'team', // { t, action: 'invite' (id = player id) | 'accept' | 'decline' (id = inviter's client id) | 'leave', id? }
  BUY_GUN: 'buygun', // { t, id, type, try? } at a gun store (cash); try: borrow one for the shooting range
  BUY_CAR: 'buycar', // { t, id, type } at a car dealership (bank)
  SELL_CAR: 'sellcar', // { t, id } at a car dealership: the car you came in
  PICKPOCKET: 'pickpocket', // { t } F: try to lift cash from the nearest person (the minigame starts)
  TALK: 'talk', // { t, id } E on someone: stop them for a talk (id: a townsperson's number, or 'crew:5', 'cop:5', 'sister:5', 'oil:5'; 0: done talking)
  JUNK: 'junk', // { t, action: 'buy' (+ i: which broken car) | 'crush' (the car on the crusher) | 'feed' (the dog) } at the junkyard
  LEDGER: 'ledger', // { t } what I've earned and spent (while the pointer's on my money)
  CASINO: 'casino', // { t, table, a: 'open' | 'close' | 'sit' (+ bet, vs, level, side, seats) | 'join' | 'begin' | 'leave' | 'flip' (+ i) | 'throw' (+ x, y, at, n) | 'move' (+ from, to) | 'pull' (+ bet, at the slots) | 'spin' | 'fold' | 'check' | 'call' | 'raise' (+ to) | 'rebuy' | 'bet' (+ i, bet) | 'clear' }
  SKILL: 'skill', // { t, n, at } stopped the minigame's marker at check n, `at` seconds in (left out: gave up)
  JOB: 'job', // { t, action: 'list' | 'accept' | 'pickup' | 'deliver' | 'abandon', id? } delivery jobs
  TRAIN: 'train', // { t, action: 'deliver' (contract, at the freight clerk) | 'black' (contraband, back door), good, qty }
  BRIBE: 'bribe', // { t } pay off the Militsiya at a roadblock
  LIGHTS: 'lights', // { t } C: toggle your car's headlights
  SIREN: 'siren', // { t } H: toggle the siren of the Militsiya car you're driving (they then always know where you are)
  WORK: 'work', // { t, id, action: 'tool' | 'haul' | 'buy' | 'sell' } at a work site's foreman
  GARAGE: 'garage', // { t, action: 'list' | 'take' | 'paint', id?, color? } your saved cars, at the spot inside your home ('paint': at a car dealer, from your bank)
  BODY: 'body', // { t, action: 'open' | 'loot' | 'carry' | 'drop', id?, slot? } (drop: the body you carry — into a dumpster, water, under a tree, or down)
  SWAP: 'swap', // { t, a, b } swap two hotbar slots (dragging one onto the other)
  TRUNK: 'trunk', // { t, id, action: 'open' | 'take' | 'put', slot } a vehicle's trunk
  RADIO: 'radio', // { t, action: 'toggle' | 'next' } the radio of the car you're in
  GANGSTER: 'gangster', // { t, id, action: 'sell' } sell a gangster all your vodka
  LAUNDER: 'launder', // { t, amount } put cash through the laundry machine (into the bank; panelka owner only)
  FURNISH: 'furnish', // { t, action: 'place', angle } | 'pickup' | 'open' | 'close' | 'put' / 'take' (id = placed thing, slot) | 'sleep' (in your bed, at night)
  HOME: 'home', // { t, id, action: 'buy' | 'bring' (load your saved one of this type in) | 'sell' | 'rent' | 'leave', room? } homes for sale, rooms to rent
  PAINT: 'paint', // { t, c (colour), w (width: 0–2), pts: [x, y, x, y, …] } a bit of a line sprayed, with a can of paint in hand
  FISH: 'fish', // { t, action: 'cast', angle } | { t, action: 'pull', seen (seconds into the fight, as you saw it) } with a rod in hand
  PRISON: 'prison', // { t, action: 'bail', id (prisoner: yourself or anyone inside) } at the prison warden
  COP: 'cop', // { t, action: 'apply', answers: [option index per question] } | { t, action: 'resign' } at a Militsiya front desk | { t, action: 'arrest' | 'fine', id (player) } as an officer
  CAT: 'cat', // { t, action: 'feed' (a fish) | 'pickup' | 'drop' | 'pet', id? } a stray cat
  SPAWN_HOME: 'spawnhome', // { t, type: a type of home you own | 'starter' | null (your dearest) } which of your homes you spawn at
  CROWS: 'crows', // { t } wheat in hand: toss a handful to the crows (uses one)
  TRAPDOOR: 'trapdoor', // { t, id, action? } E on a bunker's trapdoor (id: the bunker): open it with a guard's key; action 'down': climb down it (once open); 'up': up the ladder you're at, underground; 'pass': by the passage you're at, to the world above or below
  RIDE: 'ride', // { t, action: 'feed' | 'mount' | 'cart' | 'off' } the deep worlds: hold out food to a creature, get on your own, into a minecart, off (or out)
  MINER: 'miner', // { t } E on the old miner underground: borrow his pickaxe (or give it back)
  TRADER: 'trader', // { t, item: 'bread' | 'bat' | 'knife' | 'molotov' } the trader in a bunker underground: one bottle of vodka for it
  WORLD: 'world', // { t, to: 'town' | 'underground' | 'tutorial', token } admin: which world to play in (now, if playing, and on every spawn)
  STORY: 'story', // { t, action: 'skip' } a newcomer in the tutorial: skip it, straight to town
  CREW: 'crew', // { t, action: 'away' | 'out' | 'fire' | 'mode' (mode: 'follow' | 'wait') | 'post' (post: building id), id } the clipboard: your goons and guards
  HIRE: 'hire', // { t, action: 'goon' | 'guard' (id = building to guard) | 'hitman' (id = target player) | 'dismiss' (id = hire), id? } at the bar
});

export const ServerMsg = Object.freeze({
  WELCOME: 'welcome', // { t, clientId, roomId, world, tickRate, snapshotRate, buildings, doorReach, vehicles, env, rainGrip, shop, terrain, player, weapons }
  SPAWNED: 'spawned', // { t, playerId, account (account name, null for guests), players: [{id,name,color,look}], achievements: [id] (earned) }
  PLAYER_JOINED: 'player_joined', // { t, id, name, color, look }
  PLAYER_LEFT: 'player_left', // { t, id }
  SNAPSHOT: 'snapshot', // { t, tick, ack, you: {id,x,y,mass,stamina,hp: [health, max] in a car | 0,cash,bank,trunk: [vehicleId, type, slots] | null,job: {id,good,qty,from,to,reward,picked,secondsLeft} | null,wanted,jail (s left),rob: [kind, 0–1] | null,arrest (0–1),slot,home: [buildingId, x, y] | null,car: [x,y,angle,vx,vy,id,type,fuel],inv: [[gun, ammo, reload] | ['goods', good, qty] | ['food', item, qty] | ['tool', type] | null], heal (left to come from food eaten)}, players: [[id,x,y,r,health,aim,weapon,maxHealth,cop (in uniform),wanted (only sent to officers),sleeping,held (goods or 'food:item' in hand, icon key)]], food, pickups: [[id,x,y,gunType] | [id,x,y,'cash',amount] | [id,x,y,'goods',good,qty]], vehicles: [[id,type,x,y,angle,driverId,health,color,slipping,ownerName,siren,lights,locked (to me),boosting,radio ([song, seconds playing] | 0)]], npcs: [[id,x,y,angle,fighting]] (townsfolk), cops: [[id,x,y,angle,guard (1 prison guard, 2 Mike)]] (officers on foot), crew: [[id,x,y,angle,role (0 goon, 1 guard, 2 hitman),mine,health %]] (hired muscle on foot), team: [[playerId,x,y,driving]] (teammates anywhere); vehicles[10] = siren, bullets: [[id,x,y,weapon]] }
  DIED: 'died', // { t, killedBy, score }
  LEADERBOARD: 'leaderboard', // { t, entries: [{id, name, score (bank balance, rounded)}] }
  PONG: 'pong', // { t, ts, serverTime }
  CHAT: 'chat', // { t, id, name, color, text }
  DOOR: 'door', // { t, id, open }
  FURNISH: 'furnish', // { t, list: [[id, kind, x, y, w, h, rot, building, ownerName]] } placed cabinets, beds, sofas, tables and chairs (on any change)
  PAINT: 'paint', // { t, cells?: { 'cx,cy': [[id, colour, width, points], …] } (all of a square's), add?: { likewise, new }, gone?: [ids], drop?: [squares left behind] }
  PROPS: 'props', // { t, list: [[buildingId, ownerName | null, starter (1/0), [tenantName | null per room] | null]] } homes that are someone's (on any change)
  BOOM: 'boom', // { t, x, y } a vehicle exploded
  BOUGHT: 'bought', // { t, item, cash }
  BANKED: 'banked', // { t, action, amount, cash, bank }
  CRUSH: 'crush', // { t, id (the junkyard), sec, car: [type, colour, angle] } its crusher starts on a car
  GROUND: 'ground', // { t, x, y } somebody was ground up by a car scrapper
  LEDGER: 'ledger', // { t, in: [[what, roubles]], out: [[what, roubles]], hourly: [[what, roubles]] }
  PLACE: 'place', // { t, ...economy.describe() } a market's prices or a factory's state
  OWNERS: 'owners', // { t, list: [[buildingId, ownerName | null]] } who owns each warehouse
  WAREHOUSE: 'wh', // { t, layout } a warehouse's pieces changed (see Warehouse.layout())
  WH_LIVE: 'whlive', // { t, list: [Warehouse.live()] } belt items, machines and docks in warehouses near you
  JOBS: 'jobs', // { t, mine, offers } the job board
  POLICE: 'police', // { t, kind: 'busted' | 'released' | 'robbed' | 'pickpocketed' | 'crime' | 'stole' (+ unnoticed), … } things that happened to you
  DONE: 'done', // { t, what, ... } a trade, factory action or refuel went through (process: batches, fee)
  TRAIN: 'train', // { t, x, speed, state, nextIn } the freight train (a few times a second)
  NODES: 'nodes', // { t, list: [[id, hp]] } rocks / trees / wheat worked or grown back
  GARAGE: 'garage', // { t, cars: [[id, type, color, fuel, out (1: somewhere on the map)]] }
  BODY: 'body', // { t, id, kind, name, cash, items } what's on a body you're looking at
  NEWS: 'news', // { t, kind: 'raid', building } something everyone hears about
  SOUNDS_CHANGED: 'sounds_changed', // { t } the sound editor changed a sound; fetch GET /sounds again
  ATMS: 'atms', // { t, broken: [[x, y, seconds until it works again]] } ATMs smashed with a bat
  RADIO_CHANGED: 'radio_changed', // { t } the radio playlist changed; fetch GET /radio again
  MUSIC_CHANGED: 'music_changed', // { t } the background music playlist changed; fetch GET /music again
  PRISON_MUSIC_CHANGED: 'prison_music_changed', // { t } the prison music playlist changed; fetch GET /prison again
  FIGHT_MUSIC_CHANGED: 'fight_music_changed', // { t } the fight music playlist changed; fetch GET /fight again
  CHASE_MUSIC_CHANGED: 'chase_music_changed', // { t } the car chase music playlist changed; fetch GET /chase again
  CASINO: 'casino', // { t, table, kind, phase, … } the table I'm at (see Casino.view; table -1: none any more) | { t, tables: [[id, phase, bet, names]] } which are in use | { t, bang: [x, y] } a shot in the back room
  DIALOGUE_CHANGED: 'dialogue_changed', // { t } the dialogue editor changed what NPCs say; fetch GET /dialogue again
  MAP_CHANGED: 'map_changed', // { t } the admin saved a new map; back to the menu (a new welcome follows)
  TEAM: 'team', // { t, members: [{id (client), name, player (player id, 0 if dead), me}], invites: [{id (client), name}], max } your team panel
  TEAM_INVITE: 'team_invite', // { t, id (client), name } someone invited you
  ENV: 'env', // { t, clock, daySec, nightSec, rain, fog } every couple of seconds
  ACHIEVE: 'achieve', // { t, id } you earned an achievement (the full list comes with SPAWNED)
  UNLOCK: 'unlock', // { t, id } you won a hat, coat or shades (the full list comes with WELCOME; yours with SPAWNED)
  ERROR: 'error', // { t, code, message }
  STORY: 'story', // { t, kind, stage, … } the tutorial: the next step of my story, or something Katya says (lifted, katya_mad…)
});

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);

function sanitizeName(name) {
  if (typeof name !== 'string') return 'Player';
  // Strip control characters and collapse whitespace.
  const clean = name.replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim();
  const short = clean.slice(0, config.player.nameMaxLength);
  return short && !rudeName(short) ? short : 'Player';
}

/** Each part must be a valid index into its list; anything else falls back to a random choice. Coat, shades and goggles pass on (fitLook keeps only what's been won). */
function sanitizeLook(look) {
  const pick = (value, list) => (Number.isInteger(value) && value >= 0 && value < list.length ? value : Math.floor(Math.random() * list.length));
  const { skins, shirts, pants, hats } = config.looks;
  const l = look && typeof look === 'object' ? look : {};
  const coat = ['trench', 'leather', 'prison'].includes(l.coat) ? l.coat : null;
  return { skin: pick(l.skin, skins), shirt: pick(l.shirt, shirts), pants: pick(l.pants, pants), hat: pick(l.hat, hats), coat, shades: l.shades === true, goggles: l.goggles === true };
}

const validators = {
  [ClientMsg.JOIN]: (m) => ({
    t: m.t,
    name: sanitizeName(m.name),
    look: sanitizeLook(m.look),
    token: typeof m.token === 'string' && m.token.length <= 100 ? m.token : null,
  }),

  [ClientMsg.INPUT]: (m) => {
    if (!Number.isInteger(m.seq) || m.seq < 0) return null;
    if (!isFiniteNumber(m.angle)) return null;
    const throttle = isFiniteNumber(m.throttle) ? Math.min(Math.max(m.throttle, 0), 1) : 1;
    const aim = isFiniteNumber(m.aim) ? m.aim : m.angle;
    const unit = (v) => (isFiniteNumber(v) ? Math.min(Math.max(v, -1), 1) : 0);
    const slot = Number.isInteger(m.slot) && m.slot >= 0 && m.slot < config.player.inventorySize ? m.slot : null;
    return { t: m.t, seq: m.seq, angle: m.angle, throttle, boost: m.boost === true, aim, fire: m.fire === true, reload: m.reload === true, use: m.use === true, slot, gas: unit(m.gas), steer: unit(m.steer), drift: m.drift === true, rob: m.rob === true, light: m.light === true };
  },

  [ClientMsg.CHAT]: (m) => {
    if (typeof m.text !== 'string') return null;
    const text = m.text.replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, config.net.chatMaxLength);
    // (Admin commands like "/ban name" are checked before the swear filter, so names aren't starred out.)
    return text ? { t: m.t, text: text.startsWith('/') ? text : censor(text) } : null;
  },

  [ClientMsg.PAINT]: (m) => {
    const cfg = config.streetArt;
    if (!Number.isInteger(m.c) || m.c < 0 || m.c >= cfg.colors || !Number.isInteger(m.w) || m.w < 0 || m.w >= cfg.widths) return null;
    if (!Array.isArray(m.pts) || m.pts.length < 2 || m.pts.length > 48 || m.pts.length % 2 || !m.pts.every(isFiniteNumber)) return null;
    if (m.car !== undefined && !Number.isInteger(m.car)) return null; // (on a car's roof)
    return { t: m.t, c: m.c, w: m.w, pts: m.pts, ...(m.car !== undefined && { car: m.car }) };
  },

  [ClientMsg.REPORT]: (m) => {
    if (m.id === 'paint' || m.id === 'song') m = { ...m, reason: m.id }; // (whoever sprayed the paint, or put on the song, nearest them)
    else if (!Number.isInteger(m.id) || !['cheating', 'abuse', 'name', 'griefing', 'voice', 'other'].includes(m.reason)) return null;
    const text = typeof m.text === 'string' ? m.text.replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 300) : '';
    return { t: m.t, id: m.id, reason: m.reason, text };
  },

  [ClientMsg.FEEDBACK]: (m) => {
    if (!['bug', 'request'].includes(m.kind) || typeof m.text !== 'string') return null;
    const text = m.text.replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 1000);
    return text.length >= 3 ? { t: m.t, kind: m.kind, text } : null;
  },

  [ClientMsg.BUY]: (m) => (typeof m.item === 'string' && (Object.hasOwn(config.economy.menu, m.item) || m.item === 'rod') ? { t: m.t, item: m.item } : null),

  [ClientMsg.BANK]: (m) =>
    (m.action === 'deposit' || m.action === 'withdraw') && Number.isInteger(m.amount) && m.amount > 0 && m.amount <= 1e9
      ? { t: m.t, action: m.action, amount: m.amount }
      : null,

  [ClientMsg.INSPECT]: (m) => (Number.isInteger(m.id) ? { t: m.t, id: m.id } : null),

  [ClientMsg.TRADE]: (m) =>
    Number.isInteger(m.id) && typeof m.good === 'string' && Object.hasOwn(config.goods, m.good) && Number.isInteger(m.qty) && m.qty > 0 && m.qty <= 1000 && ['buy', 'sell', 'under'].includes(m.side)
      ? { t: m.t, id: m.id, good: m.good, qty: m.qty, side: m.side }
      : null,

  [ClientMsg.FACTORY]: (m) => (Number.isInteger(m.id) && m.action === 'process' ? { t: m.t, id: m.id, action: m.action } : null),

  [ClientMsg.WAREHOUSE]: (m) => {
    if (!Number.isInteger(m.id) || !['buy', 'bring', 'sell', 'place', 'run', 'remove', 'rotate', 'configure', 'load', 'take', 'mload', 'mtake', 'scrap', 'ptake', 'pput', 'grab'].includes(m.action)) return null;
    const tile = (v) => Number.isInteger(v) && v >= 0 && v < 64;
    if (['place', 'run', 'remove', 'rotate', 'configure', 'mload', 'mtake', 'scrap', 'ptake', 'pput', 'grab'].includes(m.action) && !(tile(m.x) && tile(m.y))) return null;
    if (['ptake', 'pput'].includes(m.action) && !(typeof m.good === 'string' && Object.hasOwn(config.goods, m.good) && Number.isInteger(m.qty) && m.qty > 0 && m.qty <= 10000)) return null;
    if (m.action === 'mload' && !(Number.isInteger(m.slot) && m.slot >= 0 && m.slot < 64)) return null;
    if (m.action === 'place' && !(typeof m.kind === 'string' && (Object.hasOwn(config.machines, m.kind) || Object.hasOwn(config.belts, m.kind)) && [0, 1, 2, 3].includes(m.dir))) return null;
    if (m.action === 'run' && !(typeof m.path === 'string' && /^[0-3]{1,300}$/.test(m.path))) return null;
    if (m.action === 'configure' && !(typeof m.value === 'string' && m.value.length < 40)) return null;
    return { t: m.t, id: m.id, action: m.action, kind: m.kind, x: m.x, y: m.y, dir: m.dir, path: m.path, value: m.value, slot: m.slot, dock: m.dock === 'in' ? 'in' : 'out', good: m.good, qty: m.qty };
  },

  [ClientMsg.REFUEL]: (m) => ({ t: m.t, can: m.can === true }),

  [ClientMsg.EAT]: (m) => ({ t: m.t }),

  [ClientMsg.DROP]: (m) => {
    if (m.cash !== undefined) return Number.isInteger(m.cash) && m.cash > 0 && m.cash <= 1e9 ? { t: m.t, cash: m.cash } : null;
    return m.slot === undefined ? { t: m.t } : Number.isInteger(m.slot) && m.slot >= 0 && m.slot < 64 ? { t: m.t, slot: m.slot } : null;
  },

  [ClientMsg.SWAP]: (m) => (Number.isInteger(m.a) && Number.isInteger(m.b) && m.a >= 0 && m.b >= 0 && m.a < 64 && m.b < 64 ? { t: m.t, a: m.a, b: m.b } : null),

  [ClientMsg.TEAM]: (m) =>
    ['invite', 'accept', 'decline', 'leave'].includes(m.action) && (m.action === 'leave' || Number.isInteger(m.id)) ? { t: m.t, action: m.action, id: m.id ?? 0 } : null,

  [ClientMsg.PICKPOCKET]: (m) => ({ t: m.t }),

  [ClientMsg.LEDGER]: (m) => ({ t: m.t }),
  [ClientMsg.JUNK]: (m) => (['buy', 'crush', 'feed'].includes(m.action) ? { t: m.t, action: m.action, i: Number.isInteger(m.i) && m.i >= 0 && m.i < 20 ? m.i : 0 } : null),
  [ClientMsg.TALK]: (m) => ((Number.isInteger(m.id) && m.id >= 0) || (typeof m.id === 'string' && /^(crew|cop|sister|oil):\d{1,9}$/.test(m.id)) ? { t: m.t, id: m.id } : null),

  [ClientMsg.CASINO]: (m) => {
    const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
    if (!['open', 'close', 'sit', 'join', 'begin', 'leave', 'flip', 'throw', 'move', 'pull', 'spin', 'fold', 'check', 'call', 'raise', 'rebuy', 'bet', 'clear'].includes(m.a) || !int(m.table, 0, 50)) return null;
    const base = { t: m.t, table: m.table, a: m.a };
    if (m.a === 'sit') return int(m.bet, 1, 1e6) && ['house', 'player'].includes(m.vs) && int(m.level, 0, 2) && int(m.side, 1, 2) && int(m.seats, 2, 6) ? { ...base, bet: m.bet, vs: m.vs, level: m.level, side: m.side, seats: m.seats } : null;
    if (m.a === 'raise') return int(m.to, 1, 1e9) ? { ...base, to: m.to } : null;
    if (m.a === 'bet') return int(m.i, 0, 48) && int(m.bet, 1, 1e6) ? { ...base, i: m.i, bet: m.bet } : null;
    if (m.a === 'pull') return m.bet === undefined || int(m.bet, 1, 1e6) ? { ...base, bet: m.bet ?? 0 } : null;
    if (m.a === 'flip') return int(m.i, 0, 60) ? { ...base, i: m.i } : null;
    if (m.a === 'throw') return [m.x, m.y, m.at].every(isFiniteNumber) && m.at >= 0 && m.at < 60 && Number.isInteger(m.n) ? { ...base, x: m.x, y: m.y, at: m.at, n: m.n } : null;
    if (m.a === 'move') return int(m.from, 0, 120) && int(m.to, 0, 120) ? { ...base, from: m.from, to: m.to } : null;
    return base;
  },

  [ClientMsg.SKILL]: (m) => (Number.isInteger(m.n) && (m.at === undefined || (Number.isFinite(m.at) && m.at >= 0 && m.at < 60)) ? { t: m.t, n: m.n, at: m.at ?? null } : null),

  [ClientMsg.BUY_GUN]: (m) => (Number.isInteger(m.id) && Object.hasOwn(config.gunstore.guns, m.type) ? { t: m.t, id: m.id, type: m.type, ...(m.try === true ? { try: true } : {}) } : null),

  [ClientMsg.SELL_CAR]: (m) => (Number.isInteger(m.id) ? { t: m.t, id: m.id } : null),
  [ClientMsg.BUY_CAR]: (m) => (Number.isInteger(m.id) && Object.hasOwn(config.dealership.vehicles, m.type) ? { t: m.t, id: m.id, type: m.type } : null),

  [ClientMsg.JOB]: (m) =>
    ['list', 'accept', 'pickup', 'deliver', 'abandon'].includes(m.action) && (m.action !== 'accept' || Number.isInteger(m.id))
      ? { t: m.t, action: m.action, id: m.id ?? 0 }
      : null,

  [ClientMsg.TRUNK]: (m) =>
    Number.isInteger(m.id) && ['open', 'take', 'put'].includes(m.action) && (m.action === 'open' || (Number.isInteger(m.slot) && m.slot >= 0 && m.slot < 64))
      ? { t: m.t, id: m.id, action: m.action, slot: m.slot ?? 0 }
      : null,

  [ClientMsg.TRAIN]: (m) =>
    ['deliver', 'black'].includes(m.action) && typeof m.good === 'string' && Object.hasOwn(config.goods, m.good) && Number.isInteger(m.qty) && m.qty > 0 && m.qty <= 10000
      ? { t: m.t, action: m.action, good: m.good, qty: m.qty }
      : null,

  [ClientMsg.BRIBE]: (m) => ({ t: m.t }),

  [ClientMsg.LIGHTS]: (m) => ({ t: m.t }),
  [ClientMsg.SIREN]: (m) => ({ t: m.t }),

  [ClientMsg.WORK]: (m) => (Number.isInteger(m.id) && ['tool', 'haul', 'buy', 'sell'].includes(m.action) ? { t: m.t, id: m.id, action: m.action } : null),

  [ClientMsg.HOME]: (m) =>
    Number.isInteger(m.id) && ['buy', 'bring', 'sell', 'rent', 'leave'].includes(m.action) && (m.room === undefined || (Number.isInteger(m.room) && m.room >= 0 && m.room < 16))
      ? { t: m.t, id: m.id, action: m.action, room: m.room ?? 0 }
      : null,

  [ClientMsg.GARAGE]: (m) =>
    m.action === 'list' ? { t: m.t, action: 'list' }
      : m.action === 'take' && Number.isInteger(m.id) ? { t: m.t, action: 'take', id: m.id }
        : m.action === 'paint' && Number.isInteger(m.id) && config.dealership.paintColors.includes(m.color) ? { t: m.t, action: 'paint', id: m.id, color: m.color }
          : null,

  [ClientMsg.BODY]: (m) =>
    ['open', 'loot', 'carry', 'drop'].includes(m.action) && (m.action === 'drop' || Number.isInteger(m.id)) && (m.action !== 'loot' || (Number.isInteger(m.slot) && m.slot >= -1 && m.slot < 64))
      ? { t: m.t, action: m.action, id: m.id ?? 0, slot: m.slot ?? 0 }
      : null,

  [ClientMsg.HIRE]: (m) =>
    ['goon', 'guard', 'hitman', 'dismiss', 'vodka'].includes(m.action) && (m.action === 'goon' || m.action === 'vodka' || Number.isInteger(m.id)) ? { t: m.t, action: m.action, id: m.id ?? 0 } : null,

  [ClientMsg.TRAPDOOR]: (m) => (Number.isInteger(m.id) && [undefined, 'down', 'up', 'pass'].includes(m.action) ? { t: m.t, id: m.id, action: m.action ?? null } : null),
  [ClientMsg.RIDE]: (m) => (['feed', 'mount', 'cart', 'off'].includes(m.action) ? { t: m.t, action: m.action } : null),
  [ClientMsg.MINER]: (m) => ({ t: m.t }),
  [ClientMsg.STORY]: (m) => (m.action === 'skip' ? { t: m.t, action: m.action } : null),
  [ClientMsg.TRADER]: (m) => (TRADES.has(m.item) ? { t: m.t, item: m.item } : null),
  [ClientMsg.WORLD]: (m) => (['town', 'underground', 'tutorial', ...config.depths.order].includes(m.to) && typeof m.token === 'string' && m.token.length <= 100 ? { t: m.t, to: m.to, token: m.token } : null),

  [ClientMsg.CREW]: (m) =>
    ['away', 'out', 'fire', 'mode', 'post'].includes(m.action) && Number.isInteger(m.id) && (m.action !== 'mode' || m.mode === 'follow' || m.mode === 'wait') && (m.action !== 'post' || Number.isInteger(m.post))
      ? { t: m.t, action: m.action, id: m.id, mode: m.mode ?? null, post: m.post ?? 0 }
      : null,

  [ClientMsg.COP]: (m) =>
    m.action === 'resign' ? { t: m.t, action: 'resign' }
      : (m.action === 'arrest' || m.action === 'fine') && Number.isInteger(m.id) ? { t: m.t, action: m.action, id: m.id }
      : m.action === 'apply' && Array.isArray(m.answers) && m.answers.length <= 20 && m.answers.every((a) => Number.isInteger(a) && a >= 0 && a < 10) ? { t: m.t, action: 'apply', answers: m.answers }
        : null,

  [ClientMsg.PRISON]: (m) => (m.action === 'bail' && Number.isInteger(m.id) ? { t: m.t, action: 'bail', id: m.id } : null),

  [ClientMsg.LAUNDER]: (m) => (Number.isInteger(m.amount) && m.amount > 0 && m.amount < 1e9 ? { t: m.t, amount: m.amount } : null),


  [ClientMsg.GANGSTER]: (m) => (Number.isInteger(m.id) && m.action === 'sell' ? { t: m.t, id: m.id, action: 'sell' } : null),

  [ClientMsg.CAT]: (m) => (['feed', 'pickup', 'drop', 'pet'].includes(m.action) && (m.id === undefined || Number.isInteger(m.id)) ? { t: m.t, action: m.action, id: m.id ?? 0 } : null),

  [ClientMsg.CROWS]: (m) => ({ t: m.t }),
  [ClientMsg.SPAWN_HOME]: (m) => (m.type === null || (typeof m.type === 'string' && m.type.length <= 20) ? { t: m.t, type: m.type } : null),

  [ClientMsg.RADIO]: (m) => (m.action === 'toggle' || m.action === 'next' ? { t: m.t, action: m.action } : null),

  [ClientMsg.FURNISH]: (m) => {
    if (m.action === 'place') {
      if (!isFiniteNumber(m.angle)) return null;
      const at = m.at && isFiniteNumber(m.at.x) && isFiniteNumber(m.at.y) && [0, 1, 2, 3].includes(m.at.rot) ? { x: m.at.x, y: m.at.y, rot: m.at.rot } : null;
      return { t: m.t, action: 'place', angle: m.angle, ...(at && { at }), art: Number.isInteger(m.art) && m.art >= 0 && m.art < config.streetArt.designs ? m.art : 0 };
    }
    if (m.action === 'close') return { t: m.t, action: 'close' };
    if (!['pickup', 'open', 'put', 'take', 'sleep'].includes(m.action) || !Number.isInteger(m.id)) return null;
    if ((m.action === 'put' || m.action === 'take') && !(Number.isInteger(m.slot) && m.slot >= 0 && m.slot < 20)) return null;
    return { t: m.t, action: m.action, id: m.id, slot: m.slot ?? 0 };
  },

  [ClientMsg.FISH]: (m) =>
    m.action === 'cast' && isFiniteNumber(m.angle) ? { t: m.t, action: 'cast', angle: m.angle }
      : m.action === 'pull' ? { t: m.t, action: 'pull', seen: isFiniteNumber(m.seen) ? m.seen : null }
        : null,

  [ClientMsg.PING]: (m) => (isFiniteNumber(m.ts) ? { t: m.t, ts: m.ts } : null),
};

/**
 * Parse and validate a raw client frame.
 * @returns {{ ok: true, msg: object } | { ok: false, error: string }}
 */
export function decodeClientMessage(raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'invalid_json' };
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: 'invalid_shape' };
  }
  const validate = validators[data.t];
  if (!validate) return { ok: false, error: 'unknown_type' };
  const msg = validate(data);
  return msg ? { ok: true, msg } : { ok: false, error: 'invalid_payload' };
}

export const encode = (msg) => JSON.stringify(msg);
