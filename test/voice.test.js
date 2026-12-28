import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { VoiceRelay } from '../src/net/voice.js';
import { config } from '../src/config.js';

class Sock extends EventEmitter {
  constructor() { super(); this.sent = []; this.readyState = 1; this.bufferedAmount = 0; }
  send(b) { this.sent.push(b); }
  close(code) { this.closed = code; this.readyState = 3; this.emit('close'); }
  say(b) { this.emit('message', b, true); }
  text(t) { this.emit('message', Buffer.from(t), false); }
}
const sound = (who = 0) => Buffer.concat([Buffer.from([who, 0, 7]), Buffer.alloc(480, 5)]);

/** Players at the given x on one street, all with voice. */
function street(...xs) {
  const clients = new Set(), relay = new VoiceRelay(clients), teams = new Map();
  const room = { clients, teams: { mates: (c) => [...(teams.get(c) ?? [])].filter((m) => m !== c) } };
  const people = xs.map((x, i) => {
    const c = { name: `P${i}`, player: { id: i + 1, x, y: 0, alive: true }, room };
    clients.add(c);
    const ws = new Sock();
    relay.connect(ws);
    ws.text(VoiceRelay.keyFor(c));
    return { c, ws };
  });
  return { relay, people, clients, team: (...who) => { const t = new Set(who.map((p) => p.c)); for (const p of who) teams.set(p.c, t); } };
}

test('voice carries to people nearby, quieter with distance, and never back to yourself', () => {
  const { people: [a, near, far, gone] } = street(0, 100, 700, config.voice.range + 10);
  a.ws.say(sound());
  assert.equal(a.ws.sent.length, 0);
  assert.equal(gone.ws.sent.length, 0);
  const [n] = near.ws.sent, [f] = far.ws.sent;
  assert.equal(n.readUInt32BE(0), 1); // who's talking
  assert.equal(n[4], 0);
  assert.ok(n[5] > f[5] && f[5] > 0, `${n[5]} > ${f[5]}`);
  assert.deepEqual([...n.subarray(6)], [...sound().subarray(1)]); // the sound as it was sent
});

test('team voice reaches the team wherever they are, and nobody else', () => {
  const { people: [a, near, mate], team } = street(0, 50, 9000);
  team(a, mate);
  a.ws.say(sound(1));
  assert.equal(near.ws.sent.length, 0);
  assert.equal(mate.ws.sent.length, 1);
  assert.equal(mate.ws.sent[0][4], 1);
});

test('no voice from the dead, the muted, or anyone sending rubbish or too much; none to those who turned it off', () => {
  const { people: [a, b] } = street(0, 50);
  a.c.player.alive = false; a.ws.say(sound()); a.c.player.alive = true;
  a.c.voiceMuted = true; a.ws.say(sound()); a.c.voiceMuted = false;
  a.ws.say(Buffer.alloc(config.voice.maxBytes + 1)); a.ws.say(Buffer.from([0, 1])); a.ws.say(sound(2)); a.ws.say(Buffer.alloc(0));
  assert.equal(b.ws.sent.length, 0);
  b.ws.text('{"hear":false}'); a.ws.say(sound());
  assert.equal(b.ws.sent.length, 0);
  b.ws.text('{"hear":true}'); b.ws.text('not json'); b.ws.bufferedAmount = 1e6; a.ws.say(sound()); b.ws.bufferedAmount = 0;
  assert.equal(b.ws.sent.length, 0);
  for (let i = 0; i < 200; i++) a.ws.say(sound());
  assert.ok(b.ws.sent.length <= config.voice.burst + 1, `${b.ws.sent.length} in one go`);
});

test('the voice connection is tied to the game one by its key', () => {
  const { relay, people: [a, b], clients } = street(0, 50);
  const bad = new Sock(); relay.connect(bad); bad.text('0'.repeat(24)); assert.equal(bad.closed, 4001);
  const early = new Sock(); relay.connect(early); early.say(sound()); assert.equal(early.closed, 4001);
  const again = new Sock(); relay.connect(again); again.text(a.c.voiceKey);
  assert.equal(a.ws.closed, 4000); // the old one's replaced
  again.say(sound()); assert.equal(b.ws.sent.length, 1);
  clients.delete(a.c); relay.drop(a.c);
  assert.equal(again.closed, 1000);
  assert.equal(relay.sockets.size, 1);
});

test('the sound squeezed and back is still the sound', () => {
  const page = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const code = page.slice(page.indexOf('const VOX_RATE'), page.indexOf('const VOX_WORKLET'));
  const { voxEncode, voxDecode } = new Function(`${code}; return { voxEncode, voxDecode };`)();
  const st = { p: 0, i: 0 };
  let err = 0, power = 0;
  for (let f = 0; f < 6; f++) {
    const x = Float32Array.from({ length: 960 }, (_, i) => 0.4 * Math.sin((i + f * 960) * 0.17) + 0.2 * Math.sin((i + f * 960) * 0.41));
    const packed = voxEncode(x, st), y = voxDecode(packed);
    assert.equal(packed.length + 3 <= config.voice.maxBytes, true);
    assert.equal(y.length, 960);
    if (f) for (let i = 0; i < 960; i++) { err += (x[i] - y[i]) ** 2; power += x[i] ** 2; }
  }
  assert.ok(err / power < 0.01, `noise ${err / power}`);
});
