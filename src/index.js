import { readFileSync } from 'node:fs';
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { AccountStore } from './accounts.js';
import { BanList, ReportLog, censor } from './moderation.js';
import { SoundStore } from './sounds.js';
import { DialogueStore } from './dialogue.js';
import { MESSAGE_KINDS } from './game/ledger.js';
import { CHASE_MUSIC_DIR, FIGHT_MUSIC_DIR, MUSIC_DIR, PRISON_MUSIC_DIR, RadioStore } from './radio.js';
import { PlayerSongs, SONG_LIMITS } from './playersongs.js';
import { World } from './game/World.js';
import { createReadStream } from 'node:fs';
import { config } from './config.js';
import { RoomManager } from './game/RoomManager.js';
import { depthMap } from './game/depths.js';
import { createWorld } from './game/World.js';
import { saveMap, validateMap } from './game/mapFile.js';
import { Client } from './net/Client.js';
import { VoiceRelay } from './net/voice.js';
import { ClientMsg, ServerMsg, decodeClientMessage } from './net/protocol.js';
import { logger } from './utils/logger.js';

const MAX_VIOLATIONS = 20;

const landingPage = readFileSync(new URL('../public/index.html', import.meta.url));

const accounts = new AccountStore();
// Bank balances are saved the moment they change (guests' money isn't saved).
// Owned warehouses are saved too, in the first room (normally the only one).
const rooms = new RoomManager({ onBankChange: (account) => !account.guest && accounts.setBank(account.id, account.bank), store: accounts });
rooms.warm();
for (const theme of config.depths.order) depthMap(theme); // (dug now, so nobody waits while someone goes down)
const playingAccounts = new Map(); // account id -> client, so one account can't play twice at once
const clients = new Set();
const voice = new VoiceRelay(clients);
const voiceIps = new Map(); // address -> voice connections open

// ---- HTTP (page, map editor API, health checks) ----------------------------

// Game modules the map editor runs in the browser, so placed buildings look exactly like the game's.
const SHARED_MODULES = new Set(['/src/game/buildings.js', '/src/game/terrain.js', '/src/game/water.js', '/src/utils/math.js', '/public/film.js', '/public/symbols.js', '/public/hud.js', '/public/build.js', '/public/ui.css']);
const MAX_MAP_BYTES = 4 * 1024 * 1024;
const MAX_SOUND_BYTES = 30 * 1024 * 1024; // a few minutes of music
const sounds = new SoundStore();
const dialogue = new DialogueStore();
const radio = new RadioStore();
const music = new RadioStore(MUSIC_DIR, 'music'); // background music: songs played now and then, with silence between
const prisonMusic = new RadioStore(PRISON_MUSIC_DIR, 'prison'); // played instead of the background music while you're in prison
const PLAYLISTS = {
  radio: { store: radio, changed: ServerMsg.RADIO_CHANGED },
  music: { store: music, changed: ServerMsg.MUSIC_CHANGED },
  prison: { store: prisonMusic, changed: ServerMsg.PRISON_MUSIC_CHANGED },
  fight: { store: new RadioStore(FIGHT_MUSIC_DIR, 'fight'), changed: ServerMsg.FIGHT_MUSIC_CHANGED }, // while shots fly near you
  chase: { store: new RadioStore(CHASE_MUSIC_DIR, 'chase'), changed: ServerMsg.CHASE_MUSIC_CHANGED }, // wanted, in a car, sirens behind you
};
const playerSongs = new PlayerSongs(); // what players uploaded for their own cars
let songUploads = 0; // going on right now
const songUploadAt = new Map(); // account id -> when they last sent one
World.playerSongs = (accountId) => playerSongs.of(accountId);
World.radioDurations = () => radio.durations(); // (so a car's radio knows when one song ends and the next begins)
// Songs uploaded to the old fixed radio slots (radio1…radio10) move into the playlist, once.
(async () => {
  for (let i = 1; i <= 10; i++) {
    const m = sounds.manifest[`radio${i}`];
    if (!m?.file) continue;
    await radio.import(`${sounds.dir}${m.file}`, `Song ${i}`);
    delete sounds.manifest[`radio${i}`];
    sounds.saveManifest();
    logger.info('radio song moved into the playlist', { slot: `radio${i}` });
  }
})().catch((err) => logger.warn('radio migration failed', { err: err.message }));

const bans = new BanList();
const reports = new ReportLog();
const feedback = new ReportLog(new URL('../data/feedback.json', import.meta.url)); // bug reports and update requests
const REPORT_EVERY_MS = 30_000; // one report per player per half-minute
const MAX_SOCKETS_PER_IP = 8; // a family on one network, not a bot farm

/** Who's really asking: nginx (on this machine) passes the visitor's address in X-Real-IP. */
function clientIp(req) {
  const ip = req.socket.remoteAddress ?? '';
  const local = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
  const real = req.headers['x-real-ip'];
  return local && typeof real === 'string' && real ? real.trim() : ip;
}

/** Whether a session (its bearer token) is signed in with Google as one of the admin accounts. */
function isAdminToken(token) {
  const account = accounts.accountForToken(token);
  const login = account && accounts.linkedLogin(account.id);
  return login?.provider === 'google' && config.adminEmails.includes((login.email ?? '').toLowerCase());
}

/** The raw request body as a Buffer (up to `limit` bytes). */
function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('too_large'));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('too_large'));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

let lastRandomMap = 0;

