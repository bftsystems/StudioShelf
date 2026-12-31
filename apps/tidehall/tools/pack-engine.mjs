// Builds engine/cards.bin and engine/common.bin from two Forge checkouts.
//
//   node tools/pack-engine.mjs <forge at the engine's commit> <newest forge> [engine source folder]
//
// Cards the engine shipped with keep their original scripts. Newer cards are
// added when every word in their script is one this engine understands; a few new
// mechanics are rewritten with older building blocks first (see adapt()).
// The rest are left out and listed in engine/left-out.json, so a deck check can
// say plainly which cards the table cannot run yet.
//
// Run with only --stamp after changing a file in engine/ by hand. The stamp goes
// into the address of every engine file, so browsers know when to fetch again.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { fold, shardOf, SHARDS } from '../play/names.js'

const [baseDir, newDir, sourceDir = baseDir] = process.argv.slice(2)
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'engine')
function stamp() {
  const hash = crypto.createHash('sha256')
  for (const f of ['forge.js', 'forge.bin', 'cards.bin', 'common.bin']) hash.update(fs.readFileSync(path.join(out, f)))
  const version = hash.digest('hex').slice(0, 10)
  fs.writeFileSync(path.join(out, '..', 'play', 'version.js'), `// Written by tools/pack-engine.mjs\nexport const version = '${version}'\n`)
  return version
}
if (baseDir === '--stamp') {
  console.log(stamp())
  process.exit()
}
if (!baseDir || !newDir) throw Error('Pass the Forge checkout for the engine and the newest Forge checkout.')
const res = (dir) => path.join(dir, 'forge-gui', 'res')
const walk = (dir, visit) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, visit)
    else visit(p)
  }
}
const nameOf = (t) => t.match(/^Name:(.*)$/m)?.[1]?.trim()
function scripts(dir, sub) {
  const root = res(dir),
    map = new Map()
  walk(path.join(root, sub), (p) => {
    if (!p.endsWith('.txt')) return
    const text = fs.readFileSync(p, 'utf8').replace(/\r/g, '')
    const name = nameOf(text)
    if (name) map.set(sub === 'cardsfolder' ? name : path.basename(p), { file: 'res/' + path.relative(root, p), text })
  })
  return map
}
const oldCards = scripts(baseDir, 'cardsfolder'),
  newCards = scripts(newDir, 'cardsfolder')
const oldTokens = scripts(baseDir, 'tokenscripts'),
  newTokens = scripts(newDir, 'tokenscripts')

// Rewrites a script line with parameters: "SVar:X:DB$ Foo | A$ 1" and friends.
const param = (line, key) => line.match(new RegExp('(?:^|[:|]) ?' + key + '\\$ ([^|]*?)(?: \\||$)'))?.[1]?.trim()
const drop = (line, ...keys) =>
  keys.reduce((l, k) => l.replace(new RegExp(' \\| ' + k + '\\$ [^|]*?(?= \\||$)'), ''), line)
const jace = (type) => `Planeswalker.${type}+token+YouCtrl`

