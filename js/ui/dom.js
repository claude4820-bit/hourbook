// Tiny DOM helpers. h('div.card.row', {onclick}, child, ...)
export function h(sel, props, ...kids) {
  if (props == null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) {
    kids.unshift(props);
    props = {};
  }
  const [tag, ...classes] = sel.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    // CSS variables ('--i') only take through setProperty; a plain assign drops them.
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) p.startsWith('--') ? el.style.setProperty(p, x) : (el.style[p] = x);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}

function add(el, kids) {
  for (const k of kids) {
    if (k == null || k === false || k === true) continue;
    if (Array.isArray(k)) add(el, k);
    else el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

/** Replace an element's children. */
export function mount(el, ...kids) {
  el.replaceChildren();
  add(el, kids);
  return el;
}

const ICONS = {
  today: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  play: '<svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="1.6"/><circle cx="12" cy="6" r="1.6"/><circle cx="18" cy="6" r="1.6"/><circle cx="9" cy="11" r="1.6"/><circle cx="15" cy="11" r="1.6"/><path d="M4 20h16M7 20v-3M12 20v-3M17 20v-3"/></svg>',
  bets: '<svg viewBox="0 0 24 24"><path d="M5 4h14v5a2 2 0 0 0 0 4v7H5v-7a2 2 0 0 0 0-4z"/><path d="M9 9h6M9 13h6M9 17h3"/></svg>',
  wallet: '<svg viewBox="0 0 24 24"><path d="M4 19V9M10 19V5M16 19v-7M21 19H3"/></svg>',
  kept: '<svg viewBox="0 0 24 24"><path d="M12 21v-8"/><path d="M12 13c0-4 3-6.5 7.5-6.5 0 4.5-3 6.5-7.5 6.5z"/><path d="M12 15.5c0-3-2.4-5-6-5 0 3.4 2.4 5 6 5z"/><path d="M7 21h10"/></svg>',
  mark: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/></svg>',
  pulse: '<svg viewBox="0 0 24 24"><path d="M3 12h4l2.5-6 4 12 2.5-6H21"/></svg>',
  // League marks: plain line drawings of the ball or ring, nothing borrowed.
  all: '<svg viewBox="0 0 24 24"><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/></svg>',
  nfl: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="9.6" ry="5.4" transform="rotate(-45 12 12)"/><path d="M9.2 14.8l5.6-5.6M10.4 11.6l2 2M12 10l2 2M8.8 13.2l2 2"/></svg>',
  nba: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.7 5.7c3.2 3.2 3.2 9.4 0 12.6M18.3 5.7c-3.2 3.2-3.2 9.4 0 12.6"/></svg>',
  ufc: '<svg viewBox="0 0 24 24"><path d="M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3z"/><path d="M9.6 7.5h4.8l2.1 2.1v4.8l-2.1 2.1H9.6l-2.1-2.1V9.6z"/></svg>',
  boxing: '<svg viewBox="0 0 24 24"><path d="M7.5 15V8.5A4.5 4.5 0 0 1 12 4h1.5a5 5 0 0 1 5 5v2.5a4.5 4.5 0 0 1-4.5 4.5H9.5a2 2 0 0 1-2-2z"/><path d="M8 16.5h8.5V20H8z"/><path d="M11 9.5h3.5"/></svg>',
};
export function icon(name) { return h('span', { html: ICONS[name] || '' }); }
