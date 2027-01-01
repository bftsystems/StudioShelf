import { copyAt } from './copies.js'
import { key } from './cards.js'

// Probability of exactly k lands without replacement in a fresh hand.
export function landOdds(size, lands, hand = 7) {
  const choose = (n, k) => {
    if (k < 0 || k > n) return 0
    let value = 1
    for (let i = 1; i <= k; i++) value = (value * (n - i + 1)) / i
    return value
  }
  if (size < hand || lands < 0 || lands > size) return []
  const total = choose(size, hand)
  return Array.from({ length: hand + 1 }, (_, k) => (choose(lands, k) * choose(size - lands, hand - k)) / total)
}

// Changes from the working draft to the selected saved version, per printing.
export function deckChanges(draft, saved) {
  const changes = new Map()
  for (const [d, direction] of [
    [draft, -1],
    [saved, 1],
  ]) {
    for (const zone of ['leaders', 'main', 'side']) {
      for (const [i, name] of (d[zone] || []).entries()) {
        const print = copyAt(d, zone, i)?.join(' ').toUpperCase() || ''
        const id = JSON.stringify([zone, key(name), print])
        const entry = changes.get(id) || { zone, name, print, count: 0 }
        entry.count += direction
        changes.set(id, entry)
      }
    }
  }
  return [...changes.values()].filter((entry) => entry.count)
}