// New browser accounts per IP per minute.
const authAttempts = new Map();
function tooManyAuthAttempts(ip) {
  const now = Date.now();
  const entry = authAttempts.get(ip);
  if (!entry || entry.reset < now) {
    authAttempts.set(ip, { count: 1, reset: now + 60_000 });
    return false;
  }
  return ++entry.count > 15;
}

/** The user in a token from the CAS server ({ sub, name, email, provider }), or null if it isn't valid. */
async function verifyCasToken(token) {
  try {
    const res = await fetch(`${config.cas.url}/auth/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json();
    return res.ok && data.valid ? data.user : null;
  } catch (err) {
    logger.warn('CAS verify failed', { err: err.message });
    return null;
  }
}

const bearer = (req) => (req.headers.authorization ?? '').replace(/^Bearer /, '');

/** Send an audio file, or the part of it asked for. */
function streamAudio(req, res, f) {
  // Range requests, so the browser can stream and seek (everyone near a car joins the song mid-way).
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  const headers = { 'content-type': f.type, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=31536000, immutable' };
  if (range) {
    const start = range[1] ? Number(range[1]) : Math.max(0, f.size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), f.size - 1) : f.size - 1;
    if (start >= f.size || start > end) { res.writeHead(416, { 'content-range': `bytes */${f.size}` }); return res.end(); }
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${f.size}`, 'content-length': end - start + 1 });
    return createReadStream(f.path, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...headers, 'content-length': f.size });
  return createReadStream(f.path).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const json = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  // The CAS server sends the browser back here after Google sign-in (?token=…): the page finishes it.
  if (req.url === '/' || (req.method === 'GET' && req.url.startsWith('/auth/callback/cas'))) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(landingPage);
  }
  if (req.method === 'GET' && SHARED_MODULES.has(req.url)) {
    res.writeHead(200, { 'content-type': `text/${req.url.endsWith('.css') ? 'css' : 'javascript'}; charset=utf-8`, 'cache-control': 'no-cache' });
    return res.end(readFileSync(new URL(`..${req.url}`, import.meta.url)));
  }
  if (req.method === 'GET' && req.url === '/map') {
    return json(200, { map: rooms.currentMap(), canSave: true });
  }
  if (req.method === 'GET' && req.url.startsWith('/map/random')) {
    // Generating takes a few hundred ms; don't let anyone hammer it.
    if (Date.now() - lastRandomMap < 2000) return json(429, { error: 'slow_down' });
    lastRandomMap = Date.now();
    // Optional ?w=&h= size; everything that's "per map" scales with the area.
    const q = new URL(req.url, 'http://x').searchParams;
    const size = (v, fallback) => Math.min(Math.max(Number(v) || fallback, 2000), 20000);
    const width = size(q.get('w'), config.world.width);
    const height = size(q.get('h'), config.world.height);
    const k = (width * height) / (config.world.width * config.world.height);
    const scaled = (n) => Math.max(1, Math.round(n * k));
    const opts = {
      ...config.world, width, height, foodCount: 0, pickupStart: 0,
      buildingCount: scaled(config.world.buildingCount), forests: scaled(config.world.forests), scatteredTrees: scaled(config.world.scatteredTrees),
      lakes: scaled(config.world.lakes), rivers: Math.max(1, Math.round(config.world.rivers * Math.sqrt(k))),
    };
    return json(200, { map: createWorld(opts).toMap() });
  }
  if (req.method === 'POST' && req.url === '/map') {
    if (!isAdminToken(bearer(req))) {
      logger.warn('map save without admin login', { ip: clientIp(req) });
      return json(401, { error: 'admin login required' });
    }
    let body;
    try {
      body = JSON.parse(await readBody(req, MAX_MAP_BYTES));
    } catch (err) {
      return json(400, { error: err.message === 'too_large' ? 'map is too big' : 'not valid JSON' });
    }
    const { map, error } = validateMap(body);
    if (error) return json(400, { error });
    saveMap(map);
    rooms.applyMap(map);
    logger.info('map saved', { buildings: map.buildings.length, trees: map.trees.length, ip: clientIp(req) });
    return json(200, { ok: true });
  }
  // ---- sound editor: list, serve, upload (admin), volume (admin), reset (admin) ----
  if (req.method === 'GET' && req.url === '/sounds') return json(200, { ...sounds.list(), canSave: true });
  if (req.method === 'GET' && req.url.startsWith('/sounds/file/')) {
    const file = sounds.read(decodeURIComponent(req.url.slice('/sounds/file/'.length).split('?')[0]));
    if (!file) return json(404, { error: 'not_found' });
    res.writeHead(200, { 'content-type': file.type, 'cache-control': 'public, max-age=31536000, immutable' }); // the URL has a version
    return res.end(file.data);
  }
  const soundRoute = req.url.match(/^\/sounds\/([A-Za-z0-9]+)(\/volume)?$/);
  if (soundRoute && (req.method === 'POST' || req.method === 'DELETE')) {
    if (!isAdminToken(bearer(req))) {
      logger.warn('sound edit without admin login', { ip: clientIp(req) });
      return json(401, { error: 'admin login required' });
    }
    const [, slot, volume] = soundRoute;
    let error;
    try {
      if (req.method === 'DELETE') error = sounds.reset(slot);
      else if (volume) error = sounds.setVolume(slot, JSON.parse(await readBody(req, 1000)).volume);
      else error = sounds.upload(slot, req.headers['content-type'], await readRaw(req, MAX_SOUND_BYTES));
    } catch (err) {
      error = err.message === 'too_large' ? `file is too big (max ${MAX_SOUND_BYTES / 1e6} MB)` : 'bad request';
    }
    if (error) return json(400, { error });
    logger.info('sound changed', { slot, action: req.method === 'DELETE' ? 'reset' : volume ? 'volume' : 'upload' });
    rooms.broadcastAll({ t: ServerMsg.SOUNDS_CHANGED }); // everyone playing picks it up right away
    return json(200, { ok: true, ...sounds.list() });
  }
  // ---- radio and music playlists (background, prison, fight, chase): list and stream for everyone; upload, rename / volume / move, delete (admin) ----
  const listRoute = req.method === 'GET' && req.url.match(/^\/(radio|music|prison|fight|chase)$/);
  if (listRoute) return json(200, { songs: PLAYLISTS[listRoute[1]].store.list(), canSave: true });
  const songFile = req.method === 'GET' && req.url.match(/^\/(radio|music|prison|fight|chase)\/file\/([^?]*)/);
  if (songFile) {
    const f = PLAYLISTS[songFile[1]].store.file(decodeURIComponent(songFile[2]));
    if (!f) return json(404, { error: 'not_found' });
    return streamAudio(req, res, f);
  }
  // ---- "My radio": a player's own songs (Google sign-in), for the radio of their own cars ----
  if (req.url === '/myradio' || req.url.startsWith('/myradio/') || req.url.startsWith('/myradio?')) {
    const file = req.method === 'GET' && req.url.match(/^\/myradio\/file\/([a-z0-9.]+)$/);
    if (file) {
      const f = playerSongs.file(file[1]);
      return f ? streamAudio(req, res, f) : json(404, { error: 'not_found' });
    }
    const one = req.method === 'GET' && req.url.match(/^\/myradio\/song\/([a-f0-9]{12})$/); // (what a car near you is playing)
    if (one) {
      const s = playerSongs.get(one[1]);
      return s ? json(200, playerSongs.view(s)) : json(404, { error: 'not_found' });
    }
    const account = accounts.accountForToken(bearer(req));
    if (!account) return json(401, { error: 'sign in first' });
    const linked = accounts.linkedLogin(account.id)?.provider === 'google';
    const mine = () => ({ songs: playerSongs.of(account.id).map((s) => playerSongs.view(s)), linked, limits: SONG_LIMITS });
    if (req.method === 'GET') return json(200, mine());
    if (!linked) return json(403, { error: 'Sign in with Google to add your own songs' });
    if (bans.isBanned({ ip: clientIp(req), accountId: account.id })) return json(403, { error: 'banned' });
    const [, id] = req.url.match(/^\/myradio\/([a-f0-9]{12})$/) ?? [];
    let error = 'bad request';
    if (req.method === 'DELETE' && id) {
      const gone = playerSongs.remove(id, account.id);
      error = gone ? null : 'unknown song';
      if (gone) stopSong(id);
    } else if (req.method === 'POST' && id) {
      try { error = playerSongs.update(account.id, id, JSON.parse(await readBody(req, 2000))); } catch {}
    } else if (req.method === 'POST') {
      const q = new URL(req.url, 'http://x').searchParams, size = Number(req.headers['content-length']);
      error = playerSongs.full(account.id, size || 0) ?? (size > SONG_LIMITS.bytes ? `That song is too big (${SONG_LIMITS.bytes / 1024 / 1024} MB at most)` : null)
        ?? (songUploads >= 4 || Date.now() - (songUploadAt.get(account.id) ?? 0) < 3000 ? 'The server is busy: try again in a moment' : null);
      if (error) {
        res.setHeader('connection', 'close'); // (not reading the rest of it)
        return json(400, { error });
      }
      songUploads++;
      songUploadAt.set(account.id, Date.now());
      try {
        const { name } = [...clients].find((c) => c.account?.id === account.id) ?? account;
        error = playerSongs.add({ id: account.id, name: name ?? account.name }, { name: q.get('name'), sec: Number(q.get('sec')) }, await readRaw(req, SONG_LIMITS.bytes));
      } catch (err) {
        error = err.message === 'too_large' ? 'That song is too big' : 'The upload was cut off';
      } finally {
        songUploads--;
      }
      if (!error) logger.info('player song uploaded', { account: account.id, songs: playerSongs.of(account.id).length });
    }
    return error ? json(400, { error }) : json(200, mine());
  }
  const radioRoute = req.url.match(/^\/(radio|music|prison|fight|chase)(?:\/([a-f0-9]{12}))?(?:\?name=([^&]*))?$/);
  if (radioRoute && ['POST', 'DELETE'].includes(req.method)) {
    if (!isAdminToken(bearer(req))) {
      logger.warn('playlist edit without admin login', { ip: clientIp(req) });
      return json(401, { error: 'admin login required' });
    }
    const [, which, id, name] = radioRoute;
    const { store, changed } = PLAYLISTS[which];
    let error;
    try {
      if (req.method === 'DELETE') error = id ? store.remove(id) : 'which song?';
      else if (id) error = store.update(id, JSON.parse(await readBody(req, 2000)));
      else error = await store.add(decodeURIComponent(name ?? ''), req.headers['content-type'], await readRaw(req, MAX_SOUND_BYTES));
    } catch (err) {
      error = err.message === 'too_large' ? `file is too big (max ${MAX_SOUND_BYTES / 1e6} MB)` : 'bad request';
    }
    if (error) return json(400, { error });
    logger.info(`${which} playlist changed`, { action: req.method === 'DELETE' ? 'delete' : id ? 'edit' : 'upload', songs: store.songs.length });
    rooms.broadcastAll({ t: changed }); // everyone playing picks up the new playlist
    return json(200, { ok: true, songs: store.list() });
  }
  // ---- the admin's 📋 Reports page: reported players (with counts), bug reports and update requests ----
  if (req.url === '/admin/reports' || req.url.startsWith('/admin/feedback/')) {
    if (!isAdminToken(bearer(req))) return json(401, { error: 'admin login required' });
    if (req.method === 'GET' && req.url === '/admin/reports') {
      const list = (kind) => feedback.reports.filter((f) => f.kind === kind).map((f) => ({ id: f.id, at: f.at, by: f.by.name, text: f.text })).reverse();
      return json(200, { players: reports.byPlayer(), bugs: list('bug'), requests: list('request') });
    }
    const id = req.url.slice('/admin/feedback/'.length);
    if (req.method === 'DELETE' && /^[a-z0-9]+$/.test(id)) return feedback.remove(id) ? json(200, { ok: true }) : json(404, { error: 'not found' });
    return json(400, { error: 'bad request' });
  }
  // ---- dialogue editor: what NPCs say (GET for everyone; change or reset a kind of line: admin) ----
  if (req.method === 'GET' && req.url === '/dialogue') return json(200, { ...dialogue.list(), canSave: true });
  const lineRoute = req.url.match(/^\/dialogue\/([A-Za-z]+)$/);
  if (lineRoute && (req.method === 'POST' || req.method === 'DELETE')) {
    if (!isAdminToken(bearer(req))) {
      logger.warn('dialogue edit without admin login', { ip: clientIp(req) });
      return json(401, { error: 'admin login required' });
    }
    let error;
    try {
      error = req.method === 'DELETE' ? dialogue.reset(lineRoute[1]) : dialogue.set(lineRoute[1], JSON.parse(await readBody(req, 20000)).lines);
    } catch {
      error = 'bad request';
    }
    if (error) return json(400, { error });
    logger.info('dialogue changed', { kind: lineRoute[1], action: req.method === 'DELETE' ? 'reset' : 'edit' });
    rooms.broadcastAll({ t: ServerMsg.DIALOGUE_CHANGED }); // everyone playing hears the new lines right away
    return json(200, { ok: true, ...dialogue.list() });
  }
  if (req.method === 'POST' && req.url === '/auth/device') {
    // A first-time browser asks for its own account; limited per IP so nobody can mint thousands.
    if (tooManyAuthAttempts(clientIp(req))) return json(429, { error: 'Too many tries — wait a minute' });
    return json(200, accounts.createDeviceAccount());
  }
  if (req.method === 'GET' && req.url === '/auth/me') {
    const account = accounts.accountForToken(bearer(req));
    const cas = { url: config.cas.url, clientId: config.cas.clientId };
    if (!account) return json(401, { error: 'not logged in', cas });
    return json(200, { account: { id: account.id, name: account.name, bank: account.bank, wardrobe: account.wardrobe?.have ?? [] }, linked: accounts.linkedLogin(account.id), admin: isAdminToken(bearer(req)), cas });
  }
  if (req.method === 'POST' && req.url === '/auth/cas') {
    // Finishing Google sign-in: check the CAS token, then link or switch this browser's account.
    if (tooManyAuthAttempts(clientIp(req))) return json(429, { error: 'Too many tries — wait a minute' });
    let body;
    try {
      body = JSON.parse(await readBody(req, 8000));
    } catch {
      return json(400, { error: 'bad request' });
    }
    if (typeof body?.token !== 'string' || body.token.length > 4000) return json(400, { error: 'bad request' });
    const user = await verifyCasToken(body.token);
    if (!user?.sub) return json(401, { error: 'Sign-in failed — try again' });
    const current = accounts.accountForToken(body.device);
    const provider = user.provider === 'google' || !user.provider ? 'google' : `cas-${user.provider}`;
    const { token, account } = accounts.signIn(provider, String(user.sub), { name: user.name || (user.email ?? '').split('@')[0] || 'player', email: user.email ?? null, currentId: current?.id ?? null });
    logger.info('signed in', { provider, account: account.id, linked: current?.id === account.id });
    return json(200, { token, account: { id: account.id, name: account.name, bank: account.bank }, linked: accounts.linkedLogin(account.id), admin: isAdminToken(token) });
  }
  if (req.url === '/health') return json(200, { ok: true });
  if (req.url === '/stats') {
    return json(200, {
      uptimeSec: Math.round(process.uptime()),
      connections: clients.size,
      memoryMb: Math.round(process.memoryUsage().rss / 1e6),
      rooms: rooms.stats(),
    });
  }
  json(404, { error: 'not_found' });
});

