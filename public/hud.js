// What's on the screen while you play: strips that come when they matter and slide away again, the messages down the right
// edge, the menu (Tab), "yours" beside whoever you trade with, and the popup menu (right mouse button). How it looks: ui.css.
// Loaded before the game's own script, whose variables (me, inv, coins, settings…) it reads while running.

const el$ = (id) => document.getElementById(id);
/** Write `html` (emoji become symbols) into `el`, only if it isn't what's there already. */
function setHTML(el, html) { if (el.said !== html) { el.said = html; el.innerHTML = symHTML(html); } }
const make = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

// ---- full screen: a button in the main menu, and one at the top of the settings ------------------------------

{
  const inSettings = el$('full-screen'), inMenu = make('button', { type: 'button', id: 'menu-full' }), page = document.documentElement;
  document.querySelector('#menu > nav').insertBefore(inMenu, el$('open-admin'));
  el$('settings').querySelector('h3').after(inSettings);
  const go = page.requestFullscreen ?? page.webkitRequestFullscreen, leave = document.exitFullscreen ?? document.webkitExitFullscreen; // (webkit…: older iPads)
  const on = () => Boolean(document.fullscreenElement ?? document.webkitFullscreenElement);
  const label = () => { for (const b of [inMenu, inSettings]) b.innerHTML = `${sym('full')}<b>${on() ? 'Leave full screen' : 'Full screen'}</b>`; };
  const toggle = () => {
    if (go) return void (on() ? leave.call(document) : go.call(page))?.catch?.(() => {});
    tell('An iPhone only does this from the Home Screen: tap Share, then Add to Home Screen, and open the game from there', 9000);
  };
  inMenu.onclick = toggle;
  addEventListener('load', () => { inSettings.onclick = toggle; });
  for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, label);
  label();
  // Opened from an iPhone's Home Screen it fills the screen already (these ask for that).
  for (const [name, content] of [['apple-mobile-web-app-capable', 'yes'], ['mobile-web-app-capable', 'yes'], ['apple-mobile-web-app-status-bar-style', 'black-translucent'], ['apple-mobile-web-app-title', 'Underground']]) document.head.append(make('meta', { name, content }));
  if (navigator.standalone || (!go && matchMedia('(display-mode: standalone)').matches)) inMenu.hidden = inSettings.hidden = true;
}

// ---- messages: one style, one corner -----------------------------------------------------------------------

const NOTES_MAX = 4;
/** Tell the player something, for `ms` at least (longer for more words). Saying the same again just keeps it up. */
function tell(text, ms = 1600) {
  const box = el$('notes'), html = symHTML(iconize(text));
  let n = [...box.children].find((x) => x.said === html && !x.classList.contains('gone'));
  if (!n) {
    n = make('div', { className: 'told', innerHTML: html });
    const lead = n.firstChild;
    const words = make('span');
    if (lead?.nodeType === 1 && lead.matches('svg')) lead.remove();
    words.append(...n.childNodes);
    n.replaceChildren(...(lead?.nodeType === 1 && lead.matches?.('svg') ? [lead] : []), words);
    n.said = html;
    box.append(n);
    while (box.children.length > NOTES_MAX) box.firstChild.remove();
  }
  clearTimeout(n.timer);
  n.timer = setTimeout(() => { n.classList.add('gone'); setTimeout(() => n.remove(), 260); }, Math.max(ms, Math.min(9000, 2000 + text.length * 45)));
}

// ---- tiles: a picture, what it costs, how many ------------------------------------------------------------------

function tile({ pic, name, price = '', qty = '', key = '', on = false, dim = false, onclick }) {
  const b = make('button', { type: 'button', className: `tile${on ? ' on' : ''}${dim ? ' dim' : ''}`, title: name, onclick });
  b.setAttribute('aria-label', [name, price].filter(Boolean).join(', '));
  b.innerHTML = `<span class="pic">${pic}</span>${price ? `<em>${price}</em>` : ''}${qty ? `<span class="qty">${qty}</span>` : ''}${key ? `<span class="key">${key}</span>` : ''}`;
  return b;
}
const tiles = (list) => make('div', { className: 'tiles' }, ...list.map(tile));
/** What's said about the tile that's picked, and what can be done with it. */
function picked(name, words, ...acts) {
  const d = make('div', { className: 'pick', innerHTML: `<b>${iconize(name)}</b>` });
  for (const w of [words].flat().filter(Boolean)) d.append(make('span', { innerHTML: iconize(w) }));
  if (acts.length) d.append(make('div', { className: 'acts' }, ...acts));
  return d;
}

