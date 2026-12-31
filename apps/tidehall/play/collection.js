import { el, btn } from './text.js'
import { key } from './cards.js'
import { allNames } from './compat.js'

export function missingFrom(deck, owned) {
  const rows = new Map()
  for (const name of allNames(deck)) {
    const id = key(name)
    const r = rows.get(id) || { name, have: owned[id] || 0, need: 0 }
    r.need++
    rows.set(id, r)
  }
  return [...rows.values()].filter((r) => r.have < r.need)
}
export function importCounts(text, db) {
  if (text.length > 4000000) throw Error('Choose a smaller file.')
  const next = Object.create(null)
  for (const [name, n] of Object.entries(JSON.parse(text))) {
    const r = db.get(key(name))
    if (!r || !Number.isInteger(n) || n < 0 || n > 9999) throw Error('Check the collection file. No quantities were changed.')
    if (n) next[r.k] = n
  }
  return next
}
export function collectionTools(owned, d, db, update, redraw, over) {
  const summary = el('p', { role: 'status' })
  const refresh = () => {
    const missing = missingFrom(d, owned)
    summary.textContent =
      Object.keys(owned).length +
      ' different cards · ' +
      Object.values(owned).reduce((a, b) => a + b, 0) +
      ' copies owned · ' +
      missing.reduce((s, r) => s + r.need - r.have, 0) +
      ' needed for this deck'
  }
  const file = el('input', {
    type: 'file',
    accept: '.json,application/json',
    hidden: true,
    onchange: async () => {
      try {
        if (!file.files[0]) return
        const next = importCounts(await file.files[0].text(), db)
        if (!confirm('Replace this browser’s collection with ' + Object.keys(next).length + ' card counts?')) return
        if (update(next)) redraw()
      } catch {
        over.toast('Could not read the collection. Import a Tidehall collection JSON file.')
      } finally {
        file.value = ''
      }
    },
  })
  refresh()
  return {
    refresh,
    node: el(
      'div.collection-tools',
      {},
      summary,
      file,
      el(
        'div.row',
        {},
        btn('Export collection', () => {
          const url = URL.createObjectURL(new Blob([JSON.stringify(owned, null, 2)], { type: 'application/json' }))
          el('a', { href: url, download: 'tidehall-collection.json' }).click()
          setTimeout(() => URL.revokeObjectURL(url), 5000)
        }),
        btn('Import collection', () => file.click()),
      ),
    ),
  }
}
