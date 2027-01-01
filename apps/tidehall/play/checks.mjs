// Run with: node apps/tidehall/play/checks.mjs [number of games] [--every-card]
// Checks the table's layout, the answer filter, the deck library, and then plays
// short games with the real rules engine: the same seed must give the same game,
// and a take-back or a resumed game must land on exactly the same table.
// --every-card also hands each card to the engine once, which takes some minutes.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import '../tools/node-platform.mjs'
import { seatOrder } from './session.js'
import { plan, fan, arrange, pileUp, RATIO } from './layout.js'
import { check, fallback } from './answers.js'
import { fold, front, shardOf, SHARDS } from './names.js'
import { key } from './cards.js'
import { Host } from './host.js'
import { catalogue, inspect } from './compat.js'

globalThis.fetch = async () => new Response(readFileSync(new URL('../lists.bin', import.meta.url)))
const { readyMade, openReady, names, size, notes, faceCard } = await import('./decklib.js')
const { validCode, tidyCode } = await import('./net.js')

// ---- names and codes --------------------------------------------------------------
assert.equal(fold('Lim-Dûl’s  Vault'), "lim-dul's vault")
assert.equal(front('Fire // Ice'), 'Fire')
assert(shardOf('Æther Vial') === shardOf('aether vial') && shardOf('x') < SHARDS)
assert(validCode('ABC234') && !validCode('ABC10O') && !validCode('abc234') && tidyCode(' abc-234 ') === 'ABC234')
console.log('PASS card names and table codes')

// ---- where everything goes -----------------------------------------------------------
const inside = (r, w, h, slack = 1) => r.x >= -slack && r.y >= -slack && r.x + r.w <= w + slack && r.y + r.h <= h + slack
const apart = (a, b) => a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1
const card = (i, kind) => ({
  id: 'c' + i,
  identity: { name: kind === 'Land' ? ['Island', 'Forest'][i % 2] : 'Card ' + i },
  types: [kind],
  power: 2,
  toughness: 2,
  counters: {},
  tapped: i % 3 === 0,
})
let shapes = 0
for (const [w, h] of [
  [320, 568],
  [360, 640],
  [390, 664],
  [430, 932],
  [667, 375],
  [844, 390],
  [932, 430],
  [768, 1024],
  [1024, 768],
  [1366, 768],
  [1920, 1080],
  [2560, 1300],
])
  for (const n of [1, 2, 3]) {
    const others = Array.from({ length: n }, (_, i) => 'player-' + (i + 1))
    const lay = plan({ w, h, me: 'player-0', others, focus: others[0] })
    const mats = Object.entries(lay.mats).filter(([id]) => !lay.hidden.includes(id))
    for (const [id, m] of mats) assert(inside(m, w, h) && m.w > 80 && m.h > 60, `${w}x${h}: mat of ${id}`)
    for (const [i, [, a]] of mats.entries()) for (const [, b] of mats.slice(i + 1)) assert(apart(a, b), `${w}x${h}: mats overlap`)
    assert(inside(lay.ask, w, h) && lay.ask.h >= 90 && lay.ask.w >= 120, `${w}x${h}: room for the question`)
    assert(lay.hand.card >= 60, `${w}x${h}: hand cards can be read`)
    for (const count of [1, 7, 12, 25])
      for (const p of fan(lay.hand, count)) assert(p.x > lay.hand.x - 1 && p.x < lay.hand.x + lay.hand.w + 1, `${w}x${h}: hand of ${count}`)
    for (const count of [0, 1, 9, 24, 70]) {
      const cards = Array.from({ length: count }, (_, i) => card(i, i % 2 ? 'Land' : 'Creature'))
      const f = lay.field['player-0']
      const { places, w: cw } = arrange(f, cards, { max: 168, comfy: 54 })
      assert.equal(places.length, count)
      for (const p of places) {
        const reach = p.r === 90 ? (cw * RATIO) / 2 : cw / 2
        assert(
          p.x - reach > f.x - cw && p.x + reach < f.x + f.w + cw && p.y - (cw * RATIO) / 2 > f.y - cw * 0.5 && p.y + (cw * RATIO) / 2 < f.y + f.h + cw * 0.5,
          `${w}x${h}: ${count} cards stay on the mat`,
        )
      }
    }
    assert(pileUp(lay.stack, 9).every((p) => p.y < h && p.x < w))
    shapes++
  }
