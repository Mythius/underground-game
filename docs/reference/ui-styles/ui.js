// Four ways the game's screens could look. Everything here is a mock-up: the numbers are made up.
const I = { // drawn symbols, on a 24 x 24 grid
  play: 'M7 4 L20 12 L7 20 Z', user: 'M12 3a4.6 4.6 0 1 0 .01 0Z M3.5 21c0-5 3.6-8 8.5-8s8.5 3 8.5 8Z', users: 'M8.5 4a3.8 3.8 0 1 0 .01 0Z M1.5 20c0-4.4 3-7 7-7s7 2.6 7 7Z M16.6 5.2a3.2 3.2 0 1 1-.6 6.3c1.300-2 1.400-4.300.6-6.300Z M17 13.400c3.300.3 5.500 2.700 5.500 6.600h-5c0-2.600-.5-4.600-1.700-6.400Z',
  gear: 'M10.300 2h3.400l.5 2.700 2 .9 2.300-1.600 2.400 2.400-1.600 2.300.9 2 2.700.5v3.400l-2.700.5-.9 2 1.600 2.300-2.400 2.400-2.300-1.600-2 .9-.5 2.700h-3.400l-.5-2.700-2-.9-2.300 1.600-2.400-2.400 1.600-2.300-.9-2L1.100 13.600v-3.400l2.700-.5.9-2L3.100 5.400 5.500 3l2.300 1.600 2-.9Z M12 8.300a3.700 3.700 0 1 0 .01 0Z', film: 'M2 4h20v16H2Z M4 6v2.500h2V6Z M4 10.800v2.500h2v-2.500Z M4 15.500V18h2v-2.500Z M18 6v2.500h2V6Z M18 10.800v2.500h2v-2.500Z M18 15.500V18h2v-2.500Z M8 6v12h8V6Z',
  heart: 'M12 21C4 15 2 11.500 2 8a5 5 0 0 1 10-1.800A5 5 0 0 1 22 8c0 3.500-2 7-10 13Z', rub: 'M7 3h7.500a5.200 5.200 0 0 1 0 10.400H10V16h5v2.300h-5V21H7v-2.700H4.500V16H7v-2.600H4.500V11H7Z M10 5.600V11h4.200a2.700 2.700 0 0 0 0-5.400Z', bank: 'M12 2 22 7.500V9.500H2V7.500Z M4 11h3v7H4Z M10.500 11h3v7h-3Z M17 11h3v7h-3Z M2 19.500h20V22H2Z', star: 'M12 1.800l3 6.900 7.500.7-5.700 4.900 1.700 7.300L12 17.700l-6.500 3.900 1.700-7.300L1.500 9.400 9 8.700Z',
  map: 'M2 5l6-2.500 8 3L22 3v16l-6 2.500-8-3L2 21Z M8.700 5v11.700l6.600 2.500V7.500Z', bag: 'M8 7V5.500a4 4 0 0 1 8 0V7h3.500L21 21.500H3L4.500 7Z M10 7h4V5.500a2 2 0 0 0-4 0Z', house: 'M12 2 23 11.500h-3V22h-6v-7h-4v7H4V11.500H1Z', car: 'M5 6h14l2.300 6H22v7h-2.500v2H16v-2H8v2H4.500v-2H2v-7h.7Z M6.500 8 5.200 12h13.600l-1.300-4Z M5.700 14a1.500 1.500 0 1 0 .01 0Z M18.300 14a1.500 1.500 0 1 0 .01 0Z', job: 'M8.500 6V3h7v3H22v14H2V6Z M10.500 6h3V5h-3Z M2 12h8v2h4v-2h8v1.300h-6V16H8v-2.700H2Z', cup: 'M6 2h12v3h4c0 5-1.800 7.500-5 8a6 6 0 0 1-3.500 3v2.500H17V22H7v-3.500h3.500V16A6 6 0 0 1 7 13C3.800 12.500 2 10 2 5h4Z M4.200 7c.3 2 1 3.200 2.300 3.700L6 7Z M19.800 7c-.3 2-1 3.200-2.300 3.700L18 7Z',
  gun: 'M2 6h19.500v5H13l-1 3H8.500L7 20H2.500L5 11H2Z', knife: 'M21.500 2.500C15 5 9.500 9.500 8 13.500l2.800 2.800C16 14 20 9 21.500 2.500Z M7 14.500 9.700 17.200 5 22 2 19Z', bomb: 'M10 3h4v3l4 1v2l-2-.4a7.500 7.500 0 1 1-6-1.100Z M7.500 13h9v1.500h-9Z', bread: 'M4.500 5h15a3.500 3.500 0 0 1 1.500 6.500V20H3v-8.500A3.500 3.500 0 0 1 4.500 5Z M8 9l2 3h1.700l-2-3Z M13 9l2 3h1.700l-2-3Z', vodka: 'M10 1.500h4V7l2 3.500V22H8V10.500L10 7Z M9.500 13v5h5v-5Z', fuel: 'M4 4h9l3-2 2 2-1.500 1.500L19 8v14H4Z M7.500 9l8 9h-2.700l-8-9Z M15.500 9h-2.700l-8 9h2.700Z', key: 'M8 6a6 6 0 1 0 5.500 8.300H16V17h3v-2.700h3v-3.600h-8.500A6 6 0 0 0 8 6Z M8 10.300a2 2 0 1 1-.01 0Z', cart: 'M1 3h4l1 3h16l-2.500 9.500H8L8.500 17H20v2H7L4 5H1Z M9 20a1.700 1.700 0 1 0 .01 0Z M17.500 20a1.700 1.700 0 1 0 .01 0Z',
  wheel: 'M12 2a10 10 0 1 0 .01 0Z M12 4.600a7.400 7.400 0 0 1 7 5H5a7.400 7.400 0 0 1 7-5Z M4.600 12.500 9 13.500l1.500 5.700a7.400 7.400 0 0 1-5.900-6.700Z M19.400 12.500 15 13.500l-1.500 5.700a7.400 7.400 0 0 0 5.900-6.700Z', trunk: 'M3 9l9-5 9 5v11H3Z M6 11v6.500h12V11Z M8 12.500h8V14H8Z', lamp: 'M11 5a7 7 0 0 0 0 14Z M13.500 6h8v2h-8Z M13.500 11h8v2h-8Z M13.500 16h8v2h-8Z', radio: 'M17 2.500 9 6H22v14H2V6h3l11.500-5Z M7.500 9.500a3.500 3.500 0 1 0 .01 0Z M13 9.500h6.500V12H13Z M13 14.500h2V17h-2Z M17 14.500h2V17h-2Z', paint: 'M3 3h14v3h4v7h-8v2h1v7H9v-7h1v-4h8.500V8.500H17V10H3Z', door: 'M5 2h14v20H5Z M15 11a1.300 1.300 0 1 0 .01 0Z', no: 'M4.500 2 12 9.500 19.500 2 22 4.500 14.500 12 22 19.500 19.500 22 12 14.500 4.500 22 2 19.500 9.500 12 2 4.500Z', yes: 'M8.500 20.500 1.500 13.500 4 11l4.500 4.500L20 4l2.500 2.500Z', sound: 'M3 9h4l6-6v18l-6-6H3Z M15.500 8a5.500 5.500 0 0 1 0 8Z M15.500 3.500a9 9 0 0 1 0 17v-2a7 7 0 0 0 0-13Z', gift: 'M3 8h18v4H3Z M4.500 13.500h6.500V22H4.500Z M13 13.500h6.500V22H13Z M12 7C6 7 6 1.500 9 2c1.800.3 3 5 3 5s1.200-4.700 3-5c3-.5 3 5-3 5Z', eye: 'M12 5c5 0 8.500 4 10.500 7-2 3-5.500 7-10.500 7S3.500 15 1.500 12C3.500 9 7 5 12 5Z M12 8a4 4 0 1 0 .01 0Z',
};
const ic = (n, s = 30, c = '') => `<svg class="ic ${c}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="${I[n]}"/></svg>`;
const MENU = [['play', 'Continue'], ['user', 'New character'], ['gear', 'Settings'], ['film', 'Credits'], ['sound', 'Sound']];
const PAGES = { map: 'Map', bag: 'Inventory', house: 'Property', car: 'Cars', job: 'Jobs', cup: 'Achievements', users: 'Team', gear: 'Settings' };
const BAR = [['knife', ''], ['gun', '12'], ['bomb', '2'], ['bread', '3'], ['vodka', '1']];
const TILES = {
  bag: [['knife', 'Knife', ''], ['gun', 'Pistol', '12'], ['bomb', 'Grenade', '2'], ['bread', 'Bread', '3'], ['vodka', 'Vodka', '1'], ['fuel', 'Petrol', '20 l'], ['key', 'Bunker key', ''], ['paint', 'Spray can', '80%']],
  house: [['house', 'Flat 14', 'home'], ['trunk', 'Warehouse', '3 machines'], ['bread', 'Bakery', '+240 ₽'], ['fuel', 'Petrol station', '+410 ₽']], car: [['car', 'Lada 2107', '70%'], ['car', 'Mercedes 600', '100%'], ['key', 'Garage', '2 of 3']],
  job: [['trunk', 'Deliver crates', '180 ₽'], ['bread', 'Bread run', '90 ₽'], ['car', 'Night taxi', '240 ₽'], ['gift', 'Parcel', '320 ₽']], cup: [['house', 'First home', 'done'], ['rub', '10,000 ₽', 'done'], ['bomb', 'Loud night', '2 of 5'], ['star', 'Five stars', ''], ['users', 'Gang of four', ''], ['cup', 'Oligarch', '']],
  users: [['user', 'Anya', 'leader'], ['user', 'Boris', '1.2 km'], ['user', 'Katya', 'jail']], gear: [['sound', 'Sound', '80%'], ['eye', 'Screen shake', 'on'], ['film', 'Graphics', 'high'], ['key', 'Keys', '']],
};
const GOODS = [['bread', 'Bread', 12], ['vodka', 'Vodka', 45], ['fuel', 'Petrol can', 60], ['knife', 'Knife', 80], ['paint', 'Spray can', 30], ['radio', 'Radio', 150], ['bag', 'Backpack', 220], ['key', 'Lockpick', 95], ['gift', 'Present', 40]];
const CARMENU = [['wheel', 'Drive'], ['trunk', 'Trunk'], ['lamp', 'Lights'], ['radio', 'Radio'], ['fuel', 'Fill up'], ['key', 'Lock']];
const st = { style: 'a', screen: 'menu', scene: 'parade', page: 'bag', good: 1, opt: 0, pick: 0, on: true, load: 0 };

