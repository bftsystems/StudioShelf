import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import '../tools/node-platform.mjs'
import { catalogue, inspect, checkDeck, options, replaceCard } from './compat.js'
import { Guest } from './net.js'
import { publicFrame } from './viewer.js'
import { key } from './cards.js'
const memory = new Map()
globalThis.localStorage = { getItem: (k) => memory.get(k), setItem: (k, v) => memory.set(k, v) }
globalThis.fetch = async (url) => {
  if (String(url).includes('api.scryfall')) throw Error('Offline test')
  return new Response(readFileSync(new URL('../lists.bin', import.meta.url)))
}
const lib = await import('./decklib.js')
const { listText } = await import('./library.js')
const { sample } = await import('./studio.js')
const db = await catalogue()
const problem = 'Unimplemented Test Card'
const deck = lib.tidy(lib.parseList('Deck\n59 Island\n1 ' + problem + '\n\nSideboard\n3 Plains (M21) 260', 'A deck'))
const { report, deck: same, blocked } = await lib.playable(deck, 'sixty')
assert(blocked)
assert.equal(same.main[59], problem)
assert.equal(report.issues.length, 1)
const issue = report.issues[0]
const rows = options(db, deck, 'sixty', issue).slice(0, 5)
assert.equal(new Set(rows.map((c) => c.name)).size, 5)
assert(
  rows.every((r) => /^U*$/.test(r.id)),
  JSON.stringify(rows.map((r) => [r.name, r.id])),
)
for (const r of rows) assert((await checkDeck(replaceCard(deck, issue, r.name), 'sixty')).ok)
const fixed = replaceCard(deck, issue, 'Island')
assert.equal(fixed.main.length, 60)
assert.equal(deck.main[59], problem)
assert.equal(sample(fixed.main).length, 7)
const allProblems = [
  'A totally unknown test card',
  ...Object.keys(JSON.parse(readFileSync(new URL('../engine/left-out.json', import.meta.url)))),
  ...JSON.parse(readFileSync(new URL('../engine/adapted.json', import.meta.url))),
]
for (const bad of allProblems) {
  for (const z of ['main', 'leaders', 'side']) {
    const d = { ...fixed, [z]: [...fixed[z], bad] }
    assert(!inspect(d, z === 'leaders' ? 'commander' : 'sixty', db).ok, bad + ' in ' + z)
  }
}
const cmd = { ...fixed, leaders: ['Hakbal of the Surging Soul'], main: [...Array(98).fill('Island'), problem] }
const candidates = options(db, cmd, 'commander', inspect(cmd, 'commander', db).issues[0]).slice(0, 5)
assert.equal(candidates.length, 5)
assert(candidates.every((x) => /^[GU]*$/.test(x.id)))
console.log('PASS strict compatibility', allProblems.length, 'exceptions across three zones, five replacements, original deck preserved')
const sent = []
const guest = Object.assign(Object.create(Guest.prototype), { linked: true, wire: { send: (m) => sent.push(m) } })
assert(!(await guest.confirmDeck(deck, 'sixty')).ok)
assert.equal(sent.length, 0)
const canceled = guest.confirmDeck(fixed, 'sixty')
guest.unready()
assert.equal(await canceled, null)
const stale = guest.confirmDeck(fixed, 'sixty')
guest.wire = { send: (m) => sent.push(m) }
assert.equal(await stale, null)
assert.deepEqual(
  sent.map((m) => m.t),
  ['unready'],
)
assert((await guest.confirmDeck(fixed, 'sixty')).ok)
assert.equal(guest.deck, fixed)
assert.deepEqual(sent.at(-1).deck.side, fixed.side)
guest.unready()
assert.equal(guest.deck, null)
assert((await guest.confirmDeck(fixed, 'sixty')).ok)
assert.deepEqual(
  sent.map((m) => m.t),
  ['unready', 'deck', 'unready', 'deck'],
)
console.log('PASS guest Ready, cancellation, reconnect and card verification')
const saved = lib.saveDeck(fixed)
const next = lib.tidy(lib.parseList(listText(saved), 'Edited'))
assert.deepEqual(next.side, saved.side)
assert.deepEqual(next.prints, saved.prints)
lib.saveDeck({ ...next, id: saved.id })
assert.equal(JSON.parse(memory.get('th3:versions:' + saved.id))[0].d.title, 'A deck')
lib.keepDeck('sixty', saved)
assert.deepEqual(await lib.lastDeck('sixty'), lib.tidy(saved))
assert.deepEqual(lib.myDecks()[0].side, fixed.side)
console.log('PASS sideboard, printings, versions and selected deck')
assert(db.get('island').basic)
assert(inspect(fixed, 'standard', db).ok)
assert(!inspect({ ...fixed, side: Array(16).fill('Plains') }, 'standard', db).ok)
assert(!inspect({ ...fixed, main: Array(59).fill('Island') }, 'standard', db).ok)
assert(!inspect({ ...fixed, side: ['Sol Ring'] }, 'standard', db).ok)
assert(!(await checkDeck(fixed, 'standard')).ok, 'fails closed when current legality unavailable')
for (const row of await lib.readyMade('standard')) {
  const d = await lib.openReady(row)
  const result = inspect(d, 'standard', db)
  assert(result.ok, JSON.stringify(result))
  assert(!inspect({ ...d, side: [d.main.at(-1)] }, 'standard', db).ok)
}
const hidden = { identity: { name: 'Hidden information' } }
const board = publicFrame({
  turn: 1,
  step: 'main1',
  players: [{ id: 'p', name: 'You' }],
  zones: ['hand', 'library', 'battlefield', 'command', 'graveyard', 'exile'].map((zone) => ({
    ownerId: 'p',
    zone,
    cards: [{ ...hidden, faceDown: !['hand', 'library'].includes(zone) }],
  })),
  stack: [],
  secret: 'Hidden information',
})
assert(!JSON.stringify(board).includes('Hidden information'))
console.log('PASS format checks, starters and privacy of spectator feed')
const imported = lib.tidy(
  lib.parseList(
    JSON.stringify({
      name: 'Moxfield export',
      boards: {
        mainboard: { cards: { x: { quantity: 60, card: { name: 'Island', set: 'm21', cn: '265' } } } },
        sideboard: { cards: { y: { quantity: 2, card: { name: 'Plains' } } } },
      },
    }),
  ),
)
assert.equal(imported.side.length, 2)
assert.equal(imported.main.length, 60)
assert.deepEqual(imported.prints.Island, ['m21', '265'])
console.log('PASS Moxfield JSON import')

