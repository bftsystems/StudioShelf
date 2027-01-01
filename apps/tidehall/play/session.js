// What the table screen talks to. A HostSession runs the engine here; a
// GuestSession (net.js) passes everything to and from the host's device.
import { coached } from './pilot.js'
import { Host, newSeed } from './host.js'
import { key } from './cards.js'
import { roughly } from './text.js'

/** Printings a deck list asks for, by card name. */
export function printsOf(deck) {
  const map = new Map()
  for (const [name, p] of Object.entries(deck?.prints || {})) if (Array.isArray(p)) map.set(key(name), p)
  return map
}
/** Everyone's name must be different, or the log makes no sense. */
export function uniqueNames(seats) {
  const seen = new Map()
  for (const s of seats) {
    const base = (s.name || 'Player').trim().slice(0, 22) || 'Player'
    const n = (seen.get(base) || 0) + 1
    seen.set(base, n)
    s.name = n > 1 ? `${base} ${n}` : base
  }
  return seats
}

// Humans and browser-controlled seats share the contiguous input channels.
// Native seats have no input buffer. Keep their deck, profile and room ID together.
export function seatOrder(seats) {
  const rank = (s) => (s.kind !== 'bot' ? 0 : coached(s) ? 1 : 2)
  return seats.slice().sort((a, b) => rank(a) - rank(b))
}
export class HostSession {
  /** table: { mode, life?, seats: [{ name, kind, deck }], seed?, journal? }, room: the online room, if any */
  constructor(table, room = null) {
    // A journal already records answers by seat number.
    const seats = table.journal ? table.seats : seatOrder(table.seats)
    this.table = { ...table, seats: table.journal ? seats : uniqueNames(seats), seed: table.seed || newSeed() }
    this.seats = this.table.seats.map((s) => ({ ...s, prints: printsOf(s.deck) }))
    this.locals = this.seats.map((s, i) => (s.kind === 'local' ? i : -1)).filter((i) => i >= 0)
    this.room = room
    this.online = this.seats.some((s) => s.kind === 'remote')
    this.resumable = true
    this.host = new Host(this.table, {
      message: (seat, m, kind) => {
        if (kind === 'local') this.on.message(seat, m)
        else this.room?.deliver(seat, m)
        if (m.kind === 'prompt') this.#waiting()
      },
      busy: (p) => {
        this.on.busy(p)
        this.room?.broadcast({ t: 'busy', p })
      },
      crash: (e) => {
        this.on.crash(e)
        this.room?.broadcast({ t: 'note', text: 'The rules engine got stuck. The host can take the last move back.' })
      },
      stalled: () => this.on.stalled?.(),
      rewind: () => this.on.rewind?.(),
      log: (level, text) => level === 'error' && /exception|error/i.test(text) && !/network log/.test(text) && console.debug('[engine]', text),
    })
  }
  listen(on) {
    this.on = on
    this.room?.attach(this)
    this.host.start()
  }
  #waiting() {
    const at = this.host.pending.findIndex(Boolean)
    const who = at >= 0 ? 'player-' + at : null
    this.on.waiting(who)
    this.room?.broadcast({ t: 'waiting', who })
  }
  answer(seat, promptId, output, auto) {
    const ok = this.host.answer(seat, promptId, output, auto)
    if (ok) queueMicrotask(() => this.#waiting())
    return ok
  }
  concede(seat) {
    this.host.concede(seat)
  }
  canUndo(seat) {
    return !this.host.done && this.host.undoPoint(seat) >= 0
  }
  undoTime(seat) {
    return this.host.undoTime(seat)
  }
  async undo(seat) {
    const wait = this.undoTime(seat)
    // With friends online, everyone has to agree first.
    if (
      this.online &&
      !(await this.room.agree(`${this.seats[seat].name} would like to take a move back.${wait > 8 ? ` That takes about ${roughly(wait)}.` : ''}`, seat))
    ) {
      this.on.note('The table said no.')
      return 'no'
    }
    return this.host.undo(seat)
  }
  chat(text) {
    this.on.chat(this.seats[this.locals[0]].name, text)
    this.room?.broadcast({ t: 'chat', from: this.seats[this.locals[0]].name, text })
  }
  /** Leaves the saved game alone unless the player is finished with it. */
  leave(finished) {
    if (!finished && !this.host.done) this.host.save()
    else this.host.save(true)
    this.host.close()
    this.room?.close()
  }
}