export function adapt(text) {
  let used = false
  let n = 0
  const extra = []
  const lines = text.split('\n').map((line) => {
    if (/^(?:Oracle|Name):/.test(line)) return line
    if (/\b(?:DB|SP|AB)\$ TargetOnly\b/.test(line)) {
      used = true
      return line.replace(/\$ TargetOnly\b/, '$ Pump')
    }
    if (/\bAttachedByValid \w+/.test(line)) {
      // Counting the attachments instead of the creatures that wear them.
      used = true
      return line.replace(/Creature\.Other\+YouCtrl\+AttachedByValid (\w+)/g, '$1.AttachedTo Creature.Other+YouCtrl')
    }
    if (/^K:Beam me up:/.test(line)) {
      used = true
      return line.replace(/^K:Beam me up:(.*)$/, 'K:Flashback:$1 Return<1/Creature>')
    }
    if (/^S:Mode\$ CantBeBeamedUp\b/.test(line)) {
      used = true
      return null
    }
    if (/\b(?:DB|SP|AB)\$ Empower\b/.test(line)) {
      used = true
      const type = param(line, 'Type'),
        num = param(line, 'Num') || '1',
        sub = param(line, 'SubAbility'),
        next = 'TideEmpower' + ++n,
        when = param(line, 'ConditionCheckSVar')
      if (!/^\w+$/.test(type) || when) return line
      extra.push(
        `SVar:${next}:DB$ PutCounter | Choices$ ${jace(type)} | CounterType$ LOYALTY | CounterNum$ ${num}` +
          (sub ? ` | SubAbility$ ${sub}` : ''),
      )
      return (
        drop(line, 'Type', 'Num', 'SubAbility').replace(/\$ Empower\b/, '$ Token') +
        ` | TokenScript$ u_empower_${type.toLowerCase()} | TokenOwner$ You | ConditionPresent$ ${jace(type)} | ConditionCompare$ EQ0 | SubAbility$ ${next}`
      )
    }
    if (/\b(?:DB|SP|AB)\$ Assimilate\b/.test(line)) {
      const zone = param(line, 'TgtZone')
      const defined = param(line, 'Defined')
      if (!zone && !defined) {
        // Assimilating a creature already in play: take it, then change it in place.
        used = true
        const sub = param(line, 'SubAbility'),
          a = 'TideAssimilate' + ++n,
          b = 'TideAssimilate' + ++n
        extra.push(
          `SVar:${a}:DB$ PutCounter | Defined$ Targeted | CounterType$ P1P1 | CounterNum$ 1 | SubAbility$ ${b}`,
          `SVar:${b}:DB$ Animate | Defined$ Targeted | Types$ Artifact,Creature,Borg | RemoveCreatureTypes$ True | Duration$ Permanent` +
            (sub ? ` | SubAbility$ ${sub}` : ''),
        )
        return drop(line, 'SubAbility').replace(/\$ Assimilate\b/, '$ GainControl') + ` | SubAbility$ ${a}`
      }
      const origin = zone || (/Origin\$ Library|ChoiceZone\$ Library/.test(text) ? 'Library' : 'Exile')
      used = true
      if (!extra.some((l) => l.startsWith('SVar:TideBorg:')))
        extra.push(
          'SVar:TideBorg:Mode$ Continuous | Affected$ Card.IsRemembered | AddType$ Artifact & Creature & Borg | RemoveCreatureTypes$ True',
        )
      return (
        drop(line, 'TgtZone').replace(/\$ Assimilate\b/, '$ ChangeZone') +
        ` | Origin$ ${origin} | Destination$ Battlefield | GainControl$ True | WithCountersType$ P1P1 | WithCountersAmount$ 1 | StaticEffect$ TideBorg`
      )
    }
    return line
  })
  if (!used) return text
  const at = lines.findIndex((l) => l?.startsWith('Oracle:'))
  lines.splice(at < 0 ? lines.length : at, 0, ...extra)
  return lines.filter((l) => l !== null).join('\n')
}

// Every word in the engine's own source and in the scripts it shipped with.
const known = new Set(),
  keywords = new Set()
walk(sourceDir, (p) => {
  if (p.endsWith('.java')) for (const w of fs.readFileSync(p, 'utf8').match(/[A-Za-z][A-Za-z0-9_]*/g) || []) known.add(w)
})
const prose =
  /(?:Description|Desc|Prompt|Title|Msg|Message|ReminderText|AILogic|Name|Named|TokenScript|Image|AITgts|AIManaPref|ActivationPhases|ChooseFromList|Word|Statics|Announce|AILogic\w*)$/
