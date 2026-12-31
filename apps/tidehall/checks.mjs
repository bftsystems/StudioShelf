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

// Verify the public Challenge Link contract without opening any third-party rooms.
import { inflateSync } from 'node:zlib'
import { matchHash, route, destination, deckText, directCode } from './challenge.js'
import { validCode } from './room.js'
const ticket = crypto.randomUUID()
const invite = matchHash('commander', ticket)
assert.deepEqual(route(invite), { mode: 'commander', solo: false, ticket })
assert.equal(route('#deck'), null)
assert.throws(() => route('#duel=standard.' + ticket + '&target=foreign'))
assert.throws(() => route('#practice=standard.' + ticket))
assert.throws(() => route('#duel=unknown'))
assert(validCode(directCode(ticket)))
assert.equal(directCode(route(invite).ticket), directCode(ticket))
const userDeck = parseList(
  'About\nName Private Title\nCommander\n1 First\n1 Second\nDeck\n97 Mist\n1 Écho // Dusk\nSideboard\n2 Star\nTokens\n3 Extra',
)
const guestDeck = parseList('Commander\n1 Fourth\nDeck\n99 River')
const pairSeat = async (deck) => new URL(await destination({ mode: 'commander', deck, ticket }))
const [host, guest] = await Promise.all([pairSeat(userDeck), pairSeat(guestDeck)])
const unpack = (url, k = 'd') => inflateSync(Buffer.from(url.searchParams.get(k), 'base64url')).toString()
for (const seat of [host, guest]) {
  assert.equal(seat.origin + seat.pathname, 'https://www.moxgate.com/play')
  assert.equal(seat.searchParams.get('m'), 'strict')
  assert.equal(seat.searchParams.get('t'), ticket)
  assert(!seat.searchParams.has('od'))
  assert(!seat.searchParams.has('n'))
}
assert.notEqual(unpack(host), unpack(guest))
assert.equal(
  unpack(host),
  'Commander\n1 First\n1 Second\n\nDeck\n97 Mist\n1 Écho // Dusk\n\nSideboard\n2 Star',
)
assert.equal(unpack(guest), deckText(guestDeck))
const duel = {
  mode: 'standard',
  style: 'aggressive',
  deck: parseList('60 First'),
  opponent: parseList('60 Second'),
}
const launch = new URL(await destination(duel))
assert.equal(launch.searchParams.get('op'), 'aggressive')
assert(!launch.searchParams.has('t'))
assert.equal(unpack(launch), 'Deck\n60 First')
assert.equal(unpack(launch, 'od'), 'Deck\n60 Second')
await assert.rejects(() => destination({ ...duel, ticket }))
await assert.rejects(() => destination({ ...duel, style: 'invalid' }))
await assert.rejects(() => destination({ mode: 'commander', deck: userDeck, ticket: 'bad' }))
assert.throws(() => deckText({ ...userDeck, main: ['New\nCommander'] }))
const compress = globalThis.CompressionStream
try {
  globalThis.CompressionStream = undefined
  const text = new URL(await destination(duel))
  assert.equal(text.searchParams.get('dt'), unpack(launch))
  assert.equal(text.searchParams.get('odt'), unpack(launch, 'od'))
  const huge = { ...userDeck, main: Array.from({ length: 130 }, (_, i) => 'x'.repeat(200) + i) }
  await assert.rejects(() => pairSeat(huge))
} finally {
  globalThis.CompressionStream = compress
}
console.log('PASS invitations, private links, deck sections, two seats, bots, compatibility and size limits')

