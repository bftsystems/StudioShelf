// Every answer goes through here before it reaches the engine. A friend's
// browser could send anything, and one malformed answer would end the game for
// the whole table, so only choices that were actually offered get through.
const whole = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi
const list = (v, max = 600) => (Array.isArray(v) && v.length <= max ? v : null)
const unique = (a) => new Set(a).size === a.length
const steps = ['untap', 'upkeep', 'draw', 'main1', 'combatBegin', 'combatDeclareAttackers', 'combatDeclareBlockers', 'combatFirstStrikeDamage', 'combatDamage', 'combatEnd', 'main2', 'endOfTurn', 'cleanup']

const checks = {
  chooseStartingPlayer: (i, o) => o.type === 'chooseStartingPlayerDecision' && i.playerIds.includes(o.playerId) && { type: o.type, playerId: o.playerId },
  mulligan: (i, o) => o.type === 'mulliganDecision' && typeof o.keep === 'boolean' && { type: o.type, keep: o.keep },
  mulliganPutBack: (i, o) => {
    const ids = list(o.cardIds)
    return o.type === 'mulliganPutBackDecision' && ids?.length === i.count && unique(ids) && ids.every((id) => i.handCardIds.includes(id)) && { type: o.type, cardIds: ids }
  },
  chooseAction: (i, o) => {
    if (o.type === 'act') return i.actions.some((a) => a.id === o.actionId) && { type: 'act', actionId: o.actionId }
    if (o.type !== 'pass') return false
    const until = o.until
    const ok = until && /^player-[0-7]$/.test(until.playerId) && steps.includes(until.phase)
    return { type: 'pass', exhaustStack: o.exhaustStack === true, ...(ok && { until: { playerId: until.playerId, phase: until.phase, throughCombat: until.throughCombat === true } }) }
  },
  payManaCost: (i, o) => {
    if (o.type === 'pay') return { type: 'pay', auto: o.auto === true }
    if (o.type === 'cancel') return { type: 'cancel' }
    return o.type === 'act' && i.actions.some((a) => a.id === o.actionId) && { type: 'act', actionId: o.actionId }
  },
  chooseAttackers: (i, o) => {
    const a = list(o.assignments)
    if (o.type !== 'declareAttackers' || !a) return false
    const options = new Map(i.attackers.map((x) => [x.attackerId, x.validTargetIds]))
    return unique(a.map((x) => x?.attackerId)) && a.every((x) => options.get(x?.attackerId)?.includes(x.targetId)) && { type: o.type, assignments: a.map(({ attackerId, targetId }) => ({ attackerId, targetId })) }
  },
  chooseBlockers: (i, o) => {
    const a = list(o.assignments)
    if (o.type !== 'declareBlockers' || !a) return false
    const options = new Map(i.attackers.map((x) => [x.attackerId, x.validBlockerIds]))
    return a.every((x) => options.get(x?.attackerId)?.includes(x.blockerId)) && { type: o.type, assignments: a.map(({ blockerId, attackerId }) => ({ blockerId, attackerId })) }
  },
  chooseBoardTargets: (i, o) => {
    if (o.type === 'cancel') return { type: 'cancel' }
    const chosen = list(o.chosen)
    if (o.type !== 'boardTargets' || !chosen) return false
    const found = chosen.map((t) => i.candidates.find((c) => c.kind === t?.kind && c.id === t.id))
    return found.every(Boolean) && chosen.length <= Math.max(1, i.maxTargets) && { type: o.type, chosen: found.map(({ kind, id }) => ({ kind, id })) }
  },
  chooseBoolean: (i, o) => o.type === 'decision' && typeof o.value === 'boolean' && { type: o.type, value: o.value },
  chooseCards: (i, o) => {
    const ids = list(o.chosenCardIds)
    return o.type === 'chooseCardsDecision' && ids && unique(ids) && whole(ids.length, i.min, i.max) && ids.every((id) => i.cards.some((c) => c.id === id)) && { type: o.type, chosenCardIds: ids }
  },
  chooseFromSelection: (i, o) => {
    const picks = list(o.chosenIndices)
    if (o.type !== 'selectionDecision' || !picks || !picks.every((n) => whole(n, 0, i.options.length - 1))) return false
    const total = picks.reduce((s, n) => s + (i.options[n].weight ?? 1), 0)
    const repeats = picks.filter((n, at) => picks.indexOf(n) !== at)
    return total >= i.minTotal && total <= i.maxTotal && repeats.every((n) => i.options[n].canRepeat) && { type: o.type, chosenIndices: picks }
  },
  chooseNumber: (i, o) => {
    if (o.type !== 'numberDecision') return false
    if (o.chosenNumber === null) return { type: o.type, chosenNumber: null }
    return whole(o.chosenNumber, i.min ?? 0, i.max ?? 1e6) && { type: o.type, chosenNumber: o.chosenNumber }
  },
  chooseColor: (i, o) => {
    if (o.type !== 'colorDecision' || !o.chosenColors || typeof o.chosenColors !== 'object') return false
    const picks = Object.entries(o.chosenColors).filter(([, n]) => n)
    const total = picks.reduce((s, [, n]) => s + n, 0)
    return picks.every(([c, n]) => i.validColors.includes(c) && whole(n, 1, i.repeatAllowed ? i.amount : 1)) && total === i.amount && { type: o.type, chosenColors: Object.fromEntries(picks) }
  },
  scry: (i, o) => {
    const zones = list(o.zoneCardIds, i.zones.length)
    if (o.type !== 'scryDecision' || zones?.length !== i.zones.length || !zones.every((z) => list(z))) return false
    const all = zones.flat()
    return unique(all) && all.length === i.cards.length && all.every((id) => i.cards.some((c) => c.id === id)) && { type: o.type, zoneCardIds: zones }
  },
  reorder: (i, o) => {
    const ids = list(o.orderedIds)
    return o.type === 'reorderDecision' && ids?.length === i.items.length && unique(ids) && ids.every((id) => i.items.some((c) => c.id === id)) && { type: o.type, orderedIds: ids }
  },
  revealCards: (i, o) => o.type === 'revealCardsAcknowledged' && { type: o.type },
  diceRolled: (i, o) => o.type === 'diceRolledAcknowledged' && { type: o.type },
  chooseDamageAssignmentOrder: (i, o) => {
    const ids = list(o.orderedBlockerIds)
    return o.type === 'damageAssignmentOrderDecision' && ids?.length === i.blockerIds.length && unique(ids) && ids.every((id) => i.blockerIds.includes(id)) && { type: o.type, orderedBlockerIds: ids }
  },
  chooseCombatDamageAssignment: (i, o) => {
    const a = list(o.assignments)
    if (o.type !== 'combatDamageAssignmentDecision' || !a) return false
    const allowed = [...i.blockerIds, i.defenderId].filter(Boolean)
    return unique(a.map((x) => x?.assigneeId)) && a.every((x) => allowed.includes(x?.assigneeId) && whole(x.damage, 0, i.totalDamage)) && a.reduce((s, x) => s + x.damage, 0) === i.totalDamage && { type: o.type, assignments: a.map(({ assigneeId, damage }) => ({ assigneeId, damage })) }
  },
}
/** A clean copy of the answer, or null when it was not one of the choices. */
export function check(input, output) {
  try {
    return (output && typeof output === 'object' && checks[input?.type]?.(input, output)) || null
  } catch {
    return null
  }
}

