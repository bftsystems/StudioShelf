// One catalogue and one decision for the editor, the lobby and the host.
import { editCopy, copyAt, edition } from './copies.js'
import { platform, cardPack } from './engine.js'
import { fold, front } from './names.js'
import * as cards from './cards.js'
import { version, enginePath } from './release.js'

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
    json(enginePath + 'left-out.json?v=' + version),
    json(enginePath + 'adapted.json?v=' + version),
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
        const rec = index.get(k) || {
          name,
          k,
          type: script.match(/^Types:(.*)$/m)?.[1] || '',
          sub: '',
          id: '',
          cost: '',
          mv: 0,
          keywords: '',
          legal: '',
          rarity: '',
        }
        rec.canonical = key(name)
        // Random excludes cards from generated piles, not coherent prebuilt decks.
        rec.aiExclusion = script.match(/^AI:RemoveDeck:(All|NonCommander)\b/m)?.[1]
        rec.approx = adapted.has(rec.canonical)
        const mechanic = script.match(/beam me up|beamed up|assimilate|empower/i)?.[0]
        rec.reason = rec.approx ? 'Approximate rule' + (mechanic ? ' · ' + mechanic.toLowerCase() : '') : blocked.get(k) || ''
        if (/\b(?:SP|AB|DB)\$ Empower\b/.test(script) && !/empower/i.test(rec.keywords))
          rec.keywords = [rec.keywords, 'Empower Jace'].filter(Boolean).join(' · ')
        const first = script.split(/^ALTERNATE/m)[0]
        const types = first.match(/^Types:(.*)/m)?.[1] || rec.type
        rec.leader =
          (/Legendary/.test(types) && (/\bCreature\b/.test(types) || (/\bArtifact\b/.test(types) && /^PT:.+\/.+/m.test(first)))) ||
          /can be your commander/i.test(first)
        rec.background = /Legendary.*Enchantment.*Background/.test(types)
        rec.partner = first.match(/^K:Partner with:([^:\n]+)/im)?.[1]
        rec.pair = first.match(/^K:(Partner(?:[^\n]*)|Choose a Background|Doctor's companion|Friends forever)$/im)?.[1]?.toLowerCase()
        rec.doctor = /Time Lord Doctor/.test(types)
        rec.choice = /is your commander, choose a color/i.test(first)
        if (!rec.pair && /friends forever/i.test(rec.keywords)) rec.pair = 'friends forever'
        // Sideboard cards can be accessed by spells. Companion declaration is separate.
        rec.companion = /^K:Companion[:\n]|^Oracle:Companion\b/im.test(script)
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
export function compatiblePair(a, b) {
  if (!a || !b || a.canonical === b.canonical) return false
  if ((a.pair === 'choose a background' && b.background) || (b.pair === 'choose a background' && a.background)) return true
  if (!a.leader || !b.leader) return false
  if (a.partner || b.partner) return !!a.partner && !!b.partner && key(a.partner) === b.canonical && key(b.partner) === a.canonical
  if ((a.pair === "doctor's companion" && b.doctor) || (b.pair === "doctor's companion" && a.doctor)) return true
  return a.pair === b.pair && (a.pair === 'friends forever' || /^partner(?:$|[ :])/.test(a.pair))
}
function sideCheck(r, mode, zone, hasSide) {
  if (/\b(?:Plane|Scheme|Vanguard|Stickers?|Conspiracy|Phenomenon|Dungeon)\b/.test(r.type) || /\b(?:Attraction|Contraption)\b/.test(r.sub))
    return 'This card belongs outside the regular deck and sideboard'
  if (mode === 'commander' || !hasSide) return ''
  if (zone === 'side' && r.companion) return 'Companion access is unavailable in this engine. Move it to the main deck or replace it.'
  return ''
}
export function inspect(deck, mode, db, { requireLive = false } = {}) {
  const issues = [],
    errors = [],
    counts = new Map(),
    commander = mode === 'commander'
  const leaders = deck.leaders.map((n) => db.get(key(n)))
  const colors = new Set(leaders.flatMap((r) => [...(r?.id || '')]))
  const wild = leaders.filter((r) => r?.choice).length
  const checkedLeaders = leaders.length && leaders.every((r) => r && !r.reason)
  if (commander) {
    const size = deck.main.length + deck.leaders.length
    if (size !== 100) errors.push('Commander needs 100 cards including commanders. ' + (size < 100 ? 'Add ' : 'Remove ') + Math.abs(100 - size) + '.')
    if (deck.leaders.length > 2) errors.push('Choose one commander or a compatible pair.')
    if (deck.side?.length) errors.push('Remove the sideboard for Commander. Companions are not supported by this table.')
    if (wild) {
      const extra = new Set(deck.main.flatMap((n) => [...(db.get(key(n))?.id || '')]).filter((c) => !colors.has(c)))
      if (extra.size > wild) errors.push('Your commander can choose only ' + wild + ' additional color(s).')
    }
  }
  if (!deck.main.length) errors.push('Add cards to the main deck.')
  if (commander && !deck.leaders.length) errors.push('Choose your commander.')
  if (!commander && deck.leaders.length) errors.push('Move your commander to the main deck or play Commander.')
  if (strict(mode)) {
    if (deck.main.length < 60) errors.push('Add ' + (60 - deck.main.length) + ' more to reach 60 main cards.')
    if ((deck.side || []).length > 15) errors.push('Choose at most 15 sideboard cards.')
  } else if (!commander && deck.main.length + deck.leaders.length < 20) errors.push('Choose at least 20 cards for this table.')
  if ((deck.planes || []).length || (deck.schemes || []).length) errors.push('Remove planes and schemes. These sections require the open table.')
  for (const zone of zones) {
    for (const [i, name] of (deck[zone] || []).entries()) {
      const r = db.get(key(name)),
        id = r?.canonical || key(name),
        count = (counts.get(id) || 0) + 1
      counts.set(id, count)
      let reason = r?.reason ?? 'Unknown name or missing script',
        kind = r?.approx ? 'Approximate' : 'Unsupported'
      if (!reason) reason = sideCheck(r, mode, zone, deck.side?.length)
      if (!reason && commander) {
        kind = 'Format'
        if (!allowed(r, mode)) reason = 'Not legal in Commander'
        else if (zone === 'leaders' && leaders.length === 1 && !r.leader) reason = 'Choose an eligible commander'
        else if (zone === 'leaders' && leaders.length === 2 && checkedLeaders && !compatiblePair(...leaders)) reason = 'These commanders cannot lead together'
        else if (zone === 'main' && checkedLeaders && !wild && [...r.id].some((c) => !colors.has(c))) reason = 'Outside the commander’s color identity'
        else if (count > (r.limit || 1)) reason = 'Too many copies for Commander'
      }
      if (!reason && strict(mode)) {
        kind = 'Format'
        const c = cards.find(name)
        if (requireLive && (!c?.legal?.[mode] || Date.now() - c.at > 864e5)) reason = 'Could not verify current legality. Retry online.'
        else if (c?.legal?.[mode] ? c.legal[mode] !== 'legal' : !allowed(r, mode))
          reason = c?.legal?.[mode] === 'banned' ? 'Banned in ' + mode : 'Outside ' + mode
        else if (count > (r.limit || 4)) reason = 'Too many copies across deck and sideboard'
      }
      if (reason) issues.push({ name, zone, i, reason, kind })
    }
  }
  return { ok: !issues.length && !errors.length, issues, errors, version }
}
export async function checkDeck(deck, mode) {
  const db = await catalogue()
  if (mode === 'commander') {
    const disputed = allNames(deck).filter((n) => {
      const r = db.get(key(n))
      return r && !r.reason && !allowed(r, mode)
    })
    if (disputed.length) await cards.want(disputed.map((name) => ({ name })))
  }
  if (strict(mode)) await cards.want([...new Set(allNames(deck))].map((name) => ({ name })))
  return inspect(deck, mode, db, { requireLive: true })
}
export function reasonFor(report) {
  return [...report.errors, ...report.issues.map((i) => i.name + ' — ' + i.reason)].join(' · ')
}
export function replaceCard(deck, issue, name) {
  const { zone, i } = issue
  if (deck[zone]?.[i] !== issue.name) throw Error('The deck changed. Check it again.')
  return editCopy(deck, zone, i, name)
}
const major = (r) => r?.type?.match(/Creature|Land|Instant|Sorcery|Artifact|Enchantment|Planeswalker|Battle/)?.[0]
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
    if (!filter.collect && (r.reason || !r.canonical || !r.type || r.type === 'Card' || r.k !== r.canonical || excluded.has(r.canonical))) continue
    if (filter.collect && r.canonical && r.k !== r.canonical) continue
    if (issue && r.k === key(issue.name)) continue
    if (!filter.collect && sideCheck(r, mode, issue?.zone || filter.zone, deck.side?.length || filter.zone === 'side')) continue
    if (commander) {
      const other = leader && deck.leaders.find((_, i) => i !== issue.i)
      if (leader && (other ? !compatiblePair(r, db.get(key(other))) : !r.leader)) continue
      if (leader && !r.choice && !deck.leaders.some((n) => db.get(key(n))?.choice) && [...palette].some((c) => !identity.has(c) && !r.id.includes(c))) continue
      if (!leader && !filter.addLeader && deck.leaders.length && !deck.leaders.some((n) => db.get(key(n))?.choice) && [...r.id].some((c) => !identity.has(c)))
        continue
      if (!allowed(r, mode)) continue
    }
    if (strict(mode) && cards.find(r.name)?.legal?.[mode] && !allowed(r, mode)) continue
    if ((used.get(r.canonical) || 0) >= (r.limit || (commander ? 1 : strict(mode) ? 4 : Infinity))) continue
    if (
      (filter.type && !r.type.includes(filter.type)) ||
      (filter.color && (filter.color === 'C' ? r.id : !r.id.includes(filter.color))) ||
      (filter.mv && String(Math.min(7, r.mv)) !== filter.mv) ||
      (filter.rarity && filter.rarity !== r.rarity) ||
      (filter.owned && (owned[r.k] || 0) <= (used.get(r.canonical) || 0))
    )
      continue
    if (query && !r.k.includes(query) && !fold((r.sub || '') + ' ' + (r.keywords || '')).includes(query)) continue
    let score = (r.k === query ? 500 : r.k.startsWith(query) ? 35 : 0) + (owned[r.k] ? 2 : 0)
    if (issue) {
      score += major(current) === major(r) ? 48 : 0
      score += current?.id === r.id ? 20 : 0
      // A matching cost is of little use if the deck cannot cast it.
      const colors = commander && identity.size ? identity : palette
      if (!leader && colors.size && r.id) score += [...r.id].every((c) => colors.has(c)) ? 27 : -32
      score += current?.cost && r.cost === current.cost ? 12 : 0
      score -= Math.abs(r.mv - (current?.mv ?? 3)) * 4
      if (!current?.type) {
        if (r.basic) score -= 25
        if (major(r) === 'Creature') score += 15
        if (palette.size && !r.id) score -= 4
      }
      if (current?.sub) score += current.sub.split(' ').filter((t) => r.sub.split(' ').includes(t)).length * 6
      if (current?.keywords) score += current.keywords.split(' · ').filter((t) => r.keywords.includes(t)).length * 8
    }
    excluded.add(r.canonical)
    found.push({ r, score })
  }
  return found.sort((a, b) => b.score - a.score || a.r.name.localeCompare(b.r.name)).map((x) => x.r)
}