// Use made-up labels to check that only expected fields survive deck import.
const direct = fromJson(
  {
    name: 'Harbor',
    boards: {
      mainboard: {
        cards: {
          one: {
            quantity: 60,
            card: {
              name: 'Windwatch',
              mana_cost: '{2}{U}',
              colors: ['U'],
              type_line: 'Creature — Sailor',
              power: 2,
              toughness: 3,
              set: 'tde',
              cn: '41',
              keywords: ['Test tag'],
              oracle_text: 'unrelated text',
              art: 'unrelated image',
            },
          },
        },
      },
    },
  },
  '',
  'https://moxfield.com/decks/test-ID',
)
assert.deepEqual(direct.facts.Windwatch, [
  'Creature',
  '{2}{U}',
  '2/3',
  'U',
  'Sailor',
  'TDE 41',
  'Moxfield',
  'Test tag',
])
assert(!JSON.stringify(direct).includes('unrelated'))
assert.equal(parseList(plain(direct)).facts.Windwatch[5], 'TDE 41')
const match = begin('standard', [
  { id: 'a', name: 'A', deck: direct },
  { id: 'b', name: 'B', deck: loaded },
])
const [mine, theirs] = match.players
assert(!JSON.stringify(view(match, 'b')).includes('test-ID'))
const [first, second, third] = mine.hand
act(match, 'a', { type: 'move', from: 'hand', card: first.id, to: 'board', hide: true })
const concealed = view(match, 'b').players[0].board[0]
assert(!concealed.facts)
assert.equal(concealed.name, 'Face down')
assert.throws(() =>
  act(match, 'a', { type: 'point', target: 'b', source: first.id, card: theirs.hand[0].id }),
)
act(match, 'a', { type: 'point', target: 'b', source: first.id })
assert(!JSON.stringify(view(match, 'b')).includes('Windwatch'))
act(match, 'a', { type: 'flip', from: 'board', card: first.id })
assert.deepEqual(view(match, 'b').players[0].board[0].facts, direct.facts.Windwatch)
act(match, 'a', { type: 'turn', from: 'board', card: first.id })
act(match, 'a', { type: 'move', from: 'hand', card: second.id, to: 'board', before: first.id })
act(match, 'a', { type: 'move', from: 'board', card: first.id, to: 'board', before: second.id })
assert.equal(mine.board[0].id, first.id)
assert(mine.board[0].turned)
assert(!match.focus)
act(match, 'a', { type: 'move', from: 'hand', card: third.id, to: 'row' })
act(match, 'b', { type: 'point', target: 'a', card: third.id })
assert.equal(view(match, 'b').focus.card, third.id)
assert.throws(() => act(match, 'b', { type: 'phase', index: 3 }))
assert.throws(() => act(match, 'a', { type: 'phase', index: -1 }))
act(match, 'a', { type: 'phase', index: 2 })
assert.equal(view(match, 'b').phase, 2)
act(match, 'a', { type: 'next' })
assert(!match.focus)
assert.equal(match.phase, 0)
console.log('PASS factual imports, printing, private views, targeting, card ordering and turn markers')

// The public view must round inward, including fractional pixels at odd resolutions.
import { region } from './live-share.js'
import { invitation } from './live-link.js'
const room = crypto.randomUUID(),
  key = crypto.randomUUID()
assert.deepEqual(invitation('#join=' + room + '&key=' + key + '&format=standard'), {
  room,
  key,
  format: 'standard',
  deck: '',
})
assert.throws(() => invitation('#join=' + room))
assert.throws(() => invitation('#join=unknown&key=' + key))
assert.throws(() => invitation('#format=bad'))
assert.throws(() => region(1024, 768, [55, 55, 0, 0]))
for (const [w, h] of [
  [3839, 2159],
  [1278, 954],
  [817, 503],
  [1200, 740],
  [1280, 720],
]) {
  for (const [t, b, l, r] of [
    [0, 0, 0, 0],
    [5, 34, 3, 3],
    [28, 44, 7, 29],
    [27, 58, 29, 56],
  ]) {
    const box = region(w, h, [t, b, l, r])
    assert(box.x >= (w * l) / 100 && box.y >= (h * t) / 100)
    assert(box.x + box.width <= (w * (100 - r)) / 100)
    assert(box.y + box.height <= (h * (100 - b)) / 100)
    assert(box.outW <= 1920 && box.outH <= 1200)
    assert.equal((box.outW % 2) + (box.outH % 2), 0)
  }
}
console.log('PASS private invitation parsing and crop boundaries')

