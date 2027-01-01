// Building in my own warehouse: the bar of things to place, and the small popup of whatever's clicked on the floor.
// (The rest of the warehouse is in index.html, whose variables these functions read when they run.)

const TABS = [['make', 'factory', 'Machines'], ['belts', 'right', 'Belts'], ['store', 'crate', 'Storage'], ['illegal', 'mask', 'Illegal']];
const BUILD_WORDS = {
  belt: 'Carries goods forward. Hold the click and drag to lay a whole run.',
  turnL: 'A belt that turns left.',
  turnR: 'A belt that turns right.',
  merger: 'Takes goods from behind and both sides, and sends them out of the front.',
  splitter: 'Deals goods out left, forward and right in turn.',
  filter: 'Its chosen good goes left and right. Everything else goes straight on.',
  invfilter: 'Its chosen good goes straight on. Everything else goes left and right.',
  unloader: 'Pulls one good out of the pallet, container or machine behind it, and leaves the rest.',
  container: 'Holds goods. Belts feed it from any side, belts leading away empty it.',
  carbuilder: 'Builds a real car to drive or sell.',
  scrapper: 'Takes apart the car parked on it. Keep off it while it runs.',
};
const buildEl = el$('build');
let buildTab = 'make', buildKey = '', whSellAt = 0;
const pieceDef = (kind) => wh.cfg.machines[kind] ?? wh.cfg.belts[kind];
const goodName = (g) => econ.goods[g]?.name ?? g;
/** How many tiles `kind` covers facing `dir`: [w, h] (as tilesOf() on the server). */
function whTiles(kind, dir) {
  const m = wh.cfg.machines[kind];
  if (!m) return [1, 1];
  const w = m.w ?? 2, h = m.h ?? 2;
  return dir % 2 ? [h, w] : [w, h];
}
const buildPic = (kind) => iconHTML(`${wh.cfg.machines[kind] ? 'm' : 'b'}:${kind}`, 46);
/** What's sold under a tab in a warehouse of this size. */
function buildList(tab, size) {
  if (tab === 'belts' || tab === 'store') return Object.keys(wh.cfg.belts).filter((k) => (k === 'container') === (tab === 'store'));
  return Object.entries(wh.cfg.machines).filter(([, m]) => Boolean(m.illegal) === (tab === 'illegal') && (!size.illegalOnly || m.illegal || m.inShack)).map(([k]) => k);
}
/** The pictures of a recipe, what goes in and what comes out. */
function recipePics(r) {
  const side = (bag) => Object.entries(bag).map(([g, q]) => `${q > 1 ? `<b>${q}</b>` : ''}${iconHTML(g, 24)}`).join('');
  return `<span class="recipe">${side(r.in)}${sym('right')}${r.vehicle ? iconHTML(`car:${r.vehicle}`, 34) : side(r.out)}</span>`;
}
const iconButton = (icon, title, onclick, cls = '') => { const b = make('button', { type: 'button', className: `icon ${cls}`, title, innerHTML: sym(icon), onclick }); b.setAttribute('aria-label', title); return b; };

/** Everything about the warehouse whose panel is open. */
function renderWarehouse() {
  const l = wh.layouts.get(wh.open);
  if (!l) return closeWarehouse();
  if (dragging) return;
  const mine = whMine(l);
  buildEl.hidden = !mine;
  document.body.classList.toggle('building', mine);
  whEl.classList.toggle('near', mine);
  if (mine) { renderBuildBar(l); renderPiece(l); } else renderNotMine(l);
}