const nav = (list, at, act, cls = 'nav') => `<nav class="${cls}">${list.map(([i, n], k) => `<button data-${act}="${k}" class="${k === at ? 'on' : ''}" aria-label="${n}">${ic(i, cls === 'nav' ? 38 : 30)}<b>${n}</b></button>`).join('')}</nav>`;
const tiles = (list) => list.map(([i, n, v]) => `<div class="tile" title="${n}">${ic(i, 46)}<span>${n}</span>${v ? `<em>${v}</em>` : ''}</div>`).join('');
const pageBody = () => (st.page === 'map' ? '<div class="mapview"><img src="town2.jpg" alt="">' + [['house', 22, 40], ['bank', 48, 22], ['cart', 41, 63], ['job', 70, 48], ['user', 53, 54], ['car', 82, 30]].map(([i, x, y]) => `<i class="pin" style="left:${x}%;top:${y}%">${ic(i, 24)}</i>`).join('') + '</div>' : `<div class="tiles">${tiles(TILES[st.page])}</div>`);
const bar = () => `<div class="bar">${BAR.map(([i, n], k) => `<button data-pick="${k}" class="${k === st.pick ? 'on' : ''}" aria-label="Slot ${k + 1}">${ic(i, 36)}${n ? `<em>${n}</em>` : ''}<u>${k + 1}</u></button>`).join('')}</div>`;
const gauge = (v, icon, size = 148) => { const a = -120 + v * 240, tick = (d, l, w) => `<path d="M60 ${12} V${12 + l}" stroke="#2b2a26" stroke-width="${w}" transform="rotate(${d} 60 60)"/>`; return `<svg class="gauge" width="${size}" height="${size}" viewBox="0 0 120 120"><circle cx="60" cy="60" r="58" fill="#23211d"/><circle cx="60" cy="60" r="53" fill="#efe6cf"/><path d="M18.400 84 A48 48 0 0 1 14 46" fill="none" stroke="#b3231b" stroke-width="7"/>${Array.from({ length: 13 }, (_, i) => tick(-120 + i * 20, i % 3 ? 6 : 11, i % 3 ? 1.5 : 3)).join('')}<g transform="translate(48 74)" fill="#b3231b"><path d="${I[icon]}" fill-rule="evenodd"/></g><path d="M58 66 L60 18 L62 66 Z" fill="#b3231b" transform="rotate(${a} 60 60)"/><circle cx="60" cy="60" r="7" fill="#23211d"/><path d="M20 40 Q40 12 78 14 Q44 24 28 52 Z" fill="#fff" opacity=".25"/></svg>`; };
const wheelAt = (r, n, k) => { const a = -Math.PI / 2 + (k / n) * Math.PI * 2; return `left:${50 + Math.cos(a) * r}%;top:${50 + Math.sin(a) * r}%`; };
const money = '1 280 ₽';