import { faceMessage } from './room.js'
const nested = fromJson({
  data: {
    name: 'Test',
    boards: {
      mainboard: {
        cards: {
          K: {
            quantity: 4,
            card: {
              name: 'Sun // Moon',
              collectorNumber: '003',
              set: { code: 'day' },
              card_faces: [
                {
                  type_line: 'Creature — Sailor',
                  manaCost: '{U}',
                  colors: ['U'],
                  power: 0,
                  toughness: 2,
                  keywords: ['Wave'],
                },
              ],
            },
          },
        },
      },
    },
  },
})
assert.deepEqual(nested.facts['Sun // Moon'], [
  'Creature',
  '{U}',
  '0/2',
  'U',
  'Sailor',
  'DAY 003',
  'Moxfield',
  'Wave',
])
const artwork = { text: 'A custom reference', whole: false, image: '' }
const placement = { type: 'move', from: 'board', card: first.id, to: 'board', spot: [123, 450] }
assert.throws(() => act(match, 'a', { ...placement, spot: [-1, 450] }))
assert.throws(() => act(match, 'a', { ...placement, spot: [0, Number.NaN] }))
assert.throws(() => act(match, 'a', { ...placement, to: 'pile' }))
act(match, 'a', placement)
assert.deepEqual(view(match, 'b').players[0].board.at(-1).spot, [123, 450])
assert.ok(faceMessage(match, 'a', first.id, artwork))
assert.equal(faceMessage(match, 'b', first.id, artwork), undefined)
assert.equal(faceMessage(match, 'a', mine.hand[0].id, artwork), undefined)
assert.equal(
  faceMessage(match, 'a', first.id, { ...artwork, image: 'https://example.org/card.jpg' }),
  undefined,
)
act(match, 'a', { type: 'flip', from: 'board', card: first.id })
assert.equal(faceMessage(match, 'a', first.id, artwork), undefined)
const hidden = view(match, 'b').players[0].board.at(-1)
assert.deepEqual(hidden.spot, placement.spot)
assert.equal(hidden.name, 'Face down')
assert.equal(hidden.facts, undefined)
act(match, 'a', { type: 'tidy' })
assert(!first.spot && first.turned && first.down)
console.log('PASS nested deck data, placement bounds, tidy, face ownership and concealment')

// Passing prepares exactly the incoming seat. Re-rendering and moving a turn
// marker must not draw twice, and a pass with pending cards is explicit.
const pair = [
  { id: 'one', name: 'One', deck: loaded },
  { id: 'two', name: 'Two', deck: loaded },
]
const assisted = begin('standard', pair, { assist: true, hand: 5 })
const [one, two] = assisted.players
const toTable = two.hand[0].id
act(assisted, 'two', { type: 'move', from: 'hand', to: 'board', card: toTable })
act(assisted, 'two', { type: 'turn', from: 'board', card: toTable })
act(assisted, 'two', { type: 'peek', n: 3 })
act(assisted, 'one', { type: 'move', from: 'hand', to: 'queue', card: one.hand[0].id })
assert.throws(() => act(assisted, 'one', { type: 'next' }))
assert.equal(assisted.number, 1)
assert.equal(two.hand.length, 4)
act(assisted, 'one', { type: 'next', confirmPending: true })
assert.equal(two.hand.length, 5)
assert.equal(two.board[0].turned, false)
assert.equal(two.peek, undefined)
act(assisted, 'two', { type: 'phase', index: 1 })
assert.equal(view(assisted, 'one').players[1].held, 5)
assert.equal(view(assisted, 'one').players[1].hand, undefined)
const solo = begin('standard', pair.slice(0, 1), { assist: true, hand: 0 })
solo.players[0].pile.length = 0
act(solo, 'one', { type: 'next' })
assert.equal(solo.players[0].hand.length, 0)
assert.match(solo.log.at(-1).what, /empty library/)
console.log('PASS assisted turns, hidden draws, pending stack, and empty library')

