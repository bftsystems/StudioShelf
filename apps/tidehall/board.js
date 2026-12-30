import {
  $,
  main,
  modal,
  close,
  dialog,
  icon,
  small,
  toast,
  handlers,
  btn,
  esc,
  external,
  form,
  ask,
  badge,
  safe,
  avatar,
} from './ui.js'
import { areas, isRace, player, active, signals, lanes } from './engine.js'

let room,
  s,
  me,
  state,
  signal = '',
  cardState = null,
  lastLog = 0
const selfId = () => state.self
function call(type, obj = {}) {
  room.action({ type, ...obj })
}
function announce(type, extra = {}) {
  call(type, extra)
  close()
}
const logLine = (entry) =>
  `<p class="${entry.chat ? 'said' : ''}"><b>${esc(entry.name)}</b> ${esc(entry.what)}</p>`
const log = () => s.log.slice().reverse().map(logLine).join('')
const loc = (p, z, c) => p.id + ':' + z + ':' + c.id
function card(p, z, c) {
  const title = c.down && p === me ? 'Hidden · ' + c.name : c.name
  const color = Array.from(c.name).reduce((n, t) => n + t.charCodeAt(0), 0) % 5
  return `<button class="tile tone${color} ${c.turned ? 'turned' : ''} ${c.down ? 'facedown' : ''}" data-do="inspect" data-key="${loc(p, z, c)}"
    ${p === me ? 'draggable="true"' : ''} title="${esc(title)}" aria-label="${esc(title)}">
    <span>${icon(c.down ? 'eye-off' : c.turned ? 'rotate-cw' : z === 'leaders' ? 'crown' : c.token ? 'star' : 'compass', 15)}
    ${c.marks ? '<b>' + (c.marks > 0 ? '+' : '') + c.marks + '</b>' : ''}</span>
    <strong>${esc(title)}</strong><small>${esc(c.note || (c.turned ? 'Turned' : c.token ? 'Token' : ''))}</small></button>`
}
function strip(p, z, placeholder = '') {
  return `<div class="strip" ${p === me ? 'data-drop="' + z + '"' : ''}>${p[z].map((c) => card(p, z, c)).join('') || '<div class="target">' + placeholder + '</div>'}</div>`
}
function score(i, p, own) {
  const turn = active(s) === p && !s.winner
  const away = state.seats.find((v) => v.id === p.id)?.away
  return `<div class="seat">${avatar(p.name, i)}<div class="trunc"><strong>${esc(p.name)}${own ? ' · You' : ''}</strong><div class="tiny">${p.folded ? 'Conceded' : away ? 'Disconnected' : turn ? 'Active turn' : p.bot ? 'Bot' : isRace(s) ? 'Player' : p.held + ' in hand · ' + p.left + ' left'}</div></div>
    <div class="right">${
      isRace(s)
        ? `<div class="stars" aria-label="${p.score} points">${[1, 2, 3].map((n) => '<span class="' + (n <= p.score ? 'on' : '') + '">' + icon('star', 17) + '</span>').join('')}</div>`
        : `${own ? small('life', 'Lose 1 life', 'minus', '-1') : ''}<button class="number" data-do="counters" data-key="${p.id}" title="Player counters">${p.life}</button>${own ? small('life', 'Gain 1 life', 'plus', '1') : ''}`
    }</div></div>`
}
function seats() {
  return s.players
    .map(
      (p, i) =>
        `<section class="panel ${active(s) === p ? 'activeSeat' : ''}">${score(i, p, p === me)}</section>`,
    )
    .join('')
}
function zones(p, own) {
  return `<div class="tabs">${['leaders', 'discard', 'out', 'side', 'queue']
    .filter((z) => (own || z !== 'side') && (z !== 'leaders' || s.mode === 'commander' || p.leaders.length))
    .map((z) =>
      btn(
        'zone',
        areas[z] + ' <b>' + p[z].length + '</b>',
        z === 'leaders' ? 'crown' : '',
        'chip',
        p.id + ':' + z,
        own ? 'data-drop="' + z + '"' : '',
      ),
    )
    .join('')}</div>`
}
function manual() {
  const opponents = s.players.filter((p) => p !== me)
  return `<div class="opponents" style="--count:${opponents.length}">${opponents
    .map(
      (p) => `<section class="panel ${p === active(s) ? 'activeSeat' : ''}">
    ${score(s.players.indexOf(p), p, false)}${zones(p, false)}
    ${['leaders', 'queue', 'board', 'row'].map((z) => (p[z].length ? strip(p, z) : '')).join('')}
    ${!p.board.length && !p.row.length ? '<span class="hint">Empty table</span>' : ''}
  </section>`,
    )
    .join('')}</div>
  <section class="panel mytable ${active(s) === me ? 'activeSeat' : ''}">
    <div class="stripe mine">${score(s.players.indexOf(me), me, true)}
      <div class="buttons">${btn('draw', 'Draw', 'plus', 'gold', '1')}${btn('zone', 'Library · ' + me.left, 'layers', '', me.id + ':pile', 'data-drop="pile"')}
        ${btn('ready', 'Untap all', 'rotate-ccw')}${btn('token', 'Token', 'star')}${btn('moreBoard', 'Tools', 'settings-2')}</div></div>
    ${zones(me, true)}
    ${
      me.peek?.length
        ? `<div class="stripe thin"><div class="kicker">Top of your library · Only you</div>${btn('donePeek', 'Close peek', 'eye-off', 'link')}</div><div class="strip">${me.peek
            .map((id) => me.pile.find((c) => c.id === id))
            .filter(Boolean)
            .map((c) => card(me, 'pile', c))
            .join('')}</div>`
        : ''
    }
    ${me.queue.length ? '<div class="kicker">Your stack</div>' + strip(me, 'queue') : ''}
    ${me.leaders.length ? strip(me, 'leaders') : ''}
    ${strip(me, 'board', 'Table · drop cards here or select a card in your hand')}
    ${strip(me, 'row', 'Second row · use for lands or other groups')}
    <div class="stripe thin"><div class="kicker">Your hand · ${me.held}</div><span class="hint">Tap to manage · Drag to move</span></div>
    ${strip(me, 'hand', 'Draw a card to get started.')}
  </section>`
}
function race() {
  const choose = me.hand.find((c) => c.id === signal)
  const can = active(s) === me && !s.winner && !me.folded
  const prompt = can
    ? choose
      ? 'Now choose a lane'
      : 'Choose a signal card'
    : esc(active(s).name) + (active(s).bot ? ' is planning…' : ' is playing')
  return `<div class="seats" style="--count:${s.players.length}">${seats()}</div>
    <div class="lanes">${lanes
      .map(
        (
          name,
          j,
        ) => `<button data-do="lane" data-key="${j}" class="lane l${j} ${choose && can ? 'lit' : ''}" ${can ? '' : 'disabled'}>
    <span class="beacon">${icon(['waves', 'anchor', 'radio-tower'][j], 26)}<strong>${name}</strong></span>
    ${s.players.map((p, i) => `<span class="track p${i}" title="${esc(p.name)}"><span>${p === me ? 'You' : esc(p.name)} ${p.shield === j ? '◆' : ''}</span><b>${p.light[j]}/8</b><i><em style="width:${12.5 * p.light[j]}%"></em></i></span>`).join('')}
    </button>`,
      )
      .join('')}</div>
    <div class="stripe guide"><div><h2>${prompt}</h2><p class="hint">Reach 8 in a lane to light its beacon. First to three wins.</p></div>${btn('how', 'How to play', 'circle-help', 'link')}</div>
    <div class="signals">${me.hand
      .map((c) => {
        const a = signals[c.kind]
        return `<button class="signal ${c.id === signal ? 'chosen' : ''}" style="--accent:${a.color}" data-do="signal" data-key="${c.id}" aria-pressed="${c.id === signal}" ${can ? '' : 'disabled'}>
        ${icon(a.icon, 30)}<strong>${a.name}</strong><span>${a.desc}</span></button>`
      })
      .join('')}</div>`
}
export function renderBoard(r, v) {
  if (room !== r) {
    lastLog = 0
    signal = ''
    cardState = null
  }
  room = r
  state = v
  s = v.match
  me = player(s, v.self)
  if (r.cover) {
    close()
    modal.replaceChildren()
    main.innerHTML = `<section class="panel pass">${icon('lock-keyhole', 40)}<h1>Pass to ${esc(me.name)}</h1><p>Hand over the device before revealing the next hand.</p>${btn('show', 'I’m ready', 'eye', 'gold')}</section>`
    return
  }
  if (!me.hand.find((c) => c.id === signal)) signal = ''
  const raceMode = isRace(s)
  const next = active(s)
  if (s.winner) close()
  const unread = s.log.filter((e) => e.chat && e.i >= lastLog).length
  main.innerHTML = `<div class="turnbar"><div><span class="kicker">Turn ${s.number}</span><strong>${s.winner ? 'Match complete' : next === me ? 'Your turn' : esc(next.name) + '’s turn'}</strong></div>
      <div class="buttons">${btn('history', 'Log' + (unread ? ' (' + unread + ')' : ''), 'message-square')}
        ${!raceMode && r.kind === 'local' && r.history.length ? small('undo', 'Undo move', 'undo-2') : ''}
        ${!raceMode && next === me && !s.winner ? btn('pass', s.players.length === 1 ? 'Next turn' : 'Pass turn', 'arrow-right', 'green') : ''}
        ${small('options', 'Match options', 'settings-2')}</div></div>
    ${s.winner ? `<div class="victory">${icon('medal', 38)}<h2>${esc(player(s, s.winner).name)} wins!</h2>${r.host ? btn('lobby', 'Back to lobby', 'refresh-cw', 'gold') : btn('leave', 'Leave table')}</div>` : ''}
    <div class="board ${s.winner ? 'over' : ''}">${raceMode ? race() : manual()}</div>
    <div class="last">${logLine(s.log.at(-1))}${btn('how', 'Help', 'circle-help', 'link')}</div>`
  if (modal.open && $('#messages')) {
    $('#messages').innerHTML = log()
    lastLog = s.seq
  }
  if (modal.open && $('#counterPanel')) counters($('#counterPanel').dataset.id)
}
function counters(id) {
  const p = player(s, id),
    own = p === me
  const row = (name, v, k, src = '') =>
    `<div class="meter"><span>${esc(name)}</span>${own ? small('adjust', 'Subtract five', 'minus', k + ':-5:' + src).replace('</button>', '5</button>') + small('adjust', 'Subtract one', 'minus', k + ':-1:' + src) : ''}<b>${v}</b>${own ? small('adjust', 'Add one', 'plus', k + ':1:' + src) + small('adjust', 'Add five', 'plus', k + ':5:' + src).replace('</button>', '5</button>') : ''}</div>`
  dialog(
    p.name,
    `<div id="counterPanel" data-id="${p.id}">${row('Life', p.life, 'life')}${row('Poison', p.poison, 'poison')}${row('Other', p.custom, 'custom')}
  ${
    s.mode === 'commander' && s.players.length > 1
      ? '<h3>Commander damage received</h3>' +
        s.players
          .filter((x) => x !== p)
          .map((x) => row(x.name, p.damage[x.id] || 0, 'damage', x.id))
          .join('')
      : ''
  }</div><p class="hint">${esc(p.deck)} · ${p.held} in hand · ${p.left} in library</p>`,
  )
}
function inventory(k) {
  const [id, z] = k.split(':'),
    p = player(s, id)
  if (!p?.[z]) return
  const cards = z === 'pile' ? p[z].slice() : p[z].slice().reverse()
  dialog(
    areas[z] + ' · ' + cards.length,
    `${z === 'pile' ? '<div class="buttons">' + btn('shuffle', 'Shuffle', 'shuffle') + btn('draw', 'Draw 1', 'plus', '', '1') + btn('mill', 'Mill 1', '', '', '1') + [1, 3, 5].map((n) => btn('peek', 'Peek ' + n, 'eye', '', n)).join('') + '</div><p class="hint">Alphabetical view. Take a card, then shuffle if needed.</p>' : ''}
    ${cards.length > 6 ? '<input id="cardSearch" type="search" placeholder="Filter cards" aria-label="Filter cards">' : ''}
    <div class="inventory">${cards.map((c) => card(p, z, c)).join('') || '<p class="hint">No cards here yet.</p>'}</div>`,
    true,
  )
  if ($('#cardSearch'))
    $('#cardSearch').oninput = (e) => {
      for (const el of document.querySelectorAll('.inventory .tile'))
        el.hidden = !el.innerText.toLowerCase().includes(e.target.value.toLowerCase())
    }
}
function inspect(k) {
  const [id, z, cid] = k.split(':'),
    p = player(s, id),
    c = p?.[z]?.find((x) => x.id === cid)
  if (!c) return toast('The card moved. Select it again.')
  cardState = { from: z, card: c.id }
  const owner = me === p && !me.folded
  const field = ['board', 'row', 'queue', 'leaders', 'out', 'discard'].includes(z)
  dialog(
    c.name,
    `<div class="stripe thin">${badge(p.name + ' · ' + areas[z])}${!c.token && (!c.down || p === me) ? external('https://scryfall.com/search?q=' + encodeURIComponent('!"' + c.name + '"'), 'Look up card') : ''}</div>
    ${c.note ? '<p>' + esc(c.note) + '</p>' : ''}${c.marks ? '<p>Counters · ' + c.marks + '</p>' : ''}
    ${
      owner
        ? `${field ? `<div class="buttons">${btn('op', c.turned ? 'Untap' : 'Tap', 'rotate-cw', 'gold', 'turn')}${btn('op', '−1', '', '', 'dec')}${btn('op', '+1', '', '', 'inc')}${btn('op', c.down ? 'Reveal' : 'Hide', 'eye', '', 'flip')}${btn('op', 'Note', 'pencil', '', 'note')}</div>` : ''}
      <h3>Move to</h3><div class="buttons">${[
        'board',
        'row',
        'queue',
        'hand',
        'discard',
        'out',
        'pile',
        'bottom',
        'leaders',
        'side',
      ]
        .filter((dest) => dest !== z || z === 'pile')
        .filter((dest) => !c.token || ['board', 'row', 'queue'].includes(dest))
        .map((dest) =>
          btn(
            'move',
            { pile: 'Library top', bottom: 'Library bottom', board: 'Play to table' }[dest] || areas[dest],
            '',
            dest === 'board' ? 'gold' : '',
            dest,
          ),
        )
        .join('')}
      ${!field ? btn('move', 'Face down', 'eye-off', '', 'hidden') : ''}${c.token ? btn('move', 'Remove token', 'trash-2', '', 'discard') : ''}</div>`
        : ''
    }
    ${['pile', 'out', 'discard', 'side', 'queue', 'leaders'].includes(z) ? btn('zone', 'Back to ' + areas[z], 'arrow-left', 'link', id + ':' + z) : ''}`,
  )
}
function options() {
  const gone = state.seats.filter((p) => p.away && !player(s, p.id)?.folded)
  dialog(
    'Match options',
    `<div class="form">${btn('how', 'How to play', 'circle-help')}
    ${room.kind === 'online' ? btn('invite', 'Room · ' + esc(room.code), 'copy') : ''}
    ${!s.winner && !me.folded && !isRace(s) ? btn('claim', 'Declare victory', 'flag') : ''}
    ${!s.winner && !me.folded && s.players.length > 1 ? btn('concede', 'Concede', 'flag') : ''}
    ${room.host && !s.winner ? gone.map((p) => btn('forfeit', 'Remove disconnected ' + esc(p.name), 'log-out', '', p.id)).join('') : ''}
    ${room.host ? btn('lobby', 'Return to lobby', 'rotate-ccw') : ''}${btn('leave', 'Leave table', 'log-out')}</div>`,
  )
}
export function help(raceMode) {
  dialog(
    raceMode ? 'Beacon Run' : 'Manual tabletop',
    raceMode
      ? `<p>Play one signal each turn. Choose a card, then a lane. Each player has a separate progress bar in each lane.</p>
    <p>Reach 8 to light a beacon and reset everyone in that lane. Collect three beacons to win. A diamond marks a protected lane. When you play a card, you automatically draw another.</p>
    ${signals.map((a) => `<p class="legend" style="color:${a.color}">${icon(a.icon)} <b>${a.name}</b> ${a.desc}</p>`).join('')}<p class="hint">This original game uses its own cards and rules. Bots play only Beacon Run.</p>`
      : `<p>Pick a card in your hand, then choose a destination. On desktop, drag a card to a row or a labeled pile. Select a public card to turn it, add counters, attach a note or look up the card on Scryfall.</p>
    <p>Use <b>Library</b> to peek at the top, find a card or shuffle. <b>Tools</b> includes redraw and dice. Select your life total for extra counters. Move cards to the stack and resolve them manually. Every player may move their cards during any turn.</p>
    <p>Use <b>Pass turn</b> when everyone is ready. Decide the result together, then declare victory under Match options. The table does not enforce card effects, turns or format legality.</p>${btn('rules', 'Rules & references', 'book-open', 'link')}`,
  )
}
Object.assign(handlers, {
  show: () => {
    room.cover = false
    renderBoard(room, state)
  },
  how: () => help(isRace(s)),
  options,
  zone: inventory,
  inspect,
  counters,
  adjust: (key) => {
    const [type, n, source] = key.split(':')
    call(type, { by: Number(n), source })
  },
  life: (n) => call('life', { by: Number(n) }),
  ready: () => call('ready'),
  pass: () => call('next'),
  draw: (n) => announce('draw', { n: Number(n) }),
  mill: (n) => announce('mill', { n: Number(n) }),
  peek: (n) => announce('peek', { n: Number(n) }),
  donePeek: () => announce('donePeek'),
  shuffle: () => announce('shuffle'),
  undo: () => room.undo(),
  move: (to) => announce('move', { ...cardState, to: to === 'hidden' ? 'board' : to, hide: to === 'hidden' }),
  op: (k) => {
    if (k === 'note') {
      dialog(
        'Card note',
        '<form id="noteform"><label>Public note<input autofocus name="note" maxlength="70"></label><button class="gold">Save note</button></form>',
      )
      form('#noteform', (v) => announce('note', { ...cardState, note: v.get('note') }))
      return
    }
    if (k === 'inc' || k === 'dec') return announce('mark', { ...cardState, by: k === 'inc' ? 1 : -1 })
    announce(k, cardState)
  },
  token: () => {
    dialog(
      'Create token',
      `<form id="tokenform"><label>Label<input autofocus required list="tokens" name="name" maxlength="60" placeholder="e.g. 1/1 Scout"></label><datalist id="tokens">${me.tokens.map((t) => '<option value="' + esc(t) + '"></option>').join('')}</datalist><button class="gold">Create token</button></form>`,
    )
    form('#tokenform', (v) => announce('token', { name: v.get('name') }))
  },
  moreBoard: () =>
    dialog(
      'Table tools',
      `<h3>Hand & library</h3><div class="buttons">${[2, 3, 5, 7].map((n) => btn('draw', 'Draw ' + n, '', '', n)).join('')}${btn('redoHand', 'Redraw hand', 'rotate-ccw')}${btn('shuffle', 'Shuffle', 'shuffle')}${[1, 3].map((n) => btn('mill', 'Mill ' + n, '', '', n)).join('')}</div><h3>Roll</h3><div class="buttons">${[2, 6, 20].map((n) => btn('roll', 'D' + n, 'dice-5', '', n)).join('')}${btn('counters', 'Track counters', 'plus', '', me.id)}</div>`,
    ),
  roll: (n) => announce('die', { sides: Number(n) }),
  redoHand: () =>
    ask(
      'Redraw hand?',
      'Your current hand will be shuffled back and replaced with the same number of cards.',
      'Redraw',
      () => call('redoHand'),
    ),
  history: () => {
    lastLog = s.seq
    dialog(
      'Table log',
      `<form id="chat" class="pair"><input placeholder="Message everyone" aria-label="Message everyone" name="text" maxlength="220" required><button class="gold">Send</button></form><div id="messages">${log()}</div>`,
    )
    form('#chat', (v) => {
      call('say', { text: v.get('text') })
      $('#chat').reset()
    })
  },
  signal: (id) => {
    signal = id
    renderBoard(room, state)
  },
  lane: (i) => {
    if (!signal) return toast('Select one of your four signals first.')
    call('signal', { card: signal, lane: Number(i) })
    signal = ''
  },
  claim: () => ask('Declare victory?', 'This ends the match for everyone.', 'Win match', () => call('win')),
  concede: () => ask('Concede?', 'You will sit out the rest of the match.', 'Concede', () => call('concede')),
  forfeit: (id) =>
    ask('Remove disconnected player?', 'This will concede their seat.', 'Remove', () => {
      if (!room.members.find((x) => x.id === id)?.away) throw Error('Player is already back.')
      room.apply(id, { type: 'concede' })
    }),
})
main.addEventListener('dragstart', (e) => {
  const el = e.target.closest('.tile')
  if (el) e.dataTransfer.setData('text/plain', el.dataset.key)
})
main.addEventListener('dragover', (e) => {
  if (e.target.closest('[data-drop]')) e.preventDefault()
})
main.addEventListener('drop', (e) => {
  const target = e.target.closest('[data-drop]')
  if (!target || !me) return
  e.preventDefault()
  const [id, from, card] = e.dataTransfer.getData('text/plain').split(':')
  if (id === selfId() && from !== target.dataset.drop)
    safe(() => call('move', { from, card, to: target.dataset.drop }))
})
