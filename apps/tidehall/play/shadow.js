// A second copy of a long game that stays a little behind. Taking a move back
// goes on from there, instead of playing everything again from the first turn.
import { Game } from './engine.js'
import { fallback } from './answers.js'

/** Questions that only want to be seen. They are not kept in the list of answers. */
export const quiet = new Set(['diceRolled', 'revealCards'])

export class Shadow {
  /** `answers` gives the list of answers as it is right now. */
  constructor(request, people, answers) {
    this.answers = answers
    this.at = 0
    this.goal = 0
    this.view = []
    this.open = null
    this.engine = new Game({ onMessage: (seat, m) => this.#hear(seat, m), onCrash: () => this.stop() })
    this.engine.start(request, people).catch(() => this.stop())
  }
  #hear(seat, m) {
    if (m.kind === 'state') this.view[seat] = m.state
    if (m.kind !== 'prompt') return
    const { promptId, input } = m.prompt
    if (quiet.has(input.type)) return this.engine.answer(seat, promptId, input.type, fallback(input))
    this.open = { seat, m }
    this.#step()
  }
  /** Follows the answers and waits at question number `goal`. */
  follow(goal) {
    this.goal = goal
    this.#step()
  }
  /** Resolves with true once it waits there, or false if it cannot get there. */
  reach(goal) {
    return new Promise((resolve) => {
      if (this.dead) return resolve(false)
      this.arrived = resolve
      this.follow(goal)
    })
  }
  #step() {
    if (this.dead || !this.open) return
    if (this.at >= this.goal) {
      this.arrived?.(true)
      this.arrived = null
      return
    }
    const { seat, m } = this.open
    const { promptId, input } = m.prompt
    const next = this.answers()[this.at]
    if (!next || next[0] !== seat || (next[1] !== input.type && next[1] !== '!')) return this.stop()
    this.open = null
    this.at++
    this.moved?.()
    if (next[1] === '!') this.engine.directive(seat, next[2])
    else this.engine.answer(seat, promptId, input.type, next[2])
  }
  stop() {
    this.dead = true
    this.engine.stop()
    this.arrived?.(false)
    this.arrived = null
  }
}
