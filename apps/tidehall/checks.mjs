import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { begin, act, view, active, botAction } from './engine.js'
import { parseList, moxUrl, fromJson, collection, plain, bundled, openRow, total, count } from './decks.js'
globalThis.fetch = async () => new Response(readFileSync(new URL('lists.bin', import.meta.url)))
await bundled()
let empty = 0,
  comm = 0,
  count60 = 0,
  totalCards = 0
for (const r of collection.rows) {
  try {
    const d = await openRow(r)
    if (r.type === 'Commander Deck') {
      assert.equal(count(d), 100)
      comm++
    }
    if (d.main.length === 60) count60++
    totalCards += total(d)
  } catch (e) {
    console.log('CHECK', r.name, e.message)
    empty++
  }
}
console.log({ comm, count60, totalCards, empty, entries: collection.rows.length })
assert(comm > 200)
assert.equal(empty, 0)
const loaded = fromJson({
  name: 'Fixture',
  boards: { mainboard: { cards: { A: { card: { name: 'Acorn' }, quantity: 60 } } } },
})
assert.equal(count(loaded), 60)
const sample = parseList(
  'Commander\n1 Ash (TDE) 5\nDeck\n2x Isle (TDE) 21\n3 Oak\n1 Night // Day\n1 Wing (C21) 7 *F*\n1 Two *CMDR*\nSIDEBOARD:\n1 Lantern\nMaybeboard\n1 Invalid',
)
assert.deepEqual(sample.leaders, ['Ash', 'Two'])
assert.equal(sample.main.length, 7)
assert.equal(sample.main[5], 'Night // Day')
assert.equal(sample.side.length, 1)
assert.deepEqual(parseList(plain(sample)), sample)
assert.throws(() => parseList('5500 Test'))
assert.throws(() => moxUrl('https://moxfield.com.example.org/decks/faked'))
assert.equal(moxUrl('https://www.moxfield.com/decks/abcd-1?abc123').id, 'abcd-1')
const p = begin('standard', [
  { id: '1', name: 'a', deck: sample },
  { id: '2', name: 'b', deck: sample },
])
const victim = view(p, '2').players[0]
assert(!victim.hand && !victim.pile && !victim.side)
assert.throws(() => act(p, '2', { type: 'next' }))
assert.throws(() => act(p, '2', { type: 'move', from: 'hand', card: p.players[0].hand[0].id, to: 'board' }))
assert.throws(() =>
  act(p, '1', { type: 'move', from: 'hand', card: p.players[0].hand[0].id, to: '__proto__' }),
)
const c = p.players[0].hand[0].id
act(p, '1', { type: 'move', from: 'hand', card: c, to: 'board', hide: true })
act(p, '1', { type: 'note', from: 'board', card: c, note: 'top-secret' })
assert(!JSON.stringify(view(p, '2')).includes('top-secret'))
act(p, '1', { type: 'flip', from: 'board', card: c })
assert(JSON.stringify(view(p, '2')).includes('top-secret'))
act(p, '1', { type: 'concede' })
assert.equal(p.winner, '2')
console.log('PASS privacy, action permissions and parsing')
let turns = []
for (let i = 0; i < 90; i++) {
  const players = Array.from({ length: 2 + (i % 3) }, (_, k) => ({
    bot: true,
    level: ['easy', 'normal', 'hard'][(i + k) % 3],
    id: 'bot' + k,
    name: 'Bot ' + k,
  }))
  const m = begin('beacon', players)
  while (!m.winner && m.number < 200) {
    const id = active(m).id
    act(m, id, botAction(m))
    for (let p of m.players) {
      assert.equal(p.hand.length, 4)
      assert.equal(p.pile.length, 32)
      assert(p.light.every((n) => n >= 0 && n < 8))
    }
  }
  assert(m.winner)
  turns.push(m.number)
}
console.log('PASS 90 complete 2-4 seat games, min/max turns', Math.min(...turns), Math.max(...turns))