// ---- WebSocket -----------------------------------------------------------

const wss = new WebSocketServer({
  server,
  maxPayload: config.net.maxPayloadBytes,
  perMessageDeflate: false, // CPU cost isn't worth it for small, frequent frames
  verifyClient: ({ origin }, done) => {
    // Browsers always send their page's address: this stops other websites using ours. (Tools like
    // scripts/bots.js send none, and could fake one anyway, so they're let through.)
    if (!config.allowedOrigins || !origin || config.allowedOrigins.includes(origin)) return done(true);
    logger.warn('rejected origin', { origin });
    done(false, 403, 'Forbidden');
  },
});

wss.on('connection', (ws, req) => {
  if (req.url === '/voice') { // someone's voice, not a player joining
    const ip = clientIp(req), n = voiceIps.get(ip) ?? 0;
    if (n >= MAX_SOCKETS_PER_IP || bans.isBanned({ ip })) return ws.close(4029, 'too many connections');
    voiceIps.set(ip, n + 1);
    ws.on('close', () => { const left = voiceIps.get(ip) - 1; if (left > 0) voiceIps.set(ip, left); else voiceIps.delete(ip); });
    return voice.connect(ws);
  }
  const client = new Client(ws, clientIp(req));
  if (bans.isBanned({ ip: client.remoteAddress })) {
    client.send({ t: ServerMsg.ERROR, code: 'banned' });
    return ws.close(4003, 'banned');
  }
  if ([...clients].filter((c) => c.remoteAddress === client.remoteAddress).length >= MAX_SOCKETS_PER_IP) {
    client.send({ t: ServerMsg.ERROR, code: 'too_many_connections' });
    return ws.close(4029, 'too many connections');
  }
  clients.add(client);
  clearTimeout(idleTimer);
  rooms.join(client);
  logger.info('client connected', { client: client.id, ip: client.remoteAddress, room: client.room?.id });

  ws.on('pong', () => {
    client.isAlive = true;
  });

  ws.on('message', (data, isBinary) => {
    if (isBinary) return penalize(client, 'binary_not_supported');
    if (!client.rateLimiter.tryConsume()) return rateLimited(client);

    const result = decodeClientMessage(data.toString());
    if (!result.ok) return penalize(client, result.error);
    handleMessage(client, result.msg);
    const about = MESSAGE_KINDS[result.msg.t];
    if (about) client.room?.world.ledger.mark(about);
  });

  ws.on('close', (code) => {
    if (client.account?.id && playingAccounts.get(client.account.id) === client) playingAccounts.delete(client.account.id);
    rooms.leave(client);
    clients.delete(client);
    voice.drop(client);
    logger.info('client disconnected', { client: client.id, code });
    idleSoon();
  });

  ws.on('error', (err) => logger.warn('socket error', { client: client.id, err: err.message }));
});

