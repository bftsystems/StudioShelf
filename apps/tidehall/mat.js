import { icon, esc, btn, small } from './ui.js'
import { active, formats, areas } from './engine.js'
import { face, back, info, picture } from './paper.js'
let game, me, snap
const idFor = (p, z, c) => p.id + ':' + z + ':' + c.id
export function card(p, z, c) {
  const mine = p === me
  const pointing = game.focus?.card === c.id
  const source = game.focus?.source === c.id
  const key = idFor(p, z, c)
  const label = c.down ? (mine ? 'Hidden · ' + c.name : 'Face down') : c.name
  const turned = c.turned ? 'turned' : ''
  const counter = c.marks ? `<span class="plusMark">${c.marks > 0 ? '+' : ''}${c.marks}</span>` : ''
  return `<button type="button" class="tile unit ${turned} ${pointing ? 'litTarget' : ''} ${source ? 'litFrom' : ''}" data-do="inspect" data-key="${key}" data-card="${c.id}" ${c.spot ? 'data-x="' + c.spot[0] + '" data-y="' + c.spot[1] + '"' : ''} aria-label="${esc(label)}" ${mine ? 'draggable="true"' : ''}>
 ${face(c)}${counter}${c.note ? `<span class="miniNote">${esc(c.note)}</span>` : ''}
 ${mine && ['board', 'row', 'hand', 'leaders', 'queue'].includes(z) ? `<span class="quickPlay" data-do="quickPlay" data-key="${key}" title="${['board', 'row'].includes(z) ? (c.turned ? 'Untap' : 'Tap') : 'Play'}">${icon(['board', 'row'].includes(z) ? 'rotate-cw' : 'arrow-up', 15)}</span>` : ''}
 </button>`
}
function strip(p, z, hint) {
  return `<div class="rail rail-${z}" data-track="${p.id}-${z}" ${p === me ? `data-drop="${z}"` : ''}>${
    p[z].length ? p[z].map((c) => card(p, z, c)).join('') : `<span class="emptyLane">${hint}</span>`
  }</div>`
}
function pile(p, z, label = areas[z]) {
  const n = z === 'pile' ? p.left : p[z].length
  const library = z === 'pile'
  const key = p.id + ':' + z
  const owner = p === me
  const name = esc(label + ' · ' + n)
  const top = !library && p[z].at(-1)
  const title = top ? esc(top.name) : ''
  const visual = library
    ? `<span class="paper covered">${back()}</span>`
    : top
      ? face(top)
      : icon(z === 'discard' ? 'layers' : z === 'leaders' ? 'crown' : 'wind', 22)
  const pileFace = `<span class="heapArt ${n ? 'filled' : ''}">${visual}${library || z === 'discard' || n > 1 ? `<span class="heapCount">${n}</span>` : ''}</span><span class="heapLabel">${esc(label)}<b class="mobileCount">${n}</b></span>`
  return `<button class="heap ${z}" type="button" aria-label="${name}" title="${name} ${title}"
 ${owner ? `data-drop="${z}"` : ''} ${owner || !library ? `data-do="zone" data-key="${key}"` : 'disabled'}>${pileFace}</button>`
}
function chip(p, z, label) {
  return btn(
    'zone',
    label + ' <b>' + p[z].length + '</b>',
    '',
    'zoneChip',
    p.id + ':' + z,
    p === me ? 'data-drop="' + z + '"' : '',
  )
}
function identity(p) {
  const own = p === me,
    activeNow = p === active(game)
  const image =
    p.leaders[0] && !p.leaders[0].down ? info(p.leaders[0]).art : (game.players.indexOf(p) + 5) % 16
  const backs = Math.min(p.held, 9)
  const fan =
    !own && backs
      ? '<div class="fan" aria-hidden="true">' +
        Array.from(
          { length: backs },
          (_, i) => '<i style="--tilt:' + (i - (backs - 1) / 2) * 6 + 'deg">' + icon('compass', 13) + '</i>',
        ).join('') +
        '</div>'
      : ''
  const away = snap.seats.find((x) => x.id === p.id)?.away
  return `<div class="portrait ${activeNow ? 'acting' : ''} ${game.focus?.target === p.id && !game.focus.card ? 'litTarget' : ''}" data-player="${p.id}">
  <button class="heroMedal" data-do="counters" data-key="${p.id}" title="Player counters" aria-label="${esc(p.name)} counters"><span style="${picture(image)}"></span></button>
  <b title="${esc(p.deck)}">${esc(p.name)}${own ? ' · You' : ''}</b>
  ${p.folded || away ? `<em>${p.folded ? 'Conceded' : 'Offline'}</em>` : ''}
  <div class="vitals">${own ? small('life', 'Lose 1 life', 'minus', '-1') : ''}
  <button class="number" data-do="counters" title="Life and counters" data-key="${p.id}">${p.life}</button>
  ${own ? small('life', 'Gain 1 life', 'plus', '1') : ''}</div>
  <div class="counts"><span title="Hand">${icon('layers', 15)}${p.held}</span><span title="Library">${icon('book-marked', 14)}${p.left}</span>${p.poison ? '<span title="Poison">☠ ' + p.poison + '</span>' : ''}</div>
 ${fan}</div>`
}
function half(p) {
  const own = p === me
  const land = strip(p, 'row', 'Lands')
  const board = strip(p, 'board', 'Battlefield')
  const leader = game.mode === 'commander' || p.leaders.length
  const has = game.players.length > 2 && !own
  return `<section class="side ${own ? 'mytable' : 'across'} ${has ? 'podSeat' : ''}" data-seat="${p.id}">
  ${identity(p)}
  <div class="fields">${own ? board + land : land + board}</div>
  <div class="stacks">
  ${leader ? pile(p, 'leaders', 'Command') : ''}
  ${pile(p, 'pile')}${pile(p, 'discard')}
  <div class="zoneLine">${chip(p, 'out', 'Exile')}${chip(p, 'queue', 'Stack')}${own && p.side.length ? chip(p, 'side', 'Side') : ''}</div>
  </div>
 </section>`
}
export function mat(r, v, unread, logLine, aim) {
  game = v.match
  me = game.players.find((x) => x.id === v.self)
  snap = v
  const next = active(game),
    turn = next === me
  const others = game.players.filter((p) => p !== me)
  const phase = game.phase || 0
  const latest = logLine(game.log.at(-1))
  const q = game.players.flatMap((p) => p.queue.map((c) => [p, c]))
  const steps = ['Opening', 'Main 1', 'Combat', 'Main 2', 'End']
  const won = game.players.find((p) => p.id === game.winner)
  return `<section class="reef ${others.length === 0 ? 'soloMat' : ''} ${others.length > 1 ? 'pod' : ''} ${aim ? 'aiming' : ''}">
 <div class="matNav">
 <div class="matbrand"><img src="compass.svg" alt=""> <span>Tidehall</span><i>${formats[game.mode]}</i></div>
 <div class="who"><span>Turn ${game.number}${game.assist ? ' · Assisted' : ''}</span><strong>${turn ? 'Your turn' : esc(next.name) + '’s turn'}</strong></div>
 <div class="navTools">${r.kind === 'online' ? btn('invite', r.code, 'link-2', 'shareCode') : ''}${r.kind === 'local' && r.history.length ? small('undo', 'Undo move', 'undo-2') : ''}${small('rules', 'Rules and guides', 'book-open')}${small('wideMat', 'Toggle full screen', 'monitor-smartphone')}${small('how', 'Controls and shortcuts', 'circle-help')}${small('options', 'Match options', 'settings-2')}</div>
 </div>
 <div class="ocean">
 ${others.length ? `<div class="rivals" data-track="rivals" style="--rivals:${others.length}">${others.map(half).join('')}</div>` : ''}
 <div class="tide">
  <div class="ruler"></div>
  <div class="steps" aria-label="Turn marker">${steps.map((x, i) => btn('phase', '<span>' + x + '</span>', '', 'step ' + (i === phase ? 'current' : ''), i, (turn ? '' : 'disabled') + ' aria-pressed="' + (i === phase) + '"')).join('')}</div>
  <div class="ruler"></div>
 </div>
 ${half(me)}
 ${q.length ? `<div class="stackList">${q.map(([p, c]) => btn('inspect', esc(c.down ? 'Face down' : c.name), 'layers', '', idFor(p, 'queue', c))).join('')}</div>` : ''}
 ${aim ? `<div class="aimHint">${btn('cancelAim', 'Choose a public card or player · Cancel', 'x')}</div>` : game.focus ? `<div class="aimHint">${btn('clearPoint', 'Clear target', 'x')}</div>` : ''}
 <svg class="aimLine" aria-hidden="true"></svg>
 ${
   me.peek?.length
     ? `<div class="peekBox"><div class="stripe"><strong>Top of your library · Only you</strong>${btn('donePeek', 'Close peek', 'eye-off', 'link')}</div><div class="rail">${me.peek
         .map((id) => me.pile.find((c) => c.id === id))
         .filter(Boolean)
         .map((c) => card(me, 'pile', c))
         .join('')}</div></div>`
     : ''
 }
 </div>
 <div class="captain">
 <div class="leftActions">${btn('draw', 'Draw', 'layers', 'drawCard', '1', me.left ? '' : 'disabled')}${btn('ready', 'Untap all', 'rotate-ccw')}</div>
 <div class="handArea"><div class="handName">Your hand · ${me.held}</div>${strip(me, 'hand', 'Draw a card')}</div>
 <div class="rightActions">${turn && !game.winner ? btn('pass', others.length ? 'Pass turn' : 'Next turn', 'arrow-right', 'gold') : `<div class="waitTurn">${icon('hourglass', 16)}${esc(next.name)}’s turn</div>`}
 <div class="minorTools">${btn('token', 'Token', 'star')}${small('moreBoard', 'Table tools', 'settings-2')}</div></div>
 </div>
 <div class="last">${btn('history', unread ? 'Chat · ' + unread : 'Chat & log', 'message-square', 'chatLink')} ${latest}<span class="tips">Drag to place · Shift + click to play or tap · D to draw</span>${small('how', 'Table help', 'circle-help')}</div>
 ${won ? `<div class="finishMat"><div class="victory">${icon('medal', 38)}<h2>${esc(won.name)} wins!</h2>${r.host ? btn('lobby', 'Back to lobby', 'refresh-cw', 'gold') : btn('leave', 'Leave table')}</div></div>` : ''}
 <div id="lens" hidden></div>
 </section>`
}
export function fitHand() {
  // Positions are fractions of the available mat. The far side faces the viewer,
  // with its front line towards the centre even when screen sizes differ.
  for (const field of document.querySelectorAll('.fields')) {
    const away = field.closest('.across')
    const w = field.clientWidth,
      h = field.clientHeight
    const position = (n, size, span) => Math.max(0, Math.min(span - size, (n * span) / 1000 - size / 2))
    const spots = Array.from(field.querySelectorAll('.unit[data-x]'), (el) => [
      el,
      el.offsetWidth,
      el.offsetHeight,
    ])
    for (const [el, width, height] of spots) {
      const y = away ? 1000 - Number(el.dataset.y) : Number(el.dataset.y)
      el.style.left = position(Number(el.dataset.x), width, w) + 'px'
      el.style.top = position(y, height, h) + 'px'
    }
  }
  const row = document.querySelector('.rail-hand')
  const n = row?.querySelectorAll('.unit').length
  if (!n || n === 1) return
  row.querySelectorAll('.unit').forEach((el, i) => {
    const t = (2 * i) / (n - 1) - 1
    el.style.setProperty('--lean', (t * 3.2).toFixed(2) + 'deg')
    el.style.setProperty('--lift', (-7 * (1 - t * t)).toFixed(2) + 'px')
  })
  const w = row.firstElementChild.offsetWidth
  const space = (row.clientWidth - 20 - n * w) / (n - 1)
  row.style.setProperty('--overlap', Math.min(5, Math.max(space, -0.46 * w)) + 'px')
}
export function line() {
  const svg = document.querySelector('.aimLine')
  if (!svg || !game.focus) return
  const f = game.focus
  const by = Array.from(document.querySelectorAll('[data-player]'))
  const from = f.source ? document.querySelector('.litFrom') : by.find((e) => e.dataset.player === f.by)
  const to = document.querySelector('.litTarget')
  svg.replaceChildren()
  if (!from || !to || from === to) return
  const rect = svg.getBoundingClientRect()
  const mid = (e) => {
    const r = e.getBoundingClientRect()
    return [r.left + r.width / 2 - rect.left, r.top + r.height / 2 - rect.top]
  }
  const [x, y] = mid(from),
    [a, b] = mid(to)
  svg.innerHTML = `<defs><marker id="tip" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 L1 3Z" fill="#ffcf79"/></marker></defs><path d="M${x} ${y} Q${(x + a) / 2 + 34} ${(y + b) / 2 - 35} ${a} ${b}" fill="none" stroke="#ffcf79" stroke-width="3" stroke-dasharray="6 3" marker-end="url(#tip)"/>`
}
