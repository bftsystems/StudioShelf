// Works out where everything sits. Pure arithmetic: sizes in, rectangles out,
// so the whole table can be checked without a browser.
export const RATIO = 88 / 63 // a card's height for a width of 1
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

/** Rectangles for every player's cloth, piles, hand, stack and controls. */
export function plan({ w, h, me, others, focus }) {
  const form = w < 700 && h > w ? 'tall' : h < 500 ? 'short' : 'wide'
  const gap = form === 'wide' ? 10 : 6
  const out = { form, w, h, mats: {}, field: {}, strip: {}, slots: {}, hidden: [] }
  const shown = others.includes(focus) ? focus : others[0]
  const single = others.length === 1

  // A cloth with room set aside for the commander on the left and piles on the right.
  const lay = (id, x, y, mw, mh, mine, piles) => {
    out.mats[id] = { x, y, w: mw, h: mh }
    const inset = form === 'wide' ? 10 : 5
    let left = x + inset,
      right = x + mw - inset
    if (piles) {
      const pile = Math.floor(clamp(((mh - inset * 2 - 12) / 3) / RATIO, 34, 84))
      const chief = Math.floor(clamp((mh * 0.5) / RATIO, 46, 118))
      const px = right - pile / 2
      const ph = pile * RATIO
      const free = (mh - inset * 2 - ph * 3) / 2
      const py = (n) => y + inset + ph / 2 + n * (ph + free)
      const order = mine ? ['exile', 'graveyard', 'library'] : ['library', 'graveyard', 'exile']
      out.slots[id] = Object.fromEntries(order.map((z, n) => [z, { x: px, y: py(n), w: pile }]))
      out.slots[id].command = { x: left + chief / 2, y: mine ? y + mh - inset - (chief * RATIO) / 2 : y + inset + (chief * RATIO) / 2, w: chief, room: true }
      left += chief + 14
      right -= pile + 14
    }
    out.field[id] = { x: left, y: y + inset, w: right - left, h: mh - inset * 2, up: !mine }
  }
  // Small piles that live in a player's strip instead of on the cloth.
  const mini = (id, right, y, size, step) => {
    out.slots[id] = Object.fromEntries(['library', 'graveyard', 'exile', 'command'].map((z, n) => [z, { x: right - size / 2 - n * step, y, w: size, small: true }]))
  }

  if (form === 'tall') {
    const strip = 48
    const phase = 26
    const ask = 102
    const peek = clamp(h * 0.145, 84, 128)
    const tabs = single ? 0 : 46
    let y = 4
    if (!single) {
      const tw = (w - gap * (others.length + 1)) / others.length
      others.forEach((id, i) => (out.strip[id] = { x: gap + i * (tw + gap), y, w: tw, h: tabs - 4, tab: true }))
      y += tabs
    }
    const row = { x: gap, y, w: w - gap * 2, h: strip - 6 }
    if (single) out.strip[shown] = row
    else out.detail = { ...row, id: shown }
    for (const id of others) mini(id, w - gap - 4, y + (strip - 6) / 2, 27, 33)
    y += strip
    const bottom = h - ask - peek - strip
    const mats = bottom - y - phase
    const theirs = Math.floor(mats * 0.47)
    lay(shown, gap, y, w - gap * 2, theirs, false, false)
    out.hidden = others.filter((id) => id !== shown)
    for (const id of out.hidden) {
      out.mats[id] = out.mats[shown]
      out.field[id] = out.field[shown]
    }
    out.phase = { x: 0, y: y + theirs, w, h: phase }
    lay(me, gap, y + theirs + phase, w - gap * 2, mats - theirs, true, false)
    out.strip[me] = { x: gap, y: bottom + 3, w: w - gap * 2, h: strip - 6 }
    mini(me, w - gap - 4, bottom + strip / 2, 27, 33)
    const card = Math.min(104, w * 0.235)
    out.hand = { x: gap, y: bottom + strip, w: w - gap * 2, h: peek, card }
    out.ask = { x: 0, y: h - ask, w, h: ask }
    out.stack = { x: w - 122, y: y + 6, w: 116, h: mats * 0.8, card: 104 }
    return out
  }

  if (form === 'short') {
    const side = clamp(w * 0.2, 128, 190)
    const left = clamp(w * 0.17, 104, 150)
    const peek = clamp(h * 0.2, 54, 80)
    const phase = 18
    const mats = h - peek - phase
    const theirs = Math.floor(mats * 0.47)
    const mw = w - side - left
    if (single) out.strip[shown] = { x: 4, y: 4, w: left - 8, h: theirs - 4, stand: true }
    else {
      const th = (theirs - 4) / others.length
      others.forEach((id, i) => (out.strip[id] = { x: 4, y: 4 + i * th, w: left - 8, h: th - 4, tab: true }))
    }
    for (const id of others) mini(id, left - 10, single ? theirs - 24 : -60, 22, 26)
    lay(shown, left, 4, mw, theirs - 4, false, false)
    out.hidden = others.filter((id) => id !== shown)
    for (const id of out.hidden) {
      out.mats[id] = out.mats[shown]
      out.field[id] = out.field[shown]
    }
    out.phase = { x: left, y: theirs, w: mw, h: phase }
    lay(me, left, theirs + phase, mw, mats - theirs - 2, true, false)
    out.strip[me] = { x: 4, y: theirs + phase, w: left - 8, h: h - theirs - phase - 4, stand: true }
    mini(me, left - 10, h - 24, 22, 26)
    out.hand = { x: left, y: h - peek, w: mw, h: peek, card: clamp(h * 0.24, 72, 96) }
    out.stack = { x: w - side + 6, y: 36, w: side - 12, h: h - 160, card: clamp(h * 0.27, 70, 110) }
    out.ask = { x: w - side, y: h - 124, w: side, h: 124 }
    return out
  }

  const side = clamp(w * 0.185, 200, 330)
  const strip = 52
  const phase = 30
  const peek = clamp(h * 0.175, 104, 210)
  const matsW = w - side - gap
  const room = h - strip - phase - peek - gap
  const theirs = Math.floor(room * 0.475)
  const cols = others.length
  const cw = (matsW - gap * cols) / cols
  others.forEach((id, i) => {
    const x = gap + i * (cw + gap)
    out.strip[id] = { x, y: 6, w: cw, h: strip - 10 }
    lay(id, x, strip, cw, theirs, false, single)
    if (!single) mini(id, x + cw - 6, 6 + (strip - 10) / 2, 29, 36)
  })
  out.phase = { x: gap, y: strip + theirs, w: matsW - gap, h: phase }
  lay(me, gap, strip + theirs + phase, matsW - gap, room - theirs, true, true)
  const panel = clamp(matsW * 0.2, 176, 250)
  out.strip[me] = { x: gap, y: h - peek + 4, w: panel, h: peek - 10, stand: true }
  out.hand = { x: gap + panel + 14, y: h - peek, w: matsW - panel - 34, h: peek, card: clamp(peek * 0.92, 104, 172) }
  const ask = clamp(h * 0.34, 210, 320)
  out.ask = { x: w - side + 4, y: h - ask, w: side - 14, h: ask - 10 }
  out.stack = { x: w - side + 4, y: 52, w: side - 14, h: h - ask - 62, card: clamp(side * 0.68, 130, 230) }
  return out
}

