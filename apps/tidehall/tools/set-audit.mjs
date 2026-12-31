// Anonymous public release metadata only. Never send player decks or upload cards.
import './node-platform.mjs'
import { catalogue } from '../play/compat.js'
import { key } from '../play/cards.js'
import { appendFileSync } from 'node:fs'
const db = await catalogue()
const today = new Date().toISOString().slice(0, 10)
const from = process.argv[2] || new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10)
if (!/^\d{4}-\d\d-\d\d$/.test(from)) throw Error('Use a YYYY-MM-DD start date')
const q = 'game:paper -is:reprint date>=' + from + ' date<=' + today
let url = 'https://api.scryfall.com/cards/search?unique=cards&q=' + encodeURIComponent(q)
const missing = [],
  approx = []
let checked = 0
while (url) {
  if (new URL(url).origin !== 'https://api.scryfall.com') throw Error('Unexpected pagination host')
  const r = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Tidehall-Release-Check/1.0 (https://github.com/bftsystems/StudioShelf)' },
    signal: AbortSignal.timeout(30000),
  })
  if (r.status === 404 && !checked) break
  if (!r.ok) throw Error('Release query unavailable · HTTP ' + r.status)
  const page = await r.json()
  for (const c of page.data) {
    checked++
    const match = db.get(key(c.name))
    if (match?.approx) approx.push(c.name)
    else if (!match || match.reason) missing.push(c.name)
  }
  url = page.has_more ? page.next_page : null
  if (url) await new Promise((done) => setTimeout(done, 650))
}
const summary = [
  '## Tidehall card coverage',
  from + ' through ' + today,
  checked + ' new cards checked · ' + missing.length + ' missing · ' + approx.length + ' approximate',
  ...missing.map((n) => '- Missing · ' + n),
  ...approx.map((n) => '- Approximate · ' + n),
].join('\n')
console.log(summary)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n')