/** A slot of mine: its picture, name, number and a word about it. */
function slotAbout(w) {
  if (!w) return { pic: '', name: 'Empty', qty: '', words: '' };
  const eat = edible(w) ? (isVodka(w) ? 'Hold it and press E to drink.' : 'Hold it and press E.') : '';
  if (isGoods(w)) return { pic: iconHTML(w[1], 46), name: econ.goods[w[1]]?.name ?? w[1], qty: `×${w[2]}`, words: eat || 'Lost if you die.' };
  if (isFood(w)) return { pic: iconHTML(`food:${w[1]}`, 46), name: shop.menu[w[1]]?.name ?? w[1], qty: `×${w[2]}`, words: eat };
  if (isTool(w)) return { pic: iconHTML(`tool:${w[1]}`, 46), name: TOOL_NAMES[w[1]] ?? w[1], qty: '', words: w[1] === 'rod' ? 'Click a river or a lake to cast. Pull when the fish flashes gold.' : w[1].endsWith('key') ? 'Opens what it was cut for.' : "The foreman's. It stays on the site." };
  const g = weapons[w[0]];
  return { pic: `<img src="${gunIcon(w[0])}" alt="">`, name: g?.name ?? w[0], qty: g?.melee ? '' : g?.thrown ? `×${w[1]}` : String(w[1]), words: [w[3] ? 'Illegal: the Militsiya take it.' : '', TRADE_INFO[w[0]]?.[1] ?? (g?.melee ? 'Click to swing.' : `${g?.magazineSize} rounds. R reloads.`)] };
}

// ---- yours: beside a shop, a market, the bank or a cabinet --------------------------------------------------------