const { pricesFor, editCopy } = await import('./copies.js')
const { samePool } = await import('./sideboard.js')
const { importCounts, missingFrom } = await import('./collection.js')
const mixed = lib.tidy(
  lib.parseList('Deck\n2 Island (M21) 265 *F*\n1 Island (BRO) 271\n1 Island\n56 Forest\n\nSideboard\n2 Plains [M21:260]\n1 Island (M21) 266 *E*'),
)
const trip = lib.tidy(lib.parseList(listText(mixed)))
assert.deepEqual(pricesFor(mixed), pricesFor(trip))
assert.equal(pricesFor(trip)[0].finish, 'F')
assert.equal(pricesFor(trip).at(-1).finish, 'E')
assert.equal(pricesFor(trip)[3].set, undefined)
const match = editCopy(editCopy(trip, 'main', 1, 'Island', 'side'), 'side', 0, 'Plains', 'main')
assert(samePool(trip, match))
assert(!samePool(trip, editCopy(match, 'side', 0, 'Mountain')))
assert.equal(match.main.length, 60)
assert.equal(pricesFor(match).at(-1).finish, 'F')
const moxtwo = lib.tidy(
  lib.parseList(
    JSON.stringify({
      boards: {
        mainboard: {
          cards: [
            { quantity: 2, card: { name: 'Island', set: 'm21', cn: 265 }, finish: 'foil' },
            { quantity: 1, card: { name: 'Island', set: 'bro', cn: '271' } },
          ],
        },
      },
    }),
  ),
)
assert.equal(listText(moxtwo), 'Deck\n2 Island (M21) 265 *F*\n1 Island (BRO) 271')
const owned = importCounts('{"Island":3,"Forest":56,"Plains":2}', db)
assert.deepEqual(missingFrom(trip, owned), [{ name: 'Island', have: 3, need: 5 }])
assert.throws(() => importCounts('{"Island":-1}', db))
const wantsBoard = lib.tidy(lib.parseList('Deck\n59 Island\n1 Burning Wish\n\nSideboard\n1 Divination'))
const problemBoard = inspect(wantsBoard, 'sixty', db)
assert(problemBoard.ok)
assert(!inspect({ ...wantsBoard, side: ['Lurrus of the Dream-Den'] }, 'sixty', db).ok)
assert(inspect({ ...wantsBoard, side: [] }, 'sixty', db).ok)
assert(inspect({ ...wantsBoard, main: [...Array(59).fill('Island'), 'Cram Session'], side: ['Environmental Sciences'] }, 'sixty', db).ok)
assert(inspect({ ...wantsBoard, main: [...Array(59).fill('Island'), 'Cram Session'], side: ['Divination'] }, 'sixty', db).ok)
console.log('PASS mixed editions, finishes, backups, missing quantities and sideboard swaps')

