import { stackCard } from './stack.js'
// Puts the engine's questions to the player. Whatever can be answered by
// touching the cards on the table is answered there; lists and piles open over
// it. There is always one main button, and Space presses it.
import { el, symbols, plural, whose, costText, pip, read, save } from './text.js'
import { spread } from './answers.js'
import { isPlay, couldAttack } from './auto.js'
import { indexView } from './table.js'
import { still } from './over.js'
import { isCreature } from './layout.js'
import * as sfx from './sfx.js'

const verbs = {
  damage: 'Choose what to damage',
  destroy: 'Choose what to destroy',
  exile: 'Choose what to exile',
  bounce: 'Choose what to return to hand',
  sacrifice: 'Choose what to sacrifice',
  counter: 'Choose a spell to counter',
  discard: 'Choose who discards',
  draw: 'Choose who draws',
}
// The engine adds notes for itself, such as "[Zone Changer: …]". People need not see those.
const clean = (s) =>
  String(s || '')
    .replace(/\s*\[(?:[A-Z][\w ]*): [^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^Choose cards$/, '')
    .replace(/\s+-\s*$/, '')
    .trim()
const modes = { flashback: 'Flashback', escape: 'Escape', evoke: 'Evoke', dash: 'Dash', blitz: 'Blitz', overload: 'Overload', madness: 'Madness', foretell: 'Cast foretold', emerge: 'Emerge', suspend: 'Suspend', morph: 'Face down', megamorph: 'Face down', bestow: 'Bestow', warp: 'Warp', plot: 'Plot', plotted: 'Cast plotted', awaken: 'Awaken', disturb: 'Disturb', harmonize: 'Harmonize', freerunning: 'Freerunning', impending: 'Impending', mayhem: 'Mayhem', mutate: 'Mutate', prowl: 'Prowl', sneak: 'Sneak', surge: 'Surge', webSlinging: 'Web-slinging', spectacle: 'Spectacle', sacrificeAlt: 'Offering', moreThanMeetsTheEye: 'More Than Meets the Eye' }

/** Reveals name their owner in two ways; both end in the seat number. */
export const ownerOf = (i) => (/(\d)$/.test(i.ownerPlayerId || '') ? 'player-' + i.ownerPlayerId.at(-1) : '')

export class Ask {
  constructor({ node, table, over, get }) {
    Object.assign(this, { node, table, over, get })
    this.current = null
    this.calm()
  }
  /** Nothing to decide. `text` says who we are waiting for. */
  calm(text = '') {
    this.current = null
    this.#panel({ title: text, waiting: true, keys: [] })
    this.table.setMarks({})
    this.table.setLines([])
  }
  close() {
    this.over.closePick?.()
    this.over.closePick = null
    this.over.closeMenu()
  }
  show(prompt, reply) {
    const i = prompt.input
    this.prompt = prompt
    this.reply = (output) => {
      if (this.current?.prompt !== prompt) return
      this.current = null
      this.over.closeMenu()
      reply(output)
    }
    this.current = { prompt }
    this.table.setLines([])
    const make = this['on_' + i.type]
    if (!make) return this.reply({ type: 'pass', exhaustStack: false })
    make.call(this, i, prompt)
  }
  /** plan: { title, text, keys, marks, lines, tap, player, zone, drop } */
  #set(plan) {
    if (!this.current) return
    Object.assign(this.current, { tap: null, player: null, zone: null, drop: null }, plan)
    this.#panel(plan)
    this.table.setMarks(plan.marks || {})
    this.table.setLines(plan.lines || [])
  }
  #panel({ title = '', text = '', keys = [], waiting = false, extra = null }) {
    this.keys = keys
    this.node.classList.toggle('waiting', waiting)
    this.node.replaceChildren(
      el('div.say', {}, title && el('p.title', {}, symbols(title)), text && el('p.text', {}, symbols(text)), extra),
      el(
        'div.keys',
        { data: { n: keys.length } },
        keys.map((k) =>
          el('button.' + (k.main ? 'main' : 'quiet') + (k.tone ? '.' + k.tone : ''), { type: 'button', disabled: k.off, title: k.hint, onclick: () => k.run() }, el('span', {}, symbols(k.label))),
        ),
      ),
    )
  }
  press() {
    const k = this.keys?.find((k) => k.main && !k.off) || (this.keys?.length === 1 && !this.keys[0].off ? this.keys[0] : null)
    k?.run()
    return !!k
  }
  back() {
    const k = this.keys?.find((k) => k.back && !k.off)
    k?.run()
    return !!k
  }
  tap(id, place, how) {
    return this.current?.tap?.(id, place, how) || false
  }
  player(id) {
    return this.current?.player?.(id) || false
  }
  zone(owner, zone) {
    return this.current?.zone?.(owner, zone) || false
  }
  drop(id, target) {
    return this.current?.drop?.(id, target) || false
  }

  // ---- small helpers -------------------------------------------------------
  get ctx() {
    return this.get()
  }
  name(id) {
    const { view, me } = this.ctx
    return id === me ? 'you' : view.players.find((p) => p.id === id)?.name || 'a player'
  }
  source() {
    return this.prompt.sourceCard?.identity?.name || ''
  }
  heading(i, plain = 'Choose') {
    const t = clean(i.presentation?.title)
    return t && t !== this.source() ? t : clean(i.presentation?.description) || (this.source() ? this.source() : plain)
  }
  body(i, used) {
    const { title, description, text } = i.presentation || {}
    return [description, text].map(clean).filter((t) => t && t !== used && t !== clean(title))[0] || ''
  }

  // ---- having priority -----------------------------------------------------
  on_chooseAction(i) {
    const { view, me, settings, mem } = this.ctx
    const plays = new Map(),
      mana = new Map(),
      undo = new Map()
    for (const a of i.actions) {
      const m = a.type === 'undoMana' ? undo : isPlay(a) ? plays : mana
      m.set(a.cardId, [...(m.get(a.cardId) || []), a])
    }
    const index = indexView(view)
    const act = (a) => {
      mem.endTurn = null
      if (a.type === 'cast' && first) save('th2:knows', true)
      this.reply({ type: 'act', actionId: a.id })
    }
    // Until the first card is played, say how.
    const first = !read('th2:knows')
    const pass = (extra) => {
      Object.assign(mem, extra)
      this.reply({ type: 'pass', exhaustStack: false })
    }
    const words = (a, card) => {
      if (a.type === 'cast') {
        const land = card?.types?.includes('Land') && a.mode?.type === 'normal'
        if (land) return 'Play ' + card.identity.name
        const label = clean(a.label)
        const cost = costText(card?.effectiveManaCost || card?.manaCost)
        const alt = a.mode?.type === 'alternative' ? modes[a.mode.cost] : ''
        const name = label.replace(/^(?:Cast|Play)\s+/i, '') || card?.identity?.name
        return alt ? `${alt}: ${name}` : `Cast ${name}` + (a.mode?.type === 'normal' && cost ? ' ' + cost : '')
      }
      if (a.isManaAbility) return 'Add ' + ((a.producedMana || []).map((m) => `{${m.color}}`.repeat(Math.min(5, m.amount || 1))).join('') || 'mana')
      return clean(a.description).replace(/^CARDNAME/, card?.identity?.name || '')
    }
    this.current.actionsFor = (id) => {
      const card = index.get(id)?.card
      return [...(plays.get(id) || []), ...(mana.get(id) || [])].map((a) => ({ label: words(a, card), run: () => act(a) }))
    }
    const use = (id, at, how = {}) => {
      const p = plays.get(id) || [],
        m = mana.get(id) || [],
        u = undo.get(id) || []
      const place = index.get(id)
      if (!p.length && u.length && place?.card.tapped) return this.reply({ type: 'act', actionId: u[0].id }), true
      if (!p.length && m.length === 1) return sfx.play('tap'), act(m[0]), true
      if (!p.length && !m.length) return false
      if (how.touch && p.length && !how.dropped) return false // let the close-up offer the choices
      if (p.length === 1 && !m.length) return act(p[0]), true
      const all = p.length ? [...p, ...m] : m
      this.over.menu(at, all.map((a) => ({ label: words(a, place?.card), run: () => act(a) })))
      return true
    }
    const top = view.stack.at(-1)
    const mine = view.activePlayerId === me
    const active = view.players.find((p) => p.id === view.activePlayerId)
    let title = '',
      text = '',
      keys = []
    if (top) {
      const who = top.controllerId === me ? 'Your' : whose(this.name(top.controllerId))
      const spell = !index.has(top.sourceId)
      const source = stackCard(top, index)?.identity.name || 'Face-down card'
      title = top.controllerId === me ? `${source} is waiting to resolve` : spell ? `${this.name(top.controllerId)} cast ${source}` : `${who} ${source}`
      text = plays.size ? 'Respond, or let it happen.' : ''
      keys = [
        { label: 'Skip this turn', hint: 'Do not ask again until this turn ends, unless you are attacked', run: () => pass({ skipTurn: view.turn }) },
        { label: view.stack.length > 1 ? 'Let the top one resolve' : 'Let it resolve', main: true, run: () => pass() },
      ]
    } else if (mine && (view.step === 'main1' || view.step === 'main2')) {
      const attack = view.step === 'main1' && couldAttack(view, me)
      title = view.step === 'main1' ? 'Your turn' : 'After combat'
      const lands = [...plays.keys()].some((id) => index.get(id)?.card.types?.includes('Land') && index.get(id)?.zone === 'hand')
      text = first && plays.size ? `Cards with a gold edge can be played. ${matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} one, or drag it onto the table.` : lands ? 'You can still play a land.' : plays.size ? 'Play a card, or move on.' : attack ? 'Nothing left to cast.' : 'Nothing left to do this turn.'
      keys = attack ? [{ label: 'End turn', run: () => pass({ endTurn: view.turn }) }, { label: 'Go to combat', main: true, run: () => pass() }] : [{ label: 'End turn', main: true, run: () => pass({ endTurn: view.turn }) }]
    } else {
      const names = { untap: 'untap step', upkeep: 'upkeep', draw: 'draw step', main1: 'main phase', combatBegin: 'combat', combatDeclareAttackers: 'attack', combatDeclareBlockers: 'blocks', combatFirstStrikeDamage: 'first-strike damage', combatDamage: 'combat damage', combatEnd: 'end of combat', main2: 'second main phase', endOfTurn: 'end step', cleanup: 'cleanup' }
      title = (mine ? 'Your ' : whose(active?.name) + ' ') + (names[view.step] || view.step)
      text = view.step === 'combatDeclareBlockers' ? 'Blocks are set. Last chance before damage.' : plays.size ? 'You can act now.' : ''
      keys = [...(mine ? [] : [{ label: 'Skip this turn', run: () => pass({ skipTurn: view.turn }) }]), { label: view.step === 'combatDeclareBlockers' ? 'On to damage' : 'Continue', main: true, run: () => pass() }]
    }
    const can = new Set(plays.keys())
    const zones = new Set()
    for (const id of can) {
      const at = index.get(id)
      if (at && ['graveyard', 'exile', 'library'].includes(at.zone)) zones.add(at.owner + at.zone)
    }
    this.current.zones = zones
    this.#set({
      title,
      text,
      keys,
      marks: { can, zones },
      tap: (id, place, how) => use(id, { x: place.x, y: place.y - place.w * 0.5 }, how),
      drop: (id, target) => {
        mem.aim = target.card || target.player || null
        const at = this.table.places.get(id) || { x: 200, y: 200 }
        const done = use(id, { x: at.x, y: at.y - 120 }, { dropped: true })
        if (!done) mem.aim = null
        return done
      },
    })
  }

  // ---- paying --------------------------------------------------------------
  on_payManaCost(i) {
    const by = new Map()
    for (const a of i.actions) if (a.cardId) by.set(a.cardId, [...(by.get(a.cardId) || []), a])
    const life = i.actions.find((a) => a.type === 'payLife')
    const piles = i.actions.some((a) => a.resource === 'delve' || /delve/.test(a.id))
    const act = (a) => this.reply({ type: 'act', actionId: a.id })
    const index = indexView(this.ctx.view)
    const words = (a) => (a.type === 'undoMana' || a.type === 'releaseResource' ? 'Take it back' : (a.producedMana || []).length ? 'Add ' + a.producedMana.map((m) => `{${m.color}}`.repeat(Math.min(5, m.amount || 1))).join('') : 'Tap to help pay')
    const zones = new Set()
    for (const id of by.keys()) if (index.get(id)?.zone === 'graveyard') zones.add(index.get(id).owner + 'graveyard')
    // Coming back to the same cost means Tidehall could not cover it alone.
    const { mem, view } = this.ctx
    const bill = i.cardId + '|' + view?.turn + view?.step + i.manaCost
    const more = i.actions.some((a) => a.type !== 'undoMana' && a.type !== 'releaseResource')
    const short = !i.canConfirmFromPool && (!more || mem.short === bill)
    const pay = () => {
      mem.short = bill
      this.reply({ type: 'pay', auto: true })
    }
    this.#set({
      title: `Pay ${costText(i.manaCost) || 'the cost'} for ${i.cardName || this.source()}`,
      text: short ? (more ? 'That was not enough yet. Tap what you want to use, or take it back.' : 'There is not enough mana for this.') : piles ? 'Exile cards from your graveyard to help pay, or tap lands.' : 'Tap lands or let Tidehall pick them.',
      keys: [
        { label: short ? 'Take it back' : 'Cancel', back: true, main: short, run: () => this.reply({ type: 'cancel' }) },
        life && { label: `Pay ${life.amount || 2} life`, run: () => act(life) },
        piles && { label: 'Open graveyard', run: () => this.current.zone(this.ctx.me, 'graveyard') },
        i.canConfirmFromPool ? { label: 'Pay', main: true, run: () => this.reply({ type: 'pay', auto: false }) } : !short && { label: 'Pay for me', main: true, run: pay },
      ].filter(Boolean),
      marks: { can: new Set(by.keys()), zones },
      tap: (id, place) => {
        const list = by.get(id)
        if (!list) return false
        if (list.length === 1) return act(list[0]), true
        this.over.menu({ x: place.x, y: place.y }, list.map((a) => ({ label: words(a), run: () => act(a) })))
        return true
      },
      zone: (owner, zone) => {
        const list = (this.ctx.view.zones.find((z) => z.ownerId === owner && z.zone === zone)?.cards || []).filter((c) => by.has(c.id))
        if (!list.length) return false
        const spent = new Set(list.filter((c) => by.get(c.id)[0].type === 'releaseResource').map((c) => c.id))
        this.over.browse({ title: 'Exile to help pay', list, can: new Set(list.map((c) => c.id)), prints: this.ctx.prints, onCard: (c) => act(by.get(c.id)[0]), spent })
        return true
      },
    })
  }

  // ---- combat --------------------------------------------------------------
  on_chooseAttackers(i) {
    const { mem, view } = this.ctx
    const chosen = new Map()
    const options = new Map(i.attackers.filter((a) => a.validTargetIds.length).map((a) => [a.attackerId, a]))
    const targets = i.attackTargets
    let aim = targets.find((t) => t.id === mem.attacked)?.id || targets.find((t) => t.kind === 'player')?.id || targets[0]?.id
    for (const a of options.values()) if (a.mustAttack) chosen.set(a.attackerId, a.validTargetIds.includes(aim) ? aim : a.validTargetIds[0])
    const label = (id) => {
      const t = targets.find((t) => t.id === id)
      return t?.kind === 'player' ? this.name(id) : t?.label || 'them'
    }
    const draw = () => {
      const several = targets.length > 1
      const n = chosen.size
      this.#set({
        title: n ? `Attacking with ${plural(n, 'creature')}` : 'Who attacks?',
        text: several ? `Tap creatures to send them at ${label(aim)}. Tap another opponent to change.` : 'Tap the creatures you want to attack with.',
        keys: [
          n ? { label: 'Clear', back: true, run: () => (chosen.clear(), draw()) } : { label: 'Everyone', run: () => (options.forEach((a, id) => chosen.set(id, a.validTargetIds.includes(aim) ? aim : a.validTargetIds[0])), draw()) },
          n
            ? {
                label: 'Attack',
                main: true,
                tone: 'red',
                run: () => {
                  mem.attacked = aim
                  this.reply({ type: 'declareAttackers', assignments: [...chosen].map(([attackerId, targetId]) => ({ attackerId, targetId })) })
                },
              }
            : { label: 'No attack', main: true, run: () => this.reply({ type: 'declareAttackers', assignments: [] }) },
        ],
        marks: {
          can: new Set([...options.keys()].filter((id) => !chosen.has(id))),
          attackers: chosen,
          loose: new Set(options.keys()),
          players: several ? new Set(targets.filter((t) => t.kind === 'player' && t.id !== aim).map((t) => t.id)) : null,
          pickedPlayers: several ? new Set([aim]) : null,
          hit: several ? new Set(targets.filter((t) => t.kind !== 'player' && t.id !== aim).map((t) => t.id)) : null,
        },
        lines: [...chosen].map(([from, to]) => ({ from, to, kind: 'attack' })),
        tap: (id) => {
          if (options.has(id)) {
            const a = options.get(id)
            const to = a.validTargetIds.includes(aim) ? aim : a.validTargetIds[0]
            if (chosen.get(id) === to) chosen.delete(id)
            else chosen.set(id, to)
            sfx.play('tap')
            draw()
            return true
          }
          if (targets.some((t) => t.id === id)) return (aim = id), draw(), true
          return false
        },
        player: (id) => {
          if (!targets.some((t) => t.id === id)) return false
          aim = id
          this.table.look(id)
          draw()
          return true
        },
      })
    }
    draw()
  }
  on_chooseBlockers(i) {
    const blocks = new Map()
    let active = null
    const by = new Map(i.attackers.map((a) => [a.attackerId, a]))
    const index = indexView(this.ctx.view)
    const nameOf = (id) => index.get(id)?.card.identity.name || 'an attacker'
    const canBlock = (id) => i.attackers.filter((a) => a.validBlockerIds.includes(id)).map((a) => a.attackerId)
    const power = i.attackers.reduce((s, a) => s + Math.max(0, +(index.get(a.attackerId)?.card.power ?? 0)), 0)
    const draw = () => {
      const counts = new Map()
      for (const a of blocks.values()) counts.set(a, (counts.get(a) || 0) + 1)
      const short = [...counts].find(([id, n]) => n < (by.get(id)?.minBlockers || 1))
      const over = [...counts].find(([id, n]) => by.get(id)?.maxBlockers && n > by.get(id).maxBlockers)
      const n = blocks.size
      this.#set({
        title: active ? `${nameOf(active)} blocks…` : n ? `Blocking with ${plural(n, 'creature')}` : `${plural(i.attackers.length, 'attacker')} coming, ${power} power`,
        text: i.error || (short ? `${nameOf(short[0])} needs ${by.get(short[0]).minBlockers} blockers.` : over ? `${nameOf(over[0])} can be blocked by ${plural(by.get(over[0]).maxBlockers, 'creature')} at most.` : active ? 'Now tap the attacker.' : 'Tap your creature, then the attacker it blocks.'),
        keys: [
          n || active ? { label: 'Clear', back: true, run: () => (blocks.clear(), (active = null), draw()) } : null,
          { label: n ? 'Block' : 'No blocks', main: true, off: !!short || !!over, run: () => this.reply({ type: 'declareBlockers', assignments: [...blocks].map(([blockerId, attackerId]) => ({ blockerId, attackerId })) }) },
        ].filter(Boolean),
        marks: {
          can: new Set(i.availableBlockerIds.filter((id) => !blocks.has(id) && id !== active && canBlock(id).length)),
          picked: new Map([...blocks.keys(), active].filter(Boolean).map((id) => [id, ''])),
          hit: new Set(active ? canBlock(active) : []),
          loose: new Set(i.availableBlockerIds),
        },
        lines: [...blocks].map(([from, to]) => ({ from, to, kind: 'block' })),
        tap: (id) => {
          if (i.availableBlockerIds.includes(id)) {
            if (blocks.has(id)) blocks.delete(id)
            else if (active === id) active = null
            else {
              const options = canBlock(id)
              if (!options.length) return false
              if (options.length === 1) blocks.set(id, options[0])
              else active = id
            }
            sfx.play('tap')
            draw()
            return true
          }
          if (active && canBlock(active).includes(id)) {
            blocks.set(active, id)
            active = null
            sfx.play('tap')
            draw()
            return true
          }
          if (!active && by.has(id)) {
            const free = by.get(id).validBlockerIds.filter((b) => !blocks.has(b))
            if (free.length === 1) blocks.set(free[0], id)
            draw()
            return true
          }
          return false
        },
      })
    }
    draw()
  }
  on_chooseCombatDamageAssignment(i) {
    const index = indexView(this.ctx.view)
    const need = (id) => {
      const c = index.get(id)?.card
      return c ? Math.max(0, +c.toughness - (c.damage || 0)) : 1
    }
    const rows = spread(i, need)
    this.#steppers({
      title: `Divide ${i.totalDamage} damage from ${index.get(i.attackerId)?.card.identity.name || 'your creature'}`,
      total: i.totalDamage,
      rows: rows.map((r) => ({ id: r.assigneeId, value: r.damage, name: r.assigneeId === i.defenderId ? (index.get(r.assigneeId)?.card.identity.name ?? this.name(r.assigneeId)) : index.get(r.assigneeId)?.card.identity.name, note: r.assigneeId === i.defenderId ? '' : `needs ${i.attackerHasDeathtouch ? 1 : need(r.assigneeId)}` })),
      done: (values) => this.reply({ type: 'combatDamageAssignmentDecision', assignments: values.map((v) => ({ assigneeId: v.id, damage: v.value })) }),
    })
  }
  on_chooseDamageAssignmentOrder(i) {
    this.reply({ type: 'damageAssignmentOrderDecision', orderedBlockerIds: i.blockerIds })
  }
  #steppers({ title, total, rows, done }) {
    const draw = () => {
      const sum = rows.reduce((s, r) => s + r.value, 0)
      this.#set({
        title,
        extra: el(
          'div.steppers',
          {},
          rows.map((r) =>
            el(
              'div.stepper',
              {},
              el('span', {}, r.name, r.note && el('small', {}, r.note)),
              el('button.round', { type: 'button', 'aria-label': 'Less', disabled: r.value <= 0, onclick: () => (r.value--, draw()) }, '−'),
              el('b', {}, String(r.value)),
              el('button.round', { type: 'button', 'aria-label': 'More', disabled: sum >= total, onclick: () => (r.value++, draw()) }, '+'),
            ),
          ),
        ),
        keys: [{ label: sum === total ? 'Deal the damage' : `${total - sum} left to assign`, main: true, off: sum !== total, run: () => done(rows) }],
      })
    }
    draw()
  }

  // ---- targets -------------------------------------------------------------
  on_chooseBoardTargets(i) {
    const { view, prints, me } = this.ctx
    const index = indexView(view)
    const hit = new Set(),
      players = new Set(),
      ref = new Map(),
      away = []
    for (const t of i.candidates) {
      if (t.kind === 'player') {
        players.add(t.id)
        ref.set(t.id, t)
        continue
      }
      if (t.kind === 'spell') {
        const item = view.stack.find((s) => s.id === t.id || s.sourceId === t.id)
        if (item) {
          hit.add('spell:' + item.id).add(item.sourceId)
          ref.set('stack:' + item.id, t)
          if (!index.has(item.sourceId)) ref.set(item.sourceId, t)
        }
        continue
      }
      ref.set(t.id, t)
      const at = index.get(t.id)
      if (at && !['battlefield', 'stack'].includes(at.zone) && !(at.zone === 'hand' && at.owner === me)) away.push(at.card)
      else hit.add(t.id)
    }
    const send = (t) => this.reply({ type: 'boardTargets', chosen: [{ kind: t.kind, id: t.id }] })
    const enough = i.chosenTargets >= i.minTargets
    const what = clean(i.presentation?.title)
    const src = this.source()
    const count = i.maxTargets > 1 ? ` (${i.chosenTargets + 1} of ${i.minTargets === i.maxTargets ? '' : 'up to '}${i.maxTargets})` : ''
    const title = (what && !/^(?:target|choose)$/i.test(what) ? what : verbs[i.intent] || 'Choose a target') + count
    const openAway = async () => {
      const got = await this.over.pick({ title, text: src ? 'For ' + src : '', list: away, min: 1, max: 1, prints, confirm: 'Choose', cancel: 'Back to the table', owners: (c) => (view.players.length > 2 || c.ownerId !== me ? (c.ownerId === me ? 'Yours' : this.name(c.ownerId)) : '') })
      if (got?.length) send(ref.get(got[0]))
    }
    this.#set({
      title,
      text: src ? `For ${src}.` : '',
      keys: [
        i.cancellable && { label: 'Cancel', back: true, run: () => this.reply({ type: 'cancel' }) },
        away.length && { label: 'Look through the piles', main: !hit.size && !players.size, run: openAway },
        enough && { label: i.chosenTargets ? 'That’s all' : 'No target', main: true, run: () => this.reply({ type: 'boardTargets', chosen: [] }) },
      ].filter(Boolean),
      marks: { hit, players },
      lines: [],
      tap: (id) => {
        const t = ref.get(id)
        if (!t) return false
        sfx.play('tap')
        send(t)
        return true
      },
      player: (id) => {
        if (!players.has(id)) return false
        send(ref.get(id))
        return true
      },
      zone: () => (away.length ? (openAway(), true) : false),
    })
    if (away.length && !hit.size && !players.size) openAway()
  }

  // ---- choosing cards ------------------------------------------------------
  on_chooseCards(i) {
    const { view, me, prints } = this.ctx
    const index = indexView(view)
    const here = i.cards.every((c) => {
      const at = index.get(c.id)
      return at && (at.zone === 'battlefield' || (at.zone === 'hand' && at.owner === me))
    })
    let title = this.heading(i, 'Choose cards')
    let text = this.body(i, title)
    if (title === 'Discard') {
      title = `Discard ${plural(i.max, 'card')}`
      if (!text && view.step === 'cleanup') text = 'You can keep seven at the end of your turn.'
    }
    text = text.replace(/^Select (?:a|\d+) cards? from your (\w+)$/, 'Choose from your $1.')
    const src = this.source()
    const verb = /discard/i.test(title + text) ? 'Discard' : /sacrifice/i.test(title + text) ? 'Sacrifice' : /exile/i.test(title + text) ? 'Exile' : /return/i.test(title + text) ? 'Return' : /reveal/i.test(title + text) ? 'Reveal' : 'Choose'
    const send = (ids) => this.reply({ type: 'chooseCardsDecision', chosenCardIds: ids })
    if (!here) {
      this.#set({ title, text, keys: [{ label: 'Open the choice', main: true, run: () => open() }] })
      const open = async () => {
        const got = await this.over.pick({ title, text: text || (src && src !== title ? 'For ' + src : ''), list: i.cards, min: i.min, max: i.max, prints, confirm: verb, note: i.presentation?.error, owners: (c) => (new Set(i.cards.map((x) => x.ownerId)).size > 1 ? (c.ownerId === me ? 'Yours' : this.name(c.ownerId)) : '') })
        if (got) send(got)
      }
      open()
      return
    }
    const picked = new Map()
    const ids = new Set(i.cards.map((c) => c.id))
    const draw = () => {
      const n = picked.size
      const range = i.min === i.max ? String(i.max) : i.min ? `${i.min} to ${i.max}` : `up to ${i.max}`
      this.#set({
        title,
        text: i.presentation?.error || text || (src && src !== title ? `For ${src}. Choose ${range}.` : `Choose ${range}.`),
        keys: [
          n && i.max > 1 ? { label: 'Clear', back: true, run: () => (picked.clear(), draw()) } : null,
          { label: n ? (i.max > 1 ? `${verb} ${n}` : verb) : i.min ? `${verb} ${range}` : 'Choose none', main: true, off: n < i.min, run: () => send([...picked.keys()]) },
        ].filter(Boolean),
        marks: { hit: new Set([...ids].filter((id) => !picked.has(id))), picked: new Map([...picked.keys()].map((id, k) => [id, i.max > 1 ? String(k + 1) : ''])), loose: ids },
        tap: (id) => {
          if (!ids.has(id)) return false
          if (picked.has(id)) picked.delete(id)
          else {
            if (i.max === 1) picked.clear()
            if (picked.size >= i.max) return true
            picked.set(id, 1)
          }
          sfx.play('tap')
          draw()
          return true
        },
      })
    }
    draw()
  }
  on_chooseStartingPlayer(i) {
    const { view, me } = this.ctx
    this.#set({
      title: 'Who goes first?',
      keys: i.playerIds.map((id) => ({
        label: id === me ? 'I’ll go first' : (view.players.find((p) => p.id === id)?.name || id) + ' goes first',
        main: id === me,
        run: () => this.reply({ type: 'chooseStartingPlayerDecision', playerId: id }),
      })),
    })
  }
  on_mulligan(i) {
    const { view, me, prints, names } = this.ctx
    const hand = view.zones.find((z) => z.zone === 'hand' && z.ownerId === me)?.cards || []
    const cards = i.handCardIds.map((id) => hand.find((c) => c.id === id)).filter(Boolean)
    const lands = cards.filter((c) => c.types?.includes('Land')).length
    const back = i.mulliganCount
    this.#hand({
      title: 'Your opening hand',
      text: `${plural(lands, 'land')}, ${plural(cards.length - lands, 'other card')}.` + (back ? ` If you keep, put ${back} on the bottom.` : ''),
      cards,
      prints,
      keys: [
        { label: 'Mulligan', run: () => (sfx.play('shuffle'), this.reply({ type: 'mulliganDecision', keep: false })) },
        { label: 'Keep this hand', main: true, run: () => this.reply({ type: 'mulliganDecision', keep: true }) },
      ],
    })
  }
  on_mulliganPutBack(i) {
    const { view, me, prints } = this.ctx
    const hand = view.zones.find((z) => z.zone === 'hand' && z.ownerId === me)?.cards || []
    this.#set({ title: `Put ${plural(i.count, 'card')} on the bottom`, keys: [] })
    this.over.pick({ title: `Put ${plural(i.count, 'card')} on the bottom`, text: 'The rest is your hand.', list: i.handCardIds.map((id) => hand.find((c) => c.id === id)).filter(Boolean), min: i.count, max: i.count, prints: prints[me], confirm: 'Put on the bottom', peek: false }).then((ids) => ids && this.reply({ type: 'mulliganPutBackDecision', cardIds: ids }))
  }
  #hand({ title, text, cards, prints, keys }) {
    this.#set({ title: '', keys: [] })
    const row = el('div.opening', {}, cards.map((c) => {
      const n = el('button.pick', { type: 'button', 'aria-label': c.identity.name, onclick: () => this.over.inspect(c, { prints: prints[c.ownerId], canChangeArt: true }) }, still(c, { prints: prints[c.ownerId] }))
      return n
    }))
    const shut = this.over.dialog('open-hand', el('div', {}, el('h2', {}, title), el('p', {}, text), row, el('div.keys', {}, keys.map((k) => el('button.' + (k.main ? 'main' : 'quiet'), { type: 'button', onclick: () => k.run() }, el('span', {}, k.label))))), { label: title })
    const reply = this.reply
    this.reply = (o) => {
      shut()
      reply(o)
    }
    this.over.closePick = shut
  }

  // ---- everything else -----------------------------------------------------
  on_chooseBoolean(i) {
    let title = this.heading(i, 'Your choice')
    let text = this.body(i, title) || (this.source() && !title.includes(this.source()) ? 'For ' + this.source() + '.' : '')
    let yes = clean(i.confirmLabel) || 'Yes',
      no = clean(i.denyLabel) || 'No'
    const home = title.match(/^(.*): If a commander is in a graveyard or in exile/)
    if (home) {
      title = `Move ${home[1]} to the command zone?`
      text = 'From there you can cast it again for two more mana each time.'
      yes = 'Command zone'
      no = 'Leave it'
    } else if (yes === 'Accept') {
      const verb = title.match(/^(Sacrifice|Pay|Discard|Exile|Return|Reveal|Tap|Untap|Remove|Put|Draw|Copy|Cast|Attach|Create|Destroy)\b/)
      yes = verb ? verb[1] : 'Yes'
      no = verb ? 'Don’t' : 'No'
      if (title.length > 90 && !text) [title, text] = [this.source() || 'Your choice', title]
      else if (!/[?.]$/.test(title)) title += '?'
    }
    this.#set({
      title,
      text,
      keys: [
        { label: no, back: true, run: () => this.reply({ type: 'decision', value: false }) },
        { label: yes, main: true, run: () => this.reply({ type: 'decision', value: true }) },
      ],
      marks: { picked: this.prompt.sourceCard?.id ? new Map([[this.prompt.sourceCard.id, '']]) : null },
    })
  }
  on_chooseFromSelection(i) {
    let title = this.heading(i, 'Choose one').replace(/^Choose an? (Creature|Card|Land|Basic Land)( Type)?$/i, (_, k) => `Choose a ${k.toLowerCase()} type`)
    if (title === 'Choose') title = i.options.length > 1 && i.options.every((o) => /\.$/.test(clean(o.label))) ? 'Which applies first?' : 'Choose one'
    const text = this.body(i, title)
    const kinds = i.options.length > 30 ? this.ctx.kinds?.() : null
    const kind = (k) => kinds?.get(String(i.options[k].label).toLowerCase()) || 0
    const order = i.options.map((_, k) => k)
    if (i.options.length > 14) order.sort((a, b) => kind(b) - kind(a) || String(i.options[a].label).localeCompare(i.options[b].label))
    const counts = i.options.map(() => 0)
    const weight = (k) => i.options[k].weight ?? 1
    const total = () => counts.reduce((s, n, k) => s + n * weight(k), 0)
    const single = i.maxTotal === 1 && i.minTotal === 1
    const send = () => {
      shut()
      this.reply({ type: 'selectionDecision', chosenIndices: counts.flatMap((n, k) => Array(n).fill(k)) })
    }
    const rows = el('div.options')
    const ok = el('button.main', { type: 'button', onclick: send }, el('span'))
    const src = this.prompt.sourceCard
    const draw = () => {
      rows.replaceChildren(
        ...order.map((k) => [i.options[k], k]).map(([o, k]) =>
          el(
            'button.option' + (counts[k] ? '.picked' : ''),
            {
              type: 'button',
              data: { q: String(o.label).toLowerCase() },
              'aria-pressed': counts[k] > 0,
              onclick: () => {
                if (single) return (counts[k] = 1), send()
                if (counts[k] && !o.canRepeat) counts[k] = 0
                else if (total() + weight(k) <= i.maxTotal) counts[k]++
                else if (i.maxTotal === 1) counts.fill(0), (counts[k] = 1)
                else if (o.canRepeat) counts[k] = 0
                draw()
              },
            },
            weight(k) > 1 && el('small', {}, weight(k) + ' points'),
            el('span', {}, symbols(clean(o.label))),
            kind(k) ? el('small', {}, kind(k) + ' in your deck') : null,
            counts[k] > 1 && el('b', {}, '×' + counts[k]),
          ),
        ),
      )
      ok.hidden = single
      ok.disabled = total() < i.minTotal
      ok.firstChild.textContent = total() ? 'Choose' : i.minTotal ? 'Choose' : 'Choose none'
      filter()
    }
    const search = i.options.length > 14 && el('input', { type: 'search', placeholder: 'Type to find', 'aria-label': 'Find an option', oninput: () => filter() })
    const filter = () => search && [...rows.children].forEach((n) => (n.hidden = !n.dataset.q.includes(search.value.trim().toLowerCase())))
    draw()
    this.#set({ title, text, keys: [] })
    const shut = this.over.dialog('chooser', el('div.choose-in', {}, src?.identity?.name && el('div.source', {}, still(src, { prints: this.ctx.prints[src.ownerId] })), el('div', {}, el('h2', {}, symbols(title)), text && el('p', {}, symbols(text)), i.maxTotal > 1 && el('p.note', {}, i.minTotal === i.maxTotal ? `Choose ${i.maxTotal}.` : i.minTotal ? `Choose ${i.minTotal} to ${i.maxTotal}.` : `Choose up to ${i.maxTotal}.`), search, rows, ok)), { label: title, peek: true })
    this.over.closePick = shut
    search?.focus?.()
  }
  on_chooseNumber(i) {
    const lo = i.min ?? 0,
      hi = i.max ?? Math.max(20, lo)
    let n = /X/.test(i.presentation?.title || '') || hi > 20 ? hi : lo
    const title = this.heading(i, 'Choose a number')
    const draw = () =>
      this.#set({
        title,
        text: this.body(i, title) || (this.source() !== title ? this.source() : ''),
        extra: el(
          'div.stepper.wide',
          {},
          el('button.round', { type: 'button', 'aria-label': 'Less', disabled: n <= lo, onclick: () => (n--, draw()) }, '−'),
          el('input', { type: 'number', inputMode: 'numeric', min: lo, max: hi, value: n, 'aria-label': title, onchange: (e) => ((n = Math.max(lo, Math.min(hi, Math.round(+e.target.value) || lo))), draw()) }),
          el('button.round', { type: 'button', 'aria-label': 'More', disabled: n >= hi, onclick: () => (n++, draw()) }, '+'),
          hi - lo > 2 && el('button.quiet', { type: 'button', onclick: () => ((n = n === hi ? lo : hi), draw()) }, n === hi ? `Least ${lo}` : `Most ${hi}`),
        ),
        keys: [{ label: `Choose ${n}`, main: true, run: () => this.reply({ type: 'numberDecision', chosenNumber: n }) }],
      })
    draw()
  }
  on_chooseColor(i) {
    const got = {}
    const total = () => Object.values(got).reduce((s, n) => s + n, 0)
    const send = () => this.reply({ type: 'colorDecision', chosenColors: { ...got } })
    const title = this.heading(i, i.amount > 1 ? `Choose ${i.amount} colors` : 'Choose a color')
    const draw = () =>
      this.#set({
        title,
        text: i.amount > 1 ? `${total()} of ${i.amount}` : this.source() !== title ? this.source() : '',
        extra: el(
          'div.colors',
          {},
          i.validColors.map((c) =>
            el(
              'button.color' + (got[c] ? '.picked' : ''),
              {
                type: 'button',
                onclick: () => {
                  if (i.amount === 1) return (got[c] = 1), send()
                  if (!i.repeatAllowed && got[c]) delete got[c]
                  else if (total() < i.amount) got[c] = (got[c] || 0) + 1
                  else if (got[c]) delete got[c]
                  draw()
                },
              },
              pip(c),
              got[c] > 1 && el('b', {}, String(got[c])),
            ),
          ),
        ),
        keys: i.amount > 1 ? [{ label: 'Choose', main: true, off: total() !== i.amount, run: send }] : [],
      })
    draw()
  }
  on_scry(i) {
    const { prints } = this.ctx
    const names = { libraryTop: 'Top of library', libraryBottom: 'Bottom of library', graveyard: 'Graveyard', exile: 'Exile', hand: 'Hand' }
    const piles = i.zones.map((_, k) => (k ? [] : i.cards.map((c) => c.id)))
    const by = new Map(i.cards.map((c) => [c.id, c]))
    const lanes = el('div.lanes')
    const title = i.zones.includes('graveyard') ? `Surveil ${i.cards.length}` : `Scry ${i.cards.length}`
    const heading = clean(i.presentation?.title) || title
    const draw = () =>
      lanes.replaceChildren(
        ...i.zones.map((z, k) =>
          el(
            'section.lane',
            {},
            el('h3', {}, names[z] || z, piles[k].length > 1 && z === 'libraryTop' && el('small', {}, 'first card is drawn first')),
            el(
              'div.row',
              {},
              piles[k].map((id, at) =>
                el(
                  'div.moved',
                  {},
                  still(by.get(id), { prints: prints[by.get(id).ownerId] }),
                  el(
                    'div.shifts',
                    {},
                    at > 0 && el('button.round', { type: 'button', 'aria-label': 'Earlier', onclick: () => (piles[k].splice(at - 1, 0, piles[k].splice(at, 1)[0]), draw()) }, '‹'),
                    i.zones.map((to, t) => t !== k && el('button.quiet', { type: 'button', onclick: () => (piles[k].splice(at, 1), piles[t].push(id), sfx.play('tap'), draw()) }, { libraryTop: 'Top', libraryBottom: 'Bottom', graveyard: 'Graveyard', exile: 'Exile', hand: 'Hand' }[to] || to)),
                    at < piles[k].length - 1 && el('button.round', { type: 'button', 'aria-label': 'Later', onclick: () => (piles[k].splice(at + 1, 0, piles[k].splice(at, 1)[0]), draw()) }, '›'),
                  ),
                ),
              ),
              !piles[k].length && el('p.nothing', {}, 'Nothing here'),
            ),
          ),
        ),
      )
    draw()
    this.#set({ title: heading, keys: [] })
    const shut = this.over.dialog('picker', el('div.pick-in', {}, el('header', {}, el('h2', {}, heading), el('p', {}, this.source() ? 'For ' + this.source() + '.' : '')), lanes, el('footer', {}, el('button.main', { type: 'button', onclick: () => (shut(), this.reply({ type: 'scryDecision', zoneCardIds: piles })) }, el('span', {}, 'Done')))), { label: heading, peek: true })
    this.over.closePick = shut
  }
  on_reorder(i) {
    const { prints } = this.ctx
    const items = i.items.slice()
    const rows = el('div.order')
    const triggers = /trigger/i.test(i.presentation?.title || '')
    const title = triggers ? 'These happen together' : this.heading(i, 'Put these in order')
    const draw = () =>
      rows.replaceChildren(
        ...items.map((x, at) =>
          el(
            'div.order-row',
            {},
            el('b', {}, String(at + 1)),
            x.card && still(x.card, { prints: prints[x.card.ownerId] }),
            el('p', {}, symbols(clean(x.oracle) || x.card?.identity?.name || '')),
            el('span.shifts', {}, el('button.round', { type: 'button', 'aria-label': 'Move up', disabled: !at, onclick: () => (items.splice(at - 1, 0, items.splice(at, 1)[0]), draw()) }, '↑'), el('button.round', { type: 'button', 'aria-label': 'Move down', disabled: at === items.length - 1, onclick: () => (items.splice(at + 1, 0, items.splice(at, 1)[0]), draw()) }, '↓')),
          ),
        ),
      )
    draw()
    this.#set({ title, keys: [] })
    const shut = this.over.dialog('chooser', el('div.pick-in', {}, el('header', {}, el('h2', {}, title), el('p', {}, triggers ? 'The first one resolves first.' : 'The first one ends up on top.')), rows, el('footer', {}, el('button.main', { type: 'button', onclick: () => (shut(), this.reply({ type: 'reorderDecision', orderedIds: items.map((x) => x.id) })) }, el('span', {}, 'Use this order')))), { label: title, peek: true })
    this.over.closePick = shut
  }
  on_revealCards(i) {
    const { prints } = this.ctx
    const title = clean(i.presentation?.title) || 'Revealed'
    this.#set({ title, keys: [] })
    const done = () => (shut(), this.reply({ type: 'revealCardsAcknowledged' }))
    const shut = this.over.dialog('picker', el('div.pick-in', {}, el('header', {}, el('h2', {}, title), el('p', {}, ownerOf(i) ? (ownerOf(i) === this.ctx.me ? 'Your cards' : `${whose(this.name(ownerOf(i)))} cards`) : '')), el('div.grid.few', {}, i.cards.map((c) => el('button.pick', { type: 'button', 'aria-label': c.identity?.name, onclick: () => this.over.inspect(c, { prints: prints[c.ownerId] }) }, still(c, { prints: prints[c.ownerId] })))), el('footer', {}, el('button.main', { type: 'button', onclick: done }, el('span', {}, 'OK')))), { label: title, dismiss: done })
    this.over.closePick = shut
  }
  on_diceRolled(i) {
    const me = this.ctx.shared ? '' : this.ctx.me
    sfx.play('dice')
    const dice = i.rolls.map((r) => ({ r, face: el('b', {}, '?') }))
    const win = i.rolls.find((r) => r.highlighted)
    const say = el('p', {}, ' ')
    this.#set({ title: clean(i.presentation?.title) || 'Rolling', keys: [] })
    const shut = this.over.dialog('dice', el('div', {}, el('h2', {}, /first player/i.test(i.presentation?.title || '') ? 'High roll goes first' : clean(i.presentation?.title)), el('div.rolls', {}, dice.map(({ r, face }) => el('div.roll' + (r.highlighted ? '.won' : ''), {}, el('span.die', {}, face), el('small', {}, r.playerId === me ? 'You' : r.label || '')))), say), { label: 'Dice', dismiss: () => finish() })
    let n = 0
    const spin = setInterval(() => {
      for (const { r, face } of dice) face.textContent = n > 9 ? r.finalResults.join(', ') : 1 + Math.floor(Math.random() * i.sides)
      if (n++ > 9) {
        clearInterval(spin)
        if (win && /first player/i.test(i.presentation?.title || '')) say.textContent = win.playerId === me ? 'You go first.' : `${win.label} goes first.`
        shut.el?.classList.add('settled')
      }
    }, 70)
    let over = false
    const finish = () => {
      if (over) return
      over = true
      clearInterval(spin)
      clearTimeout(timer)
      shut()
      this.reply({ type: 'diceRolledAcknowledged' })
    }
    const timer = setTimeout(finish, 2300)
    this.over.closePick = finish
  }
}