let yoursPick = null, yoursKey = '';
/** Who I'm trading with: 'shop', 'bank', 'place', 'cabinet', or null. */
function trading() {
  if (!playing) return null;
  if (!shopEl.hidden) return 'shop';
  if (!bankEl.hidden) return 'bank';
  if (econ.open?.data) return 'place';
  if (furnOpen && STORAGE.has(furnOpen[1]) && cabinetView?.[0] === furnOpen[0]) return 'cabinet';
  return null;
}
/** What whoever I'm with buys: good -> { price, sell(qty), hush (under the counter), all (only everything at once) }. */
function buyersFor(mode) {
  const out = {}, d = econ.open?.data;
  if (mode === 'place') {
    for (const r of d.kind === 'market' ? d.goods : []) if (r.sell !== null) out[r.good] = { price: r.sell, trend: r.trend, sell: (q) => trade(r.good, q, 'sell') };
    for (const f of d.kind === 'station' ? d.freight ?? [] : []) out[f.good] = { price: f.price, sell: (q) => send({ t: 'train', action: 'deliver', good: f.good, qty: q }) };
    for (const b of d.kind === 'black' ? d.black : []) out[b.good] = { price: b.price, sell: (q) => send({ t: 'train', action: 'black', good: b.good, qty: q }) };
  } else if (mode === 'shop' && !traderOpen && econ.gas && !econ.gas.closed) {
    const id = nearestShopkeeper()?.building;
    if (!id) return out;
    for (const good of ['bread', 'fuel']) {
      const g = econ.gas.goods?.find((x) => x.good === good);
      if (g?.sell) out[good] = { price: g.sell, sell: (q) => send({ t: 'trade', id, good, qty: q, side: 'sell' }) };
    }
    for (const c of econ.gas.contraband ?? []) out[c.good] = { price: c.price, hush: true, sell: (q) => send({ t: 'trade', id, good: c.good, qty: q, side: 'under' }) };
  }
  return out;
}
/** Close whatever I'm trading with (the cross on "Yours": a phone has no Esc). */
function stopTrading() {
  closeShop(); closeBank(); closePlace(); closeFurnish();
  renderYours();
}
function renderYours() {
  const mode = trading(), box = el$('yours');
  document.body.classList.toggle('trading', Boolean(mode));
  if (!mode) { if (!box.hidden) { box.hidden = true; yoursKey = ''; yoursPick = null; } return; }
  const buyers = buyersFor(mode);
  const key = JSON.stringify([mode, inv.map((w) => w?.slice(0, 4)), coins, bankBalance, econ.trunk, Object.entries(buyers).map(([g, b]) => [g, b.price]), yoursPick]);
  if (key === yoursKey || (dragging && !box.hidden)) return;
  yoursKey = key;
  box.hidden = false;
  const parts = [make('h2', { textContent: 'Yours' }, make('button', { type: 'button', className: 'shut', title: 'Close (Esc)', ariaLabel: 'Close', innerHTML: sym('close'), onclick: stopTrading })), make('div', { className: 'purse', innerHTML: symHTML(`<span>💵${money(coins)}</span><span>🏦${money(bankBalance)}</span>`) })];
  const repick = (id) => { yoursPick = yoursPick === id ? null : id; renderYours(); };
  if (mode === 'bank') {
    parts.push(make('p', { className: 'note', textContent: 'Cash you carry drops when you die. The bank keeps it.' }), button('Put it all in the bank', () => bankRequest('deposit', coins), { disabled: coins < 1, cls: 'big go' }));
  } else if (mode === 'cabinet') {
    const put = (slot) => send({ t: 'furnish', action: 'put', id: furnOpen[0], slot });
    parts.push(tiles(inv.map((w, i) => w && { ...slotAbout(w), onclick: () => put(i) }).filter(Boolean)));
    parts.push(make('p', { className: 'note', textContent: inv.some(Boolean) ? (furnOpen?.[1] === 'oven' ? 'Click your flour to put it in.' : 'Click a thing to put it in.') : 'You carry nothing.' }));
  } else {
    const goods = Object.entries(allGoods()).sort((a, b) => Boolean(buyers[b[0]]) - Boolean(buyers[a[0]]));
    const list = goods.map(([g, q]) => ({ pic: iconHTML(g, 46), name: econ.goods[g]?.name ?? g, qty: `×${q}`, price: buyers[g] ? money(buyers[g].price) + trendMark(buyers[g].trend ?? 0) : '', dim: !buyers[g], on: yoursPick === g, onclick: () => repick(g) }));
    inv.forEach((w, i) => { if (w && !isGoods(w) && !(isFood(w) && asGood(w))) list.push({ ...slotAbout(w), dim: true, on: yoursPick === i, onclick: () => repick(i) }); });
    if (list.length) parts.push(tiles(list));
    else parts.push(make('p', { className: 'note', textContent: 'You carry nothing.' }));
    const have = allGoods()[yoursPick], buyer = buyers[yoursPick];
    if (have) {
      parts.push(buyer
        ? picked(econ.goods[yoursPick]?.name ?? yoursPick, [`They pay ${money(buyer.price)} each.`, buyer.hush ? 'Under the counter. Not in front of the Militsiya.' : ''], ...(have > 1 && !buyer.hush ? [button('Sell 1', () => buyer.sell(1))] : []), button(`Sell ${have > 1 ? `all ${have}` : 'it'} for ${money(buyer.price * have)}`, () => buyer.sell(have), { cls: 'go' }))
        : picked(econ.goods[yoursPick]?.name ?? yoursPick, 'They don’t buy this.'));
    } else if (typeof yoursPick === 'number' && inv[yoursPick]) { const a = slotAbout(inv[yoursPick]); parts.push(picked(a.name, a.words)); }
    if (econ.trunk) parts.push(make('p', { className: 'note', textContent: `With what's in your ${vehicleTypes[econ.trunk[1]]?.name ?? 'car'}'s trunk.` }));
  }
  box.replaceChildren(...parts);
}

// ---- the menu: Tab ---------------------------------------------------------------------------------------------