/** For sale, or somebody else's. */
function renderNotMine(l) {
  const size = wh.cfg.sizes[l.size] ?? {}, saved = storedFactories.includes(l.size);
  const key = JSON.stringify([l.id, l.owner, saved, bankBalance >= size.price]);
  if (key === whKey && whEl.childElementCount) return;
  whKey = key;
  whEl.hidden = false;
  whEl.style.cssText = '';
  const parts = [make('h2', { innerHTML: `${sym('store')} ${escapeHTML(size.name ?? 'Warehouse')}` })];
  if (!l.owner) {
    parts.push(make('div', { className: 'pick', innerHTML: `<b>${money(size.price)}</b><span>From your bank, then ${money(size.taxPerHour)} property tax an hour.</span><span>${l.cols} by ${l.rows} tiles of floor.</span>` }),
      make('p', { className: 'note', textContent: size.illegalOnly ? 'Out here the Militsiya look far less often. Only illegal machines and the car scrapper fit in a shack.' : 'Your own factory: put machines and belts on the floor. Goods go in on one pallet and come out on the other.' }));
    if (saved) parts.push(make('p', { className: 'note', textContent: 'You have a saved one of this size. Bring it in here free, with everything in it.' }), button('📦 Bring in my saved factory', () => whSend('bring'), { cls: 'big go' }));
    parts.push(button(`Buy for ${money(size.price)}`, () => whSend('buy'), { disabled: bankBalance < size.price, cls: saved ? 'big' : 'big go' }));
  } else {
    parts.push(make('p', { className: 'note', textContent: `${l.owner} owns this. Pick the lock of a door (F), and you can take what's on the pallet of finished goods. If anyone sees you, the Militsiya come.` }),
      button('🫳 Take the finished goods', () => whSend('take'), { cls: 'big go' }));
  }
  whEl.replaceChildren(...parts);
}

/** The bar over the hotbar: tabs, tiles, and what the picked one does. */
function renderBuildBar(l) {
  const size = wh.cfg.sizes[l.size] ?? {}, live = wh.live.get(l.id), inside = insideWarehouse(l);
  const tabs = TABS.filter(([t]) => buildList(t, size).length);
  if (!tabs.some(([t]) => t === buildTab)) buildTab = tabs[0][0];
  const held = (kind) => { const d = l.pieces.find((p) => p.kind === kind); return Math.floor(Object.values(live?.machines.get(d?.id)?.[2] ?? {}).reduce((a, b) => a + b, 0)); };
  const selling = performance.now() < whSellAt;
  const key = JSON.stringify([l.version, buildTab, wh.tool, inside, live?.unpaid, live?.heat, held('dockIn'), held('dockOut'), wh.selected, selling, buildList(buildTab, size).map((k) => bankBalance >= pieceDef(k).price)]);
  if (key === buildKey) return;
  buildKey = key;
  const pick = (kind) => { wh.tool = wh.tool === kind ? 'select' : kind; wh.selected = null; renderWarehouse(); };
  const head = make('header', {},
    make('span', { className: 'tabs' }, ...tabs.map(([t, icon, name]) => make('button', { type: 'button', className: t === buildTab ? 'on' : '', innerHTML: `${sym(icon)}<span>${name}</span>`, onclick: () => { buildTab = t; wh.tool = 'select'; renderWarehouse(); } }))),
    make('span', { className: 'facts', innerHTML: `${live?.unpaid ? `<b class="bad">${sym('warn')} Tax unpaid: all stopped</b>` : `<span title="Property tax an hour, from your bank">${sym('bank')} ${money(size.taxPerHour)}/h</span>`}${live?.heat ? `<span class="${live.heat > 60 ? 'bad' : ''}" title="How much the Militsiya have noticed: at 100% they raid it">${sym('siren')} ${live.heat}%</span>` : ''}` }),
    make('button', { type: 'button', className: selling ? 'sell sure' : 'sell', title: `Sell it all: ${Math.round(wh.cfg.sellBack * 100)}% back`, innerHTML: `${sym('rub')}<span>${selling ? 'Sure? Sell all of it' : 'Sell'}</span>`, onclick: () => { if (selling) { whSellAt = 0; whSend('sell'); } else { whSellAt = performance.now() + 4000; renderWarehouse(); } } }),
    iconButton('close', 'Close (B)', closeWarehouse, 'shut'));
  const list = buildList(buildTab, size).map((k) => { const d = pieceDef(k); return { pic: buildPic(k), name: d.name, price: money(d.price), on: wh.tool === k, dim: !inside || bankBalance < d.price, onclick: () => pick(k) }; });
  if (buildTab === 'store') {
    for (const [kind, name] of [['dockIn', 'Goods in'], ['dockOut', 'Finished goods']]) {
      const d = l.pieces.find((p) => p.kind === kind);
      list.push({ pic: iconHTML(`b:${kind}`, 46), name, price: kind === 'dockIn' ? 'In' : 'Out', qty: held(kind) || '', on: d && wh.selected === d.id, onclick: () => { wh.tool = 'select'; wh.selected = wh.selected === d.id ? null : d.id; renderWarehouse(); } });
    }
  }
  const d = wh.tool !== 'select' && pieceDef(wh.tool), words = make('p', { className: 'about' });
  if (!inside) words.textContent = 'Walk inside to build.';
  else if (d) {
    words.innerHTML = `<b>${escapeHTML(d.name)}</b> ${BUILD_WORDS[wh.tool] ?? ''} ${(d.recipes ?? []).filter((r) => !whRecipe(r)?.vehicle).map((r) => recipePics(whRecipe(r))).join(' ')}${d.w ? ` <span>${d.w} by ${d.h} tiles.</span>` : ''}
      <span class="how">${touchMode ? '' : '<kbd>R</kbd> or scrolling turns it, <kbd>right-click</kbd> takes one away for a full refund.'}</span>`;
    if (touchMode) words.append(iconButton('turn', 'Turn it', () => { wh.dir = (wh.dir + 1) % 4; }));
  } else words.textContent = l.pieces.length > 2 ? 'Pick something to place, or click a machine on the floor to set it up.' : 'Pick something to place. Goods start at the pallet marked IN and end at OUT.';
  buildEl.replaceChildren(words, head, tiles(list));
}

