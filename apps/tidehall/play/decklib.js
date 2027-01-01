// Decks: the ready-made ones that ship with Tidehall, the player's own, and
// whether the rules engine and the format are happy with them.
import { copyAt } from './copies.js'
import { collection, bundled, openRow, clean, parseList, importLink } from '../decks.js'
import { plural, read, save } from './text.js'
import { checkDeck, strict, catalogue, inspect, allNames } from './compat.js'
import { fold, front } from './names.js'
import * as cards from './cards.js'

export { parseList, importLink }
export const modes = {
  commander: { name: 'Commander', life: 40 },
  standard: { name: 'Standard', life: 20 },
  pioneer: { name: 'Pioneer', life: 20 },
  modern: { name: 'Modern', life: 20 },
  sixty: { name: 'Casual · 60 cards', life: 20 },
}
const sixty =
  /^(?:Challenger|Pioneer Challenger|Planeswalker|Event|Modern Event|Theme|Intro|Duel|World Championship|Starter|Arena Starter|Game Night|Guild|Clash|Premium|Spellslinger|Brawl)/
export const ready = bundled().catch((e) => {
  console.warn('Deck library:', e)
})
const total = (row) =>
  row.contents
    ? row.contents
        .slice(0, 2)
        .flat()
        .reduce((s, [, n]) => s + n, 0)
    : 0
let lists = null
/** Ready-made decks for a mode, newest first. */
export async function readyMade(mode) {
  await ready
  lists ||= {
    commander: collection.rows.filter((r) => r.type === 'Commander Deck' && r.chief && !/collector.s edition/i.test(r.name) && total(r) === 100),
    sixty: collection.rows.filter((r) => sixty.test(r.type) && total(r) === 60 && !r.chief && !/ - (?:enhanced|advanced) deck/i.test(r.name)),
  }
  for (const k of Object.keys(lists)) lists[k].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name))
  if (strict(mode)) {
    const starters = await Promise.all(['R', 'G', 'W', 'U', 'B'].map((c) => starter(c)))
    return starters.map((deck) => ({ name: deck.title, id: deck.id, deck, type: 'Starter', date: '', set: '' }))
  }
  return lists[mode]
}
/** A deck in the shape the table uses. Old saves carry printings in `facts`. */
export function tidy(d) {
  const deck = clean({ planes: [], schemes: [], side: [], ...d })
  const prints = { ...(d.prints || {}) }
  for (const [name, f] of Object.entries(d.facts || {})) {
    const m = String(f?.[5] || '').match(/^([A-Z0-9_-]{2,8}) ([\w.★†/-]{1,10})$/i)
    if (m) prints[name] ||= [m[1].toLowerCase(), m[2]]
  }
  for (const z of ['side', 'leaders', 'main'])
    for (let i = deck[z].length - 1; i >= 0; i--) {
      const p = copyAt(deck, z, i)
      if (p) prints[deck[z][i]] = p.slice(0, 2)
    }
  return { ...deck, url: deck.url || '', prints, id: d.id || '' }
}
export async function openReady(row) {
  if (row.deck) return structuredClone(row.deck)
  return { ...tidy(await openRow(row)), id: row.id }
}
export async function byId(mode, id) {
  const row = (await readyMade(mode)).find((r) => r.id === id)
  return row ? openReady(row) : null
}

// ---- the player's own decks -------------------------------------------------
export const myDecks = () =>
  (read('th:decks', []) || [])
    .map(({ id, d }) => {
      try {
        return { ...tidy(d), id }
      } catch {
        return null
      }
    })
    .filter(Boolean)