const PAGES = { map: ['map', 'Map', 'M'], bag: ['bag', 'Bag'], homes: ['house', 'Property', 'B'], jobs: ['job', 'Jobs', 'J'], goals: ['cup', 'Achievements'], team: ['users', 'Team', 'T'], crew: ['shield', 'Goons and guards'], keys: ['keys', 'Keys'], gear: ['gear', 'Settings'] };
let sidePage = null, sideLast = 'bag', bagPick = -1, sideKey = '';
for (const [name, [icon, title, key]] of Object.entries(PAGES)) {
  const b = make('button', { type: 'button', title: key ? `${title} (${key})` : title, innerHTML: sym(icon), onclick: () => openSide(name) });
  b.dataset.page = name;
  b.setAttribute('aria-label', title);
  el$('side-tabs').append(b);
}
/** Open the menu at a page, or shut it (null). */
function openSide(name) {
  if (name && !playing) return;
  if (sidePage === 'jobs' && name !== 'jobs') closeJobs();
  if (name && !sidePage) { closePop(); firing = false; sideKey = ''; }
  sidePage = name;
  if (name) sideLast = name;
  el$('side').hidden = !name;
  document.body.classList.toggle('reading', Boolean(name));
  for (const p of Object.keys(PAGES)) el$(`page-${p}`).hidden = p !== name;
  for (const [p, id] of [['goals', 'achpanel'], ['team', 'team'], ['crew', 'crew']]) el$(id).hidden = p !== name;
  for (const b of el$('side-tabs').children) { b.classList.toggle('on', b.dataset.page === name); if (b.dataset.page === name) b.classList.remove('ping'); }
  // The big map is the small one, lent.
  const mapHome = name === 'map' ? el$('map-slot') : document.body;
  if (minimap.parentElement !== mapHome) mapHome.append(minimap);
  minimap.classList.toggle('expanded', name === 'map');
  mapTip.hidden = true;
  if (!name) return;
  el$('side-title').innerHTML = sym(PAGES[name][0]) + PAGES[name][1];
  if (name === 'jobs') openJobs();
  if (name === 'goals') renderAchPanel();
  if (name === 'team') { el$('side-btn').classList.remove('ping'); renderTeam(); }
  if (name === 'crew') { crewFiring = 0; renderCrew(); }
  sideKey = '';
  sideFrame();
}
const toggleSide = (name = sideLast) => openSide(sidePage && (sidePage === name || name === sideLast) ? null : name);
el$('side-btn').onclick = () => toggleSide(el$('side-btn').classList.contains('ping') ? 'team' : undefined);
el$('side-close').onclick = () => openSide(null);
el$('side').addEventListener('pointerdown', (e) => { if (e.target === el$('side')) openSide(null); });
el$('side').addEventListener('click', (e) => { if (e.target.closest('button')) e.target.closest('button').blur(); }); // (so Space and Enter stay the game's)

/** The pages that follow the game while they're open. */
function sideFrame() {
  if (sidePage === 'map') {
    setHTML(el$('map-clock'), (clockEl.said ?? '').replace(/, (\S)(?=\S* (in|is) )/, (_, c) => `\n${c.toUpperCase()}`)); // (the season on a row of its own, so it never wraps back and forth as the time runs down)
    const kinds = new Map();
    for (const [, , b] of mapIconsDrawn) { const s = mapSymbol(b), name = mapIconName(b).replace(/^\S+\s/, ''); if (s && !kinds.has(name)) kinds.set(name, s); }
    setHTML(el$('map-key'), [...kinds].slice(0, 18).map(([name, s]) => `<li>${sym(s)}<span>${escapeHTML(name)}</span></li>`).join(''));
  }
  if (sidePage === 'bag') {
    const key = JSON.stringify([inv.map((w) => w?.slice(0, 4)), coins, bankBalance, bagPick, selectedSlot, Boolean(me?.car), econ.trunk]);
    if (key === sideKey) return;
    sideKey = key;
    const w = inv[bagPick], parts = [make('div', { className: 'purse', innerHTML: symHTML(`<span>💵${money(coins)}</span><span>🏦${money(bankBalance)}</span>`) })];
    parts.push(tiles(inv.map((x, i) => ({ ...slotAbout(x), key: i + 1, dim: !x, on: i === bagPick, onclick: () => { bagPick = i; sideFrame(); } }))));
    if (w) {
      const a = slotAbout(w);
      parts.push(picked(a.name, a.words, button(bagPick === selectedSlot ? 'In your hand' : 'Hold it', () => selectSlot(bagPick), { disabled: bagPick === selectedSlot, cls: 'go' }), button('Drop it', () => { send({ t: 'drop', slot: bagPick }); sfx('drop'); }, { disabled: Boolean(me?.car) })));
    } else parts.push(make('p', { className: 'note', textContent: 'Pick a thing to see what it does.' }));
    parts.push(button(`Drop ${CASH_DROP} ₽ on the ground`, () => send({ t: 'drop', cash: CASH_DROP }), { disabled: coins <= 0 || Boolean(me?.car) }));
    if (econ.trunk) parts.push(make('h2', { textContent: `${vehicleTypes[econ.trunk[1]]?.name ?? 'Car'}: trunk` }), make('div', { className: 'tiles' }, ...econ.trunk[2].map((st, i) => cell(st, () => send({ t: 'trunk', id: econ.trunk[0], action: 'take', slot: i }), `Take ${slotName(st)}`))));
    el$('page-bag').replaceChildren(...parts);
  }
  if (sidePage === 'homes') {
    const homes = myLivedInTypes(), ware = [...wh.layouts.values()].filter((l) => whMine(l));
    const rooms = [...homeProps.values()].filter(([, , , r]) => r?.includes(wh.account)).map(([id]) => buildings[id - 1]);
    const key = JSON.stringify([homes, spawnAt, ware.map((l) => l.id), storedFactories, storedHomes, rooms.map((b) => b?.id)]);
    if (key === sideKey) return;
    sideKey = key;
    const where = (b) => (b && me ? `${Math.round(Math.hypot(b.x + b.w / 2 - me.x, b.y + b.h / 2 - me.y) / 10)} m away` : '');
    const row = (icon, name, words, ...acts) => make('div', { className: 'room sec' }, make('span', { innerHTML: `${sym(icon, 'in')} <b>${escapeHTML(name)}</b> <small>${escapeHTML(words)}</small>` }), ...acts);
    el$('page-homes').replaceChildren(
      ...[...homes, 'starter'].map((type) => row('house', type === 'starter' ? 'Starter home' : HOME_NAMES[type] ?? type, storedHomes.own.includes(type) ? 'put away' : '', spawnRow(type))),
      ...(spawnAt[0] !== null ? [button('Always wake up in my best home', () => send({ t: 'spawnhome', type: null }))] : []),
      ...ware.map((l) => row('store', wh.cfg.sizes[l.size]?.name ?? 'Warehouse', where(whBuilding(l)))),
      ...storedFactories.map((s) => row('store', wh.cfg.sizes[s]?.name ?? 'Warehouse', 'put away: load it at one that is for sale')),
      ...rooms.filter(Boolean).map((b) => row('door', ROOM_NAMES[b.type] ?? 'Room', `rented, ${where(b)}`)),
      make('p', { className: 'note', textContent: 'Walk up to a home or a warehouse and press B to buy, rent or run it.' }));
  }
}