/** Cards fanned at the bottom edge. `lift` is the one being looked at. */
export function fan(hand, n, lift = -1) {
  if (!n) return []
  const cw = hand.card
  const step = n > 1 ? Math.min(cw * 0.8, (hand.w - cw) / (n - 1)) : 0
  const start = hand.x + (hand.w - (cw + step * (n - 1))) / 2 + cw / 2
  const mid = (n - 1) / 2
  const turn = Math.min(2.6, 15 / n)
  const top = hand.y + (cw * RATIO) / 2 + 6
  return Array.from({ length: n }, (_, i) => {
    const d = i - mid
    let x = start + i * step
    if (lift >= 0 && i !== lift) x += (Math.sign(i - lift) * cw * 0.42) / (1 + Math.abs(i - lift) * 0.55)
    return { x: clamp(x, hand.x + cw * 0.3, hand.x + hand.w - cw * 0.3), y: top + (d * d * turn * cw) / 900, r: d * turn, w: cw }
  })
}

const isType = (c, t) => c.types?.includes(t)
export const isCreature = (c) => isType(c, 'Creature') || (c.isFaceDown && !isType(c, 'Land'))
const isLand = (c) => isType(c, 'Land') && !isCreature(c)
const counted = (c) => Object.entries(c.counters || {}).map((x) => x.join(':')).join()