/** The popup of the piece that's clicked. */
function renderPiece(l) {
  const sel = wh.selected && l.pieces.find((p) => p.id === wh.selected);
  if (!sel) { whEl.hidden = true; whKey = ''; return; }
  const m = wh.live.get(l.id)?.machines.get(sel.id), at = { x: sel.x, y: sel.y };
  const progress = Math.round((m?.[1] ?? 0) * 100), car = sel.kind === 'scrapper' && carOn(l, sel);
  const bar = whEl.querySelector('.run i');
  if (bar) bar.style.width = `${progress}%`;
  const key = JSON.stringify([l.version, sel, m?.[2], m?.[3], progress > 0, progress >= 100, inv.map((w) => w?.slice(0, 3)), econ.trunk, car && [car.id, car.type], wh.sure === sel.id]);
  if (key === whKey && !whEl.hidden) return;
  whKey = key;
  const def = pieceDef(sel.kind), machine = wh.cfg.machines[sel.kind];
  const store = isStore(sel), fixed = sel.kind.startsWith('dock');
  const head = make('h3', { innerHTML: `${iconHTML(fixed || !machine ? `b:${sel.kind}` : `m:${sel.kind}`, 30)}<span>${{ dockIn: 'Goods in', dockOut: 'Finished goods' }[sel.kind] ?? escapeHTML(def?.name ?? '')}</span>` });
  if (!fixed) head.append(...(sel.kind === 'container' ? [] : [iconButton('turn', 'Turn it (R)', () => whSend('rotate', at))]), iconButton('bin', 'Take it away: full refund', () => { whSend('remove', at); wh.selected = null; }));
  head.append(iconButton('close', 'Close', () => { wh.selected = null; renderWarehouse(); }));
  const parts = [head], note = (textContent) => parts.push(make('p', { className: 'note', textContent }));
  if (sel.kind === 'scrapper') scrapperParts(parts, note, car, m, progress, sel, at);
  else if (machine) machineParts(parts, note, machine, sel, m, progress, at);
  else if (store) storeParts(parts, note, sel, m, at);
  else if (['filter', 'invfilter', 'unloader'].includes(sel.kind)) {
    note(BUILD_WORDS[sel.kind]);
    const box = tiles(Object.keys(econ.goods).map((g) => ({ pic: iconHTML(g, 30), name: goodName(g), on: g === sel.filter, onclick: () => whSend('configure', { ...at, value: g }) })));
    box.classList.add('small');
    parts.push(box);
  } else note(BUILD_WORDS[sel.kind] ?? '');
  whEl.replaceChildren(...parts);
  whEl.hidden = false;
  placePiecePopup();
}