export function saveDeck(deck) {
  const id = deck.id?.startsWith('mine-') ? deck.id : 'mine-' + crypto.randomUUID()
  const rest = (read('th:decks', []) || []).filter((x) => x.id !== id)
  const d = {
    title: deck.title,
    main: deck.main,
    leaders: deck.leaders,
    side: deck.side || [],
    planes: deck.planes || [],
    schemes: deck.schemes || [],
    tokens: deck.tokens || [],
    url: deck.url || '',
    prints: deck.prints || {},
    copies: deck.copies,
  }
  const previous = read('th:decks', []).find((x) => x.id === id)
  if (previous && JSON.stringify(previous.d) !== JSON.stringify(d)) {
    const snapshots = read('th3:versions:' + id, [])
    if (!save('th3:versions:' + id, [{ at: Date.now(), d: previous.d }, ...snapshots].slice(0, 12))) throw Error('No room to preserve the last version.')
  }
  if (!save('th:decks', [{ id, d }, ...rest])) throw Error('This browser has no room left to save decks.')
  return { ...deck, id }
}
export const removeDeck = (id) =>
  save(
    'th:decks',
    (read('th:decks', []) || []).filter((x) => x.id !== id),
  )

/** The deck this player used last, or a friendly one to start with. */
export async function lastDeck(mode) {
  const kept =
    read('th2:deck:' + mode) || (!strict(mode) && mode === 'commander' ? read('th:chosen-commander') : strict(mode) ? null : read('th:chosen-standard'))
  if (kept)
    try {
      return tidy(kept)
    } catch {
      /* fall through to a ready-made one */
    }
  if (strict(mode)) return starter('R')
  return byId(mode, mode === 'commander' ? 'ExplorersOfTheDeep_LCC' : 'GruulStompy_Q08').then(async (d) => d || openReady((await readyMade(mode))[0]))
}
export const keepDeck = (mode, deck) => save('th2:deck:' + mode, deck)

const avoidForAI = (record, mode) =>
  record?.aiExclusion === 'All' || (record?.aiExclusion === 'NonCommander' && mode !== 'commander')

export async function surprise(mode, avoid = [], style = 'balanced') {
  if (strict(mode)) return starter({ aggressive: 'R', control: 'U', ramp: 'G' }[style] || 'G', true)

  const rows = (await readyMade(mode)).filter((r) => !avoid.includes(r.name) && !avoid.includes(r.id))
  const pool = mode === 'commander' ? rows.filter((r) => r.date >= '2019') : rows.filter((r) => r.date >= '2012')
  const db = await catalogue()
  const rank = (d) =>
    d.main.reduce((s, n) => {
      const r = db.get(cards.key(n))
      if (!r) return s
      return (
        s +
        (style === 'aggressive'
          ? Number(r.type.includes('Creature') && r.mv <= 3)
          : style === 'control'
            ? Number(/Instant|Sorcery/.test(r.type))
            : style === 'ramp'
              ? Number(r.mv >= 5 || /mana|landfall/i.test(r.keywords))
              : 0)
      )
    }, 0)
  // Draw without replacement. A small random sample can miss every AI-safe
  // Commander deck. Use local checks here, then the host rechecks every seat.
  let best
  let fewest = Infinity
  let safe = 0
  while (pool.length) {
    const i = Math.floor(Math.random() * pool.length)
    const row = pool[i]
    pool[i] = pool.at(-1)
    pool.pop()
    const deck = await openReady(row)
    const flagged = allNames(deck).filter((n) => avoidForAI(db.get(cards.key(n)), mode)).length
    if (flagged > fewest || !inspect(deck, mode, db).ok) continue
    if (!best || flagged < fewest || rank(deck) > rank(best)) {
      best = deck
      fewest = flagged
    }
    if (!flagged) safe++
    if (safe >= (style === 'balanced' ? 1 : 6)) break
  }
  if (!best) throw Error('No compatible opponent deck found. Choose a deck for the computer.')
  return best
}
export async function starter(color, forAI = false) {
  const db = await catalogue()
  const [land, title] = [
    { R: 'Mountain', W: 'Plains', U: 'Island', B: 'Swamp', G: 'Forest' }[color],
    { R: 'Ember', G: 'Canopy', U: 'Tides', B: 'Twilight', W: 'Daybreak' }[color],
  ]
  const pool = [...db.values()].filter(
    (r) =>
      r.canonical === r.k &&
      (!forAI || !avoidForAI(r, 'sixty')) &&
      !r.reason &&
      r.legal[0] === 'L' &&
      r.id === color &&
      r.type.includes('Creature') &&
      !r.type.includes('Legendary') &&
      r.mv > 0 &&
      r.mv <= 5,
  )
  const main = Array(24).fill(land)
  for (const mv of [1, 1, 2, 2, 2, 3, 3, 4, 5]) {
    const i = pool.findIndex((r) => r.mv === mv)
    main.push(...Array(4).fill(pool.splice(Math.max(0, i), 1)[0].name))
  }
  return tidy({ title: title + ' starter', main, leaders: [], id: 'starter-' + color })
}
export const names = (deck) => [...new Set([...deck.main, ...deck.leaders, ...(deck.side || [])])]
export const size = (deck) => deck.main.length + deck.leaders.length