const commander = (leaders, other = [], land = 'Island') =>
  inspect({ leaders, main: [...other, ...Array(100 - leaders.length - other.length).fill(land)], side: [] }, 'commander', db)
const lead = ['Hakbal of the Surging Soul']
assert(commander(lead).ok)
assert(!commander(lead, ['Mountain']).ok)
assert(!commander(lead, ['Sol Ring', 'Sol Ring']).ok)
assert(!commander(lead, ['Black Lotus']).ok)
assert(!commander(['Sol Ring']).ok)
assert(!commander([...lead, 'Talrand, Sky Summoner']).ok)
assert(commander(['Tymna the Weaver', 'Thrasios, Triton Hero']).ok)
assert(commander(['Wilson, Refined Grizzly', 'Shameless Charlatan']).ok)
assert(commander(['The Fourth Doctor', 'Clara Oswald']).ok)
assert(commander(['Sylvia Brightspear', 'Khorvath Brightflame'], [], 'Plains').ok)
assert(!inspect({ ...fixed, side: [], leaders: lead }, 'commander', db).ok)
assert((await checkDeck(await lib.lastDeck('commander'), 'commander')).ok)
for (const mode of ['pioneer', 'modern', 'standard']) {
  assert(!inspect({ ...fixed, side: Array(16).fill('Island') }, mode, db).ok)
  assert(!inspect({ ...fixed, main: [...fixed.main, ...Array(5).fill('Llanowar Elves')] }, mode, db).ok)
  assert(!(await checkDeck(fixed, mode)).ok)
}
console.log('PASS Commander pairs, singleton, size, bans, colors and all competitive formats')
const { pilot } = await import('./pilot.js')
const ai = pilot({ level: 'tactical' }),
  easy = pilot({ level: 'practice' })
const state = {
  players: [
    { id: 'me', life: 20 },
    { id: 'other', life: 6 },
  ],
  stack: [],
  turn: 1,
  step: 'main1',
  zones: [{ ownerId: 'me', zone: 'hand', cards: Array(7).fill({ types: ['Land'] }) }],
}
assert.equal(ai({ type: 'mulligan', mulliganCount: 0 }, state, 'me').keep, false)
assert.equal(easy({ type: 'mulligan', mulliganCount: 0 }, state, 'me').keep, true)
for (const [intent, id] of [
  ['draw', 'me'],
  ['damage', 'other'],
]) {
  const result = ai(
    { type: 'chooseBoardTargets', intent, candidates: state.players.map((p) => ({ id: p.id, kind: 'player' })), chosenTargets: 0, minTargets: 1 },
    state,
    'me',
  )
  assert.equal(result.chosen[0].id, id)
}
console.log('PASS practice and tactical decisions')