/** What's in a slot of a machine: click to take it back, or drag it to the hotbar. */
function slotTile(good, have, need, which, sel, at) {
  const t = tile({ pic: iconHTML(good, 34), name: `${goodName(good)}${have ? ': click to take' : ''}`, qty: need ? `${have}/${need}` : have || '', dim: !have, onclick: () => have && whSend('mtake', { ...at, dock: which }) });
  if (need) t.classList.toggle('short', have < need);
  dragSource(t, `m${which}:${sel.id}`);
  return t;
}
const runBar = (progress, words) => make('div', { className: 'run' }, make('i', { style: `width:${progress}%` }), make('span', { textContent: words }));

function machineParts(parts, note, machine, sel, m, progress, at) {
  const r = whRecipe(sel.recipe), has = (g) => Math.floor(m?.[2]?.[g] ?? 0);
  if (machine.recipes.length > 1) {
    const pick = tiles(machine.recipes.map((k) => {
      const x = whRecipe(k), g = Object.keys(x.out)[0];
      return { pic: x.vehicle ? iconHTML(`car:${x.vehicle}`, 60) : iconHTML(g, 34), name: x.vehicle ? vehicleTypes[x.vehicle]?.name : `${goodName(g)}, from ${Object.entries(x.in).map(([i, q]) => `${q} ${goodName(i)}`).join(' and ')}`, price: x.vehicle ? vehicleTypes[x.vehicle]?.name.split(' ')[0] : k === 'foundry:1' ? 'Scrap' : '', on: k === sel.recipe,
        onclick: () => { if (k !== sel.recipe) whSend('configure', { ...at, value: k }); } };
    }));
    pick.classList.add(r?.vehicle ? 'cars' : 'small');
    parts.push(pick);
  }
  if (!r) return;
  const flow = make('div', { className: 'flow' }, make('div', { className: 'tiles small' }, ...Object.entries(r.in).map(([g, q]) => slotTile(g, has(g), q, 'in', sel, at))), make('span', { className: 'to', innerHTML: sym('right') }));
  if (r.vehicle) flow.append(make('div', { className: 'tiles small cars' }, tile({ pic: iconHTML(`car:${r.vehicle}`, 60), name: vehicleTypes[r.vehicle]?.name })));
  else flow.append(make('div', { className: 'tiles small' }, ...[...new Set([...Object.keys(r.out), ...Object.keys(m?.[3] ?? {})])].map((g) => slotTile(g, Math.floor(m?.[3]?.[g] ?? 0), 0, 'out', sel, at))));
  dropTarget(flow, (from, i) => from === 'hot' && whSend('mload', { ...at, slot: i }));
  const missing = Object.entries(r.in).filter(([g, q]) => has(g) < q);
  parts.push(flow, runBar(progress, progress >= 100 && r.vehicle ? 'Done: move the car that is in the way' : progress > 0 ? 'Working' : missing.length ? `Needs ${missing.map(([g, q]) => `${q - has(g)} ${goodName(g).toLowerCase()}`).join(', ')}` : 'Ready'));
  // What I carry that goes in it.
  const fits = inv.map((w, i) => [asGood(w), w, i]).filter(([g]) => g && r.in[g]);
  if (fits.length) parts.push(make('h4', { textContent: 'Put in' }), Object.assign(tiles(fits.map(([g, w, i]) => ({ pic: iconHTML(g, 34), name: `Put in your ${goodName(g).toLowerCase()}`, qty: `×${w[2]}`, onclick: () => whSend('mload', { ...at, slot: i }) }))), { className: 'tiles small' }));
  if (r.vehicle) note(`Takes ${r.sec < 120 ? `${r.sec} seconds` : `${r.sec / 60} minutes`}. The car stands here when it's done, yours for good. Belts can bring everything in from behind.`);
}

