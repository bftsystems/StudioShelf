import './reference.js'
import { forgePage } from './forge.js'
import {
  $,
  main,
  modal,
  esc,
  icon,
  btn,
  small,
  dialog,
  handlers,
  external,
  close,
  ask,
  avatar,
  badge,
  form,
  toast,
  read,
  save,
  safe,
} from './ui.js'
import { formats, trim } from './engine.js'
import { Room, maxSeats, validCode } from './room.js'
import { shelf, defaultDeck, quickImport, init, deckStamp, reviewDeck } from './shelf.js'
import { renderBoard, help } from './board.js'
import { Pairing, recent } from './pairing.js'
import { route } from './challenge.js'
import { collection } from './decks.js'
import { catalog, loaded } from './paper.js'
import { mountCheck, headline } from './deck-report.js'

let name = read('name', 'Player'),
  mode = read('mode', 'commander'),
  section = 'home',
  room = null,
  snap = null,
  pairing = null,
  direct = null
if (Object.hasOwn(formats, location.hash.slice(1))) mode = location.hash.slice(1)
if (!Object.hasOwn(formats, mode)) mode = 'commander'
const decks = {},
  bots = ['Sol', 'Briar', 'Kestrel']
const presets = {
  commander: [
    'crown',
    '1–4 seats',
    'Online & local',
    'Bring a commander and a deck. Set the pace with friends.',
  ],
  standard: [
    'swords',
    '1–2 seats',
    'Online & local',
    'Set up a two-player table or test a hand on your own.',
  ],
  beacon: [
    'sailboat',
    '2–4 seats',
    'Bots available',
    'Race across three lanes in an original strategy game.',
  ],
}
let rulesData = null,
  liveEdition = '',
  checking = false
