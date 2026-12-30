// Tidehall's own card labels. Factual fields from a selected list override the
// optional local index. Only a small subset of factual fields is used.
import { esc, icon } from './ui.js'
import { custom } from './faces.js'
const catalog = new Map()
export const loaded = fetch('traits.bin')
  .then(async (response) => {
    if (!response.ok) throw Error()
    const records = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json()
    for (const [name, facts] of Object.entries(records)) {
      catalog.set(name.toLowerCase(), facts)
      if (name.includes(' // ') && !catalog.has(name.split(' // ')[0].toLowerCase()))
        catalog.set(name.split(' // ')[0].toLowerCase(), facts)
    }
    return true
  })
  .catch(() => false)
export function formatStatus(name, mode) {
  const flag = catalog.get(name.toLowerCase())?.[10]?.[mode === 'standard' ? 0 : 1]
  return { L: 'Legal', B: 'Banned', N: 'Not legal', R: 'Restricted' }[flag] || ''
}
export function info(c) {
  const hidden = c.down || c.name === 'Face down'
  if (hidden)
    return { type: 'Face down', cost: '', stats: '', color: '', detail: '', print: '', source: '', art: 13 }
  const record = c.token ? null : catalog.get(c.name.toLowerCase())
  const get = (i) => (typeof c.facts?.[i] === 'string' && c.facts[i] ? c.facts[i] : record?.[i] || '')
  const type = c.token ? 'Token' : get(0),
    cost = get(1),
    stats = get(2),
    color = get(3),
    detail = get(4),
    print = get(5),
    tags = get(7)
  const source = c.token
    ? ''
    : c.facts?.[6] === 'Moxfield'
      ? 'Moxfield'
      : record?.[6] === 'Scryfall'
        ? 'Scryfall'
        : record
          ? 'MTGJSON'
          : c.facts?.[6] === 'Import'
            ? 'Imported list'
            : ''
  const n = (c.name + ' ' + detail).toLowerCase()
  const h = Array.from(c.name).reduce((v, x) => (v * 31 + x.codePointAt(0)) >>> 0, 1)
  let art = -1
  if (/land/i.test(type))
    art = /island|ocean|coast|shore|reef|river|lake|harbor|bay|pool|port|strand|delta|water|stream/.test(n)
      ? 1
      : /forest|grove|garden|canopy|jungle|tree|wood|thicket|vale/.test(n)
        ? 0
        : /swamp|marsh|tomb|cemetery|crypt|bog|grave|mire|hollow/.test(n)
          ? 3
          : /mountain|volcan|lava|crater|furnace|peak|cliff|forge/.test(n)
            ? 2
            : /plains|tower|castle|city|palace|citadel/.test(n)
              ? 4
              : h % 5
  else if (/merfolk|siren|merrow|sea elf|tide|triton/.test(n))
    art = /legendary/i.test(type) ? 5 : [5, 14, 9, 1][h % 4]
  else if (/pirate|captain|buccaneer|sailor|plunder|corsair/.test(n))
    art = /legendary/i.test(type) ? 6 : [6, 12, 13, 6, 10][h % 5]
  else if (/ship|fleet|voyage|sail|vehicle|boat|galleon/.test(n)) art = 12
  else if (/zombie|skeleton|vampire|demon|wraith|death|nightmare/.test(n)) art = 10
  else if (/dragon|dinosaur|lizard|hydra|wyrm/.test(n)) art = 8
  else if (/kraken|serpent|leviathan|octopus|whale|squid|shark|fish|eel/.test(n)) art = 9
  else if (/angel|knight|soldier|cleric/.test(n)) art = 7
  else if (/phoenix|flame|fire|blaze|burn|goblin/.test(n)) art = 11
  else if (
    /artifact/i.test(type) ||
    /treasure|gold|map|signet|compass|ring|stone|amulet|lantern|equipment/.test(n)
  )
    art = 13
  else if (/wizard|mage|lightning|storm|counterspell/.test(n)) art = 14
  else if (/druid|elk|deer|spirit|enchant|moon/.test(n)) art = 15
  if (art < 0) {
    const pool = { U: [5, 9, 14, 1, 12], R: [6, 11, 2], W: [7, 4, 15], B: [3, 10, 6], G: [8, 0, 15] }[
      color[0]
    ] || [1, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
    art = pool[h % pool.length]
  }
  // Additional independent paintings with a stable theme for each card.
  const tone = 'GURBW'.indexOf(color[0])
  const shade = tone < 0 ? h % 5 : tone
  if (/land/i.test(type)) art += h % 2 ? 16 : 0
  else if (/ship|fleet|galleon|sailboat/.test(n)) art = h % 2 ? 37 : 12
  else if (/merfolk|siren|merrow|triton/.test(n)) art = [22, 5, 22, 14][h % 4]
  else if (/kraken|octopus|squid|whale/.test(n)) art = h % 2 ? 27 : 9
  else if (/dragon|wyrm/.test(n)) art = h % 2 ? 28 : 8
  else if (/pirate|corsair/.test(n)) art = h % 2 ? 23 : 6
  else if (/ring|relic|amulet|treasure|signet/.test(n)) art = [13, 36, 40][h % 3]
  else if (/artifact/i.test(type)) art = [13, 36, 37, 38, 39, 40][h % 6]
  else if (/instant|sorcery|enchantment/i.test(type)) art = h % 4 ? 31 + shade : art
  else if (/creature|planeswalker/i.test(type) && h % 3 !== 0) art = (h % 2 ? 21 : 26) + shade
  return { type, cost, stats, color, detail, print, source, art, tags }
}
export function picture(i) {
  if (i >= 16) {
    const axis = (x) => (((x + 0.025) / 4.05) * 100).toFixed(3) + '%'
    return (
      'background-image:url(isles.webp);background-size:526.316% 526.316%;background-position:' +
      axis((i - 16) % 5) +
      ' ' +
      axis(Math.floor((i - 16) / 5))
    )
  }
  const axis = (x) => (((x + 0.025) / 3.05) * 100).toFixed(3) + '%'
  return 'background-position:' + axis(i % 4) + ' ' + axis(Math.floor(i / 4))
}
function pips(cost) {
  return (cost.match(/\{[^}]{1,8}\}/g) || [])
    .slice(0, 12)
    .map((c) => `<i class="pip ${/^[{][WUBRG][}]$/.test(c) ? 'pip' + c[1] : ''}">${esc(c.slice(1, -1))}</i>`)
    .join('')
}
export const back = () => `<span class="etch">${icon('compass', 40)}</span>`
export function face(c, large = false) {
  const f = info(c)
  const hue = /^[WUBRG]$/.test(f.color)
    ? f.color
    : f.color
      ? 'M'
      : ['G', 'U', 'R', 'B', 'W', 'U', 'R', 'W', 'G', 'U', 'B', 'R', 'M', 'M', 'U', 'B'][f.art] ||
        'GURBW'[(f.art - 16) % 5]
  if (c.down) return `<span class="paper covered">${back()}<b>Face down</b></span>`
  const supplied = custom(c)
  if (supplied?.whole && supplied.image)
    return `<span class="paper fullScan"><img draggable="false" alt="${esc(c.name)}" src="${esc(supplied.image)}"></span>`
  const art = supplied?.image
    ? `<img draggable="false" class="scene" alt="" src="${esc(supplied.image)}">`
    : `<span class="scene" style="${picture(f.art)}"></span>`
  const words = supplied?.text || f.tags
  return `<span class="paper ink${hue} ${large ? 'magnified' : ''}">
 ${art}
 <span class="cost">${pips(f.cost)}</span>
 <span class="caption"><b>${esc(c.name)}</b>
 ${words ? `<span class="faceWords">${esc(words.slice(0, 120))}</span>` : ''}
 <span class="foot"><em>${esc(f.type || (c.token ? 'Token' : 'Card'))}</em>${f.stats ? `<strong>${esc(f.stats)}</strong>` : ''}</span></span>
 </span>`
}
export function statline(c) {
  const supplied = custom(c)
  const f = info(c)
  const index = !c.down && !c.token && c.name !== 'Face down' ? catalog.get(c.name.toLowerCase()) : null
  const extra = index?.[6] === 'Scryfall' && index.length >= 13 ? index : null
  const colors = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' }
  const metadata = extra
    ? `<div class="cardMeta">
    <span>${esc([extra[8] != null ? 'Mana value ' + extra[8] : '', extra[11]].filter(Boolean).join(' · '))}</span>
    <span>Identity · ${esc(
      [...extra[9]]
        .map((x) => colors[x])
        .filter(Boolean)
        .join(', ') || 'Colorless',
    )}</span>
    <span>Commander · ${esc(formatStatus(c.name, 'commander') || 'Unknown')} &nbsp; Standard · ${esc(formatStatus(c.name, 'standard') || 'Unknown')}</span>
    ${extra[12].map(([name, type, cost, stats, color, sub]) => `<span><b>${esc(name)}</b> · ${esc([type, sub, cost, stats].filter(Boolean).join(' · '))}</span>`).join('')}
    <small>Scryfall · Dec 30, 2026</small></div>`
    : ''
  return `<div class="facts" ><strong>${esc([f.type, f.detail].filter(Boolean).join(' · ') || 'Card reference')}</strong>
 ${supplied?.text ? '<p class="faceProse">' + esc(supplied.text) + '</p>' : ''}
 ${f.cost ? '<span>Cost · ' + esc(f.cost) + '</span>' : ''}
 ${f.tags ? '<span class="keywords">' + esc(f.tags) + '</span>' : ''}
 ${f.stats ? '<span>Base stats · ' + esc(f.stats) + '</span>' : ''}
 ${metadata}<small>${esc([f.source, f.print].filter(Boolean).join(' · ') || (c.token ? 'Custom token' : c.down ? 'Hidden' : 'Details unavailable'))} · ${supplied?.image ? 'Player image' : 'Tidehall illustration'}</small></div>`
}

