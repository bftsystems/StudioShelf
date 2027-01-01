// Things that lie over the table: a closer look at a card, a list to choose
// from, small menus and short notices.
import { el, btn, icon, iconBtn, symbols, rules, costText, plural } from './text.js'
import { createCard, paint, lookUp, counterName } from './face.js'
import * as cards from './cards.js'
import { fold } from './names.js'
import { RATIO } from './layout.js'

const watched = new Set()
cards.onCards(() => {
  for (const s of watched) {
    if (!s.view.node.isConnected && s.seen) watched.delete(s)
    else {
      if (s.view.node.isConnected) s.seen = true
      s.view.sig = ''
      paint(s.view, s.card, s.opts)
    }
  }
})
/** A card that sits in a list or dialog instead of on the table. */
export function still(card, opts = {}) {
  return watchCard(card, opts).view.node
}
function watchCard(card, opts) {
  const view = createCard(card.id || '')
  view.node.classList.add('still-life')
  const record = { view, card: { ...card, tapped: false }, opts, seen: false }
  paint(view, record.card, opts)
  watched.add(record)
  return record
}
/** Makes a table-style card out of a plain name, for lists before a game starts. */
export const named = (name, rec = cards.find(name)) => {
  const f = cards.faceOf(rec, name)
  const [kinds = '', subs = ''] = (f?.type || '').split(' — ')
  return { id: '', identity: { name }, types: kinds.split(' ').filter((t) => /^(?:Artifact|Creature|Land|Enchantment|Instant|Sorcery|Planeswalker|Battle|Kindred)$/.test(t)), supertypes: kinds.split(' ').filter((t) => /^(?:Legendary|Basic|Snow|World)$/.test(t)), subtypes: subs.split(' ').filter(Boolean), manaCost: f?.cost || '', color: rec?.colors || '', text: f?.text || '' }
}

export class Over {
  constructor(root) {
    this.root = root
    this.preview = el('div.preview', { hidden: true })
    this.toasts = el('div.toasts', { role: 'status', 'aria-live': 'polite' })
    root.append(this.preview, this.toasts)
    this.open = []
    this.onKey = (e) => {
      if (e.key === 'Tab' && this.open.length) return this.#stay(e)
      if (e.key !== 'Escape') return
      if (this.menuNode) this.closeMenu()
      else if (this.open.length && this.open.at(-1).dismiss) this.open.at(-1).dismiss()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    addEventListener('keydown', this.onKey, true)
  }
  /** Tab goes round inside the open dialog instead of wandering off under it. */
  #stay(e) {
    const { wrap } = this.open.at(-1)
    const stops = [...wrap.querySelectorAll('button, input, textarea, select, a[href], summary')].filter((n) => !n.disabled && n.offsetParent)
    if (!stops.length) return
    const at = stops.indexOf(document.activeElement)
    const edge = e.shiftKey ? at <= 0 : at === stops.length - 1 || at < 0
    if (!edge) return
    e.preventDefault()
    stops.at(e.shiftKey ? -1 : 0).focus()
  }
  destroy() {
    removeEventListener('keydown', this.onKey, true)
    this.hoverEnd()
    this.closeAll()
  }
  toast(text, ms = 3600) {
    const n = el('div.toast', {}, text)
    this.toasts.append(n)
    while (this.toasts.children.length > 3) this.toasts.firstChild.remove()
    setTimeout(() => n.remove(), ms)
  }

