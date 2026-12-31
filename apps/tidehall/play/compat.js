// One catalogue and one decision for the editor, the lobby and the host.
import { platform, cardPack } from './engine.js'
import { fold, front } from './names.js'
import * as cards from './cards.js'
import { version } from './version.js'

const key = cards.key
const read = async (file) => platform.read(new URL('../' + file, import.meta.url).href)
const json = async (file) => JSON.parse(new TextDecoder().decode(await read(file)))
const unpack = (b) => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip')))
let loaded
export function catalogue() {
  return (loaded ||= load().catch((e) => {
    loaded = null
    throw e
  }))
}
async function load() {
  const [raw, traits, left, changed] = await Promise.all([
    cardPack(),
    read('traits.bin').then((b) => unpack(b).json()),
    json('engine/left-out.json'),
    json('engine/adapted.json'),
  ])
  const blocked = new Map(
    Object.entries(left).map(([n, r]) => [key(n), 'Missing rule · ' + r.map((x) => x.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()).join(', ')]),
  )
  const adapted = new Set(changed.map(key))
  const index = new Map()
  for (const [name, v] of Object.entries(traits)) {
    const k = key(name)
    if (index.has(k) && (v[6] !== 'Scryfall' || v[0] === 'Card' || (name.includes('//') && !index.get(k).name.includes('//')))) continue
    index.set(k, {
      name,
      k,
      type: v[0] || '',
      cost: v[1] || '',
      sub: v[4] || '',
      keywords: v[7] || '',
      mv: v[8] || 0,
      id: v[9] ?? v[3] ?? '',
      legal: v[10] || '',
      rarity: v[11] || '',
      reason: blocked.get(k) || 'No script in this rules release',
    })
  }
  for (const [name, why] of Object.entries(left)) {
    const k = key(name)
    if (!index.has(k)) index.set(k, { name, k, id: '', type: '', legal: '', reason: blocked.get(k) })
  }
  const h = new DataView(raw.buffer, raw.byteOffset, raw.byteLength),
    count = h.getUint32(4, true)
  if (count !== 256) throw Error('Card index mismatch. Reload Tidehall.')
  let at = 8 + 4 * count
  for (let i = 0; i < count; ) {
    const batch = []
    for (let j = 0; j < 8 && i < count; j++, i++) {
      const size = h.getUint32(8 + 4 * i, true)
      batch.push(unpack(raw.subarray(at, at + size)).text())
      at += size
    }
    for (const text of await Promise.all(batch)) {
      for (const row of text.split('\x02')) {
        if (!row) continue
        const [k, , , , script] = row.split('\x01'),
          name = script.match(/^Name:(.*)$/m)?.[1].trim()
        if (!name) continue
        const rec = index.get(k) || { name, k, type: script.match(/^Types:(.*)$/m)?.[1] || '', sub: '', id: '', cost: '', mv: 0, keywords: '', legal: '', rarity: '' }
        rec.canonical = key(name)
        rec.approx = adapted.has(rec.canonical)
        const mechanic = script.match(/beam me up|beamed up|assimilate|empower/i)?.[0]
        rec.reason = rec.approx ? 'Approximate rule' + (mechanic ? ' · ' + mechanic.toLowerCase() : '') : blocked.get(k) || ''
        rec.leader = /Legendary.*Creature/.test(rec.type) || /can be your commander/i.test(script)
        rec.basic = /\bBasic\b.*Land/.test(rec.type)
        const n = script.match(/up to (\w+) cards named/i)?.[1]
        rec.limit =
          rec.basic || /any number of cards named/i.test(script)
            ? Infinity
            : { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 }[n] || Number(n) || 0
        index.set(k, rec)
      }
    }
  }
  if (at !== raw.length || !index.get('island')?.canonical) throw Error('Incomplete rules files. Reload and try again.')
  return index
}

