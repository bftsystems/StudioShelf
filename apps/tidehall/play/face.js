// One card on the table: the real picture when we have it, a readable drawn
// face until then, and the little markers that lie on top.
import { el, pip, symbols, costText } from './text.js'
import * as cards from './cards.js'
import { isCreature } from './layout.js'

export const counterNames = { P1P1: '+1/+1', M1M1: '−1/−1', Loyalty: 'loyalty', Defense: 'defense', Lore: 'lore' }
export const counterName = (k) => counterNames[k] || k.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()

/** The Scryfall record and face for a card as it is right now. `prints` maps a name to a chosen printing. */
export function lookUp(card, prints) {
  const name = card?.identity?.name
  if (!name) return { rec: null, face: null }
  if (card.identity.isToken && !card.isCopy) {
    const rec = cards.findToken(card)
    if (rec) return { rec, face: cards.faceOf(rec, name) }
  }
  const p = prints?.get(cards.key(name))
  const rec = cards.find(name, p?.[0], p?.[1])
  return { rec, face: cards.faceOf(rec, name) }
}

const inkOf = (card) => {
  const c = [...new Set(card.color || '')]
  if (c.length > 1) return 'gold'
  if (c.length === 1) return c[0]
  if (card.types?.includes('Land')) return 'land'
  return 'grey'
}
/** A plain readable face, used while a picture loads and when there is none. */
export function drawn(card) {
  const type = [card.supertypes?.join(' '), card.types?.join(' ')].filter(Boolean).join(' ') + (card.subtypes?.length ? ' — ' + card.subtypes.join(' ') : '')
  return el(
    'div.drawn.ink-' + inkOf(card),
    {},
    el('header', {}, el('b', {}, card.identity?.name || 'Card'), el('span.cost', {}, symbols(costText(card.manaCost)))),
    el('div.scene', {}, (card.color ? [...card.color] : ['C']).slice(0, 3).map((c) => pip(c))),
    el('div.type', {}, type || 'Card'),
    el('div.words', {}, symbols((card.text || '').slice(0, 420))),
    isCreature(card) && card.power != null && el('div.box', {}, card.power + '/' + card.toughness),
  )
}

export function createCard(id) {
  const front = el('div.front')
  const sheet = el('div.sheet', {}, front, el('div.back'))
  const marks = el('div.marks')
  const node = el('div.card', { data: { id } }, el('div.turn', {}, sheet), marks)
  return { node, front, sheet, marks, sig: '', src: '' }
}

const mark = (cls, text, title) => el('span.' + cls, { title }, text)
/** Brings one card element up to date. Cheap when nothing changed. */
export function paint(view, card, { prints, down, ability, mine, turnPlayer, zone }) {
  const { node, front, marks } = view
  const { rec, face } = down ? {} : lookUp(card, prints)
  const src = (face?.img && face.img.normal) || ''
  const name = card.identity?.name || ''
  const sig = JSON.stringify([
    down, src, name, card.power, card.toughness, card.damage, card.counters, card.text?.length, ability?.text, card.summoningSick, card.isCopy, card.wouldDieInCombat, card.phasedOut, card.isRingBearer, card.isAttacking, turnPlayer, card.isFaceDown, zone,
  ])
  if (sig === view.sig) return
  view.sig = sig
  view.card = card
  node.classList.toggle('down', !!down)
  node.classList.toggle('phased', !!card.phasedOut)
  node.setAttribute('aria-label', label(card, down))
  if (!down && (view.src !== src || view.shown !== name || (!src && view.text !== card.text?.length))) {
    view.src = src
    view.shown = name
    view.text = card.text?.length
    if (src) {
      const img = el('img', { alt: '', draggable: false, decoding: 'async', crossOrigin: 'anonymous', referrerPolicy: 'no-referrer' })
      const swap = () => view.src === src && front.replaceChildren(img)
      if (!front.firstChild) front.append(drawn(card))
      img.onload = swap
      img.onerror = () => view.src === src && front.firstChild !== img && front.replaceChildren(drawn(card))
      img.src = src
      if (img.complete && img.naturalWidth) swap()
    } else {
      front.replaceChildren(drawn(card))
      if (card.identity?.isToken && name) cards.searchToken(card)
    }
  }
  const out = []
  if (ability) out.push(el('p.ability', {}, symbols(ability.text.slice(0, 220))))
  else if (!down || card.isFaceDown) {
    const c = card.counters || {}
    const changed = card.basePower != null && (+card.power !== card.basePower || +card.toughness !== card.baseToughness)
    if (card.power != null && card.toughness != null && isCreature(card) && (zone === 'battlefield' || changed)) {
      const up = +card.power + +card.toughness - (card.basePower ?? +card.power) - (card.baseToughness ?? +card.toughness)
      out.push(mark('pt' + (up > 0 ? '.up' : up < 0 ? '.low' : ''), card.power + '/' + card.toughness, 'Power and toughness'))
    }
    if (c.Loyalty) out.push(mark('pt.loyal', c.Loyalty, 'Loyalty'))
    if (c.Defense) out.push(mark('pt.loyal', c.Defense, 'Defense'))
    if (card.damage) out.push(mark('hurt', card.damage, 'Damage this turn'))
    const rest = Object.entries(c).filter(([k]) => !['Loyalty', 'Defense'].includes(k))
    if (rest.length)
      out.push(
        el('span.counters', {}, rest.slice(0, 4).map(([k, n]) => mark('chip' + (k === 'P1P1' ? '.plus' : k === 'M1M1' ? '.minus' : ''), k === 'P1P1' ? '+' + n : k === 'M1M1' ? '−' + n : n, n + ' ' + counterName(k)))),
      )
    if (card.wouldDieInCombat) out.push(mark('doom', '', 'Dies in this combat'))
    if (card.isCopy && !card.identity?.isToken) out.push(mark('copy', 'copy', 'A copy'))
    if (card.isRingBearer) out.push(mark('ring', '', 'Ring-bearer'))
  }
  marks.replaceChildren(...out)
  node.classList.toggle('sick', !!(card.summoningSick && zone === 'battlefield' && isCreature(card) && mine && turnPlayer))
}

export function label(card, down) {
  if (down) return 'Face-down card'
  const bits = [card.identity?.name || 'Card']
  if (card.power != null && isCreature(card)) bits.push(card.power + '/' + card.toughness)
  if (card.tapped) bits.push('tapped')
  for (const [k, n] of Object.entries(card.counters || {})) bits.push(n + ' ' + counterName(k) + (n > 1 ? ' counters' : ' counter'))
  return bits.join(', ')
}