// Every key, for the menu's page of them. The ones that matter come up by themselves the first few times (below).
const KEYS = {
  'On foot': [['WASD', 'Walk'], ['Shift', 'Run'], ['E', 'Use, talk to or open what you’re facing, or eat'], ['Click', 'Shoot, swing, work, throw'], ['R', 'Reload, or turn what you’re placing'], ['Scroll', 'Next thing in your hand, or turn what you’re placing'], ['F', 'Rob, pick a lock or a pocket, carry a body'], ['1 – 5', 'What’s in your hand'], ['Q', 'Drop it'], ['X', 'Hold to drop 500 ₽'], ['C', 'Torch, underground'], ['P', 'Pet a cat'], ['G', 'Bribe a checkpoint']],
  'In a car': [['WASD', 'Drive'], ['Shift', 'Drift'], ['Space', 'Vodka boost'], ['Click', 'Move a thing between the hotbar and the trunk'], ['C', 'Lights'], ['V', 'Radio, again for your own songs'], ['N', 'Next song'], ['H', 'Siren of a Militsiya car']],
  'Any time': [['Tab', 'This menu'], ['M', 'Map'], ['J', 'Jobs'], ['T', 'Team'], ['B', 'Property'], ['Enter', 'Write to everyone'], ['K', 'Hold to talk to those nearby'], ['L', 'Hold to talk to your team'], ['Right click', 'What you can do now'], ['Esc', 'Close, or this menu']],
};
el$('keys').innerHTML = Object.entries(KEYS).map(([head, list]) => `<h2>${head}</h2>${list.map(([k, words]) => `<div><kbd>${k}</kbd>${words}</div>`).join('')}`).join('');

// ---- the popup menu: what I can do right now ------------------------------------------------------------------------

