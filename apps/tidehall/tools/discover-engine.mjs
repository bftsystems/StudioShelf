// Resolve the bridge and its exact gitlink together. A change to the desktop
// repository alone is not a release of the browser engine.
import { appendFileSync } from 'node:fs'
import { checkSources, sources } from '../play/build.js'

const repos = { bridge: 'witchesofthehill/manabrew', forge: 'witchesofthehill/forge', cards: 'Card-Forge/forge' }
export async function discover(read = fetch) {
  const next = await checkSources(read)
  console.log('Installed Forge:', sources.forge, 'Browser target:', next.forge, 'Card source:', next.cards)
  if (!next.engineChanged) return null
  for (const [key, repo] of Object.entries(repos)) {
    if (sources[key] === next[key]) continue
    const response = await read('https://api.github.com/repos/' + repo + '/compare/' + sources[key] + '...' + next[key] + '?per_page=1',
      { signal: AbortSignal.timeout(30000) })
    if (!response.ok || (await response.json()).status !== 'ahead')
      throw Error('Cannot confirm a forward update for ' + repo + '. Check ancestry before upgrading.')
  }
  return { bridge: next.bridge, forge: next.forge, cards: next.cards, date: new Date().toISOString().slice(0, 10) }
}

if (import.meta.main) {
  const next = await discover()
  console.log(next || 'Already using the current browser engine.')
  if (next && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'pins=' + JSON.stringify(next) + '\n')
}
