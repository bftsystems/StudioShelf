import { $, dialog, modal, close, form, esc, toast, read, save, icon, ask } from './ui.js'
import { moxUrl } from './decks.js'
import { invitation, LiveLink } from './live-link.js'
import { TabShare, canPresent } from './live-share.js'
let config,
  link,
  share,
  profile,
  other,
  deck = '',
  turn = 1
let life = 40
const notice = (text) => ($('#notice').textContent = text)
const line = (name, message) => {
  const item = document.createElement('p'),
    label = document.createElement('strong')
  label.textContent = name
  item.append(label, ' ', message)
  const log = $('#log')
  log.append(item)
  if (log.childElementCount > 90) log.firstElementChild.remove()
  log.scrollTop = log.scrollHeight
}
const button = (id, symbol) => {
  const b = $(id)
  b.insertAdjacentHTML('afterbegin', icon(symbol, 16))
}
for (const [id, name] of Object.entries({
  copy: 'link-2',
  launch: 'arrow-up-right',
  selectTab: 'monitor-smartphone',
  pause: 'eye-off',
  crop: 'settings-2',
  roll: 'dice-5',
  flip: 'rotate-cw',
  float: 'monitor-smartphone',
  learn: 'circle-help',
  pass: 'arrow-right',
  retry: 'refresh-cw',
}))
  button('#' + id, name)
