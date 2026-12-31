import { el, btn, iconBtn } from './text.js'
import { checkDeck, reasonFor } from './compat.js'
import { copyAt, editCopy } from './copies.js'
import { named } from './over.js'
import * as cards from './cards.js'

// Compare the multiset, including printings. No extra card can enter a rematch.
export function samePool(a, b) {
  const pool = (d) => ['main', 'side', 'leaders'].flatMap((z) => (d[z] || []).map((name, i) => JSON.stringify([cards.key(name), copyAt(d, z, i)]))).sort()
  return JSON.stringify(pool(a)) === JSON.stringify(pool(b))
}
export function sideboard(over, original, mode, player = '') {
  return new Promise((resolve) => {
    let d = original,
      history = [],
      busy = false,
      closed = false
    const body = el('div.bench-body'),
      note = el('p.bench-note', { role: 'status' }),
      foot = el('div.bench-foot')
    function finish(deck) {
      if (closed) return
      closed = true
      shut()
      resolve(deck)
    }
    const quit = () => finish(null)
    const shut = over.dialog(
      'workbench',
      el(
        'div.bench',
        {},
        el('header', {}, el('h2', {}, player ? player + ' · Sideboard' : 'Sideboard'), iconBtn('close', 'Close sideboard', quit)),
        el('p', {}, 'Move cards between sections. Your saved deck stays unchanged.'),
        body,
        note,
        foot,
      ),
      { label: 'Sideboard', dismiss: quit },
    )
    const move = (zone, i, to) => {
      if (busy) return
      history.push(d)
      d = editCopy(d, zone, i, d[zone][i], to)
      draw()
    }
    function group(zone, to) {
      const rows = new Map()
      for (const [i, n] of d[zone].entries()) {
        const print = copyAt(d, zone, i)
        const label = n + (print ? ' · ' + print.join(' ').toUpperCase() : '')
        const row = rows.get(label) || { i, n, count: 0 }
        row.count++
        rows.set(label, row)
      }
      const title = zone === 'main' ? 'Main deck' : 'Sideboard'
      const label = zone === 'main' ? 'Board out' : 'Board in'
      return el(
        'section.swap-group',
        {},
        el('h3', {}, title + ' · ' + d[zone].length),
        !rows.size && el('p', {}, 'No cards here.'),
        [...rows].map(([name, r]) =>
          el(
            'div.bench-row',
            {},
            btn(r.count + ' × ' + name, () => over.inspect(named(r.n))),
            btn(label, () => move(zone, r.i, to), { 'aria-label': label + ' ' + name }),
          ),
        ),
      )
    }
    async function apply() {
      if (busy) return
      busy = true
      note.textContent = 'Verifying the revised deck…'
      try {
        if (!samePool(original, d)) throw Error('The card pool changed. Reset and try again.')
        const report = await checkDeck(d, mode)
        if (report.ok) finish(d)
        else note.textContent = reasonFor(report).slice(0, 360)
      } catch (e) {
        note.textContent = e.message
      } finally {
        busy = false
      }
    }
    function draw() {
      const p = body.scrollTop
      note.textContent = d.main.length + ' main · ' + d.side.length + ' sideboard'
      body.replaceChildren(el('div.swap-columns', {}, group('side', 'main'), group('main', 'side')))
      body.scrollTop = p
      foot.replaceChildren(
        btn('Cancel', quit),
        btn(
          'Reset',
          () => {
            if (!busy) {
              history = []
              d = original
              draw()
            }
          },
          { disabled: !history.length },
        ),
        btn(
          'Undo',
          () => {
            if (!busy) {
              d = history.pop()
              draw()
            }
          },
          { disabled: !history.length },
        ),
        btn('Confirm deck', apply, { kind: 'main' }),
      )
    }
    draw()
  })
}
