import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { AccountStore } from '../src/accounts.js';
import { Room } from '../src/game/Room.js';
import { validateMap } from '../src/game/mapFile.js';
import { Vehicle, weathering } from '../src/game/vehicles.js';
import { World } from '../src/game/World.js';

config.gangsters.count = 0;

const { map } = validateMap({
  width: 6000,
  height: 4000,
  roads: [{ x: 0, y: 1900, w: 6000, h: 200 }],
  buildings: [
    { type: 'house', x: 600, y: 600, rot: 0 },
    { type: 'house', x: 600, y: 2600, rot: 0 },
    { type: 'panelka', x: 2000, y: 600, rot: 0 },
    { type: 'smallwarehouse', x: 4000, y: 600, rot: 0 },
  ],
});

test('closing the game puts away your homes, factories and cars (dying doesn\'t); you bring them back yourself', () => {
  const store = new AccountStore(':memory:');
  const room = new Room(map, store);
  const world = () => room.world;
  let nextId = 1;
  const join = (acc) => {
    const client = { id: nextId++, account: store.live(acc.id), send: () => {}, sendRaw: () => {}, chatLimiter: { tryConsume: () => true } };
    client.account.bank = 1e6;
    room.clients.add(client);
    room.spawn(client, `p${acc.id}`, null);
    return client;
  };
  const owner = store.createDeviceAccount().account;
  const tenant = store.createDeviceAccount().account;
  const block = world().buildings.find((b) => b.type === 'panelka');
  const wh = [...world().warehouses.all.values()][0];
  const near = (p, b) => Object.assign(p, { x: b.x + b.w / 2, y: b.y + b.h + 40 });

  let me = join(owner);
  const home = world().homes.homeOf(me.account);
  assert.ok(home, 'a starter home');
  assert.equal(world().homes.action(near(me.player, block), { id: block.id, action: 'buy' }), null);
  assert.equal(world().warehouses.action(near(me.player, wh.building), { id: wh.id, action: 'buy' }), null);
  // A car of theirs out on the road, with someone else in it.
  const car = world().parkNewVehicle('sedan', home.id, me.account);
  car.carId = store.addCar(owner.id, { type: 'sedan', color: 'red', fuel: 50, cargo: [] });
  car.fuel = 33;
  const them = join(tenant);
  car.passenger = them.player;
  them.player.vehicle = car;
  // The tenant keeps something in their flat's cabinet.
  assert.equal(world().homes.action(near(them.player, block), { id: block.id, action: 'rent', room: 1 }), null);
  const cab = [...world().furnishings.items.values()].find((it) => it.building === block.id && it.kind === 'cabinet' && world().homes.roomAt(block, it.x + it.w / 2, it.y + it.h / 2) === 1);
  cab.slots[0] = { good: 'steel', qty: 2 };

  // Dying keeps everything where it is.
  me.player.health = 0;
  world().removePlayer(me.player.id);
  assert.equal(world().homes.homeOf(me.account), home);
  assert.equal(world().homes.boughtBy(me.account).length, 1);
  assert.equal(wh.owner, me.account);
  assert.ok(world().vehicles.has(car.id));

  // Closing the game: all of it comes off the map.
  room.removeClient(me);
  assert.equal(world().homes.homeOf(owner), null);
  assert.equal(world().homes.owners.has(home.id), false, 'the starter house is free');
  assert.equal(world().homes.boughtBy(owner).length, 0);
  assert.equal(wh.owner, null);
  assert.equal(world().vehicles.has(car.id), false);
  assert.equal(them.player.vehicle, null, 'the passenger is out');
  assert.equal(store.cars(owner.id)[0].fuel, 33, 'the car was saved first');
  assert.deepEqual(world().homes.storedFor(owner).own, ['panelka']);
  assert.deepEqual(world().warehouses.storedFor(owner), ['small']);
  assert.equal(store.loadProperties().filter((r) => r.accountId === owner.id && r.kind === 'own').length, 1, 'saved to the database');
  assert.equal(store.loadWarehouses().filter((r) => r.accountId === owner.id).length, 1);
  assert.ok(world().homes.rentals.has(`${block.id}:1`), 'the tenant keeps their flat');
  assert.deepEqual(cab.slots[0], { good: 'steel', qty: 2 }, 'and what\'s in it');
  assert.ok(world().furnishings.items.has(cab.id));

  // Back: the same starter house (still free); the home they spawn at (their best: the panelka) comes
  // back by itself, and the rest is brought back by hand.
  me = join(owner);
  assert.equal(world().homes.homeOf(me.account), home);
  assert.deepEqual(world().homes.boughtBy(me.account), [block]);
  assert.ok(me.player.x > block.x && me.player.x < block.x + block.w && me.player.y > block.y && me.player.y < block.y + block.h, 'spawned in it');
  assert.equal(world().warehouses.action(near(me.player, wh.building), { id: wh.id, action: 'bring' }), null);
  assert.equal(wh.owner, me.account);
  const cabs = [...world().furnishings.items.values()].filter((it) => it.building === block.id && it.kind === 'cabinet' && world().homes.roomAt(block, it.x + it.w / 2, it.y + it.h / 2) === 1);
  assert.equal(cabs.length, 1, 'the tenant\'s cabinet isn\'t doubled');
  assert.deepEqual(cabs[0].slots[0], { good: 'steel', qty: 2 });
  assert.equal(cabs[0].owner, me.account);
});