function popItems(x, y) {
  const press = (code) => () => { pressKey('keydown', code); pressKey('keyup', code); };
  const out = [], w = inv[selectedSlot];
  const wx = camera.x + (x - innerWidth / 2) / viewZ, wy = camera.y + (y - innerHeight / 2) / viewZ;
  let who = null, near = 45;
  for (const [id, p] of shownNow) { const d = Math.hypot(p.x - wx, p.y - wy); if (id !== myId && info.has(id) && d < near) [who, near] = [id, d]; }
  if (who) {
    const name = info.get(who).name;
    if (!team.members.some((m) => m.player === who)) out.push(['users', `Invite ${name} to your team`, '', () => send({ t: 'team', action: 'invite', id: who })]);
    out.push(['flag', `Report ${name}`, '', () => { el$('report-open').onclick(); el$('report-who').value = String(who); }]);
  }
  if (me?.car) out.push(['door', 'Get out', 'E', press('KeyE')], ['lamp', 'Lights', 'C', press('KeyC')], ['radio', 'Radio', 'V', press('KeyV')], ['next', 'Next song', 'N', press('KeyN')], ...(me.car.type === 'police' ? [['siren', 'Siren', 'H', press('KeyH')]] : []));
  else {
    if (w && edible(w)) out.push([isVodka(w) ? 'vodka' : 'bread', isVodka(w) ? 'Drink' : 'Use it up', 'E', () => { if (!eTarget()) send({ t: 'eat' }); else tell('Step away from here first'); }]);
    if (heldGun()) out.push(['turn', 'Reload', 'R', press('KeyR')]);
    if (w) out.push(['down', `Drop the ${slotAbout(w).name.toLowerCase()}`, 'Q', press('KeyQ')]);
    if (coins > 0) out.push(['rub', `Drop ${CASH_DROP} ₽`, 'X', () => send({ t: 'drop', cash: CASH_DROP })]);
    if (under) out.push(['bulb', 'Torch', 'C', press('KeyC')]);
  }
  out.push(['bag', 'Menu', 'Tab', () => openSide(sideLast)]);
  return out;
}
function openPop(x, y) {
  const box = el$('pop');
  box.replaceChildren(...popItems(x, y).map(([icon, words, key, go], i) => {
    const b = make('button', { type: 'button', innerHTML: `${sym(icon)}<b></b>${key ? `<kbd>${key}</kbd>` : ''}`, onclick: () => { closePop(); go(); } });
    b.querySelector('b').textContent = words;
    b.setAttribute('role', 'menuitem');
    b.setAttribute('aria-label', words);
    b.style.setProperty('--k', i);
    return b;
  }));
  box.hidden = false;
  firing = false;
  box.style.left = `${Math.max(30, Math.min(x, innerWidth - 230))}px`;
  box.style.top = `${Math.max(20, Math.min(y, innerHeight - box.offsetHeight - 24))}px`;
}
function closePop() { el$('pop').hidden = true; }
el$('game').addEventListener('contextmenu', (e) => {
  if (!playing || touchMode || editing || whBuildMode() || cas || talk.id || skillOn()) return;
  e.preventDefault();
  openPop(e.clientX, e.clientY);
});
addEventListener('mousedown', (e) => { if (!el$('pop').hidden && !e.target.closest('#pop')) { closePop(); if (e.button === 0) e.stopPropagation(); } }, true); // (that click only shuts it)

// ---- key hints: the first few times a key has something to do ------------------------------------------------------

