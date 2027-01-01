// Keep these source pins together with the browser engine and its script pack.
export const sources = {
  bridge: 'f76ebadfea513b8c9d603f1d48fa0d1a8fb7f764',
  forge: '829569983f1f2d79e6771c5c957c3c4b2515a547',
  cards: 'e13175b6b7ea8a11a4c34b7d9e69b922d3181498',
  date: '2026-12-31',
}
export async function checkSources(read = fetch) {
  async function get(path) {
    const reply = await read('https://api.github.com/repos/' + path, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    })
    if (!reply.ok) throw Error('GitHub returned ' + reply.status)
    const value = await reply.json()
    if (typeof value.sha !== 'string' || !/^[a-f0-9]{40}$/.test(value.sha)) throw Error('Invalid upstream revision')
    return value.sha
  }
  const [bridge, cards] = await Promise.all([
    get('witchesofthehill/manabrew/commits/main'),
    get('Card-Forge/forge/commits/master'),
  ])
  const forge = await get('witchesofthehill/manabrew/contents/forge?ref=' + bridge)
  return { bridge, forge, cards, engineChanged: forge !== sources.forge, upstreamChanged: cards !== sources.cards }
}