  // ---- hover preview -------------------------------------------------------
  hover(card, { prints, x, w, dock }) {
    this.preview.classList.toggle('docked', !!dock)
    this.preview.style.cssText = dock
      ? `left:${dock.x}px;top:${dock.y}px;width:${dock.w}px;height:${dock.h}px;--w:${Math.min(dock.w - 8, Math.max(0, dock.h - 8) / RATIO)}px`
      : ''
    // Only one hover card is live at a time. Release the previous image
    // subscription even when the pointer moves faster than artwork loads.
    watched.delete(this.hoverRecord)
    this.hoverRecord = watchCard(card, { prints })
    this.preview.replaceChildren(this.hoverRecord.view.node)
    const facts = this.#facts(card, { brief: true })
    if (facts) this.preview.append(facts)
    if (dock && dock.h > dock.w * 1.4 + 54) {
      const description = card.text || lookUp(card, prints).face?.text
      this.preview.append(el('div.preview-caption', {}, el('b', {}, card.identity.name), description && el('p', {}, symbols(description))))
    }
    this.preview.hidden = false
    this.preview.classList.toggle('left', !dock && x > w / 2)
  }
  hoverEnd() {
    watched.delete(this.hoverRecord)
    this.hoverRecord = null
    this.preview.hidden = true
  }
  #facts(card, { brief = false } = {}) {
    const bits = []
    const c = Object.entries(card.counters || {})
    if (c.length) bits.push(el('span', {}, c.map(([k, n]) => plural(n, counterName(k) + ' counter')).join(', ')))
    if (card.power != null && card.basePower != null && (+card.power !== card.basePower || +card.toughness !== card.baseToughness)) bits.push(el('span', {}, `Now ${card.power}/${card.toughness}, printed ${card.basePower}/${card.baseToughness}`))
    if (card.damage) bits.push(el('span', {}, plural(card.damage, 'damage', 'damage') + ' this turn'))
    if (card.classLevel) bits.push(el('span', {}, 'Level ' + card.classLevel))
    const given = (card.keywords || []).filter((k) => /^[A-Z][a-z]+(?: [a-z]+)?$/.test(k) && !fold(card.text || '').includes(fold(k)))
    if (given.length) bits.push(el('span', {}, 'Has ' + [...new Set(given)].join(', ').toLowerCase()))
    if (brief) return bits.length ? el('div.facts', {}, bits) : null
    return bits
  }

  // ---- dialogs -------------------------------------------------------------
  /** Opens a dialog. `dismiss` runs when the player taps outside or presses Escape. */
  dialog(kind, body, { dismiss, label = '', peek = false } = {}) {
    const box = el('div.box.' + kind, { role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabIndex: -1 }, body)
    const wrap = el('div.over.' + kind.split('.')[0] + '-over', { onclick: (e) => e.target === wrap && dismiss?.() }, box)
    if (peek) {
      const b = btn('See the table', () => {
        const away = wrap.classList.toggle('away')
        b.lastChild.textContent = away ? 'Back to the choice' : 'See the table'
      }, { kind: 'peek' })
      wrap.append(b)
    }
    this.root.append(wrap)
    const entry = { wrap, dismiss, back: document.activeElement }
    this.open.push(entry)
    box.focus({ preventScroll: true })
    return () => {
      wrap.remove()
      this.open = this.open.filter((x) => x !== entry)
      if (entry.back?.isConnected) entry.back.focus?.({ preventScroll: true })
    }
  }
  closeAll() {
    this.closeMenu()
    this.hoverEnd()
    for (const o of this.open.splice(0)) o.wrap.remove()
    this.closeLook = null
  }

  /** A close look at one card, with what can be done with it. */
  inspect(card, { prints, actions = [], canChangeArt = false, onClose, hold = false } = {}) {
    this.closeLook?.()
    const { rec } = lookUp(card, prints)
    let done = false
    const close = () => {
      if (done) return
      done = true
      shut()
      this.closeLook = null
      onClose?.()
    }
    const picture = el('div.big', {}, still(card, { prints }))
    const other = rec?.two && rec.faces.length > 1 ? rec.faces.find((f) => fold(f.name) !== fold(card.identity?.name)) : null
    if (other?.img) picture.append(still({ ...named(other.name, rec), identity: { name: other.name } }, { prints }))
    const buttons = actions.map((a, n) =>
      el(
        'button.' + (n ? 'quiet' : 'main'),
        {
          type: 'button',
          onclick: () => {
            close()
            a.run()
          },
        },
        el('span', {}, symbols(a.label)),
      ),
    )
    const wordsBox = el('details.words', {}, el('summary', {}, 'Rules text'), el('div', {}, rules(card.text || cards.faceOf(rec, card.identity?.name)?.text || 'No text.')))
    if (rec) {
      const more = el('div.rulings')
      wordsBox.append(more)
      wordsBox.addEventListener(
        'toggle',
        async () => {
          if (!wordsBox.open || more.dataset.asked) return
          more.dataset.asked = 1
          try {
            const list = await cards.rulings(rec)
            if (list.length) more.replaceChildren(el('h4', {}, 'Rulings'), ...list.slice(-12).map((r) => el('div', {}, rules(r.text))))
          } catch {
            /* The wording above is enough without them. */
          }
        },
      )
    }
    const tools = el(
      'div.tools',
      {},
      canChangeArt && rec && btn('Change art', () => this.artPicker(card.identity.name, rec, close), {}, 'swap'),
      rec?.page && el('a.quiet', { href: rec.page, target: '_blank', rel: 'noopener noreferrer' }, icon('link'), el('span', {}, 'Scryfall')),
    )
    const body = el('div.look-in', {}, picture, el('div.look-side', {}, el('div.facts', {}, this.#facts(card)), buttons.length ? el('div.acts', {}, buttons) : null, hold ? null : wordsBox, hold ? null : tools), hold ? null : iconBtn('close', 'Close', close))
    const shut = this.dialog('look', body, { dismiss: close, label: card.identity?.name || 'Card' })
    this.closeLook = close
    return close
  }
  async artPicker(name, rec, after) {
    const grid = el('div.grid', {}, el('p', {}, 'Looking up every printing…'))
    const shut = this.dialog('picker', el('div.pick-in', {}, el('header', {}, el('h2', {}, 'Choose your ' + name)), grid, el('footer', {}, btn('Use the newest', () => (cards.chooseArt(name, null), shut())), btn('Cancel', () => shut()))), { dismiss: () => shut(), label: 'Choose a printing' })
    try {
      const list = await cards.printings(rec)
      grid.replaceChildren(
        ...list.map((p) =>
          el(
            'button.pick',
            {
              type: 'button',
              title: `${p.setName} (${p.date.slice(0, 4)}), art by ${p.faces[0].artist}`,
              onclick: () => {
                cards.chooseArt(name, p)
                shut()
                after?.()
              },
            },
            el('img', { src: cards.faceOf(p, name).img.normal, alt: p.setName, loading: 'lazy', crossOrigin: 'anonymous', referrerPolicy: 'no-referrer' }),
            el('small', {}, p.setName),
          ),
        ),
      )
    } catch (e) {
      grid.replaceChildren(el('p', {}, e.message || 'Could not load the printings.'))
    }
  }

  // ---- menus ---------------------------------------------------------------
  menu(at, items, onClose) {
    this.closeMenu()
    const node = el(
      'div.menu',
      { role: 'menu' },
      items.map((a) =>
        el(
          'button',
          {
            type: 'button',
            role: 'menuitem',
            onclick: () => {
              this.closeMenu(true)
              a.run()
            },
          },
          symbols(a.label),
        ),
      ),
    )
    this.root.append(node)
    const r = this.root.getBoundingClientRect(),
      m = node.getBoundingClientRect()
    node.style.left = Math.max(8, Math.min(r.width - m.width - 8, at.x - m.width / 2)) + 'px'
    node.style.top = Math.max(8, Math.min(r.height - m.height - 8, at.y - m.height - 14 < 8 ? at.y + 14 : at.y - m.height - 14)) + 'px'
    this.menuNode = node
    this.menuClosed = onClose
    const away = (e) => {
      if (node.contains(e.target)) return
      removeEventListener('pointerdown', away, true)
      this.closeMenu()
    }
    this.menuAway = away
    setTimeout(() => this.menuNode === node && addEventListener('pointerdown', away, true))
    node.querySelector('button')?.focus({ preventScroll: true })
  }
  closeMenu(chosen = false) {
    if (!this.menuNode) return
    removeEventListener('pointerdown', this.menuAway, true)
    this.menuNode.remove()
    this.menuNode = null
    if (!chosen) this.menuClosed?.()
    this.menuClosed = null
  }

  // ---- choosing from a list ------------------------------------------------
  /**
   * list: cards to show. Resolves with the chosen ids, or null when cancelled.
   */
  pick({ title, text, list, min, max, prints, confirm = 'Choose', cancel, note, peek = true, owners }) {
    const copies = new Map()
    if (max === 1) {
      const same = (c) => [c.identity?.name, c.ownerId, c.tapped, JSON.stringify(c.counters || {}), c.attachedTo, c.power].join('|')
      for (const c of list) copies.set(same(c), [...(copies.get(same(c)) || []), c])
      list = [...copies.values()].map((g) => (g.length > 1 ? { ...g[0], many: g.length } : g[0]))
    }
    return new Promise((resolve) => {
      const chosen = []
      const count = el('span.tally')
      const ok = btn(confirm, () => finish(chosen.slice()), { kind: 'main' })
      const grid = el('div.grid' + (list.length <= 5 ? '.few' : ''))
      const nodes = new Map()
      const sync = () => {
        for (const [id, n] of nodes) {
          const at = chosen.indexOf(id)
          n.classList.toggle('picked', at >= 0)
          n.setAttribute('aria-pressed', at >= 0)
          n.dataset.tag = at >= 0 && max > 1 ? at + 1 : ''
        }
        count.textContent = max > 1 ? (min === max ? `${chosen.length} of ${max}` : `${chosen.length} chosen, up to ${max}`) : ''
        ok.disabled = chosen.length < min || chosen.length > max
        if (!min && max) ok.lastChild.textContent = chosen.length ? confirm : 'Choose none'
      }
      for (const c of list) {
        const n = el(
          'button.pick',
          {
            type: 'button',
            'aria-label': c.identity?.name || 'Card',
            onclick: () => {
              const at = chosen.indexOf(c.id)
              if (at >= 0) chosen.splice(at, 1)
              else {
                if (max === 1) chosen.length = 0
                if (chosen.length >= max) return
                chosen.push(c.id)
              }
              sync()
            },
            ondblclick: () => max === 1 && finish([c.id]),
          },
          still(c, { prints: prints?.[c.ownerId] || prints }),
          (owners || c.many) && el('small', {}, [c.many && `${c.many} copies`, owners?.(c)].filter(Boolean).join(', ')),
        )
        this.#hold(n, c, prints)
        nodes.set(c.id, n)
        grid.append(n)
      }
      const search =
        list.length > 11 &&
        el('input', {
          type: 'search',
          placeholder: 'Find a card',
          'aria-label': 'Find a card',
          oninput: (e) => {
            const q = fold(e.target.value)
            for (const c of list) nodes.get(c.id).hidden = q && !fold([c.identity?.name, ...(c.types || []), ...(c.subtypes || []), c.text].join(' ')).includes(q)
          },
        })
      const finish = (value) => {
        shut()
        resolve(value)
      }
      const shut = this.dialog(
        'picker',
        el('div.pick-in', {}, el('header', {}, el('h2', {}, symbols(title)), text && el('p', {}, symbols(text)), note && el('p.warn', {}, note), search), grid, el('footer', {}, count, cancel && btn(cancel, () => finish(null)), ok)),
        { label: title, peek },
      )
      this.closePick = () => (shut(), resolve(undefined))
      sync()
    })
  }
  /** Long-press or right-click a card in a list to read it. */
  #hold(node, card, prints) {
    let t = 0
    const show = () => {
      node.dataset.held = 1
      this.inspect(card, { prints: prints?.[card.ownerId] || prints })
    }
    node.addEventListener('contextmenu', (e) => (e.preventDefault(), show()))
    node.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') t = setTimeout(show, 450)
    })
    for (const k of ['pointerup', 'pointercancel', 'pointerleave', 'pointermove']) node.addEventListener(k, (e) => (k !== 'pointermove' || Math.abs(e.movementX) + Math.abs(e.movementY) > 6) && clearTimeout(t))
    node.addEventListener('click', (e) => {
      if (!node.dataset.held) return
      delete node.dataset.held
      e.stopImmediatePropagation()
    }, true)
    node.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || !card.identity?.name) return
      const r = this.root.getBoundingClientRect()
      this.hover(card, { prints: prints?.[card.ownerId] || prints, x: e.clientX - r.left, w: r.width })
    })
    node.addEventListener('pointerleave', () => this.hoverEnd())
  }
  /** Just looking through a pile. */
  browse({ title, list, prints, onCard, can }) {
    const grid = el(
      'div.grid',
      {},
      list.length
        ? list.map((c) => {
            const n = el('button.pick' + (can?.has(c.id) ? '.can' : ''), { type: 'button', 'aria-label': c.identity?.name || 'Face-down card', onclick: () => (can?.has(c.id) ? (shut(), onCard?.(c)) : this.inspect(c, { prints: prints?.[c.ownerId] })) }, still(c, { prints: prints?.[c.ownerId], down: c.visibility === 'hidden' }))
            this.#hold(n, c, prints)
            return n
          })
        : el('p.nothing', {}, 'Nothing here yet.'),
    )
    const shut = this.dialog('picker', el('div.pick-in', {}, el('header', {}, el('h2', {}, title), el('p', {}, plural(list.length, 'card'))), grid, el('footer', {}, btn('Close', () => shut(), { kind: 'main' }))), { dismiss: () => shut(), label: title })
    return shut
  }
}
