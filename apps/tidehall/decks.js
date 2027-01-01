// Only the fields needed for tabletop labels and card references survive import.
// Fact order is type, cost, stats, colors, subtypes, printing, source and keyword tags.
import { cardRows, looksLikeCSV } from './play/csv.js'
import { edition, notePrinting, printLines } from './play/copies.js'
export const zones = ['main', 'leaders', 'side', 'planes', 'schemes', 'tokens']
export const label = {
  main: 'Mainboard',
  leaders: 'Commander',
  side: 'Sideboard',
  planes: 'Planes',
  schemes: 'Schemes',
  tokens: 'Tokens',
}
const types = ['mainBoard', 'commander', 'sideBoard', 'planes', 'schemes', 'tokens']
const endpoint = 'https://mtgjson.com/api/v5/'
export const count = (deck) => deck.main.length + deck.leaders.length
export const total = (deck) => zones.reduce((s, k) => s + deck[k].length, 0)
export const empty = (title) => ({
  title,
  main: [],
  leaders: [],
  side: [],
  planes: [],
  schemes: [],
  tokens: [],
  url: '',
})
export function group(cards) {
  const map = new Map()
  for (const name of cards) map.set(name, (map.get(name) || 0) + 1)
  return Array.from(map)
}
export function plain(d) {
  return zones
    .filter((k) => d[k].length)
    .map(
      (k) =>
        label[k] +
        '\n' +
        (d.copies?.[k] ? printLines(d,k).join('\n') : group(d[k])
          .map(([s, n]) => {
            const print = d.facts?.[s]?.[5]?.match(/^([A-Z0-9_-]{2,10}) ([\w.★†/-]+)$/)
            return n + ' ' + s + (print ? ' (' + print[1] + ') ' + print[2] : '')
          })
          .join('\n')),
    )
    .join('\n\n')
}
function add(d, k, n, s) {
  if (
    typeof s !== 'string' ||
    !s.trim() ||
    s.length > 240 ||
    !Number.isInteger(n) ||
    n < 1 ||
    n > 500 ||
    total(d) + n > 500
  )
    throw Error('Check card names and quantities. The table accepts up to 500 cards, including sideboards.')
  d[k].push(...Array(n).fill(s.trim()))
}
export function clean(d) {
  if (!d || typeof d !== 'object') throw Error('Missing deck.')
  const out = empty(String(d.title || 'My deck').slice(0, 75))
  for (const k of zones) {
    if (k === 'tokens' && !d[k]) continue
    if (!Array.isArray(d[k]) || d[k].length > 500) throw Error('Invalid deck sections.')
    for (const s of d[k]) add(out, k, 1, s)
    if (Array.isArray(d.copies?.[k])) {
      out.copies ||= {}
      out.copies[k] = out[k].map((_,i) => edition(d.copies[k][i]))
    }
  }
  if (!total(out)) throw Error('This list has no playable cards.')
  if (d.facts && typeof d.facts === 'object') {
    out.facts = Object.create(null)
    for (const name of new Set(zones.flatMap((k) => out[k]))) {
      const a = d.facts[name]
      if (Array.isArray(a))
        out.facts[name] = Array.from({ length: 8 }, (_, i) =>
          typeof a[i] === 'string' ? a[i].slice(0, i === 7 ? 512 : 96) : '',
        )
    }
  }
  if (out.facts && !Object.keys(out.facts).length) delete out.facts
  if (d.url) out.url = moxUrl(d.url).url
  return out
}
function section(s) {
  const key = s
    .replace(/^(?:\/\/|#)\s*/, '')
    .replace(/\s*(?:\(\d+\)|\[\d+\]|:)\s*$/, '')
    .trim()
    .toLowerCase()
  if (/^(?:main(?: ?board| ?deck)?|deck|library)$/.test(key)) return 'main'
  if (/^(?:commanders?|command zone|leaders?)$/.test(key)) return 'leaders'
  if (/^(?:side ?board|companion|companions)$/.test(key)) return 'side'
  if (/^(?:planes?|planar deck)$/.test(key)) return 'planes'
  if (/^(?:schemes?|scheme deck)$/.test(key)) return 'schemes'
  if (/^tokens?$/.test(key)) return 'tokens'
  if (/^(?:considering|maybe ?board|attractions|sticker sheets)$/.test(key)) return 'ignore'
  return ''
}
export function fromJson(x, title, url = '') {
  if (!x || typeof x !== 'object') throw Error('Expected a deck export.')
  if (x.main && x.leaders) return clean(x)
  const d = empty(title || x.name || x.data?.name || 'Imported deck')
  d.url = url
  d.facts = Object.create(null)
  const src = x.boards || x.data?.boards || x.data || x
  for (const [prop, key] of [
    ['mainboard', 'main'],
    ['commanders', 'leaders'],
    ['sideboard', 'side'],
    ['companions', 'side'],
    ['planes', 'planes'],
    ['schemes', 'schemes'],
    ['tokens', 'tokens'],
  ]) {
    const b =
      prop === 'companions' ? src.companions || src.companion : src[prop] || src[types[zones.indexOf(key)]]
    if (!b) continue
    const rows = b.cards || b
    for (const row of (rows.card?.name || rows.name && (rows.quantity || rows.count)) ? [rows] : Object.values(rows)) {
      if (['b', 'c', 'd', 'e'].includes(row?.side)) continue
      const card = row?.card || row
      const front = (card?.card_faces || card?.cardFaces || card?.faces)?.[0]
      const name = (card?.name || row?.name || front?.name)?.trim()
      if (prop === 'companions' && d.side.includes(name)) continue
      const c = { ...card, ...front }
      const [kind, sub] = String(c.type_line || c.typeLine || c.type || '').split(/\s+[—–-]\s+/)
      const stats =
        c.power != null && c.toughness != null
          ? c.power + '/' + c.toughness
          : String(c.loyalty ?? c.defense ?? '')
      const set = c.set?.code || c.setCode || c.set_code || (typeof c.set === 'string' ? c.set : '') ||
        row.set?.code || row.setCode || row.set_code || (typeof row.set === 'string' ? row.set : '')
      const number = c.cn ?? c.collector_number ?? c.collectorNumber ?? c.number ?? row.cn ?? row.collector_number ?? row.collectorNumber
      const print = [String(set).toUpperCase(), number]
        .filter((v) => v != null && v !== '')
        .join(' ')
      const raw = [
        kind,
        c.mana_cost || c.manaCost || '',
        stats,
        Array.isArray(c.colors) ? c.colors.join('') : c.colors || '',
        sub || (Array.isArray(c.subtypes) ? c.subtypes.join(' ') : ''),
        print,
      ]
      const faces = [card?.card_faces, card?.cardFaces, card?.faces].find(Array.isArray) || []
      const keywords = [
        ...new Set(
          [card, ...faces]
            .flatMap((face) => (Array.isArray(face?.keywords) ? face.keywords : []))
            .filter((t) => typeof t === 'string' && t.length <= 96),
        ),
      ].join(' · ')
      if (raw.some(Boolean) || keywords)
        d.facts[name] = [...raw, url || x.boards || x.data?.boards ? 'Moxfield' : 'Import', keywords]
      const qty = Number(row?.quantity ?? row?.count ?? 1)
      const finish = String(row.finish ?? row.foilType ?? row.foil ?? row.isFoil ?? card.finish ?? '').toLowerCase()
      const flag = finish.includes('etched') ? 'E' : /^(?:foil|true|1|f)$/.test(finish) ? 'F' : ''
      if (Number.isInteger(qty) && qty > 0 && qty <= 500) notePrinting(d, key, qty, set, number, flag)
      add(d, key, qty, name)
    }
  }
  return clean(d)
}
export function parseList(str, title = '') {
  str = str.trim().replace(/^\uFEFF/, '')
  if (str.length > 3000000) throw Error('Use a list under 3 MB.')
  if (!str) throw Error('Paste a deck list or choose a text file.')
  if (str.startsWith('{')) return fromJson(JSON.parse(str), title)
  const d = empty(title || 'My deck')
  d.facts = Object.create(null)
  if (looksLikeCSV(str)) {
    for (const { name, n, print, board, line } of cardRows(str, true)) {
      const zone = section(board)
      if (!zone) throw Error('CSV row ' + line + ' · Unknown board ' + board)
      if (zone === 'ignore') continue
      notePrinting(d, zone, n, ...(print || []))
      if (print) d.facts[name] = ['', '', '', '', '', print[0].toUpperCase() + ' ' + print[1], 'Import']
      add(d, zone, n, name)
    }
    return clean(d)
  }
  let current = 'main'
  for (let line of str.split(/\r?\n/)) {
    line = line.trim()
    if (!line) continue
    const part = section(line)
    if (part) {
      current = part
      continue
    }
    if (/^about$/i.test(line) && !total(d)) continue
    if (/^name\s+/i.test(line) && !total(d)) {
      if (!title) d.title = line.slice(5)
      continue
    }
    if (/^(?:\/\/|#)/.test(line)) continue
    let key = current
    if (/^(?:SB|CMDR|Commander|MD):\s*/i.test(line)) {
      key = /^SB/i.test(line) ? 'side' : /^MD/i.test(line) ? 'main' : 'leaders'
      line = line.replace(/^[^:]+:\s*/, '')
    }
    if (/(?:\*CMDR\*|#Commander|!Commander)\s*$/i.test(line)) key = 'leaders'
    if (key === 'ignore') continue
    if (/^https?:\/\//i.test(line)) throw Error('Put the Moxfield link in the URL field above the list.')
    const match = /^(\d+)\s*[xX]?\s+(.+)$/.exec(line)
    let name = (match ? match[2] : line)
      .replace(/\s+(?:#.*|!Commander|\*CMDR\*)$/i, '')
      .replace(/\s+\*[FER]\*$/i, '')
      .replace(/\s+\([a-z\d_-]{2,10}\)\s+[\w.★†/-]+.*$/i, '')
      .replace(/\s+\[[a-z\d]{2,8}:[^\]]+\]$/i, '')
      .trim()
    if (!match && (/^\d+\s*[xX]?$/.test(name) || /^\d+x\S+/.test(name)))
      throw Error('Use one card per line, such as “2 Island”.')
    const printing = line.match(/\s+\(([a-z\d_-]{2,10})\)\s+([\w.★†/-]+)/i)
    const p = printing || line.match(/\s+\[([a-z\d_-]{2,10}):([\w.★†/-]+)\]/i)
    const qty = Number(match?.[1] || 1)
    if (qty>0 && qty<=500)
      notePrinting(d, key, qty, p?.[1], p?.[2], line.match(/\*([FER])\*/i)?.[1]?.toUpperCase())
    if (p)
      d.facts[name] = ['', '', '', '', '', p[1].toUpperCase() + ' ' + p[2], 'Import']
    add(d, key, Number(match?.[1] || 1), name)
  }
  return clean(d)
}
export function moxUrl(raw) {
  let u
  try {
    u = new URL(raw.trim().replace(/^(?=(?:www\.)?moxfield\.com\/)/i, 'https://'))
  } catch {}
  const match = u?.pathname.match(/^\/decks\/([a-zA-Z0-9_-]{4,88})(?:\/.*)?$/)
  if (
    !match ||
    u.protocol !== 'https:' ||
    !['moxfield.com', 'www.moxfield.com'].includes(u.hostname) ||
    u.username ||
    u.password ||
    u.port
  )
    throw Error('Use a link like https://moxfield.com/decks/…')
  return { id: match[1], url: 'https://moxfield.com/decks/' + match[1] }
}
async function request(url, ms = 9500) {
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), ms)
  try {
    const r = await fetch(url, {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    })
    if (!r.ok) throw Error('Request failed (' + r.status + ').')
    return await r.json()
  } finally {
    clearTimeout(timer)
  }
}
export async function importLink(raw) {
  const { id, url } = moxUrl(raw)
  try {
    return fromJson(await request('https://api2.moxfield.com/v3/decks/all/' + id), '', url)
  } catch (err) {
    const status = /Request failed \((\d+)\)/.exec(err.message)?.[1]
    const reason = status
      ? 'Moxfield returned HTTP ' + status
      : err.name === 'AbortError'
        ? 'Moxfield timed out'
        : err instanceof TypeError
          ? 'The browser could not read Moxfield’s response'
          : 'Moxfield did not return a readable deck'
    throw Error(reason + '. Paste a deck export or open a list below. Your link stays with the deck.')
  }
}
export const collection = { rows: [], date: '', localDate: '', status: 'Opening library…', saved: {} }
let lookup = [],
  known = new Map()
const pool = { standard: new Set(), commander: new Set() }
export function status(name, mode) {
  const i = known.get(name.toLowerCase())
  if (i === undefined) return 'unknown'
  return pool[mode]?.has(i) ? 'listed' : 'check'
}
function register(f, name, set, type, date, contents) {
  return {
    id: f,
    name,
    set,
    type,
    date: date || '',
    contents,
    standard:
      contents?.[0].length > 0 && contents.slice(0, 3).every((g) => g.every(([i]) => pool.standard.has(i))),
    chief: contents?.[1].map(([i]) => lookup[i]).join(' · ') || '',
    size: contents ? contents[0].concat(contents[1]).reduce((a, [, v]) => a + v, 0) : 0,
  }
}
export async function bundled() {
  const r = await fetch('lists.bin')
  if (!r.ok) throw Error('Missing catalog')
  let b
  if (typeof DecompressionStream === 'function')
    b = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()
  else throw Error('Upgrade your browser for offline lists.')
  lookup = b.labels
  known = new Map(lookup.map((n, i) => [n.toLowerCase(), i]))
  for (const k of Object.keys(pool)) pool[k] = new Set(b[k])
  collection.rows = b.rows.map(([f, n, s, t, d, ...a]) => register(f, n, s, t, d, a))
  collection.date = collection.localDate = b.date
  collection.status = 'Bundled catalog'
}
export async function refresh() {
  const latest = await request(endpoint + 'DeckList.json', 14000)
  if (!latest?.data?.length || !latest.meta?.date || latest.meta.date < collection.date)
    throw Error('No newer directory available.')
  const index = new Map(collection.rows.map((r) => [r.id, r]))
  collection.rows = latest.data
    .filter((d) => /^[\p{L}\p{N}_-]+$/u.test(d.fileName))
    .map((d) => register(d.fileName, d.name, d.code, d.type, d.releaseDate, index.get(d.fileName)?.contents))
    .sort((a, b) => b.date.localeCompare(a.date))
  collection.date = latest.meta.date
  collection.status = 'MTGJSON online'
}
export async function openRow(row, fresh = false) {
  if (!row) throw Error('Deck no longer in the directory.')
  if (!row.contents || fresh) {
    const deck = fromJson(
      await request(endpoint + 'decks/' + encodeURIComponent(row.id) + '.json', 15000),
      row.name,
    )
    return deck
  }
  const d = empty(row.name)
  row.contents.forEach((entries, i) => {
    for (const [id, n] of entries) add(d, zones[i], n, lookup[id])
  })
  return clean(d)
}