/** The quietest legal answer: used for a player who has left the table. */
export function fallback(i) {
  switch (i.type) {
    case 'chooseStartingPlayer':
      return { type: 'chooseStartingPlayerDecision', playerId: i.playerIds[0] }
    case 'mulligan':
      return { type: 'mulliganDecision', keep: true }
    case 'mulliganPutBack':
      return { type: 'mulliganPutBackDecision', cardIds: i.handCardIds.slice(0, i.count) }
    case 'chooseAction':
      return { type: 'pass', exhaustStack: false }
    case 'payManaCost':
      return i.canConfirmFromPool ? { type: 'pay', auto: false } : { type: 'cancel' }
    case 'chooseAttackers':
      return { type: 'declareAttackers', assignments: i.attackers.filter((a) => a.mustAttack && a.validTargetIds.length).map((a) => ({ attackerId: a.attackerId, targetId: a.validTargetIds[0] })) }
    case 'chooseBlockers':
      return { type: 'declareBlockers', assignments: [] }
    case 'chooseBoardTargets':
      return i.chosenTargets < i.minTargets && i.candidates.length ? { type: 'boardTargets', chosen: [{ kind: i.candidates[0].kind, id: i.candidates[0].id }] } : { type: 'boardTargets', chosen: [] }
    case 'chooseBoolean':
      return { type: 'decision', value: false }
    case 'chooseCards':
      return { type: 'chooseCardsDecision', chosenCardIds: i.cards.slice(0, i.min).map((c) => c.id) }
    case 'chooseFromSelection': {
      const picks = []
      let total = 0
      for (let k = 0; k < i.options.length && total < i.minTotal; k++) {
        const w = i.options[k].weight ?? 1
        if (total + w > i.maxTotal) continue
        picks.push(k)
        total += w
        if (i.options[k].canRepeat) while (total < i.minTotal && total + w <= i.maxTotal) (picks.push(k), (total += w))
      }
      return { type: 'selectionDecision', chosenIndices: picks }
    }
    case 'chooseNumber':
      return { type: 'numberDecision', chosenNumber: i.min ?? 0 }
    case 'chooseColor': {
      const out = {}
      let left = i.amount
      for (const c of i.validColors) {
        if (!left) break
        const n = i.repeatAllowed ? left : 1
        out[c] = n
        left -= n
      }
      return { type: 'colorDecision', chosenColors: out }
    }
    case 'scry':
      return { type: 'scryDecision', zoneCardIds: i.zones.map((_, k) => (k ? [] : i.cards.map((c) => c.id))) }
    case 'reorder':
      return { type: 'reorderDecision', orderedIds: i.items.map((c) => c.id) }
    case 'revealCards':
      return { type: 'revealCardsAcknowledged' }
    case 'diceRolled':
      return { type: 'diceRolledAcknowledged' }
    case 'chooseDamageAssignmentOrder':
      return { type: 'damageAssignmentOrderDecision', orderedBlockerIds: i.blockerIds }
    case 'chooseCombatDamageAssignment':
      return { type: 'combatDamageAssignmentDecision', assignments: spread(i) }
    default:
      return null
  }
}
/** Lethal damage to each blocker in turn, the rest to the last one or past them. */
export function spread(i, need = () => 1) {
  let left = i.totalDamage
  const out = i.blockerIds.map((id) => {
    const damage = Math.min(left, i.attackerHasDeathtouch ? 1 : Math.max(0, need(id)))
    left -= damage
    return { assigneeId: id, damage }
  })
  if (i.defenderId) out.push({ assigneeId: i.defenderId, damage: left })
  else if (out.length) out.at(-1).damage += left
  return out
}
