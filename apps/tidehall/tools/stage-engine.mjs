// Run on a clean checkout in both the test and publication jobs. Only copy
// known assets. Never import or execute the generated launcher here.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { sources } from '../play/build.js'
import { archives } from '../play/archives.js'
import { version } from '../play/version.js'
import { SHARDS } from '../play/names.js'

export const assets = ['forge.js', 'forge.bin', 'forge-tail.bin', 'cards.bin', 'common.bin', 'adapted.json', 'left-out.json']
const read = (dir, file) => readFileSync(join(dir, file))
function stamp(dir) {
  const hash = createHash('sha256')
  for (const file of assets) {
    const stat = lstatSync(join(dir, file))
    assert(stat.isFile() && stat.size > 0 && stat.size < 32 * 1024 * 1024, 'Invalid asset: ' + file)
    hash.update(read(dir, file))
  }
  return hash.digest('hex').slice(0, 10)
}

function cardNames(dir) {
  const pack = read(dir, 'cards.bin')
  assert.equal(pack.toString('ascii', 0, 4), 'TDH1')
  assert.equal(pack.readUInt32LE(4), SHARDS)
  let offset = 8 + SHARDS * 4
  const names = new Set()
  for (let i = 0; i < SHARDS; i++) {
    const size = pack.readUInt32LE(8 + i * 4)
    const shard = gunzipSync(pack.subarray(offset, offset + size), { maxOutputLength: 4 * 1024 * 1024 })
    for (const row of shard.toString().split('\x02')) names.add(row.split('\x01', 1)[0])
    offset += size
  }
  assert.equal(offset, pack.length)
  return names
}

function validateCoverage(current, candidate) {
  const before = cardNames(current), after = cardNames(candidate)
  for (const name of before) assert(after.has(name), 'Lost card script: ' + name)
  const excluded = JSON.parse(read(current, 'left-out.json'))
  const next = JSON.parse(read(candidate, 'left-out.json'))
  assert(next && !Array.isArray(next) && typeof next === 'object')
  for (const name of Object.keys(next)) assert(Object.hasOwn(excluded, name), 'New exclusion needs review: ' + name)
  assert.deepEqual(JSON.parse(read(candidate, 'adapted.json')), [], 'Approximations need review')
  console.log('Verified', before.size, 'existing card names.', after.size, 'in candidate.')
}

export function stage(root, candidate, pins) {
  assert.deepEqual(Object.keys(pins).sort(), ['bridge', 'cards', 'date', 'forge'])
  for (const key of ['bridge', 'cards', 'forge']) assert.match(pins[key], /^[a-f0-9]{40}$/)
  assert.match(pins.date, /^\d{4}-\d\d-\d\d$/)
  assert.notEqual(pins.forge, sources.forge, 'No browser engine update')
  const current = join(root, 'engine')
  assert.deepEqual(readdirSync(candidate).sort(), [...assets].sort())
  assert.equal(stamp(current), version, 'Installed engine is inconsistent')
  const next = stamp(candidate)
  assert(next !== version && !archives.some((a) => a.version === next), 'Duplicate engine')
  validateCoverage(current, candidate)

  // Retain three previous builds. Bound the size of the GitHub Pages site.
  const previous = [{ version, sources }, ...archives]
  const archive = join(current, 'archive', version)
  mkdirSync(archive, { recursive: true })
  for (const file of assets) {
    copyFileSync(join(current, file), join(archive, file))
    copyFileSync(join(candidate, file), join(current, file))
  }
  assert.equal(stamp(archive), version)
  assert.equal(stamp(current), next)
  for (const old of previous.splice(3)) {
    assert.match(old.version, /^[a-f0-9]{10}$/)
    rmSync(join(current, 'archive', old.version), { recursive: true })
  }
  writeFileSync(join(root, 'play/archives.js'), '// Previous releases retained by tools/stage-engine.mjs for saved games.\nexport const archives = ' + JSON.stringify(previous, null, 2) + '\n')
  const metadata = join(root, 'play/version.js')
  writeFileSync(metadata, readFileSync(metadata, 'utf8').replace(version, next))
  for (const file of ['play/build.js', 'ENGINE.md', 'NOTICE.txt']) {
    const path = join(root, file)
    let text = readFileSync(path, 'utf8')
    for (const key of Object.keys(sources)) {
      assert(text.includes(sources[key]), 'Missing ' + key + ' pin in ' + file)
      text = text.replaceAll(sources[key], pins[key])
    }
    writeFileSync(path, text)
  }
  console.log('Staged', version, '→', next)
  return next
}

if (import.meta.main) stage(process.cwd(), resolve(process.argv[2]), JSON.parse(process.env.PINS))
