// Optional, deliberately simple opponents. Decisions go through the same
// prompt validator and journal as human answers. They see only their own view.
import { fallback } from './answers.js'
export const coached = (s) => s.kind === 'bot' && ['practice', 'tactical'].includes(s.level)
export function pilot(s) {
  const easy = s.level === 'practice',
    rush = s.style === 'aggressive',
    control = s.style === 'control'
  let mark = '',
    used = new Set(),
    paid = new Set(),
    spells = 0
  return (i, v, me) => {
    if (i.type === 'chooseStartingPlayer' && i.playerIds.includes(me)) return { type: 'chooseStartingPlayerDecision', playerId: me }
    const now = v.turn + '-' + v.step
    if (mark !== now) {
      mark = now
      used.clear()
      paid.clear()
      spells = 0
    }
    const cards = new Map(v.zones.flatMap((z) => (z.cards || []).map((c) => [c.id, c])))
    const threat = (id) => Number(cards.get(id)?.power) || 0
    const life = (id) => v.players.find((p) => p.id === id)?.life ?? 100
    if (!easy && i.type === 'mulligan') {
      const hand = v.zones.find((z) => z.zone === 'hand' && z.ownerId === me)?.cards || []
      const lands = hand.filter((c) => c.types?.includes('Land')).length
      return { type: 'mulliganDecision', keep: hand.length < 7 || (i.mulliganCount ?? 1) >= 1 || (lands >= 2 && lands <= 5) }
    }
    if (!easy && i.type === 'chooseBoardTargets' && i.candidates.length && i.chosenTargets < i.minTargets) {
      const helpful = i.intent === 'draw'
      if (helpful || ['damage', 'counter', 'bounce', 'destroy', 'exile', 'discard', 'sacrifice'].includes(i.intent)) {
        const rank = (t) => {
          const c = cards.get(t.id)
          const who = t.kind === 'player' ? t.id : c?.controllerId || v.stack.find((s) => s.id === t.id || s.sourceId === t.id)?.controllerId || c?.ownerId
          const value = t.kind === 'player' ? Math.max(1, 12 - life(who)) : threat(t.id) + Number(c?.toughness || 0)
          return ((who === me) === helpful ? 1000 : 0) + (who ? 100 : 0) + value
        }
        const { kind, id } = [...i.candidates].sort((a, b) => rank(b) - rank(a))[0]
        return { type: 'boardTargets', chosen: [{ kind, id }] }
      }
    }
    if (i.type === 'chooseAction') {
      const rank = (a) => {
        if (/^Play /.test(a.label || '')) return 100
        const c = cards.get(a.cardId)
        if (s.style === 'ramp' && /add |search your library.*land/i.test(c?.text)) return 80
        if (control && v.stack.length && c?.types?.includes('Instant')) return 65
        return c?.types?.includes('Creature') ? 20 + threat(c.id) : 10
      }
      const options = i.actions.filter((a) => a.type === 'cast' && !used.has(a.id)).sort((a, b) => rank(b) - rank(a))
      if (options.length && (!easy || spells < 1) && (!easy || v.activePlayerId === me)) {
        const a = options[0]
        used.add(a.id)
        if (rank(a) < 100) spells++
        return { type: 'act', actionId: a.id }
      }
    }
    if (i.type === 'payManaCost') {
      if (i.canConfirmFromPool) return { type: 'pay', auto: false }
      const k = i.cardId + '|' + i.manaCost
      if (!paid.has(k)) {
        paid.add(k)
        return { type: 'pay', auto: true }
      }
    }
    if (i.type === 'chooseAttackers') {
      const a = i.attackers.filter((x) => x.validTargetIds.length).sort((a, b) => threat(b.attackerId) - threat(a.attackerId))
      const n = rush ? a.length : control ? Math.max(0, a.length - 1) : easy ? 1 : a.length
      return {
        type: 'declareAttackers',
        assignments: a
          .filter((x, k) => x.mustAttack || k < n)
          .map((x) => ({ attackerId: x.attackerId, targetId: [...x.validTargetIds].sort((a, b) => life(a) - life(b))[0] })),
      }
    }
    if (i.type === 'chooseBlockers' && !easy) {
      const taken = new Set(),
        assignments = []
      for (const a of [...i.attackers].sort((a, b) => threat(b.attackerId) - threat(a.attackerId))) {
        const rate = (b) => {
          const block = cards.get(b)
          const survives = Number(block?.toughness || 0) - Number(block?.damage || 0) > threat(a.attackerId)
          const trades = threat(b) >= Number(cards.get(a.attackerId)?.toughness || 1)
          return (survives ? 20 : 0) + (trades ? 12 : 0) - threat(b)
        }
        const id = a.validBlockerIds.filter((b) => !taken.has(b)).sort((a, b) => rate(b) - rate(a))[0]
        if (id) {
          taken.add(id)
          assignments.push({ attackerId: a.attackerId, blockerId: id })
        }
      }
      return { type: 'declareBlockers', assignments }
    }
    if (i.type === 'chooseBoolean') return { type: 'decision', value: !easy }
    return fallback(i)
  }
}