const HINT_TIMES = 4, HINT_MS = 9000;
const hinted = (() => { try { return JSON.parse(localStorage.getItem('ug-hints')) ?? {}; } catch { return {}; } })();
const hintOn = new Map(); // id -> when it came up (while it still applies)
function hintsNow() {
  const w = inv[selectedSlot], g = w && !isGoods(w) && !isFood(w) && !isTool(w) ? weapons[w[0]] : null, out = [];
  const add = (id, key, words) => out.push([id, key, words]);
  if (me.car) {
    add('drive', 'WASD', 'Drive'); add('drift', 'Shift', 'Drift');
    if ((me.car.boost ?? 0) > 0) add('boost', 'Space', 'Boost');
    add('radio', 'V', 'Radio'); add('lights', 'C', 'Lights');
    if (me.car.type === 'police') add('siren', 'H', 'Siren');
    return out;
  }
  add('walk', 'WASD', 'Walk'); add('run', 'Shift', 'Run'); add('use', 'E', 'Use and talk'); add('menu', 'Tab', 'Menu');
  if (holdingPaint()) { add('spray', 'Hold click', 'Spray'); add('colour', 'R', 'Colour'); }
  else if (holdingPoster()) add('hang', 'Click', 'Hang it on a wall');
  else if (placeableHere()) { add('place', 'Click', 'Put it down'); add('turn', 'Scroll', 'Turn it'); }
  else if (isTool(w)) add('work', 'Click', w[1] === 'rod' ? 'Cast' : 'Work');
  else if (g?.melee) add('swing', 'Click', 'Swing');
  else if (g) { add(g.thrown ? 'throw' : 'shoot', 'Click', g.thrown ? 'Throw' : 'Shoot'); if (!g.thrown) add('reload', 'R', 'Reload'); }
  if (w) add('drop', 'Q', 'Drop');
  if (robTarget()) add('rob', 'F', 'Break in or rob');
  if (nearestBody()) add('carry', 'F', 'Carry the body');
  if (nearWarehouse() || nearHome()) add('property', 'B', 'This property');
  if (collarTarget()) { add('arrest', 'Z', 'Arrest'); add('fine', 'Y', 'Fine'); }
  if (under) add('torch', 'C', 'Torch');
  if (settings.voice && voxCan && [...shownNow.keys()].some((id) => id !== myId)) add('voice', 'Hold K', 'Talk to those nearby');
  if (info.size > 1) add('write', 'Enter', 'Write to everyone');
  return out;
}
function hintFrame(now) {
  const box = el$('hint');
  if (!me || !settings.hint || touchMode || sidePage || cas || talk.id || tut) { box.hidden = true; return; }
  const all = hintsNow(), ids = new Set(all.map((h) => h[0]));
  for (const id of hintOn.keys()) if (!ids.has(id) && now - hintOn.get(id) > HINT_MS) hintOn.delete(id);
  const up = all.filter(([id]) => hintOn.has(id) && now - hintOn.get(id) < HINT_MS);
  for (const h of all) {
    if (up.length >= 4) break;
    if (hintOn.has(h[0]) || (hinted[h[0]] ?? 0) >= HINT_TIMES) continue;
    hintOn.set(h[0], now);
    hinted[h[0]] = (hinted[h[0]] ?? 0) + 1;
    try { localStorage.setItem('ug-hints', JSON.stringify(hinted)); } catch {}
    up.push(h);
  }
  box.hidden = !up.length;
  setHTML(box, up.map(([, k, words]) => `<div><span>${words}</span><kbd>${k}</kbd></div>`).join(''));
}

// ---- each frame: what's worth showing ------------------------------------------------------------------------------

