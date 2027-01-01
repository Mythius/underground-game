// The symbols of the game's menus, drawn on a 24 x 24 grid. sym('heart') is the SVG for one; in the page, <i data-sym="heart"></i>.
const SYMBOLS = {
  play: 'M7 4 L20 12 L7 20 Z', user: 'M12 3a4.6 4.6 0 1 0 .01 0Z M3.5 21c0-5 3.6-8 8.5-8s8.5 3 8.5 8Z', users: 'M8.5 4a3.8 3.8 0 1 0 .01 0Z M1.5 20c0-4.4 3-7 7-7s7 2.6 7 7Z M16.6 5.2a3.2 3.2 0 1 1-.6 6.3c1.300-2 1.400-4.300.6-6.300Z M17 13.400c3.300.3 5.500 2.700 5.500 6.600h-5c0-2.600-.5-4.600-1.700-6.400Z',
  gear: 'M10.300 2h3.400l.5 2.700 2 .9 2.300-1.600 2.400 2.400-1.600 2.300.9 2 2.700.5v3.400l-2.700.5-.9 2 1.600 2.300-2.400 2.400-2.300-1.600-2 .9-.5 2.700h-3.400l-.5-2.700-2-.9-2.300 1.600-2.400-2.400 1.600-2.300-.9-2L1.100 13.600v-3.400l2.700-.5.9-2L3.100 5.400 5.500 3l2.300 1.600 2-.9Z M12 8.300a3.700 3.700 0 1 0 .01 0Z', film: 'M2 4h20v16H2Z M4 6v2.500h2V6Z M4 10.800v2.500h2v-2.500Z M4 15.500V18h2v-2.500Z M18 6v2.500h2V6Z M18 10.800v2.500h2v-2.500Z M18 15.500V18h2v-2.500Z M8 6v12h8V6Z',
  heart: 'M12 21C4 15 2 11.500 2 8a5 5 0 0 1 10-1.800A5 5 0 0 1 22 8c0 3.500-2 7-10 13Z', rub: 'M7 3h7.500a5.200 5.200 0 0 1 0 10.400H10V16h5v2.300h-5V21H7v-2.700H4.500V16H7v-2.600H4.500V11H7Z M10 5.600V11h4.200a2.700 2.700 0 0 0 0-5.400Z', bank: 'M12 2 22 7.500V9.500H2V7.500Z M4 11h3v7H4Z M10.500 11h3v7h-3Z M17 11h3v7h-3Z M2 19.500h20V22H2Z', star: 'M12 1.800l3 6.900 7.500.7-5.700 4.900 1.700 7.300L12 17.700l-6.500 3.900 1.700-7.300L1.500 9.400 9 8.700Z',
  map: 'M2 5l6-2.500 8 3L22 3v16l-6 2.500-8-3L2 21Z M8.700 5v11.700l6.600 2.500V7.500Z', bag: 'M8 7V5.500a4 4 0 0 1 8 0V7h3.500L21 21.500H3L4.500 7Z M10 7h4V5.500a2 2 0 0 0-4 0Z', house: 'M12 2 23 11.500h-3V22h-6v-7h-4v7H4V11.500H1Z', car: 'M5 6h14l2.300 6H22v7h-2.500v2H16v-2H8v2H4.500v-2H2v-7h.7Z M6.500 8 5.200 12h13.600l-1.300-4Z M5.700 14a1.500 1.500 0 1 0 .01 0Z M18.300 14a1.500 1.500 0 1 0 .01 0Z', job: 'M8.500 6V3h7v3H22v14H2V6Z M10.500 6h3V5h-3Z M2 12h8v2h4v-2h8v1.300h-6V16H8v-2.700H2Z', cup: 'M6 2h12v3h4c0 5-1.800 7.500-5 8a6 6 0 0 1-3.500 3v2.500H17V22H7v-3.500h3.500V16A6 6 0 0 1 7 13C3.800 12.500 2 10 2 5h4Z M4.200 7c.3 2 1 3.200 2.300 3.700L6 7Z M19.800 7c-.3 2-1 3.200-2.300 3.700L18 7Z',
  gun: 'M2 6h19.500v5H13l-1 3H8.500L7 20H2.500L5 11H2Z', knife: 'M21.500 2.500C15 5 9.500 9.500 8 13.500l2.800 2.800C16 14 20 9 21.500 2.500Z M7 14.500 9.700 17.200 5 22 2 19Z', bomb: 'M10 3h4v3l4 1v2l-2-.4a7.500 7.500 0 1 1-6-1.100Z M7.500 13h9v1.500h-9Z', bread: 'M4.500 5h15a3.500 3.500 0 0 1 1.500 6.500V20H3v-8.500A3.500 3.500 0 0 1 4.500 5Z M8 9l2 3h1.700l-2-3Z M13 9l2 3h1.700l-2-3Z', vodka: 'M10 1.500h4V7l2 3.500V22H8V10.500L10 7Z M9.500 13v5h5v-5Z', fuel: 'M4 4h9l3-2 2 2-1.500 1.500L19 8v14H4Z M7.500 9l8 9h-2.700l-8-9Z M15.500 9h-2.700l-8 9h2.700Z', key: 'M8 6a6 6 0 1 0 5.500 8.300H16V17h3v-2.700h3v-3.600h-8.500A6 6 0 0 0 8 6Z M8 10.300a2 2 0 1 1-.01 0Z', cart: 'M1 3h4l1 3h16l-2.500 9.500H8L8.500 17H20v2H7L4 5H1Z M9 20a1.700 1.700 0 1 0 .01 0Z M17.500 20a1.700 1.700 0 1 0 .01 0Z',
  wheel: 'M12 2a10 10 0 1 0 .01 0Z M12 4.600a7.400 7.400 0 0 1 7 5H5a7.400 7.400 0 0 1 7-5Z M4.600 12.500 9 13.500l1.500 5.700a7.400 7.400 0 0 1-5.900-6.700Z M19.400 12.500 15 13.500l-1.500 5.700a7.400 7.400 0 0 0 5.900-6.700Z', trunk: 'M3 9l9-5 9 5v11H3Z M6 11v6.500h12V11Z M8 12.500h8V14H8Z', lamp: 'M11 5a7 7 0 0 0 0 14Z M13.500 6h8v2h-8Z M13.500 11h8v2h-8Z M13.500 16h8v2h-8Z', radio: 'M17 2.500 9 6H22v14H2V6h3l11.500-5Z M7.500 9.500a3.500 3.500 0 1 0 .01 0Z M13 9.500h6.500V12H13Z M13 14.500h2V17h-2Z M17 14.500h2V17h-2Z', paint: 'M3 3h14v3h4v7h-8v2h1v7H9v-7h1v-4h8.500V8.500H17V10H3Z', door: 'M5 2h14v20H5Z M15 11a1.300 1.300 0 1 0 .01 0Z', no: 'M4.500 2 12 9.500 19.500 2 22 4.500 14.500 12 22 19.500 19.500 22 12 14.500 4.500 22 2 19.500 9.500 12 2 4.500Z', yes: 'M8.500 20.500 1.500 13.500 4 11l4.500 4.500L20 4l2.500 2.500Z', sound: 'M3 9h4l6-6v18l-6-6H3Z M15.500 8a5.500 5.500 0 0 1 0 8Z M15.500 3.500a9 9 0 0 1 0 17v-2a7 7 0 0 0 0-13Z', gift: 'M3 8h18v4H3Z M4.500 13.500h6.500V22H4.500Z M13 13.500h6.500V22H13Z M12 7C6 7 6 1.500 9 2c1.800.3 3 5 3 5s1.200-4.700 3-5c3-.5 3 5-3 5Z', eye: 'M12 5c5 0 8.500 4 10.500 7-2 3-5.500 7-10.500 7S3.500 15 1.500 12C3.500 9 7 5 12 5Z M12 8a4 4 0 1 0 .01 0Z',
  close: 'M5 2.500 12 9.500 19 2.500 21.500 5 14.500 12 21.500 19 19 21.500 12 14.500 5 21.500 2.500 19 9.500 12 2.500 5Z', lock: 'M7 10V7a5 5 0 0 1 10 0v3h2.500v12h-15V10Z M9.500 10h5V7a2.500 2.500 0 0 0-5 0Z M11 14v4h2v-4Z', skull: 'M12 2a9 9 0 0 0-9 9c0 3 1.500 5.200 4 6.500V21h10v-3.500c2.500-1.300 4-3.500 4-6.500a9 9 0 0 0-9-9Z M8.300 9.500a2.200 2.200 0 1 0 .01 0Z M15.700 9.500a2.200 2.200 0 1 0 .01 0Z M12 14l1.300 2.500h-2.600Z', talk: 'M2 3h20v13H11l-5 5v-5H2Z M6 8v2h12V8Z M6 11.500v2h8v-2Z',
};
Object.assign(SYMBOLS, {
  bin: 'M9 2h6v2h6v3H3V4h6Z M5 9h14l-1.200 13H6.200Z M9 11.500v8h1.700v-8Z M13.300 11.500v8h1.700v-8Z',
  water: 'M12 1.500C16 7 20 11.500 20 15.500a8 8 0 0 1-16 0C4 11.500 8 7 12 1.500Z M7 15a5 5 0 0 0 4 5v-1.800A3.300 3.300 0 0 1 8.800 15Z', fire: 'M13 1c1 5 7 7.500 7 14a8 8 0 0 1-16 0c0-4 2.500-6 3.500-9 1.500 1 2.300 2.300 2.500 4C12 8 13 5 13 1Z M12 13c-2.500 2.500-3.300 3.700-3.300 5.300a3.300 3.300 0 0 0 6.600 0C15.300 16.700 14.500 15.500 12 13Z',
  snow: 'M11 1h2v4l2.500-2L17 4.500l-4 3.300v2.500l2.200-1.300.9-5 2 .4-.5 3 3.400-2 1 1.700-3.400 2 3 1-.7 2L16 10.700 14 12l2 1.300 4.900-1.700.7 2-3 1 3.400 2-1 1.700-3.400-2 .5 3-2 .4-.9-5L13 13.700v2.500l4 3.300-1.500 1.500-2.500-2v4h-2v-4l-2.500 2L7 19.500l4-3.300v-2.500L8.800 15l-.9 5-2-.4.5-3-3.400 2L2 16.900l3.400-2-3-1 .7-2L8 13.300 10 12 8 10.700l-4.900 1.700-.7-2 3-1L2 7.100l1-1.700 3.400 2-.5-3 2-.4.9 5L11 10.300V7.800L7 4.500 8.500 3 11 5Z',
  crate: 'M2 4h20v16H2Z M4.500 6.500v11h15v-11Z M4.500 8.500 6.500 6.500 19.500 15.500 17.500 17.500Z', siren: 'M6 18v-6a6 6 0 0 1 12 0v6h2.500v3.500h-17V18Z M11 9.500a3 3 0 0 0-2.500 3V16h2v-3.500c0-.6.200-1 .5-1.200Z M11 .5h2v3h-2Z M2.500 4 4 2.500 6.300 4.800 4.800 6.300Z M21.500 4 20 2.500l-2.300 2.300 1.500 1.500Z', badge: 'M12 1.500 21 5v7c0 5.500-4 9-9 10.500C7 21 3 17.500 3 12V5Z M12 6l-1.500 4H6.300l3.400 2.500L8.400 16.700 12 14.200l3.600 2.500-1.300-4.200L17.700 10h-4.200Z',
  fish: 'M1.500 12C5 6.500 11 5 16 10l6-4.500v13L16 14C11 19 5 17.500 1.500 12Z M6 10a1.300 1.300 0 1 0 .01 0Z', hook: 'M14 1.500a2.500 2.500 0 1 1-1.200 4.700v9.300a3.500 3.500 0 0 1-7 0v-1L8.500 17l-4-6-1 4.500a6 6 0 0 0 12.300 0V6.200A2.500 2.500 0 0 0 14 1.500Z', tree: 'M12 1 18 9h-3l4.500 6H15.500L21 20h-7.500v3h-3v-3H3l5.500-5H4.500L9 9H6Z', pick: 'M2.500 8C7 2.500 15 1.500 21.500 5.500 18 5 15.500 5.300 13.800 6.200L22 18.500 19.500 20.300 11 8C8 9.500 5 10 2.500 8Z',
  tool: 'M14.500 2a6 6 0 0 0-4.300 8L2 18.200 5.800 22 14 13.800A6 6 0 0 0 22 7.500L18.500 11l-4-1-1-4L17 2.500A6 6 0 0 0 14.500 2Z', crown: 'M2 6l5 4.500L12 3l5 7.500L22 6l-2 12H4Z M4 19.500h16V22H4Z', hand: 'M7 12V4.500a1.600 1.600 0 0 1 3.200 0V10h.6V2.800a1.600 1.600 0 0 1 3.200 0V10h.6V4a1.600 1.600 0 0 1 3.200 0v7h.5V7.500a1.500 1.500 0 0 1 3 0V15c0 5-3 7.500-7 7.500-3.500 0-5.500-1.500-7-4.500L2.500 12.500c1.500-1.500 3-1 4.500-.5Z', run: 'M14.500 1.500a2.300 2.300 0 1 0 .01 0Z M8 6.500h6l3 4h4V13h-5l-2-2.500-1.500 4 3.500 3V23h-2.700v-4.500L9 15l-2 5H1.500v-2.500H5L8.500 9H6.500L5 12.500 2.700 11.500Z',
  bed: 'M1.500 4H4v8h7V7h8a3.500 3.500 0 0 1 3.500 3.500V20H20v-3.500H4V20H1.500Z M7 7a2 2 0 1 0 .01 0Z', sofa: 'M5 4h14v7.500h1.500V9H23v10h-2.500v2h-3v-2h-11v2h-3v-2H1V9h2.500v2.500H5Z', store: 'M12 2 23 8v14h-3.500V11h-15v11H1V8Z M6.500 13h11v2.500h-11Z M6.500 17h11v5h-11Z', train: 'M6 2h12a2 2 0 0 1 2 2v11.500a2.500 2.500 0 0 1-2.500 2.500L20 22h-3l-2-3H9l-2 3H4l2.500-4A2.500 2.500 0 0 1 4 15.500V4a2 2 0 0 1 2-2Z M6.500 5v5h11V5Z M8 12.500a1.500 1.500 0 1 0 .01 0Z M16 12.500a1.500 1.500 0 1 0 .01 0Z',
  factory: 'M2 22V9.500l6 3.500V9.500l6 3.500V2h5.500v20Z M5 16v3h2.500v-3Z M10 16v3h2.500v-3Z M15 16v3h2.500v-3Z', tower: 'M5 2h14v20h-5v-4h-4v4H5Z M7.500 4.500V7H10V4.500Z M14 4.500V7h2.500V4.500Z M7.500 9v2.500H10V9Z M14 9v2.500h2.500V9Z M7.500 13.500V16H10v-2.500Z M14 13.500V16h2.500v-2.500Z', mic: 'M12 1.500A3.500 3.500 0 0 1 15.500 5v6a3.500 3.500 0 0 1-7 0V5A3.500 3.500 0 0 1 12 1.500Z M4.500 10H7v1a5 5 0 0 0 10 0v-1h2.500v1a7.500 7.500 0 0 1-6.200 7.400V22h-2.600v-3.600A7.500 7.500 0 0 1 4.500 11Z',
  flag: 'M4 1.500h2.500V3H21l-4 5 4 5H6.500v9.500H4Z', bug: 'M8 5a4 4 0 0 1 8 0l2.500-2L20 4.500 17 7v2h5v2.500h-5V14l4 3-1.500 2-3-2.200A5 5 0 0 1 12 21a5 5 0 0 1-4.500-4.200L4.500 19 3 17l4-3v-2.500H2V9h5V7L4 4.500 5.500 3Z', bulb: 'M12 1.500a7.500 7.500 0 0 1 4 13.800V18H8v-2.700A7.500 7.500 0 0 1 12 1.500Z M8.500 19.500h7V22h-7Z', moon: 'M15 2a10 10 0 1 0 7 14A9.500 9.500 0 0 1 15 2Z',
  sun: 'M12 6.500a5.500 5.500 0 1 0 .01 0Z M10.900 1h2.200v3.500h-2.200Z M10.900 19.500h2.200V23h-2.200Z M1 10.900h3.500v2.200H1Z M19.500 10.900H23v2.200h-3.500Z M3.500 5 5 3.500 7.500 6 6 7.500Z M16.500 18l1.500-1.500 2.500 2.500-1.500 1.500Z M3.500 19 6 16.500 7.500 18 5 20.500Z M16.500 6 19 3.500 20.500 5 18 7.500Z', clock: 'M12 2a10 10 0 1 0 .01 0Z M10.800 6h2.400v5.300l3.800 2.500-1.300 2-4.900-3.200Z', bell: 'M12 1.500a2 2 0 0 1 2 2 6.500 6.500 0 0 1 4.500 6.200V15l2.500 3.500H3L5.500 15V9.700A6.500 6.500 0 0 1 10 3.500a2 2 0 0 1 2-2Z M9 20h6a3 3 0 0 1-6 0Z',
  cloud: 'M7 5.500a5.500 5.500 0 0 1 10.500 1.300A4.200 4.200 0 0 1 18 15H6A4.700 4.700 0 0 1 7 5.500Z M7 17l1.800.8-1.600 4-1.800-.8Z M12 17l1.800.8-1.600 4-1.800-.8Z M17 17l1.800.8-1.600 4-1.800-.8Z', up: 'M12 2 21.500 12H16v10H8V12H2.500Z', down: 'M12 22 2.500 12H8V2h8v10h5.500Z', left: 'M2 12 12 2.500V8h10v8H12v5.500Z', right: 'M22 12 12 21.500V16H2V8h10V2.500Z', turn: 'M12 3a9 9 0 0 1 8 5l2-1.500V14h-7.500l2.600-2.200A5.700 5.700 0 1 0 17 16l3 1.700A9 9 0 1 1 12 3Z',
  paw: 'M12 11c3.500 0 6.500 4 6.500 7.500 0 3-3.500 3.500-6.500 2.500-3 1-6.500.5-6.500-2.500C5.500 15 8.500 11 12 11Z M8.500 2.500c3 0 3 7 0 7s-3-7 0-7Z M15.500 2.500c3 0 3 7 0 7s-3-7 0-7Z M3.500 8c2.700 0 3 5.500.5 5.500S.8 8 3.500 8Z M20.500 8c2.700 0 2 5.500-.5 5.500S17.800 8 20.500 8Z', shield: 'M12 1.500 21 5v7c0 5.500-4 9-9 10.500C7 21 3 17.500 3 12V5Z M12 4.500V19c3.500-1.300 6-3.500 6-7V6.900Z', target: 'M12 2a10 10 0 1 0 .01 0Z M12 5a7 7 0 1 1-.01 0Z M12 8.500a3.500 3.500 0 1 0 .01 0Z',
  chain: 'M9 3a5 5 0 0 1 5 5v2h-3V8a2 2 0 0 0-4 0v3a2 2 0 0 0 2 2v3a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5Z M15 8a5 5 0 0 1 5 5v3a5 5 0 0 1-10 0v-2h3v2a2 2 0 0 0 4 0v-3a2 2 0 0 0-2-2Z', note: 'M8 3.500 21 1.500V17a3.500 3 0 1 1-2.500-2.800V7.200L10.500 8.500V19.500A3.500 3 0 1 1 8 16.700Z', mask: 'M2 6h20v7a5.500 5.500 0 0 1-9 3h-2a5.500 5.500 0 0 1-9-3Z M4.500 8.500V13a3 3 0 0 0 5.500 1V8.500Z M14 8.500V14a3 3 0 0 0 5.500-1V8.500Z', scroll: 'M5 2h14a2.500 2.500 0 0 1 0 5h-1v11.500h1A2.500 2.500 0 0 1 19 22H5a2.500 2.500 0 0 1 0-3.500h1V7H5a2.500 2.500 0 0 1 0-5Z M9 8.500v2h6v-2Z M9 12.500v2h6v-2Z',
  wheat: 'M11 23V9h2v14Z M12 1c2 2 2 4.500 0 6.500C10 5.500 10 3 12 1Z M13.500 11c.3-3 2-4.500 5-4.500 0 3-2 4.500-5 4.500Z M10.500 11c-.3-3-2-4.500-5-4.500 0 3 2 4.500 5 4.500Z M13.500 16.500c.3-3 2-4.500 5-4.500 0 3-2 4.500-5 4.500Z M10.500 16.500c-.3-3-2-4.500-5-4.500 0 3 2 4.500 5 4.500Z', hat: 'M6.500 16 7.500 5c3-2 6-2 9 0l1 11Z M1 17.500h22c-2 3-6 4-11 4s-9-1-11-4Z', boom: 'M12 1l2.500 6L20 3.500 18 9.500l5 2.500-5 2.500 2 6-5.500-3.500L12 23l-2.500-6L4 20.500l2-6L1 12l5-2.500-2-6L9.500 7Z',
  dice: 'M3 3h18v18H3Z M7.500 5.800a1.700 1.700 0 1 0 .01 0Z M12 10.300a1.700 1.700 0 1 0 .01 0Z M16.500 14.800a1.700 1.700 0 1 0 .01 0Z M16.500 5.800a1.700 1.700 0 1 0 .01 0Z M7.500 14.800a1.700 1.700 0 1 0 .01 0Z', beer: 'M4 7h12v2h3.500A2.500 2.500 0 0 1 22 11.500v5a2.500 2.500 0 0 1-2.500 2.500H16v3H4Z M16 11.500v5h3.500v-5Z M7 11v8h1.800v-8Z M11.200 11v8H13v-8Z M4 6a3 3 0 0 1 4-3.700 3.500 3.500 0 0 1 6 .7A2.500 2.500 0 0 1 16 6Z', peak: 'M9 4 13.500 12l2.500-4L23 21H1Z M9 8l-2.300 4.300 2.300 1.200 2-1.300Z', chart: 'M3 13h4.500v8H3Z M9.700 3h4.600v18H9.700Z M16.500 9H21v12h-4.500Z', keys: 'M1.500 5h21v14h-21Z M4 7.500V10h2.500V7.500Z M8.700 7.500V10h2.500V7.500Z M13 7.500V10h2.500V7.500Z M17.500 7.500V10H20V7.500Z M4 14v2.500h2.500V14Z M8.700 14v2.500h6.700V14Z M17.500 14v2.500H20V14Z', warn: 'M12 2 23 21.500H1Z M10.800 9l.4 6h1.600l.4-6Z M12 16.500a1.300 1.300 0 1 0 .01 0Z', stop: 'M7.500 2h9L22 7.500v9L16.500 22h-9L2 16.500v-9Z M6 10v4h12v-4Z', shirt: 'M8 2.500c1.500 2.500 6.500 2.500 8 0l7 4-2.500 6L18 11v11H6V11l-2.500 1.500L1 6.500Z', bat: 'M20.500 1.500 22.500 3.500C21 9 15 13.500 7.500 18.500L5.500 16.500C10.500 9 15 3 20.500 1.500Z M4.500 17.500 6.500 19.500 3.500 22.500 1.500 20.500Z', plus: 'M9.500 2h5v7.500H22v5h-7.500V22h-5v-7.500H2v-5h7.500Z', mute: 'M3 9h4l6-6v18l-6-6H3Z M15 9.500l1.500-1.500L19 10.500 21.500 8 23 9.500 20.500 12l2.500 2.500-1.500 1.500-2.500-2.500-2.500 2.500-1.500-1.500 2.500-2.500Z', next: 'M3 4l8 8-8 8Z M11 4l8 8-8 8Z M19 4h2.500v16H19Z', full: 'M2 2h8v3H5v5H2Z M14 2h8v8h-3V5h-5Z M2 14h3v5h5v3H2Z M19 14h3v8h-8v-3h5Z',
});
const sym = (name, cls = '') => `<svg class="sym ${cls}" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="${SYMBOLS[name]}"/></svg>`;