test('you pick which of your homes you spawn at: it comes out of storage when you log in', () => {
  const store = new AccountStore(':memory:');
  const room = new Room(map, store);
  const homes = room.world.homes;
  const acc = store.createDeviceAccount().account;
  const join = () => {
    const client = { id: 1, account: store.live(acc.id), send: () => {}, sendRaw: () => {}, chatLimiter: { tryConsume: () => true } };
    client.account.bank = 1e6;
    room.clients.add(client);
    room.spawn(client, 'me', null);
    return client;
  };
  const inside = (p, b) => p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h;
  let me = join();
  const starter = homes.homeOf(me.account);
  const house = room.world.buildings.find((b) => b.type === 'house' && b !== starter);
  Object.assign(me.player, { x: house.x + house.w / 2, y: house.y + house.h + 40 });
  assert.equal(homes.action(me.player, { id: house.id, action: 'buy' }), null);
  assert.equal(homes.spawnType(me.account), 'house', 'not having picked: your best home');

  // Pick the starter home: you log back in there, and the house stays put away.
  room.spawnHome(me, 'starter');
  assert.equal(store.live(acc.id).spawnHome, 'starter');
  room.removeClient(me);
  me = join();
  assert.ok(inside(me.player, homes.homeOf(me.account)));
  assert.deepEqual(homes.storedFor(me.account).own, ['house']);

  // Pick the house (put away, but yours): next time it's loaded in and you wake up in it.
  room.spawnHome(me, 'mansion'); // (not one you own: ignored)
  assert.equal(me.account.spawnHome, 'starter');
  room.spawnHome(me, 'house');
  room.removeClient(me);
  me = join();
  const [mine] = homes.boughtBy(me.account);
  assert.equal(mine?.type, 'house');
  assert.ok(inside(me.player, mine));
  // Dying: back there too.
  me.player.health = 0;
  room.world.removePlayer(me.player.id);
  me.player = null;
  room.spawn(me, 'me', null);
  assert.ok(inside(me.player, mine));
});

test('the car dealer repaints your saved car (from your bank), out on the road too', () => {
  const { map: m } = validateMap({ width: 6000, height: 4000, roads: [{ x: 0, y: 1900, w: 6000, h: 200 }], buildings: [{ type: 'house', x: 600, y: 600, rot: 0 }, { type: 'dealership', x: 2000, y: 1500, rot: 0 }] });
  const store = new AccountStore(':memory:');
  const room = new Room(m, store);
  const acc = store.createDeviceAccount().account;
  const sent = [];
  const client = { id: 1, account: store.live(acc.id), send: (msg) => sent.push(msg), sendRaw: () => {}, chatLimiter: { tryConsume: () => true } };
  client.account.bank = 1000;
  room.clients.add(client);
  room.spawn(client, 'me', null);
  const car = room.world.parkNewVehicle('sedan', room.world.homes.homeOf(client.account).id, client.account);
  car.carId = store.addCar(acc.id, { type: 'sedan', color: '#ecebe4', fuel: 50, cargo: [] });
  const red = config.dealership.paintColors.find((c) => c !== '#ecebe4');
  room.garage(client, { action: 'paint', id: car.carId, color: red });
  assert.equal(sent.at(-1).code, 'too_far', 'only at a dealer');
  const dealer = [...room.world.economy.markets.values()].find((x) => x.kind === 'dealership');
  Object.assign(client.player, { x: dealer.x, y: dealer.y });
  room.garage(client, { action: 'paint', id: car.carId, color: red });
  assert.equal(store.cars(acc.id)[0].color, red);
  assert.equal(car.color, red, 'the one out on the road too');
  assert.equal(client.account.bank, 1000 - config.dealership.paintPrice);
});

test('a car left without petrol weathers; filling it up stops that, a repaint makes it new, and it is all saved', () => {
  const v = new Vehicle(1, 'sedan', 0, 0, 0), { from, full } = config.vehicles.weather;
  assert.equal(weathering(v), 0);
  const world = new World({ ...config.world, width: 2000, height: 2000, terrain: false, buildingCount: 0, foodCount: 0, pickupStart: 0, parkingLots: 0 });
  world.vehicles.clear();
  world.vehicles.set(v.id, v);
  v.fuel = 0;
  const wait = (sec) => { for (let i = 0; i < sec * 30; i++) world.step(1 / 30); };
  wait(3);
  assert.ok(v.wear > 1.5 && v.wear < 3.5, `${v.wear}`);
  v.wear = from + (full - from) / 2;
  assert.equal(weathering(v), 0.5);
  v.fuel = 20;
  wait(2);
  assert.equal(weathering(v), 0.5, 'no worse with petrol in it, but no better');
  v.wear = full * 3;
  assert.equal(weathering(v), 1);

  const store = new AccountStore(':memory:');
  const { account } = store.createDeviceAccount();
  const id = store.addCar(account.id, { type: 'sedan', color: '#123456', fuel: 0, cargo: [] });
  assert.equal(store.cars(account.id)[0].wear, 0);
  store.saveCar(id, { fuel: 0, cargo: [], wear: 4000 });
  assert.equal(store.cars(account.id)[0].wear, 4000);
  store.paintCar(id, '#654321');
  assert.equal(store.cars(account.id)[0].wear, 0);
});
