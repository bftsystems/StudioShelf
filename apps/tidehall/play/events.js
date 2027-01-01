// Only compare the redacted board sent to viewers. The journal may contain secrets.
export const stepLabel = (step) =>
  ({
    main1: 'First main phase',
    main2: 'Second main phase',
    combatBegin: 'Start of combat',
    combatDeclareAttackers: 'Declare attackers',
    combatDeclareBlockers: 'Declare blockers',
    combatFirstStrikeDamage: 'First strike damage',
    combatDamage: 'Combat damage',
    combatEnd: 'End of combat',
    endOfTurn: 'End step',
  })[step] || String(step || 'Setup').replace(/^./, (s) => s.toUpperCase())

export function changes(before, now) {
  if (!before) return []
  const events = []
  for (const [i, p] of now.players.entries()) {
    const old = before.players[i]
    if (!old || old.name !== p.name) continue
    const diff = p.life - old.life
    if (diff) events.push(p.name + ' ' + (diff > 0 ? '+' : '') + diff + ' life')
    if (p.status !== old.status) events.push(p.name + ' · ' + p.status)
    if (p.commander?.length && String(old.commander) !== String(p.commander)) events.push(p.name + ' · commander damage ' + p.commander.join(', '))
    const cards = (player) => player.board.filter((c) => c.zone === 'battlefield')
    const previous = cards(old),
      next = cards(p)
    for (const [test, title] of [
      ['attacking', 'attacking'],
      ['blocking', 'blocking'],
    ]) {
      const n = next.filter((c) => c[test]).length
      if (n && n !== previous.filter((c) => c[test]).length) events.push(p.name + ' · ' + n + ' ' + title)
    }
    const delta = new Map()
    for (const [list, sign] of [
      [previous, -1],
      [next, 1],
    ]) {
      for (const c of list) {
        const name = c.name || 'Face down'
        delta.set(name, (delta.get(name) || 0) + sign)
      }
    }
    for (const [name, n] of delta) if (n) events.push(p.name + ' · ' + (n > 0 ? '+' : '') + n + ' ' + name)
  }
  if (before.stack.length !== now.stack.length || before.stack.at(-1) !== now.stack.at(-1))
    events.push(now.stack.length ? 'Next on stack · ' + now.stack.at(-1) : 'Stack cleared')
  return events
}
