// A narrow CSV dialect for card lists. Never guess quantities or silently drop bad rows.
import { edition } from './copies.js'
const header = (s) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[ _#-]/g, '')
const names = ['name', 'cardname', 'card']
const amounts = ['quantity', 'count', 'qty', 'amount', 'owned']
export function looksLikeCSV(s) {
  const fields = s
    .split(/[\r\n]/, 1)[0]
    .replaceAll('"', '')
    .split(',')
    .map(header)
  return fields.some((n) => names.includes(n)) && fields.some((n) => amounts.includes(n))
}
function* records(s) {
  let row = [],
    field = '',
    quoted = false,
    closed = false
  for (let i = 0; i <= s.length; ++i) {
    const c = s[i] ?? '\n'
    if (quoted) {
      if (c !== '"') field += c
      else if (s[i + 1] === '"') {
        field += '"'
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (c === ',' || c === '\r' || c === '\n') {
      row.push(field.trim())
      field = ''
      closed = false
      if (row.length > 100) throw Error('Too many CSV columns.')
      if (c !== ',') {
        if (row.some(Boolean)) yield row
        row = []
      }
    } else if (closed) {
      if (!/\s/.test(c)) throw Error('Unexpected text after a quoted CSV field.')
    } else if (c === '"' && !field.trim()) {
      field = ''
      quoted = true
    } else field += c
  }
  if (quoted) throw Error('A quoted CSV field is missing its closing quote.')
}
export function* cardRows(text, deck = false) {
  const rows = records(text.trim())
  const fields = rows.next().value?.map(header) || []
  const at = (...keys) => keys.map((k) => fields.indexOf(k)).find((i) => i >= 0)
  const name = at(...names),
    count = at(...amounts)
  if (name == null || count == null) throw Error('Include Name and Quantity columns in your CSV.')
  const set = at('setcode', 'editioncode', 'edition', 'set')
  const number = at('collectornumber', 'collectorno', 'collector', 'number', 'cardnumber')
  const finish = at('finish', 'foil', 'printing'),
    section = at('board', 'section', 'zone')
  let i = 1
  for (const r of rows) {
    i++
    const fail = (msg) => {
      throw Error('CSV row ' + i + ' · ' + msg)
    }
    if (r.length !== fields.length) fail('Check column count. Quote names containing commas.')
    const n = Number(r[count])
    if (!r[name] || /[\r\n]/.test(r[name]) || !/^\d+$/.test(r[count]) || n < 1 || n > (deck ? 500 : 9999)) fail('Check the name and quantity.')
    let print = null
    if (deck && r[number]) {
      const f = (r[finish] || '').toLowerCase()
      const flag = /^(etched|etched foil|foil etched|e)$/.test(f) ? 'E' : /^(foil|yes|true|1|f)$/.test(f) ? 'F' : ''
      print = edition([r[set], r[number], flag])
      if (!print) fail('Use a set code with the collector number.')
    }
    yield { name: r[name], n, print, board: r[section] || 'Mainboard', line: i }
  }
  if (i === 1) throw Error('The CSV contains no cards.')
}
export function countsCSV(rows) {
  // Unrecognized names may come from a shared deck. Keep spreadsheet imports literal.
  const literal = (name) => (/^\s*[=+@-]/.test(name) ? "'" : '') + name.replaceAll('"', '""')
  return 'Quantity,Name\r\n' + rows.map(([n, name]) => n + ',"' + literal(name) + '"\r\n').join('')
}
export function downloadCSV(rows, filename) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', countsCSV(rows)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.download = filename
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
