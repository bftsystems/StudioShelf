// Runs a game on this device for everyone at the table. The engine plays the
// same game again from the same seed and the same answers, so keeping a list of
// answers is enough to take a move back or pick a game up after a reload.
import { Game } from './engine.js'
import { check, fallback } from './answers.js'
import { front } from './names.js'

const quiet = new Set(['diceRolled', 'revealCards'])
const store = 'games'
const db = new Promise((resolve) => {
  try {
    const r = indexedDB.open('tidehall-games', 1)
    r.onupgradeneeded = () => r.result.createObjectStore(store)
    r.onsuccess = () => resolve(r.result)
    r.onerror = r.onblocked = () => resolve(null)
  } catch {
    resolve(null)
  }
})
const ask = async (mode, fn) => {
  const d = await db
  if (!d) return null
  return new Promise((resolve) => {
    try {
      const t = d.transaction(store, mode)
      const r = fn(t.objectStore(store))
      t.oncomplete = () => resolve(r?.result ?? null)
      t.onerror = t.onabort = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}
export const savedGame = () => ask('readonly', (s) => s.get('current'))
export const dropSavedGame = () => ask('readwrite', (s) => s.delete('current'))

export const newSeed = () => 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 2147483000)
export const variants = { commander: { variant: 'Commander', life: 40 }, sixty: { variant: 'Constructed', life: 20 } }

export class Host {
  /**
   * table: { mode, life, seed, seats: [{ name, kind: 'local'|'remote'|'bot', deck }], journal, code }
   * People sit first and the computer players after them, in turn order.
   */
  constructor(table, hooks) {
    this.table = table
    this.hooks = hooks
    this.journal = table.journal || []
    this.people = table.seats.filter((s) => s.kind !== 'bot').length
    this.view = []
    this.pending = []
    this.leaving = new Set()
    this.done = false
    this.closed = false
  }
  get online() {
    return this.table.seats.some((s) => s.kind === 'remote')
  }
  kind(seat) {
    return this.table.seats[seat]?.kind
  }
  start() {
    // The computer players can get lost in thought on a very crowded table.
    this.watch = setInterval(() => {
      if (this.done || this.pending.some(Boolean) || !this.view.some(Boolean)) this.heard = performance.now()
      else if (performance.now() - this.heard > 75000) {
        this.heard = performance.now()
        this.hooks.stalled?.()
      }
    }, 5000)
    return this.#run(this.journal)
  }
  async #run(replay) {
    this.engine?.stop()
    this.journal = replay.slice()
    this.view = []
    this.pending = []
    this.done = false
    const { variant, life } = variants[this.table.mode] || variants.commander
    let at = 0
    let replaying = replay.length > 0
    if (replaying) this.hooks.busy?.(0)
    let shown = 0
    const engine = (this.engine = new Game({
      onLog: (level, text) => this.hooks.log?.(level, text),
      onMessage: (seat, m) => {
        if (this.engine !== engine || this.closed) return
        this.heard = performance.now()
        if (m.kind === 'state') {
          this.view[seat] = m.state
          if (!replaying) this.#send(seat, m)
          return
        }
        if (m.kind !== 'prompt') return
        const p = m.prompt
        const type = p.input.type
        if (type === 'gameOver') {
          if (replaying) this.#caughtUp((replaying = false))
          this.done = true
          this.pending = []
          this.#send(seat, m)
          dropSavedGame()
          return
        }
        if (replaying) {
          if (quiet.has(type)) return engine.answer(seat, p.promptId, type, fallback(p.input))
          const next = replay[at]
          if (next && next[0] === seat && (next[1] === type || next[1] === '!')) {
            at++
            const now = performance.now()
            if (now - shown > 80) {
              shown = now
              this.hooks.busy?.(at / replay.length)
            }
            if (next[1] === '!') engine.directive(seat, next[2])
            else engine.answer(seat, p.promptId, type, next[2])
            return
          }
          // Everything matched so far; whatever is left no longer applies.
          this.journal.length = at
          replaying = false
          this.#caughtUp()
        }
        this.pending[seat] = p
        if (this.leaving.has(seat)) return this.#concede(seat)
        this.#send(seat, m)
      },
      onOver: () => {
        if (this.engine === engine) this.done = true
      },
      onCrash: (e) => {
        if (this.engine === engine && !this.closed) this.hooks.crash?.(e)
      },
    }))
    try {
      await engine.start(
        {
          gameId: 'tidehall',
          variant,
          startingLife: this.table.life || life,
          seed: this.table.seed,
          players: this.table.seats.map((s) => ({
            name: s.name,
            ai: s.kind === 'bot',
            deck: [...s.deck.main, ...s.deck.leaders].map((name) => ({ name: front(name) })),
            commanderNames: variant === 'Commander' ? s.deck.leaders.map(front) : [],
          })),
        },
        this.people,
      )
    } catch (e) {
      if (this.engine === engine) this.hooks.crash?.({ message: e.message, start: true })
    }
  }
  #caughtUp() {
    this.hooks.busy?.(null)
    this.#saveSoon()
    this.view.forEach((state, seat) => state && this.#send(seat, { kind: 'state', state, jump: true }))
  }
  #send(seat, m) {
    this.hooks.message?.(seat, m, this.kind(seat))
  }
  /** Sends a seat everything it needs to draw the table again. */
  resend(seat) {
    if (this.view[seat]) this.#send(seat, { kind: 'state', state: this.view[seat], jump: true })
    if (this.pending[seat]) this.#send(seat, { kind: 'prompt', prompt: this.pending[seat] })
  }
  /** Returns false when the answer was late or not one of the choices. `auto` marks the ones nobody pressed. */
  answer(seat, promptId, output, auto = false) {
    const p = this.pending[seat]
    if (!p || p.promptId !== promptId || this.done) return false
    const clean = check(p.input, output)
    if (!clean) return false
    this.pending[seat] = null
    const type = p.input.type
    if (!quiet.has(type)) {
      this.journal.push(auto ? [seat, type, clean, 1] : [seat, type, clean])
      this.#saveSoon()
    }
    this.engine.answer(seat, promptId, type, clean)
    return true
  }
  #concede(seat) {
    this.leaving.delete(seat)
    this.pending[seat] = null
    const directive = { type: 'concede' }
    this.journal.push([seat, '!', directive])
    this.#saveSoon()
    this.engine.directive(seat, directive)
  }
  /** The engine listens to one player at a time, so conceding may wait a moment. */
  concede(seat) {
    if (this.done) return
    if (this.pending[seat]) return this.#concede(seat)
    this.leaving.add(seat)
    // With only one player left there is nothing to wait for.
    const players = this.view.find(Boolean)?.gameView?.players || []
    const still = players.filter((p) => p.status === 'playing' && !this.leaving.has(Number(p.id.slice(7))))
    if (players.length > 1 && still.length === 1) this.#walkover(still[0].id)
  }
  #walkover(winner) {
    this.done = true
    this.pending = []
    this.engine?.stop()
    dropSavedGame()
    for (let seat = 0; seat < this.people; seat++) this.#send(seat, { kind: 'prompt', prompt: { promptId: -1, input: { type: 'gameOver', winner } } })
  }
  /** Where a take-back for this seat would land, or -1. */
  undoPoint(seat) {
    let choice = -1
    for (let i = this.journal.length - 1; i >= 0; i--) {
      const [s, type, out, auto] = this.journal[i]
      if (s !== seat) continue
      if (type === '!') return -1
      if (type === 'mulligan' || type === 'mulliganPutBack') return i
      if (type === 'chooseAction') {
        if (out.type === 'act') return i
        if (choice >= 0) return choice
        // Moving on is a move too, when the player pressed the button for it.
        if (!auto) return i
        continue
      }
      if (type === 'chooseAttackers' || type === 'chooseBlockers') {
        if (out.assignments.length) return i
        if (choice >= 0) return choice
        if (!auto) return i
        continue
      }
      choice = i
    }
    return choice
  }
  async undo(seat) {
    const at = this.undoPoint(seat)
    if (at < 0) return false
    await this.#run(this.journal.slice(0, at))
    this.#saveSoon()
    return true
  }
  #saveSoon() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.save(), 300)
  }
  save() {
    if (this.closed || this.done) return
    const state = this.view.find(Boolean)?.gameView
    const { seats, mode, life, seed, code } = this.table
    return ask('readwrite', (s) =>
      s.put({ v: 1, at: Date.now(), table: { seats, mode, life, seed, code }, journal: this.journal, turn: state?.turn || 0 }, 'current'),
    )
  }
  close() {
    this.closed = true
    clearTimeout(this.timer)
    clearInterval(this.watch)
    this.engine?.stop()
  }
}
