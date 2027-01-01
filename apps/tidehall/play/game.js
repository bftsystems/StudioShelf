import { fold } from './names.js'
import { EffectLayer, reduced, showCues } from './effects.js'
import { tableCues } from './cues.js'
import { feedbackOptions } from './feedback.js'
import { Voice } from './voice.js'
import { damageTable, damageRows, highlights, personalize, stackView, spectatorLink } from './atmosphere.js'
// The table screen: takes what the engine says, lets it play out at a pace a
// person can follow, and asks the player only what matters.
import { el, btn, iconBtn, pip, symbols, plural, num, whose, roughly, read, save } from './text.js'
import { Table, indexView, zoneOf, zoneNames } from './table.js'
import { Over, still } from './over.js'
import { Ask, ownerOf } from './ask.js'
import { tell } from './story.js'
import { decide, defaults, speeds } from './auto.js'
import { fallback } from './answers.js'
import { typeLines } from './engine.js'
import * as sfx from './sfx.js'
import * as cards from './cards.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const isOver = (m) => m.kind === 'prompt' && m.prompt.input.type === 'gameOver'
export function loadSettings() {
  const s = read('th2:settings', {}) || {}
  return { ...defaults, ...s, stops: { ...defaults.stops, ...s.stops } }
}

export class GameScreen {
  /**
   * session: { seats, locals, online, answer, concede, undo, canUndo, leave, chat, listen }
   */
  constructor(root, session, { onLeave, onAgain, onBoard }) {
    Object.assign(this, { root, session, onLeave, onAgain, onBoard })
    this.settings = loadSettings()
    this.seat = session.locals[0]
    this.views = []
    this.mem = session.seats.map(() => ({}))
    this.queue = []
    this.log = []
    this.until = 0
    this.started = Date.now()
    this.prints = Object.fromEntries(session.seats.map((s, i) => ['player-' + i, s.prints || new Map()]))
    root.replaceChildren()
    root.className = 'game'
    this.felt = el('div.felt')
    this.askNode = el('div.ask')
    this.tools = el(
      'div.tools-bar',
      {},
      (this.undoBtn = iconBtn('undo', 'Take back your last move', () => this.undo(), { disabled: true })),
      (this.logBtn = iconBtn('log', session.online ? 'Log and chat' : 'What happened', () => this.toggleLog())),
      iconBtn('menu', 'Menu', () => this.menu()),
    )
    this.feed = el('ol.feed', { 'aria-hidden': 'true' })
    root.append(this.felt, this.feed, this.askNode, this.tools)
    this.over = new Over(root)
    this.table = new Table(this.felt, {
      pip,
      tap: (id, place, how) => this.tap(id, place, how),
      drop: (id, target) => this.drop(id, target),
      player: (id) => this.player(id),
      zone: (owner, zone) => this.zone(owner, zone),
      inspect: ({ id, place }) => this.inspect(id, place),
      hover: ({ view, place }) => this.hover(view.card, place),
      hoverEnd: () => this.over.hoverEnd(),
      peek: (v) => (v ? this.hover(v.card, { x: 0, touch: true }) : this.over.hoverEnd()),
    })
    this.effects = new EffectLayer(this.felt)
    this.onVisibility = () => {
      if (document.hidden) {
        this.effects.stop()
        this.banner?.remove()
        sfx.silence()
      }
    }
    document.addEventListener('visibilitychange', this.onVisibility)
    root.classList.toggle('effects-off', this.settings.effects === false)
    root.classList.toggle('effects-subtle', !!this.settings.subtle)
    this.table.prints = this.prints
    this.table.seatAt(this.me)
    if (session.online) this.voice = new Voice(session, this.over)
    this.stackButton = btn('Stack', () => stackView(this), { hidden: true })
    this.stackButton.classList.add('stack-count')
    this.tools.prepend(this.stackButton)
    this.ask = new Ask({
      node: this.askNode,
      table: this.table,
      over: this.over,
      get: () => ({
        view: this.view,
        me: this.me,
        settings: this.settings,
        prints: this.prints,
        mem: this.mem[this.seat],
        kinds: () => this.kinds(),
        shared: session.locals.length > 1,
      }),
    })
    this.resize = new ResizeObserver(() => this.#fit())
    this.resize.observe(root)
    this.onKey = (e) => this.#key(e)
    addEventListener('keydown', this.onKey)
    this.ask.calm('Shuffling up…')
    session.listen({
      message: (seat, m) => this.receive(seat, m),
      busy: (p) => this.busy(p),
      crash: (e) => this.crash(e),
      note: (t) => this.over.toast(t),
      chat: (from, text) => this.said(from, text),
      waiting: (who) => this.waiting(who),
      status: (s) => this.status(s),
      stalled: () => this.stalled(),
      rewind: () => (this.ask.close(), this.ask.calm('Taking that back…')),
      over: () => {},
    })
  }
  get me() {
    return 'player-' + this.seat
  }
  get view() {
    return this.views[this.seat]
  }
  destroy() {
    this.dead = true
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.effects.stop()
    sfx.silence()
    this.voice?.destroy()
    this.broadcast?.stop()
    removeEventListener('keydown', this.onKey)
    clearTimeout(this.thinking)
    clearTimeout(this.wayTimer)
    this.resize.disconnect()
    this.table.destroy()
    this.over.destroy()
    this.root.replaceChildren()
    this.root.className = ''
  }
  #fit() {
    const lay = this.table.lay
    this.root.dataset.form = lay?.form || ''
    if (!lay) return
    const put = (n, b) => (n.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`)
    put(this.askNode, lay.ask)
    this.askNode.style.setProperty('--room', lay.ask.h + 'px')
    if (lay.form === 'tall') put(this.tools, { x: 6, y: lay.phase.y + lay.phase.h / 2 - 17, w: 112, h: 34 })
    else put(this.tools, { x: lay.stack.x, y: 6, w: lay.stack.w, h: 38 })
    if (lay.form === 'wide') put(this.feed, { x: lay.stack.x, y: 52, w: lay.stack.w, h: lay.stack.h })
  }

  // ---- messages from the engine --------------------------------------------
  receive(seat, m) {
    // The end of a game never waits behind a question nobody needs to answer any more.
    if (isOver(m)) {
      this.queue = this.queue.filter(([, x]) => x.kind === 'state')
      this.ask.current = null
    }
    this.queue.push([seat, m])
    this.#pump()
  }
  async #pump() {
    if (this.pumping) return
    this.pumping = true
    try {
      while (this.queue.length && !this.dead) {
        // On a shared device one player finishes before the next is asked.
        if (this.queue[0][1].kind === 'prompt' && this.ask.current && !isOver(this.queue[0][1])) break
        const [seat, m] = this.queue.shift()
        clearTimeout(this.thinking)
        if (m.kind === 'state') this.#state(seat, m)
        else if (m.kind === 'prompt') await this.#prompt(seat, m.prompt)
        else if (m.kind === 'out') this.out()
      }
    } finally {
      this.pumping = false
    }
    if (!this.dead && !this.ask.current) this.#think()
  }
  #state(seat, m) {
    const view = m.state?.gameView
    if (!view) return
    const before = this.views[seat]
    this.views[seat] = view
    if (seat !== this.seat) return
    if (m.jump) {
      this.effects.stop()
      sfx.silence()
      this.banner?.remove()
      this.table.float.replaceChildren()
      this.isOut = this.outShut = null
      this.table.resting = false
      this.queue = this.queue.filter(([s, x]) => s !== seat || x.kind !== 'prompt')
      this.ask.close()
      this.over.closeAll()
      this.ask.calm()
      this.mem[seat] = {}
      this.table.before = undefined
      this.#rewind(view.turn)
    }
    const story = m.jump ? { lines: [], beat: 0 } : tell(before, view, this.me)
    for (const l of story.lines) this.#write(l)
    const oldPlaces = this.table.places
    this.table.update(view, { jump: m.jump || !before })
    highlights(this, view)
    this.broadcast?.send(view)
    this.#fit()
    if (before && !m.jump) {
      const cues = tableCues(before, view, this.me, this.table.before, this.table.index)
      showCues(this, cues, oldPlaces)
      sfx.playCues(cues)
    }
    const pace = speeds[this.settings.speed] * (this.session.online && this.session.seats.filter((s) => s.kind !== 'bot').length > 1 ? 0.55 : 1)
    this.until = Math.max(this.until, performance.now() + story.beat * pace)
    if (story.turn && this.settings.effects !== false && !reduced() && !document.hidden) this.#announce(view)
    this.undoBtn.disabled = !this.session.canUndo(this.seat)
    if (!before) this.#gather(view)
    // Knocked out while other people play on. The very end of a game follows right behind.
    const status = (v) => v?.players.find((p) => p.id === this.me)?.status
    if (!m.jump && this.session.locals.length === 1 && status(before) === 'playing' && status(view) !== 'playing') setTimeout(() => this.out(true), 1500)
  }
  #announce(view) {
    const mine = view.activePlayerId === this.me
    const who = view.players.find((p) => p.id === view.activePlayerId)
    this.banner?.remove()
    const n = (this.banner = el('div.banner' + (mine ? '.mine' : ''), {},
      el('small', {}, 'Turn ' + view.turn),
      el('b', {}, mine ? 'Your turn' : whose(who?.name) + ' turn')))
    this.root.append(n)
    setTimeout(() => n.remove(), 1300)
  }
  async #prompt(seat, p) {
    const type = p.input.type
    if (type === 'gameOver') return this.finish(p.input.winner, p.input.out)
    if (this.isOut === 'silent') this.#backIn()
    const view = this.views[seat]
    if (this.session.locals.length > 1 && (type === 'diceRolled' || type === 'revealCards')) {
      // Everyone around one device sees the dice and the shown cards together.
      const { rolls, cards: list, presentation } = p.input
      const what = JSON.stringify([type, rolls, list?.map((c) => c.id), presentation?.title])
      if (this.seen?.what === what && this.seen.seat !== seat) return this.session.answer(seat, p.promptId, { type: type + 'Acknowledged' }, true)
      this.seen = { what, seat }
    }
    if (type === 'revealCards' && !p.input.cards.length) {
      const t = p.input.presentation?.title || ''
      if (t && !/^AI can't play/.test(t)) {
        // On a wide table the list beside the cards already says it.
        if (this.table.lay?.form !== 'wide') this.over.toast(t)
        this.#write([t])
      }
    }
    // Searching a library shows all of it first; the choice that follows is enough.
    if (type === 'revealCards' && p.input.zone === 'library' && p.input.cards.length > 12)
      return this.session.answer(seat, p.promptId, { type: 'revealCardsAcknowledged' }, true)
    if (type === 'revealCards' && p.input.cards.length && p.input.cards.length <= 3 && ownerOf(p.input) !== 'player-' + seat) {
      await this.#spotlight(p.input)
      if (!this.dead) this.session.answer(seat, p.promptId, { type: 'revealCardsAcknowledged' }, true)
      return
    }
    const choice = decide(p, view, 'player-' + seat, this.settings, this.mem[seat])
    if (choice) {
      if (choice.wait === 'beat') await sleep(Math.max(0, this.until - performance.now()))
      if (this.dead) return
      if (!this.session.answer(seat, p.promptId, choice.output, true)) this.session.answer(seat, p.promptId, fallback(p.input), true)
      return
    }
    if (seat !== this.seat) await this.handover(seat)
    if (this.dead) return
    if (['chooseBlockers', 'chooseAction', 'chooseAttackers'].includes(type)) await sleep(Math.min(650, Math.max(0, this.until - performance.now())))
    if (this.dead) return
    if (document.hidden && this.session.online) sfx.play('ask')
    this.ask.show(p, (output) => {
      this.ask.calm()
      if (!this.session.answer(seat, p.promptId, output)) {
        // Never leave the game hanging on an answer the engine would refuse.
        this.over.toast('That choice was not possible. Try again.')
        this.queue.unshift([seat, { kind: 'prompt', prompt: p }])
      }
      this.#pump()
      this.#think()
    })
  }
  /** A card or two shown to everyone: hold it up for a moment, then carry on. */
  #spotlight(i) {
    const who = this.name(ownerOf(i)) || 'A player'
    this.#write([`${who} shows `, i.cards.flatMap((c, n) => (n ? [', ', { card: c }] : [{ card: c }]))].flat())
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer)
        node.remove()
        resolve()
      }
      const node = el(
        'div.spot',
        { onclick: done },
        el('b', {}, `${who} shows ${i.cards.length > 1 ? 'these cards' : 'this card'}`),
        el(
          'div.row',
          {},
          i.cards.map((c) => still(c, { prints: this.prints[c.ownerId] })),
        ),
      )
      const timer = setTimeout(done, 700 + 1100 * speeds[this.settings.speed] * Math.min(2, i.cards.length))
      this.root.append(node)
    })
  }
  #think() {
    clearTimeout(this.thinking)
    this.thinking = setTimeout(() => {
      if (this.dead || this.ask.current || this.ended || this.isOut === 'silent') return
      const bots = this.session.seats.map((s, i) => [s, i]).filter(([s]) => s.kind === 'bot')
      const active = this.session.seats[+this.view?.activePlayerId?.slice(7)]
      const who =
        this.waitFor && this.waitFor !== this.me
          ? this.session.seats[+this.waitFor.slice(7)]?.name
          : bots.length === 1
            ? bots[0][0].name
            : active?.kind === 'bot'
              ? active.name
              : bots.length
                ? 'The others'
                : ''
      this.ask.calm(who ? (who === 'The others' ? 'The others are thinking…' : who + ' is thinking…') : 'Waiting…')
    }, 650)
  }
  waiting(who) {
    this.waitFor = who
    if (!this.ask.current) this.#think()
  }

  // ---- what the player does --------------------------------------------------
  tap(id, place, how) {
    sfx.unlock()
    if (this.ask.tap(id, place, how)) return this.over.hoverEnd()
    if (how?.touch || place.zone === 'stack') return this.inspect(id, place)
    if (place.zone === 'hand' && this.ask.current?.prompt.input.type === 'chooseAction') {
      const n = this.table.views.get(id)?.node
      n?.classList.remove('no')
      n?.offsetWidth
      n?.classList.add('no')
    }
  }
  drop(id, target) {
    if (this.ask.drop(id, target)) return
    if (this.ask.current?.prompt.input.type === 'chooseAction') this.over.toast('You can’t play that right now.')
  }
  player(id) {
    if (this.ask.player(id)) return
    if (id !== this.me && this.table.others.length > 1 && this.table.lay.form !== 'wide' && this.table.focus !== id) return this.table.look(id)
    this.playerInfo(id)
  }
  zone(owner, zone) {
    if (this.ask.zone(owner, zone)) return
    const z = zoneOf(this.view, owner, zone)
    const belongs = owner === this.me ? 'Your' : whose(this.name(owner))
    if (zone === 'library') return this.over.toast(`${belongs} library has ${plural(z?.count || 0, 'card')}.`)
    const can = new Set((z?.cards || []).filter((c) => this.ask.current?.actionsFor?.(c.id).length).map((c) => c.id))
    this.over.browse({
      title: `${belongs} ${zoneNames[zone].toLowerCase()}`,
      list: (z?.cards || []).slice().reverse(),
      prints: this.prints,
      can,
      onCard: (c) => this.inspect(c.id),
    })
  }
  /** Creature types in my deck, most common first. */
  kinds() {
    const map = new Map()
    const deck = this.session.seats[this.seat]?.deck
    for (const name of [...(deck?.main || []), ...(deck?.leaders || [])]) {
      const type = this.types?.get(name) || cards.faceOf(cards.find(name), name)?.type || ''
      if (!/Creature|Kindred/.test(type)) continue
      for (const t of type.split(' '))
        if (t && !/^(?:Legendary|Snow|Basic|World|Artifact|Creature|Land|Enchantment|Kindred|Instant|Sorcery|Planeswalker|Battle|—)$/.test(t))
          map.set(t.toLowerCase(), (map.get(t.toLowerCase()) || 0) + 1)
    }
    return map
  }
  name(id) {
    return this.view?.players.find((p) => p.id === id)?.name || ''
  }
  hover(card, place) {
    if (!card?.identity?.name) return
    const lay = this.table.lay
    const mode = place.touch ? 'floating' : this.settings.preview || 'docked'
    if (mode === 'off' || (mode === 'docked' && (lay.form === 'tall' || this.logNode))) return
    this.over.hover(card, {
      prints: this.prints[card.ownerId],
      x: place.x,
      w: lay.w,
      dock: mode === 'docked' ? lay.stack : null,
    })
  }
  inspect(id, place) {
    const at = indexView(this.view).get(id)
    const v = this.table.views.get(id)
    const card = place?.item ? place.card : at?.card || v?.card
    if (!card?.identity?.name) return
    this.over.hoverEnd()
    const item = place?.item
    this.over.inspect(item ? { ...card, text: item.text || card.text } : card, {
      prints: this.prints[card.ownerId],
      actions: (!item && this.ask.current?.actionsFor?.(id)) || [],
      canChangeArt: card.ownerId === this.me || !this.session.online,
    })
  }
  #key(e) {
    if (e.defaultPrevented || e.target.closest?.('input, textarea, select, [contenteditable], a') || e.ctrlKey || e.metaKey || e.altKey || this.over.open.length) return
    if (e.key === ' ' || e.key === 'Enter') {
      if (e.target.closest?.('button')) return
      e.preventDefault()
      if (e.repeat) return
      this.ask.press()
    } else if (e.key === 'Escape') this.ask.back()
    else if (e.key === 'z') this.undo()
    else if (e.key === 'l') this.toggleLog()
  }
  async undo(sure) {
    if (!this.session.canUndo(this.seat) || this.rewinding) return
    const wait = this.session.undoTime?.(this.seat) || 0
    if (wait > 8 && sure !== true && !this.session.online)
      return this.confirm(
        'Take your last move back?',
        `The game has to be played out again up to that point. That takes about ${roughly(wait)}.`,
        'Take it back',
        () => this.undo(true),
      )
    this.rewinding = true
    try {
      const ok = await this.session.undo(this.seat)
      if (ok === false) this.over.toast('Nothing to take back.')
      else if (ok === 'no') return
      else if (ok === 'asked') this.over.toast('Asked the table for a take-back.')
      else this.#write([(this.session.locals.length > 1 ? this.session.seats[this.seat].name : 'You') + ' took a move back'])
    } finally {
      this.rewinding = false
    }
  }

  // ---- log, chat and menus ---------------------------------------------------
  #write(line) {
    this.log.push(line)
    if (this.log.length > 600) this.log.shift()
    this.feed.append(this.#line(line))
    while (this.feed.children.length > 18) this.feed.firstChild.remove()
    if (this.logList) {
      this.logList.querySelector('.empty')?.remove()
      this.logList.append(this.#historyRow(line))
      if (this.logList.children.length > 600) this.logList.firstChild.remove()
      this.logList.scrollTop = 1e9
    }
  }
  /** After a take-back, later turns never happened. */
  #rewind(turn) {
    const at = this.log.findIndex((l) => l.turn > turn)
    if (at < 0) return
    this.log.length = at
    this.feed.replaceChildren(...this.log.slice(-18).map((l) => this.#line(l)))
    this.logList?.replaceChildren(...this.log.map((l) => this.#historyRow(l)))
  }
  #historyRow(line) {
    const row = this.#line(line)
    const abilities = Array.isArray(line) ? line.map((part) => part?.ability || '').join(' ') : ''
    row.dataset.search = fold(row.textContent + ' ' + abilities)
    row.hidden = !row.dataset.search.includes(this.logQuery)
    return row
  }
  #line(line) {
    if (line.turn) return el('li.newturn', {}, `Turn ${line.turn}. ${line.who}`)
    if (line.from) return el('li.said', {}, el('b', {}, line.from + ': '), line.text)
    return el(
      'li',
      {},
      line.map((x) => (x?.card ? this.#cardWord(x.card) : typeof x === 'string' ? symbols(x) : null)),
    )
  }
  #cardWord(card) {
    // Keep the public face recorded at the event, even after a zone or face change.
    return el(
      'button.word',
      {
        type: 'button',
        onclick: () => this.over.inspect(card, { prints: this.prints[card.ownerId] }),
        onpointerenter: (e) => e.pointerType === 'mouse' && this.hover(card, { x: 1e5 }),
        onpointerleave: () => this.over.hoverEnd(),
      },
      card.identity?.name || 'a card',
    )
  }
  said(from, text) {
    this.#write({ from, text })
    if (!this.logList) {
      this.over.toast(from + ': ' + text, 5200)
      this.logBtn.classList.add('news')
    }
  }
  toggleLog() {
    this.over.hoverEnd()
    if (this.logNode) {
      this.logNode.remove()
      this.logNode = this.logList = null
      return
    }
    this.logBtn.classList.remove('news')
    this.logQuery = ''
    this.logList = el('ol.lines', {}, this.log.length ? this.log.map((l) => this.#historyRow(l)) : el('li.empty', {}, 'Nothing has happened yet.'))
    const chat =
      this.session.online &&
      el(
        'form.chat',
        {
          onsubmit: (e) => {
            e.preventDefault()
            const input = e.target.elements.text
            const text = input.value.trim().slice(0, 240)
            if (text) this.session.chat(text)
            input.value = ''
          },
        },
        el('input', { name: 'text', placeholder: 'Say something', 'aria-label': 'Message', maxLength: 240, autocomplete: 'off' }),
        el('button.quiet', {}, 'Send'),
      )
    const filter = el('input', {
      type: 'search',
      placeholder: 'Search match history',
      'aria-label': 'Search match history',
      oninput: () => {
        this.logQuery = fold(filter.value)
        for (const r of this.logList.children) r.hidden = !(r.dataset.search || '').includes(this.logQuery)
      },
    })
    this.logNode = el(
      'aside.log',
      { 'aria-label': 'What happened' },
      el(
        'header',
        {},
        el('h2', {}, 'What happened'),
        iconBtn('close', 'Close', () => this.toggleLog()),
      ),
      filter,
      this.logList,
      chat,
    )
    this.root.append(this.logNode)
    this.logList.scrollTop = 1e9
  }
  playerInfo(id) {
    const p = this.view.players.find((x) => x.id === id)
    if (!p) return
    const index = indexView(this.view)
    const rows = damageRows(this.view, p, this.over)
    const c = Object.entries(p.counters || {}).map(([k, n]) => el('li', {}, `${n} ${k}`))
    const zones = ['hand', 'library', 'graveyard', 'exile'].map((z) => `${zoneNames[z]} ${zoneOf(this.view, id, z)?.count || 0}`)
    const deck = this.session.seats[+id.slice(7)]
    const shut = this.over.dialog(
      'chooser',
      el(
        'div.choose-in',
        {},
        el(
          'div',
          {},
          el('h2', {}, p.name),
          deck?.deck?.title && el('p', {}, deck.deck.title),
          el('p', {}, `${num(p.life)} life. ${zones.join(', ')}.`),
          rows.length ? [el('h3', {}, 'Commander damage'), el('ul', {}, rows)] : null,
          c.length ? [el('h3', {}, 'Counters'), el('ul', {}, c)] : null,
          btn('Close', () => shut(), { kind: 'main' }),
        ),
      ),
      { dismiss: () => shut(), label: p.name },
    )
  }
  menu() {
    const s = this.settings
    const keep = () => save('th2:settings', s)
    const check = (label, get, set, hint) =>
      el(
        'label.switch',
        {},
        el('input', { type: 'checkbox', checked: get(), onchange: (e) => (set(e.target.checked), keep()) }),
        el('span', {}, label, hint && el('small', {}, hint)),
      )
    const stop = (k, label) =>
      check(
        label,
        () => s.stops[k],
        (v) => (s.stops[k] = v),
      )
    const speed = el('div.segments', { role: 'group', 'aria-label': 'Pace' })
    const drawSpeed = () =>
      speed.replaceChildren(
        ...[
          ['relaxed', 'Relaxed'],
          ['normal', 'Normal'],
          ['fast', 'Fast'],
        ].map(([v, t]) =>
          el(
            'button' + (s.speed === v ? '.on' : ''),
            { type: 'button', 'aria-pressed': s.speed === v, onclick: () => ((s.speed = v), keep(), drawSpeed()) },
            t,
          ),
        ),
      )
    drawSpeed()
    const shut = this.over.dialog(
      'drawer',
      el(
        'div',
        {},
        el(
          'header',
          {},
          el('h2', {}, 'Table settings'),
          iconBtn('close', 'Close', () => shut()),
        ),
        el(
          'div.row',
          {},
          (this.view?.players.some((p) => Object.keys(p.commanderDamage || {}).length) || this.view?.zones.some((z) => z.zone === 'command' && z.count)) &&
            btn('Commander damage', () => {
              shut()
              damageTable(this)
            }),
          this.voice &&
            btn(this.voice.stream ? 'Voice controls' : 'Voice chat', () => {
              shut()
              this.voice.show()
            }),
          this.session.host &&
            btn(this.broadcast ? 'Spectator controls' : 'Invite spectators', () => {
              shut()
              spectatorLink(this)
            }),
        ),
        personalize(this),
        el('h3', {}, 'Card inspector'),
        el('select', {
          'aria-label': 'Card inspector',
          onchange: (e) => {
            s.preview = e.target.value
            this.over.hoverEnd()
            keep()
          },
        }, [['docked', 'Side panel'], ['floating', 'Large floating card'], ['off', 'Off']].map(([value, label]) =>
          el('option', { value, selected: value === (s.preview || 'docked') }, label))),
        el('p.note', {}, 'Hover to preview. The side panel needs a wide screen. Right-click or hold a card for details.'),
        feedbackOptions(this, keep),
        el('h3', {}, 'Pace of the other players'),
        speed,
        check(
          'Tap my lands for me',
          () => s.autopay,
          (v) => (s.autopay = v),
          'You can still tap lands yourself before casting.',
        ),
        check(
          'Order my triggers for me',
          () => s.autoOrder,
          (v) => (s.autoOrder = v),
        ),
        check(
          'Stop at every chance to act',
          () => s.control,
          (v) => (s.control = v),
          'Full control. Slow, but nothing passes without you.',
        ),
        el(
          'details',
          {},
          el('summary', {}, 'Where to stop'),
          el('p', {}, 'Tidehall already stops when you can answer a spell or an attack. It can also stop here:'),
          el('h4', {}, 'On my turn'),
          stop('myUpkeep', 'Upkeep'),
          stop('myDraw', 'Draw step'),
          stop('myCombat', 'Beginning of combat'),
          stop('myEnd', 'End step'),
          el('h4', {}, 'On other turns, when I can act'),
          stop('theirUpkeep', 'Upkeep'),
          stop('theirDraw', 'Draw step'),
          stop('theirCombat', 'Beginning of combat'),
          stop('theirEnd', 'End step'),
        ),
        el(
          'div.acts',
          {},
          document.fullscreenEnabled &&
            btn(
              document.fullscreenElement ? 'Leave full screen' : 'Full screen',
              () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}), shut()),
              {},
              'expand',
            ),
          !this.ended &&
            btn(
              'Concede',
              () => (shut(), this.confirm('Concede this game?', 'The others play on without you.', 'Concede', () => this.session.concede(this.seat))),
              {},
              'flag',
            ),
          btn('Leave the table', () => (shut(), this.leave()), {}, 'left'),
        ),
      ),
      { dismiss: () => shut(), label: 'Table settings' },
    )
  }
  confirm(title, text, yes, run) {
    const shut = this.over.dialog(
      'chooser',
      el(
        'div.choose-in',
        {},
        el(
          'div',
          {},
          el('h2', {}, title),
          el('p', {}, text),
          el(
            'div.acts',
            {},
            btn('Cancel', () => shut()),
            btn(yes, () => (shut(), run()), { kind: 'main' }),
          ),
        ),
      ),
      { dismiss: () => shut(), label: title },
    )
  }
  leave() {
    if (this.ended) return this.onLeave()
    const saved = this.session.resumable
    this.confirm('Leave the table?', saved ? 'You can pick this game up again from the first page.' : 'The others will play on without you.', 'Leave', () =>
      this.onLeave(),
    )
  }

  // ---- special moments ---------------------------------------------------------
  handover(seat) {
    this.effects.stop()
    this.banner?.remove()
    sfx.silence()
    const name = this.session.seats[seat].name
    return new Promise((resolve) => {
      const shut = this.over.dialog(
        'cover',
        el(
          'div',
          {},
          el('h2', {}, `Pass the device to ${name}`),
          el('p', {}, 'Your hand is hidden until they are ready.'),
          btn(
            `I’m ${name}`,
            () => {
              this.seat = seat
              this.table.seatAt(this.me)
              this.table.before = undefined
              this.table.index = undefined
              this.table.update(this.view, { jump: true })
              this.#fit()
              this.undoBtn.disabled = !this.session.canUndo(seat)
              shut()
              resolve()
            },
            { kind: 'main' },
          ),
        ),
        { label: 'Pass the device' },
      )
      this.ask.calm(`${name} is next`)
    })
  }
  busy(p) {
    if (p === null) {
      this.busyNode?.remove()
      this.busyNode = null
      return
    }
    if (!this.busyNode) {
      this.ask.close()
      this.over.closeAll()
      this.queue = []
      this.busyNode = el('div.over.busy', {}, el('div.box', {}, el('p', {}, 'Setting the table back up…'), el('progress', { max: 1, value: 0 })))
      this.root.append(this.busyNode)
    }
    this.busyNode.querySelector('progress').value = p
  }
  /** Something about the connection. `way` offers a way out after a while. */
  status(text, way) {
    clearTimeout(this.wayTimer)
    this.linkNode?.remove()
    this.linkNode = text && !this.ended ? el('div.link-note', { role: 'status' }, text) : null
    if (!this.linkNode) return
    this.root.append(this.linkNode)
    const note = this.linkNode
    if (way)
      this.wayTimer = setTimeout(
        () => note.append(btn(way.label, () => this.confirm(way.label + '?', 'They are out of this game then, even if they come back.', 'Play on', way.run))),
        15000,
      )
  }
  /** Nobody has been asked anything for over a minute. */
  stalled() {
    if (this.dead || this.ended || this.stallShut) return
    const back = this.session.canUndo(this.seat)
    const end = () => {
      this.stallShut()
      this.stallShut = null
    }
    this.stallShut = this.over.dialog(
      'chooser',
      el(
        'div.choose-in',
        {},
        el(
          'div',
          {},
          el('h2', {}, 'Still thinking'),
          el('p', {}, 'The computer has been working on this for over a minute. You can keep waiting, or take your last move back and play on from there.'),
          el('div.acts', {}, back && btn('Take my last move back', () => (end(), this.undo())), btn('Keep waiting', end, { kind: 'main' })),
        ),
      ),
      { label: 'Still thinking', dismiss: end },
    )
  }
  crash(e) {
    if (this.dead || this.ended) return
    console.error('Rules engine:', e?.message, e?.stack)
    this.busy(null)
    this.ask.close()
    this.ask.calm('')
    const back = this.session.canUndo(this.seat) && !e?.start
    const shut = this.over.dialog(
      'chooser',
      el(
        'div.choose-in',
        {},
        el(
          'div',
          {},
          el('h2', {}, e?.start ? 'The game could not start' : 'The rules engine got stuck'),
          el(
            'p',
            {},
            e?.start
              ? e.message
              : back
                ? 'That can happen with unusual combinations of cards. Taking your last move back usually gets the game going again.'
                : 'This game cannot go on.',
          ),
          el(
            'div.acts',
            {},
            btn('Leave the table', () => (shut(), this.onLeave(true))),
            back && btn('Take my last move back', () => (shut(), this.undo()), { kind: 'main' }),
          ),
        ),
      ),
      { label: 'The rules engine got stuck' },
    )
  }
  /**
   * Knocked out while the others play on. `watching` when there is still something to see:
   * once only computers are left, the rules engine says no more until their game is over.
   */
  out(watching = false) {
    if (this.dead || this.ended || this.isOut) return
    this.isOut = watching ? 'watch' : 'silent'
    const left = (this.view?.players || []).filter((p) => p.status === 'playing' && !this.session.locals.includes(+p.id.slice(7))).map((p) => p.name)
    const names = left.length > 1 ? left.slice(0, -1).join(', ') + ' and ' + left.at(-1) : left[0] || 'The others'
    const title = this.session.locals.length > 1 ? 'The computers win' : 'You’re out of the game'
    if (!watching) {
      this.ask.close()
      this.ask.calm('')
      this.table.rest()
      this.#panelOver(title)
      this.#write([title])
    }
    sfx.play('lose')
    const end = () => {
      this.outShut?.()
      this.outShut = null
    }
    this.outShut = this.over.dialog(
      'ending',
      el(
        'div',
        {},
        el('h2', {}, title),
        el('p', {}, `${plural(this.view?.turn || 0, 'turn')}. ${names} ${left.length === 1 ? 'plays' : 'play'} on without you.`),
        el(
          'div.acts',
          {},
          btn(watching ? 'Stay and watch' : 'Look at the table', end, watching ? { kind: 'main' } : {}),
          watching ? btn('Leave the table', () => (end(), this.leave())) : btn('Change decks', () => this.onLeave(true)),
          !watching && this.onAgain && btn('Play again', () => this.onAgain(), { kind: 'main' }),
        ),
      ),
      { dismiss: end, label: title },
    )
  }
  /** Still in the game after all: a computer was only thinking for a long time. */
  #backIn() {
    this.isOut = null
    this.outShut?.()
    this.outShut = null
    this.table.resting = false
  }
  finish(by, out) {
    if (this.ended) return
    this.ended = true
    this.outShut?.()
    this.outShut = null
    const v = this.view
    const best = out ? null : v?.winnerId || by
    const won = best === this.me
    const winner = v?.players.find((p) => p.id === best)
    this.ask.close()
    this.ask.calm('')
    this.table.rest()
    this.#panelOver()
    if (!this.isOut) sfx.play(won ? 'win' : best || out ? 'lose' : 'release')
    if (won && this.settings.effects !== false && !reduced() && !document.hidden) {
      this.effects.stop()
      const {clientWidth:w,clientHeight:h} = this.felt
      for (const side of [.18, .82]) this.effects.emit({kind:'win'}, {x:w*side,y:h*.45,w:118}, null, this.settings.subtle)
    }
    const minutes = Math.max(1, Math.round((Date.now() - this.started) / 60000))
    const local = this.session.locals.length > 1
    const title = out ? 'The computers win' : local && winner ? `${winner.name} wins` : won ? 'You win' : winner ? `${winner.name} wins` : 'A draw'
    this.#write([title])
    const shut = this.over.dialog(
      'ending' + (won ? '.won' : ''),
      el(
        'div',
        {},
        el('h2', {}, title),
        el('p', {}, `${plural(v?.turn || 0, 'turn')}, ${plural(minutes, 'minute')}.`),
        el(
          'div.scores',
          {},
          (v?.players || []).map((p) => el('span' + (p.id === best ? '.best' : ''), {}, p.name, el('b', {}, num(p.life)))),
        ),
        el(
          'div.acts',
          {},
          btn('Look at the table', () => shut()),
          btn('Change decks', () => this.onLeave(true)),
          this.onBoard && btn('Sideboard & rematch', this.onBoard),
          this.onAgain && btn('Play again', () => this.onAgain(), { kind: 'main' }),
        ),
      ),
      { dismiss: () => shut(), label: title },
    )
  }
  #panelOver(title = 'The game is over') {
    this.askNode.classList.remove('waiting')
    this.askNode.replaceChildren(
      el('div.say', {}, el('p.title', {}, title)),
      el(
        'div.keys',
        { data: { n: this.onBoard ? 3 : 2 } },
        el('button.quiet', { type: 'button', onclick: () => this.onLeave(true) }, el('span', {}, 'Change decks')),
        this.onBoard && btn('Sideboard & rematch', this.onBoard),
        this.onAgain && el('button.main', { type: 'button', onclick: () => this.onAgain() }, el('span', {}, 'Play again')),
      ),
    )
  }
  /** Fetches pictures for everything both decks can put on the table. */
  async #gather() {
    const wants = this.session.seats.flatMap((s) =>
      s.deck
        ? [...new Set([...(s.deck.main || []), ...(s.deck.leaders || [])])].map((name) => ({
            name,
            set: s.prints?.get(cards.key(name))?.[0],
            number: s.prints?.get(cards.key(name))?.[1],
          }))
        : [],
    )
    if (!wants.length) return
    const own = this.session.locals.flatMap((i) => [...(this.session.seats[i].deck?.main || []), ...(this.session.seats[i].deck?.leaders || [])])
    if (this.session.host)
      typeLines([...new Set(own)])
        .then((t) => (this.types = t))
        .catch(() => {})
    await cards.want(wants)
    const mine = this.session.seats[this.seat]?.deck
    await cards.wantTokens(wants.map((w) => cards.find(w.name, w.set, w.number)))
    // Warm up the pictures of my own deck, so a drawn card is never blank.
    for (const name of new Set([...(mine?.leaders || []), ...(mine?.main || [])])) {
      const p = this.prints[this.me].get(cards.key(name))
      const src = cards.faceOf(cards.find(name, p?.[0], p?.[1]), name)?.img?.normal
      if (src) {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.referrerPolicy = 'no-referrer'
        img.src = src
        await sleep(25)
      }
      if (this.dead) return
    }
  }
}