{
  const { parseForgeLink, forgeList, forgeDestination, network } = await import('./forge-link.js')
  const token = '0123456789abcdef'.repeat(2)
  const host = 'http://100.68.30.42:36743'
  const raw = host + '/?token=' + token
  const guest = host + '/tidehall.html?token=' + token
  const list = parseList('Commander\n1 Wind Mariner\nDeck\n2 Stone Lighthouse\nSideboard\n1 Bosun')
  assert.equal(parseForgeLink(raw).hostname, '100.68.30.42')
  assert.equal(network('localhost'), 'local')
  assert.equal(network('100.68.30.42'), 'vpn')
  assert.equal(network('192.168.1.3'), 'lan')
  assert.equal(network('100.128.30.42'), 'other')
  assert.match(
    forgeList(list),
    /\[Commander\]\n1 Wind Mariner\n\[Main\]\n2 Stone Lighthouse\n\[Sideboard\]\n1 Bosun/,
  )
  const seat = new URL(forgeDestination(raw, true, 'commander', list))
  assert.equal(seat.origin, 'http://localhost:36743')
  assert.equal(seat.search, '?token=' + token)
  const fields = new URLSearchParams(seat.hash.slice(1))
  assert.equal(fields.get('invite'), host)
  assert.equal(fields.get('deck'), forgeList(list))
  assert.equal(forgeDestination(guest, false, 'standard'), guest + '#mode=standard')
  assert.equal(forgeDestination(guest + '#mode=standard', false, 'standard'), guest + '#mode=standard')
  for (const bad of [
    host,
    raw + '&redirect=https://other.example',
    raw + '#invalid',
    raw + '0',
    'file:///etc',
    'javascript:alert(1)',
    'https://user@site.test/?token=' + token,
    host + '/other?token=' + token,
  ]) {
    assert.throws(() => parseForgeLink(bad))
  }
  assert.throws(() => forgeDestination(raw, false, 'beacon'))
  assert.throws(() => forgeList({ ...list, main: ['name\n[Sideboard]'] }))
  console.log('PASS Forge Web link validation, private guest join, deck transfer and format separation')
}

