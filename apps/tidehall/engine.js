import { clean } from './decks.js'

export const formats = { commander: 'Commander', standard: 'Standard', beacon: 'Beacon Run' }
export const areas = {
  hand: 'Hand',
  board: 'Battlefield',
  row: 'Lands',
  pile: 'Library',
  discard: 'Graveyard',
  out: 'Exile',
  leaders: 'Command',
  side: 'Sideboard',
  queue: 'Stack',
}
export const validSpot = (a) =>
  Array.isArray(a) && a.length === 2 && [a[0], a[1]].every((x) => Number.isInteger(x) && x >= 0 && x <= 1000)
export const shared = ['board', 'row', 'out', 'discard', 'leaders', 'queue']
export const lanes = ['Reef', 'Harbor', 'Summit']
export const signals = [
  { name: 'Fair wind', icon: 'wind', color: '#81ddc7', base: 3, desc: 'Advance 3.' },
  { name: 'Undertow', icon: 'waves', color: '#8ac6ff', base: 2, desc: 'Advance 2. Rivals here lose 2.' },
  {
    name: 'Star chart',
    icon: 'star',
    color: '#d6b4ff',
    base: 2,
    desc: 'Advance 2. Gain 1 in both other lanes.',
  },
  {
    name: 'Full sail',
    icon: 'sailboat',
    color: '#ffc486',
    base: 2,
    desc: 'Advance 4 if behind here, otherwise 2.',
  },
  {
    name: 'Breakwater',
    icon: 'shield',
    color: '#a7c4f8',
    base: 2,
    desc: 'Advance 2. Protect this lane until your next turn.',
  },
  { name: 'Sunrise', icon: 'sun', color: '#fee094', base: 4, desc: 'Advance 4.' },
]
export const isRace = (s) => s.mode === 'beacon'
export const active = (s) => s.players[s.turn]
export const player = (s, id) => s.players.find((p) => p.id === id)
export const trim = (str, len = 32) =>
  typeof str === 'string'
    ? str
        .trim()
        .replace(/[\u0000-\u001f]/g, ' ')
        .slice(0, len)
    : ''