// Batch changes are limited to flagged copies in one zone. Recheck the entire
// draft, since even a legal replacement can invalidate another zone or commander.
export function repairGroup(deck, mode, db, issue, report, name) {
  if (issue.zone === 'leaders' || deck[issue.zone]?.[issue.i] !== issue.name) return null
  const group = report.issues.filter((x) => x.zone === issue.zone && key(x.name) === key(issue.name) && x.reason === issue.reason)
  if (group.length < 2 || !group.some((x) => x.i === issue.i)) return null
  const slots = new Set(group.map((x) => x.i))
  const zone = issue.zone
  const allowed = new Set(report.issues.filter((x) => x.zone !== zone || !slots.has(x.i)).map((x) => x.zone + ':' + x.i + ':' + x.reason))
  const next = { ...deck, prints: { ...deck.prints }, copies: { ...deck.copies } }
  next[zone] = deck[zone].map((original, i) => (slots.has(i) ? name : original))
  next.copies[zone] = deck[zone].map((_, i) => (slots.has(i) ? edition(deck.prints?.[name]) : copyAt(deck, zone, i)))
  for (const x of group) if (!zones.some((z) => next[z]?.includes(x.name))) delete next.prints[x.name]
  const after = inspect(next, mode, db)
  if (after.errors.some((e) => !report.errors.includes(e)) || after.issues.some((x) => !allowed.has(x.zone + ':' + x.i + ':' + x.reason))) return null
  return { deck: next, count: group.length }
}