export const zones = ['leaders', 'main', 'side']
export const allNames = (d) => zones.flatMap((z) => d[z] || [])
export const strict = (mode) => ['standard', 'pioneer', 'modern'].includes(mode)
const allowed = (r, mode) => {
  const c = cards.find(r.name)
  const live = c?.legal?.[mode]
  if (live) return live === 'legal'
  return (mode === 'commander' ? r.legal[1] : mode === 'standard' ? r.legal[0] : 'L') === 'L'
}
export function inspect(deck, mode, db, { requireLive = false } = {}) {
  const issues = [],
    errors = [],
    counts = new Map(),
    commander = mode === 'commander'
  if (!deck.main.length) errors.push('Add cards to the main deck.')
  if (commander && !deck.leaders.length) errors.push('Choose your commander.')
  if (!commander && deck.leaders.length) errors.push('Move your commander to the main deck or play Commander.')
  if (strict(mode)) {
    if (deck.main.length < 60) errors.push('Add ' + (60 - deck.main.length) + ' more to reach 60 main cards.')
    if ((deck.side || []).length > 15) errors.push('Choose at most 15 sideboard cards.')
  } else if (deck.main.length + deck.leaders.length < 20) errors.push('Choose at least 20 cards for this table.')
  if ((deck.planes || []).length || (deck.schemes || []).length) errors.push('Remove planes and schemes. These sections require the open table.')
  for (const zone of zones) {
    for (const [i, name] of (deck[zone] || []).entries()) {
      const r = db.get(key(name)),
        id = r?.canonical || key(name),
        count = (counts.get(id) || 0) + 1
      counts.set(id, count)
      let reason = r?.reason ?? 'Unknown name or missing script',
        kind = r?.approx ? 'Approximate' : 'Unsupported'
      if (!reason && strict(mode)) {
        kind = 'Format'
        const c = cards.find(name)
        if (requireLive && (!c?.legal?.[mode] || Date.now() - c.at > 864e5)) reason = 'Could not verify current legality. Retry online.'
        else if (c?.legal?.[mode] ? c.legal[mode] !== 'legal' : !allowed(r, mode)) reason = c?.legal?.[mode] === 'banned' ? 'Banned in ' + mode : 'Outside ' + mode
        else if (count > (r.limit || 4)) reason = 'Too many copies across deck and sideboard'
      }
      if (reason) issues.push({ name, zone, i, reason, kind })
    }
  }
  return { ok: !issues.length && !errors.length, issues, errors, version }
}
export async function checkDeck(deck, mode) {
  const db = await catalogue()
  if (strict(mode)) await cards.want([...new Set(allNames(deck))].map((name) => ({ name })))
  return inspect(deck, mode, db, { requireLive: true })
}
export function reasonFor(report) {
  return [...report.errors, ...report.issues.map((i) => i.name + ' — ' + i.reason)].join(' · ')
}
export function replaceCard(deck, issue, name) {
  const { zone, i } = issue
  if (deck[zone]?.[i] !== issue.name) throw Error('The deck changed. Check it again.')
  const d = { ...deck, [zone]: deck[zone].slice(), prints: { ...deck.prints } }
  d[zone][i] = name
  if (!allNames(d).includes(issue.name)) delete d.prints[issue.name]
  return d
}
const major = (r) => r?.type.match(/Creature|Land|Instant|Sorcery|Artifact|Enchantment|Planeswalker|Battle/)?.[0]
export function options(db, deck, mode, issue, filter = {}, owned = {}) {
  const current = db.get(key(issue?.name || '')),
    commander = mode === 'commander'
  const identity = new Set(),
    used = new Map(),
    excluded = new Set(),
    palette = new Set()
  const leader = issue?.zone === 'leaders',
    query = fold(filter.q || '')
  for (const zone of zones)
    for (const [i, n] of (deck[zone] || []).entries()) {
      const r = db.get(key(n))
      if (!r || (issue?.zone === zone && issue.i === i)) continue
      if (zone === 'leaders') for (const c of r.id) identity.add(c)
      else if (zone === 'main') for (const c of r.id) palette.add(c)
      used.set(r.canonical, (used.get(r.canonical) || 0) + 1)
    }
  const found = []
  for (const r of db.values()) {
    if (r.reason || !r.canonical || !r.type || r.k !== r.canonical || excluded.has(r.canonical)) continue
    if (issue && r.k === key(issue.name)) continue
    if (commander) {
      if (leader && !r.leader) continue
      if (leader && [...palette].some((c) => !identity.has(c) && !r.id.includes(c))) continue
      if (!leader && deck.leaders.length && [...r.id].some((c) => !identity.has(c))) continue
      if (!allowed(r, mode)) continue
    }
    if (strict(mode) && !allowed(r, mode)) continue
    if ((used.get(r.canonical) || 0) >= (r.limit || (commander ? 1 : strict(mode) ? 4 : Infinity))) continue
    if (
      (filter.type && !r.type.includes(filter.type)) ||
      (filter.color && (filter.color === 'C' ? r.id : !r.id.includes(filter.color))) ||
      (filter.mv && String(Math.min(7, r.mv)) !== filter.mv) ||
      (filter.rarity && filter.rarity !== r.rarity) ||
      (filter.owned && !owned[r.k])
    )
      continue
    if (query && !r.k.includes(query) && !fold(r.sub + ' ' + r.keywords).includes(query)) continue
    let score = (r.k === query ? 500 : r.k.startsWith(query) ? 35 : 0) + (owned[r.k] ? 2 : 0)
    if (issue) {
      score += major(current) === major(r) ? 48 : 0
      score += current?.id === r.id ? 20 : 0
      // A matching cost is of little use if the deck cannot cast it.
      const colors = commander && identity.size ? identity : palette
      if (!leader && colors.size && r.id) score += [...r.id].every((c) => colors.has(c)) ? 27 : -32
      score += current?.cost && r.cost === current.cost ? 12 : 0
      score -= Math.abs(r.mv - (current?.mv ?? 3)) * 4
      if (!current && r.basic) score -= 25
      if (current?.sub) score += current.sub.split(' ').filter((t) => r.sub.split(' ').includes(t)).length * 6
      if (current?.keywords) score += current.keywords.split(' · ').filter((t) => r.keywords.includes(t)).length * 8
    }
    excluded.add(r.canonical)
    found.push({ r, score })
  }
  return found.sort((a, b) => b.score - a.score || a.r.name.localeCompare(b.r.name)).map((x) => x.r)
}