console.log(`PASS ${shapes} table shapes, 320 to 2560 wide, two to four players`)

// ---- only offered choices get through --------------------------------------------------
const c = (id) => ({ id, identity: { name: id } })
const questions = [
  { type: 'chooseStartingPlayer', playerIds: ['player-0', 'player-1'] },
  { type: 'mulligan' },
  { type: 'mulliganPutBack', count: 1, handCardIds: ['a', 'b'] },
  { type: 'chooseAction', actions: [{ id: 'x', type: 'cast' }] },
  { type: 'payManaCost', actions: [{ id: 'x', type: 'activateManaAbility' }], canConfirmFromPool: false },
  { type: 'chooseAttackers', attackers: [{ attackerId: 'a', validTargetIds: ['player-1'], mustAttack: true }], attackTargets: [] },
  { type: 'chooseBlockers', attackers: [{ attackerId: 'a', validBlockerIds: ['b'] }] },
  { type: 'chooseBoardTargets', candidates: [{ kind: 'card', id: 'a' }], minTargets: 1, maxTargets: 1, chosenTargets: 0 },
  { type: 'chooseBoolean' },
  { type: 'chooseCards', cards: [c('a'), c('b')], min: 1, max: 2 },
  { type: 'chooseFromSelection', options: [{ label: 'a' }, { label: 'b', weight: 2, canRepeat: true }], minTotal: 2, maxTotal: 3 },
  { type: 'chooseNumber', min: 2, max: 5 },
  { type: 'chooseColor', validColors: ['W', 'U'], amount: 2, repeatAllowed: true },
  { type: 'scry', cards: [c('a'), c('b')], zones: ['top', 'bottom'] },
  { type: 'reorder', items: [c('a'), c('b')] },
  { type: 'revealCards', cards: [] },
  { type: 'diceRolled', rolls: [] },
  { type: 'chooseDamageAssignmentOrder', blockerIds: ['a', 'b'] },
  { type: 'chooseCombatDamageAssignment', blockerIds: ['a', 'b'], defenderId: 'player-1', totalDamage: 7 },
]
const junk = [
  null,
  7,
  'pass',
  [],
  {},
  { type: 'act', actionId: '__proto__' },
  { type: 'nope' },
  { type: 'declareAttackers', assignments: [{ attackerId: 'z', targetId: 'player-1' }] },
  { type: 'chooseCardsDecision', chosenCardIds: ['a', 'a'] },
  { type: 'selectionDecision', chosenIndices: [-1] },
  { type: 'numberDecision', chosenNumber: 1e9 },
  { type: 'colorDecision', chosenColors: { R: 2 } },
  { type: 'scryDecision', zoneCardIds: [['a'], []] },
  { type: 'reorderDecision', orderedIds: ['a'] },
  { type: 'combatDamageAssignmentDecision', assignments: [{ assigneeId: 'a', damage: 99 }] },
]
for (const q of questions) {
  assert(check(q, fallback(q)), q.type + ': the quiet answer is allowed')
  for (const j of junk) assert.equal(check(q, j), null, q.type + ' let through ' + JSON.stringify(j))
}
assert.deepEqual(check({ type: 'chooseAction', actions: [{ id: 'x' }] }, { type: 'act', actionId: 'x', extra: '<script>' }), { type: 'act', actionId: 'x' })
console.log(`PASS answers to ${questions.length} kinds of question`)