function* words(text) {
  for (const line of text.split('\n')) {
    if (
      !line ||
      /^(?:Name|Oracle|Types|ManaCost|PT|Colors|Loyalty|Defense|FlavorName|Text|AlternateMode|DeckRule|DeckHas|DeckHints|DeckNeeds|AI|#|SVar:(?:Picture|RemAIDeck|RemRandomDeck|AIPreference|NeedsToPlay))/.test(line)
    )
      continue
    let body = line
    const v = line.match(/^SVar:([^:]+):(.*)$/)
    if (v) {
      yield ['var', v[1]]
      body = v[2]
    } else if (/^K:/.test(line)) {
      yield ['keyword', line.slice(2).split(':')[0]]
      continue
    } else body = line.replace(/^[A-Z]:/, '')
    for (const part of body.split('|')) {
      const m = part.trim().match(/^([A-Za-z0-9]+)\$\s*(.*)$/s)
      if (m) {
        yield ['param', m[1]]
        if (prose.test(m[1])) continue
      }
      // "named Something" is a card's name, not a word the engine has to know.
      for (const w of (m ? m[2] : part).replace(/\bnamed[^+|$,]+/g, 'named').match(/[A-Za-z][A-Za-z0-9_]*/g) || [])
        yield ['word', w.replace(/^((?:counters|cmc|power|toughness|baseLoyalty|loyalty)_?(?:GE|LE|EQ|GT|LT|NE))\w*?(?:_[A-Z0-9]+)?$/, '$1')]
    }
  }
}
const learn = (text) => {
  for (const [k, w] of words(text)) (k === 'keyword' ? keywords : known).add(w)
}
for (const { text } of oldCards.values()) learn(text)
for (const { text } of oldTokens.values()) learn(text)
for (const w of ['counters_GE', 'counters_LE', 'counters_EQ', 'counters_GT', 'counters_LT', 'PEACE', 'SHY', 'GLASS', 'SIN', 'DREAD']) known.add(w)
const typeText = fs.readFileSync(path.join(res(newDir), 'lists', 'TypeLists.txt'), 'utf8').replace(/\r/g, '')
for (const w of typeText.split(/[^A-Za-z']+/)) known.add(w)
for (const w of typeText.split(/[\n:]/)) for (const p of w.split(/[\s'-]+/)) known.add(p)

function unknown(text) {
  const mine = new Set([...words(text)].filter(([k]) => k === 'var').map(([, w]) => w))
  const missing = new Set()
  for (const [k, w] of words(text)) {
    if (k === 'var') continue
    if (k === 'keyword') {
      if (!keywords.has(w) && ![...keywords].some((x) => w.startsWith(x + ' ') && x.length > 3)) missing.add('keyword ' + w)
    } else if (!known.has(w) && !mine.has(w) && !(/^non[A-Z]/.test(w) && known.has(w.slice(3)))) missing.add(w)
  }
  return [...missing]
}

const layouts = new Set([...oldCards.values()].map(({ text }) => text.match(/^AlternateMode: ?(\w+)/m)?.[1]))
const cards = new Map(oldCards),
  added = [],
  adapted = [],
  leftOut = {}
const spelled = new Set([...cards.keys()].map(fold))
for (const [name, card] of newCards) {
  if (spelled.has(fold(name))) continue
  const text = adapt(card.text)
  const missing = unknown(text)
  const layout = text.match(/^AlternateMode: ?(\w+)/m)?.[1]
  if (layout && !layouts.has(layout)) missing.unshift('layout ' + layout)
  if (missing.length) {
    leftOut[name] = missing.slice(0, 6)
    continue
  }
  cards.set(name, { ...card, text })
  ;(text === card.text ? added : adapted).push(name)
}
const tokens = new Map(oldTokens)
let newTokenCount = 0
for (const [file, t] of newTokens)
  if (!tokens.has(file) && !unknown(t.text).length) {
    tokens.set(file, t)
    newTokenCount++
  }

// Set files keep only their identity. Each card remembers the first set it was
// printed in, which a handful of old cards ask about.
const sets = [],
  first = new Map()
walk(path.join(res(newDir), 'editions'), (p) => {
  if (!p.endsWith('.txt')) return
  const text = fs.readFileSync(p, 'utf8').replace(/\r/g, '')
  const meta = text.match(/\[metadata\]\n([\s\S]*?)(?=\n\[|$)/)?.[1]
  if (!meta) return
  const keep = meta.split('\n').filter((l) => /^(?:Code|Code2|Date|Name|Type|Border|ScryfallCode|TokensCode|Alias)=/i.test(l))
  const date = meta.match(/^Date=(.*)$/m)?.[1] || '9999'
  const index = sets.length
  sets.push({ file: 'res/editions/' + path.basename(p), head: '[metadata]\n' + keep.join('\n') + '\n', date })
  let section = ''
  for (const line of text.split('\n')) {
    if (line[0] === '[') section = line
    if (/^\[(?:metadata|tokens|other)\]/.test(section)) continue
    const m = line.match(/^(\S+) ([A-Z]) (.+?)(?: @.*)?(?: \$.*)?$/)
    if (!m) continue
    const name = m[3].split(' // ')[0].trim()
    const prior = first.get(name)
    if (!prior || date < prior.date) first.set(name, { index, date, line: `${m[1]} ${m[2]} ${m[3].trim()}` })
  }
})
// The same card under its other printed name, such as Universes Within versions.
let aliases = 0
for (const [name, { file, text }] of [...cards])
  for (const [, other] of text.matchAll(/^Variant:[^:\n]*:FlavorName:(.+)$/gm)) {
    const alias = other.trim()
    if (cards.has(alias)) continue
    aliases++
    cards.set(alias, { file, text: text.replace(/^Variant:.*\n/gm, '').replaceAll(name, alias) })
  }
// The engine finds a script by its file name, and works that out from the card's
// name the same way as this. Some files in Forge are misspelt and would be missed.
export function fileFor(name) {
  let out = ''
  for (const c of name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()) {
    if (c === "'") continue
    if (/[a-z0-9]/.test(c)) out += c
    else if (!out.endsWith('_') && !(c === ',' && out)) out += '_'
  }
  return 'res/cardsfolder/' + out.replace(/_$/, '') + '.txt'
}
// Cards that bring other cards into the game by name: spellbooks, meld pairs,
// copies of a named card. Those travel along with them.
function mentions(name, text) {
  const list = new Set()
  for (const [, key, value] of text.matchAll(/(?:^MeldPair|\b(?:Spellbook|Names?|ChooseFromList|DefinedName)\$)( ?)([^|\n]*)/gm)) {
    const whole = (key + value).replace(/^[: ]+/, '').trim()
    for (const part of [whole, ...whole.split(',')]) {
      const other = part.trim().replaceAll(';', ',')
      if (other !== name && cards.has(other)) list.add(other)
    }
  }
  // A second half that is another card in full, such as a prepared spell.
  for (const [, half] of text.matchAll(/^CopyFaceFrom:(.+)$/gm)) if (cards.has(half.trim())) list.add(half.trim())
  return [...list]
}
let homeless = 0,
  linked = 0
const shards = Array.from({ length: SHARDS }, () => [])
for (const [name, { text }] of cards) {
  const f = first.get(name)
  if (!f) homeless++
  const others = mentions(name, text)
  if (others.length) linked++
  shards[shardOf(name)].push([fold(name), fileFor(name), f ? f.index : '', f ? f.line : '', text.trimEnd() + '\n', others.join('\x03')].join('\x01'))
}
const gz = (s) => zlib.gzipSync(s, { level: 9 })
const blobs = shards.map((s) => gz(s.join('\x02')))
const head = Buffer.alloc(8 + 4 * SHARDS)
head.write('TDH1', 0, 'latin1')
head.writeUInt32LE(SHARDS, 4)
blobs.forEach((b, i) => head.writeUInt32LE(b.length, 8 + 4 * i))
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(path.join(out, 'cards.bin'), Buffer.concat([head, ...blobs]))

// Everything a game needs besides its cards.
const common = []
for (const dir of ['ai', 'defaults', 'formats/Casual', 'formats/Sanctioned'])
  walk(path.join(res(baseDir), dir), (p) => {
    const body = fs.readFileSync(p, 'utf8')
    if (!body.includes('\0')) common.push(['res/' + path.relative(res(baseDir), p), body])
  })
common.push(['res/lists/TypeLists.txt', typeText])
for (const { file, text } of tokens.values()) common.push([file, text])
fs.writeFileSync(
  path.join(out, 'common.bin'),
  gz(JSON.stringify({ files: common, sets: sets.map((s) => [s.file, s.head]) })),
)
fs.writeFileSync(path.join(out, 'adapted.json'), JSON.stringify(adapted.sort(), null, 1) + '\n')
fs.writeFileSync(path.join(out, 'left-out.json'), JSON.stringify(Object.fromEntries(Object.entries(leftOut).sort()), null, 1) + '\n')
const size = (f) => (fs.statSync(path.join(out, f)).size / 1e6).toFixed(2) + ' MB'
console.log({
  cards: cards.size,
  added: added.length,
  adapted: adapted.length,
  leftOut: Object.keys(leftOut).length,
  otherNames: aliases,
  bringOthers: linked,
  tokens: tokens.size,
  newTokens: newTokenCount,
  sets: sets.length,
  withoutSet: homeless,
  'cards.bin': size('cards.bin'),
  'common.bin': size('common.bin'),
  version: stamp(),
})
if (process.env.LIST) fs.writeFileSync(process.env.LIST, JSON.stringify({ added, adapted, leftOut }))
