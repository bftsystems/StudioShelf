// Decides which questions a player never needs to see. The aim is the rhythm of
// a real table: nobody asks "may I move to my draw step?", but everybody stops
// when you could answer a spell.
import { fallback } from './answers.js'

export const defaults = { speed: 'normal', autopay: true, control: false, autoOrder: false, stops: { myUpkeep: false, myDraw: false, myCombat: false, myEnd: false, theirUpkeep: false, theirDraw: false, theirCombat: false, theirEnd: true } }
export const speeds = { relaxed: 1.6, normal: 1, fast: 0.4 }

export const isPlay = (a) => a.type === 'cast' || (a.type === 'activateAbility' && !a.isManaAbility)
const pass = { type: 'pass', exhaustStack: false }

/**
 * mem: { endTurn, skipTurn, aim, paid } — what the player already decided.
 * Returns null when the player should choose, or { output, wait } to go on.
 */
export function decide(prompt, view, me, settings, mem = {}) {
  const i = prompt.input
  const go = (output, wait = 'beat') => ({ output, wait })
  switch (i.type) {
    case 'chooseAction':
      return priority(i, view, me, settings, mem) ? null : go(pass)
    case 'payManaCost': {
      if (settings.control || !settings.autopay) return null
      if (i.canConfirmFromPool) return go({ type: 'pay', auto: false }, 'now')
      // Convoke, delve, paying life: the player may want a say in those.
      const special = i.actions.some((a) => a.type === 'useResource' || a.type === 'releaseResource' || a.type === 'payLife' || /^tap:[^:]+$/.test(a.id))
      const key = i.cardId + '|' + view?.turn + view?.step
      if (special || mem.paid === key + i.manaCost) return null
      mem.paid = mem.short = key + i.manaCost
      return go({ type: 'pay', auto: true }, 'now')
    }
    case 'chooseAttackers':
      if (!i.attackers.some((a) => a.validTargetIds.length)) return go(fallback(i))
      return mem.endTurn === view?.turn && !i.attackers.some((a) => a.mustAttack) ? go(fallback(i), 'now') : null
    case 'chooseBlockers':
      return i.attackers.some((a) => a.validBlockerIds.length) ? null : go(fallback(i))
    case 'chooseBoardTargets': {
      if (mem.aim) {
        const t = i.candidates.find((c) => c.id === mem.aim)
        mem.aim = null
        if (t && !i.chosenTargets) return go({ type: 'boardTargets', chosen: [{ kind: t.kind, id: t.id }] }, 'now')
      }
      if (!i.candidates.length) return go(fallback(i), 'now')
      const only = i.candidates.length === 1 && i.minTargets === 1 && i.maxTargets === 1
      return only && (i.candidates[0].kind === 'player' || !i.cancellable) ? go(fallback(i), 'now') : null
    }
    case 'chooseCards':
      return i.max === 0 || !i.cards.length || (i.cards.length === i.min && i.min === i.max && i.min === 1 && !i.presentation?.error) ? go({ type: 'chooseCardsDecision', chosenCardIds: i.cards.slice(0, i.min).map((c) => c.id) }, 'now') : null
    case 'chooseFromSelection':
      // "Enters tapped" and "as this enters, choose…" can go in either order.
      if (i.minTotal === 1 && i.maxTotal === 1 && i.options.every((o) => /\benters?\b/.test(o.label) && !/counter|instead|copy|may|unless/i.test(o.label))) return go({ type: 'selectionDecision', chosenIndices: [0] }, 'now')
      return i.options.length === 1 && i.minTotal >= (i.options[0].weight ?? 1) && !i.options[0].canRepeat ? go({ type: 'selectionDecision', chosenIndices: [0] }, 'now') : null
    case 'chooseColor':
      return i.validColors.length === 1 && (i.repeatAllowed || i.amount === 1) ? go(fallback(i), 'now') : null
    case 'chooseNumber':
      return i.min != null && i.min === i.max ? go({ type: 'numberDecision', chosenNumber: i.min }, 'now') : null
    case 'reorder': {
      const words = new Set(i.items.map((x) => (x.card?.identity?.name || '') + '|' + (x.oracle || '')))
      return settings.autoOrder || words.size < 2 ? go(fallback(i), 'now') : null
    }
    case 'chooseDamageAssignmentOrder':
      return go(fallback(i), 'now')
    case 'chooseCombatDamageAssignment':
      return i.blockerIds.length === 1 && !i.defenderId ? go(fallback(i), 'now') : null
    case 'revealCards':
      return i.cards.length ? null : go({ type: 'revealCardsAcknowledged' }, 'now')
    default:
      return null
  }
}

/** Should this player be asked right now? */
function priority(i, view, me, { control, stops }, mem) {
  if (control || !view) return true
  const plays = i.actions.filter(isPlay)
  const mine = view.activePlayerId === me
  const top = view.stack.at(-1)
  const skipping = mem.skipTurn === view.turn || mem.skipUntilMine
  if (top) {
    if (top.controllerId === me) return false
    return plays.length > 0 && !skipping
  }
  const { step } = view
  if (mine) {
    if (mem.endTurn === view.turn) return false
    if (step === 'main1') return true
    if (step === 'main2') return plays.length > 0
    if (step === 'combatDeclareBlockers') return plays.length > 0 && attacking(view, (c) => c.controllerId === me)
    return (step === 'upkeep' && stops.myUpkeep) || (step === 'draw' && stops.myDraw) || (step === 'combatBegin' && stops.myCombat) || (step === 'endOfTurn' && stops.myEnd)
  }
  if (step === 'combatDeclareAttackers' || step === 'combatDeclareBlockers') return plays.length > 0 && !skipping && attacking(view, (c) => c.attackingPlayerId === me)
  if (skipping || !plays.length) return false
  return (step === 'upkeep' && stops.theirUpkeep) || (step === 'draw' && stops.theirDraw) || (step === 'combatBegin' && stops.theirCombat) || (step === 'endOfTurn' && stops.theirEnd)
}
const attacking = (view, test) => view.zones.some((z) => z.zone === 'battlefield' && z.cards.some((c) => c.isAttacking && test(c)))

/** Creatures that could plausibly attack this turn. */
export function couldAttack(view, me) {
  return (view.zones.find((z) => z.zone === 'battlefield' && z.ownerId === me)?.cards || []).some(
    (c) => c.types?.includes('Creature') && !c.tapped && !c.phasedOut && (!c.summoningSick || c.keywords?.some((k) => /^haste/i.test(k))) && !c.keywords?.some((k) => /^defender/i.test(k)),
  )
}