function handleMessage(client, msg) {
  switch (msg.t) {
    case ClientMsg.JOIN: {
      // Each join uses the account the browser holds now (it may have signed in or out since the last one).
      if (client.player?.alive) break;
      client.admin = Boolean(msg.token) && isAdminToken(msg.token);
      if (client.account && msg.token && accounts.accountForToken(msg.token)?.id !== client.account.id) {
        if (playingAccounts.get(client.account.id) === client) playingAccounts.delete(client.account.id);
        client.account = null;
      }
      if (!client.account) {
        if (msg.token) {
          const account = accounts.accountForToken(msg.token);
          if (!account) return client.send({ t: ServerMsg.ERROR, code: 'session_expired' });
          if (bans.isBanned({ accountId: account.id })) return removeClient(client, 'banned');
          const other = playingAccounts.get(account.id);
          if (other && other !== client && other.isOpen) return client.send({ t: ServerMsg.ERROR, code: 'already_playing' });
          playingAccounts.set(account.id, client);
          client.account = accounts.live(account.id); // shared: warehouse taxes change it while they're away
        } else {
          client.account = { id: null, name: msg.name, bank: config.accounts.startingBank, guest: true };
        }
      }
      // Everyone (re)spawns in town — newcomers in the tutorial till they're through it (or skip it); the
      // admin can pick any world (🕳 in the admin menu).
      const newcomer = !client.account?.guest && client.account?.tutorial === false;
      const world = client.admin && client.worldPref ? client.worldPref : newcomer ? 'tutorial' : 'town';
      if (client.room && client.room.kind !== world) rooms.place(client, world);
      client.room?.spawn(client, msg.name, msg.look);
      break;
    }
    case ClientMsg.WORLD: {
      if (!isAdminToken(msg.token)) break;
      client.worldPref = msg.to;
      if (client.player?.alive) rooms.travel(client, msg.to);
      else rooms.place(client, msg.to);
      client.send({ t: ServerMsg.DONE, what: 'world', to: client.room?.kind ?? 'town' });
      break;
    }
    case ClientMsg.STORY: // skip the tutorial: straight to town
      if (client.room === rooms.tutorial && client.player?.alive) rooms.leaveTutorial(client, 'skip');
      break;
    case ClientMsg.BANK:
      client.room?.bank(client, msg.action, msg.amount);
      break;
    case ClientMsg.INSPECT:
      client.room?.inspect(client, msg.id);
      break;
    case ClientMsg.TRADE:
    case ClientMsg.FACTORY:
    case ClientMsg.WAREHOUSE:
    case ClientMsg.WORK:
    case ClientMsg.REFUEL:
    case ClientMsg.BUY_GUN:
    case ClientMsg.SELL_CAR:
    case ClientMsg.BUY_CAR:
    case ClientMsg.JOB:
      client.room?.economyAction(client, msg);
      break;
    case ClientMsg.DROP:
    case ClientMsg.SWAP:
    case ClientMsg.LIGHTS:
    case ClientMsg.SIREN:
    case ClientMsg.TRUNK:
      client.room?.inventoryAction(client, msg);
      break;
    case ClientMsg.PICKPOCKET:
    case ClientMsg.SKILL:
    case ClientMsg.TALK:
    case ClientMsg.BRIBE:
      client.room?.crimeAction(client, msg);
      break;
    case ClientMsg.TEAM:
      client.room?.teamAction(client, msg);
      break;
    case ClientMsg.TRAIN:
      client.room?.trainAction(client, msg);
      break;
    case ClientMsg.GARAGE:
      client.room?.garage(client, msg);
      break;
    case ClientMsg.BODY:
      client.room?.bodyAction(client, msg);
      break;
    case ClientMsg.HIRE:
      client.room?.hireAction(client, msg);
      break;
    case ClientMsg.RIDE:
      client.room?.rideAction(client, msg);
      break;
    case ClientMsg.MINER:
      client.room?.minerAction(client);
      break;
    case ClientMsg.TRADER:
      client.room?.traderAction(client, msg);
      break;
    case ClientMsg.TRAPDOOR:
      client.room?.trapdoorAction(client, msg);
      break;
    case ClientMsg.CREW:
      client.room?.crewAction(client, msg);
      break;
    case ClientMsg.PRISON:
      client.room?.prisonAction(client, msg);
      break;
    case ClientMsg.COP:
      client.room?.copAction(client, msg);
      break;
    case ClientMsg.FISH:
      client.room?.fish(client, msg);
      break;
    case ClientMsg.FURNISH:
      client.room?.furnish(client, msg);
      break;
    case ClientMsg.HOME:
      client.room?.homeAction(client, msg);
      break;
    case ClientMsg.SPAWN_HOME:
      client.room?.spawnHome(client, msg.type);
      break;
    case ClientMsg.RADIO:
      client.room?.radio(client, msg);
      break;
    case ClientMsg.GANGSTER:
      client.room?.gangster(client, msg);
      break;
    case ClientMsg.LAUNDER:
      client.room?.launder(client, msg);
      break;
    case ClientMsg.CAT:
      client.room?.cat(client, msg);
      break;
    case ClientMsg.PAINT:
      client.room?.paint(client, msg);
      break;
    case ClientMsg.CASINO:
      client.room?.casino(client, msg);
      break;
    case ClientMsg.JUNK:
      client.room?.junk(client, msg);
      break;
    case ClientMsg.LEDGER:
      if (client.player && client.room) client.send({ t: ServerMsg.LEDGER, ...client.room.world.ledger.view(client.player) });
      break;
    case ClientMsg.CROWS:
      client.room?.crows(client);
      break;
    case ClientMsg.INPUT:
      client.room?.handleInput(client, msg);
      break;
    case ClientMsg.BUY:
      client.room?.buy(client, msg.item);
      break;
    case ClientMsg.EAT:
      client.room?.eat(client);
      break;
    case ClientMsg.CHAT:
      if (msg.text.startsWith('/') && client.admin && !/^\/team\b/i.test(msg.text)) adminCommand(client, msg.text);
      else client.room?.chat(client, censor(msg.text)); // ("/…" from anyone else is just chat; "/team …" is for anyone)
      break;
    case ClientMsg.FEEDBACK:
      sendFeedback(client, msg);
      break;
    case ClientMsg.REPORT:
      report(client, msg);
      break;
    case ClientMsg.PING:
      client.send({ t: ServerMsg.PONG, ts: msg.ts, serverTime: Date.now() });
      break;
  }
}

