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
        const id = a.validBlockerIds.find((b) => !taken.has(b))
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
