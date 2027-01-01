// Draws the table and turns touches into choices. Every card is one element
// that lives for as long as the card does and glides from place to place, so a
// drawn card really leaves the library and a dead creature really goes to the
// graveyard.
import { el, icon, num, whose } from './text.js'
import { plan, fan, arrange, pileUp, RATIO } from './layout.js'
import { createCard, paint, lookUp } from './face.js'
import { onCards, want as fetchCards, wantTokens, find, key as nameKey, status } from './cards.js'

export const zoneNames = { library: 'Library', graveyard: 'Graveyard', exile: 'Exile', command: 'Command zone', hand: 'Hand', battlefield: 'Battlefield' }

/** Every card the viewer can see, by id. */
export function indexView(view) {
  const map = new Map()
  for (const z of view?.zones || [])
    z.cards.forEach((card, at) => {
      if (card.id) map.set(card.id, { card, zone: z.zone, owner: z.ownerId, at })
    })
  return map
}
export const zoneOf = (view, owner, zone) => view?.zones.find((z) => z.ownerId === owner && z.zone === zone)

export class Table {
  constructor(root, hooks) {
    this.root = root
    this.hooks = hooks
    this.views = new Map()
    this.places = new Map()
    this.order = []
    this.lift = -1
    this.marks = {}
    this.lines = []
    this.prints = {}
    this.asked = new Set()
    this.cloth = el('div.cloths')
    this.beam = el('div.beam')
    this.piles = el('div.piles')
    this.layer = el('div.cards')
    this.tallies = el('div.tallies')
    this.arrows = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    this.arrows.setAttribute('class', 'arrows')
    this.arrows.setAttribute('aria-hidden', 'true')
    this.strips = el('div.strips')
    this.phase = el('div.phase')
    this.float = el('div.float')
    root.replaceChildren(this.cloth, this.beam, this.phase, this.piles, this.strips, this.layer, this.tallies, this.arrows, this.float)
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(root)
    this.off = onCards(() => this.repaint())
    this.#gestures()
  }
  destroy() {
    this.off()
    this.observer.disconnect()
    this.root.replaceChildren()
  }
  resize() {
    if (!this.view) return
    this.layer.classList.add('still')
    this.draw()
    requestAnimationFrame(() => requestAnimationFrame(() => this.layer.classList.remove('still')))
  }
  seatAt(me) {
    if (this.me === me) return
    this.me = me
    this.order = []
    this.views.forEach((v) => v.node.remove())
    this.views.clear()
    this.strips.replaceChildren()
    this.stripViews = null
  }
  get others() {
    // Turn order from the viewer's left, the way people sit.
    const ids = this.view.players.map((p) => p.id)
    const at = ids.indexOf(this.me)
    return [...ids.slice(at + 1), ...ids.slice(0, at)]
  }
  update(view, { jump = false } = {}) {
    const before = this.index
    this.view = view
    this.index = indexView(view)
    this.before = jump ? undefined : before
    const active = view.activePlayerId
    if (this.followed !== active && active !== this.me && this.others.length > 1) this.focus = active
    this.followed = active
    const hit = view.combatAssignments?.length || [...this.index.values()].find((c) => c.card.isAttacking && c.owner !== this.me)
    if (hit?.owner) this.focus = hit.owner
    if (jump) this.layer.classList.add('still')
    this.draw()
    if (jump) requestAnimationFrame(() => requestAnimationFrame(() => this.layer.classList.remove('still')))
  }
  look(id) {
    this.focus = id
    this.draw()
  }
  repaint() {
    if (this.view) this.draw()
  }