/** Things that belong together: a pile of Islands, a creature and its Aura. */
function units(cards, { loose }) {
  const ids = new Set(cards.map((c) => c.id))
  const riders = new Map()
  for (const c of cards)
    if (c.attachedTo && ids.has(c.attachedTo)) riders.set(c.attachedTo, [...(riders.get(c.attachedTo) || []), c])
  // An Aura on an Aura still ends up under the creature.
  const under = (c) => (riders.get(c.id) || []).flatMap((r) => [r, ...under(r)])
  const rows = { front: [], back: [] }
  const piles = new Map()
  for (const c of cards) {
    if (c.attachedTo && ids.has(c.attachedTo)) continue
    const riding = under(c)
    const creature = isCreature(c)
    const row = creature ? 'front' : 'back'
    const alone = riding.length || c.isAttacking || loose?.has(c.id) || (creature && !c.identity?.isToken)
    const key = alone ? '' : [row, c.identity?.name, creature ? c.power + '/' + c.toughness + c.damage + c.summoningSick : '', counted(c), c.isFaceDown, c.phasedOut].join('|')
    if (key && piles.has(key)) {
      piles.get(key).cards.push(c)
      continue
    }
    const u = { cards: [c], riding, land: isLand(c), walker: isType(c, 'Planeswalker') || isType(c, 'Battle') }
    if (key) piles.set(key, u)
    rows[row].push(u)
  }
  const rank = (u) => (u.land ? 0 : u.walker ? 2 : 1)
  rows.back.sort((a, b) => rank(a) - rank(b))
  return rows
}

/**
 * Seats a player's permanents: creatures nearest the middle of the table, lands
 * and everything else behind. Finds the largest card size that fits.
 */