// A single missing entry can be resolved on inspection. No requests for a
// player's entire deck. Don't repeat a failed lookup or retry through a limit.
const searched = new Set()
let nextLookup = 0
export async function findFacts(c) {
  if (!c || c.down || c.token || custom(c) || !navigator.onLine) return false
  await loaded
  if (info(c).type) return false
  const name = c.name.toLowerCase()
  if (searched.has(name) || Date.now() < nextLookup) return false
  searched.add(name)
  nextLookup = Date.now() + 500
  try {
    const response = await fetch('https://api.scryfall.com/cards/named?exact=' + encodeURIComponent(c.name), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok) {
      if ([429, 403].includes(response.status)) nextLookup = Infinity
      return false
    }
    const raw = await response.json()
    const f = raw.card_faces?.[0] || raw
    const [kind, sub] = String(f.type_line || '').split(/\s+—\s+/)
    if (!kind) return false
    const stats =
      f.power != null && f.toughness != null ? f.power + '/' + f.toughness : String(f.loyalty ?? '')
    const record = [
      kind,
      f.mana_cost,
      stats,
      f.colors?.join(''),
      sub,
      '',
      'Scryfall',
      raw.keywords?.join(' · '),
    ]
    catalog.set(
      name,
      record.map((x) => (typeof x === 'string' ? x.slice(0, 96) : '')),
    )
    return true
  } catch {
    return false
  }
}

export function referenceLink(c) {
  const print = info(c).print.match(/^([A-Z0-9]{2,8}) ([a-z0-9-]+)$/i)
  return print
    ? 'https://scryfall.com/card/' + print[1].toLowerCase() + '/' + print[2]
    : 'https://scryfall.com/search?q=' + encodeURIComponent('!"' + c.name + '"')
}
