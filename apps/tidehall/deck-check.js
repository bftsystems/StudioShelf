// This module only indexes factual metadata. Neither imports nor the reference
// feed can grant effect support. Keep the shipped vocabulary fixed for the tab.
import { zones } from './decks.js'

export const edition = 'Dec 30, 2026'
const key = (v) =>
  v
    .normalize('NFC')
    .trim()
    .replace(/[’‘]/gu, "'")
    .replace(/\s*\/\/\s*/g, ' // ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
const tags = (v) =>
  typeof v === 'string'
    ? v
        .split('·')
        .map((s) => s.trim())
        .filter(Boolean)
    : []
const flag = { L: 'Legal', B: 'Banned', N: 'Not legal', R: 'Restricted' }
const code = (v) => ({ legal: 'L', banned: 'B', not_legal: 'N', restricted: 'R' })[v] || '?'
const text = (v) => (typeof v === 'string' ? v.slice(0, 240) : '')
const colors = (v) =>
  Array.isArray(v)
    ? v
        .filter((s) => /^[WUBRG]$/.test(s))
        .slice(0, 5)
        .join('')
    : ''
function aliases(name) {
  const full = key(name)
  return [full, full.split(' // ')[0]]
}
const complete = (a) => a?.[6] === 'Scryfall' && a.length >= 13
function attributes(f, card) {
  const [type, sub = ''] = text(f.type_line).split(' — ')
  const stats =
    f.power != null && f.toughness != null
      ? f.power + '/' + f.toughness
      : String(f.loyalty ?? f.defense ?? '')
  return [type, text(f.mana_cost), text(stats), colors(f.colors || card.colors), sub]
}
// Project live responses onto the exact field order used by index-cards.py.
// Never retain the API response, card text, artwork or third-party URLs.
function project(c) {
  if (
    c?.object !== 'card' ||
    !text(c.name) ||
    c.name.length > 240 ||
    !Array.isArray(c.keywords) ||
    !c.keywords.every((t) => typeof t === 'string' && t.length <= 96 && !t.includes('·')) ||
    !c.legalities
  )
    return null
  const faces = c.card_faces || [c]
  if (!Array.isArray(faces) || !faces.length || !faces.every((f) => text(f?.type_line))) return null
  const print = [text(c.set).toUpperCase(), text(c.collector_number)].join(' ').trim()
  return [
    ...attributes(faces[0], c),
    print,
    'Scryfall',
    c.keywords.join(' · '),
    Number.isFinite(c.cmc) ? c.cmc : null,
    colors(c.color_identity),
    code(c.legalities.standard) + code(c.legalities.commander),
    text(c.rarity),
    faces.slice(1).map((f) => [text(f.name), ...attributes(f, c)]),
  ]
}

export class CardIndex {
  #base = new Map()
  #online = new Map()
  #vocabulary = new Set()
  #pending = new Map()
  #attempted = new Set()
  #unconfirmed = new Set()
  #tail = Promise.resolve()
  #next = 0
  revision = 0
  available = false
  install(data) {
    const base = new Map(),
      vocabulary = new Set()
    for (const [name, a] of Object.entries(data)) {
      if (!Array.isArray(a) || typeof a[0] !== 'string') throw Error('Invalid reference file.')
      const [full, first] = aliases(name)
      base.set(full, a)
      if (!base.has(first)) base.set(first, a)
      if (complete(a)) for (const tag of tags(a[7])) vocabulary.add(key(tag))
    }
    if (!vocabulary.size) throw Error('Empty reference file.')
    this.#base = base
    this.#vocabulary = vocabulary
    this.available = true
    this.revision++
  }
  get(name) {
    return this.#online.get(key(name)) || this.#base.get(key(name))
  }
  live(name) {
    return this.#online.has(key(name))
  }
  status(name, mode) {
    return flag[this.get(name)?.[10]?.[mode === 'standard' ? 0 : 1]] || ''
  }
  // Deduplicate for lookup, retaining quantities and all sections for review.
  scan(deck, mode) {
    const entries = new Map(),
      labels = new Map()
    for (const z of zones)
      for (const name of deck[z] || []) {
        const k = key(name)
        if (!entries.has(k)) entries.set(k, { name, sections: {}, imports: new Map() })
        const row = entries.get(k)
        row.sections[z] = (row.sections[z] || 0) + 1
        for (const t of tags(deck.facts?.[name]?.[7])) row.imports.set(key(t), t)
      }
    const rows = [...entries.values()]
    for (const row of rows) {
      const { name, sections, imports } = row
      const record = this.get(name),
        base = this.#base.get(key(name))
      row.source = this.live(name) ? 'Live' : complete(record) ? 'Snapshot' : 'Missing'
      row.issues = []
      row.status =
        sections.main || sections.leaders || sections.side ? this.status(name, mode) || 'Unknown' : ''
      if (row.source === 'Missing') row.issues.push('Missing Scryfall record')
      else if (row.status && row.status !== 'Legal') row.issues.push('Format · ' + row.status)
      if (row.source === 'Live' && this.available && !complete(base))
        row.issues.push('New card since snapshot')
      if (row.source !== 'Missing' && this.#unconfirmed.has(key(name)))
        row.issues.push('Live match unavailable')
      const actual = new Map(tags(record?.[7]).map((t) => [key(t), t]))
      const extras = [...imports].filter(([k]) => !actual.has(k)).map(([, t]) => t)
      if (extras.length && complete(record)) row.issues.push('Only in import · ' + extras.join(', '))
      if (complete(base) && this.live(name)) {
        const old = new Set(tags(base[7]).map(key))
        if (old.size !== actual.size || [...actual.keys()].some((k) => !old.has(k)))
          row.issues.push('Keywords changed since snapshot')
      }
      row.labels = []
      const fresh = []
      for (const [k, t] of new Map([...imports, ...actual])) {
        if (!labels.has(k))
          labels.set(k, { tag: t, known: this.available ? this.#vocabulary.has(k) : null, cards: [] })
        const label = labels.get(k)
        label.cards.push(name)
        if (label.known === false) fresh.push(t)
        row.labels.push(t)
      }
      if (fresh.length) row.issues.push('New keyword · ' + fresh.join(', '))
      delete row.imports
    }
    const keywords = [...labels.values()].sort(
      (a, b) => Number(a.known) - Number(b.known) || a.tag.localeCompare(b.tag),
    )
    const missing = rows.filter((c) => c.source === 'Missing').map((c) => c.name)
    const flagged = rows.filter((c) => c.issues.length)
    const fresh = keywords.filter((t) => t.known === false)
    return {
      mode,
      edition,
      available: this.available,
      rows,
      keywords,
      fresh,
      flagged,
      missing,
      review: !!flagged.length || !this.available,
      revision: this.revision,
    }
  }
  async settled() {
    while (this.#pending.size) await this.#tail
  }
  // Serialize requests, coalesce concurrent callers and avoid retrying failures
  // automatically. A manual refresh may recheck an earlier miss.
  async refresh(names, automatic = false) {
    const distinct = new Map(names.map((n) => [key(n), n]))
    const pending = new Set(),
      todo = []
    for (const [k, n] of distinct) {
      if (this.#pending.has(k)) pending.add(this.#pending.get(k))
      else if (!automatic || !this.#attempted.has(k)) todo.push(n)
    }
    if (todo.length) {
      const run = this.#tail
        .then(async () => {
          for (let i = 0; i < todo.length; i += 70) await this.#batch(todo.slice(i, i + 70))
        })
        .finally(() => {
          for (const n of todo) this.#pending.delete(key(n))
        })
      this.#tail = run.catch(() => {})
      for (const n of todo) this.#pending.set(key(n), run)
      pending.add(run)
    }
    await Promise.all(pending)
    return [...distinct.values()].filter((name) => !this.live(name) || this.#unconfirmed.has(key(name)))
  }
  async #batch(names) {
    if (this.#next === Infinity) throw Error('Scryfall paused lookups. Use the saved index for now.')
    const delay = this.#next - Date.now()
    if (delay > 0) await new Promise((r) => setTimeout(r, delay))
    this.#next = Date.now() + 300
    for (const n of names) this.#attempted.add(key(n))
    // Scryfall's collection endpoint expects the first face. Require the full
    // returned name to match if the user specified both sides.
    const fronts = [...new Set(names.map((name) => name.split('//')[0].trim()).filter(Boolean))]
    const response = await fetch('https://api.scryfall.com/cards/collection', {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifiers: fronts.map((name) => ({ name })) }),
      signal: AbortSignal.timeout(18000),
    })
    if ([403, 429].includes(response.status)) {
      this.#next = Infinity
      throw Error('Scryfall paused lookups. Use the saved index for now.')
    }
    if (!response.ok) throw Error('Scryfall lookup failed.')
    const result = await response.json()
    if (result?.object !== 'list' || !Array.isArray(result.data) || result.data.length > names.length)
      throw Error('Unexpected Scryfall reply.')
    const requested = new Set(names.map(key))
    const matched = new Map()
    for (const card of result.data) {
      const record = project(card)
      if (!record) continue
      for (const k of new Set(aliases(card.name))) {
        if (requested.has(k)) matched.set(k, matched.has(k) ? null : record)
      }
    }
    for (const k of requested) {
      const record = matched.get(k)
      if (record) {
        this.#online.set(k, record)
        this.#unconfirmed.delete(k)
      } else this.#unconfirmed.add(k)
    }
    this.revision++
  }
}