const HUD = {
  a: () => `<div class="mini"><img src="town.jpg" alt=""></div><div class="wanted">${[1, 1, 0, 0, 0].map((v) => ic('star', 30, v ? 'lit' : '')).join('')}</div><div class="vitals"><div class="hp">${ic('heart', 34)}<i><s style="width:72%"></s></i></div><div class="cash">${ic('rub', 24)}${money}</div></div>${bar()}<div class="note">${ic('rub', 26)}<b>+50 ₽</b></div>`,
  b: () => `<div class="mini"><img src="town.jpg" alt=""></div><div class="wanted">${[1, 1, 0, 0, 0].map((v) => ic('star', 34, v ? 'lit' : '')).join('')}</div><div class="vitals"><div class="hp">${[1, 1, 1, 1, 0].map((v) => ic('heart', 28, v ? 'lit' : '')).join('')}</div><div class="cash">${ic('rub', 24)}${money}</div></div>${bar()}<div class="note">${ic('rub', 26)}<b>+50 ₽</b></div>`,
  c: () => `<div class="mini"><img src="town.jpg" alt=""></div><div class="console">${gauge(0.72, 'heart')}${bar()}<div class="odo">${'001280'.split('').map((d) => `<i>${d}</i>`).join('')}${ic('rub', 26)}</div></div><div class="wanted">${[1, 1, 0, 0, 0].map((v) => `<i class="lamp ${v ? 'lit' : ''}">${ic('star', 18)}</i>`).join('')}</div><div class="note">${ic('rub', 26)}<b>+50 ₽</b></div>`,
  d: () => `<div class="wanted">${[1, 1].map(() => ic('star', 26, 'lit')).join('')}</div><div class="vitals"><div class="hp">${ic('heart', 24)}<i><s style="width:72%"></s></i></div><div class="cash">${money}</div></div>${bar()}<div class="note">${ic('rub', 24)}<b>+50 ₽</b></div>`,
};
const SCREEN = {
  menu: () => `<h1 class="logo">ПОДЗЕМКА<small>Underground</small></h1>${st.style === 'c' ? `<div class="desk">${gauge(0.4 + 0.1, 'sound', 132)}${nav(MENU, st.opt, 'opt')}<div class="grille"></div></div>` : st.style === 'b' ? `<div class="passport"><div class="photo">${ic('user', 120)}<p>Anya<br>1 280 ₽<br>No. 04217</p></div>${nav(MENU, st.opt, 'opt')}</div>` : nav(MENU, st.opt, 'opt')}`,
  load: () => `<div class="loading">${st.style === 'c' ? gauge(st.load, 'gear', 170) : ''}<div class="track"><s></s></div><div class="tip">${ic(['key', 'eye', 'bread'][Math.floor(st.load * 2.99)], 34)}<span>${['A lock takes a steady hand.', 'Under a tree nobody sees you.', 'Bread heals. Vodka only helps.'][Math.floor(st.load * 2.99)]}</span></div></div>`,
  game: () => `<div class="ekey"><b>E</b>${ic('cart', 26)}</div>${HUD[st.style]()}`,
  tab: () => { const keys = Object.keys(PAGES); return `<div class="shade"></div><div class="side">${nav(keys.map((k) => [k, PAGES[k]]), keys.indexOf(st.page), 'page', 'tabs')}<section class="sheet"><h2>${ic(st.page, 34)}${PAGES[st.page]}</h2>${pageBody()}<footer><span>${ic('heart', 24)}72</span><span>${ic('rub', 24)}${money}</span><span>${ic('bank', 24)}14 500 ₽</span></footer></section></div>`; },
  shop: () => { const g = GOODS[st.good]; return `<div class="shade"></div><div class="shop"><section class="theirs"><h2>${ic('cart', 34)}Shop</h2><div class="goods">${GOODS.map(([i, n, p], k) => `<button data-good="${k}" class="${k === st.good ? 'on' : ''}" aria-label="${n}, ${p} roubles">${ic(i, 44)}<em>${p} ₽</em></button>`).join('')}</div></section><section class="mine"><h2>${ic('bag', 34)}You</h2><div class="goods">${TILES.bag.slice(0, 6).map(([i, n, v]) => `<button aria-label="${n}">${ic(i, 44)}${v ? `<em>${v}</em>` : ''}</button>`).join('')}</div><div class="deal"><span>${ic(g[0], 64)}</span><p><b>${g[1]}</b>${money}</p><button class="go" aria-label="Buy">${ic('cart', 30)}${g[2]} ₽</button></div></section></div>`; },
  pop: () => `${HUD[st.style]()}<div class="pop"><div class="hub">${ic(CARMENU[st.opt % 6][0], 44)}<b>${CARMENU[st.opt % 6][1]}</b></div>${CARMENU.map(([i, n], k) => `<button data-opt="${k}" class="${k === st.opt % 6 ? 'on' : ''}" style="--k:${k};${st.style === 'c' || st.style === 'd' ? wheelAt(st.style === 'c' ? 41 : 42, 6, k) : ''}" aria-label="${n}">${ic(i, 32)}<b>${n}</b></button>`).join('')}</div>`,
};
const STYLES = {
  a: ['Poster', 'Slanted red strips and cream paper, straight off the propaganda posters. The menus feel like part of the moving posters behind them.', 'Loudest of the four and the easiest to recognise in a Steam screenshot. It covers a little more of the screen.'],
  b: ['Papers', 'Your passport is the main menu, your hotbar is a sheet of ration coupons, and the side menu is a cardboard file. Buttons are rubber stamps.', 'The most story and humour. It needs the most drawing, so it takes the longest to build.'],
  c: ['Control panel', 'Soviet machinery: enamel metal, dials, counters, lamps and push buttons. Health is a needle and money is a counter that rolls.', 'Fits the factories, cars and bunkers best. It needs a strip along the bottom of the screen.'],
  d: ['Quiet', 'Thin white symbols straight on the game, almost no boxes. Panels slide in from the edges and leave again.', 'The cleanest and the least in the way. It looks modern, so it says the least about the time and place.'],
};
const SCREENS = [['menu', 'play', 'Main menu'], ['load', 'film', 'Loading'], ['game', 'eye', 'In game'], ['tab', 'bag', 'Side menu'], ['shop', 'cart', 'Shop'], ['pop', 'wheel', 'Popup menu']];
const SCENE_NAMES = [['parade', 'users', 'March'], ['blimps', 'map', 'Airships'], ['forge', 'paint', 'Hammers']];