const list = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
const random = (n) => Math.floor(Math.random() * n)
function shuffle(a) {
  for (let i = a.length - 1; i > 0; --i) {
    let j = random(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
function requireOk(v, msg = 'That action is unavailable.') {
  if (!v) throw Error(msg)
}
function note(s, name, what, chat = false) {
  s.log.push({ name, what, chat, i: s.seq++ })
  if (s.log.length > 85) s.log.shift()
}
function take(p, n) {
  p.hand.push(...p.pile.splice(0, n))
}
function deal(s, d) {
  return d.map((name) => ({ id: 'c' + ++s.uid, name }))
}
export function begin(mode, people, opts = {}) {
  requireOk(Object.hasOwn(formats, mode) && people.length >= 1 && people.length <= 4)
  requireOk(new Set(people.map((p) => p.id)).size === people.length)
  const race = mode === 'beacon'
  requireOk(!race || people.length >= 2)
  const s = { mode, uid: 0, number: 1, seq: 0, step: 0, log: [], turn: 0, winner: '', players: [], goal: 3 }
  if (!race) s.assist = opts.assist === true
  for (const person of people) {
    const { id, bot, level } = person
    const p = {
      id,
      name: trim(person.name, 22) || 'Guest',
      bot: !!bot,
      level,
      folded: false,
      hand: [],
      pile: [],
    }
    if (race) {
      Object.assign(p, { light: [0, 0, 0], shield: -1, score: 0 })
      const stock = [0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5]
      p.pile = shuffle(list(36, (i) => ({ id: 'c' + ++s.uid, kind: stock[i % stock.length] })))
      take(p, 4)
    } else {
      requireOk(!p.bot)
      const deck = clean(person.deck)
      const size = opts.hand ?? 7
      const life = opts.life ?? (mode === 'commander' ? 40 : 20)
      requireOk(
        Number.isInteger(size) &&
          size >= 0 &&
          size <= 20 &&
          Number.isInteger(life) &&
          life >= 1 &&
          life <= 999,
      )
      Object.assign(p, {
        deck: deck.title,
        source: deck.url,
        tokens: [...new Set(deck.tokens)],
        life,
        poison: 0,
        custom: 0,
        damage: {},
        row: [],
        board: [],
        queue: [],
        out: [],
        discard: [],
        leaders: deal(s, deck.leaders),
        side: deal(s, [...deck.side, ...deck.planes, ...deck.schemes]),
        pile: shuffle(deal(s, deck.main)),
      })
      if (deck.facts)
        for (const c of [...p.pile, ...p.side, ...p.leaders]) {
          if (deck.facts[c.name]) c.facts = deck.facts[c.name]
        }
      take(p, size)
    }
    s.players.push(p)
  }
  note(s, 'Table', formats[mode] + ' · ' + s.players.length + ' seated')
  return s
}
// The room host owns the authoritative state. A guest only receives their
// own private zones. Neither library order nor unrevealed bot draws go on the wire.
export function view(s, id) {
  const data = structuredClone(s)
  for (const p of data.players) {
    p.left = p.pile.length
    p.held = p.hand.length
    if (p.id !== id) delete p.peek
    if (p.id !== id) {
      delete p.hand
      delete p.side
      delete p.pile
      delete p.tokens
      delete p.source
      if (!isRace(s))
        for (const zone of shared)
          p[zone] = p[zone].map((c) =>
            c.down
              ? {
                  id: c.id,
                  name: 'Face down',
                  down: true,
                  ...(c.spot ? { spot: c.spot } : {}),
                  turned: c.turned,
                  marks: c.marks,
                }
              : c,
          )
    } else if (isRace(s)) delete p.pile
    else p.pile = p.pile.slice().sort((a, b) => a.name.localeCompare(b.name))
  }
  return data
}
function rotate(s) {
  do {
    s.turn = (s.turn + 1) % s.players.length
  } while (active(s).folded)
  s.number++
  s.phase = 0
  delete s.focus
  if (isRace(s)) active(s).shield = -1
  else if (s.assist) {
    const p = active(s)
    for (const c of [...p.board, ...p.row]) c.turned = false
    const draw = p.pile.length > 0
    delete p.peek
    if (draw) take(p, 1)
    note(s, p.name, 'begins turn ' + s.number + ' · untapped · ' + (draw ? 'drew 1' : 'empty library'))
  } else note(s, active(s).name, 'begins turn ' + s.number)
}
function finish(s, p) {
  s.winner = p.id
  note(s, p.name, 'wins the match.')
}
function advance(s, p, lane, n) {
  p.light[lane] += n
  if (p.light[lane] >= 8) {
    p.score++
    for (const other of s.players) {
      other.light[lane] = 0
      if (other.shield === lane) other.shield = -1
    }
    note(s, p.name, 'lights the ' + lanes[lane] + ' beacon!')
    if (p.score >= s.goal) finish(s, p)
  }
}
function beacon(s, p, a) {
  const k = p.hand.findIndex((c) => c.id === a.card),
    j = a.lane
  requireOk(
    a.type === 'signal' && active(s) === p && k >= 0 && [0, 1, 2].includes(j),
    'Pick a signal and a lane on your turn.',
  )
  const [c] = p.hand.splice(k, 1),
    sig = signals[c.kind]
  const foes = s.players.filter((x) => x !== p && !x.folded)
  const behind = foes.some((x) => x.light[j] > p.light[j])
  const amount = c.kind === 3 && behind ? 4 : sig.base
  note(s, p.name, `${sig.name} → ${lanes[j]} (+${amount})`)
  if (c.kind === 1) for (const x of foes) if (x.shield !== j) x.light[j] = Math.max(0, x.light[j] - 2)
  if (c.kind === 4) p.shield = j
  advance(s, p, j, amount)
  if (c.kind === 2) for (let q = 0; q < 3 && !s.winner; q++) if (q !== j) advance(s, p, q, 1)
  p.pile.push(c)
  if (p.pile.length <= 4) shuffle(p.pile)
  take(p, 1)
  if (!s.winner) rotate(s)
}
export function botAction(s) {
  const p = active(s)
  requireOk(isRace(s) && p.bot && !s.winner)
  const choices = p.hand.flatMap((c) => lanes.map((_, lane) => ({ type: 'signal', card: c.id, lane })))
  if (p.level === 'easy') return choices[random(choices.length)]
  const enemy = (q, i) => q.id !== p.id && !q.folded
  const worth = (x) => x * x * 0.35 + x * 1.2 + (x >= 6 ? 5 : 0)
  let best = -Infinity,
    move
  for (const a of choices) {
    const t = structuredClone(s)
    const test = active(t)
    beacon(t, test, a)
    let score = (test.score - p.score) * 80 + Math.random() * 1.5 + (test.shield >= 0 ? 1 : 0)
    for (let i = 0; i < 3; i++) {
      score += worth(test.light[i])
      for (const other of t.players.filter(enemy)) {
        const k = other.light[i]
        score -= worth(k) * (p.level === 'hard' ? 1.35 : 0.55)
        if (p.level === 'hard' && k >= 4 && other.score === s.goal - 1) score -= k * 5
      }
    }
    if (t.winner) score += 10000
    if (score > best) {
      move = a
      best = score
    }
  }
  return move
}
export function act(s, id, a) {
  const p = player(s, id)
  requireOk(p && a && typeof a.type === 'string')
  if (a.type === 'say') {
    const msg = trim(a.text, 220)
    requireOk(msg)
    note(s, p.name, msg, true)
    return
  }
  requireOk(!s.winner && !p.folded, 'That player is no longer active.')
  if (a.type === 'concede') {
    requireOk(s.players.filter((x) => !x.folded).length > 1)
    p.folded = true
    note(s, p.name, 'concedes.')
    const left = s.players.filter((x) => !x.folded)
    if (left.length === 1) finish(s, left[0])
    else if (active(s) === p) rotate(s)
  } else if (isRace(s)) beacon(s, p, a)
  else manual(s, p, a)
  s.step++
}
function manual(s, p, a) {
  const tell = (m) => note(s, p.name, m)
  const delta = a.by
  switch (a.type) {
    case 'tidy':
      for (const c of [...p.board, ...p.row]) delete c.spot
      tell('arranges the table into rows.')
      return
    case 'phase':
      requireOk(active(s) === p && Number.isInteger(a.index) && a.index >= 0 && a.index <= 4)
      s.phase = a.index
      tell('marks ' + ['Opening', 'Main', 'Combat', 'Second main', 'End'][a.index])
      return
    case 'point': {
      const target = player(s, a.target)
      requireOk(target)
      const visible = ['board', 'row']
      const card = visible.flatMap((k) => target[k]).find((c) => c.id === a.card)
      requireOk(!a.card || card)
      const source = visible.flatMap((k) => p[k]).find((c) => c.id === a.source)
      requireOk(!a.source || source)
      s.focus = { by: p.id, target: target.id, card: card?.id || '', source: source?.id || '' }
      const show = (x) => (x.down ? 'hidden card' : x.name)
      tell((source ? show(source) + ' → ' : 'points to ') + (card ? show(card) : target.name))
      return
    }
    case 'clearPoint':
      delete s.focus
      return
    case 'next':
      requireOk(p === active(s), 'Only the active player can pass.')
      if (s.assist && s.players.some((x) => !x.folded && x.queue.length))
        requireOk(a.confirmPending === true, 'Cards are still on the stack. Confirm the pass first.')
      rotate(s)
      return
    case 'win':
      finish(s, p)
      return
    case 'die':
      requireOk([2, 6, 20].includes(a.sides))
      tell('rolls ' + (1 + random(a.sides)) + ' on a d' + a.sides)
      return
    case 'life':
    case 'poison':
    case 'custom':
      requireOk([1, -1, 5, -5, 10, -10].includes(delta))
      p[a.type] += delta
      tell(`${a.type} ${delta > 0 ? '+' : ''}${delta} → ${p[a.type]}`)
      return
    case 'damage':
      requireOk(player(s, a.source) && a.source !== p.id && [1, -1, 5, -5].includes(delta))
      p.damage[a.source] = Math.max(0, (p.damage[a.source] || 0) + delta)
      tell(`tracks ${p.damage[a.source]} from ${player(s, a.source).name}`)
      return
    case 'peek':
      requireOk([1, 3, 5].includes(a.n) && p.pile.length, 'Library is empty.')
      p.peek = p.pile.slice(0, a.n).map((c) => c.id)
      tell('looks at the top ' + p.peek.length + '.')
      return
    case 'donePeek':
      delete p.peek
      return
    case 'draw':
    case 'mill':
      requireOk([1, 2, 3, 5, 7].includes(a.n) && p.pile.length > 0, 'Library is empty.')
      {
        delete p.peek
        const n = Math.min(p.pile.length, a.n)
        if (a.type === 'draw') {
          take(p, n)
          tell('draws ' + n)
        } else {
          p.discard.push(...p.pile.splice(0, n))
          tell('mills ' + n)
        }
      }
      return
    case 'shuffle':
      delete p.peek
      shuffle(p.pile)
      tell('shuffles.')
      return
    case 'redoHand':
      requireOk(p.hand.length > 0)
      {
        delete p.peek
        const n = p.hand.length
        p.pile.push(...p.hand.splice(0))
        shuffle(p.pile)
        take(p, n)
        tell('redraws ' + n)
      }
      return
    case 'ready':
      for (const c of [...p.board, ...p.row]) c.turned = false
      tell('readies both rows.')
      return
    case 'token': {
      const name = trim(a.name, 60)
      requireOk(name && s.uid < 4000 && p.board.length < 300, 'Enter a token label or clear some space.')
      p.board.push({ name, id: 'c' + ++s.uid, token: true })
      tell('creates ' + name)
      return
    }
  }
  requireOk(Object.hasOwn(areas, a.from) && Array.isArray(p[a.from]))
  const idx = p[a.from].findIndex((c) => c.id === a.card)
  requireOk(idx !== -1, 'That card moved. Select it again.')
  const c = p[a.from][idx],
    shown = c.down ? 'a face-down card' : c.name
  const publicCard = shared.includes(a.from)
  if (a.type === 'move') {
    const to = a.to === 'bottom' ? 'pile' : a.to
    requireOk(Object.hasOwn(areas, to))
    const field = ['board', 'row'].includes(to)
    requireOk(a.spot === undefined || (field && validSpot(a.spot)), 'Drop the card inside your playmat.')
    const hide = !!a.hide && ['board', 'row'].includes(to)
    const wasVisible = publicCard && !c.down
    if (a.from === 'pile' && p.peek) p.peek = p.peek.filter((v) => v !== c.id)
    if (a.to === 'pile') delete p.peek
    if (s.focus && [s.focus.source, s.focus.card].includes(c.id)) delete s.focus
    p[a.from].splice(idx, 1)
    if (c.token && !['board', 'row', 'queue'].includes(to)) {
      tell('removes ' + shown)
      return
    }
    if (!(['row', 'board'].includes(to) && ['row', 'board'].includes(a.from))) {
      delete c.turned
      delete c.marks
      delete c.down
      delete c.note
    }
    if (hide) c.down = true
    delete c.spot
    if (a.spot) c.spot = a.spot.slice()
    const slot =
      ['hand', 'board', 'row'].includes(to) && a.before ? p[to].findIndex((x) => x.id === a.before) : -1
    if (slot >= 0) p[to].splice(slot, 0, c)
    else if (a.to === 'pile') p.pile.unshift(c)
    else p[to].push(c)
    const name = wasVisible || (shared.includes(to) && !c.down) ? c.name : 'a card'
    if (a.spot && a.from === to) return
    tell(`${name} · ${areas[a.from]} → ${a.to === 'bottom' ? 'Bottom' : areas[to]}`)
    return
  }
  requireOk(publicCard)
  switch (a.type) {
    case 'turn':
      c.turned = !c.turned
      tell((c.turned ? 'turns ' : 'readies ') + shown)
      break
    case 'flip':
      c.down = !c.down
      tell(c.down ? 'turns a card face down.' : 'reveals ' + c.name)
      break
    case 'mark':
      requireOk([1, -1].includes(delta))
      c.marks = (c.marks || 0) + delta
      tell(shown + ' · ' + c.marks + ' counters')
      break
    case 'note':
      c.note = trim(a.note, 70)
      tell('edits a note on ' + shown)
      break
    default:
      throw Error('Unknown action.')
  }
}
