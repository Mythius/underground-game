import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { RateLimiter } from './RateLimiter.js';

// Voice chat, over a second connection (/voice) so it can't hold up the game's own. Everything goes through here,
// never straight between players (that would show them each other's addresses), and nothing is kept: a bit of sound
// comes in and goes straight out to whoever may hear it.
//
// The connection starts with the key from the game's welcome message, which ties it to that player. Then:
//   up:    [who for: 0 people near me, 1 my team] [number, 2 bytes] [sound]
//   down:  [who's talking: player id, 4 bytes] [0 or 1] [how loud, 0–255] [number, 2 bytes] [sound]
//   text:  { hear: true | false } whether to send me anyone's voice
// The sound is 16 kHz speech squeezed to 4 bits a sample (see voxEncode() in public/index.html); the server
// doesn't look inside.

export class VoiceRelay {
  constructor(clients) {
    this.clients = clients; // everyone connected to the game
    this.sockets = new Map(); // client -> { ws, hear, limiter }
  }

  /** A client's key, for its welcome message. */
  static keyFor(client) {
    return (client.voiceKey ??= randomBytes(12).toString('hex'));
  }

  connect(ws) {
    let client = null;
    const late = setTimeout(() => client || ws.close(4001, 'no key'), 5000);
    ws.on('message', (data, isBinary) => {
      if (!client) {
        const key = isBinary ? '' : data.toString();
        client = key.length === 24 ? [...this.clients].find((c) => c.voiceKey === key) ?? null : null;
        if (!client) return ws.close(4001, 'bad key');
        clearTimeout(late);
        this.sockets.get(client)?.ws.close(4000, 'replaced');
        this.sockets.set(client, { ws, hear: true, limiter: new RateLimiter(config.voice.framesPerSec, config.voice.burst) });
        return;
      }
      const s = this.sockets.get(client);
      if (s?.ws !== ws) return;
      if (isBinary) return this.#relay(client, s, data);
      try { s.hear = JSON.parse(data.toString()).hear !== false; } catch {}
    });
    ws.on('close', () => { clearTimeout(late); if (client && this.sockets.get(client)?.ws === ws) this.sockets.delete(client); });
    ws.on('error', () => {});
  }

  /** The game connection's gone: so is its voice. */
  drop(client) {
    this.sockets.get(client)?.ws.close(1000, 'left');
    this.sockets.delete(client);
  }

  /** Who hears `client`, with how loud (0–1): [[client, loudness], …]. */
  listeners(client, team) {
    const me = client.player, room = client.room;
    if (!me?.alive || !room || client.voiceMuted) return [];
    if (team) return room.teams.mates(client).filter((c) => c.player).map((c) => [c, 1]);
    const out = [];
    for (const c of room.clients) {
      if (c === client || !c.player) continue;
      const d = Math.hypot(c.player.x - me.x, c.player.y - me.y);
      if (d < config.voice.range) out.push([c, Math.min(1, (1 - d / config.voice.range) * 1.5) ** 1.5]); // (full voice close by, then fading)
    }
    return out;
  }

  #relay(client, s, data) {
    if (data.length < 8 || data.length > config.voice.maxBytes || data[0] > 1 || !s.limiter.tryConsume()) return;
    const team = data[0] === 1;
    let out = null;
    for (const [c, loud] of this.listeners(client, team)) {
      const to = this.sockets.get(c);
      if (!to?.hear || to.ws.readyState !== 1 || to.ws.bufferedAmount > config.voice.maxBufferedBytes) continue;
      if (!out) {
        out = Buffer.allocUnsafe(data.length + 5);
        out.writeUInt32BE(client.player.id, 0);
        out[4] = data[0];
        data.copy(out, 6, 1);
      }
      const mine = Buffer.from(out); // (each hears it at their own loudness)
      mine[5] = Math.max(1, Math.round(loud * 255));
      to.ws.send(mine, { binary: true });
    }
  }
}
