/* Hand-coded line icons — the ICN() system. No emoji, no AI imagery.
   Each entry is raw SVG child markup drawn on a 24x24 grid, stroked with currentColor. */
const P = {
  nest:   '<path d="M3 12c0 5 4 8 9 8s9-3 9-8"/><path d="M6 12c1.2 3 3.6 5 6 5s4.8-2 6-5"/><ellipse cx="12" cy="7.5" rx="3.6" ry="4.2"/>',
  track:  '<path d="M4 19V5"/><path d="M4 19h16"/><path d="M7.5 15l3-4 3 2 4-6"/>',
  check:  '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 11.5l2 2 4-4"/>',
  book:   '<path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 00-3 3z"/><path d="M19 17H8a3 3 0 00-3 3"/>',
  hen:    '<circle cx="12" cy="12" r="6"/><path d="M12 6V3.5"/><path d="M9.5 11h.01"/><path d="M14.5 11h.01"/><path d="M10.5 14c1 .9 2 .9 3 0"/>',
  eye:    '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  breath: '<path d="M12 4v8"/><path d="M12 12c0 4-1 7-4 7-2 0-3-1.2-3-4 0-3 1-6 3-8"/><path d="M12 12c0 4 1 7 4 7 2 0 3-1.2 3-4 0-3-1-6-3-8"/>',
  drop:   '<path d="M12 3s6 6 6 10a6 6 0 01-12 0c0-4 6-10 6-10z"/>',
  camera: '<rect x="3" y="7" width="18" height="13" rx="3"/><circle cx="12" cy="13.5" r="4"/><path d="M8.5 7l1.5-3h4l1.5 3"/>',
  upload: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"/>',
  download:'<path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M4 20h16"/>',
  alert:  '<path d="M12 3l9 16H3z"/><path d="M12 10v4"/><circle cx="12" cy="16.5" r=".7" fill="currentColor" stroke="none"/>',
  phone:  '<path d="M5 3h4l2 5-2.5 1.8a13 13 0 005.7 5.7L16 13l5 2v4a2 2 0 01-2 2A17 17 0 013 5a2 2 0 012-2z"/>',
  chevron:'<path d="M9 6l6 6-6 6"/>',
  back:   '<path d="M15 6l-6 6 6 6"/>',
  plus:   '<path d="M12 5v14"/><path d="M5 12h14"/>',
  close:  '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
  mic:    '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0"/><path d="M12 18v3"/><path d="M8 21h8"/>',
  speaker:'<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z"/><path d="M15.5 9a4 4 0 010 6"/><path d="M18 6.5a8 8 0 010 11"/>',
  speakerOff:'<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/>',
  globe:  '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.6 2.4 2.6 15.6 0 18M12 3c-2.6 2.4-2.6 15.6 0 18"/>',
  sun:    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19"/>',
  moon:   '<path d="M20 14a8 8 0 11-9.5-9.8 6.5 6.5 0 009.5 9.8z"/>',
  feed:   '<path d="M9 3h6l-1 4h-4z"/><path d="M9.5 7c-1 3-1 8 0 11a2.8 2.8 0 005 0c1-3 1-8 0-11"/><path d="M9 12h6"/>',
  diaper: '<path d="M4 6h16v3a8 8 0 01-16 0z"/><path d="M4 9h16"/><path d="M9 17l3 3 3-3"/>',
  heart:  '<path d="M12 20s-7-4.5-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.5-7 10-7 10z"/>',
  milk:   '<path d="M8 2h8l-1 4v0l1 3v11a2 2 0 01-2 2H10a2 2 0 01-2-2V9l1-3z"/><path d="M8.5 11h7"/>',
  shield: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>',
  bell:   '<path d="M6 9a6 6 0 0112 0c0 5 2 6 2 6H4s2-1 2-6z"/><path d="M10 19a2 2 0 004 0"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  chat:   '<path d="M4 5h16v10H9l-4 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  poop:   '<path d="M9 8a2.5 2.5 0 01.4-4.6A3 3 0 0115 5a3 3 0 012.8 4A3.2 3.2 0 0119 15H5a3 3 0 01.6-6A3 3 0 019 8z"/><path d="M10 13h.01M14 13h.01"/>',
  syringe:'<path d="M14 4l6 6"/><path d="M17 7l-9 9-4 1 1-4 9-9z"/><path d="M9 11l3 3"/>',
  star:   '<path d="M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.8 6.8 19.3l1-5.9L3.5 9.2l5.9-.8z"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 9h18M8 3v4M16 3v4"/>',
  users:  '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0112 0"/><path d="M16 5.5a3 3 0 010 5.6"/><path d="M18 20a6 6 0 00-3-5.2"/>',
  smile:  '<circle cx="12" cy="12" r="9"/><path d="M8.5 14c1.5 1.8 5.5 1.8 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/>',
  clock:  '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin:    '<path d="M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  clipboard:'<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4a3 3 0 016 0"/><path d="M8.5 11l1.5 1.5 3-3"/>',
  sparkle:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  ruler:  '<rect x="3" y="8" width="18" height="8" rx="2" transform="rotate(0 12 12)"/><path d="M7 8v3M11 8v4M15 8v3M19 8v4"/>',
  foot:   '<path d="M8 4a3 3 0 013 3v6a3 3 0 01-6 0c0-2 1-3 1-5s.5-4 1-4z"/><path d="M15 10h.01M17 12h.01M16 14h.01"/>',
  pen:    '<path d="M14 4l6 6-10 10H4v-6z"/><path d="M12.5 6.5l5 5"/>',
  bump:   '<circle cx="10" cy="5" r="2"/><path d="M9 9c-2 0-3 2-3 4 0 4 2 7 2 7"/><path d="M9 9c4 0 7 2 7 6 0 3-2 5-5 5"/>'
};

export function ICN(name, opts = {}) {
  const { size = 24, stroke = 2, cls = '' } = opts;
  const inner = P[name] || '';
  return `<svg class="icn ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}
