import { $, main, icon, btn, esc, external, toast, dialog, close, handlers, safe, ask, read } from './ui.js'
import { formats } from './engine.js'
import { matchHash, destination, advice, deckText, directCode } from './challenge.js'
import { defaultDeck, deckStamp, quickImport, reviewDeck, shelf } from './shelf.js'

const gameSite = 'https://www.maintable.app/en/mtg/pages/play/'
const inviteUrl = (t) => location.href.split(/[?#]/)[0] + matchHash(t.mode, t.ticket)
function remember(link) {
  try {
    sessionStorage.setItem('th:latest-pair', link)
  } catch {}
}
export function recent() {
  try {
    return sessionStorage.getItem('th:latest-pair') || ''
  } catch {
    return ''
  }
}
async function copy(value, label) {
  try {
    await navigator.clipboard.writeText(value)
    toast(label + ' copied.')
  } catch {
    dialog(
      'Copy ' + label.toLowerCase(),
      '<p>Select and copy this text.</p><textarea readonly rows="6" id="transfer" aria-label="Copy text">' +
        esc(value) +
        '</textarea>',
    )
    $('#transfer').select()
  }
}
function seat(t, bot) {
  const deck = bot ? t.opponent : t.deck
  const key = bot ? 'cpu' : 'you'
  const note = advice(deck, t.mode)
  return `<div class="loadout">
  <div class="row">
    <span class="cover tone${bot ? 1 : t.mode === 'commander' ? 2 : 3}">${icon(bot ? 'bot' : t.mode === 'commander' ? 'crown' : 'swords', 24)}</span>
    <div><div class="kicker">${bot ? 'Bot deck' : 'Your deck'}</div>
    <h3>${esc(deck?.title || 'Choose a deck')}</h3>
    <p class="hint">${deckStamp(deck, t.mode)}${deck?.side.length ? ' · ' + deck.side.length + ' sideboard' : ''}</p></div>
  </div>
  <div class="buttons">${btn('pickList', 'Browse decks', 'layers', 'compact', key)}${btn('bringList', 'Import', 'upload', 'compact', key)}${deck ? btn('reviewList', 'Review', 'pencil', 'link', key) : ''}</div>
  ${bot && deck ? btn('copyRival','Copy bot list','copy','link') : ''}
  ${note ? '<p class="hint notice">' + esc(note) + '</p>' : ''}</div>`
}
function sendInvite(t) {
  return `<div class="loadout handoff">
  <div class="kicker">${icon('link-2', 16)} Your shared table</div>
  <h3>Table ${esc(t.ticket.slice(0, 8).toUpperCase())}</h3>
  <p>${t.visiting ? 'You’re on the same invite. Choose your own deck above, then enter the table.' : 'Send the invite to your friend. Each of you picks a deck and enters separately.'}</p>
  <div class="buttons">${btn('copyPair', 'Copy invite', 'copy', 'compact')}${navigator.share ? btn('sendPair', 'Share', 'share-2', 'link') : ''}</div>
  <p class="hint">Only the format and table ID travel in this link. Keep it between you two.</p>
  </div>`
}
function options(t) {
  return `<details class="panel routes"><summary>More ways to play</summary>
  ${
    !t.solo
      ? `<h3>Stay in Tidehall</h3><p>Use this same invite for a manual table. One player hosts and waits for “Online”. The other joins. The host starts once both decks appear.</p>
   <div class="buttons">${btn('directPair', 'Host here', 'globe', 'compact', 'host')}${btn('directPair', 'Join here', 'link-2', 'compact', 'join')}</div>
   <p class="hint">Both players use this option together. WebRTC connections can reveal network addresses. The host can see all cards. Play with someone you trust.</p>`
      : ''
  }
  ${!t.solo ? `<h3>Play together against bots</h3><p>When your Moxgate lobby offers extra chairs, the host can add computer opponents. Check Settings for Co-op vs AI. ${external("https://www.moxgate.com/faq/","Table options")}</p>` : ''}
  <h3>Copy your list to another service</h3>
  <p>Use a text import in MainTable. For a four-seat Commander game, invite your friend by username and fill the two open seats with bots in an automated lobby. For Standard, create a duel. Accounts and compatible decks are required.</p>
  <div class="buttons">${btn('exportPair', 'Copy my list', 'copy', 'compact', '', t.deck ? '' : 'disabled')}
  ${external('https://www.maintable.app/en/guides/decks/import-deck/', 'Import help')}
  ${external(gameSite + (t.solo ? 'against-ai/' : t.mode === 'commander' ? 'commander/' : 'duel/'), 'Open MainTable')}</div></details>`
}

export class Pairing {
  constructor({ mode, solo, ticket }, callbacks) {
    this.mode = mode
    this.solo = solo
    this.visiting = !!ticket
    try {
      if (ticket && sessionStorage.getItem('th:created-pair') === ticket) this.visiting = false
    } catch {}
    this.ticket = solo ? '' : ticket || crypto.randomUUID()
    this.style = 'balanced'
    this.callbacks = callbacks
    this.deck = callbacks.initial
    this.hash = solo ? '#practice=' + mode : matchHash(mode, this.ticket)
    history.replaceState(null, '', location.pathname + this.hash)
    if (!solo) {
      remember(this.hash)
      if (!ticket) this.asHost()
    }
  }
  asHost() {
    this.visiting = false
    try {
      sessionStorage.setItem('th:created-pair', this.ticket)
    } catch {}
  }
  async start() {
    this.render()
    // New devices get a different sample deck so an invite is playable immediately.
    const otherSample = this.visiting && !read('chosen-' + this.mode)
    const [first, second] = await Promise.all([
      this.deck || defaultDeck(this.mode),
      this.solo || otherSample ? defaultDeck(this.mode, 1) : null,
    ])
    if (!this.callbacks.active()) return
    this.deck ??= otherSample && second ? second : first
    if (this.solo) this.opponent ??= second
    if (this.opponent && this.deck?.title === this.opponent.title && !this.customBot)
      this.opponent = (await defaultDeck(this.mode, 2)) || this.opponent
    if (this.callbacks.active() && this.visible) this.render()
  }
  pick(key = 'you', how = 'browse') {
    const bot = key === 'cpu'
    const choose = (d) => {
      if (!this.callbacks.active()) return
      if (bot) {
        this.opponent = d
        this.customBot = true
      } else {
        this.deck = d
        this.callbacks.save(d)
      }
      this.render()
    }
    if (how === 'review') return reviewDeck(this.mode, bot ? this.opponent : this.deck, choose)
    if (how === 'import') return quickImport(this.mode, choose)
    close()
    this.visible = false
    this.callbacks.page('decks')
    shelf(this.mode, choose, () => this.render())
  }
  open() {
    if (!navigator.onLine) return toast('Reconnect to the internet to open Moxgate.')
    if (!this.href) return toast('Choose decks first.')
    // A user click, not a background request, is the only way the lists leave this page.
    const a = document.createElement('a')
    a.href = this.href
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    document.body.append(a)
    a.click()
    a.remove()
    $('#launch').querySelector('span').textContent = this.solo ? 'Play again' : 'Reopen my seat'
    $('#launchHelp').textContent = this.solo
      ? 'Confirm your deck if asked. At an open seat select Choose. Pick a rival or paste the bot list as a custom deck.'
      : 'Confirm your deck if prompted. The guest selects Ready and the host starts. If the room times out, reopen your seat with the same invite.'
  }
  bind() {
    Object.assign(handlers, {
      pickList: (key) => this.pick(key),
      bringList: (key) => this.pick(key, 'import'),
      reviewList: (key) => this.pick(key, 'review'),
      copyPair: () => copy(inviteUrl(this), 'Invite link'),
      sendPair: async () => {
        try {
          await navigator.share({ title: 'Tidehall · ' + formats[this.mode], url: inviteUrl(this) })
        } catch (e) {
          if (e.name !== 'AbortError') await copy(inviteUrl(this), 'Invite link')
        }
      },
      copyRival: () => copy(deckText(this.opponent), 'Bot list'),
      exportPair: () => copy(deckText(this.deck), 'Deck list'),
      openSeat: () => this.open(),
      directPair: (key) => this.callbacks.direct(key, directCode(this.ticket), this.deck),
      freshPair: () =>
        ask(
          'Make a new invite?',
          'Both players must use the new link to meet at a new table. Your decks stay selected.',
          'New invite',
          () => {
            this.ticket = crypto.randomUUID()
            this.asHost()
            this.hash = matchHash(this.mode, this.ticket)
            history.replaceState(null, '', location.pathname + this.hash)
            remember(this.hash)
            this.render()
          },
        ),
    })
  }
  async prepare() {
    const button = $('#launch')
    this.href = ''
    button.disabled = true
    const version = (this.revision = (this.revision || 0) + 1)
    const message = $('#launchHelp')
    if (!this.deck || (this.solo && !this.opponent)) {
      message.textContent = 'Choose ' + (this.solo ? 'both decks' : 'a deck') + ' to continue.'
      return
    }
    message.textContent = 'Preparing deck…'
    try {
      const href = await destination(this)
      if (!button.isConnected || this.revision !== version) return
      this.href = href
      button.disabled = false
      message.textContent = this.solo
        ? 'At an open seat, select Choose to pick a rival. Use Copy bot list for a custom deck.'
        : 'Check for Rules Enforced. Confirm your deck, then the guest selects Ready and the host starts. Unsupported cards may switch play to Casual.'
    } catch (e) {
      if (this.revision === version) message.textContent = e.message
    }
  }
  render() {
    if (!this.callbacks.active()) return
    this.visible = true
    close()
    this.callbacks.page('pair')
    this.bind()
    main.innerHTML = `<div class="pairing">
      <div class="stripe thin">${btn('endPair', 'Back to play', 'arrow-left', 'link')}${this.solo ? btn('rules', 'Rules & guides', 'book-open', 'link') : btn('freshPair', 'New invite', 'refresh-cw', 'link')}</div>
      <div class="duelHead">
       <div class="kicker">${icon('swords')} ${formats[this.mode]} · ${this.solo ? 'Solo practice' : 'Two players'}</div>
       <h1>${this.solo ? 'Play a bot' : this.visiting ? 'Join a friend' : 'Play a friend'}</h1>
       <p>${this.solo ? 'Choose both decks and the way your opponent plays.' : this.visiting ? 'This invite is ready. Pick your deck and enter.' : 'Share one invite. Bring your own decks.'}</p>
      </div>
      <div class="pairBody">
       <div class="panel roster">
        ${seat(this, false)}
        ${this.solo ? seat(this, true) : sendInvite(this)}
       </div>
       <div class="panel enter">
        <div class="kicker">${icon('zap', 16)} Rules by Forge</div>
        <h2>${this.solo ? 'Bot duel' : 'Your seat'}</h2>
        ${this.solo ? `<label>Bot playstyle<select id="botStyle">${['balanced', 'aggressive', 'defensive'].map((v) => `<option value="${v}" ${this.style === v ? 'selected' : ''}>${v[0].toUpperCase() + v.slice(1)}</option>`).join('')}</select></label>` : ''}
        <p>Play in a new tab on Moxgate. It handles supported card effects, turns and responses.</p>
        <button class="gold" id="launch" data-do="openSeat" disabled><span>${this.solo ? 'Start bot duel' : 'Enter table'}</span>${icon('arrow-up-right')}</button>
        <p id="launchHelp" role="status"></p>
        <p class="hint">Continuing sends ${this.solo ? 'both deck lists' : 'your deck list and table ID'} to Moxgate in the URL. Games may be recorded for AI training. ${external('https://www.moxgate.com/privacy', 'Privacy')}</p>
       </div>
      </div>
      ${options(this)}
    </div>`
    if (this.solo)
      $('#botStyle').onchange = (e) => {
        this.style = e.target.value
        this.prepare()
      }
    safe(() => this.prepare())
  }
}