export function arrange(field, cards, { max = 150, min = 30, comfy = 60, loose } = {}) {
  const { front, back } = units(cards, { loose })
  const gap = 0.13
  const step = (u) => (u.cards.length > 6 ? 1.5 / (u.cards.length - 1) : 0.27)
  // Lands reserve room to split into tapped and untapped, so sizes stay put.
  // A single turned card needs its full length, or the next one hides its numbers.
  const lone = (u) => (u.cards.length === 1 && u.cards[0].tapped ? 0.34 : 0)
  const reserve = (u) => 1 + (u.cards.length - 1) * step(u) + (u.cards.length > 1 ? 0.55 : 0.04 + lone(u)) + u.riding.length * 0.27 + gap
  const lines = (list, room) => {
    const rows = []
    let row = null,
      used = 0
    for (const u of list) {
      const n = reserve(u)
      if (!row || used + n > room) {
        row = []
        rows.push(row)
        used = 0
      }
      row.push(u)
      used += n
    }
    return rows
  }
  const top = Math.min(max, ((field.h - 6) / 2 / RATIO) * (front.length && back.length ? 1 : 1.12))
  let best = null
  const attempt = (w, squeeze) => {
    const room = field.w / (w * squeeze)
    const f = lines(front, room),
      b = lines(back, room)
    const n = Math.max(1, f.length) + Math.max(1, b.length)
    if (front.concat(back).every((u) => reserve(u) <= room) && n * w * RATIO + (n - 1) * 4 <= field.h + 1) best = { w, squeeze, f, b, n }
    return best
  }
  const floor = Math.min(comfy, top)
  for (let w = top; w >= floor && !best; w -= 2) attempt(w, 1)
  for (let s = 0.94; s >= 0.6 && !best; s -= 0.06) attempt(floor, s)
  for (let w = floor - 2; w >= min && !best; w -= 2) attempt(w, 0.6)
  if (!best) {
    // Far too many cards for the space: shrink the steps until each row fits.
    const w = min
    const wide = (l) => l.reduce((s, u) => s + reserve(u), 0)
    const squeeze = Math.min(0.6, field.w / (w * Math.max(1, wide(front), wide(back))))
    best = { w, squeeze, f: front.length ? [front] : [], b: back.length ? [back] : [], n: 2 }
  }
  const { w, squeeze, f, b, n } = best
  const ch = w * RATIO
  const spare = Math.max(0, field.h - n * ch - (n - 1) * 4)
  const places = []
  const put = (rows, base) =>
    rows.forEach((row, at) => {
      const actual = (u) => {
        const tapped = u.cards.filter((c) => c.tapped).length
        const split = tapped && tapped < u.cards.length
        return 1 + (u.cards.length - 1) * step(u) + (split ? 0.5 : 0) + lone(u) + u.riding.length * 0.27 + gap
      }
      const total = row.reduce((s, u) => s + actual(u), 0) * squeeze - gap * squeeze
      let x = field.x + (field.w - total * w) / 2
      const y = base(at)
      for (const u of row) {
        const lead = u.riding.length * 0.27
        const calm = u.cards.filter((c) => !c.tapped),
          turned = u.cards.filter((c) => c.tapped)
        u.riding.forEach((c, i) =>
          places.push({ card: c, x: x + (0.5 + i * 0.27) * w * squeeze, y: y - ch * 0.05, w: w * 0.96, r: 0, z: i, rider: true }),
        )
        const seat = (c, i, shift) =>
          places.push({
            card: c,
            x: x + (0.5 + lone(u) / 2 + lead + i * step(u) + shift) * w * squeeze,
            y,
            w,
            r: c.tapped ? 90 : 0,
            z: 20 + i,
            pile: u.cards.length > 1 ? (c === u.cards.at(-1) ? u.cards.length : -1) : 0,
          })
        calm.forEach((c, i) => seat(c, i, 0))
        turned.forEach((c, i) => seat(c, calm.length + i, calm.length ? 0.5 : 0))
        x += actual(u) * w * squeeze
      }
    })
  const near = (i) => (field.up ? field.y + field.h - ch / 2 - i * (ch + 4) : field.y + ch / 2 + i * (ch + 4))
  const far = (i) => (field.up ? field.y + ch / 2 + i * (ch + 4) : field.y + field.h - ch / 2 - i * (ch + 4))
  const ease = spare * 0.18 * (field.up ? -1 : 1)
  put(f, (i) => near(i) + ease)
  put(b, (i) => far(i) - ease)
  return { places, w }
}

/** Newest on top, each a little lower than the one it answers. */
export function pileUp(stack, n) {
  const cw = stack.card
  const ch = cw * RATIO
  const step = n > 1 ? Math.min(ch * 0.2, (stack.h - ch) / (n - 1)) : 0
  const top = stack.y + Math.max(0, (stack.h - ch - step * (n - 1)) / 2)
  return Array.from({ length: n }, (_, i) => ({ x: stack.x + stack.w / 2 + (i - (n - 1) / 2) * Math.min(10, 40 / n), y: top + ch / 2 + i * step, w: cw, r: 0 }))
}