/** The car standing on a scrapper, if there is one. */
function carOn(l, sel) {
  const x = l.origin.x + sel.x * WH_TILE, y = l.origin.y + sel.y * WH_TILE;
  for (const [id, v] of snapshots.at(-1)?.vehicles ?? []) if (!v.driver && v.x > x && v.x < x + sel.w * WH_TILE && v.y > y && v.y < y + sel.h * WH_TILE) return { id, ...v };
  return null;
}
function scrapperParts(parts, note, car, m, progress, sel, at) {
  const out = Object.entries(m?.[3] ?? {}).filter(([, q]) => q >= 1);
  if (progress > 0) parts.push(runBar(progress, 'Taking it apart'));
  else if (car) {
    const mine = car.owner && car.owner === wh.account, sure = wh.sure === sel.id;
    parts.push(picked(vehicleTypes[car.type]?.name ?? 'A car', mine ? 'This one is yours. It will be gone for good.' : car.owner || car.type === 'police' ? 'Stolen: it gives stolen parts. Do not let the Militsiya find them.' : 'No name on it: scrap, glass and a few parts. (A delivery truck counts as stolen.)',
      button(sure ? 'Sure? Take my car apart' : 'Take it apart', () => { if (mine && !sure) { wh.sure = sel.id; return renderWarehouse(); } wh.sure = null; whSend('scrap', at); }, { cls: 'go', disabled: out.length > 0 })));
  } else note('Park a car on it, get out and click here again. Your own and abandoned cars give scrap, glass and parts. Stolen cars give stolen parts.');
  if (out.length) parts.push(make('h4', { textContent: 'Take' }), make('div', { className: 'tiles small' }, ...out.map(([g, q]) => slotTile(g, Math.floor(q), 0, 'out', sel, at))));
}

function storeParts(parts, note, sel, m, at) {
  const on = Object.entries(m?.[2] ?? {}).filter(([, q]) => q >= 1), small = (list) => Object.assign(tiles(list), { className: 'tiles small' });
  if (on.length) parts.push(make('h4', { textContent: 'Take' }), small(on.map(([g, q]) => ({ pic: iconHTML(g, 34), name: `Take the ${goodName(g).toLowerCase()} (shift: one)`, qty: `×${Math.floor(q)}`, onclick: (e) => whSend('ptake', { ...at, good: g, qty: e?.shiftKey ? 1 : Math.floor(q) }) }))));
  else note('Empty.');
  const mine = tally([...Object.entries(hotbarGoods()), ...Object.entries(trunkGoods()), ...inv.filter((w) => w?.[0] === 'food' && shop.menu[w[1]]?.good).map((w) => [shop.menu[w[1]].good, w[2]])]); // (a shop's energy drink is an energy drink)
  if (Object.keys(mine).length) parts.push(make('h4', { textContent: 'Put on' }), small(Object.entries(mine).map(([g, q]) => ({ pic: iconHTML(g, 34), name: `Put on your ${goodName(g).toLowerCase()} (shift: one)`, qty: `×${q}`, onclick: (e) => whSend('pput', { ...at, good: g, qty: e?.shiftKey ? 1 : q }) }))));
  const acts = [];
  if (sel.kind === 'dockIn') acts.push(button('Put on all I carry', () => whSend('load'), { cls: 'go', disabled: !Object.keys(mine).length }));
  if (sel.kind !== 'container') acts.push(button('Take it all', () => whSend('take', { dock: sel.kind === 'dockIn' ? 'in' : 'out' }), { cls: sel.kind === 'dockOut' ? 'go' : '', disabled: !on.length }));
  if (acts.length) parts.push(make('div', { className: 'acts' }, ...acts));
  if (sel.kind !== 'container') note('A car or truck by the loading doors counts too.');
}

/** Beside the piece it's about, wherever I walk (every frame). */
function placePiecePopup() {
  const l = !whEl.hidden && whEl.classList.contains('near') && wh.layouts.get(wh.open), sel = l && l.pieces.find((p) => p.id === wh.selected);
  if (!sel) return;
  const X = (x) => (l.origin.x + x * WH_TILE - camera.x) * viewZ + innerWidth / 2, Y = (y) => (l.origin.y + y * WH_TILE - camera.y) * viewZ + innerHeight / 2;
  const w = whEl.offsetWidth, h = whEl.offsetHeight, floor = buildEl.offsetTop - 8, right = X(sel.x + sel.w) + 14, left = X(sel.x) - 14 - w;
  const x = right + w < innerWidth - 8 ? right : left > 8 ? left : Math.max(8, innerWidth - w - 8);
  whEl.style.left = `${Math.round(x)}px`;
  whEl.style.top = `${Math.round(Math.max(8, Math.min(floor - h, Y(sel.y))))}px`;
}