const LIFT = { parade: 60, blimps: 90, forge: 112 }; // the control panel covers the bottom of the film, so the film moves up
const $ = (s) => document.querySelector(s), stage = $('#stage'), ui = $('#ui'), canvas = $('#film'), g = canvas.getContext('2d');
const moving = () => st.screen === 'menu' || st.screen === 'load';
const pressed = (el, list, at, act) => { el.innerHTML = list.map(([k, i, n]) => `<button data-${act}="${k}" aria-pressed="${k === at}">${i ? ic(i, 22) : ''}<span>${n}</span></button>`).join(''); };
function draw() {
  ui.className = `${st.style} s-${st.screen}`;
  ui.innerHTML = SCREEN[st.screen]();
  canvas.hidden = !moving();
  $('#world').classList.toggle('lift-c', st.style === 'c'); $('#world').style.setProperty('--lift', LIFT[st.scene]);
  $('#town').hidden = moving();
  pressed($('#styles'), Object.entries(STYLES).map(([k, [n]]) => [k, '', n]), st.style, 'style');
  pressed($('#screens'), SCREENS, st.screen, 'screen');
  pressed($('#scenes'), SCENE_NAMES, st.scene, 'scene');
  $('#scenes').classList.toggle('off', !moving());
  const [n, what, note] = STYLES[st.style];
  $('#about').innerHTML = `<h2>${n}</h2><p>${what}</p><p>${note}</p>`;
}
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let t0 = performance.now(), held = 3; st.on = !still;
function frame(now) {
  if (moving()) {
    const t = st.on ? (now - t0) / 1000 : held;
    if (st.on || !frame.done) { playScene(g, st.scene, t, st.screen === 'load' ? [70, 110 + (st.style === 'c' ? LIFT[st.scene] : 0), 62, -0.08] : null); frame.done = !st.on; }
    if (st.on && st.screen === 'load') {
      const was = Math.floor(st.load * 2.99); st.load = (t % 9) / 9;
      if (Math.floor(st.load * 2.99) !== was || st.style === 'c') ui.innerHTML = SCREEN.load();
      const s = ui.querySelector('.track s'); if (s) s.style.width = `${st.load * 100}%`;
      const next = Math.floor(t / 9) % 3; if (next !== frame.next) { frame.next = next; if (next || t > 9) { st.scene = SCENE_NAMES[(SCENE_NAMES.findIndex((q) => q[0] === st.scene) + 1) % 3][0]; draw(); } }
    }
  }
  requestAnimationFrame(frame);
}
const restart = () => { held = 3; t0 = performance.now(); frame.done = false; frame.next = 0; st.load = 0; };
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.style) st.style = d.style;
  else if (d.screen) { st.screen = d.screen; st.opt = 0; restart(); }
  else if (d.scene) { st.scene = d.scene; if (!moving()) st.screen = 'menu'; restart(); }
  else if (d.opt !== undefined) { if (st.screen === 'menu' && Number(d.opt) === 0 && st.opt === 0) { st.screen = 'load'; restart(); } st.opt = Number(d.opt); }
  else if (d.page !== undefined) st.page = Object.keys(PAGES)[d.page];
  else if (d.pick !== undefined) st.pick = Number(d.pick);
  else if (d.good !== undefined) st.good = Number(d.good);
  else if (b.id === 'hold') { st.on = !st.on; if (st.on) t0 = performance.now() - held * 1000; else { held = (performance.now() - t0) / 1000; frame.done = false; } b.textContent = st.on ? 'Pause' : 'Play'; return; }
  else if (b.id === 'full') { stage.requestFullscreen?.().catch(() => {}); return; }
  else return;
  draw();
});
ui.addEventListener('pointerover', (e) => { const b = e.target.closest('[data-opt]'); if (b && Number(b.dataset.opt) !== st.opt) { st.opt = Number(b.dataset.opt); ui.querySelectorAll('[data-opt]').forEach((x) => x.classList.toggle('on', x === b)); const h = ui.querySelector('.hub'); if (h) h.innerHTML = `${ic(CARMENU[st.opt][0], 44)}<b>${CARMENU[st.opt][1]}</b>`; } });
addEventListener('keydown', (e) => {
  const k = 'abcd'[Number(e.key) - 1], i = SCREENS.findIndex((s) => s[0] === st.screen);
  if (k) st.style = k; else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { st.screen = SCREENS[(i + (e.key === 'ArrowRight' ? 1 : 5)) % 6][0]; restart(); e.preventDefault(); } else return;
  draw();
});
new ResizeObserver(() => { const k = Math.min(stage.clientWidth / 1280, stage.clientHeight / 720); $('#world').style.transform = `translate(-50%, -50%) scale(${k})`; }).observe(stage);
if (still) $('#hold').textContent = 'Play';
draw();
document.fonts.load('700 40px Oswald', 'ВПЕРЁД').finally(() => { frame.done = false; requestAnimationFrame(frame); });
