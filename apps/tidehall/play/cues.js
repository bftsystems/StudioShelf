// Cues describe visible changes, never pending choices or a presumed outcome.
// IDs are resolved to positions locally. No names, prompts or decks go on the wire.
const elements = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' }
function element(c) {
  if (!c || c.hidden || c.faceDown || c.isFaceDown || c.identity?.faceDown || c.visibility === 'hidden') return ''
  const hues = Array.isArray(c.color) ? c.color.join('') : c.color
  if (/^[WUBRG]$/.test(hues)) return hues
  const basic = c.identity?.name
  if (Object.hasOwn(elements, basic)) return elements[basic]
  const type = Array.isArray(c.subtypes) && c.subtypes.find((s) => Object.hasOwn(elements, s))
  return elements[type] || ''
}

// The table already indexes the cards for both frames. Use those same snapshots
// so moves to hidden zones cannot reveal where an unseen card went.
export function tableCues(before, next, me, was, now) {
  if (!before || !was || !now) return []
  const cues = []
  const add = (kind, at, extra) => cues.push({ kind, at, ...extra })
  const myTurn = next.activePlayerId === me
  if (next.turn && (next.turn !== before.turn || next.activePlayerId !== before.activePlayerId)) add('turn', next.activePlayerId, { silent: !myTurn })
  for (const p of next.players) {
    const old = before.players.find((x) => x.id === p.id)
    if (!old) continue
    const delta = p.life - old.life
    if (delta) add(delta > 0 ? 'heal' : 'hit', p.id, { delta })
  }

  const previous = new Map(before.stack.map((s) => [s.id, s]))
  const pending = new Set(next.stack.map((s) => s.id))
  const stackId = (s) => 'stack:' + s.id
  const top = next.stack.at(-1)
  for (const s of next.stack) {
    const prior = previous.get(s.id)
    if (s.isCasting || (prior && !prior.isCasting)) continue
    const source = now.get(s.sourceId)
    const activated = !!source && !s.isPermanentSpell
    const from = source?.zone === 'battlefield' ? s.sourceId : s.controllerId
    const hue = element(s) || (activated ? element(source.card) : '')
    add(activated ? 'ability' : 'cast', stackId(s), { from, hue })
    const targets = new Set()
    for (const t of s.targets || []) {
      if (!t.id || targets.has(t.id) || targets.size >= 3) continue
      const target = now.get(t.id)
      if (target?.zone !== 'battlefield' && !next.players.some((p) => p.id === t.id)) continue
      targets.add(t.id)
      add('target', t.id, { from: stackId(s), hue: element(s), silent: true })
    }
  }
  // Leaving the stack can also mean a counter or a cancelled spell.
  for (const s of before.stack)
    if (!pending.has(s.id) && !s.isCasting && now.get(s.sourceId)?.zone !== 'battlefield') add('release', stackId(s), { previous: true })

  const blocked = new Set((before.combatAssignments || []).map((b) => b.blockerId + '/' + b.attackerId))
  for (const b of next.combatAssignments || [])
    if (b.blockerId && b.attackerId && !blocked.has(b.blockerId + '/' + b.attackerId)) add('block', b.attackerId, { from: b.blockerId })

  const arrivals = []
  let drew = false
  const librarySize = (v) => v.zones.find((z) => z.zone === 'library' && z.ownerId === me)?.count
  const fromLibrary = librarySize(next) < librarySize(before)
  for (const [id, { zone, card: c, owner }] of now) {
    const old = was.get(id)
    if (zone === 'hand' && owner === me && (!old || old.zone === 'library') && !drew) {
      drew = true
      add('draw', id, { library: fromLibrary || old?.zone === 'library' ? me : undefined })
    }
    if (zone !== 'battlefield') continue
    const prior = old?.zone === 'battlefield' ? old.card : null
    if (!prior) {
      const kind = c.identity?.isToken ? 'token' : c.types?.includes('Land') ? 'land' : 'enter'
      arrivals.push({ kind, at: id, hue: element(c) })
      continue
    }
    if (c.isAttacking && !prior.isAttacking) add('attack', c.attackTargetId || c.attackingPlayerId, { from: id })
    if (c.tapped && !prior.tapped && !c.isAttacking) {
      const player = c.controllerId || owner
      if (c.types?.includes('Land')) add('mana', top?.controllerId === player ? stackId(top) : player, { from: id, hue: element(c) })
      else add('tap', id)
    }
    if (prior.tapped && !c.tapped) add('untap', id)
    const damage = (c.damage || 0) - (prior.damage || 0)
    if (damage > 0) add('wound', id, { delta: damage })
    for (const key of new Set([...Object.keys(c.counters || {}), ...Object.keys(prior.counters || {})])) {
      const delta = (c.counters?.[key] || 0) - (prior.counters?.[key] || 0)
      if (delta) {
        add('counter', id, { delta })
        break
      }
    }
  }
  for (const [id, old] of was) {
    if (old.zone !== 'battlefield') continue
    const dest = now.get(id)?.zone
    if (dest === 'graveyard' || dest === 'exile') add(dest === 'exile' ? 'exile' : 'fall', id, { previous: true })
  }
  // Prioritize field entries over a large set of lands untapping.
  return cues
    .filter((c) => c.kind !== 'untap')
    .concat(
      arrivals,
      cues.filter((c) => c.kind === 'untap'),
    )
}
