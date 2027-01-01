import { el, btn } from './text.js'
import { cardRows, downloadCSV } from './csv.js'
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
export function importCounts(text, db, base = {}) {
  if (text.length > 4000000) throw Error('Choose a smaller file.')
  const next = Object.assign(Object.create(null), base)
  const add = (name, n) => {
    const r = db.get(key(name))
    if (!r) throw Error('Unknown card · ' + name.slice(0, 80) + '. No quantities were changed.')
    const count = (next[r.k] || 0) + n
    if (!Number.isInteger(n) || n < 0 || count > 9999) throw Error('Check the quantity for ' + r.name + '. No quantities were changed.')
    if (count) next[r.k] = count
  }
  if (text.trimStart().startsWith('{')) {
    const data = JSON.parse(text.trim())
    for (const [name, n] of Object.entries(data)) add(name, n)
  } else {
    for (const { name, n } of cardRows(text)) add(name, n)
  }
  return next
}
export function collectionTools(owned, d, db, update, redraw, over) {
  const summary = el('p', { role: 'status' })
  let csv
  const refresh = () => {
    if (csv) csv.disabled = !Object.keys(owned).length
    const missing = missingFrom(d, owned)
    summary.textContent =
      Object.keys(owned).length +
      ' different cards · ' +
      Object.values(owned).reduce((a, b) => a + b, 0) +
      ' copies owned · ' +
      missing.reduce((s, r) => s + r.need - r.have, 0) +
      ' needed for this deck'
  }
  const merge = el('input', { type: 'checkbox' })
  const file = el('input', {
    type: 'file',
    accept: '.json,.csv,application/json,text/csv',
    hidden: true,
    onchange: async () => {
      try {
        if (!file.files[0]) return
        if (file.files[0].size > 4e6) throw Error('Choose a file under 4 MB.')
        const add = merge.checked
        const next = importCounts(await file.files[0].text(), db, add ? owned : {})
        if (
          !confirm(
            (add ? 'Add quantities to your existing collection?' : 'Replace this browser’s collection?') +
              ' The result will contain ' +
              Object.keys(next).length +
              ' different cards.',
          )
        )
          return
        if (update(next)) redraw()
      } catch (e) {
        over.toast(e instanceof SyntaxError ? 'Invalid collection JSON.' : e.message, 7000)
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
        (csv = btn(
          'Export CSV',
          () =>
            downloadCSV(
              Object.entries(owned).map(([k, n]) => [n, db.get(k)?.name || k]),
              'tidehall-collection.csv',
            ),
          { disabled: !Object.keys(owned).length },
        )),
        btn('Import collection', () => file.click()),
        el('label', {}, merge, ' Add to existing counts'),
      ),
      el('small', {}, 'Import a Tidehall backup or CSV with Quantity and Name. Printings count together by card name.'),
    ),
  }
}