function update() {
  const ours = link.guest ? turn % 2 === 0 : turn % 2 === 1
  $('#turn').textContent = 'Turn ' + turn
  $('#current').textContent = !link.ready ? 'Waiting for a friend' : ours ? 'Your turn' : other + '’s turn'
  $('#pass').disabled = !link.ready || !ours
  $('#send').disabled = !link.ready
  $('#ours').classList.toggle('onTurn', link.ready && ours)
  $('#theirs').classList.toggle('onTurn', link.ready && !ours)
  $('#myTotal').textContent = life
  $('#otherName').textContent = link.ready ? other : 'Open seat'
  $('#myName').textContent = profile + ' · You'
  $('#myTotal').style.fontSize = String(life).length > 3 ? '19px' : ''
  $('#copy').hidden = link.guest
  if (!canPresent()) $('#startPreview').hidden = true
  $('#launch').textContent = deck ? 'Open playtester' : 'Add Moxfield link'
  button('#launch', 'arrow-up-right')
  $('#change').hidden = !deck
  $('#focus').disabled = $('#remote').hidden
}
function localLife(n) {
  if (!Number.isSafeInteger(n) || Math.abs(n) > 9999) return
  life = n
  update()
  link.send({ type: 'life', n })
}
function remote(stream) {
  const video = $('#remote')
  if (!stream && document.pictureInPictureElement === video) document.exitPictureInPicture().catch(() => {})
  video.srcObject = stream
  video.hidden = !stream
  if (stream) video.play().catch(() => notice('Click the other player’s board to start their video.'))
  $('#remotePort .waiting').hidden = !!stream
  $('#float').hidden = !stream || !document.pictureInPictureEnabled
  $('#focus').disabled = $('#remoteZoom').disabled = !stream
  if (!stream) setFocus(false)
  if (!stream && $('#remotePort').classList.contains('zoomed')) zoom('#remotePort')
  $('#remoteState').textContent = stream ? 'Live' : link.ready ? 'Private' : 'Waiting'
  $('#remoteTitle').textContent = link.ready ? 'Waiting for a battlefield' : 'The other side of the table'
  $('#prompt').textContent = link.ready
    ? 'Your friend can start sharing after checking their crop.'
    : link.guest
      ? 'Waiting for the host.'
      : 'Copy your invite and send it privately to your friend.'
}
function setFocus(active) {
  $('#studio').classList.toggle('focused', active)
  $('#focus').textContent = active ? 'Show both boards' : 'Focus opponent'
}
function indicator(port, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > 1 || y > 1) return
  const area = $(port),
    el = area.querySelector('.pointer'),
    video = area.querySelector('canvas,video')
  if (video.hidden) return
  const rect = video.getBoundingClientRect(),
    parent = area.getBoundingClientRect()
  el.style.left = rect.left - parent.left + x * rect.width + 'px'
  el.style.top = rect.top - parent.top + y * rect.height + 'px'
  el.hidden = false
  clearTimeout(el.hide)
  el.hide = setTimeout(() => (el.hidden = true), 2300)
}
function zoom(port) {
  const el = $(port)
  const on = el.classList.toggle('zoomed')
  el.closest('.feed').querySelector('.feedBar button').textContent = on ? 'Fit' : 'Zoom'
  if (!on) el.querySelector('canvas,video').style.transformOrigin = ''
}
for (const [port, who] of [
  ['#myPort', 'self'],
  ['#remotePort', 'other'],
]) {
  const area = $(port),
    video = area.querySelector('canvas,video')
  const relative = (e) => {
    const r = area.getBoundingClientRect()
    return [(100 * (e.clientX - r.left)) / r.width, (100 * (e.clientY - r.top)) / r.height]
  }
  area.onpointermove = (e) => {
    if (!area.classList.contains('zoomed')) return
    const [x, y] = relative(e)
    video.style.transformOrigin = x + '% ' + y + '%'
  }
  video.onclick = (e) => {
    if (video.paused) video.play().catch(() => {})
    const r = video.getBoundingClientRect(),
      x = (e.clientX - r.x) / r.width,
      y = (e.clientY - r.y) / r.height
    indicator(port, x, y)
    link.send({ type: 'point', who, x, y })
  }
}
const events = {
  status(label, message) {
    $('#network').textContent = label
    $('#copy').disabled = label !== 'Invite ready'
    $('#retry').hidden = label !== 'Disconnected'
    notice(
      message ||
        (label === 'Invite ready'
          ? 'Copy the invite for your friend. You can prepare your private preview while you wait.'
          : 'Waiting for the room service…'),
    )
    update()
  },
  joined(name) {
    other = name
    $('#network').textContent = 'Connected'
    $('#retry').hidden = true
    $('#copy').disabled = true
    $('#otherTotal').textContent = '—'
    line('Table', name + ' joined.')
    update()
    remote(null)
    share.render()
    link.send({ type: 'life', n: life })
    if (!link.guest) link.send({ type: 'turn', n: turn })
    notice(
      'Open your playtester, select its tab and review your private preview. Click either board to point.',
    )
  },
  disconnected() {
    share?.stop('')
    $('#otherTotal').textContent = '—'
    if (other) line('Table', other + ' disconnected. Sharing stopped.')
    other = null
    update()
  },
  video: remote,
  viewing() {
    if (share.output) $('#mineState').textContent = 'Sharing live'
  },
  mediaError() {
    share.pause('The video link failed. Check the connection and select Review crop to try again.')
  },
  receive(m) {
    switch (m.type) {
      case 'life':
        if (Number.isSafeInteger(m.n) && Math.abs(m.n) <= 9999) {
          $('#otherTotal').textContent = m.n
          $('#otherTotal').style.fontSize = String(m.n).length > 3 ? '19px' : ''
        }
        break
      case 'chat':
        if (typeof m.text === 'string') line(other, m.text.slice(0, 320))
        break
      case 'turn':
        if (link.guest && Number.isSafeInteger(m.n) && m.n > 0 && m.n < 100000) {
          turn = m.n
          update()
        }
        break
      case 'pass':
        if (!link.guest && turn % 2 === 0 && m.n === turn) {
          turn++
          link.send({ type: 'turn', n: turn })
          update()
        }
        break
      case 'point':
        indicator(m.who === 'self' ? '#remotePort' : '#myPort', m.x, m.y)
        break
    }
  },
}
function edit() {
  dialog(
    'Your playtester',
    '<form id="deckForm"><label>Moxfield deck URL<input required autofocus id="newDeck" type="text" inputmode="url" value="' +
      esc(deck) +
      '" placeholder="https://moxfield.com/decks/…"></label><button class="gold">Set deck</button></form>',
  )
  form('#deckForm', () => {
    const next = moxUrl($('#newDeck').value).url
    if (share.input) share.stop()
    deck = next
    update()
    close()
  })
}
$('#change').onclick = edit
$('#launch').onclick = () => {
  if (!deck) return edit()
  window.open(
    deck + '/goldfish',
    '_blank',
    'noopener,noreferrer,popup,width=' +
      Math.max(800, Math.round(screen.availWidth * 0.65)) +
      ',height=' +
      Math.max(600, screen.availHeight - 100),
  )
  notice(
    'Moxfield opens in its own window. If it does not open, enable pop-ups for Tidehall or open the deck manually and choose Playtest.',
  )
}
$('#learn').onclick = () =>
  dialog(
    'Live table',
    `<p>Each player chooses their own deck. The host creates one table and sends the private invite to the other player. Keep that link private.</p>
<p>Open the playtester in another window. Moxfield provides the cards and controls. Arrange your windows side by side. Use <b>Select tab</b> to choose your playtester tab, then drag a rectangle around only the battlefield. Check the highlighted region and choose <b>Share highlighted area</b>.</p>
<p>Anything that appears inside the area is visible to your friend, including card previews. <b>Pause</b> before opening private views, zooming the page or navigating away. Press Esc while Tidehall has focus to pause. Stop turns off capture.</p>
<p>Click either board to point, zoom to read details or use <b>Float opponent</b> where available. Enter life totals and pass turns here. Resolve card actions with your friend. Tidehall does not control Moxfield or import the deck in this mode.</p>
<p>For a connection problem, try Reconnect. If direct video is blocked, return to Tidehall for an automated match on Moxgate.</p>`,
  )
