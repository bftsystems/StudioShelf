// Standalone adapter for Moxgate's published v1 Challenge Link format.
// Only the shared Tidehall link is suitable for sending to the other player.
import { clean, group } from './decks.js'
const ticketPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const supported = (m) => m === 'standard' || m === 'commander'
const validTicket = (v) => typeof v === 'string' && ticketPattern.test(v)
export function matchHash(mode, ticket) {
  if (!supported(mode) || !validTicket(ticket)) throw Error('Invalid table link. Request a fresh invite.')
  return '#duel=' + mode + '.' + ticket
}
export function route(hash) {
  if (!/^#(duel|practice)=/.test(hash)) return null
  const m = /^#(duel|practice)=(standard|commander)(?:\.([a-f0-9-]+))?$/.exec(hash)
  if (!m || (m[3] && (m[1] !== 'duel' || !validTicket(m[3]))))
    throw Error('This invite is incomplete. Ask for the full Tidehall link.')
  return { mode: m[2], solo: m[1] === 'practice', ticket: m[3] || '' }
}
export function deckText(input) {
  const deck = clean(input)
  if (!deck.main.length) throw Error('Choose a playable deck to continue.')
  // Keep separate Commander and Sideboard sections. Tokens and auxiliary decks stay local.
  return [
    ['Commander', deck.leaders],
    ['Deck', deck.main],
    ['Sideboard', deck.side],
  ]
    .filter(([, cards]) => cards.length)
    .map(([label, cards]) =>
      [
        label,
        ...group(cards).map(([card, qty]) => {
          if (/[\u0000-\u001f\u007f\u2028\u2029]/u.test(card))
            throw Error('Use a single line for each card name.')
          return qty + ' ' + card
        }),
      ].join('\n'),
    )
    .join('\n\n')
}
export function advice(deck, mode) {
  if (!deck) return ''
  const notes = []
  if (mode === 'commander') {
    if (!deck.leaders.length)
      notes.push('No commander selected. Review the deck and use the crown to choose one.')
    if (deck.main.length + deck.leaders.length !== 100)
      notes.push('Check the 100-card total for this format.')
  } else {
    if (deck.leaders.length)
      notes.push('This list includes a commander. Choose a Standard deck or edit the list.')
    if (deck.main.length < 60 || deck.side.length > 15) notes.push('Check the main deck and sideboard sizes.')
  }
  if (deck.planes.length || deck.schemes.length || deck.tokens.length)
    notes.push('Extra decks and token lists stay here.')
  return notes.join(' ')
}
async function pack(params, key, deck) {
  const txt = deckText(deck)
  if (typeof CompressionStream === 'function') {
    try {
      const stream = new Blob([txt]).stream().pipeThrough(new CompressionStream('deflate'))
      const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
      let raw = ''
      for (let i = 0; i < bytes.length; i += 4096) raw += String.fromCharCode(...bytes.subarray(i, i + 4096))
      params.set(key, btoa(raw).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''))
      return
    } catch {
      /* The API accepts uncompressed lists too. */
    }
  }
  params.set(key + 't', txt)
}
export async function destination({ mode, deck, ticket = '', opponent = null, style = 'balanced' }) {
  if (!supported(mode)) throw Error('Select Commander or Standard.')
  const url = new URL('https://www.moxgate.com/play')
  const p = url.searchParams
  p.set('v', '1')
  p.set('f', mode)
  p.set('m', 'strict')
  if (opponent) {
    if (ticket || !['balanced', 'defensive', 'aggressive'].includes(style))
      throw Error('Invalid bot settings.')
    p.set('op', style)
    await pack(p, 'od', opponent)
  } else {
    if (!validTicket(ticket)) throw Error('Missing table ID. Create a new invitation.')
    p.set('t', ticket)
  }
  await pack(p, 'd', deck)
  // Give browsers using only the text fallback the documented percent encoding.
  const href = url.href.replaceAll('+', '%20')
  if (href.length > 15500) throw Error('The list is too long for this link. Copy it and use manual import.')
  return href
}

// A guest and host can fall back to the direct Tidehall table from the same invitation.
// Use 40 random bits, excluding the UUID version/variant fields.
export function directCode(ticket) {
  if (!validTicket(ticket)) throw Error('Invalid match.')
  let n = parseInt(ticket.replaceAll('-', '').slice(0, 10), 16),
    result = ''
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  for (let i = 0; i < 8; i++) {
    result += letters[n % 32]
    n = Math.floor(n / 32)
  }
  return result
}
