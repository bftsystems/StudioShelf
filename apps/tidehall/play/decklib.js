// Decks: the ready-made ones that ship with Tidehall, the player's own, and
// whether the rules engine and the format are happy with them.
import { collection, bundled, openRow, clean, parseList, importLink } from '../decks.js'
import { plural, read, save } from './text.js'
import { findCards } from './engine.js'
import { fold, front } from './names.js'
import * as cards from './cards.js'

export { parseList, importLink }
export const modes = {
  commander: { name: 'Commander', life: 40 },
  sixty: { name: '60 cards', life: 20 },
}
const sixty = /^(?:Challenger|Pioneer Challenger|Planeswalker|Event|Modern Event|Theme|Intro|Duel|World Championship|Starter|Arena Starter|Game Night|Guild|Clash|Premium|Spellslinger|Brawl)/
export const ready = bundled().catch((e) => {
  console.warn('Deck library:', e)
})
const total = (row) => (row.contents ? row.contents.slice(0, 2).flat().reduce((s, [, n]) => s + n, 0) : 0)
let lists = null
/** Ready-made decks for a mode, newest first. */
export async function readyMade(mode) {
  await ready
  lists ||= {
    commander: collection.rows.filter((r) => r.type === 'Commander Deck' && r.chief && !/collector.s edition/i.test(r.name) && total(r) === 100),
    sixty: collection.rows.filter((r) => sixty.test(r.type) && total(r) === 60 && !r.chief && !/ - (?:enhanced|advanced) deck/i.test(r.name)),
  }
  for (const k of Object.keys(lists)) lists[k].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name))
  return lists[mode]
}
/** A deck in the shape the table uses. Old saves carry printings in `facts`. */
export function tidy(d) {
  const deck = clean(d)
  const prints = { ...(d.prints || {}) }
  for (const [name, f] of Object.entries(d.facts || {})) {
    const m = String(f?.[5] || '').match(/^([A-Z0-9_-]{2,8}) ([\w.★†/-]{1,10})$/i)
    if (m) prints[name] ||= [m[1].toLowerCase(), m[2]]
  }
  return { title: deck.title, main: deck.main, leaders: deck.leaders, side: deck.side, url: deck.url || '', prints, id: d.id || '' }
}
export async function openReady(row) {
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
  const d = { title: deck.title, main: deck.main, leaders: deck.leaders, side: deck.side || [], planes: [], schemes: [], tokens: [], url: deck.url || '', prints: deck.prints || {} }
  if (!save('th:decks', [{ id, d }, ...rest])) throw Error('This browser has no room left to save decks.')
  return { ...deck, id }
}
export const removeDeck = (id) => save('th:decks', (read('th:decks', []) || []).filter((x) => x.id !== id))

/** The deck this player used last, or a friendly one to start with. */
export async function lastDeck(mode) {
  const kept = read('th2:deck:' + mode) || (mode === 'commander' ? read('th:chosen-commander') : read('th:chosen-standard'))
  if (kept)
    try {
      return tidy(kept)
    } catch {
      /* fall through to a ready-made one */
    }
  return byId(mode, mode === 'commander' ? 'ExplorersOfTheDeep_LCC' : 'GruulStompy_Q08').then(async (d) => d || openReady((await readyMade(mode))[0]))
}
export const keepDeck = (mode, deck) => save('th2:deck:' + mode, deck)

/** Someone new to play against. Skips decks the engine does not know in full. */
export async function surprise(mode, avoid = []) {
  const rows = (await readyMade(mode)).filter((r) => !avoid.includes(r.name) && !avoid.includes(r.id))
  const pool = mode === 'commander' ? rows.filter((r) => r.date >= '2019') : rows.filter((r) => r.date >= '2012')
  for (let i = 0; i < 12; i++) {
    const deck = await openReady(pool[Math.floor(Math.random() * pool.length)])
    if (!(await findCards(names(deck))).missing.length) return deck
  }
  return byId(mode, 'AhoyMateys_LCC')
}
export const names = (deck) => [...new Set([...deck.main, ...deck.leaders])]
export const size = (deck) => deck.main.length + deck.leaders.length

// ---- is this deck fine to play? ---------------------------------------------
const basics = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' }
/** Cards the engine cannot run are swapped for basic lands so the deck stays the same size. */
export async function playable(deck, mode) {
  const { missing } = await findCards(names(deck))
  if (!missing.length) return { deck, missing }
  if (mode === 'commander' && deck.leaders.some((l) => missing.includes(l))) return { deck, missing, blocked: missing.filter((m) => deck.leaders.includes(m)) }
  const out = new Set(missing)
  await cards.want(names(deck).map((name) => ({ name })))
  const own = [...new Set(deck.leaders.flatMap((l) => [...(cards.find(l)?.colors || '')]))]
  const lands = Object.values(basics).filter((b) => deck.main.includes(b))
  const pool = lands.length ? lands : own.length ? own.map((c) => basics[c]) : ['Wastes']
  let n = 0
  return { deck: { ...deck, main: deck.main.map((c) => (out.has(c) ? pool[n++ % pool.length] : c)) }, missing }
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
    const many = [...count].filter(([n, k]) => k > 1 && !/Basic/.test(cards.faceOf(cards.find(n))?.type || 'Basic') && !/any number of cards named|up to \w+ cards named/i.test(cards.find(n)?.faces[0].text || '')).map(([n]) => n)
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
  const word = fold(deck.title || '').split(/[^a-z]+/).filter((w) => w.length > 4)
  const spells = [...new Set(deck.main || [])].filter((n) => !Object.values(basics).includes(n))
  return spells.find((n) => word.some((w) => fold(n).includes(w))) || spells.find((n) => /,/.test(n)) || spells.find((n) => deck.main.filter((x) => x === n).length === 1) || spells[0] || deck.main?.[0]
}
export const rowFace = (row) => (row.chief ? row.chief.split(' · ')[0] : '')
export { front }