// The game's words were written with emoji in them. Here each becomes one of the drawn symbols: in panels (symbolize, watchWords)
// and in words drawn on a canvas (symbolText). An emoji that isn't here stays as it is (a player may have one in their name).
const EMOJI = new Map(Object.entries({
  siren: '🚨', badge: '🚔👮🚓', crate: '📦🧱🪵', car: '🚗🏎🛻🚘🚙', water: '🌊💧🏖', lock: '🔒', fire: '🔥🌋', user: '🕴🕶🧑👷', rub: '💵💰👛🧾💸🪙', star: '★⭐💎', key: '🔓🔑🗝', hook: '🪝🎣', house: '🏠🏡🛖', bank: '🏦🏧🏛⛪', fuel: '⛽🛢', fish: '🐟🦈🐋', snow: '❄🧊🌨', tree: '🌲🌴🌳🌱', gear: '⚙',
  warn: '⚠', paint: '🎨', gun: '🔫', mic: '🎙', scroll: '📋📜🍂', users: '👥', vodka: '🍾', no: '🗑🚫✖✕', radio: '📻', target: '🎯📍', pick: '⛏🪓', crown: '👑', tool: '🧰🔧🔩🛠🪚🔨', shirt: '🧺🧥', down: '📥⬇🪜🕳', up: '📤⬆', hand: '🫳✋👊🥊👆🤏', chain: '⛓🔗', bed: '💤🛏', boom: '💥', tower: '🏢🏙🗼', store: '🏬🏪', train: '🚂🛤', wheat: '🌾🌻', cup: '🏆', flag: '🚩',
  bug: '🐞', bulb: '💡🔦⚡', cart: '🛒', bat: '🏏', paw: '🐢🐾🐻🐺🐈🐀🦖🦣🦕🐘', skull: '💀☠', beer: '🍺', factory: '🏭', sound: '🔊🔔', talk: '💬🤫', moon: '🌙', sun: '☀🌅', stop: '🛑', dice: '🎰🎲', bag: '🎒🧳☰', trunk: '🚚', bread: '🍞🥣🍽🍳🥡', yes: '✓✅', clock: '⏳🕒', turn: '↻↺🔁', play: '▶➤', right: '➡', left: '↩', mute: '🔇', next: '⏭', run: '🏃💨🚶👋', mask: '🫁🥽', bomb: '💣', knife: '🔪',
  peak: '🪨🏞', shield: '🛡', heart: '❤', hat: '🎩🧢🤠⛑🪖', sofa: '🛋🪑🗄', note: '🎵', cloud: '🌧🌫', map: '🗺', gift: '🎁', eye: '😮🦯', full: '⛶',
}).flatMap(([name, all]) => [...all].map((ch) => [ch, name])));
const EMOJI_RX = new RegExp(`([${[...EMOJI.keys()].join('')}])\\uFE0F?`, 'u');