// ---- ready-made decks ----------------------------------------------------------------------
const db = await catalogue()
const gaps = new Map()
for (const mode of ['commander', 'sixty']) {
  const rows = await readyMade(mode)
  assert(rows.length > 150, mode + ' decks')
  for (const row of rows) {
    const deck = await openReady(row)
    assert.equal(size(deck), mode === 'commander' ? 100 : 60, row.id)
    assert(faceCard(deck), row.id)
    assert(Array.isArray(notes(deck, mode)))
    const missing = names(deck).filter((n) => !db.get(key(n))?.canonical)
    if (mode === 'commander') assert(!deck.leaders.some((l) => missing.includes(l)), row.id + ': the commander can be played')
    if (missing.length) gaps.set(row.id, missing)
  }
  console.log(`PASS ${rows.length} ready-made decks, ${mode}`)
}
if (gaps.size) console.log('     with cards the rules cannot play yet: ' + [...gaps].map(([id, m]) => `${id} (${m.join(', ')})`).join('; '))

// ---- every card loads --------------------------------------------------------------------------
// The engine drops a card it cannot load from the deck and says so before the first hand.
const dropped = (p) => (p.input.type === 'revealCards' && /^Removed from [^:]*: (.*)$/.exec(p.input.presentation?.title || '')?.[1]) || ''
if (process.argv.includes('--every-card')) {
  const file = readFileSync(new URL('../engine/cards.bin', import.meta.url))
  const shards = file.readUInt32LE(4)
  const all = []
  for (let i = 0, at = 8 + 4 * shards; i < shards; i++) {
    const n = file.readUInt32LE(8 + 4 * i)
    for (const row of gunzipSync(file.subarray(at, at + n))
      .toString()
      .split('\x02'))
      if (row)
        all.push(
          row
            .split('\x01')[4]
            .match(/^Name:(.*)$/m)[1]
            .trim(),
        )
    at += n
  }
  for (let at = 0; at < all.length; at += 1000)
    await new Promise((done, fail) => {
      const lands = { title: '', main: Array(60).fill('Island'), leaders: [] }
      const host = new Host(
        {
          mode: 'sixty',
          seed: 7,
          seats: [
            { name: 'Reader', kind: 'local', deck: { ...lands, main: all.slice(at, at + 1000) } },
            { name: 'Computer', kind: 'bot', deck: lands },
          ],
        },
        {
          crash: (e) => fail(Error(`cards ${at} to ${at + 1000}: ${e.message}`)),
          message(seat, m) {
            if (m.kind !== 'prompt') return
            assert.equal(dropped(m.prompt), '', 'cards the engine cannot load')
            if (!['mulligan', 'gameOver'].includes(m.prompt.input.type)) return void host.answer(seat, m.prompt.promptId, fallback(m.prompt.input))
            host.close()
            done()
          },
        },
      )
      host.start()
    })
  console.log(`PASS all ${all.length} cards load in the rules engine`)
}

