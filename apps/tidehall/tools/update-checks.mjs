// Exercise discovery and a simulated upgrade against the actual installed assets.
// Only the disposable copy changes. No network or compiler needed.
import assert from 'node:assert/strict'
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { sources } from '../play/build.js'
import { version } from '../play/version.js'
import { archives } from '../play/archives.js'
import { discover } from './discover-engine.mjs'
import { assets, stage } from './stage-engine.mjs'

const bridge = 'a'.repeat(40), forge = 'b'.repeat(40), cards = 'c'.repeat(40)
function upstream(target, status = 'ahead') {
  return async (url) => {
    if (url.includes('/compare/')) return Response.json({ status })
    if (url.endsWith('/commits/main')) return Response.json({ sha: bridge })
    if (url.endsWith('/commits/master')) return Response.json({ sha: cards })
    assert(url.endsWith('/contents/forge?ref=' + bridge))
    return Response.json({ sha: target })
  }
}
assert.equal(await discover(upstream(sources.forge)), null, 'Desktop or bridge changes alone must not publish')
await assert.rejects(discover(upstream('invalid')), /Invalid upstream revision/)
await assert.rejects(discover(upstream(forge, 'diverged')), /forward update/)
const pins = await discover(upstream(forge))
assert.equal(pins.forge, forge)
assert.equal(pins.bridge, bridge)
assert.equal(pins.cards, cards)

const root = mkdtempSync(join(tmpdir(), 'tidehall-release-'))
try {
  const candidate = join(root, 'candidate')
  mkdirSync(candidate)
  mkdirSync(join(root, 'play'))
  mkdirSync(join(root, 'engine'))
  for (const entry of archives) mkdirSync(join(root, 'engine/archive', entry.version), { recursive: true })
  for (const file of ['play/build.js', 'play/version.js', 'play/archives.js', 'play/release.js', 'ENGINE.md', 'NOTICE.txt'])
    copyFileSync(file, join(root, file))
  for (const file of assets) {
    copyFileSync('engine/' + file, join(root, 'engine', file))
    copyFileSync('engine/' + file, join(candidate, file))
  }
  assert.throws(() => stage(root, candidate, pins), /Duplicate engine/)
  writeFileSync(join(candidate, 'left-out.json'), '{"Test card":["Test mechanic"]}')
  assert.throws(() => stage(root, candidate, pins), /New exclusion/)
  copyFileSync('engine/left-out.json', join(candidate, 'left-out.json'))
  appendFileSync(join(candidate, 'forge.js'), '\n')
  const next = stage(root, candidate, pins)
  assert.notEqual(next, version)
  for (const file of assets) assert.deepEqual(readFileSync(join(root, 'engine/archive', version, file)), readFileSync('engine/' + file))
  const url = pathToFileURL(join(root, 'play/release.js')).href
  globalThis.location = new URL('https://example.org/tidehall/?engine=../../unknown')
  const current = await import(url)
  assert.equal(current.version, next)
  assert.deepEqual(current.sources, pins)
  assert(!current.available('unknown'))
  assert.throws(() => current.engineUrl('unknown'))
  globalThis.location = new URL(current.engineUrl(version, '#games'))
  const saved = await import(url + '?saved')
  assert.equal(saved.version, version)
  assert.equal(saved.enginePath, 'engine/archive/' + version + '/')
  assert.deepEqual(saved.sources, sources)
  assert.equal(saved.engineUrl(next), 'https://example.org/tidehall/')
  assert.equal(saved.engineUrl(version, '#table=ABC234'), 'https://example.org/tidehall/?engine=' + version + '#table=ABC234')
  console.log('PASS update selection, coverage guard, archived saves and invite links')
} finally {
  rmSync(root, { recursive: true, force: true })
}
