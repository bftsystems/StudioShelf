// Pure link/deck adapter. Never accept a destination from location.hash or saved state.
import { clean, group } from './decks.js'

export function parseForgeLink(input) {
  const raw = String(input).trim().replace(/#mode=(commander|standard)$/, '')
  const invalid = 'Paste the full link from the Forge Web console, including its join token.'
  if (raw.length > 512 || !/^https?:\/\/[a-z0-9.\[\]:-]+\/(?:tidehall\.html)?\?token=[a-f0-9]{32}$/i.test(raw))
    throw Error(invalid)
  let link
  try { link = new URL(raw) } catch { throw Error(invalid) }
  if (!/^\?token=[a-f0-9]{32}$/.test(link.search) || !['/', '/tidehall.html'].includes(link.pathname)
      || !link.hostname || link.port === '0' || link.hostname === '0.0.0.0' || link.hostname === '[::]')
    throw Error(invalid)
  return link
}

export function network(host) {
  if (/^(localhost|127\..+|\[::1\])$/.test(host)) return 'local'
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+$/.test(host) || host.endsWith('.ts.net')) return 'vpn'
  if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) || host.endsWith('.local')) return 'lan'
  return 'other'
}

export function forgeList(input) {
  const d = clean(input)
  if (!d.main.length) throw Error('Choose a deck with mainboard cards first.')
  const title = d.title.replace(/[\x00-\x1f\x7f\u2028\u2029]/gu, ' ').trim() || 'Tidehall deck'
  const lines = ['[metadata]', 'Name=' + title]
  for (const [label, cards] of [['Commander', d.leaders], ['Main', d.main], ['Sideboard', d.side]]) {
    if (!cards.length) continue
    lines.push('[' + label + ']')
    for (const [name, qty] of group(cards)) {
      if (/[\x00-\x1f\x7f\u2028\u2029|]/u.test(name)) throw Error('Check deck names for extra lines or separators.')
      lines.push(qty + ' ' + name)
    }
  }
  return lines.join('\n')
}

export function forgeDestination(raw, host, mode, deck) {
  const link = parseForgeLink(raw)
  if (mode !== 'commander' && mode !== 'standard') throw Error('Choose Commander or Standard.')
  const fields = new URLSearchParams({ mode })
  if (host) {
    // Use the local socket for the host, even when copying a VPN address.
    if (network(link.hostname) !== 'local') fields.set('invite', link.origin)
    if (link.protocol === 'http:') link.hostname = 'localhost'
  }
  link.pathname = '/tidehall.html'
  if (deck) fields.set('deck', forgeList(deck))
  link.hash = fields.toString()
  if (link.href.length > 28000) throw Error('Large list. Download the .dck file and uncheck Bring my deck.')
  return link.href
}
