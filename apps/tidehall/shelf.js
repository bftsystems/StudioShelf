import { editFace } from './faces.js'
import { loaded, formatStatus, info, face, statline, findFacts } from './paper.js'
import {
  $,
  main,
  esc,
  icon,
  small,
  btn,
  dialog,
  toast,
  handlers,
  external,
  close,
  filt,
  getFile,
  read,
  save,
  safe,
  form,
  ask,
  badge,
} from './ui.js'
import {
  collection as db,
  bundled,
  refresh,
  parseList,
  plain,
  moxUrl,
  importLink,
  openRow,
  group,
  count,
  clean,
  label,
  zones,
  status,
} from './decks.js'

let saved = read('decks', []),
  limit = 24,
  query = '',
  category = 'Commander Deck',
  selected,
  sourceId = '',
  current,
  choose,
  cancel,
  mode
let busy = false
function standardRow(r) {
  return r.size === 60 && r.type !== 'Commander Deck'
}
const getRow = (id) => db.rows.find((r) => r.id === id)
export const init = bundled()
  .catch(() => {
    db.status = 'Live directory needed'
  })
  .then(() => {
    if (navigator.onLine) sync(false)
    if ($('#results')) {
      filters()
      display()
    }
  })
async function sync(notify) {
  if (busy) return
  busy = true
  if ($('#sync')) $('#sync').disabled = true
  try {
    await refresh()
    if (notify) toast('Updated the MTGJSON directory.')
  } catch {
    if (notify) toast('Cannot refresh. The bundled lists remain available.')
  } finally {
    busy = false
    if ($('#sync')) $('#sync').disabled = false
    if ($('#results')) {
      filters()
      display()
    }
  }
}
export async function defaultDeck(m, i = 0) {
  await init
  const prior = read('chosen-' + m)
  if (!i && prior)
    try {
      return clean(prior)
    } catch {}
  const row = (
    m === 'commander'
      ? [
          getRow('ExplorersOfTheDeep_LCC'),
          getRow('AhoyMateys_LCC'),
          getRow('VelociRampTor_LCC'),
          getRow('BloodRites_LCC'),
        ]
      : db.rows.filter((d) => standardRow(d) && d.standard)
  )[i]
  return row ? openRow(row) : null
}
function setDeck(d) {
  if (!d.main.length) throw Error('Put at least one card into the mainboard.')
  close()
  choose(clean(d))
}
export function deckStamp(d, mode) {
  if (!d) return 'Choose a deck'
  return `${count(d)} cards${d.leaders.length ? ' · ' + esc(d.leaders.join(', ')) : mode === 'standard' ? ' · Check current legality' : ''}`
}
function filters() {
  const el = $('#cat')
  const types = [...new Set(db.rows.map((r) => r.type))].filter((t) => t !== 'Commander Deck').sort()
  el.innerHTML = [
    ['saved', 'Saved decks'],
    ['all', 'All products'],
    ['Commander Deck', 'Commander decks'],
    ['pool', 'Standard pool · 60 cards'],
    ['60', 'All 60-card lists'],
    ...types.map((t) => [t, t]),
  ]
    .map(([v, t]) => `<option value="${esc(v)}" ${category === v ? 'selected' : ''}>${esc(t)}</option>`)
    .join('')
}
function display() {
  if (!$('#results')) return
  const q = filt(query)
  const rows =
    category === 'saved'
      ? saved.map(({ id, d }) => ({
          id,
          name: d.title,
          set: 'Saved',
          chief: d.leaders.join(', '),
          size: count(d),
          type: d.url ? 'Moxfield' : 'My list',
        }))
      : db.rows
  const items = rows.filter(
    (d) =>
      (['all', 'saved'].includes(category) ||
        category === d.type ||
        (category === '60' && standardRow(d)) ||
        (category === 'pool' && d.size === 60 && d.standard)) &&
      (!q || filt([d.name, d.set, d.chief, d.type].join(' ')).includes(q)),
  )
  $('#summary').textContent = `${items.length.toLocaleString()} results   ·   ${db.status} ${db.date}`
  $('#results').innerHTML =
    items
      .slice(0, limit)
      .map(
        (d, i) => `<button data-do="review" data-key="${esc(d.id)}" class="deckTile">
    <span class="cover tone${(d.name.charCodeAt(0) + d.name.length) % 5}">${icon(d.chief ? 'crown' : 'layers', 25)}</span>
    <span class="dtext"><small>${esc(d.set)} · ${d.size ? d.size + ' cards' : d.contents ? 'Extras' : 'View list'}</small><strong>${esc(d.name)}</strong><span class="hint">${esc(d.chief || d.type)}</span></span>${icon('chevron-right')}</button>`,
      )
      .join('') ||
    `<div class="empty">${category === 'saved' ? 'Import or save a deck to see it here.' : 'No matching products. Try another category or a shorter name.'}</div>`
  $('#more').innerHTML = items.length > limit ? btn('more', 'Show more', 'chevron-down') : ''
}
export function shelf(m, onChoose, onCancel) {
  mode = m
  choose = onChoose
  cancel = onCancel
  category = m === 'commander' ? 'Commander Deck' : 'pool'
  query = ''
  limit = 24
  main.innerHTML = `<div class="stripe"><div>${btn('shelfExit', 'Back to table', 'arrow-left', 'link')}<h1>Deck library</h1></div>
    <div class="buttons">${btn('saved', 'My decks', 'bookmark')}${btn('import', 'Import deck', 'plus', 'gold')}</div></div>
    <div class="filters"><label>${icon('search')}<input id="find" type="search" aria-label="Search catalog" placeholder="Find a deck, leader or set code"></label>
    <select aria-label="Product type" id="cat"></select>${small('sync', 'Refresh catalog', 'refresh-cw', '', 'sync').replace('<button', '<button id="sync"')}</div>
    <div class="stripe thin"><small id="summary"></small><span class="hint">Products include packs and historical lists. Check format legality before play.</span></div>
    <div class="library" id="results"></div><div id="more"></div>`
  $('#find').oninput = (e) => {
    query = e.target.value
    limit = 24
    display()
  }
  $('#cat').onchange = (e) => {
    category = e.target.value
    limit = 24
    display()
  }
  filters()
  display()
}
function storeDeck(deck) {
  const id = sourceId.startsWith('mine-') ? sourceId : 'mine-' + crypto.randomUUID()
  const next = [{ id, d: deck }, ...saved.filter((x) => x.id !== id)]
  if (!save('decks', next)) return
  saved = next
  sourceId = id
  display()
  return true
}
function checks(d) {
  const msgs = []
  if (mode === 'commander' && d.leaders.length === 0)
    msgs.push('No leader marked. Choose a card below or use Edit to set multiple commanders.')
  if (mode === 'commander' && count(d) !== 100) msgs.push('This list differs from the 100-card preset.')
  if (mode === 'standard' && d.main.length < 60) msgs.push('Fewer than 60 mainboard cards.')
  if (mode === 'standard' && d.side.length > 15) msgs.push('Sideboard exceeds 15 cards.')
  return msgs.join(' ')
}
function preview(d, id = '') {
  current = d
  sourceId = id
  const mine = id.startsWith('mine-')
  const warnings = checks(d)
  const names = [...new Set([...d.main, ...d.leaders, ...d.side])]
  const indexed = names.filter((name) => info({ name, facts: d.facts?.[name] }).type).length
  const moxCount = names.filter((name) => d.facts?.[name]?.[6] === 'Moxfield').length
  const check = names.filter((n) => {
    const listed = formatStatus(n, mode)
    return listed ? listed !== 'Legal' : status(n, mode) !== 'listed'
  })
  const stats =
    db.localDate && names.length
      ? `<details><summary>${mode === 'standard' ? 'Standard' : 'Commander'} pool · ${names.length - check.length}/${names.length} names listed</summary>
    <p class="hint">Scryfall · Dec 30, 2026. Uses the MTGJSON product list for unknown names. Checks individual cards, including sideboards. Deck construction and interactions are separate.</p>
    ${check.length ? '<p class="hint">Verify these names individually · ' + check.map((n) => esc(n) + ' (' + esc(formatStatus(n, mode) || 'Check') + ')').join(', ') + '</p>' : ''}</details>`
      : ''

  dialog(
    d.title,
    `<div class="stripe thin"><span>${badge(count(d) + ' cards')} ${d.side.length ? badge(d.side.length + ' side') : ''}</span>${d.url ? btn('updateMox', 'Refresh from Moxfield', 'refresh-cw', 'link') : ''}</div>
    <div class="buttons">${btn('use', d.main.length ? 'Use deck' : 'Reference only', 'check', 'gold', '', d.main.length ? '' : 'disabled')}${btn('saveList', mine ? 'Saved' : 'Save', 'bookmark')}${btn('edit', 'Edit', 'pencil')}${small('export', 'Download as text', 'download')}${mine ? small('delete', 'Delete saved deck', 'trash-2') : ''}${getRow(id) ? small('reloadList', 'Request latest list from MTGJSON', 'refresh-cw') : ''}</div>
    ${warnings ? '<p class="warn">' + warnings + '</p>' : ''}
    ${stats}
    <p class="hint">${moxCount ? moxCount + ' names with Moxfield data · ' : ''}${indexed}/${names.length} names with card details. Select a name to inspect it here. ${mode === 'commander' ? 'Use the crown to assign a leader. ' : ''}${external('https://magic.wizards.com/en/banned-restricted-list', 'Check restrictions')}</p>
    <div class="entries">${zones
      .filter((z) => d[z].length)
      .map(
        (z) =>
          `<h3>${label[z]} · ${d[z].length}</h3>${group(d[z])
            .map(
              ([
                name,
                n,
              ]) => `<div><b>${n}</b>${btn('deckCard', esc(name), '', 'entryName', z + ':' + d[z].indexOf(name))}
      ${mode === 'commander' && ['main', 'leaders'].includes(z) ? small('chief', z === 'main' ? 'Set as commander' : 'Return to mainboard', 'crown', z + ':' + d[z].indexOf(name), z === 'leaders' ? 'lit' : '') : ''}</div>`,
            )
            .join('')}`,
      )
      .join('')}</div>`,
    true,
  )
}
function edit(deck = null) {
  if (!deck) sourceId = ''
  const initial = deck?.url || ''
  dialog(
    deck ? 'Edit deck' : 'Import a deck',
    `<div class="form">
    <label>Public Moxfield URL<div class="pair"><input type="url" autocomplete="off" id="url" placeholder="https://moxfield.com/decks/…" value="${esc(initial)}"><button id="fetch">Load URL</button></div></label>
    <div id="cached" hidden></div><div id="message" class="hint" role="status">Load a public deck or paste its export. Review cards and play here in Tidehall.</div>
    <label>Deck name<input id="title" maxlength="75" value="${esc(deck?.title)}" placeholder="My deck"></label>
    <label>Deck list<textarea spellcheck="false" rows="8" id="list" placeholder="Commander&#10;1 Leader name&#10;&#10;Deck&#10;12 Island&#10;1 Card name">${esc(deck ? plain(deck) : '')}</textarea></label>
    <p class="hint">Use quantity and name, one per line. Separate Commander, Deck and Sideboard with headings. Set codes and collector numbers are optional.</p>
    <div class="buttons"><input type="file" id="file" hidden accept=".txt,.json,.dec,text/plain,application/json">${btn('file', 'Open file', 'upload')}<button class="gold" id="read">Review deck</button></div></div>`,
    true,
  )
  const msg = $('#message'),
    url = $('#url'),
    list = $('#list'),
    name = $('#title'),
    file = $('#file')
  const load = $('#fetch')
  url.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      load.click()
    }
  }
  url.oninput = () => {
    const container = $('#cached')
    container.hidden = true
    try {
      const link = moxUrl(url.value).url
      const copy = [deck, read('chosen-' + mode), ...saved.map((x) => x.d)].find((d) => d?.url === link)
      if (!copy) return
      container.innerHTML =
        '<button type="button" class="link">Use saved copy · ' + esc(copy.title) + '</button>'
      container.hidden = false
      container.firstElementChild.onclick = () => preview(clean(copy))
    } catch {}
  }
  url.oninput()
  file.onchange = () =>
    safe(async () => {
      const f = file.files[0]
      if (!f) return
      if (f.size > 3e6) throw Error('Choose a text export under 3 MB.')
      list.value = await f.text()
      if (!name.value) name.value = f.name.replace(/\.[^.]+$/, '')
    })
  load.onclick = async () => {
    load.disabled = true
    const requestUrl = url.value
    msg.textContent = 'Requesting public deck…'
    try {
      const d = await importLink(url.value)
      if (!load.isConnected || !$('#modal').open || url.value !== requestUrl) {
        load.disabled = false
        return
      }
      preview(d)
    } catch (e) {
      msg.textContent = e.message + ' '
      try {
        msg.insertAdjacentHTML('beforeend', external(moxUrl(url.value).url, 'Open Moxfield'))
      } catch {}
      load.disabled = false
    }
  }
  $('#read').onclick = () =>
    safe(() => {
      if (!list.value.trim() && url.value.trim()) {
        load.click()
        return
      }
      if (/^\s*<\?xml|^\s*<Deck/i.test(list.value))
        throw Error('Choose the plain-text export instead of XML.')
      const out = parseList(list.value, name.value.trim())
      if (url.value.trim()) out.url = moxUrl(url.value).url
      if (deck?.facts && deck.url === out.url) {
        out.facts ||= Object.create(null)
        for (const name of new Set([...out.main, ...out.leaders, ...out.side])) {
          const prior = deck.facts[name]
          if (prior && prior[5] === (out.facts[name]?.[5] || '')) out.facts[name] = prior
        }
      }
      preview(out, sourceId)
    })
}
export function reviewDeck(m, deck, onChoose) {
  mode = m
  choose = onChoose
  preview(clean(deck))
}
export function quickImport(m, onChoose) {
  mode = m
  choose = onChoose
  edit()
}
Object.assign(handlers, {
  deckCard: async (key) => {
    const [z, i] = key.split(':')
    const name = current[z][Number(i)],
      c = { name, facts: current.facts?.[name] }
    const scroll = $('#modal').scrollTop
    const content = () => '<div class="bigFace">' + face(c, true) + '</div><div>' + statline(c) + '</div>'
    dialog(
      name,
      '<div id="deckView" class="lookRow">' +
        content() +
        '</div><div class="buttons"><button id="backDeck">Back to deck</button><button id="customDeckFace">Customize</button></div>',
      true,
    )
    $('#backDeck').onclick = () => {
      preview(current, sourceId)
      $('#modal').scrollTop = scroll
    }
    $('#customDeckFace').onclick = () => editFace(name, () => handlers.deckCard(key))
    const view = $('#deckView')
    await loaded
    if (!view.isConnected) return
    await findFacts(c)
    if (view.isConnected) view.innerHTML = content()
  },
  updateMox: async (_, el) => {
    const prior = current
    el.disabled = true
    try {
      const d = await importLink(prior.url)
      if (el.isConnected && $('#modal').open && current === prior) preview(d, sourceId)
    } catch (e) {
      if (el.isConnected) toast(e.message.split('. ')[0] + '. Kept the current deck.')
    } finally {
      el.disabled = false
    }
  },
  more: () => {
    limit += 36
    display()
  },
  sync: () => sync(true),
  saved: () => {
    category = 'saved'
    query = ''
    $('#find').value = ''
    filters()
    display()
  },
  review: async (id) => {
    const item = saved.find((d) => d.id === id)
    if (item) preview(clean(item.d), id)
    else {
      const d = await openRow(getRow(id))
      if ($('#results')) preview(d, id)
    }
  },
  reloadList: async () => {
    const row = getRow(sourceId)
    const d = await openRow(row, true)
    if (row.id === sourceId && $('#modal').open) preview(d, row.id)
  },
  chief: (key) => {
    const [z, i] = key.split(':')
    if (z === 'main') {
      const leader = current.main.splice(Number(i), 1)[0]
      current.main.push(...current.leaders)
      current.leaders = [leader]
    } else current.main.push(...current.leaders.splice(Number(i), 1))
    preview(current, sourceId.startsWith('mine-') ? sourceId : '')
  },
  use: () => setDeck(current),
  saveList: () => {
    if (storeDeck(current)) {
      preview(current, sourceId)
      toast('Saved on this device.')
    }
  },
  delete: () =>
    ask('Delete saved deck?', current.title, 'Delete', () => {
      const next = saved.filter((d) => d.id !== sourceId)
      if (save('decks', next)) {
        saved = next
        display()
      }
    }),
  edit: () => edit(current),
  import: () => edit(),
  file: () => $('#file').click(),
  export: () => getFile(current.title.replace(/[^\w -]/g, '_') + '.txt', plain(current)),
  shelfExit: () => cancel(),
})