/** Tell a client why, then hang up on them ('kicked' or 'banned'). */
function removeClient(client, code) {
  client.send({ t: ServerMsg.ERROR, code });
  setTimeout(() => client.close(4003, code), 100); // (let the message go first)
}

/**
 * The admin's chat commands (signed in with Google as an admin):
 * /players · /kick name · /ban name (their IP and account) · /unban name-or-ip · /bans · /rain [min] · /flood [min] (rain in town; /flood floods the underground even in winter) · /disaster (in the deep world you're in)
 */
function adminCommand(admin, text) {
  const reply = (line) => admin.send({ t: ServerMsg.CHAT, id: null, name: null, color: null, text: line });
  const [cmd, ...rest] = text.slice(1).split(' ');
  const arg = rest.join(' ').trim();
  const playing = [...clients].filter((c) => c.name && c !== admin);
  const find = () => {
    const key = arg.toLowerCase();
    const exact = playing.filter((c) => c.name.toLowerCase() === key);
    const matches = exact.length ? exact : playing.filter((c) => c.name.toLowerCase().startsWith(key));
    if (!arg || matches.length === 0) reply(`No player called "${arg}" — /players lists them`);
    else if (matches.length > 1) reply(`"${arg}" could be ${matches.map((c) => c.name).join(', ')} — type more of the name`);
    else return matches[0];
    return null;
  };
  switch (cmd.toLowerCase()) {
    case 'players':
      return reply(playing.length ? `Playing: ${playing.map((c) => c.name).join(', ')}` : 'Nobody else is playing');
    case 'kick': {
      const target = find();
      if (!target) return;
      logger.info('admin kicked', { name: target.name, ip: target.remoteAddress });
      removeClient(target, 'kicked');
      return reply(`Kicked ${target.name}`);
    }
    case 'ban': {
      const target = find();
      if (!target) return;
      const accountId = target.account?.guest ? null : target.account?.id ?? null;
      bans.ban({ ip: target.remoteAddress, accountId, name: target.name });
      logger.info('admin banned', { name: target.name, ip: target.remoteAddress, account: accountId });
      for (const c of clients) if (c !== admin && bans.isBanned({ ip: c.remoteAddress, accountId: c.account?.id })) removeClient(c, 'banned');
      return reply(`Banned ${target.name} (their IP and account) — /unban ${target.name} lifts it`);
    }
    case 'unban': {
      const n = arg ? bans.unban(arg) : 0;
      return reply(n ? `Lifted ${n} ban${n === 1 ? '' : 's'} on ${arg}` : `No ban on "${arg}" — /bans lists them`);
    }
    case 'reports': {
      const last = reports.reports.slice(-5);
      if (!last.length) return reply('No reports yet');
      for (const r of last) reply(`🚩 ${new Date(r.at).toLocaleString()} · ${r.by.name} → ${r.about.name} (${REASONS[r.reason]})${r.text ? `: ${r.text}` : ''}${r.chat.length ? ` · they said: "${r.chat.slice(-3).join('" "')}"` : ''}`);
      return;
    }
    case 'rain':
    case 'flood': { // weather for testing: rain (snow in winter) in town for a few minutes, and the underground floods
      const env = rooms.town?.env;
      if (!env) return reply('No town running');
      const min = Math.min(60, Math.max(1, Number(arg) || 10));
      env.events = env.events.filter((e) => e.kind !== 'rain' || e.end < env.time); // (whatever rain there was, replaced)
      env.events.push({ kind: 'rain', start: env.time - config.environment.weatherFadeSec, end: env.time + min * 60 }); // (already at full strength)
      logger.info('admin weather', { cmd, min });
      return reply(`🌧 ${env.season.name === 'winter' ? 'Snowing' : 'Raining'} in town for ${min} min — the underground floods`);
    }
    case 'songs': { // whose songs there are, or one player's
      const list = arg ? playerSongs.songs.filter((s) => s.byName.toLowerCase() === arg.toLowerCase()) : playerSongs.songs.slice(-10);
      return reply(list.length ? list.map((s) => `${s.byName}: ${s.name} (${s.id})`).join(' · ') : 'No songs');
    }
    case 'delsong':
    case 'delsongs': { // one song (by its id), or all of one player's, who can't upload any more
      const one = playerSongs.get(arg), theirs = one ? [one] : playerSongs.songs.filter((s) => arg && s.byName.toLowerCase() === arg.toLowerCase());
      if (!theirs.length) return reply(`No songs by "${arg}" — /songs lists them`);
      for (const s of theirs) { playerSongs.remove(s.id); stopSong(s.id); }
      if (!one) for (const id of new Set(theirs.map((s) => s.by))) playerSongs.block(id);
      logger.info('admin deleted songs', { who: arg, songs: theirs.length });
      return reply(one ? `Deleted "${one.name}"` : `Deleted ${theirs.length} songs by ${arg}, who can't upload any more — /allowsongs ${arg} lets them again (while they're on)`);
    }
    case 'mutevoice': { // nobody hears them any more (or again), till they reconnect
      const target = find();
      if (!target) return;
      target.voiceMuted = !target.voiceMuted;
      return reply(target.voiceMuted ? `Nobody hears ${target.name}'s voice now — /mutevoice again to undo` : `${target.name} can be heard again`);
    }
    case 'allowsongs': {
      const target = find();
      if (!target?.account) return;
      playerSongs.block(target.account.id, false);
      return reply(`${target.name} can upload songs again`);
    }
    case 'disaster': { // the earthquake, rockfall, eruption or blizzard of the world you're in: its warning, now
      const d = admin.room?.world?.depths?.disaster;
      if (!d) return reply('Go down to one of the deep worlds first');
      return reply(d.start() ? 'It is coming. Good luck.' : 'There is one on already');
    }
    case 'wipepaint': { // everything sprayed (and any posters up in the open) near you, or all of one player's
      const me = admin.player, world = admin.room?.world;
      if (!world || (!arg && !me)) return reply('Join the game first, or name a player: /wipepaint name');
      const key = arg.toLowerCase(), all = arg ? [...rooms.rooms.values()].map((r) => r.world) : [world];
      const n = all.reduce((sum, w) => sum + w.streetArt.wipe((s) => (arg ? s.by.name.toLowerCase() === key : w.streetArt.whereIs(s).some(([x, y]) => Math.hypot(x - me.x, y - me.y) < 700))), 0);
      const posters = all.reduce((sum, w) => sum + w.furnishings.clearPosters((it) => (arg ? it.owner?.name?.toLowerCase() === key : Math.hypot(it.x - me.x, it.y - me.y) < 700)), 0);
      logger.info('admin wiped paint', { who: arg || 'nearby', strokes: n, posters });
      return reply(n || posters ? `Wiped ${n} strokes of paint and ${posters} posters${arg ? ` by ${arg}` : ' near you'}` : 'No paint or posters there');
    }
    case 'bans':
      return reply(bans.bans.length ? `Banned: ${bans.bans.map((b) => `${b.name} (${b.ip ?? 'no IP'})`).join(', ')}` : 'Nobody is banned');
    default:
      return reply('Admin commands: /players · /kick name · /ban name · /unban name-or-ip · /bans · /reports · /wipepaint [name] (near you, or all of theirs) · /songs [name] · /delsongs name · /mutevoice name · /rain [min] · /flood [min] · /disaster');
  }
}

