import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { PlayerSongs, SONG_LIMITS, sniffAudio } from '../src/playersongs.js';
import { World, createWorld } from '../src/game/World.js';
import { config } from '../src/config.js';

const mp3 = () => Buffer.concat([Buffer.from('ID3'), Buffer.alloc(2000)]);
const store = (fn) => {
  const dir = mkdtempSync(join(tmpdir(), 'songs-')) + sep;
  try { return fn(new PlayerSongs(dir), dir); } finally { rmSync(dir, { recursive: true, force: true }); }
};
const anya = { id: 1, name: 'Anya' }, boris = { id: 2, name: 'Boris' };

test('only audio gets in, by what is in the file and not what it is called', () => {
  assert.equal(sniffAudio(mp3()), 'mp3');
  assert.equal(sniffAudio(Buffer.concat([Buffer.from('OggS'), Buffer.alloc(2000)])), 'ogg');
  assert.equal(sniffAudio(Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0]), Buffer.alloc(2000)])), 'mp3');
  assert.equal(sniffAudio(Buffer.concat([Buffer.from([0xff, 0xf1, 0x50, 0]), Buffer.alloc(2000)])), 'aac');
  for (const bad of ['<!DOCTYPE html><script>alert(1)</script>', 'MZ\x90', '\x7fELF', '#!/bin/sh']) assert.equal(sniffAudio(Buffer.concat([Buffer.from(bad, 'latin1'), Buffer.alloc(2000)])), null, bad);
  assert.equal(sniffAudio(Buffer.from('ID3')), null, 'too short to be a song');
  store((s, dir) => {
    assert.match(s.add(anya, { name: 'x', sec: 60 }, Buffer.alloc(5000)), /look like a song/);
    assert.deepEqual(readdirSync(dir), [], 'nothing kept');
  });
});

test('each player has their own list, with limits; they can rename, move and delete only their own', () => {
  store((s, dir) => {
    for (let i = 0; i < SONG_LIMITS.songs; i++) assert.equal(s.add(anya, { name: `song ${i}`, sec: 60 }, mp3()), null);
    assert.match(s.add(anya, { name: 'one more', sec: 60 }, mp3()), /already/);
    assert.match(s.add(boris, { name: 'long', sec: 99999 }, mp3()), /minutes/);
    assert.match(s.add(boris, { name: 'nan', sec: NaN }, mp3()), /how long/);
    assert.match(s.add(boris, { name: 'big', sec: 60 }, Buffer.concat([mp3(), Buffer.alloc(SONG_LIMITS.bytes)])), /too big/);
    assert.equal(s.add(boris, { name: 'fuck\u0000 it', sec: 60 }, mp3()), null);
    assert.match(s.of(2)[0].name, /^\*+ it$/);
    const [first, second] = s.of(1);
    assert.equal(s.update(2, first.id, { name: 'mine now' }), 'unknown song');
    assert.equal(s.remove(first.id, 2), null);
    assert.equal(s.update(1, first.id, { to: 1, name: 'Second' }), null);
    assert.deepEqual(s.of(1).slice(0, 2).map((o) => o.id), [second.id, first.id]);
    assert.ok(s.file(first.file));
    assert.equal(s.file('../songs.json'), null);
    assert.equal(new PlayerSongs(dir).of(1).length, SONG_LIMITS.songs, 'saved');
    assert.ok(s.remove(first.id, 1));
    assert.equal(s.file(first.file), null);
    s.block(1);
    assert.match(s.add(anya, { name: 'again', sec: 60 }, mp3()), /turned off/);
    assert.match(new PlayerSongs(dir).full(1), /turned off/);
  });
});

test('V in a car of your own goes on from the town songs to yours and off; in anyone else\'s, just the town\'s', () => {
  const world = createWorld(config.world, config.player, config.weapons);
  const was = World.playerSongs;
  World.playerSongs = (id) => (id === 1 ? [{ id: 'a', sec: 60 }, { id: 'b', sec: 60 }] : []);
  try {
    const p = world.spawnPlayer('Anya'), v = [...world.vehicles.values()][0];
    p.account = { id: 1, name: 'Anya', bank: 0, guest: false };
    p.vehicle = v;
    v.owner = p.account;
    const press = (action) => { assert.equal(world.radio(p, action), null); return v.radio?.mine ?? (v.radio ? 'town' : 'off'); };
    assert.deepEqual([press('toggle'), press('toggle'), press('next'), press('next'), press('toggle')], ['town', 'a', 'b', 'a', 'off']);
    v.owner = null;
    assert.deepEqual([press('toggle'), press('toggle')], ['town', 'off']);
  } finally {
    World.playerSongs = was;
  }
});
