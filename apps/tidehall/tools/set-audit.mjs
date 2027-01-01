// Anonymous public release metadata only. Never send player decks or upload cards.
import './node-platform.mjs'
import { keywordCounts, standingIssues, safeText } from './coverage.mjs'
import { catalogue } from '../play/compat.js'
import { key } from '../play/cards.js'
import { version } from '../play/version.js'
import { appendFileSync, writeFileSync } from 'node:fs'
const db = await catalogue()
const today = new Date().toISOString().slice(0, 10)
const from = process.argv[2] || new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10)
if (!/^\d{4}-\d\d-\d\d$/.test(from)) throw Error('Use a YYYY-MM-DD start date')
const q = 'game:paper -is:reprint date>=' + from + ' date<=' + today
let url = 'https://api.scryfall.com/cards/search?unique=cards&q=' + encodeURIComponent(q)
const missing = [],
  approx = []
let checked = 0
const gaps = []
const pages = new Set()
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
while (url) {
  if (new URL(url).origin !== 'https://api.scryfall.com') throw Error('Unexpected pagination host')
  if (pages.has(url)) throw Error('Release service repeated a results page.')
  pages.add(url)
  let r
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      r = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'Tidehall-Release-Check/1.0 (https://github.com/bftsystems/StudioShelf)' },
        signal: AbortSignal.timeout(30000),
      })
      if (r.status !== 429 && r.status < 500) break
    } catch (e) {
      if (attempt === 2) throw e
    }
    await pause(Math.min(30000, Math.max(1200 * (attempt + 1), Number(r?.headers?.get('retry-after')) * 1000 || 0)))
  }
  if (
    r.status === 404 &&
    !checked &&
    (
      await r
        .clone()
        .json()
        .catch(() => null)
    )?.code === 'not_found'
  )
    break
  if (!r.ok) throw Error('Release query unavailable · HTTP ' + r.status)
  const page = await r.json()
  for (const c of page.data) {
    checked++
    const match = db.get(key(c.name))
    if (!match || match.reason || match.approx)
      gaps.push({
        name: c.name,
        set: c.set,
        released: c.released_at,
        kind: match?.approx ? 'approximate' : 'missing',
        reason: match?.reason || 'No script in this rules release',
        keywords: c.keywords || [],
      })
    if (match?.approx) approx.push(c.name)
    else if (!match || match.reason) missing.push(c.name)
  }
  if (page.has_more && !page.next_page) throw Error('Missing next results page.')
  url = page.has_more ? page.next_page : null
  if (url) await new Promise((done) => setTimeout(done, 650))
}
const backlog = standingIssues(db)
const recentKeywords = keywordCounts(gaps)
const unresolved = backlog.filter((r) => r.reason !== 'No script in this rules release')
if (process.env.TIDEHALL_REPORT)
  writeFileSync(
    process.env.TIDEHALL_REPORT,
    JSON.stringify(
      {
        version,
        from,
        through: today,
        checked,
        missing: missing.length,
        approximate: approx.length,
        gaps,
        recentKeywords,
        catalogue: { blockedNames: backlog.length, reasons: unresolved, keywords: keywordCounts(backlog), backlog },
      },
      null,
      2,
    ),
  )
if (process.env.GITHUB_ACTIONS && gaps.length)
  console.log('::warning title=Tidehall coverage::' + gaps.length + ' new cards need review. See the coverage report.')
const summary = [
  '## Tidehall card coverage · ' + version,
  from + ' through ' + today,
  checked + ' new cards checked · ' + missing.length + ' missing · ' + approx.length + ' approximate',
  '',
  ...recentKeywords.slice(0, 12).map(({ keyword, cards }) => '- ' + safeText(keyword) + ' · ' + cards + (cards === 1 ? ' flagged card' : ' flagged cards')),
  ...gaps.slice(0, 50).map((r) => '- ' + safeText(r.name) + ' (' + safeText(r.set) + ') · ' + safeText(r.reason)),
  ...(gaps.length > 50 ? ['See coverage.json for the full release list.'] : []),
  '',
  '### Standing catalogue gaps',
  backlog.length + ' indexed names with missing or approximate scripts, including special and non-paper entries. See coverage.json for the complete list.',
  ...unresolved.slice(0, 40).map((r) => '- ' + safeText(r.name) + ' · ' + safeText(r.reason)),
].join('\n')
console.log(summary)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n')
