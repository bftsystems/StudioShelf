// Small building blocks for the page. Card text, names and chat can come from
// other people's computers, so everything here is set as text, never as markup.
export const $ = (s, root = document) => root.querySelector(s)
export function el(tag, props = {}, ...kids) {
  const [name, ...classes] = tag.split('.')
  const node = document.createElement(name || 'div')
  if (classes.length) node.className = classes.join(' ')
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v)
    else if (k === 'style') node.style.cssText = v
    else if (k === 'data') Object.assign(node.dataset, v)
    else if (k in node && k !== 'list' && k !== 'form') node[k] = v
    else node.setAttribute(k, v === true ? '' : v)
  }
  node.append(...kids.flat(3).filter((x) => x !== null && x !== undefined && x !== false))
  return node
}

// ---- mana and other symbols, drawn for Tidehall ---------------------------
const glyph = {
  W: '<circle cx="16" cy="16" r="5.2"/><path d="M16 3.5v5M16 23.500v5M3.5 16h5M23.5 16h5M7.2 7.200l3.5 3.500M21.3 21.300l3.5 3.500M24.8 7.200l-3.5 3.500M10.7 21.300l-3.5 3.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
  U: '<path d="M16 4.500c4.6 6.2 7.6 10 7.6 14.400a7.6 7.6 0 0 1-15.2 0C8.4 14.5 11.4 10.7 16 4.500z"/>',
  B: '<path fill-rule="evenodd" d="M16 5c-6 0-9.8 4-9.8 9.2 0 3.3 1.4 5.6 3.6 7.100v3.700c0 .9.7 1.5 1.5 1.500h1.500v-2.300h1.900v2.300h2.600v-2.300h1.900v2.300h1.500c.8 0 1.5-.6 1.5-1.500v-3.700c2.2-1.5 3.6-3.8 3.6-7.100C25.8 9 22 5 16 5zm-4.1 12.600a2.7 2.7 0 1 1 0-5.4 2.7 2.7 0 0 1 0 5.400zm8.2 0a2.7 2.7 0 1 1 0-5.4 2.7 2.7 0 0 1 0 5.400z"/>',
  R: '<path d="M17.5 3.800c.9 4-1.3 5.7-3.4 8.1-.6-1-.8-1.9-.7-3-3.7 2.9-6 6.5-6 10.3 0 5 3.8 8.6 8.6 8.600s8.6-3.5 8.6-8.300c0-3-1.5-5.4-3.1-7.4-.2 1.6-.8 2.7-1.9 3.5.5-4.3-.4-8.7-2.1-11.800z"/>',
  G: '<path d="M16 4c-3.2 0-5.6 2.1-6 4.9-2.7.4-4.7 2.5-4.7 5.2 0 3 2.4 5.3 5.5 5.300h3.500v7.100h3.400v-7.100h3.500c3.1 0 5.5-2.3 5.5-5.3 0-2.7-2-4.8-4.7-5.200C21.6 6.1 19.2 4 16 4z"/>',
  C: '<path d="M16 5l8 11-8 11-8-11z" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round"/>',
  S: '<path d="M16 5v22M6.5 10.500l19 11M25.5 10.500l-19 11" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/>',
  T: '<path d="M8.5 19.500a8 8 0 1 0 2.7-8.3" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M7.3 6.800l1 8.2 7.3-3.800z"/>',
  Q: '<path d="M23.5 12.500a8 8 0 1 0-2.7 8.3" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M24.7 25.200l-1-8.2-7.3 3.800z"/>',
  E: '<path d="M18.5 3.500L8 18h6.500l-2 10.500L24 13.500h-6.800z"/>',
  P: '<path d="M16 5v22M16 9.500a6.5 6.5 0 1 0 .01 13 6.5 6.5 0 0 0-.01-13z" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
}
const tint = {
  W: ['#f6efcb', '#4a3b12'],
  U: ['#acd9f2', '#0d3350'],
  B: ['#bdb3bb', '#1c141b'],
  R: ['#f5aa8f', '#561306'],
  G: ['#a3d4ae', '#0e3a1f'],
  C: ['#d3ccc7', '#2b2521'],
}
const plain = ['#d3ccc7', '#1d1a1a']
const cache = new Map()
function draw(code) {
  const parts = code.split('/')
  const colors = parts.filter((p) => tint[p])
  let art
  if (parts.length > 1 && colors.length) {
    const phyrexian = parts.includes('P')
    const [a, b] = phyrexian ? [parts[0], parts.length > 2 ? parts[1] : parts[0]] : parts
    const side = (p, x, y) => {
      const [, ink] = tint[p] || plain
      return glyph[p]
        ? `<g color="${ink}" fill="${ink}" transform="translate(${x} ${y}) scale(.46)">${glyph[p]}</g>`
        : `<text x="${x + 7.4}" y="${y + 11.5}" font-size="13" fill="${ink}" text-anchor="middle">${p}</text>`
    }
    art =
      `<circle cx="16" cy="16" r="15" fill="${(tint[a] || plain)[0]}"/><path d="M26.6 5.400A15 15 0 0 1 5.4 26.600z" fill="${(tint[b] || plain)[0]}"/>` +
      (phyrexian
        ? `<g color="#1d1a1a" fill="#1d1a1a" transform="translate(4.5 4.5) scale(.72)">${glyph.P}</g>`
        : side(a, 2.6, 2.6) + side(b, 14.8, 14.8))
  } else {
    const [ground, ink] = tint[code] || plain
    art = `<circle cx="16" cy="16" r="15" fill="${ground}"/>`
    art += glyph[code]
      ? `<g color="${ink}" fill="${ink}">${glyph[code]}</g>`
      : `<text x="16" y="22.3" font-size="${code.length > 1 ? 15 : 19}" fill="${ink}" text-anchor="middle">${code}</text>`
  }
  const box = document.createElement('div')
  box.innerHTML = `<svg class="pip" viewBox="0 0 32 32" role="img" aria-label="${spoken(code)}">${art}</svg>`
  return box.firstChild
}
const words = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green', C: 'colorless', T: 'tap', Q: 'untap', E: 'energy', S: 'snow', P: 'Phyrexian' }
const spoken = (code) => code.split('/').map((p) => words[p] || p).join(' or ')
export function pip(code) {
  code = String(code).toUpperCase()
  if (!/^[A-Z0-9]{1,3}(?:\/[A-Z0-9]{1,2}){0,2}$/.test(code)) return document.createTextNode('{' + code + '}')
  if (!cache.has(code)) cache.set(code, draw(code))
  return cache.get(code).cloneNode(true)
}
/** "{2}{G}" or a sentence with symbols in it, as nodes. */
export function symbols(value) {
  return String(value ?? '')
    .split(/(\{[^{}]{1,7}\})/)
    .filter(Boolean)
    .map((s) => (s[0] === '{' && s.at(-1) === '}' ? pip(s.slice(1, -1)) : document.createTextNode(s)))
}
export function rules(value) {
  return String(value ?? '')
    .split(/\n+/)
    .filter((l) => l.trim())
    .map((l) => el('p', {}, symbols(l)))
}
/** The engine writes costs as "2 G U" or "{2}{G}{U}". */
export const costText = (v) =>
  !v || v === 'no cost' ? '' : /\{/.test(v) ? v : v.split(/\s+/).map((s) => '{' + s.replace(/^([WUBRG])([WUBRG])$/, '$1/$2') + '}').join('')

// ---- icons ---------------------------------------------------------------
const icons = {
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  undo: '<path d="M8 5L4 9l4 4"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  log: '<path d="M5 5h14M5 10h14M5 15h9M5 20h6"/>',
  sound: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.5 9.500z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.5 9.500zM16 9.500l5 5M21 9.500l-5 5"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  hand: '<rect x="4.5" y="6" width="9" height="13" rx="1.5" transform="rotate(-10 9 12.5)"/><path d="M13.5 6.500l5.2 1.300a1.5 1.5 0 0 1 1.1 1.800l-2 8.200a1.5 1.5 0 0 1-1.8 1.100l-2-.5"/>',
  library: '<rect x="6" y="4" width="12" height="16" rx="1.5"/><path d="M9 20.500h10.500V7"/>',
  grave: '<path d="M6.5 20v-9a5.5 5.5 0 0 1 11 0v9zM4 20h16M12 9.500v5M9.8 11.500h4.4"/>',
  exile: '<circle cx="12" cy="12" r="8"/><path d="M6.5 6.500l11 11"/>',
  crown: '<path d="M4 17.500l-1-9 5 3.5 4-6 4 6 5-3.5-1 9z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  left: '<path d="M15 6l-6 6 6 6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.700l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.700l1-1"/>',
  share: '<path d="M12 15V4M8 7.500L12 3.500l4 4M5 12.500V19a1.5 1.5 0 0 0 1.5 1.500h11A1.5 1.5 0 0 0 19 19v-6.5"/>',
  people: '<circle cx="9" cy="8.5" r="3.5"/><path d="M3 19.500c.5-3.7 2.8-5.5 6-5.500s5.5 1.8 6 5.500M16 5.300a3.5 3.5 0 0 1 0 6.400M17.5 14.300c2 .7 3.2 2.5 3.5 5.2"/>',
  computer: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M9 20h6M12 16v4"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  sword: '<path d="M19.5 4.500L9 15M19.5 4.500l-4 .5L6.5 14M19.5 4.500l-.5 4-9 9M5.5 13l5.5 5.500M8 16l-4 4"/>',
  shield: '<path d="M12 3.500l7 2.500v5.500c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>',
  swap: '<path d="M7 7h12l-3.5-3.500M17 17H5l3.5 3.5"/>',
  chat: '<path d="M4.5 5.500h15v10h-8.500l-4 4v-4h-2.500z"/>',
  flag: '<path d="M6 21V4M6 5h11l-2.5 3.500L17 12H6"/>',
  expand: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>',
  book: '<path d="M12 6.500C10 5 7 4.5 4 5v13.500c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.500V5c-3-.5-6 0-8 1.500zM12 6.500V20"/>',
  check: '<path d="M5 12.500l4.5 4.500L19 7.5"/>',
  dice: '<path d="M12 3l8 5v8l-8 5-8-5V8z"/><path d="M4 8l8 4.500L20 8M12 12.500V21"/>',
}
export function icon(name, size = 20) {
  const box = document.createElement('div')
  box.innerHTML = `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || ''}</svg>`
  return box.firstChild
}
export const btn = (label, onclick, props = {}, glyphName = '') =>
  el('button.' + (props.kind || 'quiet'), { type: 'button', onclick, ...props, kind: undefined }, glyphName && icon(glyphName), label && el('span', {}, label))
export const iconBtn = (glyphName, label, onclick, props = {}) =>
  el('button.round', { type: 'button', onclick, title: label, 'aria-label': label, ...props }, icon(glyphName))

// ---- saved preferences ----------------------------------------------------
export function read(key, fallback = null) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback
  } catch {
    return fallback
  }
}
export function save(key, value) {
  try {
    if (value === undefined) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
/** Possessive: Halle’s, Ahoy Mateys’ */
/** A length of time in words: "40 seconds", "2 minutes". */
export const roughly = (s) => (s < 75 ? `${Math.ceil(s / 10) * 10} seconds` : plural(Math.round(s / 60), 'minute'))
export const whose = (name) => (name || 'A player') + (/s$/i.test(name || '') ? '’' : '’s')
/** Negative numbers get a real minus sign. */
export const num = (n) => String(n).replace('-', '−')
export const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)
