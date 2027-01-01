// Keep the standing backlog separate from the rolling release window. The
// catalogue may include non-paper and special-purpose cards, and name aliases.
export function standingIssues(db) {
  return [...db.values()]
    .filter((r) => r.reason && (!r.canonical || r.k === r.canonical))
    .map((r) => ({
      name: r.name,
      reason: r.reason,
      keywords: (r.keywords || '').split(' · ').filter(Boolean),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}
export function keywordCounts(records) {
  const counts = new Map()
  for (const record of records) for (const tag of new Set(record.keywords || [])) counts.set(tag, (counts.get(tag) || 0) + 1)
  return [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).map(([keyword, cards]) => ({ keyword, cards }))
}
export const safeText = (text) =>
  String(text)
    .replace(/[\u0000-\u001f]/g, ' ')
    .replace(/[&<>[\]\\*_|`#]/g, (ch) => '&#' + ch.charCodeAt(0) + ';')