const wizards = 'https://magic.wizards.com/en/'
const shareUrl = () => location.href.split(/[?#]/)[0] + '#join=' + room.code
const seat = () => ({ id: 'host', name, deck: decks[mode] })
const race = () => mode === 'beacon'
const header = () =>
  ($('#nav').innerHTML = `
  <button class="brand" data-do="${room ? 'table' : pairing ? 'endPair' : 'home'}"><img src="compass.svg" width="35" alt=""> Open table</button>
  <nav>${room || pairing ? '' : '<a href="./">Play with rules</a>'}${btn(room ? 'table' : pairing ? 'pairScreen' : 'home', room ? 'Table' : pairing ? 'Match' : 'Play', '', section === 'home' || section === 'room' || section === 'pair' || section === 'forge' ? 'current' : '')}
    ${!room || (!snap?.match && room.mode && room.mode !== 'beacon') ? btn('decks', 'Decks', '', section === 'decks' ? 'current' : '') : ''}
    ${btn('rules', 'Rules', '', section === 'rules' ? 'current' : '')}</nav>
  <div class="profile">${room ? `${room.kind === 'online' ? btn('invite', esc(room.code), 'link-2', 'code') : ''}${small('leave', 'Leave table', 'log-out')}` : `<button data-do="profile" aria-label="Edit player name">${avatar(name)}<span>${esc(name)}</span>${icon('chevron-down', 14)}</button>`}</div>`)
function position(to) {
  if (section !== to) scrollTo(0, 0)
  section = to
  header()
}
function switchMode(m) {
  history.replaceState(null, '', location.pathname + '#' + m)
  mode = m
  save('mode', mode)
  home()
}
function paired(params) {
  if (room) return
  close()
  mode = params.mode
  const p = new Pairing(params, {
    initial: params.ticket && !read('chosen-' + mode) ? null : decks[mode],
    active: () => p === pairing,
    page: position,
    save: (d) => {
      decks[mode] = d
      save('chosen-' + mode, d)
    },
    direct: (role, code, deck) => {
      if (!deck) throw Error('Choose a deck first.')
      decks[mode] = deck
      setup(true, role === 'join', code, { code, deck, hash: p.hash })
    },
  })
  pairing = p
  safe(() => p.start())
}
function finishPair() {
  pairing = null
  switchMode(mode)
}
let forgeGuest = false
function openForge(m = mode, guest = false) {
  if (room || pairing) return
  const previous = guest === forgeGuest ? $('#forgeUrl')?.value : ''
  mode = m === 'standard' ? 'standard' : 'commander'
  forgeGuest = guest
  close()
  position('forge')
  history.replaceState(null, '', location.pathname + (guest ? '#forge-join' : '#forge'))
  forgePage(mode, decks[mode], guest, openForge)
  if (previous) {
    $('#forgeUrl').value = previous
    $('#forgeUrl').dispatchEvent(new Event('input'))
  }
}
function forgeChoice(deck) {
  decks[mode] = deck
  save('chosen-' + mode, deck)
  openForge(mode, forgeGuest)
}
function pickForForge() {
  close()
  position('decks')
  shelf(mode, forgeChoice, () => openForge(mode, forgeGuest))
}
function home() {
  if (room) return table()
  if (/^#forge(?:-join)?$/.test(location.hash)) history.replaceState(null, '', location.pathname + '#' + mode)
  position('home')
  const active = decks[mode]
  const resume = read('session')
  const last = recent()
  main.innerHTML = `
    <section class="hero">
      <div class="kicker">${icon('waves')} ${formats[mode]} · ${race() ? 'The card room' : 'Online play'}</div>
      <h1>${race() ? 'Gather your table' : 'Across the table'}</h1>
      <p>${race() ? 'Play across the room or across the world.' : 'Deal a hand, drag cards into place and play together right here.'}</p>
      <div class="buttons">${btn('host', 'Host online', 'globe', 'gold')}${btn('join', 'Join a table', 'link-2', 'glass')}${race() ? '' : btn('local', 'Play locally', 'users', 'glass') + btn('forge', 'Forge Web · Automated', 'swords', 'forgeBtn')}</div>
    </section>
    ${
      last && !race()
        ? `<section class="stripe restore"><span>${icon('link-2')} Recent invite · ${esc(
            last
              .slice(last.indexOf('.') + 1)
              .slice(0, 8)
              .toUpperCase(),
          )}</span>${btn('recentPair', 'Return to match', 'arrow-right', 'link')}</section>`
        : ''
    }
    ${resume?.match && !resume.match.winner ? `<section class="stripe restore"><span>${icon('history')} ${esc(formats[resume.mode])} · Turn ${resume.match.number}</span><div class="buttons">${btn('resume', 'Resume local game', 'play', 'link')}${small('forget', 'Forget local game', 'x')}</div></section>` : ''}
    <div class="stripe title"><h2>Choose a format</h2>${btn('rules', 'Rules & guides', 'book-open', 'link')}</div>
    <div class="formatGrid">${Object.entries(presets)
      .map(
        ([
          id,
          [i, count, tag, desc],
        ]) => `<button class="format ${id} ${mode === id ? 'picked' : ''}" data-do="format" data-key="${id}" aria-pressed="${id === mode}">
      <span class="emblem">${icon(i, 25)}</span>
      <span class="formatWords"><strong>${formats[id]}</strong><span>${count} · ${tag}</span></span>
      <span class="radio">${mode === id ? icon('check', 15) : ''}</span></button>`,
      )
      .join('')}</div>
    <section class="stripe panel chosenDeck">
      ${
        race()
          ? `<div class="row">${icon('bot', 32)}<div><h3>Race to light three beacons</h3><p class="hint">Original cards · Quick matches · Three bot difficulties</p></div></div>
      <div class="buttons">${btn('guide', 'How to play', 'book-open')}${btn('bot', 'Play a bot', 'bot', 'gold')}${btn('local', 'Local lobby', 'users')}</div>`
          : `<div class="row"><div class="cover tone${mode === 'commander' ? 2 : 3}">${icon(presets[mode][0], 24)}</div>
        <div><div class="kicker">Your deck</div><h3>${esc(active?.title || 'Choose a deck')}</h3><p class="hint">${deckStamp(active, mode)}</p></div></div>
        <div class="buttons">${btn('decks', 'Browse decks', 'layers')}${btn('quick', 'Import deck', 'upload')}${btn('reviewChosen', 'Review', 'pencil', 'link', '', active ? '' : 'disabled')}${btn('myCards', 'Card faces', 'layers', 'link')}</div>`
      }
    </section>
    ${active && !race() ? '<div id="selectedCheck" class="deckCheck"></div>' : ''}
    ${
      race()
        ? `<div class="stripe thin note"><span>For online play, host a room and add friends or bots.</span>${btn('guide', 'Learn Beacon Run', 'arrow-right', 'link')}</div>`
        : `<details class="extras"><summary>Optional external tools</summary><p class="hint">Host online and Play locally keep your match in Tidehall. These alternatives use other sites.</p><div class="buttons">${btn('livePair', 'Share a Moxfield tab', 'monitor-smartphone')}${btn('duel', 'Moxgate invite', 'swords')}${btn('practice', 'Moxgate bot', 'bot')}</div></details>`
    }`
  mountCheck($('#selectedCheck'), active, mode, {
    auto: true,
    inspect: () => reviewDeck(mode, active, setChoice(mode), true),
  })
}
function submitDeck(deck, id = room.self) {
  room.setDeck(id, deck, !room.host && catalog.scan(deck, room.mode).review)
}
function setChoice(m, id) {
  return (d) => {
    if (room) {
      if (!snap?.match) submitDeck(d, id || room.self)
      if (!room.host || id === room.self || !id) {
        decks[m] = d
        save('chosen-' + m, d)
      }
      table()
    } else {
      decks[m] = d
      save('chosen-' + m, d)
      switchMode(m)
    }
  }
}
function library(id = '') {
  if (section === 'forge') return pickForForge()
  if (pairing) return pairing.pick()
  const m = (room?.mode || mode) === 'beacon' ? 'commander' : room?.mode || mode
  close()
  position('decks')
  shelf(m, setChoice(m, id), () => (room ? table() : home()))
}
function reference() {
  const version = rulesData
  return `<div class="refs"><div class="buttons">${btn('searchBook', 'Search my rules file', 'search', 'gold')}</div><h3>Official references</h3><p class="hint">The official pages cover current rules, rotation and legality. For manual tables, players resolve card effects together.</p>
   ${[
     ['rules', 'Latest comprehensive rules'],
     ['formats/commander', 'Commander guide'],
     ['formats/standard', 'Standard guide & set rotation'],
     ['banned-restricted-list', 'Banned and restricted cards'],
   ]
     .map(([path, t]) => external(wizards + path, t, 'ref'))
     .join('')}
   <div id="ruleCheck">${statusLine()}</div>
   ${version ? `<div class="thin stripe"><div class="hint">Indexed edition · ${esc(version.edition)}</div>${external(version.url, 'Open PDF')}</div>` : ''}
   </div>`
}
function statusLine() {
  return `<div class="stripe thin"><span class="hint">${checking ? 'Checking current edition…' : liveEdition ? 'Effective ' + esc(liveEdition) + ' · Academy Ruins' : 'Live check unavailable. Use the publisher’s page.'}</span>${small('checkRules', 'Check current edition', 'refresh-cw')}</div>
    ${external('https://api.academyruins.com/link/cr', 'Latest rules text on Wizards', 'ref')}`
}
async function checkRules() {
  if (checking) return
  const refresh = () => {
    if ($('#ruleCheck')) $('#ruleCheck').innerHTML = statusLine()
  }
  checking = true
  refresh()
  try {
    const response = await fetch('https://api.academyruins.com/file/cr', {
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(9000),
    })
    if (!response.ok) throw Error('Unavailable')
    // Only check the published effective date. No redistribution or storage of rules text.
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let header = ''
    try {
      while (header.length < 350) {
        const { done, value } = await reader.read()
        if (done) break
        header += decoder.decode(value.slice(0, 512))
        if (header.includes('effective') && /\d{4}\./.test(header)) break
      }
    } finally {
      reader.cancel().catch(() => {})
    }
    liveEdition = header.match(/effective[^\n]{0,30}?([A-Za-z]+ \d{1,2}, \d{4})/i)?.[1] || ''
  } catch {
    liveEdition = ''
  } finally {
    checking = false
    refresh()
  }
}
function rules() {
  checkRules()
  if (room || pairing)
    return dialog(
      'Rules & references',
      reference() +
        btn('guide', room?.mode === 'beacon' ? 'Beacon Run rules' : 'Table controls', 'book-open'),
    )
  position('rules')
  main.innerHTML = `<div class="stripe title"><h1>Rules & guides</h1>${btn('home', 'Back to play', 'arrow-left')}</div>
    <div class="split"><section class="panel" id="official">${reference()}</section><div class="panel"><h3>Playing in Tidehall</h3>
    <p>Select <b>Host online</b>, open the lobby, then copy the invite. Your friend joins from that link and chooses a deck. Once both players are ready, the host starts the game. Keep the host tab open.</p>
    <p>Choose Assisted in the lobby to untap and draw on each turn change. Manual leaves both actions to you. The rules file is a searchable reference. Players handle individual card effects in both modes.</p>
    <div class="buttons">${btn('manualHelp', 'Table controls', 'settings-2')}${btn('beaconHelp', 'Beacon Run rules', 'sailboat')}</div>
    <h3>Deck check</h3><p>Open View report to look for missing names, new keyword labels or format warnings. Refresh from Scryfall checks the names online. Players still resolve effects and interactions.</p>
    <h3>Deck sources</h3><p>Search MTGJSON products or add a public Moxfield URL. If access is limited, paste a text export. Select any card to inspect it here. Scryfall supplies offline card details. Illustrations are original to Tidehall or provided by players. Use Optional external tools only if you want a separate service for tab sharing or automated play.</p>
    <p class="hint">${esc(collection.status)} · ${esc(collection.date)} · ${collection.rows.length.toLocaleString()} products. Historical decks may be outside current formats.</p>
    ${btn('decks', 'Open deck library', 'layers', 'link')}</div></div>`
}
function newRoom() {
  if (room) room.close()
  snap = null
  room = new Room((v) => {
    const change = !!snap?.match !== !!v.match
    snap = v
    if (change || v.offline) {
      close()
      section = 'room'
    }
    if (v.match && room.host && room.kind === 'local') {
      save(
        'session',
        v.match.winner
          ? null
          : { version: 1, mode: v.mode, match: room.match, members: room.members, self: room.self },
      )
    }
    if (section !== 'decks') table()
    if (
      direct &&
      !room.host &&
      !v.match &&
      v.mode === mode &&
      v.seats?.some((p) => p.id === v.self && !p.title) &&
      direct.sentTo !== room.link
    ) {
      direct.sentTo = room.link
      submitDeck(direct.deck)
    }
  }, toast)
}
let opts
function create(kind) {
  close()
  position('room')
  newRoom()
  opts = { life: mode === 'commander' ? 40 : 20, hand: 7, assist: kind === 'local' }
  room.create(mode, kind, seat(), direct?.code)
}
function table() {
  if (!room) return home()
  position('room')
  if (!snap || snap.connecting || snap.offline) {
    main.innerHTML = `<div class="panel pass">${icon('globe', 36)}<h2>${snap?.offline ? 'Room unavailable' : 'Connecting to table…'}</h2>
      <p>${esc(room.reason || 'Keep this tab open while you connect.')}</p><div class="buttons">${snap?.offline ? btn('retry', 'Reconnect', 'refresh-cw', 'gold') : ''}${btn('leave', 'Back', 'arrow-left')}</div></div>`
    return
  }
  if (snap.match) return renderBoard(room, snap)
  const host = room.host,
    online = room.kind === 'online',
    m = room.mode,
    r = m === 'beacon'
  const canAdd = snap.seats.length < maxSeats(m)
  const enough = snap.seats.length > 1 || (!r && !online)
  const all = enough && snap.seats.every((p) => !p.away && (p.title || r))
  main.innerHTML = `<div class="stripe title"><div><div class="kicker">${online ? 'Online' : 'Local'} lobby</div><h1>${formats[m]}</h1></div>
    ${btn('guide', 'How to play', 'book-open', 'link')}</div>
    <div class="split"><div class="panel lobby"><div class="stripe thin"><h3>Players</h3>${badge(snap.seats.length + ' / ' + maxSeats(m))}</div>
    ${snap.seats
      .map((p, i) => {
        const canPick = p.id === room.self || !online
        const status = p.away
          ? 'Disconnected'
          : p.bot
            ? 'Bot · ' + esc(p.level)
            : r
              ? 'Ready'
              : p.title
                ? esc(p.title) + ' · ' + p.size + ' cards'
                : 'Choosing deck…'
        return `<div class="seat">${avatar(p.name, i)}<div class="trunc"><strong>${esc(p.name)}${i === 0 ? ' · Host' : p.id === room.self ? ' · You' : ''}</strong><p class="hint">${status}</p></div>
        <div class="right">${!p.title && !r && p.id === room.self && decks[m]?.main?.length ? btn('useSelected', 'Use ' + esc(decks[m].title), 'check', 'compact gold') : ''}${canPick && !r ? btn('pickSeat', p.title ? 'Change' : 'Choose deck', 'layers', 'compact', p.id) : ''}${host && i ? small('kick', 'Remove player', 'x', p.id) : ''}</div></div>`
      })
      .join('')}
    ${!r ? '<div id="seatChecks"></div>' : ''}
    ${host && canAdd ? `<div class="buttons">${!online ? btn('addSeat', 'Add local player', 'user-round-plus') : ''}${r ? btn('addBot', 'Add bot', 'bot') : ''}${online ? btn('invite', 'Invite a friend', 'copy') : ''}</div>` : ''}
    ${!host ? '<p>The host will start the game when everyone is ready.</p>' : ''}</div>
    <section class="panel details">${
      online
        ? `<div class="kicker">Room code · ${esc(room.connection)}</div><div class="stripe thin"><strong class="roomcode">${esc(room.code)}</strong>${btn('invite', 'Copy link', 'copy')}</div>
     <p class="hint">Play with trusted friends. The host runs the game and can inspect the full table. Keep this tab open.</p>
     ${room.connection === 'Offline' ? '<p class="warn">' + esc(room.reason) + '</p>' + btn('retry', 'Reconnect', 'refresh-cw') + (!r ? '<p class="hint">If the room service is blocked, open a separate two-player invitation and send the new link to your friend.</p>' + external(direct?.hash || '#duel=' + m, 'Open Moxgate invite setup') : '') : ''}`
        : ''
    }
     ${!online ? `<h3>${r ? 'Race to three' : 'One device'}</h3><p>${r ? 'Select a signal, then choose one of three lanes. Light three beacons to win.' : 'Start alone to test a deck, or add local players and pass the device between turns. Hands are covered before the next player takes over.'}</p>` : ''}
     ${host && !r ? `<div class="pair"><label>Starting life<input id="life" type="number" min="1" max="999" value="${opts.life}"></label><label>Opening hand<input id="hand" type="number" min="0" max="20" value="${opts.hand}"></label></div>` : ''}
     ${
       host && !r
         ? `<label>Turn handling<select id="turnMode">
       <option value="assist" ${opts.assist ? 'selected' : ''}>Assisted · untap and draw</option>
       <option value="manual" ${!opts.assist ? 'selected' : ''}>Manual · players handle all actions</option>
     </select></label><p class="hint" id="turnDescription"></p>`
         : ''
     }
     ${host ? `<div class="buttons">${btn('start', 'Start game', 'play', 'gold', '', all ? '' : 'disabled')}</div>${!all ? '<p class="hint">' + (!enough ? 'Add another seat first.' : 'All players need a deck and an active connection.') + '</p>' : ''}` : ''}
    </section></div>`
  if (!r) {
    // Keep reports local. Never look up someone else's list on their behalf.
    const choices = host ? room.members : [{ id: room.self, deck: room.submittedDeck, name }]
    for (const player of choices) {
      if (!player.deck || (online && player.id !== room.self)) continue
      const node = document.createElement('div')
      node.className = 'deckCheck'
      $('#seatChecks').append(node)
      const here = room
      mountCheck(node, player.deck, m, {
        title: player.name + ' · Deck check',
        auto: !host,
        onReport: (report) => here.sendReview(player.deck, report.review),
        inspect: () => reviewDeck(m, player.deck, setChoice(m, player.id), true),
      })
    }
  }
  if ($('#turnMode')) {
    const update = () => {
      opts.assist = $('#turnMode').value === 'assist'
      $('#turnDescription').textContent = opts.assist
        ? 'Each pass untaps the next player’s cards and draws one. The opening deal is unchanged. Players handle effects, combat and exceptions.'
        : 'Turn markers only. Draw, untap and resolve effects by hand.'
    }
    $('#turnMode').onchange = update
    update()
  }
  for (const key of ['hand', 'life'])
    if ($('#' + key)) $('#' + key).oninput = (e) => (opts[key] = e.target.valueAsNumber)
}
async function checkedStart() {
  const here = room
  if (!here?.host || here.match) return
  if (here.mode === 'beacon') return here.start(opts)
  const start = $('[data-do="start"]')
  if (start) {
    start.disabled = true
    start.textContent = 'Checking decks…'
  }
  try {
    await loaded
    await catalog.settled()
    if (room !== here || here.match || !start?.isConnected || section !== 'room' || modal.open) return
    const seats = here.members.map(({ id, name, deck, review }) => ({ id, name, deck, review }))
    if (seats.some((p) => !p.deck?.main?.length)) throw Error('Each player needs a deck first.')
    const revision = catalog.revision
    const flagged = seats
      .map((p) => ({ ...p, check: catalog.scan(p.deck, here.mode) }))
      .filter((p) => p.review || p.check.review)
    if (!flagged.length) return here.start(opts)
    const list = flagged
      .map((p) => {
        const mine = here.kind === 'local' || here.self === p.id
        return (
          '<div class="dcGate"><strong>' +
          esc(p.name) +
          '</strong><span>' +
          (mine
            ? esc(headline(p.check))
            : 'This list needs review. Ask the player to check it on their device.') +
          '</span>' +
          (mine
            ? '<div class="buttons">' +
              btn('seatReport', 'Review issues', 'search', 'compact', p.id) +
              btn('pickSeat', 'Choose another deck', 'layers', 'compact', p.id) +
              '</div>'
            : '') +
          '</div>'
        )
      })
      .join('')
    dialog(
      'Check decks before play',
      '<p>Review the flagged cards or change decks. Players handle effects, combat and exceptions at this table.</p>' +
        list +
        '<div class="buttons">' +
        btn('close', 'Back to lobby') +
        '<button id="acceptDeckReview" class="gold">Continue with ' +
        (opts.assist ? 'Assisted' : 'Manual') +
        '</button></div>',
      true,
    )
    $('#acceptDeckReview').onclick = () =>
      safe(() => {
        close()
        if (room !== here || here.match) return
        if (
          catalog.revision !== revision ||
          seats.length !== here.members.length ||
          seats.some(
            (p, i) =>
              p.id !== here.members[i]?.id ||
              p.deck !== here.members[i]?.deck ||
              p.review !== here.members[i]?.review ||
              here.members[i].away,
          )
        )
          return toast('The table changed. Check the decks again before starting.')
        here.start(opts)
      })
  } finally {
    if (start?.isConnected) {
      start.disabled = false
      start.textContent = 'Start game'
    }
  }
}
function setup(online = false, joining = false, code = '', match = null) {
  dialog(
    joining ? 'Join a table' : online ? 'Host online' : 'Play locally',
    `<form id="seatForm">
    ${joining ? '' : badge(formats[mode])}
    <label>Display name<input required maxlength="22" name="name" value="${esc(name)}"></label>
    ${match ? '<p>Tidehall manual table · ' + esc(formats[mode]) + ' · ' + esc(code) + '</p>' : joining ? `<label>Room code<input required name="code" autocomplete="off" autofocus autocapitalize="characters" placeholder="8-character code" value="${esc(code)}"></label>` : ''}
    ${match && joining ? '<p class="hint">Joining shares your selected list with this host.</p>' : ''}
    <p class="hint">${online ? 'Online play uses PeerJS signaling and WebRTC. The host handles all hands. Only join people you trust, since connections can expose network addresses.' : 'Set up seats and decks before you start. Local play works on one device.'}</p>
    <button class="gold">${joining ? 'Join table' : 'Open lobby'}</button>
  </form>`,
  )
  form('#seatForm', (v) => {
    const c = String(match?.code || v.get('code') || '')
      .trim()
      .toUpperCase()
      .replace(/[\s-]/g, '')
    if (joining && !validCode(c)) throw Error('Check the eight-character room code.')
    name = trim(v.get('name'), 22) || 'Player'
    save('name', name)
    direct = match
    pairing = null
    if (joining) {
      close()
      position('room')
      newRoom()
      room.join(c, name)
    } else create(online ? 'online' : 'local')
  })
}
function addBot(quick = false) {
  dialog(
    'Bot opponent',
    `<form id="botForm"><label>Difficulty<select name="level"><option value="easy">Easy · casual moves</option><option value="normal" selected>Normal · balanced</option><option value="hard">Hard · defensive</option></select></label>
  <p>Choose a signal card, then a lane. Collect three beacons to win.</p><button class="gold">${quick ? 'Start Beacon Run' : 'Add bot'}</button></form>`,
  )
  form('#botForm', (v) => {
    close()
    if (quick) create('local')
    const botName = bots.find((n) => !room.members.some((p) => p.name === n)) || 'Bot'
    room.add({ bot: true, level: v.get('level'), name: botName })
    if (quick) room.start()
  })
}
function leave() {
  room?.close()
  room = null
  snap = null
  close()
  if (direct) {
    const last = direct.hash
    direct = null
    paired(route(last))
    return
  }
  history.replaceState(null, '', location.pathname)
  home()
}
Object.assign(handlers, {
  forge: () => openForge(),
  forgePick: pickForForge,
  forgeImport: () => quickImport(mode, forgeChoice),
  forgeReview: () => reviewDeck(mode, decks[mode], forgeChoice),
  livePair: () => {
    const href = decks[mode]?.url
    const id = href?.match(/^https:\/\/moxfield\.com\/decks\/([a-zA-Z0-9_-]+)$/)?.[1]
    location.assign('./live.html#format=' + mode + (id ? '&deck=' + id : ''))
  },
  duel: () => paired({ mode, solo: false }),
  practice: () => paired({ mode, solo: true }),
  recentPair: () => paired(route(recent())),
  endPair: finishPair,
  pairScreen: () => pairing.render(),
  reviewChosen: () => reviewDeck(mode, decks[mode], setChoice(mode)),
  home,
  table,
  format: switchMode,
  rules,
  checkRules,
  guide: () => help((room?.mode || mode) === 'beacon'),
  beaconHelp: () => help(true),
  manualHelp: () => help(false),
  profile: () => {
    dialog(
      'Player profile',
      `<form id="person"><label>Display name<input required maxlength="22" name="name" value="${esc(name)}"></label><button class="gold">Save name</button></form>`,
    )
    form('#person', (v) => {
      name = trim(v.get('name'), 22) || 'Player'
      save('name', name)
      close()
      header()
    })
  },
  decks: () => library(),
  quick: () => quickImport(mode, setChoice(mode)),
  useSelected: () => submitDeck(decks[room.mode]),
  pickSeat: (id) => library(id),
  join: () => setup(true, true),
  host: () => setup(true),
  local: () => setup(),
  bot: () => addBot(true),
  addBot: () => addBot(),
  addSeat: () => {
    dialog(
      'Add local player',
      '<form id="player"><label>Display name<input required name="name" autofocus maxlength="22" value="Player ' +
        (room.members.length + 1) +
        '"></label><button class="gold">Add player</button></form>',
    )
    form('#player', async (v) => {
      const r = room
      const deck = r.mode === 'beacon' ? null : await defaultDeck(r.mode, r.members.length)
      if (room !== r || r.match) return
      close()
      r.add({ name: trim(v.get('name'), 22) || 'Player', deck })
    })
  },
  seatReport: (id) => {
    const p = room?.members.find((p) => p.id === id)
    if (!p || room.match || (room.kind === 'online' && id !== room.self)) return
    reviewDeck(room.mode, p.deck, setChoice(room.mode, id), true)
  },
  start: () => {
    if (
      !race() &&
      (!Number.isInteger(opts.hand) ||
        opts.hand < 0 ||
        opts.hand > 20 ||
        !Number.isInteger(opts.life) ||
        opts.life < 1 ||
        opts.life > 999)
    )
      throw Error('Set life to 1–999 and hand size to 0–20.')
    return checkedStart()
  },
  resume: () => {
    const prior = read('session')
    if (prior?.version !== 1 || !prior.match) return toast('No saved game.')
    mode = prior.mode
    opts = { life: mode === 'commander' ? 40 : 20, hand: 7, assist: !!prior.match.assist }
    newRoom()
    Object.assign(room, {
      host: true,
      kind: 'local',
      members: prior.members,
      match: prior.match,
      mode,
      self: prior.self,
      cover: prior.members.filter((p) => !p.bot).length > 1,
    })
    room.update()
  },
  forget: () =>
    ask('Delete saved match?', 'Your decks will stay on this device.', 'Delete', () => {
      save('session', null)
      home()
    }),
  kick: (id) => room.kick(id),
  invite: async () => {
    const url = shareUrl()
    try {
      await navigator.clipboard.writeText(url)
      toast('Invite link copied.')
    } catch {
      dialog(
        'Invite a friend',
        `<p>Send this link to someone you trust.</p><input value="${esc(url)}" readonly aria-label="Invite link">`,
      )
      modal.querySelector('input').select()
    }
  },
  retry: () => room.retry(),
  lobby: () =>
    ask('Return to lobby?', 'The current game will end for everyone.', 'Return to lobby', () => {
      if (room.kind === 'local') save('session', null)
      room.back()
    }),
  leave: () => {
    if (!snap?.match || snap.match.winner) return leave()
    ask(
      'Leave this table?',
      room.kind === 'local'
        ? 'This local match can be resumed from Play until another game starts.'
        : room.host
          ? 'This ends the session for all players.'
          : 'You can rejoin the same table in this tab while the host is connected.',
      'Leave',
      leave,
    )
  },
})
if (!/^#forge(?:-join)?$/.test(location.hash)) home()
init
  .then(async () => {
    for (const m of ['commander', 'standard']) {
      if (!decks[m]) {
        const initial = await defaultDeck(m)
        decks[m] ??= initial
      }
      if (
        room?.host &&
        !room.match &&
        room.mode === m &&
        room.members[0] &&
        !room.members[0].deck &&
        decks[m]
      )
        room.setDeck(room.members[0].id, decks[m])
    }
    if (section === 'home') home()
    if (section === 'forge' && !$('#forgeUrl')?.value && !modal.open) openForge(mode, forgeGuest)
    if (section === 'rules') rules()
  })
  .catch(() => toast('Local lists unavailable. You can still import a deck.'))
fetch('rules.json', { cache: 'no-cache' })
  .then((r) => r.json())
  .then((d) => {
    if (/^https:\/\/media\.wizards\.com\/[0-9]{4}\/downloads\/[A-Za-z0-9%_.-]+\.pdf$/i.test(d.url))
      rulesData = d
    if ($('#official')) $('#official').innerHTML = reference()
  })
  .catch(() => {})
function openLink() {
  if (room) return
  const key = location.hash.slice(1)
  try {
    const match = route(location.hash)
    if (match) return paired(match)
  } catch (e) {
    toast(e.message)
  }
  if (pairing) {
    pairing = null
    home()
  }
  if (key === 'forge' || key === 'forge-join') return openForge(mode, key === 'forge-join')
  const invite = new URLSearchParams(key).get('join')?.toUpperCase()
  if (invite && validCode(invite)) setup(true, true, invite)
  else if (key === 'decks') library()
  else if (key === 'rules') rules()
  else if (Object.hasOwn(formats, key)) {
    mode = key
    home()
  }
}
openLink()
window.addEventListener('hashchange', openLink)
window.addEventListener('beforeunload', (e) => {
  if (room?.kind === 'online' && room.host && room.match && !room.match.winner) {
    e.preventDefault()
    e.returnValue = ''
  }
})