const REASONS = { cheating: 'cheating', abuse: 'abusive chat', name: 'rude name', griefing: 'griefing', paint: 'spray paint', song: 'a song', voice: 'voice chat', other: 'other' };

/** A player's song was taken away: whatever's playing it stops. */
function stopSong(id) {
  for (const room of rooms.rooms.values()) for (const v of room.world.vehicles.values()) if (v.radio?.mine === id) v.radio = null;
}

/** A player reports another: saved for the admin (with what the reported player said lately) and shown to any admin online. */
function report(client, msg) {
  const reply = (line) => client.send({ t: ServerMsg.CHAT, id: null, name: null, color: null, text: line });
  const who = (c) => ({ name: c.name, ip: c.remoteAddress, accountId: c.account?.guest ? null : c.account?.id ?? null });
  if (!client.name) return;
  const target = [...clients].find((c) => c.player?.id === msg.id && c.name);
  let about = target && target !== client ? who(target) : null;
  if (msg.reason === 'paint') { // whoever sprayed what's nearest them (they may have left since)
    const s = client.player && client.room?.world.streetArt.nearest(client.player.x, client.player.y);
    if (!s) return reply('There\'s no spray paint near you');
    about = { name: s.by.name, ip: null, accountId: s.by.id };
  }
  if (msg.reason === 'song') { // whoever's own song is playing nearest them
    const p = client.player, world = client.room?.world;
    const car = p && [...world.vehicles.values()].filter((v) => v.radio?.mine).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    const s = car && playerSongs.get(car.radio.mine);
    if (!s) return reply('No player\'s song is playing near you');
    about = { name: s.byName, ip: null, accountId: s.by };
    msg.text = `[${s.name} · ${s.id}] ${msg.text}`.trim();
  }
  if (!about) return reply("Couldn't find that player — they may have left");
  if (Date.now() - (client.lastReport ?? 0) < REPORT_EVERY_MS) return reply('You just sent a report — wait a little before sending another');
  client.lastReport = Date.now();
  reports.add({ by: who(client), about, reason: msg.reason, text: msg.text, chat: target?.recentChat ?? [] });
  logger.info('player reported', { by: client.name, about: about.name, reason: msg.reason });
  for (const c of clients) {
    if (c.admin) c.send({ t: ServerMsg.CHAT, id: null, name: null, color: null, text: `🚩 ${client.name} reported ${about.name} (${REASONS[msg.reason]})${msg.text ? `: ${msg.text}` : ''} — ${msg.reason === 'paint' ? `/wipepaint ${about.name}` : msg.reason === 'song' ? `/delsongs ${about.name}` : '/kick or /ban'}` });
  }
  reply(`Thanks — your report about ${about.name} was sent to the admin`);
}

