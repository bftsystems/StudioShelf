import { pilot, coached } from './pilot.js'
import { version } from './release.js'
// Runs a game on this device for everyone at the table. The engine plays the
// same game again from the same seed and the same answers, so keeping a list of
// answers is enough to take a move back or pick a game up after a reload.
import { Game, platform } from './engine.js'
import { check, fallback } from './answers.js'
import { front } from './names.js'
import { Shadow, quiet } from './shadow.js'
import { finalBlow } from './danger.js'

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
export const games = async () => ((await ask('readonly', (s) => s.getAll())) || []).filter((g) => g.v === 1 && g.table).sort((a, b) => b.at - a.at)
export const savedGame = async () => (await games()).find((g) => !g.finished && g.journal?.length)
export const dropSavedGame = (id = 'current') => ask('readwrite', (s) => s.delete(id))

export const newSeed = () => 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 2147483000)
const constructed = { variant: 'Constructed', life: 20 }
export const variants = {
  standard: constructed,
  modern: constructed,
  pioneer: constructed,
  commander: { variant: 'Commander', life: 40 },
  sixty: { variant: 'Constructed', life: 20 },
}

export class Host {
  /**
   * table: { mode, life, seed, seats: [{ name, kind: 'local'|'remote'|'bot', deck }], journal, code }
   * People sit first and the computer players after them, in turn order.
   */
  constructor(table, hooks) {
    this.table = table
    this.saveId = table.saveId || crypto.randomUUID()
    this.hooks = hooks
    this.journal = table.journal || []
    this.bots = table.seats.map((s) => (coached(s) ? pilot(s) : null))
    this.channels = table.seats.filter((s) => s.kind !== 'bot' || coached(s)).length
    this.people = table.seats.filter((s) => s.kind !== 'bot').length
    this.view = []
    this.pending = []
    this.leaving = new Set()
    // The engine's working time up to each answer, so a take-back can say how long it takes.
    this.cost = []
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
    this.watch = setInterval(() => this.#watch(), 1000)
    return this.#run(this.journal)
  }
  /** What the engine wants to know at the start. */
  #request() {
    const { variant, life } = variants[this.table.mode] || variants.commander
    return {
      gameId: 'tidehall',
      // Bot searches use a work budget so a faster CPU cannot change a replay.
      forgeAiPolicy: 'deterministic-v1',
      variant,
      startingLife: this.table.life || life,
      seed: this.table.seed,
      players: this.table.seats.map((s) => ({
        name: s.name,
        ai: s.kind === 'bot' && !coached(s),
        deck: [...s.deck.main, ...s.deck.leaders].map((name) => ({ name: front(name) })),
        sideboard: variant === 'Commander' ? [] : (s.deck.side || []).map((name) => ({ name: front(name) })),
        commanderNames: variant === 'Commander' ? s.deck.leaders.map(front) : [],
      })),
    }
  }
  /** Makes this engine the one everybody at the table listens to. */
  #wire(engine) {
    this.engine = engine
    const mine =
      (fn) =>
      (...a) =>
        this.engine === engine && !this.closed && fn(...a)
    engine.onLog = (level, text) => this.hooks.log?.(level, text)
    engine.onMessage = mine((seat, m, looks) => this.#hear(seat, m, looks))
    engine.onPulse = mine((looks) => (this.looks = looks))
    engine.onOver = mine(() => (this.done = true))
    engine.onCrash = mine((e) => this.hooks.crash?.(e))
    this.heard = this.asked = performance.now()
  }
  /** Clears the table down to these answers. */
  #reset(journal) {
    this.bots = this.table.seats.map((s) => (coached(s) ? pilot(s) : null))
    this.journal = journal
    this.cost.length = Math.min(this.cost.length, journal.length)
    this.view = []
    this.pending = []
    this.done = false
    this.winner = null
    this.out = 0
    this.looks = this.most = 0
  }
  async #run(replay) {
    this.engine?.stop()
    this.shadow?.stop()
    this.shadow = null
    this.#reset(replay.slice())
    this.clock = 0
    this.replay = replay.length ? { list: replay, at: 0, shown: 0 } : null
    if (this.replay) this.hooks.busy?.(0)
    const engine = new Game({})
    this.#wire(engine)
    try {
      await engine.start(this.#request(), this.channels)
    } catch (e) {
      if (this.engine === engine) this.hooks.crash?.({ message: e.message, start: true })
    }
  }
  #hear(seat, m, looks = 0) {
    const now = (this.heard = performance.now())
    this.most = Math.max(this.most, looks)
    this.looks = 0
    if (m.kind === 'state') {
      this.view[seat] = m.state
      if (seat === 0) this.hooks.frame?.(m.state.gameView)
      if (!this.replay) this.#send(seat, m)
      return
    }
    if (m.kind !== 'prompt') return
    this.clock += now - this.asked
    this.asked = now
    this.out = 0
    const p = m.prompt
    const type = p.input.type
    if (type === 'revealCards' && /^Removed from [^:]*: /i.test(p.input.presentation?.title || '')) {
      this.engine.stop()
      this.hooks.crash?.({ start: true, message: 'Deal cancelled. ' + p.input.presentation.title + '. Repair the deck before playing.' })
      return
    }
    if (type === 'gameOver') {
      if (this.replay) this.#caughtUp()
      this.done = true
      this.winner = p.input.winner || this.view.find(Boolean)?.gameView?.winnerId || null
      this.pending = []
      this.shadow?.stop()
      this.#send(seat, m)
      this.save(true)
      return
    }
    const r = this.replay
    if (r) {
      if (quiet.has(type)) return this.engine.answer(seat, p.promptId, type, fallback(p.input))
      const next = r.list[r.at]
      if (next && next[0] === seat && (next[1] === type || next[1] === '!')) {
        this.cost[r.at++] = this.clock
        if (now - r.shown > 80) {
          r.shown = now
          this.hooks.busy?.(r.at / r.list.length)
        }
        if (next[1] === '!') this.engine.directive(seat, next[2])
        else this.engine.answer(seat, p.promptId, type, next[2])
        return
      }
      // Everything matched so far; whatever is left no longer applies.
      if (r.at !== r.list.length) {
        this.engine.stop()
        this.hooks.crash?.({ message: 'The replay diverged from the recorded game. Your save is unchanged.' })
        return
      }
      this.journal.length = r.at
      this.#caughtUp()
    }
    this.pending[seat] = p
    if (this.leaving.has(seat)) return this.#concede(seat)
    this.#send(seat, m)
  }
  #caughtUp() {
    this.replay = null
    this.hooks.busy?.(null)
    this.hooks.caughtUp?.()
    this.#saveSoon()
    this.view.forEach((state, seat) => state && this.#send(seat, { kind: 'state', state, jump: true }))
  }
  #send(seat, m) {
    if (this.bots[seat]) {
      if (m.kind === 'prompt' && !this.done && !this.hooks.readOnly) {
        const engine = this.engine,
          p = m.prompt
        queueMicrotask(() => {
          if (this.closed || engine !== this.engine || this.pending[seat] !== p) return
          let answer
          try {
            answer = this.bots[seat](p.input, this.view[seat]?.gameView, 'player-' + seat)
          } catch {}
          if (!answer || !this.answer(seat, p.promptId, answer, true)) this.answer(seat, p.promptId, fallback(p.input), true)
        })
      }
      return
    }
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
    if (!quiet.has(type)) this.#note(auto ? [seat, type, clean, 1] : [seat, type, clean])
    this.asked = this.heard = performance.now()
    this.engine.answer(seat, promptId, type, clean)
    return true
  }
  #note(entry) {
    this.cost[this.journal.length] = this.clock
    this.journal.push(entry)
    this.#saveSoon()
    this.#trail()
  }
  /** Once starting over takes noticeably long, a second copy waits where a take-back would land. */
  #trail() {
    if (this.done || this.failed > 2 || !platform.roomy()) return
    const points = this.table.seats
      .slice(0, this.people)
      .map((_, seat) => this.undoPoint(seat))
      .filter((n) => n >= 0)
    if (!points.length) return
    const goal = Math.min(...points)
    if (this.shadow?.dead) {
      this.failed = (this.failed || 0) + 1
      this.shadow = null
    }
    if (!this.shadow) {
      if (!(this.cost[goal] > 5000)) return
      this.shadow = new Shadow(this.#request(), this.channels, () => this.journal)
    }
    if (goal >= this.shadow.at) this.shadow.follow(goal)
  }
  #concede(seat) {
    this.leaving.delete(seat)
    this.pending[seat] = null
    const directive = { type: 'concede' }
    this.#note([seat, '!', directive])
    this.asked = this.heard = performance.now()
    this.engine.directive(seat, directive)
  }
  /** The engine listens to one player at a time, so conceding may wait a moment. */
  concede(seat) {
    if (this.done) return
    const { people, computers } = this.#standing(seat)
    // Only computers left: they would play on without showing anything.
    if (!people.length && computers.length > 1) return this.#finish({ out: true })
    if (this.pending[seat]) return this.#concede(seat)
    this.leaving.add(seat)
    // With only one player left there is nothing to wait for.
    const still = [...people, ...computers]
    if (still.length === 1) this.#finish({ winner: still[0].id })
  }
  /** Who is still in the game, going by the last look at the table. */
  #standing(without = -1) {
    const players = this.view.find(Boolean)?.gameView?.players || []
    const seat = (p) => Number(p.id.slice(7))
    const still = players.filter((p) => p.status === 'playing' && seat(p) !== without && !this.leaving.has(seat(p)))
    return { people: still.filter((p) => seat(p) < this.people), computers: still.filter((p) => seat(p) >= this.people) }
  }
  #finish(how) {
    this.done = true
    this.winner = how.winner || null
    this.pending = []
    this.engine?.stop()
    this.shadow?.stop()
    this.save(true)
    for (let seat = 0; seat < this.people; seat++) this.#send(seat, { kind: 'prompt', prompt: { promptId: -1, input: { type: 'gameOver', ...how } } })
  }
  /** Looks in every second: is the engine still talking to anybody? */
  #watch() {
    const now = performance.now()
    if (this.done || this.replay || this.pending.some(Boolean) || !this.view.some(Boolean)) return void (this.heard = now)
    const silent = now - this.heard
    if (this.out) {
      // The computers do not have to finish their game for nobody.
      if (now - this.out > 60000) this.engine?.stop()
      return
    }
    const { people, computers } = this.#standing()
    if (computers.length > 1) {
      const busy = this.looks > Math.max(1000, 3 * this.most)
      const hit = silent > 2500 && people.every((p) => finalBlow(this.view[Number(p.id.slice(7))]?.gameView, p.id))
      if (busy || hit) {
        this.out = now
        this.save(true)
        for (let seat = 0; seat < this.people; seat++) this.#send(seat, { kind: 'out' })
        return
      }
    }
    // They can also get lost in thought on a very crowded table.
    if (silent > 75000) {
      this.heard = now
      this.hooks.stalled?.()
    }
  }
  /** Where a take-back for this seat would land, or -1. */
  undoPoint(seat) {
    let choice = -1
    for (let i = this.journal.length - 1; i >= 0; i--) {
      const [s, type, out, auto] = this.journal[i]
      // Nobody can be brought back who has given up.
      if (type === '!') return s === seat ? -1 : choice
      if (s !== seat) continue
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
  /** About how long a take-back keeps the table waiting, in seconds. */
  undoTime(seat) {
    const at = this.undoPoint(seat)
    const near = this.shadow && !this.shadow.dead && this.shadow.at <= at ? this.cost[this.shadow.at] || 0 : 0
    return at < 0 ? 0 : (Math.max(0, (this.cost[at] || 0) - near) * 0.8) / 1000
  }
  async undo(seat) {
    const at = this.undoPoint(seat)
    if (at < 0) return false
    const shadow = this.shadow
    const journal = this.journal.slice(0, at)
    if (shadow && !shadow.dead && shadow.at <= at) {
      this.shadow = null
      this.engine?.stop()
      this.engine = null
      const clock = this.cost[at] || 0
      this.#reset(journal)
      this.hooks.rewind?.()
      this.heir = shadow
      const from = shadow.at
      const slow = setTimeout(() => {
        shadow.moved = () => this.hooks.busy?.((shadow.at - from) / (at - from || 1))
        shadow.moved()
      }, 400)
      const there = await shadow.reach(at)
      clearTimeout(slow)
      if (this.closed) return (shadow.stop(), false)
      if (there) {
        this.#wire(shadow.engine)
        this.view = shadow.view
        this.clock = clock
        this.#caughtUp()
        this.#hear(shadow.open.seat, shadow.open.m)
        this.#trail()
        return true
      }
    }
    await this.#run(journal)
    this.#saveSoon()
    return true
  }
  #saveSoon() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.save(), 300)
  }
  save(finished = false) {
    if (this.hooks.readOnly || this.closed || this.replay || (!finished && (this.done || this.out || !this.journal.length))) return
    const state = this.view.find(Boolean)?.gameView
    const { seats, mode, life, seed, code } = this.table
    return ask('readwrite', (s) =>
      s.put(
        {
          v: 1,
          version,
          finished,
          winner: this.winner,
          at: Date.now(),
          table: { saveId: this.saveId, seats, mode, life, seed, code },
          journal: this.journal,
          turn: state?.turn || 0,
        },
        this.saveId,
      ),
    )
  }
  close() {
    this.closed = true
    clearTimeout(this.timer)
    clearInterval(this.watch)
    this.engine?.stop()
    this.shadow?.stop()
    this.heir?.stop()
  }
}
