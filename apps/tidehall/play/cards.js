// Card pictures and wording, straight from Scryfall and kept on this device.
// Nothing from a card is stored in the site itself, so a new printing or a
// changed rule text shows up without an update here.
import { fold, front } from './names.js'

const API = 'https://api.scryfall.com'
const GAP = 550 // Scryfall allows two of these requests a second.
const FRESH = 1 * 864e5
const memory = new Map() // key -> record
const waiting = new Map() // key -> { id, done[] }
const missing = new Set()
const listeners = new Set()
let timer = 0,
  nextAt = 0,
  running = false
export const status = { offline: false, paused: 0 }

/** Called whenever new cards arrive, so faces can be filled in. */
export const onCards = (fn) => (listeners.add(fn), () => listeners.delete(fn))
const announce = () => listeners.forEach((f) => f())

// ---- storage -------------------------------------------------------------
const db = new Promise((resolve) => {
  try {
    const r = indexedDB.open('tidehall-cards', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('cards')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => resolve(null)
    r.onblocked = () => resolve(null)
  } catch {
    resolve(null)
  }
})
async function recall(keys) {
  const d = await db
  if (!d || !keys.length) return
  await new Promise((resolve) => {
    const t = d.transaction('cards'),
      s = t.objectStore('cards')
    for (const k of keys)
      s.get(k).onsuccess = (e) => {
        const rec = e.target.result
        if (rec?.v === 3 && !memory.has(k)) memory.set(k, rec)
      }
    t.oncomplete = t.onerror = t.onabort = () => resolve()
  })
}
async function keep(entries) {
  const d = await db
  if (!d) return
  try {
    const s = d.transaction('cards', 'readwrite').objectStore('cards')
    for (const [k, rec] of entries) s.put(rec, k)
  } catch {
    /* Storage is full or blocked: the pictures still work for this visit. */
  }
}

// ---- shape ---------------------------------------------------------------
const text = (v, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : '')
const picture = (u) => {
  const ok = (v) => (typeof v === 'string' && /^https:\/\/cards\.scryfall\.io\/[\w./?=&-]+$/.test(v) ? v : '')
  return u ? { normal: ok(u.normal), large: ok(u.large), art: ok(u.art_crop) } : null
}
function shape(c) {
  if (c?.object !== 'card' || !text(c.name)) return null
  const face = (f) => ({
    name: text(f.name, 200),
    cost: text(f.mana_cost, 80),
    type: text(f.type_line, 200),
    text: text(f.oracle_text),
    stats: f.power != null && f.toughness != null ? f.power + '/' + f.toughness : '',
    loyalty: text(String(f.loyalty ?? f.defense ?? ''), 8),
    flavor: text(f.flavor_name, 200),
    artist: text(f.artist || c.artist, 120),
    img: picture(f.image_uris),
  })
  const faces = Array.isArray(c.card_faces) && c.card_faces.length ? c.card_faces.map(face) : [face(c)]
  const whole = picture(c.image_uris)
  if (whole) for (const f of faces) f.img ||= whole
  return {
    v: 3,
    at: Date.now(),
    id: text(c.id, 40),
    oracle: text(c.oracle_id || c.card_faces?.[0]?.oracle_id, 40),
    name: text(c.name, 300),
    set: text(c.set, 10),
    setName: text(c.set_name, 120),
    number: text(c.collector_number, 12),
    date: text(c.released_at, 10),
    layout: text(c.layout, 30),
    cost: text(c.mana_cost || c.card_faces?.[0]?.mana_cost, 80),
    value: Number(c.cmc) || 0,
    colors: (Array.isArray(c.color_identity) ? c.color_identity : []).join('').slice(0, 5),
    rarity: text(c.rarity, 12),
    legal: {
      commander: text(c.legalities?.commander, 12),
      standard: text(c.legalities?.standard, 12),
      modern: text(c.legalities?.modern, 12),
      pioneer: text(c.legalities?.pioneer, 12),
    },
    foil: c.prices?.usd_foil == null ? null : Number(c.prices.usd_foil),
    etched: c.prices?.usd_etched == null ? null : Number(c.prices.usd_etched),
    usd: c.prices?.usd == null ? null : Number(c.prices.usd),
    changer: c.game_changer === true,
    page: /^https:\/\/scryfall\.com\//.test(c.scryfall_uri || '') ? c.scryfall_uri.split('?')[0] : '',
    two: faces.length > 1 && !whole,
    faces,
    tokens: (Array.isArray(c.all_parts) ? c.all_parts : [])
      .filter((p) => /token|emblem/i.test(p.component + ' ' + p.type_line) && /^[\w-]{36}$/.test(p.id))
      .map((p) => ({ id: p.id, name: text(p.name, 200) }))
      .slice(0, 30),
  }
}

// ---- requests ------------------------------------------------------------
async function call(path, body) {
  const wait = Math.max(nextAt, status.paused) - Date.now()
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
  nextAt = Date.now() + GAP
  const r = await fetch(API + path, {
    method: body ? 'POST' : 'GET',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: body ? { Accept: 'application/json', 'Content-Type': 'application/json' } : { Accept: 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout?.(20000),
  })
  if (r.status === 429 || r.status === 403) {
    status.paused = Date.now() + Math.max(30000, 1000 * (Number(r.headers.get('retry-after')) || 60))
    throw Error('Scryfall asked us to slow down.')
  }
  if (r.status === 404) return null
  if (!r.ok) throw Error('Scryfall is not answering right now.')
  return r.json()
}
const idOf = {
  name: (n) => ({ name: front(n) }),
  print: (set, number) => ({ set: set.toLowerCase(), collector_number: number }),
  id: (id) => ({ id }),
}
const nameKey = (n) => 'n:' + fold(front(n))
const printKey = (set, number) => 'p:' + set.toLowerCase() + '/' + number.toLowerCase()
const tokenKey = (id) => 'i:' + id

function queue(key, identifier) {
  return new Promise((done) => {
    const w = waiting.get(key)
    if (w) w.done.push(done)
    else waiting.set(key, { identifier, done: [done] })
    clearTimeout(timer)
    timer = setTimeout(drain, 30)
  })
}
async function drain() {
  if (running) return
  running = true
  try {
    while (waiting.size) {
      const batch = [...waiting].slice(0, 75)
      for (const [k] of batch) waiting.delete(k)
      let cards = null
      try {
        const reply = await call('/cards/collection', { identifiers: batch.map(([, w]) => w.identifier) })
        cards = (Array.isArray(reply?.data) ? reply.data : []).map(shape).filter(Boolean)
        status.offline = false
      } catch {
        status.offline = true
      }
      if (cards) {
        const byName = new Map(),
          byPrint = new Map(),
          byId = new Map()
        for (const c of cards) {
          byId.set(c.id, c)
          byPrint.set(printKey(c.set, c.number), c)
          for (const n of [c.name, ...c.faces.map((f) => f.name), ...c.faces.map((f) => f.flavor)]) if (n && !byName.has(nameKey(n))) byName.set(nameKey(n), c)
        }
        const stored = []
        for (const [k] of batch) {
          const c = byName.get(k) || byPrint.get(k) || byId.get(k.slice(2))
          if (c) {
            memory.set(k, c)
            stored.push([k, c])
          } else missing.add(k)
        }
        keep(stored)
        if (stored.length) announce()
      }
      for (const [, w] of batch) for (const f of w.done) f()
      if (!cards) break
    }
  } finally {
    running = false
    if (waiting.size && status.offline) {
      // Offline: let everyone carry on with drawn faces and try again later.
      for (const [, w] of waiting) for (const f of w.done.splice(0)) f()
      waiting.clear()
    } else if (waiting.size) drain()
  }
}
async function ensure(list) {
  const need = list.filter(([k]) => !memory.has(k) && !missing.has(k))
  await recall(need.map(([k]) => k))
  if (need.some(([k]) => memory.has(k))) announce()
  const stale = (k) => !memory.has(k) || Date.now() - memory.get(k).at > FRESH
  const old = list.filter(([k]) => !missing.has(k) && stale(k))
  const blocking = old.filter(([k]) => !memory.has(k)).map(([k, id]) => queue(k, id))
  for (const [k, id] of old) if (memory.has(k)) blocking.push(queue(k, id))
  await Promise.all(blocking)
}

// ---- the player's own choice of printing ----------------------------------
let arts = {}
try {
  arts = JSON.parse(localStorage.getItem('th2:arts')) || {}
} catch {
  /* start fresh */
}
export function chooseArt(name, rec) {
  const k = fold(front(name))
  if (rec) {
    arts[k] = [rec.set, rec.number]
    const key = printKey(rec.set, rec.number)
    memory.set(key, rec)
    keep([[key, rec]])
  } else delete arts[k]
  try {
    localStorage.setItem('th2:arts', JSON.stringify(arts))
  } catch {
    /* only for this visit then */
  }
  announce()
}
const artKey = (name) => {
  const a = arts[fold(front(name))]
  return a ? printKey(...a) : ''
}

// ---- asking for cards ----------------------------------------------------
/** wants: [{ name, set?, number? }] */
export async function quotes(requests) {
  const list = new Map()
  for (const { name, set, number } of requests) {
    if (set && number) list.set(printKey(set, number), idOf.print(set, number))
    else list.set(nameKey(name), idOf.name(name))
  }
  await ensure([...list])
  return requests.map(({ name, set, number, finish }) => {
    const card = memory.get(set && number ? printKey(set, number) : nameKey(name))
    if (!card || key(card.name) !== key(name)) return null
    return (finish === 'F' ? card.foil : finish === 'E' ? card.etched : card.usd) ?? null
  })
}
export async function want(wants) {
  const list = new Map()
  for (const { name, set, number } of wants) {
    if (!name) continue
    const chosen = arts[fold(front(name))]
    if (chosen) list.set(printKey(...chosen), idOf.print(...chosen))
    else if (set && number) list.set(printKey(set, number), idOf.print(set, number))
    else list.set(nameKey(name), idOf.name(name))
  }
  await ensure([...list])
  // A printing Scryfall does not know falls back to the card's name.
  const again = new Map()
  for (const { name, set, number } of wants) if (name && !find(name, set, number)) again.set(nameKey(name), idOf.name(name))
  if (again.size) await ensure([...again])
}
/** The best record on hand, or null. */
export function find(name, set, number) {
  if (!name) return null
  const mine = artKey(name)
  return (mine && memory.get(mine)) || (set && number && memory.get(printKey(set, number))) || memory.get(nameKey(name)) || null
}
/** The token cards these cards can make. */
export async function wantTokens(records) {
  const ids = new Set(records.flatMap((r) => r?.tokens?.map((t) => t.id) || []))
  await ensure([...ids].map((id) => [tokenKey(id), idOf.id(id)]))
}
const colorsOf = (s) => [...new Set((s || '').match(/[WUBRG]/g) || [])].sort().join('')
/** Picks the token picture that fits what is on the table. */
export function findToken(card) {
  const name = fold(card.identity?.name || '').replace(/ token$/, '')
  let best = null,
    top = -1
  for (const [k, rec] of memory) {
    if (k[0] !== 'i') continue
    const f = rec.faces.find((f) => fold(f.name) === name)
    if (!f) continue
    let score = 1
    if (card.basePower != null && f.stats === card.basePower + '/' + card.baseToughness) score += 4
    if (colorsOf(rec.colors) === colorsOf(card.color)) score += 2
    if (card.keywords?.length && card.keywords.every((w) => fold(f.text).includes(fold(w)))) score += 1
    if (score > top) {
      top = score
      best = rec
    }
  }
  return best
}
const searched = new Set()
/** Looks up a token nobody listed, such as one made by a copied ability. */
export async function searchToken(card) {
  const name = String(card.identity?.name || '').replace(/ Token$/, '')
  const pt = card.basePower != null ? ` pow=${card.basePower} tou=${card.baseToughness}` : ''
  const key = name + pt + (card.color || '')
  if (!name || searched.has(key)) return
  searched.add(key)
  try {
    const q = `t:token !"${name.replace(/"/g, '')}"${pt} c=${colorsOf(card.color).toLowerCase() || 'c'}`
    const r =
      (await call('/cards/search?order=released&unique=cards&q=' + encodeURIComponent(q))) ||
      (await call('/cards/search?order=released&unique=cards&q=' + encodeURIComponent(`t:token !"${name.replace(/"/g, '')}"`)))
    const rec = shape(r?.data?.[0])
    if (!rec) return
    memory.set(tokenKey(rec.id), rec)
    keep([[tokenKey(rec.id), rec]])
    announce()
  } catch {
    searched.delete(key)
  }
}
/** Every printing of a card, newest first. */
export async function printings(rec) {
  const r = await call('/cards/search?order=released&unique=prints&q=' + encodeURIComponent('oracleid:' + rec.oracle + ' game:paper'))
  return (r?.data || []).map(shape).filter((c) => c?.faces[0].img)
}
export async function rulings(rec) {
  const r = await call('/cards/' + rec.id + '/rulings')
  return (r?.data || []).map((x) => ({ date: text(x.published_at, 10), text: text(x.comment) }))
}
export async function searchCards(q) {
  const r = await call('/cards/search?order=edhrec&unique=cards&q=' + encodeURIComponent(q))
  return (r?.data || []).map(shape).filter(Boolean)
}
/** The face of a record that carries this name, or its front. */
export function faceOf(rec, name) {
  if (!rec) return null
  const n = fold(name || '')
  return rec.faces.find((f) => fold(f.name) === n || (f.flavor && fold(f.flavor) === n)) || rec.faces[0]
}
/** How printings chosen in a deck are looked up. */
export const key = (name) => fold(front(name))
