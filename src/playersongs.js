import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { censor } from './moderation.js';

// "My radio": songs players upload for the radio of their own cars. Everyone near the car hears them.
// Files live in data/player-radio/ with songs.json listing them: { id, by: account id, byName, name, file, sec, size, at }.
//
// These files come from strangers, so nothing here opens them with another program (no ffprobe, unlike the
// admin's playlists): what a file is, is told by its first bytes, it's kept under a name of our own making, it's
// only ever served as audio, and how long it plays is what the uploader's browser measured (kept within bounds; a
// wrong one only makes their own song loop oddly).

export const PLAYER_RADIO_DIR = fileURLToPath(new URL('../data/player-radio/', import.meta.url));
export const SONG_LIMITS = { songs: 10, bytes: 10 * 1024 * 1024, totalBytes: 10 * 1024 ** 3, minSec: 1, maxSec: 900, name: 60 };
const TYPES = { mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', webm: 'audio/webm', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac' };

/** What kind of audio file `data` is, by its first bytes (its extension here), or null. */
export function sniffAudio(data) {
  if (!data || data.length < 1000) return null;
  const text = (a, b) => data.toString('latin1', a, b);
  if (text(0, 3) === 'ID3') return 'mp3';
  if (text(0, 4) === 'OggS') return 'ogg';
  if (text(0, 4) === 'fLaC') return 'flac';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return 'wav';
  if (text(4, 8) === 'ftyp') return 'm4a';
  if (data.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
  if (data[0] === 0xff && (data[1] & 0xf6) === 0xf0) return 'aac'; // (ADTS)
  if (data[0] === 0xff && (data[1] & 0xe0) === 0xe0 && (data[1] & 0x06) !== 0) return 'mp3'; // (a bare MPEG frame)
  return null;
}

const cleanName = (name) => censor(String(name ?? '').replace(/[\p{C}]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, SONG_LIMITS.name) || 'Untitled';

export class PlayerSongs {
  constructor(dir = PLAYER_RADIO_DIR) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
    this.songs = [];
    this.blocked = []; // account ids the admin doesn't let upload any more
    try {
      ({ songs: this.songs = [], blocked: this.blocked = [] } = JSON.parse(readFileSync(`${dir}songs.json`, 'utf8')));
    } catch {}
  }

  #save() {
    writeFileSync(`${this.dir}songs.json.tmp`, JSON.stringify({ songs: this.songs, blocked: this.blocked }, null, 1));
    renameSync(`${this.dir}songs.json.tmp`, `${this.dir}songs.json`);
  }

  /** An account's songs, in their order. */
  of(accountId) {
    return this.songs.filter((s) => s.by === accountId);
  }

  /** What clients get. (Not who by: an account's name may still be the one from its Google login. The car's owner is shown instead.) */
  view(s) {
    return { id: s.id, name: s.name, url: `/myradio/file/${s.file}`, duration: s.sec };
  }

  get(id) {
    return this.songs.find((s) => s.id === id) ?? null;
  }

  /** Why this account can't add one more now, or null. */
  full(accountId, bytes = 0) {
    if (this.blocked.includes(accountId)) return 'The admin has turned off uploads for this account';
    if (this.of(accountId).length >= SONG_LIMITS.songs) return `You have ${SONG_LIMITS.songs} songs already: delete one first`;
    if (this.songs.reduce((n, s) => n + s.size, 0) + bytes > SONG_LIMITS.totalBytes) return 'The server has no room for more songs right now';
    return null;
  }

  /** Add an uploaded song to the end of the account's list. Returns an error to show, or null. */
  add(account, { name, sec }, data) {
    const why = this.full(account.id, data?.length ?? 0);
    if (why) return why;
    if (data.length > SONG_LIMITS.bytes) return `That song is too big (${SONG_LIMITS.bytes / 1024 / 1024} MB at most)`;
    const ext = sniffAudio(data);
    if (!ext) return "That doesn't look like a song (mp3, ogg, wav, m4a, webm or flac)";
    if (!Number.isFinite(sec) || sec < SONG_LIMITS.minSec) return "Couldn't tell how long that song is";
    if (sec > SONG_LIMITS.maxSec) return `Songs can be ${SONG_LIMITS.maxSec / 60} minutes at most`;
    const id = randomBytes(6).toString('hex'), file = `${id}.${ext}`;
    writeFileSync(`${this.dir}${file}`, data);
    this.songs.push({ id, by: account.id, byName: account.name, name: cleanName(name), file, sec: Math.round(sec * 100) / 100, size: data.length, at: Date.now() });
    this.#save();
    return null;
  }

  /** Rename one of the account's songs, or move it to position `to` in their list. */
  update(accountId, id, { name, to } = {}) {
    const s = this.get(id);
    if (!s || s.by !== accountId) return 'unknown song';
    if (name !== undefined) s.name = cleanName(name);
    if (to !== undefined) {
      if (!Number.isInteger(to)) return 'bad position';
      const mine = this.of(accountId).filter((o) => o !== s);
      mine.splice(Math.max(0, Math.min(mine.length, to)), 0, s);
      this.songs = [...this.songs.filter((o) => o.by !== accountId), ...mine];
    }
    this.#save();
    return null;
  }

  /** Take a song out (`accountId`: only if it's theirs; the admin's doesn't say). Returns the song, or null. */
  remove(id, accountId = null) {
    const s = this.get(id);
    if (!s || (accountId !== null && s.by !== accountId)) return null;
    this.songs = this.songs.filter((o) => o !== s);
    try { unlinkSync(`${this.dir}${s.file}`); } catch {}
    this.#save();
    return s;
  }

  /** The admin's: no more uploads from this account (or, `on` false, let them again). */
  block(accountId, on = true) {
    this.blocked = this.blocked.filter((a) => a !== accountId);
    if (on) this.blocked.push(accountId);
    this.#save();
  }

  /** A song file to stream: { path, size, type }, or null. */
  file(name) {
    if (!/^[a-f0-9]{12}\.[a-z0-9]+$/.test(name) || !this.songs.some((s) => s.file === name)) return null;
    try {
      return { path: `${this.dir}${name}`, size: statSync(`${this.dir}${name}`).size, type: TYPES[name.split('.').pop()] ?? 'application/octet-stream' };
    } catch {
      return null;
    }
  }
}