const seen = { at: 0, hp: null, hpAt: 0, goal: '', goalAt: 0, turn: 0 };
/** Just come in: everything shows for a moment. */
function hudWake() { const now = performance.now(); Object.assign(seen, { hpAt: now, goalAt: now, turn: now }); el$('vitals').hidden = coinsEl.hidden = false; }
// What came in and what went out, while the pointer is on my money (a tap, on a phone). The server keeps the book: src/game/ledger.js.
const BOOK = {
  jobs: 'Delivery jobs', trade: 'Buying and selling', factory: 'Warehouses, machines', shopping: 'Shops', tax: 'Property tax', sites: 'Farms and mines', cars: 'Cars and fuel', crew: 'Hired men',
  casino: 'Casino', home: 'Homes', rent: 'Rent', fees: 'Laundry', found: 'Picked up', robbery: 'Robbery', fines: 'Fines and bribes', died: 'Lost when you died', lost: 'Dropped',
};
let bookTimer = 0;
function askBook() { send({ t: 'ledger' }); }
function openBook() { if (bookTimer || !playing) return; askBook(); bookTimer = setInterval(askBook, 1000); }
function closeBook() { clearInterval(bookTimer); bookTimer = 0; el$('book').hidden = true; }
el$('coins').onmouseenter = () => { if (!touchMode) openBook(); };
el$('coins').onmouseleave = () => { if (!touchMode) closeBook(); };
el$('coins').onclick = () => { if (touchMode) bookTimer ? closeBook() : openBook(); };
function showBook({ in: got, out: spent, hourly }) {
  if (!bookTimer) return;
  const sum = (rows) => rows.reduce((n, [, v]) => n + v, 0), left = sum(got) - sum(spent);
  const part = (title, rows, sign) => `<h3><span>${title}</span><b>${sign}${money(sum(rows))}</b></h3>${rows.length ? `<ul>${rows.map(([k, v]) => `<li><span>${k === 'tax' && sign === '+' ? 'Taxes, paid to you' : BOOK[k] ?? k}</span><b>${money(v)}</b></li>`).join('')}</ul>` : '<p>Nothing yet</p>'}`;
  setHTML(el$('book'), `${part('Came in', got, '+')}${part('Went out', spent, '−')}<div class="sum ${left < 0 ? 'bad' : ''}"><span>${left < 0 ? 'Loss' : 'Profit'} since you came in</span><b>${money(Math.abs(left))}</b></div>${hourly.length ? `<p>Every hour from here on: ${hourly.map(([k, v]) => `${k === 'tax' ? 'tax' : 'wages'} ${money(v)}`).join(', ')}</p>` : ''}`);
  el$('book').hidden = false;
}
// At a counter: a word with whoever's behind it.
function askFrame() {
  const btn = el$('ask'), mode = trading(), who = mode && mode !== 'cabinet' ? counterPerson() : null;
  btn.hidden = !who;
  if (!who) return;
  const r = (mode === 'shop' ? shopEl : mode === 'bank' ? bankEl : placeEl).getBoundingClientRect();
  btn.style.left = `${r.right - btn.offsetWidth}px`; btn.style.top = `${r.top}px`;
  btn.onclick = () => { btn.blur(); talkTo(who); };
}
function hudFrame(now) {
  if (now - seen.at < 80) return;
  seen.at = now;
  renderYours();
  askFrame();
  document.body.classList.toggle('gaming', !casinoEl.hidden);
  if (sidePage) sideFrame();
  const mode = document.body.classList.contains('trading');
  if (me) {
    const hp = Math.max(0, Math.round(me.hp)), max = me.maxHp || 100;
    if (hp !== seen.hp) { if (seen.hp !== null && hp < seen.hp) seen.hpAt = now; seen.hp = hp; }
    const box = el$('hp');
    box.classList.toggle('off', !(hp < max * 0.995 || now - seen.hpAt < 5000));
    box.classList.toggle('low', hp > 0 && hp < max * 0.3);
    box.querySelector('span i').style.width = `${Math.min(100, (100 * hp) / max)}%`;
    if (box.lastElementChild.textContent !== String(hp)) box.lastElementChild.textContent = hp;
  }
  // The car I'm in, whether I'm driving or beside the driver. (How much of it is left: a KAMAZ takes more than a Lada.)
  const car = me?.car && snapshots.at(-1)?.vehicles.get(me.car.id), carBox = el$('carhp');
  const beast = mounted ? pet : null; // (or what I'm riding, in the deep worlds)
  carBox.hidden = !car && !beast;
  if (carBox.dataset.of !== (beast ? 'paw' : 'car')) { carBox.dataset.of = beast ? 'paw' : 'car'; carBox.querySelector('.sym, i').outerHTML = `<i data-sym="${carBox.dataset.of}">${sym(carBox.dataset.of)}</i>`; }
  if (car || beast) {
    const left = Math.min(100, Math.max(0, Math.ceil(beast ? (100 * beast.hp) / beast.of : (100 * car.health) / (vehicleTypes[car.type]?.health || 100))));
    carBox.classList.toggle('low', left < 30);
    carBox.querySelector('span i').style.width = `${left}%`;
    if (carBox.lastElementChild.textContent !== `${left}%`) carBox.lastElementChild.textContent = `${left}%`;
  }
  setHTML(coinsEl, `<span>💵${money(coins)}</span><span>🏦${money(bankBalance)}</span>`);
  // The next thing to learn: for a moment, when it's new.
  const goal = nextAchEl.said ?? '';
  if (goal !== seen.goal) { seen.goal = goal; seen.goalAt = now; }
  nextAchEl.classList.toggle('off', now - seen.goalAt > 9000 || mode || Boolean(sidePage));
  clockEl.classList.toggle('brief', now - seen.turn > 8000);
  el$('side-tabs').querySelector('[data-page="crew"]').hidden = !crew?.[0]?.length;
  el$('side-tabs').querySelector('[data-page="goals"]').hidden = !settings.achievements || !achList.length;
  hintFrame(now);
}
/** Back to the main menu: nothing of the game's left up. */
function hudAway() {
  openSide(null); closePop(); closeBook();
  for (const id of ['ask', 'yours', 'hint', 'vitals', 'coins']) el$(id).hidden = true;
  document.body.classList.remove('trading');
  Object.assign(seen, { hp: null, goal: '' });
  el$('trunk').hidden = true; lastTrunkKey = '';
  yoursKey = '';
  hintOn.clear();
}