// ---- is this deck fine to play? ---------------------------------------------
const basics = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' }
export async function playable(deck, mode) {
  const report = await checkDeck(deck, mode)
  return { deck, report, missing: report.issues.map((x) => x.name), blocked: !report.ok }
}
/** Notes about the format. Nothing here stops anyone from playing. */
export function notes(deck, mode) {
  const out = []
  const known = names(deck).map((n) => [n, cards.find(n)])
  if (mode === 'commander') {
    if (!deck.leaders.length) out.push('No commander is marked.')
    if (size(deck) !== 100) out.push(`${plural(size(deck), 'card')}. Commander decks have 100.`)
    const own = new Set(deck.leaders.flatMap((l) => [...(cards.find(l)?.colors || '')]))
    if (deck.leaders.length && deck.leaders.every((l) => cards.find(l))) {
      const off = known.filter(([, r]) => r && [...r.colors].some((c) => !own.has(c))).map(([n]) => n)
      if (off.length) out.push(`Outside your commander’s colors: ${some(off)}.`)
    }
    const count = new Map()
    for (const c of [...deck.main, ...deck.leaders]) count.set(c, (count.get(c) || 0) + 1)
    const many = [...count]
      .filter(
        ([n, k]) =>
          k > 1 &&
          !/Basic/.test(cards.faceOf(cards.find(n))?.type || 'Basic') &&
          !/any number of cards named|up to \w+ cards named/i.test(cards.find(n)?.faces[0].text || ''),
      )
      .map(([n]) => n)
    if (many.length) out.push(`More than one copy: ${some(many)}.`)
    const banned = known.filter(([, r]) => r?.legal.commander === 'banned').map(([n]) => n)
    if (banned.length) out.push(`Banned in Commander: ${some(banned)}.`)
  } else if (deck.main.length < 60) out.push(`${plural(deck.main.length, 'card')}. These decks have at least 60.`)
  return out
}
const some = (list) => (list.length > 4 ? list.slice(0, 3).join(', ') + ` and ${list.length - 3} more` : list.join(', '))
/** The card that stands for a deck on its box. */
export function faceCard(deck) {
  if (deck.leaders?.length) return deck.leaders[0]
  const word = fold(deck.title || '')
    .split(/[^a-z]+/)
    .filter((w) => w.length > 4)
  const spells = [...new Set(deck.main || [])].filter((n) => !Object.values(basics).includes(n))
  return (
    spells.find((n) => word.some((w) => fold(n).includes(w))) ||
    spells.find((n) => /,/.test(n)) ||
    spells.find((n) => deck.main.filter((x) => x === n).length === 1) ||
    spells[0] ||
    deck.main?.[0]
  )
}
export const rowFace = (row) => (row.chief ? row.chief.split(' · ')[0] : '')
export { front }