// Deck coverage is informational. Tests use invented labels and mocked fetches.
import { CardIndex } from './deck-check.js'
import { gunzipSync } from 'node:zlib'
{
  const db = new CardIndex()
  const facts = ['Unit', '', '', '', '', '', 'Scryfall', 'Moon sail', 2, '', 'NL', 'test', []]
  db.install({ 'Star // Lantern': facts, Quiet: [...facts.slice(0, 7), '', ...facts.slice(8)] })
  const test = fromJson({
    boards: {
      mainboard: {
        cards: [
          {
            quantity: 30,
            card: { name: 'Star', keywords: ['Moon sail'], card_faces: [{}, { keywords: ['Turn back'] }] },
          },
          { quantity: 1, card: { name: 'Quiet' } },
        ],
      },
      commanders: { cards: [{ card: { name: 'STAR' } }] },
      sideboard: { cards: [{ card: { name: 'Star//Lantern' } }] },
      tokens: { cards: [{ card: { name: 'Missing', keywords: ['New tag'] } }] },
      schemes: { cards: [{ card: { name: 'Quiet' } }] },
      planes: { cards: [{ card: { name: 'Quiet' } }] },
    },
  })
  const report = db.scan(test, 'commander')
  assert.equal(report.rows.length, 4)
  assert.deepEqual(report.rows[0].sections, { main: 30, leaders: 1 })
  assert.deepEqual(report.rows[1].sections, { main: 1, planes: 1, schemes: 1 })
  assert.deepEqual(report.rows[1].labels, [])
  assert.equal(report.rows[2].status, 'Legal')
  assert.equal(db.scan(test, 'standard').rows[2].status, 'Not legal')
  assert.deepEqual(report.missing, ['Missing'])
  assert.deepEqual(
    report.fresh.map((c) => c.tag),
    ['New tag', 'Turn back'],
  )
  assert(report.review && report.rows[0].issues.some((s) => s.includes('Only in import')))
  assert.equal(new CardIndex().scan(test, 'commander').keywords[0].known, null)
  assert.equal(db.scan(parseList('1 Quiet'), 'commander').review, false)
  const fake = parseList('1 Unsupported')
  fake.facts = { Unsupported: facts }
  assert.deepEqual(db.scan(fake, 'commander').missing, ['Unsupported'])
  const original = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, opts) => {
    assert.equal(url, 'https://api.scryfall.com/cards/collection')
    assert.equal(opts.credentials, 'omit')
    assert.equal(opts.referrerPolicy, 'no-referrer')
    const names = JSON.parse(opts.body).identifiers.map((id) => id.name)
    calls.push(names)
    const data = names
      .filter((n) => n !== 'Skip')
      .map((name) => ({
        name: name === 'Star' ? 'Star // Lantern' : name,
        object: 'card',
        keywords: ['Moon sail', 'Sky bells'],
        type_line: 'Unit',
        legalities: { commander: 'legal', standard: 'banned' },
        card_faces:
          name === 'Star'
            ? [
                { name: 'Star', type_line: 'Unit' },
                { name: 'Lantern', type_line: 'Ship' },
              ]
            : undefined,
        oracle_text: 'discard me',
        image_uris: { large: 'discard me' },
      }))
    return Response.json({ object: 'list', data })
  }
  try {
    await Promise.all([db.refresh(['Star // Lantern', 'Missing', 'Missing']), db.refresh(['Missing'], true)])
    assert.deepEqual(calls, [['Star', 'Missing']])
    assert.equal(db.get('Star//Lantern')[12][0][0], 'Lantern')
    assert(!JSON.stringify(db.get('Star//Lantern')).includes('discard me'))
    assert.equal(db.status('Missing', 'standard'), 'Banned')
    const updated = db.scan(test, 'commander')
    assert.equal(updated.missing.length, 0)
    assert(updated.fresh.some((k) => k.tag === 'Sky bells'))
    assert(updated.rows[2].issues.includes('Keywords changed since snapshot'))
    assert(updated.rows[3].issues.includes('New card since snapshot'))
    assert.deepEqual(await db.refresh(['Skip', 'Star // Other']), ['Skip', 'Star // Other'])
    assert(!db.live('Star // Other'))
    await db.refresh(Array.from({ length: 142 }, (_, i) => 'Fixture ' + i))
    assert.deepEqual(
      calls.slice(-3).map((c) => c.length),
      [70, 70, 2],
    )
    const before = calls.length
    await db.refresh(['Skip'], true)
    assert.equal(calls.length, before)
    let tries = 0
    globalThis.fetch = async () => {
      tries++
      return new Response('', { status: 429 })
    }
    await assert.rejects(db.refresh(['Limit']), /paused/)
    await assert.rejects(db.refresh(['Second']), /paused/)
    await db.settled()
    assert.equal(tries, 1)
    assert.equal(db.status('Quiet', 'commander'), 'Legal')
  } finally {
    globalThis.fetch = original
  }
  console.log(
    'PASS deck review, unknown tags, all sections, exact matching, batches, API limits and data minimization',
  )
}
{
  const db = new CardIndex()
  db.install(JSON.parse(gunzipSync(readFileSync(new URL('traits.bin', import.meta.url)))))
  let checked = 0
  for (const item of collection.rows) {
    const d = await openRow(item)
    const result = db.scan(d, item.type === 'Commander Deck' ? 'commander' : 'standard')
    const copies = result.rows.reduce((n, r) => n + Object.values(r.sections).reduce((v, m) => v + m, 0), 0)
    assert.equal(copies, total(d))
    checked += copies
  }
  assert.equal(checked, totalCards)
  console.log('PASS all ' + collection.rows.length + ' products, ' + checked + ' card entries accounted for')
}