/** A bug report or an update request: saved for the admin's 📋 Reports page and shown to any admin online. */
function sendFeedback(client, msg) {
  const reply = (line) => client.send({ t: ServerMsg.CHAT, id: null, name: null, color: null, text: line });
  if (!client.name) return reply('Join the game to send that');
  if (Date.now() - (client.lastReport ?? 0) < REPORT_EVERY_MS) return reply('You just sent one — wait a little before sending another');
  client.lastReport = Date.now();
  feedback.add({ kind: msg.kind, text: msg.text, by: { name: client.name, ip: client.remoteAddress, accountId: client.account?.guest ? null : client.account?.id ?? null } });
  logger.info(msg.kind === 'bug' ? 'bug reported' : 'update requested', { by: client.name });
  for (const c of clients) if (c.admin) c.send({ t: ServerMsg.CHAT, id: null, name: null, color: null, text: `${msg.kind === 'bug' ? '🐞 Bug' : '💡 Request'} from ${client.name}: ${msg.text}` });
  reply(msg.kind === 'bug' ? 'Thanks — your bug report was sent to the admin' : 'Thanks — your update request was sent to the admin');
}

/** Over the message rate: the message is dropped; only a sustained flood gets the client cut off. */
function rateLimited(client) {
  const now = Date.now();
  if (now - (client.floodStart ?? 0) > config.net.floodWindowMs) Object.assign(client, { floodStart: now, dropped: 0 });
  client.dropped++;
  if (client.dropped === 1 || client.dropped % 100 === 0) logger.warn('client rate limited', { client: client.id, dropped: client.dropped });
  if (client.dropped >= config.net.floodDropped) client.close(1008, 'policy_violation');
}

