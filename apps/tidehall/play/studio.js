import { editCopy, pricesFor, copyAt } from './copies.js'
import { collectionTools, missingFrom } from './collection.js'
import { landOdds, deckChanges } from './analysis.js'
import { downloadCSV } from './csv.js'
import { compatiblePair, repairGroup } from './compat.js'
import { el, btn, read, save, symbols, iconBtn } from './text.js'
import { named, still } from './over.js'
import * as cards from './cards.js'
import * as lib from './decklib.js'
import { catalogue, inspect, checkDeck, options, replaceCard, zones, allNames, strict } from './compat.js'

const labels = { main: 'Main deck', side: 'Sideboard', leaders: 'Commander' }
const choices = (label, list, fn, current = '') =>
  el(
    'select',
    { 'aria-label': label, onchange: (e) => fn(e.target.value) },
    list.map((x) => {
      const [v, t] = Array.isArray(x) ? x : [x, x]
      return el('option', { value: v, selected: v === current }, t)
    }),
  )
const counts = (a) => a.reduce((m, n) => m.set(n, (m.get(n) || 0) + 1), new Map())
const price = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n)
const key = cards.key
export function sample(main, random = Math.random) {
  const a = main.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a.slice(0, 7)
}

export async function workshop(over, original, mode, first = null, tab = 'Build', collectionOnly = false) {
  let db
  try {
    db = await catalogue()
  } catch {
    over.toast('Could not load the card index. Reconnect and try again.')
    return
  }
  return new Promise((resolve) => {
    let d = structuredClone(original),
      issue = first,
      section = 'main',
      history = [],
      future = [],
      filter = {},
      limit = 15,
      seq = 0,
      alive = true
    const owned = read('th3:collection', {}),
      body = el('div.bench-body'),
      note = el('p.bench-note', { role: 'status' }),
      tabs = el('div.bench-tabs'),
      foot = el('div.bench-foot'),
      heading = el('h2')
    const finish = (v) => {
      alive = false
      shut()
      resolve(v)
    }
    const cancel = () => {
      if (!history.length || confirm('Discard unsaved deck changes?')) finish(null)
    }
    const shut = over.dialog(
      'workbench',
      el('div.bench', {}, el('header', {}, heading, iconBtn('close', 'Close deck builder', cancel)), tabs, body, note, foot),
      {
        label: 'Deck builder',
        dismiss: cancel,
      },
    )
    const inspectCard = (n) => over.inspect(named(n), { canChangeArt: true })
    const remember = () => {
      history.push(d)
      future.length = 0
    }
    const change = (next) => {
      remember()
      d = next
      issue = null
      if (tab !== 'Build') {
        filter = {}
        limit = 15
      }
      if (tab === 'Repair') issue = inspect(d, mode, db).issues[0] || null
      draw()
    }
    let refreshCounts
    const adjust = (zone, n, num) => {
      if (num > 0 && allNames(d).length >= 500) return over.toast('Up to 500 cards per deck.')
      const i = num < 0 ? d[zone].indexOf(n) : d[zone].length
      if (i >= 0) change(editCopy(d, zone, i, num > 0 ? n : null))
    }
    const updateOwned = (next) => {
      if (!save('th3:collection', next)) {
        over.toast('Could not save collection. Check browser storage.')
        return false
      }
      for (const k of Object.keys(owned)) delete owned[k]
      Object.assign(owned, next)
      refreshCounts?.()
      return true
    }
    const setOwned = (k, num) => {
      const next = { ...owned }
      if (num) next[k] = num
      else delete next[k]
      updateOwned(next)
    }
    function row(n, count, zone) {
      const r = db.get(key(n))
      return el(
        'div.bench-row',
        {},
        btn(n, () => inspectCard(n)),
        (zone === 'leaders' ||
          (mode === 'commander' &&
            zone === 'main' &&
            (d.leaders.length === 0 ? r?.leader : d.leaders.length === 1 && compatiblePair(r, db.get(key(d.leaders[0])))))) &&
          btn(zone === 'leaders' ? 'MD' : 'CMD', () => change(editCopy(d, zone, d[zone].indexOf(n), n, zone === 'leaders' ? 'main' : 'leaders')), {
            'aria-label': (zone === 'leaders' ? 'Move to main deck ' : 'Make commander ') + n,
            title: zone === 'leaders' ? 'Move to main deck' : 'Make commander',
          }),
        zone !== 'leaders' &&
          mode !== 'commander' &&
          btn(zone === 'main' ? 'SB' : 'MD', () => change(editCopy(d, zone, d[zone].indexOf(n), n, zone === 'main' ? 'side' : 'main')), {
            'aria-label': (zone === 'main' ? 'Board out ' : 'Board in ') + n,
            title: zone === 'main' ? 'Move to sideboard' : 'Move to main deck',
          }),
        el('small', {}, symbols(r?.cost || '')),
        btn('−', () => adjust(zone, n, -1), { 'aria-label': 'Remove ' + n }),
        el('b', {}, count),
        btn('+', () => adjust(zone, n, 1), { 'aria-label': 'Add ' + n }),
      )
    }
    const notice = (rep) => {
      const bad = el('div.checklist')
      if (rep.ok) bad.append(el('p.good', {}, 'No known incompatibilities · ' + allNames(d).length + ' cards checked'))
      else {
        bad.append(...rep.errors.map((e) => el('p.warn', {}, e)))
        for (const a of rep.issues)
          bad.append(
            btn(a.name + ' · ' + a.reason, () => {
              tab = 'Repair'
              issue = a
              filter = {}
              draw()
            }),
          )
      }
      return bad
    }
    function renderList() {
      const name = el('input', {
        'aria-label': 'Deck title',
        value: d.title,
        maxLength: 75,
        onchange: (e) => {
          const title = e.target.value.trim()
          if (title && title !== d.title) {
            remember()
            d = { ...d, title }
            heading.textContent = title
            refreshHistory()
          }
        },
      })
      return el(
        'div.bench-list',
        {},
        name,
        notice(inspect(d, mode, db)),
        mode === 'commander' && d.side.length > 0 && btn('Set aside sideboard', () => change({ ...d, side: [], copies: { ...d.copies, side: [] } })),
        d.planes?.length || d.schemes?.length ? btn('Set aside planes and schemes', () => change({ ...d, planes: [], schemes: [] })) : null,
        zones.map((z) =>
          z === 'leaders' && mode !== 'commander' && !d.leaders.length
            ? null
            : el(
                'section',
                {},
                el('h3', {}, labels[z] + ' · ' + d[z].length),
                [...counts(d[z])].map(([n, c]) => row(n, c, z)),
              ),
        ),
      )
    }
    function browser(repair, collect = false) {
      const report = repair ? inspect(d, mode, db) : null
      const grid = el('div.results'),
        line = el('p.bench-line', { role: 'status' })
      const input = el('input', {
        type: 'search',
        'aria-label': 'Search cards',
        placeholder: 'Name, subtype or keyword',
        value: filter.q || '',
        oninput: (e) => update('q', e.target.value),
      })
      let timer,
        round = 0,
        live = null
      function update(k, v) {
        live = null
        round++
        filter[k] = v
        limit = 15
        clearTimeout(timer)
        timer = setTimeout(search, 180)
      }
      const select = (k, title, names) => choices(title, [['', title], ...names], (v) => update(k, v), filter[k])
      const fields = el(
        'div.bench-filters',
        {},
        input,
        !collect &&
          !repair &&
          choices(
            'Add to',
            Object.entries(labels).filter(([z]) => (z !== 'leaders' || mode === 'commander') && (z !== 'side' || mode !== 'commander')),
            (v) => {
              section = v
              search()
            },
            section,
          ),
        select('type', 'Any type', ['Creature', 'Instant', 'Sorcery', 'Land', 'Artifact', 'Enchantment', 'Planeswalker', 'Battle']),
        select('color', 'Any color', [
          ['W', 'White'],
          ['U', 'Blue'],
          ['B', 'Black'],
          ['R', 'Red'],
          ['G', 'Green'],
          ['C', 'Colorless'],
        ]),
        select('mv', 'Mana value', ['0', '1', '2', '3', '4', '5', '6', ['7', '7+']]),
        select('sort', 'Best match', [
          ['name', 'Name A–Z'],
          ['cost', 'Lowest mana value'],
          ['copies', 'Most owned'],
        ]),
        select('rarity', 'Rarity', ['common', 'uncommon', 'rare', 'mythic']),
        el(
          'label',
          {},
          el('input', { type: 'checkbox', checked: !!filter.owned, onchange: (e) => update('owned', e.target.checked) }),
          collect ? ' Owned' : ' Copies available',
        ),
        btn('Search Scryfall', async () => {
          if (!input.value.trim()) {
            line.textContent = 'Type a name or a Scryfall query first.'
            input.focus()
            return
          }
          clearTimeout(timer)
          const id = ++round
          line.textContent = 'Looking up your query…'
          try {
            const hits = await cards.searchCards(input.value.trim())
            if (id !== round) return
            live = new Set(hits.map((c) => key(c.name)))
            search()
          } catch {
            if (id === round) line.textContent = 'Live search unavailable. Local filters still work.'
          }
        }),
        btn('Reset', () => {
          filter = {}
          limit = 15
          draw()
        }),
      )
      const top = el('div.bench-browser', {}, fields, line, grid)
      async function search() {
        if (!alive || !top.isConnected) return
        const my = ++round
        const suggested = repair && !Object.values(filter).some(Boolean)
        let rows = options(
          db,
          collect ? { main: [], leaders: [], side: [] } : d,
          collect ? 'sixty' : mode,
          repair ? issue : null,
          { ...filter, collect, zone: section, ...(live ? { q: '' } : {}), addLeader: !repair && !collect && section === 'leaders' },
          owned,
        )
        if (live) rows = rows.filter((r) => live.has(r.k))
        if (!collect && !repair && section === 'leaders')
          rows = rows.filter((r) => (d.leaders.length ? d.leaders.length === 1 && compatiblePair(r, db.get(key(d.leaders[0]))) : r.leader))

        if (filter.sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name))
        if (filter.sort === 'cost') rows.sort((a, b) => a.mv - b.mv || a.name.localeCompare(b.name))
        if (filter.sort === 'copies') rows.sort((a, b) => (owned[b.k] || 0) - (owned[a.k] || 0))
        const cap = suggested ? 5 : limit
        line.textContent = suggested ? 'Closest matches by role, cost and colors' : 'Searching…'
        let shown = rows.slice(0, cap),
          scanned = cap
        if (strict(mode) && !collect) {
          shown = []
          if (mode === 'standard' && !live && !filter.q && !filter.sort && !repair)
            rows.sort((a, b) => Number(b.legal?.[0] === 'L') - Number(a.legal?.[0] === 'L'))
          for (let at = 0; at < rows.length && at < Math.max(150, limit * 10) && shown.length < cap; at += 25) {
            const batch = rows.slice(at, at + 25)
            scanned = at + batch.length
            await cards.want(batch.map((r) => ({ name: r.name })))
            if (!top.isConnected || my !== round) return
            shown.push(
              ...batch.filter((r) => {
                const record = cards.find(r.name)
                return record?.legal?.[mode] === 'legal' && Date.now() - record.at <= 864e5
              }),
            )
            if (cards.status.offline) break
          }
          if (shown.length > cap) scanned = cap
          shown = shown.slice(0, cap)
        }
        if (!top.isConnected || my !== round) return
        const paint = () => {
          line.textContent = !shown.length
            ? strict(mode) && !collect && cards.status.offline
              ? 'Reconnect to verify format legality.'
              : 'No matches. Broaden the filters or check your connection.'
            : suggested
              ? 'Recommended replacements · ' + shown.length + ' matches'
              : shown.length + ' shown · search to narrow results'
          grid.replaceChildren(
            ...shown.map((r) => {
              const group = repair && repairGroup(d, mode, db, issue, report, r.name)
              const rec = cards.find(r.name)
              const face = rec || {
                name: r.name,
                colors: r.id,
                faces: [{ name: r.name, type: r.type + (r.sub ? ' — ' + r.sub : ''), cost: r.cost, text: r.keywords }],
              }
              const tile = el(
                'button.bench-card',
                { type: 'button', onclick: () => inspectCard(r.name), 'aria-label': 'Inspect ' + r.name },
                still(named(r.name, face)),
                el('strong', {}, r.name),
                el('small', {}, r.type, r.cost ? ' · ' : '', symbols(r.cost) || '', rec?.usd != null ? ' · ' + price(rec.usd) : ''),
              )
              const num = el('input', {
                type: 'number',
                min: 0,
                max: 9999,
                value: owned[r.k] || 0,
                'aria-label': 'Owned ' + r.name,
                onchange: (e) => {
                  const n = Math.max(0, Math.min(9999, Math.trunc(+e.target.value || 0)))
                  e.target.value = n
                  setOwned(r.k, n)
                },
              })
              return el(
                'section',
                {},
                tile,
                collect && r.reason && el('small', { title: r.reason }, 'Collection only'),
                collect
                  ? el('label', {}, 'Owned ', num)
                  : btn(repair ? 'Replace' : '+ Add', () => (repair ? change(replaceCard(d, issue, r.name)) : adjust(section, r.name, 1)), {
                      kind: repair ? 'main' : 'quiet',
                      'aria-label': (repair ? 'Replace with ' : 'Add card ') + r.name,
                    }),
                group &&
                  (!filter.owned || (owned[r.k] || 0) >= allNames(group.deck).filter((name) => key(name) === r.k).length) &&
                  btn('Replace all ' + group.count, () => change(group.deck), { 'aria-label': 'Replace all ' + group.count + ' with ' + r.name }),
              )
            }),
          )
          if ((!suggested || shown.length < cap) && rows.length > scanned)
            grid.append(
              btn('Show more', () => {
                limit += 15
                search()
              }),
            )
        }
        paint()
        if (shown.some((r) => !cards.find(r.name))) {
          await cards.want(shown.map((r) => ({ name: r.name })))
          if (top.isConnected && my === round && !grid.contains(document.activeElement)) paint()
        }
      }
      queueMicrotask(search)
      return top
    }
    function gallery() {
      const sections = el('div')
      const search = el('input', { type: 'search', placeholder: 'Card name, type or set code', 'aria-label': 'Filter deck gallery', oninput: paint })
      const report = inspect(d, mode, db)
      function paint() {
        const query = search.value.trim().toLowerCase()
        const requests = []
        const groups = []
        for (const z of zones) {
          const cardsByPrint = new Map()
          for (const [i, name] of d[z].entries()) {
            const r = db.get(key(name))
            const print = copyAt(d, z, i)
            const stamp = print ? print.join(' ').toUpperCase() : ''
            if (query && ![name, r?.type, r?.sub, stamp].some((t) => t?.toLowerCase().includes(query))) continue
            const id = JSON.stringify([name, stamp])
            const value = cardsByPrint.get(id) || { name, print, stamp, count: 0, i, r }
            value.count++
            const issue = report.issues.find((x) => x.zone === z && x.i === i)
            if (issue) value.issue = issue
            cardsByPrint.set(id, value)
          }
          if (!cardsByPrint.size) continue
          const list = [...cardsByPrint.values()].sort((a, b) => (a.r?.mv || 0) - (b.r?.mv || 0) || a.name.localeCompare(b.name))
          groups.push(
            el(
              'section',
              {},
              el('h3', {}, labels[z] + ' · ' + list.reduce((n, r) => n + r.count, 0)),
              el(
                'div.results',
                {},
                list.map(({ name, count, stamp, print, i, issue: problem, r }) => {
                  const [set, number] = print || []
                  requests.push({ name, set, number })
                  const prints = print ? new Map([[key(name), print]]) : undefined
                  const card = named(
                    name,
                    cards.find(name, set, number) || { colors: r?.id || '', faces: [{ name, type: r?.type || '', cost: r?.cost || '' }] },
                  )
                  return el(
                    'section',
                    {},
                    el(
                      'button.bench-card',
                      { type: 'button', onclick: () => over.inspect(card, { prints }), 'aria-label': 'Inspect ' + name + ' ' + stamp },
                      still(card, { prints }),
                      el('strong', {}, count + ' × ' + name),
                      el('small', {}, stamp || 'Default printing'),
                    ),
                    problem &&
                      btn('Repair', () => {
                        issue = problem
                        tab = 'Repair'
                        filter = {}
                        draw()
                      }),
                    el(
                      'div.row',
                      {},
                      z !== 'leaders' &&
                        mode !== 'commander' &&
                        btn(z === 'side' ? 'Board in' : 'Board out', () => change(editCopy(d, z, i, name, z === 'side' ? 'main' : 'side')), {
                          'aria-label': (z === 'side' ? 'Board in ' : 'Board out ') + name + ' ' + stamp,
                        }),
                      btn('−', () => change(editCopy(d, z, i, null)), { 'aria-label': 'Remove ' + name + ' ' + stamp }),
                    ),
                  )
                }),
              ),
            ),
          )
        }
        sections.replaceChildren(...(groups.length ? groups : [el('p', {}, 'No matching cards in this deck.')]))
        if (requests.length) cards.want(requests)
      }
      paint()
      return el('div', {}, el('div.bench-filters', {}, search), sections)
    }
    function formatReview() {
      const report = el('div', { role: 'status' })
      const selector = choices(
        'Check another format',
        Object.entries(lib.modes).map(([id, x]) => [id, x.name]),
        () => report.replaceChildren(),
        mode,
      )
      const button = btn('Check format', async () => {
        const value = selector.value,
          draft = d
        button.disabled = selector.disabled = true
        report.textContent = 'Checking the entire deck…'
        try {
          const checked = await checkDeck(draft, value)
          const errors = [...checked.errors, ...new Set(checked.issues.map((x) => x.name + ' · ' + x.reason))]
          report.replaceChildren(
            checked.ok
              ? el('p.good', {}, 'Passed · ' + lib.modes[value].name)
              : el(
                  'div.checklist',
                  {},
                  errors.map((x) => el('p.warn', {}, x)),
                ),
          )
        } catch {
          report.textContent = 'Check unavailable. Reconnect to verify this list.'
        } finally {
          button.disabled = selector.disabled = false
        }
      })
      return el(
        'details',
        {},
        el('summary', {}, 'Check another format'),
        el('p', {}, 'Check this draft without changing the table. Competitive checks require a connection.'),
        el('div.row', {}, selector, button),
        report,
      )
    }
    function stats() {
      const mana = Array(8).fill(0),
        colors = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 }
      for (const n of d.main) {
        const r = db.get(key(n))
        if (!r) continue
        if (!r.type.includes('Land')) mana[Math.min(7, Math.floor(r.mv))]++
        for (const c of r.id || 'C') colors[c]++
      }
      const chart = (title, a) =>
        el(
          'section.chart',
          {},
          el('h3', {}, title),
          Object.entries(a).map(([label, n]) =>
            el('div', {}, el('b', {}, label === '7' ? '7+' : label), el('progress', { max: Math.max(1, ...Object.values(a)), value: n }), el('span', {}, n)),
          ),
        )
      const quote = el('p', {}, 'Looking up USD prices…')
      const requests = pricesFor(d)
      const missing = missingFrom(d, owned)
      const extra = el('p')
      cards.quotes(requests).then((values) => {
        const prices = values.filter(Number.isFinite)
        const have = { ...owned }
        let cost = 0,
          unpriced = 0
        for (const [i, x] of requests.entries()) {
          const k = key(x.name)
          if (have[k]) have[k]--
          else if (values[i] != null) cost += values[i]
          else unpriced++
        }
        if (missing.length) extra.textContent = 'Missing copies · ' + price(cost) + ' priced' + (unpriced ? ' · ' + unpriced + ' unpriced' : '')
        quote.textContent = prices.length
          ? 'Estimated ' +
            price(prices.reduce((a, b) => a + b, 0)) +
            ' USD · ' +
            prices.length +
            ' of ' +
            requests.length +
            ' priced, including sideboard. Missing prices excluded.'
          : 'Prices unavailable. Reconnect to Scryfall and try again.'
      })
      return el(
        'div',
        {},
        el('div.charts', {}, chart('Mana curve · spells', mana), chart('Color identity · main deck', colors)),
        quote,
        el('p', {}, 'Multicolor cards count for each color. C means colorless. Prices follow the imported printing and finish where available.'),
        extra,
        formatReview(),
        missing.length > 0 &&
          btn('Download missing copies', () =>
            downloadCSV(
              missing.map((r) => [r.need - r.have, r.name]),
              'tidehall-missing.csv',
            ),
          ),
        el(
          'details',
          {},
          el('summary', {}, missing.length ? 'Missing from collection · ' + missing.length + ' cards' : 'All copies owned'),
          ...missing.map((r) => el('p', {}, r.need - r.have + ' × ' + r.name + ' · own ' + r.have + ' of ' + r.need)),
        ),
        el(
          'details',
          {},
          el('summary', {}, 'Printing breakdown'),
          ...[
            ...counts(
              requests.map((x) => x.name + ' · ' + (x.set ? x.set.toUpperCase() + ' ' + x.number + (x.finish ? ' · ' + x.finish : '') : 'Default printing')),
            ).entries(),
          ].map(([line, n]) => el('p', {}, n + ' × ' + line)),
        ),
      )
    }
    function hand() {
      const box = el('div.results.hand-sample'),
        msg = el('p')
      const deal = () => {
        const list = sample(d.main)
        msg.textContent = list.filter((n) => db.get(key(n))?.type.includes('Land')).length + ' lands · ' + list.length + ' cards'
        box.replaceChildren(...list.map((n) => el('button.bench-card', { type: 'button', onclick: () => inspectCard(n) }, still(named(n)), n)))
        cards.want(list.map((name) => ({ name })))
      }
      deal()
      const rows = d.main.map((name) => db.get(key(name)))
      const lands = rows.filter((r) => r?.type?.includes('Land')).length
      const odds = rows.every((r) => r?.type && r.type !== 'Card') ? landOdds(rows.length, lands) : []
      const chances = [
        ['0 lands', odds[0]],
        ['1 land', odds[1]],
        ['2–4 lands', odds[2] + odds[3] + odds[4]],
        ['5+ lands', odds[5] + odds[6] + odds[7]],
      ]
      return el(
        'div',
        {},
        el('div.row', {}, btn('Draw again', deal, { kind: 'main' }), msg),
        box,
        odds.length
          ? el(
              'section',
              {},
              el('h3', {}, 'Opening seven · ' + lands + ' lands in ' + rows.length + ' main cards'),
              el(
                'div.odds',
                {},
                chances.map(([label, chance]) =>
                  el('div', {}, el('small', {}, label), el('b', {}, (chance * 100).toFixed(1) + '%'), el('progress', { value: chance, max: 1 })),
                ),
              ),
              el('small', {}, 'Before mulligans. Counts cards marked Land in the index, excluding the command zone and sideboard.'),
            )
          : el('p', {}, 'Add at least seven main cards with known types to see opening odds.'),
      )
    }
    const undo = btn('Undo', () => rewind(history, future))
    const redo = btn('Redo', () => rewind(future, history))
    function refreshHistory() {
      undo.disabled = !history.length
      redo.disabled = !future.length
    }
    function rewind(from, to) {
      if (!from.length) return
      to.push(d)
      d = from.pop()
      issue = null
      draw()
    }
    function draw() {
      const id = ++seq
      heading.textContent = collectionOnly ? 'My collection' : d.title
      tabs.hidden = collectionOnly
      tabs.style.display = collectionOnly ? 'none' : ''
      tabs.replaceChildren(
        ...['Build', 'Gallery', 'Repair', 'Analysis', 'Opening hand', 'Collection', 'Versions'].map((t) =>
          btn(
            t,
            () => {
              tab = t
              filter = {}
              limit = 15
              draw()
            },
            { 'aria-pressed': String(tab === t) },
          ),
        ),
      )
      if (tab === 'Build') body.replaceChildren(el('div.bench-split', {}, renderList(), browser(false)))
      if (tab === 'Repair') {
        const report = inspect(d, mode, db)
        issue = issue || report.issues[0]
        body.replaceChildren(
          issue
            ? el(
                'div',
                {},
                el('h3', {}, 'Replace ' + issue.name),
                el('p', {}, labels[issue.zone] + ' · ' + issue.reason + '. Search below to choose your own.'),
                browser(true),
              )
            : notice(report),
        )
        if (!issue && strict(mode))
          checkDeck(d, mode).then((rep) => {
            if (seq === id && alive) body.replaceChildren(notice(rep))
          })
      }
      if (tab === 'Gallery') body.replaceChildren(gallery())
      if (tab === 'Analysis') body.replaceChildren(stats())
      if (tab === 'Opening hand') body.replaceChildren(hand())
      if (tab === 'Collection') {
        const tools = collectionTools(owned, d, db, updateOwned, draw, over)
        refreshCounts = tools.refresh
        body.replaceChildren(tools.node, browser(false, true))
      }
      tabs.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      if (tab === 'Versions') {
        const old = read('th3:versions:' + d.id, [])
        body.replaceChildren(
          el('p', {}, 'Saving changes keeps the previous 12 versions. Restore a draft here, then save to keep it.'),
          ...old.map((v) => {
            const diffs = deckChanges(d, v.d)
            return el(
              'section.version-row',
              {},
              btn(new Date(v.at).toLocaleString() + ' · ' + v.d.title + ' · ' + v.d.main.length + ' main', () => {
                tab = 'Build'
                change(lib.tidy({ ...v.d, id: d.id }))
              }),
              diffs.length
                ? el(
                    'details',
                    {},
                    el('summary', {}, 'Preview changes · ' + diffs.length),
                    diffs.map((r) => el('p', {}, labels[r.zone] + ' · ' + (r.count > 0 ? '+' : '') + r.count + ' ' + r.name + ' ' + r.print)),
                  )
                : el('small', {}, 'Same main deck, commanders and sideboard'),
            )
          }),
        )
      }
      note.textContent = d.main.length + ' main · ' + d.leaders.length + ' commanders · ' + d.side.length + ' sideboard'
      const commit = async (persist) => {
        if (!d.main.length) return over.toast('Add cards first.')
        try {
          const next = lib.tidy(d)
          if (persist) finish(lib.saveDeck(next))
          else finish(next)
        } catch (e) {
          over.toast(e.message)
        }
      }
      foot.replaceChildren(
        btn('Cancel', cancel),
        undo,
        redo,
        btn('Choose another deck', () => finish('switch')),
        btn(d.id?.startsWith('mine-') ? 'Save changes' : 'Save to my decks', () => commit(true)),
        btn('Use changes', () => commit(false), { kind: 'main' }),
      )
      refreshHistory()
      if (collectionOnly) {
        foot.replaceChildren(btn('Done', cancel, { kind: 'main' }))
        note.textContent = 'Quantities are saved automatically in this browser.'
      }
      body.scrollTop = 0
    }
    draw()
  })
}
