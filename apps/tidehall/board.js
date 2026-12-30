import { ready, mine, associate, editFace, custom } from './faces.js'
import { card, mat, line, fitHand } from './mat.js'
import { loaded, face, statline, info, findFacts, referenceLink } from './paper.js'
let aim = '',
  lensTimer,
  dragged = null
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
import { shared, areas, isRace, player, active, signals, lanes } from './engine.js'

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
const redraw = () => {
  if ($('.reef') && room && !room.dead && state?.match) renderBoard(room, state)
}
document.addEventListener('tidehall-faces', redraw)
ready.then(redraw)
function positions() {
  return new Map(
    Array.from(main.querySelectorAll('.fields .unit,.rail-hand .unit'), (el) => [
      el.dataset.card,
      { box: el.getBoundingClientRect(), tap: el.classList.contains('turned') },
    ]),
  )
}
function animateMoves(previous) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  for (const el of main.querySelectorAll('.fields .unit,.rail-hand .unit')) {
    const old = previous.get(el.dataset.card)
    if (!old) continue
    const next = el.getBoundingClientRect()
    const dx = old.box.x + old.box.width / 2 - next.x - next.width / 2
    const dy = old.box.y + old.box.height / 2 - next.y - next.height / 2
    const turn = Number(old.tap) - Number(el.classList.contains('turned'))
    if (Math.abs(dx) + Math.abs(dy) < 4 && !turn) continue
    el.animate(
      [
        { translate: dx + 'px ' + dy + 'px', rotate: turn * 90 + 'deg' },
        { translate: '0 0', rotate: '0deg' },
      ],
      { duration: 195, easing: 'cubic-bezier(.15,.7,.28,1)' },
    )
  }
}
export function renderBoard(r, v) {
  if (room !== r) {
    aim = ''
    lastLog = 0
    signal = ''
    cardState = null
  }
  room = r
  state = v
  s = v.match
  me = player(s, v.self)
  if (r.cover) {
    aim = ''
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
  const y = new Map(Array.from(main.querySelectorAll('[data-track]'), (e) => [e.dataset.track, e.scrollLeft]))
  if (!raceMode) {
    clearTimeout(lensTimer)
    if (aim && ![...me.board, ...me.row].some((c) => c.id === aim)) aim = ''
    r.refreshFaces = (id) => {
      if (r !== room) return
      redraw()
      if (modal.open && $('#currentFacts') && cardState?.card === id) {
        const p = s.players.find((p) => p[cardState.from]?.some((c) => c.id === id))
        if (p) inspect(p.id + ':' + cardState.from + ':' + id)
      }
    }
    for (const p of s.players)
      if (p !== me)
        for (const z of shared)
          for (const c of p[z]) {
            const m = r.faces.get(c.id)
            associate(c, m?.id === p.id ? m.data : undefined)
          }
    const old = positions()
    main.innerHTML = mat(r, v, unread, logLine, aim)
    fitHand()
    for (const el of main.querySelectorAll('[data-track]')) el.scrollLeft = y.get(el.dataset.track) || 0
    line()
    animateMoves(old)
  } else
    main.innerHTML = `<div class="turnbar"><div><span class="kicker">Turn ${s.number}</span><strong>${s.winner ? 'Match complete' : next === me ? 'Your turn' : esc(next.name) + '’s turn'}</strong></div>
      <div class="buttons">${btn('history', 'Log' + (unread ? ' (' + unread + ')' : ''), 'message-square')}
        ${small('options', 'Match options', 'settings-2')}</div></div>
    ${s.winner ? `<div class="victory">${icon('medal', 38)}<h2>${esc(player(s, s.winner).name)} wins!</h2>${r.host ? btn('lobby', 'Back to lobby', 'refresh-cw', 'gold') : btn('leave', 'Leave table')}</div>` : ''}
    <div class="board ${s.winner ? 'over' : ''}">${race()}</div>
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
        el.hidden = !el.textContent.toLowerCase().includes(e.target.value.toLowerCase())
    }
}
function inspect(k) {
  const [id, z, cid] = k.split(':'),
    p = player(s, id),
    c = p?.[z]?.find((x) => x.id === cid)
  if (!c) return toast('The card moved. Select it again.')
  hideLens()
  cardState = { from: z, card: c.id }
  const owner = me === p && !me.folded
  const ownSource =
    owner && /^https:\/\/moxfield\.com\/decks\/[a-zA-Z0-9_-]{4,88}$/.test(p.source) ? p.source : ''
  const field = ['board', 'row', 'queue', 'leaders', 'out', 'discard'].includes(z)
  dialog(
    c.name,
    `<div class="lookRow"><div class="bigFace">${face(c, true)}</div><div><div id="currentFacts">${statline(c)}</div>
      ${owner && !c.down ? btn('editFace', 'Customize', 'pencil', 'compact', k) : ''}
      ${owner && field && !c.down && room.kind === 'online' && mine(c.name) ? btn('sendFace', 'Show face to table', 'eye', 'compact', k) : ''}
      ${['board', 'row'].includes(z) ? btn('point', 'Point here', 'circle-dot', 'compact', k) : ''}
      ${owner && ['board', 'row'].includes(z) ? btn('aim', 'Choose target', 'arrow-right', 'compact', c.id) : ''}
      </div></div>
     <div class="stripe thin">${badge(p.name + ' · ' + areas[z])}</div>
     ${!c.token && !c.down ? `<details class="sources"><summary>External references</summary>${ownSource ? external(ownSource, 'Moxfield deck') : ''}${!c.token && (!c.down || p === me) ? external(referenceLink(c), 'Full card & rulings') : ''}</details>` : ''}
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
            dest === (info(c).type.includes('Land') ? 'row' : 'board') ? 'gold' : '',
            dest,
          ),
        )
        .join('')}
      ${!field ? btn('move', 'Face down', 'eye-off', '', 'hidden') : ''}${c.token ? btn('move', 'Remove token', 'trash-2', '', 'discard') : ''}</div>`
        : ''
    }
    ${['pile', 'out', 'discard', 'side', 'queue', 'leaders'].includes(z) ? btn('zone', 'Back to ' + areas[z], 'arrow-left', 'link', id + ':' + z) : ''}`,
  )
  const panel = $('#currentFacts')
  const scan = panel.closest('.lookRow').querySelector('.fullScan')
  if (scan) {
    const zoom = () => {
      dialog(c.name, '<div id="zoomImage"></div><button id="zoomBack">Back to card</button>', true)
      const image = scan.querySelector('img').cloneNode()
      image.className = 'fullZoom'
      $('#zoomImage').append(image)
      $('#zoomBack').onclick = () => {
        close()
        inspect(k)
      }
    }
    scan.tabIndex = 0
    scan.setAttribute('role', 'button')
    scan.setAttribute('aria-label', 'Enlarge image')
    scan.onclick = zoom
    scan.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        zoom()
      }
    }
  }
  const refresh = async () => {
    await loaded
    if (!modal.open || !panel?.isConnected || c.token || c.down) return
    if (!info(c).type) {
      panel.textContent = 'Checking Scryfall…'
      await findFacts(c)
    }
    if (!modal.open || !panel.isConnected) return
    panel.innerHTML = statline(c)
    panel.closest('.lookRow').querySelector('.bigFace').innerHTML = face(c, true)
    if (info(c).type) {
      for (const unit of main.querySelectorAll('.unit')) {
        const actual = locate(unit.dataset.key).c
        if (actual && !actual.down && actual.name === c.name)
          unit.querySelector('.paper').outerHTML = face(actual)
      }
    }
  }
  if (!info(c).type && !custom(c)) refresh()
}
function options() {
  const gone = state.seats.filter((p) => p.away && !player(s, p.id)?.folded)
  dialog(
    'Match options',
    `<div class="form">${btn('how', 'How to play', 'circle-help')}
    ${!isRace(s) ? '<p class="hint">' + (s.assist ? 'Assisted turns · Each pass untaps and draws one for the next player.' : 'Manual turns · Draw and untap by hand.') + ' Players resolve card effects.</p>' : ''}
    ${room.kind === 'local' && !isRace(s) && !s.winner ? btn('changeHandling', s.assist ? 'Switch to manual turns' : 'Enable assisted turns', 'settings-2') : ''}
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
      : `<p>Hover to enlarge. Select a card for details and actions. Drop cards anywhere on your half or overlap them in piles. Use Table tools to browse stacked cards or tidy them into rows. Shift + click plays a card or turns it sideways. On a touchscreen, hold a card briefly to drag it.</p>
    <p>Choose a target on a battlefield card, then select a player or another card to draw a shared arrow. Select the current turn marker to show where you are.</p>
    <p><b>D</b> draws. <b>U</b> untaps your rows. Over a card, <b>T</b> plays or turns it, <b>G</b> moves it to the graveyard, <b>H</b> returns it to hand and <b>E</b> exiles it. Use <b>+</b> or <b>−</b> to mark counters.</p>
    <p>Use <b>Library</b> to peek at the top, find a card or shuffle. <b>Tools</b> includes redraw and dice. Select your life total for extra counters. Move cards to the stack and resolve them manually. Every player may move their cards during any turn.</p>
    <p>Use <b>Pass turn</b> when everyone is ready. Assisted turns untap and draw one for the incoming player after the opening deal. Manual turns leave both actions to you. Claims, card effects, combat and format legality are up to the group.</p>${btn('rules', 'Rules & references', 'book-open', 'link')}`,
  )
}
Object.assign(handlers, {
  wideMat: async () => {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen()
    else toast('Use landscape mode for a wider table on this device.')
  },
  phase: (n) => call('phase', { index: Number(n) }),
  quickPlay: (k) => quick(k),
  point: (k) => {
    const [target, , card] = k.split(':')
    announce('point', { target, card })
  },
  aim: (id) => {
    close()
    aim = id
    renderBoard(room, state)
  },
  cancelAim: () => {
    aim = ''
    renderBoard(room, state)
  },
  clearPoint: () => call('clearPoint'),
  show: () => {
    room.cover = false
    renderBoard(room, state)
  },
  how: () => help(isRace(s)),
  options,
  editFace: (k) => {
    const { p, c } = locate(k)
    if (p === me && c && !c.down)
      return editFace(c.name, () => {
        if ($('.reef') && locate(k).c) inspect(k)
      })
  },
  sendFace: (k) => {
    const { c, p, z } = locate(k)
    if (!c || c.down || !shared.includes(z) || p !== me) return
    const data = mine(c.name),
      r = room
    if (!data) return
    ask(
      'Share this face?',
      'Send the custom text and image for ' + c.name + ' to everyone in this room. They may keep a copy.',
      'Share face',
      () => {
        if (r !== room || !locate(k).c || locate(k).c.down) return toast('Card no longer visible.')
        room.showFace(c.id, data)
        toast('Sent this card face to the table.')
      },
    )
  },
  zone: inventory,
  inspect,
  counters,
  adjust: (key) => {
    const [type, n, source] = key.split(':')
    call(type, { by: Number(n), source })
  },
  life: (n) => call('life', { by: Number(n) }),
  changeHandling: () => {
    if (room.kind !== 'local' || isRace(s)) return
    room.setAssistance(!s.assist)
    close()
    toast(room.match.assist ? 'Assisted turns enabled from the next pass.' : 'Manual turns enabled.')
  },
  ready: () => call('ready'),
  pass: () => {
    const pending = s.players.filter((p) => !p.folded).reduce((n, p) => n + p.queue.length, 0)
    if (!s.assist || !pending) return call('next')
    const turn = s.number
    ask(
      'Pass with cards on the stack?',
      pending + ' pending. You can finish resolving them now or leave them in place and pass.',
      'Pass anyway',
      () => {
        if (turn === s.number && me === active(s)) call('next', { confirmPending: true })
      },
    )
  },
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
  spread: () =>
    dialog(
      'Browse piles',
      s.players
        .map(
          (p) =>
            `<h3>${esc(p.name)}</h3><div class="buttons">${['board', 'row'].map((z) => btn('zone', areas[z] + ' · ' + p[z].length, 'layers', '', p.id + ':' + z)).join('')}</div>`,
        )
        .join(''),
    ),
  tidy: () => announce('tidy'),
  moreBoard: () =>
    dialog(
      'Table tools',
      `<h3>Playmat</h3><div class="buttons">${btn('tidy', 'Tidy into rows', 'layers')}${btn('spread', 'Browse piles', 'layers')}${btn('myCards', 'Card faces', 'pencil')}</div><h3>Hand & library</h3><div class="buttons">${[2, 3, 5, 7].map((n) => btn('draw', 'Draw ' + n, '', '', n)).join('')}${btn('redoHand', 'Redraw hand', 'rotate-ccw')}${btn('shuffle', 'Shuffle', 'shuffle')}${[1, 3].map((n) => btn('mill', 'Mill ' + n, '', '', n)).join('')}</div><h3>Roll</h3><div class="buttons">${[2, 6, 20].map((n) => btn('roll', 'D' + n, 'dice-5', '', n)).join('')}${btn('counters', 'Track counters', 'plus', '', me.id)}</div>`,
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
function locate(key) {
  const [id, z, cid] = key.split(':')
  const p = player(s, id)
  const c = p?.[z]?.find((x) => x.id === cid)
  return { p, z, c }
}
function quick(key) {
  const { p, z, c } = locate(key)
  if (!c || p !== me) return
  if (['row', 'board'].includes(z)) call('turn', { from: z, card: c.id })
  else announce('move', { from: z, card: c.id, to: info(c).type.includes('Land') ? 'row' : 'board' })
}
function hideLens() {
  clearTimeout(lensTimer)
  const lens = $('#lens')
  if (lens) {
    lens.hidden = true
    lens.replaceChildren()
  }
}
function showLens(el) {
  hideLens()
  lensTimer = setTimeout(() => {
    const lens = $('#lens')
    if (!el.isConnected || !lens || modal.open || dragged || aim) return
    const { p, z, c } = locate(el.dataset.key)
    if (!c) return
    const paper = c.down && p === me ? { ...c, down: false } : c
    lens.innerHTML = `<div class="bigFace">${face(paper, true)}</div>${statline(paper)}
    ${c.note ? '<p>' + esc(c.note) + '</p>' : ''}
    <small>${esc(p.name)} · ${areas[z]}${c.down ? ' · Hidden' : ''}</small>`
    const r = el.getBoundingClientRect()
    lens.hidden = false
    lens.style.left =
      (r.left + r.width / 2 > innerWidth / 2
        ? Math.max(10, r.left - lens.offsetWidth - 20)
        : Math.min(innerWidth - lens.offsetWidth - 10, r.right + 20)) + 'px'
    lens.style.top =
      Math.max(8, Math.min(innerHeight - lens.offsetHeight - 8, r.top - (lens.offsetHeight - r.height) / 2)) +
      'px'
  }, 235)
}
main.addEventListener('pointerover', (e) => {
  const el = e.target.closest('.unit')
  if (el && e.pointerType === 'mouse' && !el.contains(e.relatedTarget)) showLens(el)
})
main.addEventListener('pointerout', (e) => {
  const el = e.target.closest('.unit')
  if (el && !el.contains(e.relatedTarget)) hideLens()
})
main.addEventListener('focusin', (e) => {
  if (e.target.matches('.unit:focus-visible')) showLens(e.target)
})
main.addEventListener('focusout', hideLens)
window.addEventListener('blur', hideLens)
window.addEventListener('resize', () => {
  hideLens()
  fitHand()
  line()
})
main.addEventListener(
  'scroll',
  () => {
    hideLens()
    if (s?.focus) line()
  },
  true,
)
main.addEventListener(
  'click',
  (e) => {
    if (!$('.reef')) return
    const unit = e.target.closest('.unit')
    const seat = e.target.closest('[data-player]')
    if (aim && (unit || seat)) {
      e.preventDefault()
      e.stopPropagation()
      const [target, z, card] = unit ? unit.dataset.key.split(':') : [seat.dataset.player]
      if (unit && !['board', 'row'].includes(z)) return toast('Select a battlefield card or player.')
      const source = aim
      aim = ''
      safe(() => call('point', { source, target, card }))
    } else if (unit && e.shiftKey) {
      e.preventDefault()
      e.stopPropagation()
      safe(() => quick(unit.dataset.key))
    }
  },
  true,
)
document.addEventListener('keydown', (e) => {
  if (
    !$('.reef') ||
    modal.open ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.repeat ||
    e.target.matches('input,textarea,select')
  )
    return
  const key = e.key.toLowerCase()
  if (key === 'escape') {
    hideLens()
    if (aim) handlers.cancelAim()
    return
  }
  if (aim || s.winner || me.folded) return
  if (key === 'd' || key === 'u') return safe(() => (key === 'd' ? call('draw', { n: 1 }) : call('ready')))
  const el = $('.reef .unit:hover') || $('.reef .unit:focus-visible')
  if (!el) return
  const { p, z, c } = locate(el.dataset.key)
  if (!c || p !== me) return
  if (key === 't') return safe(() => quick(el.dataset.key))
  const action = { from: z, card: c.id }
  if (['-', '+', '='].includes(key) && ['board', 'row'].includes(z))
    return safe(() => call('mark', { ...action, by: key === '-' ? -1 : 1 }))
  const to = { g: 'discard', e: 'out', h: 'hand', b: 'board' }[key]
  if (to && to !== z && (!c.token || ['discard', 'board'].includes(to)))
    safe(() => call('move', { ...action, to }))
})
function drop(el, key, x, y) {
  const target = el?.closest('[data-drop]')
  if (!target || !me || !key) return
  const [id, from, card] = key.split(':')
  if (id !== selfId()) return
  const field = target.closest('.mytable .fields')
  if (field) {
    const r = field.getBoundingClientRect()
    const ratio = (n) => Math.min(1000, Math.max(0, Math.round(n * 1000)))
    const spot = [ratio((x - r.left) / r.width), ratio((y - r.top) / r.height)]
    return safe(() => call('move', { from, card, to: spot[1] < 500 ? 'board' : 'row', spot }))
  }
  const to = target.dataset.drop
  const before = el?.closest('.unit')?.dataset.card
  if (id !== selfId() || card === before || (from === to && !['row', 'board', 'hand'].includes(from))) return
  safe(() => call('move', { from, card, to, before }))
}
function highlight(el) {
  const dest = el?.closest('[data-drop]')
  const old = $('.dropActive')
  if (old !== dest) {
    old?.classList.remove('dropActive')
    dest?.classList.add('dropActive')
  }
}
main.addEventListener('dragstart', (e) => {
  const el = e.target.closest('.unit')
  if (!el) return
  hideLens()
  dragged = el.dataset.key
  e.dataTransfer.effectAllowed = 'move'
  e.dataTransfer.setData('text/plain', dragged)
})
main.addEventListener('dragover', (e) => {
  if (dragged && e.target.closest('[data-drop]')) e.preventDefault()
  highlight(e.target)
})
main.addEventListener('drop', (e) => {
  e.preventDefault()
  drop(e.target, dragged, e.clientX, e.clientY)
  dragged = null
  highlight(null)
})
document.addEventListener('dragend', () => {
  dragged = null
  highlight(null)
})
let touch,
  ghost,
  timer,
  ignoreClick = 0
function cancelTouch() {
  clearTimeout(timer)
  if (ghost) {
    ignoreClick = Date.now() + 400
    ghost.remove()
    ghost = null
    dragged = null
    highlight(null)
  }
  touch = null
}
main.addEventListener(
  'touchstart',
  (e) => {
    cancelTouch()
    const el = e.target.closest('.unit[draggable=true]')
    if (!el || e.touches.length !== 1) return
    const { clientX: x, clientY: y } = e.touches[0]
    touch = { x, y }
    timer = setTimeout(() => {
      if (!el.isConnected) return
      ghost = el.cloneNode(true)
      ghost.classList.add('moving')
      ghost.style.cssText = 'top:' + y + 'px;left:' + x + 'px'
      document.body.append(ghost)
      dragged = el.dataset.key
    }, 240)
  },
  { passive: true },
)
document.addEventListener(
  'touchmove',
  (e) => {
    if (!touch) return
    const { clientX: x, clientY: y } = e.touches[0]
    if (!ghost) {
      if (Math.hypot(x - touch.x, y - touch.y) > 8) cancelTouch()
      return
    }
    if (e.cancelable) e.preventDefault()
    ghost.style.top = y + 'px'
    ghost.style.left = x + 'px'
    highlight(document.elementFromPoint(x, y))
  },
  { passive: false },
)
document.addEventListener('touchend', (e) => {
  if (ghost) {
    const { clientX: x, clientY: y } = e.changedTouches[0]
    drop(document.elementFromPoint(x, y), dragged, x, y)
  }
  cancelTouch()
})
document.addEventListener('touchcancel', cancelTouch)
main.addEventListener('contextmenu', (e) => {
  if (e.target.closest('.unit')) e.preventDefault()
})
main.addEventListener(
  'click',
  (e) => {
    if (Date.now() < ignoreClick) {
      e.stopImmediatePropagation()
      e.preventDefault()
    }
  },
  true,
)
loaded.then((ok) => {
  if (ok && $('.reef') && room && !modal.open) renderBoard(room, state)
})
