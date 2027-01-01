import { tell } from './story.js'
// Offline browser-engine integration tests. Require real Forge events before
// declaring a mechanic supported. Run on every candidate and scheduled check.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import '../tools/node-platform.mjs'
import { indexView } from './table.js'
import { tableCues } from './cues.js'
import { Host } from './host.js'
import { check, fallback } from './answers.js'
import { catalogue, inspect } from './compat.js'
import { findCards } from './engine.js'
import { fold } from './names.js'
import { version } from './version.js'

const read = (name) => readFileSync(new URL('../' + name, import.meta.url))
const hash = createHash('sha256')
for (const name of ['forge.js', 'forge.bin', 'forge-tail.bin', 'cards.bin', 'common.bin', 'adapted.json', 'left-out.json']) hash.update(read('engine/' + name))
assert.equal(hash.digest('hex').slice(0, 10), version, 'Rebuild or restamp the complete engine release')
import { paperEmpower as names } from './empower-list.js'
assert.equal(new Set(names).size, 35)
const db = await catalogue()
const deck = (main, side = []) => ({ main, side, leaders: [] })
const result = inspect(deck(names), 'sixty', db)
assert(result.ok, JSON.stringify(result))
const { found, missing } = await findCards([...names, 'All Good Things...'])
assert.equal(found.get(fold('All Good Things...'))?.name, 'All Good Things . . .')
assert.deepEqual(missing, [])
for (const name of names) {
  const script = found.get(fold(name))?.script
  assert.match(script, /\b(?:DB|SP|AB)\$ Empower\b/, name)
  assert.doesNotMatch(script, /TideEmpower/, name)
}
console.log('PASS', names.length, 'paper Empower cards and native scripts ·', version)
const start = { type: 'chooseStartingPlayer', playerIds: ['player-0', 'player-1'] }
assert(check(start, fallback(start)))
assert(!check(start, { type: 'chooseStartingPlayerDecision', playerId: 'player-2' }))

// The same actual seat transport, private views and validation as a live table.
async function run(spell, side, observe) {
  const seats = [
    { name: 'A', kind: 'local', deck: deck([...Array(40).fill('Mountain'), ...Array(20).fill(spell)], side) },
    { name: 'B', kind: 'local', deck: deck(Array(60).fill('Island')) },
  ]
  for (const s of seats) assert(inspect(s.deck, 'sixty', db).ok)
  let host, stop, count = 0
  const tried = new Set()
  const views = []
  const events = []
  const history = []
  try {
    await new Promise((resolve, reject) => {
      stop = setTimeout(() => reject(Error('Timeout testing ' + spell)), 120000)
      host = new Host({ mode: 'sixty', seed: 4101, seats }, {
        crash: (e) => reject(Error(e.message)),
        message(seat, m) {
          try {
            if (m.kind === 'state') {
              const prev = views[seat]
              const view = views[seat] = m.state.gameView
              if (seat && prev) history.push(...tell(prev, view, 'player-1').lines.filter(Array.isArray))
              if (!seat && prev) events.push(...tableCues(prev, view, 'player-0', indexView(prev), indexView(view)))
              if (seat === 1 && view.turn <= 1) assert(!JSON.stringify(view).includes(side[0]), 'private sideboard leaked')
              if (!seat && observe(view)) resolve()
              return
            }
            const { promptId, input: i } = m.prompt
            const view = views[seat]
            assert(++count < 250 && view.turn < 11 && i.type !== 'gameOver', 'Missing expected result for ' + spell)
            let out = fallback(i)
            if (!seat && i.type === 'chooseAction') {
              const key = (a) => view.turn + view.step + a.id
              const casts = i.actions.filter((a) => a.type === 'cast' && !tried.has(key(a)))
              const a = casts.find((x) => /^Play /.test(x.label)) || casts[0]
              if (a) {
                tried.add(key(a))
                out = { type: 'act', actionId: a.id }
              }
            } else if (i.type === 'payManaCost') {
              const key = [view.turn, view.step, i.cardId, i.manaCost].join('/')
              out = i.canConfirmFromPool ? { type: 'pay', auto: false } :
                tried.has(key) ? { type: 'cancel' } : { type: 'pay', auto: true }
              tried.add(key)
            } else if (i.type === 'chooseBoolean') out = { type: 'decision', value: true }
            else if (i.type === 'chooseCards') {
              const pick = i.cards.find((c) => c.identity?.name === 'Divination')
              if (pick) out = { type: 'chooseCardsDecision', chosenCardIds: [pick.id] }
            }
            assert(host.answer(seat, promptId, out), 'Rejected ' + i.type + ' for ' + spell)
          } catch (e) {
            reject(e)
          }
        },
      })
      host.start().catch(reject)
    })
  } finally {
    clearTimeout(stop)
    host?.close()
  }
  const named = (part) => part?.card?.identity?.name === spell
  assert(history.some((line) => line.includes(' casts ') && line.some(named)), 'Public cast missing from opponent history')
  if (spell === 'Way of the Pyromancer')
    assert(history.some((line) => named(line[0]) && line[0].ability?.includes('empower') && line[1].startsWith(' triggers')), 'Missing ability source')
  return events
}
let first
const feedback = await run('Way of the Pyromancer', [...names.filter((n) => n !== 'Way of the Pyromancer'), 'All Good Things...'], (view) => {
  const jaces = view.zones.filter((z) => z.zone === 'battlefield').flatMap((z) => z.cards || [])
    .filter((c) => c.identity?.tokenScript === 'u_empower_jace')
  if (!jaces.length) return false
  assert.equal(jaces.length, 1)
  const [token] = jaces
  assert.equal(token.controllerId, 'player-0')
  if (token.counters?.Loyalty === 2) first ||= token.id
  if (token.counters?.Loyalty !== 4) return false
  assert.equal(token.id, first, 'Empower must reuse the existing token')
  return true
})
for (const kind of ['draw','turn','mana','cast','ability','enter','token','counter'])
  assert(feedback.some((c) => c.kind === kind), 'Missing cue for ' + kind)
assert.equal(feedback.filter((c) => c.kind === 'cast').length, 2, 'Triggered abilities do not replay cast cues')
assert(feedback.some((c) => c.kind === 'counter' && c.at === first && c.delta === 2))
console.log('PASS action feedback from real engine frames')
console.log('PASS Empower created one token and increased its loyalty from 2 to 4')
await run('Burning Wish', ['Divination'], (view) =>
  view.zones.some((z) => z.zone === 'hand' && z.ownerId === 'player-0' && z.cards?.some((c) => c.identity?.name === 'Divination')))
console.log('PASS a sideboard spell moved the chosen card to hand')
