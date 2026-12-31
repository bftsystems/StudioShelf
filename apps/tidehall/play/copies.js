// A deck may contain different printings of one card, including in the sideboard.
// The original name map remains a fallback for older saves and board art.
export function edition(v) {
  if (!Array.isArray(v)) return null
  const [set, number, finish] = v
  if (typeof set !== 'string' || typeof number !== 'string') return null
  if (!set || !number || !/^[a-z0-9_-]{2,10}$/i.test(set) || !/^[\w.★†/-]{1,12}$/u.test(number)) return null
  return [set.toLowerCase(), number, ...(/^[FER]$/.test(finish) ? [finish] : [])]
}
export function copyAt(d, z, i) {
  const a = d.copies?.[z]
  return a && i < a.length ? edition(a[i]) : edition(d.prints?.[d[z][i]])
}
export function notePrinting(d, z, n, set, number, finish) {
  const e = edition([set || '', String(number ?? ''), finish || ''])
  if (!e && !d.copies?.[z]) return
  d.copies ||= {}
  const a = (d.copies[z] ||= Array(d[z].length).fill(null))
  a.push(...Array(n).fill(e))
}
export function editCopy(d, z, i, name, dest = z) {
  const next = { ...d, copies: { ...d.copies }, prints: { ...d.prints } }
  for (const k of new Set([z, dest])) {
    next[k] = [...(d[k] || [])]
    next.copies[k] = next[k].map((_, j) => copyAt(d, k, j))
  }
  const prev = d[z][i]
  if (i < 0 || i > d[z].length) throw Error('Check the selected card.')
  const source = copyAt(d, z, i)
  if (prev) {
    next[z].splice(i, 1)
    next.copies[z].splice(i, 1)
  }
  if (name) {
    const j = z === dest ? i : next[dest].length
    next[dest].splice(j, 0, name)
    next.copies[dest].splice(j, 0, name === prev ? source : edition(d.prints?.[name]))
  }
  if (prev) {
    delete next.prints[prev]
    for (const k of ['main', 'leaders', 'side']) {
      const j = next[k]?.findIndex((n, index) => n === prev && copyAt(next, k, index))
      if (j >= 0) {
        next.prints[prev] = copyAt(next, k, j).slice(0, 2)
        break
      }
    }
  }
  return next
}
export function printLines(d, zone) {
  const groups = new Map()
  for (const [i, n] of (d[zone] || []).entries()) {
    const p = copyAt(d, zone, i)
    const line = n + (p ? ' (' + p[0].toUpperCase() + ') ' + p[1] + (p[2] ? ' *' + p[2] + '*' : '') : '')
    groups.set(line, (groups.get(line) || 0) + 1)
  }
  return [...groups].map(([name, n]) => n + ' ' + name)
}
export function pricesFor(d) {
  return ['leaders', 'main', 'side'].flatMap((z) =>
    (d[z] || []).map((name, i) => {
      const [set, number, finish] = copyAt(d, z, i) || []
      return { name, set, number, finish }
    }),
  )
}