  // ---- drawing -----------------------------------------------------------
  draw() {
    const { width: w, height: h } = this.root.getBoundingClientRect()
    if (!w || !h || !this.view) return
    const view = this.view,
      me = this.me,
      others = this.others
    if (!others.includes(this.focus)) this.focus = others[0]
    const lay = (this.lay = plan({ w, h, me, others, focus: this.focus }))
    this.root.dataset.form = lay.form
    this.root.dataset.seats = others.length + 1
    const want = new Map()
    const hidden = new Set(lay.hidden)
    const comfy = { wide: 78, tall: 54, short: 44 }[lay.form]
    const max = { wide: 168, tall: 92, short: 84 }[lay.form]
    this.cardWidth = {}
    for (const p of view.players) {
      const mine = p.id === me
      const cards = zoneOf(view, p.id, 'battlefield')?.cards || []
      const { places, w: cw } = arrange(lay.field[p.id], cards, { max, comfy, loose: this.marks.loose })
      this.cardWidth[p.id] = cw
      places.forEach(({ card, ...at }, i) => {
        // Attackers step toward the player they are attacking.
        const forward = card.isAttacking || this.marks.attackers?.has(card.id) ? cw * 0.2 * (lay.field[p.id].up ? 1 : -1) : 0
        want.set(card.id, {
          ...at,
          y: at.y + forward,
          z: 10 + at.z + i,
          card,
          zone: 'battlefield',
          owner: p.id,
          hide: hidden.has(p.id),
          down: card.isFaceDown && !card.identity?.name,
        })
      })
      const slots = lay.slots[p.id]
      for (const zone of ['graveyard', 'exile', 'command']) {
        const list = zoneOf(view, p.id, zone)?.cards || []
        const s = slots[zone]
        const show = zone === 'command' ? list.slice(0, 2) : list.slice(-2)
        show.forEach((card, i) => {
          const nudge = zone === 'command' ? i * s.w * 0.34 : 0
          want.set(card.id, {
            x: s.x + nudge,
            y: s.y + nudge * 0.2,
            w: s.w,
            r: 0,
            z: 5 + i,
            card,
            zone,
            owner: p.id,
            small: s.small,
            down: card.visibility === 'hidden' || (card.isFaceDown && !card.identity?.name),
            hide: hidden.has(p.id),
          })
        })
      }
      const top = zoneOf(view, p.id, 'library')?.cards[0]
      if (top)
        want.set(top.id, {
          x: slots.library.x,
          y: slots.library.y,
          w: slots.library.w,
          r: 0,
          z: 6,
          card: top,
          zone: 'library',
          owner: p.id,
          small: slots.library.small,
          hide: hidden.has(p.id),
        })
    }
    // My hand, in the order I arranged it.
    const hand = zoneOf(view, me, 'hand')?.cards || []
    const ids = new Set(hand.map((c) => c.id))
    this.order = this.order.filter((id) => ids.has(id))
    for (const c of hand) if (!this.order.includes(c.id)) this.order.push(c.id)
    const held = this.order.map((id) => hand.find((c) => c.id === id))
    if (this.lift >= held.length) this.lift = -1
    fan(lay.hand, held.length, this.lift).forEach((at, i) =>
      want.set(held[i].id, { ...at, z: 200 + i, card: held[i], zone: 'hand', owner: me, lifted: i === this.lift }),
    )
    // Spells and abilities waiting to resolve.
    const seen = this.index
    const spots = pileUp(lay.stack, view.stack.length)
    view.stack.forEach((item, i) => {
      const source = seen.get(item.sourceId)
      const spell = !source
      const key = spell && !want.has(item.sourceId) ? item.sourceId : 'stack:' + item.id
      const known = source?.card || this.views.get(item.sourceId)?.card
      const card =
        known && known.identity?.name === item.identity.name ? known : { id: item.sourceId, identity: item.identity, types: [], text: item.text, color: '' }
      want.set(key, {
        ...spots[i],
        z: 400 + i,
        card: { ...card, tapped: false, counters: {}, damage: 0, isAttacking: false },
        zone: 'stack',
        owner: item.controllerId,
        ability: spell && !/^stack:/.test(key) ? null : { text: item.text },
        item,
      })
    })
    this.root.classList.toggle('stacked', view.stack.length > 0)
    this.#place(want)
    this.#lookFor(want)
    this.#cloths()
    this.#strips()
    this.#phase()
    this.#pileLabels()
    this.applyMarks()
    this.drawLines()
  }
  /** Pictures for cards nobody mentioned before, such as a friend's deck. */
  #lookFor(want) {
    const list = []
    for (const { card, down } of want.values()) {
      const name = card.identity?.name
      if (!name || down || card.identity.isToken || this.asked.has(name)) continue
      this.asked.add(name)
      const [set, number] = this.prints[card.ownerId]?.get(nameKey(name)) || []
      if (!find(name, set, number)) list.push({ name, set, number })
    }
    if (!list.length) return
    fetchCards(list).then(() => {
      if (status.offline) setTimeout(() => list.forEach((c) => this.asked.delete(c.name)), 45000)
      else wantTokens(list.map((c) => find(c.name, c.set, c.number)))
    })
  }
  anchor(owner, zone) {
    const { lay } = this
    if (zone === 'hand' && owner === this.me) return { x: lay.hand.x + lay.hand.w / 2, y: lay.h + lay.hand.card * 0.5, w: lay.hand.card }
    if (zone === 'hand') {
      const s = lay.strip[owner] || lay.strip[this.focus] || { x: lay.w / 2, y: 0, w: 0, h: 0 }
      return { x: s.x + s.w * 0.55, y: s.y + s.h / 2, w: 26 }
    }
    const s = lay.slots[owner]?.[zone]
    return s ? { x: s.x, y: s.y, w: s.w } : { x: lay.w / 2, y: lay.h / 2, w: 60 }
  }
  #place(want) {
    const turn = this.view.activePlayerId
    // Cards that left what the viewer can see.
    for (const [key, v] of this.views) {
      if (want.has(key) || v.leaving) continue
      v.leaving = true
      const now = this.index.get(key)
      const was = this.places.get(key)
      const owner = now?.owner || v.card?.ownerId || was?.owner
      let to = null
      if (now) to = this.anchor(now.owner, now.zone)
      else if (was?.zone === 'hand') to = this.anchor(owner, 'library')
      else if (owner && this.#grew(owner, 'hand')) to = this.anchor(owner, 'hand')
      else if (owner && this.#grew(owner, 'library')) to = this.anchor(owner, 'library')
      if (to && was) this.#set(v, { ...was, ...to, r: 0, z: was.zone === 'battlefield' ? 380 : was.z })
      v.node.classList.add(to ? 'gone' : 'fade')
      setTimeout(() => v.node.remove(), 420)
      this.views.delete(key)
    }
    let drawn = 0
    for (const [key, p] of want) {
      let v = this.views.get(key)
      const mine = p.owner === this.me
      if (!v) {
        v = createCard(key)
        this.views.set(key, v)
        this.layer.append(v.node)
        // Where did it come from?
        let from = null
        const prior = this.before?.get(p.card.id)
        if (this.before && !p.hide) {
          if (key.startsWith('stack:')) from = this.places.get(p.card.id)
          else if (prior) from = this.anchor(prior.owner, prior.zone)
          else if (p.zone === 'hand') from = this.anchor(this.me, 'library')
          else if (p.zone === 'stack' || (p.zone === 'battlefield' && !p.card.identity?.isToken)) from = this.anchor(p.card.ownerId || p.owner, 'hand')
          else if (p.zone === 'graveyard' || p.zone === 'exile') from = this.anchor(p.owner, 'library')
        }
        if (from) {
          v.node.classList.add('still')
          this.#set(v, { ...p, ...from, r: 0, z: p.z })
          const flip = p.zone === 'hand' || (!prior && p.zone !== 'stack')
          if (flip) v.node.classList.add('down', 'flip')
          v.node.offsetWidth
          v.node.classList.remove('still')
          if (p.zone === 'hand') v.node.style.transitionDelay = Math.min(7, drawn++) * 55 + 'ms'
          setTimeout(
            () => {
              v.node.style.transitionDelay = ''
              v.node.classList.remove('flip')
            },
            620 + Math.min(7, drawn) * 55,
          )
          if (flip && !p.down) {
            v.sig = ''
            requestAnimationFrame(() => v.node.classList.remove('down'))
          }
        } else if (this.before && !p.hide) {
          v.node.classList.add('pop')
          setTimeout(() => v.node.classList.remove('pop'), 400)
        }
      }
      const flipping = v.node.classList.contains('flip') && v.node.classList.contains('down')
      paint(v, p.card, {
        prints: this.prints[p.card.ownerId || p.owner],
        down: p.down,
        ability: p.ability,
        mine,
        turnPlayer: turn === this.me,
        small: p.small,
        zone: p.zone,
      })
      if (flipping && !p.down) v.node.classList.add('down')
      this.#set(v, p)
      v.place = p
    }
    this.places = want
  }
  #grew(owner, zone) {
    const now = zoneOf(this.view, owner, zone)?.count
    const then = this.counts?.[owner + zone]
    return then !== undefined && now > then
  }
  #set(v, p) {
    const s = v.node.style
    const w = Math.round(p.w * 10) / 10
    const h = w * RATIO
    let { x, y } = p
    let r = p.r === 90 ? 0 : p.r || 0
    let z = p.z
    if (p.lifted && !this.touching) {
      // The card under the pointer straightens up and grows until it can be read.
      const grow = Math.min(this.lay.h * 0.56, 430) / RATIO
      s.setProperty('--w', grow + 'px')
      s.width = grow + 'px'
      s.height = grow * RATIO + 'px'
      x = Math.max(grow / 2 + 6, Math.min(this.lay.w - grow / 2 - 6, x))
      y = this.lay.h - (grow * RATIO) / 2 - 8
      s.transform = `translate3d(${x - grow / 2}px, ${y - (grow * RATIO) / 2}px, 0)`
      s.zIndex = 600
      return
    }
    s.setProperty('--w', w + 'px')
    s.width = w + 'px'
    s.height = h + 'px'
    s.zIndex = z
    s.transform = `translate3d(${(x - w / 2).toFixed(1)}px, ${(y - h / 2).toFixed(1)}px, 0) rotate(${r.toFixed(2)}deg)`
    const c = v.node.classList
    c.toggle('tapped', p.r === 90)
    c.toggle('hide', !!p.hide)
    c.toggle('small', !!p.small)
    c.toggle('rider', !!p.rider)
    v.node.dataset.zone = p.zone
  }
  #cloths() {
    const { lay, view } = this
    const kids = new Map([...this.cloth.children].map((n) => [n.dataset.id, n]))
    view.players.forEach((p, i) => {
      let n = kids.get(p.id)
      if (!n) this.cloth.append((n = el('div.cloth', { data: { id: p.id, tone: p.id === this.me ? 'me' : String(i % 4) } })))
      n.dataset.tone = p.id === this.me ? 'me' : String(i % 4)
      kids.delete(p.id)
      const m = lay.mats[p.id]
      n.style.cssText = `transform:translate(${m.x}px,${m.y}px);width:${m.w}px;height:${m.h}px`
      n.classList.toggle('hide', lay.hidden.includes(p.id))
      n.classList.toggle('active', view.activePlayerId === p.id)
      n.classList.toggle('out', p.status !== 'playing')
    })
    kids.forEach((n) => n.remove())
    const lit = lay.mats[view.activePlayerId]
    if (lit) this.beam.style.cssText = `transform:translate(${lit.x + lit.w / 2}px,${lit.y + lit.h / 2}px);--bw:${lit.w}px;--bh:${lit.h}px`
  }
  #strips() {
    const { lay, view } = this
    this.stripViews ||= new Map()
    for (const p of view.players) {
      let s = this.stripViews.get(p.id)
      if (!s) {
        const mine = p.id === this.me
        s = {
          node: el('button.strip' + (mine ? '.mine' : ''), { type: 'button', data: { id: p.id } }),
          life: el('b.life'),
          name: el('span.name'),
          hand: el('span.held', { title: 'Cards in hand' }),
          badges: el('span.badges'),
          pool: el('span.pool'),
          note: el('span.note'),
        }
        s.node.append(el('span.dial', {}, s.life), el('span.who', {}, s.name, el('span.sub', {}, s.hand, s.badges, s.note)), s.pool)
        this.strips.append(s.node)
        this.stripViews.set(p.id, s)
      }
      const at = lay.strip[p.id]
      s.node.hidden = !at
      if (at) s.node.style.cssText = `transform:translate(${at.x}px,${at.y}px);width:${at.w}px;height:${at.h}px`
      s.node.classList.toggle('stand', !!at?.stand)
      s.node.classList.toggle('tab', !!at?.tab)
      s.node.classList.toggle('focused', p.id === this.focus)
      s.node.classList.toggle('active', view.activePlayerId === p.id)
      s.node.classList.toggle('priority', view.priorityPlayerId === p.id)
      s.node.classList.toggle('out', p.status !== 'playing')
      if (s.shown !== p.life) {
        if (s.shown !== undefined && this.before) this.#ripple(at || lay.strip[this.focus], p.life - s.shown, at?.stand && lay.form === 'wide' ? 82 : 44)
        s.shown = p.life
        s.life.textContent = num(p.life)
        s.life.classList.toggle('low', p.life <= 10 && p.life > 5)
        s.life.classList.toggle('critical', p.life <= 5)
      }
      s.name.textContent = p.name
      const held = zoneOf(view, p.id, 'hand')?.count || 0
      s.hand.replaceChildren(icon('hand', 15), String(held))
      const badges = []
      const worst = Math.max(0, ...Object.values(p.commanderDamage || {}))
      if (worst) badges.push(el('span.badge' + (worst >= 15 ? '.hot' : ''), { title: 'Most damage from one commander' }, icon('crown', 13), worst + '/21'))
      if (p.counters?.poison) badges.push(el('span.badge.poison', { title: 'Poison' }, p.counters.poison + ' poison'))
      for (const k of ['energy', 'experience', 'radiation', 'ticket']) if (p.counters?.[k]) badges.push(el('span.badge', { title: k }, p.counters[k] + ' ' + k))
      if (view.monarchId === p.id) badges.push(el('span.badge', { title: 'The monarch draws a card at end of turn' }, 'Monarch'))
      if (view.initiativeHolderId === p.id) badges.push(el('span.badge', { title: 'Has the initiative' }, 'Initiative'))
      if (p.speed) badges.push(el('span.badge', { title: 'Speed' }, 'Speed ' + p.speed))
      if (p.ringLevel) badges.push(el('span.badge', { title: 'The Ring has tempted this player' }, 'Ring ' + p.ringLevel))
      s.badges.replaceChildren(...badges)
      s.note.textContent = p.status === 'conceded' ? 'Conceded' : p.status === 'lost' ? 'Out' : this.notes?.[p.id] || ''
      const pool = Object.entries(p.manaPool || {}).filter(([, n]) => n)
      const text = JSON.stringify(pool)
      if (s.mana !== text) {
        s.mana = text
        s.pool.replaceChildren(...pool.map(([c, n]) => el('span', { title: 'Mana waiting to be spent' }, this.hooks.pip(c), n > 1 ? String(n) : '')))
      }
    }
  }
  /** Floats the change beside the life total, never over it. */
  #ripple(at, change, dial) {
    if (!at || !change || this.root.closest('.effects-off')) return
    const n = el('b.delta' + (change < 0 ? '.minus' : '.plus'), {}, (change > 0 ? '+' : '−') + Math.abs(change))
    n.style.left = at.x + dial + 34 + 'px'
    n.style.top = at.y + at.h / 2 + 'px'
    this.float.append(n)
    setTimeout(() => n.remove(), 1500)
  }
  #phase() {
    const { lay, view } = this
    const at = lay.phase
    this.phase.style.cssText = `transform:translate(${at.x}px,${at.y}px);width:${at.w}px;height:${at.h}px`
    const steps = [
      ['Upkeep', ['untap', 'upkeep']],
      ['Draw', ['draw']],
      ['Main', ['main1']],
      ['Combat', ['combatBegin', 'combatDeclareAttackers', 'combatDeclareBlockers', 'combatFirstStrikeDamage', 'combatDamage', 'combatEnd']],
      ['Main 2', ['main2']],
      ['End', ['endOfTurn', 'cleanup']],
    ]
    const who = view.players.find((p) => p.id === view.activePlayerId)
    const key = view.turn + view.step + view.activePlayerId
    if (this.phaseKey === key) return
    this.phaseKey = key
    this.phase.replaceChildren(
      el('span.whose', {}, who?.id === this.me ? 'Your turn' : whose(who?.name) + ' turn'),
      el('span.turn-no', {}, 'Turn ' + view.turn),
      el(
        'ol',
        {},
        steps.map(([name, list]) => el('li' + (list.includes(view.step) ? '.now' : ''), {}, name)),
      ),
    )
  }
  #pileLabels() {
    const { lay, view } = this
    const kids = []
    const counts = []
    this.counts = {}
    for (const p of view.players) {
      for (const zone of ['library', 'graveyard', 'exile', 'command', 'hand']) {
        const z = zoneOf(view, p.id, zone)
        this.counts[p.id + zone] = z?.count || 0
        const s = lay.slots[p.id]?.[zone]
        if (!s || lay.hidden.includes(p.id)) continue
        const n = z?.count || 0
        if (zone === 'command' && !n && !s.room) continue
        if (zone === 'exile' && !n && s.small) continue
        const w = s.w,
          h = s.w * RATIO
        kids.push(
          el(
            'button.slot.' + zone + (s.small ? '.small' : '') + (n ? '' : '.empty'),
            {
              type: 'button',
              style: `left:${s.x - w / 2}px;top:${s.y - h / 2}px;width:${w}px;height:${h}px;--w:${w}px`,
              data: { owner: p.id, zone },
              'aria-label': `${p.id === this.me ? 'Your' : whose(p.name)} ${zoneNames[zone].toLowerCase()}, ${n} card${n === 1 ? '' : 's'}`,
              title: zoneNames[zone],
            },
            zone === 'library' && n
              ? el('i.deck')
              : !n && icon({ graveyard: 'grave', exile: 'exile', command: 'crown', library: 'library' }[zone], Math.min(26, w * 0.5)),
          ),
        )
        if (zone !== 'command' && n)
          counts.push(el('span.count' + (s.small ? '.small' : ''), { style: `left:${s.x + w / 2}px;top:${s.y + h / 2}px` }, String(n)))
      }
    }
    this.piles.replaceChildren(...kids)
    this.tallies.replaceChildren(...counts)
  }

  // ---- what can be touched ------------------------------------------------
  /** marks: { can:Set, hit:Set, picked:Map, players:Set, pickedPlayers:Set, attackers:Map } */
  setMarks(marks) {
    const moved = marks.attackers || this.marks.attackers
    this.marks = marks
    if (moved && this.view) this.draw()
    else this.applyMarks()
  }
  applyMarks() {
    const { can, hit, picked, players, pickedPlayers, attackers, zones } = this.marks
    for (const [key, v] of this.views) {
      const id = v.card?.id || key
      const own = !key.startsWith('stack:')
      const c = v.node.classList
      c.toggle('can', own && !!can?.has(id))
      c.toggle('hit', !!hit?.has(own ? id : 'spell:' + key.slice(6)) || (v.place?.zone === 'stack' && !!hit?.has(id)))
      c.toggle('picked', own && !!picked?.has(id))
      c.toggle('attacking', own && (!!attackers?.has(id) || !!v.card?.isAttacking))
      const tag = own && picked?.get?.(id)
      if (tag) v.node.dataset.tag = tag
      else delete v.node.dataset.tag
      const live = c.contains('can') || c.contains('hit') || c.contains('picked')
      v.node.tabIndex = live ? 0 : -1
      if (live) v.node.setAttribute('role', 'button')
      else v.node.removeAttribute('role')
    }
    this.layer.classList.toggle('choosing', !!hit?.size)
    for (const [id, s] of this.stripViews || []) {
      s.node.classList.toggle('hit', !!players?.has(id))
      s.node.classList.toggle('picked', !!pickedPlayers?.has(id))
    }
    for (const n of this.piles.children) n.classList.toggle('can', !!zones?.has(n.dataset.owner + n.dataset.zone))
  }
  /** lines: [{ from, to, kind }] where an end is a card id or a player id */
  setLines(lines) {
    this.lines = lines
    this.drawLines()
  }
  #end(id) {
    if (/^player-\d$/.test(id)) {
      const s = this.lay.strip[id] || this.lay.strip[this.focus]
      return s && { x: s.x + 28, y: s.y + s.h / 2, r: 24 }
    }
    const p = this.places.get(id) || this.places.get('stack:' + id)
    return p && !p.hide ? { x: p.x, y: p.y, r: p.w * 0.42 } : null
  }
  /** An attack on a player stops at the edge of their mat, clear of the life total. */
  #front(from, id) {
    const { lay } = this
    const a = this.places.get(from)
    const m = lay.mats[id]
    if (!a || a.hide) return null
    if (lay.hidden.includes(id)) return this.#end(id)
    const inside = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
    const y = a.y > m.y + m.h ? m.y + m.h - 8 : a.y < m.y ? m.y + 8 : m.y + m.h * 0.5
    return { x: inside(a.x, m.x + 36, m.x + m.w - 36), y, r: 0 }
  }
  /** The game is over: put the pointing away. */
  rest() {
    this.resting = true
    this.drawLines()
  }
  drawLines() {
    if (!this.lay || !this.view) return
    const { view } = this
    const lines = this.resting ? [] : this.lines.slice()
    for (const item of view.stack) {
      const from = this.places.has('stack:' + item.id) ? 'stack:' + item.id : item.sourceId
      for (const t of item.targets || []) lines.push({ from, to: t.id, kind: 'target' })
    }
    for (const b of view.combatAssignments || []) lines.push({ from: b.blockerId, to: b.attackerId, kind: 'block' })
    const attackers = [...this.index.values()].filter((c) => c.card.isAttacking && c.card.attackTargetId)
    const blocked = new Set((view.combatAssignments || []).map((b) => b.attackerId))
    for (const { card } of attackers) if (!blocked.has(card.id)) lines.push({ from: card.id, to: card.attackTargetId, kind: 'attack' })
    const parts = []
    for (const { from, to, kind } of this.resting ? [] : lines) {
      const player = /^player-\d$/.test(to)
      // Keep the attack path visible even in a two-player match.
      const a = this.#end(from),
        b = kind === 'attack' && player ? this.#front(from, to) : this.#end(to)
      if (!a || !b || from === to) continue
      const dx = b.x - a.x,
        dy = b.y - a.y,
        d = Math.hypot(dx, dy) || 1
      if (d < a.r + b.r * 0.6) continue
      const sx = a.x + (dx / d) * a.r * 0.6,
        sy = a.y + (dy / d) * a.r * 0.6
      const ex = b.x - (dx / d) * b.r * 0.72,
        ey = b.y - (dy / d) * b.r * 0.72
      const bend = Math.min(70, d * 0.16) * (dx >= 0 ? 1 : -1)
      const cx = (sx + ex) / 2 + (-dy / d) * -bend,
        cy = (sy + ey) / 2 + (dx / d) * -bend
      const t = Math.atan2(ey - cy, ex - cx)
      const tip = (turn, len) => `${(ex + Math.cos(t + turn) * len).toFixed(1)} ${(ey + Math.sin(t + turn) * len).toFixed(1)}`
      parts.push(
        `<g class="line ${kind}"><path class="shade" d="M${sx} ${sy}Q${cx} ${cy} ${ex} ${ey}"/><path d="M${sx} ${sy}Q${cx} ${cy} ${ex} ${ey}"/><path class="tip" d="M${ex + Math.cos(t) * 5} ${ey + Math.sin(t) * 5}L${tip(2.6, 15)}L${tip(-2.6, 15)}Z"/></g>`,
      )
    }
    const html = parts.join('')
    if (this.lineText !== html) {
      this.lineText = html
      this.arrows.innerHTML = html
    }
  }

  // ---- touch, mouse and keyboard -------------------------------------------
  #at(e) {
    const node = e.target.closest?.('.card')
    if (!node || !this.layer.contains(node)) return null
    const v = this.views.get(node.dataset.id)
    return v?.place ? { key: node.dataset.id, id: v.card.id, view: v, place: v.place, node } : null
  }
  #handIndex(x) {
    const n = this.order.length
    if (!n) return -1
    const flat = fan(this.lay.hand, n)
    let best = 0
    flat.forEach((p, i) => {
      // Each card owns the strip you can see of it: its left edge onward.
      if (x >= p.x - p.w / 2) best = i
    })
    return best
  }
  setLift(i) {
    if (this.lift === i) return
    this.lift = i
    this.draw()
  }
  #gestures() {
    const { root } = this
    let press = null
    const end = () => {
      clearTimeout(press?.timer)
      press = null
      this.drag = null
    }
    const point = (e) => {
      const r = root.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    root.addEventListener('contextmenu', (e) => {
      const hit = this.#at(e)
      if (!hit) return
      e.preventDefault()
      if (e.pointerType !== 'touch') this.hooks.inspect?.(hit)
    })
    root.addEventListener('pointerdown', (e) => {
      if (e.button) return
      const hit = this.#at(e)
      if (!hit) return
      const { x, y } = point(e)
      press = { ...hit, x, y, touch: e.pointerType !== 'mouse', pid: e.pointerId, at: performance.now() }
      if (press.touch) {
        this.touching = true
        press.timer = setTimeout(() => {
          if (!press || press.dragging) return
          press.held = true
          this.hooks.inspect?.(hit)
        }, 420)
      }
    })
    root.addEventListener('pointermove', (e) => {
      const { x, y } = point(e)
      if (!press) {
        if (e.pointerType === 'mouse') this.#hover(e, x, y)
        return
      }
      if (press.pid !== e.pointerId || press.held) return
      const dx = x - press.x,
        dy = y - press.y
      if (press.place.zone !== 'hand') {
        if (Math.hypot(dx, dy) > 12) {
          clearTimeout(press.timer)
          press.moved = true
        }
        return
      }
      if (!press.dragging && !press.scrub && Math.hypot(dx, dy) > 8) {
        clearTimeout(press.timer)
        if (press.touch && Math.abs(dx) > Math.abs(dy) * 1.1) press.scrub = true
        else if (!press.touch || dy < -6) {
          press.dragging = true
          this.setLift(-1)
          press.node.setPointerCapture?.(e.pointerId)
          press.node.classList.add('dragged')
          this.hooks.hoverEnd?.()
        } else press.moved = true
      }
      if (press.scrub) {
        const i = this.#handIndex(x)
        if (i !== press.index) {
          press.index = i
          const id = this.order[i]
          this.hooks.peek?.(this.views.get(id), id)
        }
        if (dy < -46) {
          // Pulled up out of the fan: now it is being played.
          const id = this.order[press.index ?? this.#handIndex(press.x)]
          const v = this.views.get(id)
          this.hooks.peek?.(null)
          press = { ...press, scrub: false, dragging: true, id, key: id, view: v, place: v.place, node: v.node }
          v.node.classList.add('dragged')
        }
      }
      if (press.dragging) {
        e.preventDefault()
        const w = Math.max(this.cardWidth[this.me] * 1.12, press.place.w)
        const tilt = Math.max(-9, Math.min(9, (x - (press.lastX ?? x)) * 0.8))
        press.lastX = x
        const s = press.node.style
        s.setProperty('--w', w + 'px')
        s.width = w + 'px'
        s.height = w * RATIO + 'px'
        s.zIndex = 900
        s.transform = `translate3d(${x - w / 2}px, ${y - w * RATIO * (press.touch ? 0.86 : 0.5)}px, 0) rotate(${tilt}deg)`
        press.out = y < this.lay.hand.y - 6
        press.node.classList.toggle('ready', press.out && !!this.marks.can?.has(press.id))
        this.hooks.dragOver?.(press.out ? press.id : null)
      }
    })
    const up = (e) => {
      if (!press || press.pid !== e.pointerId) return
      const p = press
      end()
      const { x, y } = point(e)
      if (p.touch) setTimeout(() => (this.touching = false), 60)
      this.hooks.peek?.(null)
      if (p.held) return this.hooks.inspectEnd?.()
      if (p.dragging) {
        p.node.classList.remove('dragged', 'ready')
        this.hooks.dragOver?.(null)
        if (p.out) this.hooks.drop?.(p.id, this.#under(x, y, p.node))
        else {
          // Let go inside the hand: this is where the player wants to keep it.
          const to = this.#handIndex(x)
          this.order = this.order.filter((id) => id !== p.id)
          this.order.splice(to, 0, p.id)
        }
        this.draw()
        return
      }
      if (p.scrub) {
        const id = this.order[p.index ?? -1]
        if (id) this.hooks.tap?.(id, this.places.get(id), { touch: true, scrubbed: true })
        return
      }
      if (!p.moved) this.hooks.tap?.(p.key.startsWith('stack:') ? p.key : p.id, p.place, { touch: p.touch })
    }
    root.addEventListener('pointerup', up)
    root.addEventListener('pointercancel', (e) => {
      if (!press || press.pid !== e.pointerId) return
      const p = press
      end()
      this.touching = false
      p.node?.classList.remove('dragged', 'ready')
      this.hooks.peek?.(null)
      if (p.held) this.hooks.inspectEnd?.()
      this.draw()
    })
    root.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse' || press) return
      this.setLift(-1)
      this.hooks.hoverEnd?.()
      this.over = null
    })
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      const hit = this.#at(e)
      if (!hit) return
      e.preventDefault()
      e.stopPropagation()
      this.hooks.tap?.(hit.id, hit.place, {})
    })
    this.strips.addEventListener('click', (e) => {
      const s = e.target.closest('.strip')
      if (s) this.hooks.player?.(s.dataset.id)
    })
    this.piles.addEventListener('click', (e) => {
      const s = e.target.closest('.slot')
      if (s) this.hooks.zone?.(s.dataset.owner, s.dataset.zone)
    })
  }
  #hover(e, x, y) {
    const { hand } = this.lay || {}
    const hit = this.#at(e)
    if (hand && hit?.place.zone === 'hand') {
      this.setLift(this.order.indexOf(hit.id))
      this.hooks.hoverEnd?.()
      this.over = null
      return
    }
    if (this.lift >= 0 && !(hand && y > hand.y + 4 && x > hand.x && x < hand.x + hand.w && hit?.place.zone === 'hand')) this.setLift(-1)
    const key = hit && !hit.place.down ? hit.key : null
    if (this.over === key) return
    this.over = key
    if (key) this.hooks.hover?.(hit)
    else this.hooks.hoverEnd?.()
  }
  #under(x, y, skip) {
    for (const [id, p] of this.places) {
      const v = this.views.get(id)
      if (!v || v.node === skip || p.zone !== 'battlefield' || p.hide) continue
      const h = p.w * RATIO
      if (Math.abs(x - p.x) < p.w / 2 && Math.abs(y - p.y) < h / 2) return { card: id }
    }
    for (const [id, s] of Object.entries(this.lay.strip)) if (s && x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h) return { player: id }
    return {}
  }
}
