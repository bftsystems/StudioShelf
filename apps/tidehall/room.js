// Only the host mutates a multiplayer table. Each guest has a private seat ticket.
import {
  validSpot,
  shared,
  begin,
  view,
  act,
  active,
  botAction,
  isRace,
  trim,
  formats,
  areas,
} from './engine.js'
import { clean } from './decks.js'
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (v) => alphabet[v % 32]).join('')
const roomId = (c) => 'tidehall-1-' + c
export function validCode(c) {
  return /^[A-HJ-NP-Z2-9]{8}$/.test(c)
}
export const maxSeats = (mode) => (mode === 'standard' ? 2 : 4)
const errorMap = {
  'peer-unavailable': 'Room unreachable. Check the code and ask the host to keep the tab open.',
  network: 'Cannot reach the signaling server. Check your connection.',
  'unavailable-id': 'Room code in use. Try hosting again.',
  webrtc: 'Direct connection failed. Try another network.',
}
function send(c, m) {
  if (c?.open) c.send(m)
}
// A remote host can send unexpected data. Reject malformed state before rendering it.
function validSnapshot(m) {
  const ident = (v) => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(v)
  const number = (v) => Number.isSafeInteger(v)
  const seat = (p) =>
    p && ident(p.id) && typeof p.name === 'string' && p.name.length <= 22 && (p.level == null || /^(?:easy|normal|hard)$/.test(p.level))
  if (
    !Object.hasOwn(formats, m.mode) ||
    !ident(m.self) ||
    typeof m.mode !== 'string' ||
    !Array.isArray(m.seats) ||
    m.seats.length > maxSeats(m.mode)
  )
    return false
  if (!m.seats.every((p) => seat(p) && number(p.size)) || !m.seats.some((p) => p.id === m.self)) return false
  const s = m.match
  if (!s) return true
  if (s.assist !== undefined && typeof s.assist !== 'boolean') return false
  if (s.phase !== undefined && (!number(s.phase) || s.phase < 0 || s.phase > 4)) return false
  if (
    s.focus &&
    (!ident(s.focus.by) ||
      !ident(s.focus.target) ||
      (s.focus.card && !ident(s.focus.card)) ||
      (s.focus.source && !ident(s.focus.source)))
  )
    return false
  if (
    !Array.isArray(s.players) ||
    s.players.length !== m.seats.length ||
    !number(s.turn) ||
    !s.players[s.turn] ||
    !number(s.number) ||
    s.mode !== m.mode ||
    !Array.isArray(s.log)
  )
    return false
  return s.players.every((p, i) => {
    if (!seat(p) || p.id !== m.seats[i].id || !number(p.held) || !number(p.left)) return false
    if (isRace(s)) {
      return (
        number(p.score) &&
        Array.isArray(p.light) &&
        p.light.length === 3 &&
        p.light.every(number) &&
        (p.id !== m.self ||
          (Array.isArray(p.hand) &&
            p.hand.every((c) => ident(c.id) && number(c.kind) && c.kind >= 0 && c.kind < 6)))
      )
    }
    if (![p.life, p.poison, p.custom, ...Object.values(p.damage || {})].every(number)) return false
    return Object.keys(areas).every(
      (k) =>
        !p[k] ||
        (Array.isArray(p[k]) &&
          p[k].every(
            (c) =>
              ident(c.id) &&
              typeof c.name === 'string' &&
              c.name.length <= 240 &&
              (!c.facts ||
                (Array.isArray(c.facts) &&
                  c.facts.length <= 8 &&
                  c.facts.every((v, i) => typeof v === 'string' && v.length <= (i === 7 ? 512 : 96)))) &&
              (c.spot === undefined || validSpot(c.spot)) &&
              (!c.marks || number(c.marks)),
          )),
    )
  })
}
// A shared face is a separate, explicit message. The host checks ownership and
// current visibility, then relays just this copy. Never put an image in a deck.
function exposed(s, id, card) {
  if (!s || isRace(s)) return false
  const p = s.players.find((p) => p.id === id)
  return p && shared.some((z) => p[z].some((c) => c.id === card && !c.down))
}
export function faceMessage(s, id, card, data) {
  if (!exposed(s, id, card) || !data) return
  const { text, image, whole } = data
  if (
    typeof whole !== 'boolean' ||
    typeof text !== 'string' ||
    text.length > 2400 ||
    typeof image !== 'string' ||
    image.length > 240000 ||
    (!image && !text) ||
    (image && !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(image))
  )
    return
  return { type: 'face', id, card, data: { image, text, whole } }
}
export class Room {
  constructor(publish, alert) {
    this.publish = publish
    this.alert = alert
    this.peers = new Map()
    this.faces = new Map()
    this.keys = new Map()
    this.members = []
    this.dead = false
    this.connection = ''
    this.history = []
  }
  close() {
    this.dead = true
    clearTimeout(this.botTimer)
    clearTimeout(this.connectTimer)
    if (this.host) for (const c of this.peers.values()) send(c, { type: 'closed' })
    this.peer?.destroy()
  }
  create(mode, kind, owner, fixedCode = '') {
    this.mode = mode
    this.kind = kind
    this.host = true
    this.self = owner.id
    this.members = [owner]
    if (kind === 'online') {
      this.code = validCode(fixedCode) ? fixedCode : code(8)
      this.connect()
    }
    this.update()
  }
  join(c, name) {
    if (!validCode(c)) throw Error('Enter the eight characters from the host.')
    this.host = false
    this.code = c
    this.kind = 'online'
    this.guestName = name
    this.ticket = sessionStorage.getItem('th1_' + c) || code(24)
    sessionStorage.setItem('th1_' + c, this.ticket)
    this.connect()
  }
  connect() {
    this.reason = ''
    this.connection = 'Connecting'
    const peer = (this.peer = new Peer(this.host ? roomId(this.code) : undefined, { secure: true, debug: 0 }))
    this.connectTimer = setTimeout(() => {
      if (!this.dead && this.connection === 'Connecting')
        this.fail('Connection timed out. Check your network and the room code.')
    }, 22000)
    peer.on('error', (e) => {
      if (!this.dead && peer === this.peer)
        this.fail(errorMap[e.type] || 'Cannot connect. Check that the room is still open.')
    })
    peer.on('disconnected', () => {
      if (this.dead || this.peer !== peer || !this.host || this.connection === 'Offline') return
      if (this.connection === 'Connecting')
        return this.fail('Cannot reach the room service. Check the connection and try again.')
      if (!peer.destroyed && this.connection === 'Online') {
        this.connection = 'Signaling offline'
        this.connectTimer = setTimeout(() => {
          if (!this.dead && this.peer === peer && this.connection === 'Signaling offline')
            this.fail('The room service could not reconnect.')
        }, 15000)
        this.update()
        setTimeout(() => {
          if (
            this.peer === peer &&
            !this.dead &&
            this.connection === 'Signaling offline' &&
            peer.disconnected &&
            !peer.destroyed
          )
            peer.reconnect()
        }, 2200)
      }
    })
    peer.on('open', () => {
      if (this.dead || this.peer !== peer) return
      if (this.host) {
        clearTimeout(this.connectTimer)
        this.connection = 'Online'
        this.update()
      } else {
        const c = (this.link = peer.connect(roomId(this.code), { reliable: true, serialization: 'binary' }))
        c.on('open', () => send(c, { type: 'hello', ticket: this.ticket, name: this.guestName }))
        c.on('data', (m) => {
          if (this.dead || !m || peer !== this.peer) return
          if (m.type === 'error') return this.alert(m.message)
          if (m.type === 'closed') return this.fail('The host closed the room or removed your seat.')
          if (m.type === 'face') {
            const message = faceMessage(this.currentView, m.id, m.card, m.data)
            if (message && this.currentView && message.id !== this.self) this.rememberFace(message)
            return
          }
          if (m.type !== 'state') return
          if (!validSnapshot(m))
            return this.fail('Unexpected table data. Verify the host and reload the latest version.')
          clearTimeout(this.connectTimer)
          this.connection = 'Online'
          this.self = m.self
          this.mode = m.mode
          this.currentView = m.match
          this.pruneFaces(m.match)
          this.publish(m)
        })
        c.on('close', () => {
          if (!this.dead && peer === this.peer)
            this.fail('Connection lost. Rejoin with the same code in this tab.')
        })
        c.on('error', () => {
          if (!this.dead && peer === this.peer) this.fail('Could not reach the host.')
        })
      }
    })
    peer.on('connection', (c) => {
      if (this.host) this.accept(c)
      else c.close()
    })
    if (!this.host) this.publish({ connecting: true })
  }
  retry() {
    const old = this.peer
    this.peer = null
    clearTimeout(this.connectTimer)
    old?.destroy()
    this.connect()
    if (this.host) this.update()
  }
  fail(message) {
    clearTimeout(this.connectTimer)
    this.connection = 'Offline'
    this.reason = message
    if (this.host) this.update()
    else this.publish({ offline: true })
    this.alert(message)
  }
  accept(c) {
    let id = '',
      burst = 0,
      at = Date.now()
    const waiting = setTimeout(() => {
      if (!id) c.close()
    }, 20000)
    c.on('error', () => c.close())
    c.on('data', (m) => {
      if (this.dead || !m || typeof m !== 'object') return
      if (Date.now() - at > 1500) {
        at = Date.now()
        burst = 0
      }
      if (++burst > 45) return
      try {
        if (!id) {
          if (m.type !== 'hello' || typeof m.ticket !== 'string' || !/^[A-Z2-9]{24}$/.test(m.ticket))
            return c.close()
          clearTimeout(waiting)
          let seat = this.members.find((p) => this.keys.get(p.id) === m.ticket)
          if (!seat) {
            if (this.match || this.members.length >= maxSeats(this.mode)) {
              send(c, { type: 'error', message: 'Room full or already playing.' })
              return setTimeout(() => c.close(), 500)
            }
            seat = { id: code(10), name: trim(m.name, 22) || 'Guest' }
            this.members.push(seat)
            this.keys.set(seat.id, m.ticket)
          }
          id = seat.id
          seat.away = false
          const old = this.peers.get(id)
          this.peers.set(id, c)
          old?.close()
          this.update()
          for (const message of this.faces.values()) if (message.id !== id) send(c, message)
          return
        }
        if (this.peers.get(id) !== c) return
        if (m.type === 'face') return this.relayFace(id, m.card, m.data)
        if (m.type === 'deck' && !this.match && this.mode !== 'beacon') {
          const player = this.members.find((p) => p.id === id)
          player.deck = clean(m.deck)
          player.review = m.review === true
          this.update()
        } else if (m.type === 'deckReview' && !this.match && this.mode !== 'beacon') {
          const player = this.members.find((p) => p.id === id)
          if (player?.deck && typeof m.review === 'boolean' && m.review !== player.review) {
            player.review = m.review
            this.update()
          }
        } else if (m.type === 'action') this.apply(id, m.a)
      } catch (e) {
        send(c, { type: 'error', message: e.message })
      }
    })
    c.on('close', () => {
      clearTimeout(waiting)
      if (this.dead || !id || this.peers.get(id) !== c) return
      this.peers.delete(id)
      const p = this.members.find((p) => p.id === id)
      if (p) p.away = true
      this.update()
    })
  }
  pruneFaces(match) {
    for (const [key, m] of this.faces) if (!exposed(match, m.id, key)) this.faces.delete(key)
  }
  rememberFace(m) {
    if (!this.faces.has(m.card) && this.faces.size >= 160) return false
    this.faces.set(m.card, m)
    if (m.id !== this.self) this.refreshFaces?.(m.card)
    return true
  }
  relayFace(id, card, data) {
    const message = faceMessage(this.match, id, card, data)
    if (!message || !this.rememberFace(message))
      throw Error('Select a visible card or clear space on the table.')
    for (const [peer, c] of this.peers) if (peer !== id) send(c, message)
  }
  showFace(card, data) {
    if (this.host) return this.relayFace(this.self, card, data)
    const message = faceMessage(this.currentView, this.self, card, data)
    if (!this.link?.open || !message) throw Error('Select your face-up card while connected.')
    send(this.link, message)
  }
  // The guest can add a warning from a more recent local lookup. This never
  // clears a warning from the host's own check and contains no card details.
  sendReview(deck, review) {
    if (this.host || this.match || this.submittedDeck !== deck || this.submittedReview === review) return
    this.submittedReview = review
    send(this.link, { type: 'deckReview', review })
  }
  setDeck(id, deck, review = false) {
    if (this.match) throw Error('A match is in progress.')
    if (this.host) {
      this.members.find((p) => p.id === id).deck = clean(deck)
      this.update()
    } else {
      this.submittedDeck = clean(deck)
      this.submittedReview = review
      send(this.link, { type: 'deck', deck: this.submittedDeck, review })
    }
  }
  add(seat) {
    if (!this.host || this.match || this.members.length >= maxSeats(this.mode)) return
    this.members.push({ ...seat, id: code(10) })
    this.update()
  }
  kick(id) {
    if (!this.host || id === this.self || this.match) return
    this.members = this.members.filter((p) => p.id !== id)
    this.keys.delete(id)
    const c = this.peers.get(id)
    this.peers.delete(id)
    send(c, { type: 'closed' })
    c?.close()
    this.update()
  }
  start(opts) {
    if (!this.host || this.match) return
    if (this.kind === 'online' && this.connection !== 'Online')
      throw Error('Connect to the room service first.')
    if (this.members.some((p) => p.away)) throw Error('Remove disconnected seats or wait for them to rejoin.')
    if (this.kind === 'online' && this.members.length < 2) throw Error('Invite someone first.')
    this.match = begin(this.mode, this.members, opts)
    this.history = []
    this.self = this.members[0].id
    this.update()
  }
  back() {
    if (!this.host) return
    this.match = null
    this.cover = false
    this.history = []
    this.self = this.members[0].id
    clearTimeout(this.botTimer)
    this.update()
  }
  setAssistance(enabled) {
    if (this.kind !== 'local' || !this.host || !this.match || isRace(this.match) || this.match.winner) return
    this.match.assist = !!enabled
    for (const prior of this.history) prior.assist = !!enabled
    this.update()
  }
  undo() {
    if (!this.host || !this.history.length) return
    this.match = this.history.pop()
    this.update()
  }
  action(a) {
    if (!this.host) {
      if (!this.link?.open) throw Error('Connection lost.')
      send(this.link, { type: 'action', a })
    } else this.apply(this.self, a)
  }
  apply(id, a) {
    if (!this.match) return
    const s = this.match
    const save = a?.type !== 'say' && !isRace(s) && this.kind !== 'online' && a?.type !== 'next'
    const prior = save && structuredClone(s)
    act(s, id, a)
    if (prior) {
      this.history.push(prior)
      if (this.history.length > 24) this.history.shift()
    }
    if (a.type === 'next' || a.type === 'concede') this.history = []
    const next = active(s)
    if (this.kind === 'local' && !s.winner && !next.bot && this.self !== next.id) {
      this.self = next.id
      this.cover = true
    }
    if (s.winner && this.kind === 'local' && this.members.filter((p) => !p.bot).length > 1) this.cover = true
    this.update()
  }
  snapshot(id) {
    return {
      type: 'state',
      self: id,
      mode: this.mode,
      match: this.match ? view(this.match, id) : null,
      seats: this.members.map(({ id, name, bot, level, away, deck }) => ({
        id,
        name,
        bot,
        level,
        away,
        title: deck?.title,
        size: deck ? deck.main.length + deck.leaders.length : 0,
      })),
    }
  }
  update() {
    if (this.dead || !this.host) return
    this.pruneFaces(this.match)
    for (const [id, c] of this.peers) send(c, this.snapshot(id))
    this.publish(this.snapshot(this.self))
    if (this.match && !this.match.winner && active(this.match).bot && !this.botTimer) {
      this.botTimer = setTimeout(() => {
        this.botTimer = null
        if (this.dead || !this.match || this.match.winner || !active(this.match).bot) return
        this.apply(active(this.match).id, botAction(this.match))
      }, 1050)
    }
  }
}
