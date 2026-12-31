// The rules engine only speaks when it asks a person something. Once nobody but
// computers is left it plays on without a word, so the table has to work out by
// itself that a player was knocked out.
const has = (card, word) => card.keywords?.some((k) => k.toLowerCase().startsWith(word))
const amount = (v) => Math.max(0, Number(v) || 0)

/** Would the last thing this player saw have finished them off? */
export function finalBlow(view, id) {
  const me = view?.players.find((p) => p.id === id)
  if (!me) return false
  const cards = view.zones.filter((z) => z.zone === 'battlefield').flatMap((z) => z.cards || [])
  const byId = new Map(cards.map((c) => [c.id, c]))
  const blocks = new Map()
  for (const b of view.combatAssignments || []) blocks.set(b.attackerId, [...(blocks.get(b.attackerId) || []), byId.get(b.blockerId)])
  let damage = 0,
    poison = amount(me.counters?.poison ?? me.counters?.Poison)
  for (const c of cards) {
    if (!c.isAttacking || c.attackTargetId !== id) continue
    let hit = amount(c.power)
    const walls = blocks.get(c.id)?.filter(Boolean)
    if (walls) hit = has(c, 'trample') ? Math.max(0, hit - walls.reduce((n, w) => n + (has(c, 'deathtouch') ? 1 : amount(w.toughness)), 0)) : 0
    if (has(c, 'double strike')) hit *= 2
    if (has(c, 'infect')) poison += hit
    else damage += hit
    if (hit && has(c, 'toxic')) poison += amount(c.keywords.find((k) => /^toxic/i.test(k)).match(/\d+/)?.[0])
    if (hit && c.id in (me.commanderDamage || {}) && me.commanderDamage[c.id] + hit >= 21) return true
  }
  if (damage >= me.life || poison >= 10) return true
  const top = view.stack.at(-1)
  const text = top?.text || ''
  const empty = view.zones.find((z) => z.zone === 'library' && z.ownerId === id)?.count === 0
  if (empty && (/\bdraws?\b/i.test(text) || (view.activePlayerId === id && view.step === 'upkeep'))) return true
  if (!top) return false
  if (/\b(?:loses?|wins?) the game\b/i.test(text)) return true
  const aimed = (top.targets || []).some((t) => t.id === id) || /\beach (?:opponent|player|other player)\b/i.test(text) || text.includes(me.name)
  const x = amount(text.match(/\(X=(\d+)\)/)?.[1])
  const most = Math.max(x, ...[...text.matchAll(/(\d+) (?:damage|life|poison)/g)].map((m) => Number(m[1])), 0)
  return aimed && most >= me.life
}