function penalize(client, code) {
  client.violations++;
  if (client.violations === 1 || client.violations % 10 === 0) {
    logger.warn('client violation', { client: client.id, code, count: client.violations });
  }
  client.send({ t: ServerMsg.ERROR, code });
  if (client.violations >= MAX_VIOLATIONS) client.close(1008, 'policy_violation');
}

// Terminate sockets that stop answering pings (dead TCP connections).
const heartbeat = setInterval(() => {
  for (const client of clients) {
    if (!client.isAlive) {
      client.ws.terminate();
      continue;
    }
    client.isAlive = false;
    client.ws.ping();
  }
}, config.net.heartbeatIntervalMs);

// ---- startup / shutdown --------------------------------------------------

// Started by systemd's underground.socket: it holds the port and hands it over (fd 3), and starts us again
// when someone connects after we've gone. Only then do we quit when nobody's on (or no one would get back in).
const socketActivated = Number(process.env.LISTEN_FDS) > 0 && Number(process.env.LISTEN_PID) === process.pid;
if (socketActivated) server.listen({ fd: 3 }, () => logger.info('server listening', { fd: 3, tickRate: config.tickRate }));
else server.listen(config.port, config.host, () => {
  logger.info('server listening', { host: config.host, port: config.port, tickRate: config.tickRate });
});

/** Nobody connected: save everything and quit a while later (the RAM's freed; the socket wakes us). */
let idleTimer = null;
function idleSoon() {
  if (!socketActivated || !config.idleShutdownSec || clients.size) return;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!clients.size) shutdown('idle');
  }, config.idleShutdownSec * 1000);
}
idleSoon(); // (woken by someone who never connected, a crawler say)

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('shutting down', { signal });
  clearInterval(heartbeat);
  rooms.stopAll();
  for (const client of clients) client.close(1001, 'server_shutdown');
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