/** Words (already safe HTML) with their emoji as symbols. */
const symHTML = (html) => html.split(new RegExp(EMOJI_RX.source, 'gu')).map((part, i) => (i % 2 ? sym(EMOJI.get(part), 'in') : part)).join('');
/** Swap the emoji in everything written under `root`. (A list's options can't hold a picture: there they just go.) */
function symbolize(root) {
  const texts = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  if (root.nodeType === Node.TEXT_NODE) texts.push(root);
  else while (walk.nextNode()) texts.push(walk.currentNode);
  for (const text of texts) {
    if (!EMOJI_RX.test(text.data) || !text.parentElement || text.parentElement.closest('textarea, [data-asis]')) continue;
    const parts = text.data.split(new RegExp(EMOJI_RX.source, 'gu'));
    if (text.parentElement.closest('option')) { text.data = parts.filter((_, i) => !(i % 2)).join('').trim(); continue; }
    text.replaceWith(...parts.map((part, i) => {
      if (!(i % 2)) return part;
      const t = document.createElement('template');
      t.innerHTML = sym(EMOJI.get(part), 'in');
      return t.content.firstChild;
    }));
  }
}
/** From now on, whatever is written in `els` gets its symbols before it's ever seen. */
function watchWords(els) {
  const seen = new MutationObserver((changes) => { for (const c of changes) if (c.type === 'characterData') symbolize(c.target); else for (const n of c.addedNodes) symbolize(n); });
  for (const el of els) { symbolize(el); seen.observe(el, { childList: true, subtree: true, characterData: true }); }
}