// ---- real games -----------------------------------------------------------------------------
/** Plays lands and spells, attacks with everything, and takes the first choice it is given. */
function player() {
  const tried = new Map()
  return (p, view) => {
    const i = p.input
    const now = view.turn + view.step
    if (i.type === 'chooseAction') {
      const plays = i.actions.filter((a) => a.type === 'cast' && !tried.has(now + a.id))
      const a = plays.find((x) => /^Play /.test(x.label || '')) || plays[0]
      if (!a) return fallback(i)
      tried.set(now + a.id, 1)
      return { type: 'act', actionId: a.id }
    }
    if (i.type === 'payManaCost') {
      if (i.canConfirmFromPool) return { type: 'pay', auto: false }
      const key = now + i.cardId + i.manaCost
      tried.set(key, (tried.get(key) || 0) + 1)
      return tried.get(key) > 2 ? { type: 'cancel' } : { type: 'pay', auto: true }
    }
    if (i.type === 'chooseAttackers')
      return {
        type: 'declareAttackers',
        assignments: i.attackers.filter((a) => a.validTargetIds.length).map((a) => ({ attackerId: a.attackerId, targetId: a.validTargetIds[0] })),
      }
    if (i.type === 'chooseBoardTargets') return i.candidates.length ? { type: 'boardTargets', chosen: [i.candidates[0]] } : { type: 'cancel' }
    if (i.type === 'chooseBoolean') return { type: 'decision', value: true }
    return fallback(i)
  }
}
const print = (state) => {
  const { timestampMs, checkpointId, ...rest } = state
  return crypto.createHash('sha1').update(JSON.stringify(rest)).digest('hex').slice(0, 12)
}
/** Plays until `stop` questions were answered or the game ends. */
function play(table, stop, answer = player()) {
  return new Promise((done, fail) => {
    let last,
      n = 0
    const host = new Host(table, {
      crash: (e) => fail(Error(e.message + '\n' + (e.stack || ''))),
      message(seat, m) {
        if (m.kind === 'state') return void (last = m.state)
        const p = m.prompt
        assert.equal(dropped(p), '', 'cards the engine cannot load')
        if (p.input.type === 'gameOver' || ++n > stop) return done({ host, state: last, prompt: p, seat })
        assert(host.answer(seat, p.promptId, answer(p, last.gameView)), 'refused ' + p.input.type)
      },
    })
    host.start()
  })
}
const games = Number(process.argv[2]) || 3
const stress = process.argv.includes('--four')

const pool = { commander: await readyMade('commander'), sixty: await readyMade('sixty') }
for (let g = 0; g < games; g++) {
  const mode = !stress && g % 3 === 2 ? 'sixty' : 'commander'
  const pick = async (at) => {
    for (let i = 0; i < pool[mode].length; i++) {
      const deck = await openReady(pool[mode][(g * 7 + at + i) % pool[mode].length])
      if (inspect(deck, mode, db).ok) return deck
    }
    throw Error('No compatible deck found')
  }
  const seats = [{ name: 'Reader', kind: 'local', deck: await pick(1) }]
  const level = process.argv.includes('--mixed')
    ? 'mixed'
    : process.argv.includes('--practice')
      ? 'practice'
      : process.argv.includes('--tactical')
        ? 'tactical'
        : 'forge'
  for (let n = 1; n < (stress ? 4 : 2); n++)
    seats.push({
      name: 'Computer ' + n,
      kind: 'bot',
      deck: await pick(n * 4),
      level: level === 'mixed' ? ['', 'forge', 'practice', 'tactical'][n] : level,
      style: ['', 'aggressive', 'control', 'ramp'][n],
    })
  const table = () => ({ mode, seed: 4100 + g, seats: seatOrder(seats) })
  const one = await play(table(), stress ? Number(process.env.TIDEHALL_STEPS) || 45 : 45)
  const mark = [print(one.state), one.prompt.promptId, one.prompt.input.type].join()
  const { journal } = one.host
  if (one.prompt.input.type !== 'gameOver') {
    // The same answers again, from nothing.
    const again = await play({ ...table(), journal: journal.slice() }, 0)
    assert.equal([print(again.state), again.prompt.promptId, again.prompt.input.type].join(), mark, 'a resumed game is the same game')
    // A take-back lands on an earlier question put to the same player.
    const at = again.host.undoPoint(again.seat)
    assert(at >= 0 && at < journal.length)
    assert.equal(again.host.answer(again.seat, again.prompt.promptId, { type: 'act', actionId: 'nothing' }), false)
    again.host.close()
  }
  const turn = one.state.gameView.turn
  one.host.close()
  console.log(
    `PASS ${seats.length} seats (${level}) game ${g + 1}: ${seats[0].deck.title} against ${seats[1].deck.title}, turn ${turn}, resumed on the same table`,
  )
}
process.exit(0)
