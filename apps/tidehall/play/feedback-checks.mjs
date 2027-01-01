import assert from 'node:assert/strict'
import { tableCues } from './cues.js'
import { indexView } from './table.js'

const card = (id, props) => ({ id, controllerId: 'a', identity: { name: 'Test' }, types: ['Creature'], ...props })
const frame = ({ field = [], grave = [], exile = [], hand = [], life = 20, stack = [], blocks = [] } = {}) => ({
  turn: 1,
  activePlayerId: 'a',
  players: [
    { id: 'a', life },
    { id: 'b', life: 20 },
  ],
  stack,
  zones: Object.entries({ battlefield: field, hand, graveyard: grave, exile }).map(([zone, cards]) => ({ ownerId: 'a', zone, cards, count: cards.length })),
  combatAssignments: blocks,
})
const compare = (a, b) => tableCues(a, b, 'a', indexView(a), indexView(b))
const kinds = (a, b) => compare(a, b).map((x) => x.kind)
const empty = frame()
const field = [card('x'), card('y')]
const base = frame({ field })
const spell = { id: 'one', sourceId: 'incoming', controllerId: 'a', targets: [{ id: 'x' }, { id: 'x' }] }
const pending = frame({ field, stack: [{ ...spell, isCasting: true }] })
const cast = frame({ field, stack: [spell] })
assert.deepEqual(kinds(null, base), [])
assert.deepEqual(kinds(base, base), [])
assert.deepEqual(kinds(base, pending), [])
assert.deepEqual(kinds(pending, cast), ['cast', 'target'])
assert.deepEqual(kinds(cast, cast), [])
assert.deepEqual(kinds(cast, base), ['release'])
assert.deepEqual(kinds(cast, frame({ field: field.concat(card('incoming')) })), ['enter'])
assert.deepEqual(kinds(base, frame({ field, stack: [{ ...spell, sourceId: 'x', targets: [] }] })), ['ability'])
assert.deepEqual(kinds(empty, frame({ hand: field })), ['draw'])
const mana = { types: ['Land'], identity: { name: 'Island' } }
const lands = frame({ field: [card('land', mana)] })
const tapped = frame({ field: [card('land', { ...mana, tapped: true })] })
assert.equal(compare(lands, tapped)[0].hue, 'U')
assert.deepEqual(kinds(tapped, lands), ['untap'])
const hidden = frame({ field: [card('land', { ...mana, isFaceDown: true })] })
assert.equal(compare(empty, hidden)[0].hue, '')
const attacking = frame({ field: [card('x', { isAttacking: true, attackTargetId: 'b', tapped: true }), field[1]] })
assert.deepEqual(kinds(base, attacking), ['attack'])
const blocked = { ...attacking, combatAssignments: [{ blockerId: 'y', attackerId: 'x' }] }
assert.deepEqual(kinds(attacking, blocked), ['block'])
assert.deepEqual(kinds(blocked, blocked), [])
assert.deepEqual(kinds(base, frame({ field: [card('x', { damage: 3 }), card('y', { counters: { Loyalty: 2 } })] })), ['wound', 'counter'])
assert.deepEqual(kinds(base, frame({ grave: [field[0]], exile: [field[1]] })), ['fall', 'exile'])
assert.deepEqual(kinds(base, frame({ hand: field })), [])
assert.deepEqual(kinds(empty, frame({ life: 17 })), ['hit'])
assert.deepEqual(kinds(empty, frame({ life: 23 })), ['heal'])
assert.deepEqual(kinds(empty, frame({ field: [card('z', { identity: { isToken: true } })] })), ['token'])
assert.equal(compare(empty, { ...empty, turn: 2, activePlayerId: 'b' })[0].silent, true)
console.log('PASS action cues, hidden information, combat, life, counters, and stack transitions')

const resolvedAbility = frame({ grave: [field[0]], stack: [{ ...spell, sourceId: 'x', targets: [] }] })
assert.deepEqual(kinds(base, resolvedAbility), ['ability', 'fall'])
const hand = frame({ hand: [field[0]] })
const library = (f, n) => ({ ...f, zones: [...f.zones, { zone: 'library', ownerId: 'a', cards: [], count: n }] })
assert.equal(compare(library(empty, 40), library(hand, 39))[0].library, 'a')
assert.equal(compare(library(empty, 40), library(hand, 40))[0].library, undefined)
console.log('PASS triggered ability and library source checks')