const symPaths = new Map();
/** A symbol on a canvas, centred on (x, y), in the current fill colour. */
function drawSymbol(g, name, x, y, size) {
  if (!symPaths.has(name)) symPaths.set(name, new Path2D(SYMBOLS[name]));
  g.save(); g.translate(x - size / 2, y - size / 2); g.scale(size / 24, size / 24); g.fill(symPaths.get(name), 'evenodd'); g.restore();
}
/** Make a canvas write its emoji as symbols too, in the colour of the words. */
function symbolText(g) {
  const write = g.fillText.bind(g), outline = g.strokeText.bind(g), measure = g.measureText.bind(g);
  const size = () => Number(/([\d.]+)px/.exec(g.font)?.[1] ?? 12) * 1.12;
  const cut = (t) => t.split(new RegExp(EMOJI_RX.source, 'gu'));
  const wide = (parts) => parts.reduce((w, part, i) => w + (i % 2 ? size() : part ? measure(part).width : 0), 0);
  const put = (each) => function (t, x, y) {
    const parts = cut(t), align = g.textAlign, base = g.textBaseline, s = size();
    let at = x - (align === 'center' ? wide(parts) / 2 : align === 'right' || align === 'end' ? wide(parts) : 0);
    g.textAlign = 'left';
    parts.forEach((part, i) => {
      if (i % 2) { if (each === write) drawSymbol(g, EMOJI.get(part), at + s / 2, base === 'middle' ? y - s * 0.05 : y - s * 0.34, s * 0.95); at += s; }
      else if (part) { each(part, at, y); at += measure(part).width; }
    });
    g.textAlign = align;
  };
  const [fill, stroke] = [put(write), put(outline)];
  g.fillText = (t, x, y, max) => (typeof t === 'string' && EMOJI_RX.test(t) ? fill(t, x, y) : max === undefined ? write(t, x, y) : write(t, x, y, max));
  g.strokeText = (t, x, y, max) => (typeof t === 'string' && EMOJI_RX.test(t) ? stroke(t, x, y) : max === undefined ? outline(t, x, y) : outline(t, x, y, max));
  g.measureText = (t) => (typeof t === 'string' && EMOJI_RX.test(t) ? { width: wide(cut(t)) } : measure(t));
}
