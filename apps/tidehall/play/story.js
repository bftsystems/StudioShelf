import { stackCard, concealed } from './stack.js'
// Compares two moments of a game and tells what happened in between: lines for
// the log and how long to pause so a person can follow along.
import { indexView } from './table.js'
import { num, whose } from './text.js'

const list = (names) => (names.length < 2 ? names : names.flatMap((n, i) => (i ? [i === names.length - 1 ? ' and ' : ', ', n] : [n])))
const group = (cards) => {
  const by = new Map()
  for (const c of cards) by.set(c.identity.name, [...(by.get(c.identity.name) || []), c])
  return [...by.values()].map((g) => (g.length > 1 ? [g.length + ' ', { card: g[0] }] : [{ card: g[0] }]))
}

export function tell(before, after, me) {
  const out = { lines: [], beat: 0, turn: false }
  const wait = (ms) => (out.beat = Math.max(out.beat, ms))
  const say = (...parts) => out.lines.push(parts.flat(4))
  if (!after) return out
  const names = Object.fromEntries(after.players.map((p) => [p.id, p.id === me ? 'You' : p.name]))
  const does = (id, you, they) => (id === me ? you : they)
  if (!before) return out
  const was = indexView(before),
    now = indexView(after)

  if (after.turn !== before.turn || after.activePlayerId !== before.activePlayerId) {
    out.turn = true
    out.lines.push({ turn: after.turn, who: after.activePlayerId === me ? 'Your turn' : whose(names[after.activePlayerId]) + ' turn' })
    wait(520)
  }

  const old = new Set(before.stack.filter((s) => !s.isCasting).map((s) => s.id))
  for (const s of after.stack) {
    if (old.has(s.id) || s.isCasting) continue
    const spell = !now.has(s.sourceId)
    const card = stackCard(s, now)
    const word = card ? { card, ability: s.sourceAbilityText } : concealed(s) || concealed(s.sourceCard) ? 'a face-down card' : 'a card'
    const aims = [...new Set((s.targets || []).map((t) => t.id))]
      .map((id) => {
        if (names[id]) return id === me ? 'you' : names[id]
        const target = now.get(id)?.card || stackCard(after.stack.find((item) => item.id === id), now)
        return target && !concealed(target) ? { card: target } : null
      })
      .filter(Boolean)
    // Tapped, spent or sacrificed just now means someone chose to use it.
    const then = was.get(s.sourceId),
      here = now.get(s.sourceId)
    const used = then && (then.zone !== here?.zone || (!then.card.tapped && here.card.tapped && !here.card.isAttacking))
    say(
      spell
        ? [names[s.controllerId], does(s.controllerId, ' cast ', ' casts '), word]
        : used
          ? [names[s.controllerId], does(s.controllerId, ' used ', ' uses '), word]
          : [word, does(s.controllerId, ' triggers for you', ' triggers for ' + names[s.controllerId])],
      aims.length ? [' on ', list(aims)] : [],
    )
    wait(s.controllerId === me ? 420 : spell ? 1150 : 1000)
  }

  const entered = [],
    made = [],
    lands = [],
    died = [],
    exiled = [],
    gone = []
  for (const [id, n] of now) {
    const o = was.get(id)
    if (n.zone === 'battlefield' && o?.zone !== 'battlefield') {
      const wasSpell = before.stack.some((s) => s.sourceId === id)
      if (n.card.identity?.isToken) made.push(n)
      else if (n.card.types?.includes('Land') && !wasSpell) lands.push(n)
      else if (!wasSpell) entered.push(n)
      else wait(n.owner === me ? 260 : 380)
    }
    if (o?.zone === 'battlefield' && n.zone === 'graveyard') died.push(n)
    if (o?.zone === 'battlefield' && n.zone === 'exile') exiled.push(n)
  }
  for (const [id, o] of was) if (o.zone === 'battlefield' && !now.has(id) && !after.stack.some((s) => s.sourceId === id)) gone.push(o)
  const per = (items, fn) => {
    const by = new Map()
    for (const x of items) by.set(x.owner, [...(by.get(x.owner) || []), x.card])
    for (const [owner, cards] of by) if (cards.length) fn(owner, list(group(cards)))
  }
  per(lands, (o, c) => say(names[o], does(o, ' played ', ' plays '), c))
  per(made, (o, c) => say(names[o], does(o, ' created ', ' creates '), c))
  per(entered, (o, c) => say(c, ' entered under ', does(o, 'your control', whose(names[o]) + ' control')))
  if (lands.length + made.length + entered.length) {
    wait([...lands, ...made, ...entered].some((x) => x.owner !== me) ? 520 : 200)
  }
  if (died.length) {
    say(list(group(died.map((d) => d.card))), died.length > 1 ? ' went to the graveyard' : died[0].card.types?.includes('Creature') ? ' died' : ' went to the graveyard')
    wait(560)
  }
  if (exiled.length) {
    say(list(group(exiled.map((d) => d.card))), exiled.length > 1 ? ' were exiled' : ' was exiled')
    wait(560)
  }
  const bounced = gone.filter((o) => !o.card.identity?.isToken && o.card.identity?.name)
  if (bounced.length) {
    say(list(group(bounced.map((d) => d.card))), ' left the battlefield')
    wait(480)
  }

  const fresh = [...now.values()].filter((n) => n.card.isAttacking && !was.get(n.card.id)?.card.isAttacking)
  if (fresh.length) {
    const o = fresh[0].card.controllerId
    const at = [...new Set(fresh.map((f) => f.card.attackingPlayerId))].map((id) => (id === me ? 'you' : names[id])).filter(Boolean)
    say(names[o], does(o, ' attacked ', ' attacks '), list(at), ' with ', list(group(fresh.map((f) => f.card))))
    wait(o === me ? 300 : 1000)
  }
  const blocks = (after.combatAssignments || []).filter((b) => !(before.combatAssignments || []).some((x) => x.blockerId === b.blockerId && x.attackerId === b.attackerId))
  for (const b of blocks) if (now.get(b.blockerId) && now.get(b.attackerId)) say({ card: now.get(b.blockerId).card }, ' blocks ', { card: now.get(b.attackerId).card })
  if (blocks.length) wait(700)

  for (const p of after.players) {
    const o = before.players.find((x) => x.id === p.id)
    if (!o) continue
    const d = p.life - o.life
    if (d) {
      say(names[p.id], does(p.id, d < 0 ? ' lost ' : ' gained ', d < 0 ? ' loses ' : ' gains '), Math.abs(d) + ' life', ` (${num(p.life)})`)
      wait(620)
    }
    if (o.status === 'playing' && p.status !== 'playing') {
      say(names[p.id], p.status === 'conceded' ? does(p.id, ' conceded', ' concedes') : does(p.id, ' are out of the game', ' is out of the game'))
      wait(900)
    }
    const h = (v) => v.zones.find((z) => z.ownerId === p.id && z.zone === 'hand')?.count || 0
    const drew = h(after) - h(before)
    if (p.id !== me && drew > 1 && before.turn) say(names[p.id], ` draws ${drew} cards`)
  }
  if (after.monarchId && after.monarchId !== before.monarchId) say(names[after.monarchId], does(after.monarchId, ' became', ' becomes'), ' the monarch')
  return out
}