$('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(link.url)
    toast('Private invite copied.')
  } catch {
    dialog('Copy invitation', '<input readonly id="invite" value="' + esc(link.url) + '">')
    $('#invite').select()
  }
}
$('#retry').onclick = () => link.connect()
$('#pass').onclick = () => {
  if (!link.ready || $('#pass').disabled) return
  if (link.guest) link.send({ type: 'pass', n: turn })
  else {
    turn++
    link.send({ type: 'turn', n: turn })
    update()
  }
}
$('#float').onclick = async () => {
  try {
    if (document.pictureInPictureElement) await document.exitPictureInPicture()
    else await $('#remote').requestPictureInPicture()
  } catch {
    notice('Floating video is unavailable. Use Focus opponent or place the two windows side by side.')
  }
}
$('#focus').onclick = () => setFocus(!$('#studio').classList.contains('focused'))
$('#myZoom').onclick = () => zoom('#myPort')
$('#remoteZoom').onclick = () => zoom('#remotePort')
$('#add').onclick = () => localLife(life + 1)
$('#subtract').onclick = () => localLife(life - 1)
$('#myTotal').onclick = () => {
  dialog(
    'Set your life total',
    '<form id="setLife"><label>New total<input type="number" required step="1" min="-9999" max="9999" autofocus id="total" value="' +
      life +
      '"></label><button class="gold">Set total</button></form>',
  )
  form('#setLife', () => {
    localLife($('#total').valueAsNumber)
    close()
  })
}
function say(text) {
  line('You', text)
  link.send({ type: 'chat', text })
}
$('#roll').onclick = () => say('Rolled a ' + (1 + Math.floor(Math.random() * 20)) + ' on a d20.')
$('#flip').onclick = () => say(Math.random() < 0.5 ? 'Flipped heads.' : 'Flipped tails.')
form('#chat', () => {
  const msg = $('#message').value.trim()
  if (msg && link.ready) {
    say(msg)
    $('#message').value = ''
  }
})
function exit(e) {
  if (!link) return
  e.preventDefault()
  if (share.output) share.pause('Sharing paused.')
  ask(
    'Leave this table?',
    'Your video and connection will close. A host leaving ends the room.',
    'Leave',
    () => {
      link.close()
      location.replace('open.html')
    },
  )
}
$('#home').onclick = $('#leave').onclick = exit
window.addEventListener('pagehide', () => link?.close())
window.addEventListener('pageshow', (e) => {
  if (e.persisted && link) events.status('Disconnected', 'This window was restored. Reconnect to continue.')
})
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && share?.output) share.pause('Sharing paused. Review the crop to resume.')
})
try {
  config = invitation(location.hash)
  $('#format').value = config.format
  $('#nickname').value = String(read('name', 'Player')).slice(0, 22)
  if (config.deck) $('#deck').value = moxUrl('https://moxfield.com/decks/' + config.deck).url
  $('#nickname').disabled = false
  $('#deck').disabled = false
  $('#enter').disabled = false
  $('#enter').textContent = 'Create table'
  $('#format').disabled = !!config.room
  if (config.room) {
    $('#role').textContent = 'Invitation · Seat 2'
    $('#headline').textContent = 'Join your friend'
    $('#enter').textContent = 'Join table'
  }
  if (!canPresent())
    $('#support').textContent =
      'This browser can watch and chat. To share a playtester tab, use desktop Chrome or Edge.'
} catch (e) {
  $('#enter').disabled = true
  $('#enter').textContent = 'Table unavailable'
  $('#support').textContent = e.message
}
form('#setup', () => {
  if (link || !config || $('#enter').disabled) return
  if (!window.Peer || !crypto.randomUUID) throw Error('Use a current browser and reload Tidehall over HTTPS.')
  profile = $('#nickname').value.trim() || 'Player'
  save('name', profile)
  config.format = $('#format').value
  const typed = $('#deck').value.trim()
  if (typed) deck = moxUrl(typed).url
  life = config.format === 'commander' ? 40 : 20
  link = new LiveLink(config, profile, events)
  share = new TabShare(link, notice)
  $('#back').hidden = $('#welcome').hidden = true
  $('#leave').hidden = $('#studio').hidden = false
  document.body.classList.add('seated')
  line('Table', 'Private ' + (life === 40 ? 'Commander' : 'Standard') + ' session.')
  update()
  remote(null)
  link.connect()
})
