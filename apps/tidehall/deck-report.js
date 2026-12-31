import { esc, getFile, icon, read, save, safe, toast } from './ui.js'
import { catalog, loaded } from './paper.js'
import { label } from './decks.js'

const panels = new WeakMap()
const count = (n, what) => n + ' ' + what + (n === 1 ? '' : 's')
const format = (mode) => (mode === 'commander' ? 'Commander' : 'Standard')
const savedOption = () => read('checkNewNames', false) === true
const scope = 'Players resolve effects. Matching keywords cannot verify abilities or interactions.'

export function headline(r) {
  const parts = []
  if (!r.available) parts.push('Snapshot unavailable')
  if (r.fresh.length)
    parts.push(
      'New keyword' +
        (r.fresh.length === 1 ? '' : 's') +
        ' · ' +
        r.fresh
          .slice(0, 3)
          .map((k) => k.tag)
          .join(', ') +
        (r.fresh.length > 3 ? '…' : ''),
    )
  if (r.missing.length) parts.push(count(r.missing.length, 'missing record'))
  const issues = r.flagged.flatMap((c) => c.issues)
  if (issues.some((i) => i.startsWith('Format'))) parts.push('Check format')
  if (issues.some((i) => i.startsWith('Only in') || i.startsWith('Keywords changed')))
    parts.push('Keyword changes')
  if (issues.includes('New card since snapshot')) parts.push('New card data')
  if (issues.includes('Live match unavailable')) parts.push('Live match unavailable')
  return (
    parts.join(' · ') || count(r.rows.length, 'name') + ' matched · ' + count(r.keywords.length, 'keyword')
  )
}

function issueRequest(r) {
  const items = r.flagged.map((c) => '- ' + c.name + ' — ' + c.issues.join(' / '))
  return [
    'Tidehall deck check · ' + format(r.mode),
    'Reference snapshot · ' + (r.available ? r.edition : 'unavailable'),
    'Please review the reference data and add tests for any new labels before updating support.',
    ...r.fresh.map((t) => 'New keyword · ' + t.tag + ' — ' + t.cards.join(', ')),
    ...items,
    scope,
  ].join('\n')
}

function downloads(r) {
  return JSON.stringify(
    {
      version: 1,
      format: r.mode,
      snapshot: r.available ? r.edition : null,
      automatedEffects: false,
      notes: scope,
      newKeywords: r.fresh.map((t) => t.tag),
      keywords: r.keywords,
      cards: r.rows,
    },
    null,
    2,
  )
}
function groupText(c) {
  return Object.entries(c.sections)
    .map(([z, n]) => label[z] + (n > 1 ? ' × ' + n : ''))
    .join(' · ')
}
function item(c) {
  return (
    '<li><strong>' +
    esc(c.name) +
    '</strong><small>' +
    esc(
      [groupText(c), c.source === 'Missing' ? '' : c.source, c.status === 'Legal' ? c.status : '']
        .filter(Boolean)
        .join(' · '),
    ) +
    '</small>' +
    '<span>' +
    esc(c.labels.join(' · ') || 'No keyword labels') +
    '</span>' +
    c.issues.map((i) => '<b>' + esc(i) + '</b>').join('') +
    '</li>'
  )
}
function keyword(t) {
  return (
    '<li><strong>' +
    esc(t.tag) +
    '</strong><small>' +
    (t.known === false ? 'New to snapshot' : t.known ? 'In snapshot' : 'Snapshot unavailable') +
    ' · ' +
    count(t.cards.length, 'card') +
    '</small><span>' +
    t.cards.map(esc).join(', ') +
    '</span></li>'
  )
}
function render(el, report) {
  const state = panels.get(el)
  if (!state || !el.isConnected) return
  const { deck, mode, preview, inspect } = state
  const r = report || catalog.scan(deck, mode)
  state.onReport?.(r)
  const live = r.rows.filter((c) => c.source === 'Live').length
  const action = preview ? 'Details' : 'View report'
  const panelTitle = state.title || 'Deck check'
  const expanded = preview && state.open
  const status = r.review ? 'Needs review' : 'Manual effects'
  el.innerHTML =
    '<div class="dcSummary ' +
    (r.review ? 'dcWarn' : '') +
    '"><div><strong>' +
    esc(panelTitle) +
    ' · ' +
    esc(status) +
    '</strong>' +
    '<span>' +
    esc(headline(r)) +
    (state.busy ? ' · Refreshing…' : '') +
    '</span>' +
    (preview ? '<small>' + scope + '</small>' : '') +
    '</div>' +
    '<button class="compact" type="button" data-dc="show" ' +
    (preview ? 'aria-expanded="' + !!expanded + '"' : '') +
    '>' +
    icon(expanded ? 'chevron-down' : 'search', 15) +
    (expanded ? 'Hide' : action) +
    '</button></div>'
  const show = el.querySelector('[data-dc=show]')
  show.onclick = () =>
    safe(() => {
      if (!preview) return inspect()
      state.open = !state.open
      render(el)
      el.querySelector('[data-dc=show]').focus({ preventScroll: true })
    })
  if (!expanded) return
  el.insertAdjacentHTML(
    'beforeend',
    `<section class="dcBody">
    <div class="dcCounts">
      <div><strong>${r.rows.length - r.missing.length}/${r.rows.length}</strong>Names matched</div>
      <div><strong>${r.keywords.length}</strong>Keyword labels</div>
      <div><strong>${r.flagged.length}</strong>Need review</div>
    </div>
    <small>Scryfall · ${esc(r.available ? r.edition : 'Snapshot unavailable')}${live ? ' · ' + live + ' refreshed in this tab' : ''}. ${format(mode)} flags cover individual cards. A card can have effects without keywords.</small>
    <div class="dcFilters"><select aria-label="Show deck check results" data-dc="view">
       <option value="flagged">Needs review (${r.flagged.length})</option><option value="keywords">Keywords (${r.keywords.length})</option>
       <option value="rows">All names (${r.rows.length})</option></select>
       <input type="search" data-dc="filter" placeholder="Find a card or keyword" aria-label="Filter deck check"></div>
    <ul class="dcList" tabindex="0" aria-label="Deck check results"></ul>
    <div class="dcControls">
      <button type="button" class="compact" data-dc="refresh" ${state.busy ? 'disabled' : ''}>${icon('refresh-cw', 15)}Refresh from Scryfall</button>
      <button type="button" class="compact" data-dc="export">${icon('download', 15)}Save report</button>
      ${r.review ? '<button class="compact" type="button" data-dc="request">Copy update request</button>' : ''}
    </div>
    <small>Refresh sends card names to Scryfall. ${r.review ? 'The update request lists flagged cards and issues. Nothing is posted.' : ''}</small>
    <label class="dcOpt"><input type="checkbox" ${savedOption() ? 'checked' : ''} data-dc="auto">Automatically look up missing names in decks I open on this device</label>
    <div class="dcMessage" role="status">${esc(state.message || '')}</div>
    ${r.review ? '<small>Use Edit to fix names or choose another deck. Send the update request to your developer for review.</small>' : ''}
  </section>`,
  )
  const query = (s) => el.querySelector('[data-dc="' + s + '"]')
  const view = query('view'),
    filter = query('filter'),
    list = el.querySelector('.dcList')
  view.value = state.view || (r.flagged.length ? 'flagged' : r.keywords.length ? 'keywords' : 'rows')
  filter.value = state.filter || ''
  const redraw = () => {
    const words = view.value === 'keywords'
    const q = filter.value.toLowerCase().trim()
    const rows = r[view.value].filter(
      (c) =>
        !q ||
        (words ? [c.tag, ...c.cards] : [c.name, ...c.labels, ...c.issues])
          .join(' ')
          .toLowerCase()
          .includes(q),
    )
    list.innerHTML =
      rows.map(words ? keyword : item).join('') ||
      '<li>' +
        (q
          ? 'No matches in this group.'
          : words
            ? 'No keyword labels. Effects may still apply.'
            : 'No entries in this group.') +
        '</li>'
    list.scrollTop = 0
  }
  view.onchange = () => {
    state.view = view.value
    redraw()
  }
  filter.oninput = () => {
    state.filter = filter.value
    redraw()
  }
  redraw()
  query('export').onclick = () => getFile('Tidehall-deck-check.json', downloads(r))
  if (query('request'))
    query('request').onclick = async () => {
      const msg = issueRequest(r)
      try {
        await navigator.clipboard.writeText(msg)
        toast('Update request copied. Review before sharing.')
      } catch {
        getFile('Tidehall-update-request.txt', msg)
      }
    }
  query('refresh').onclick = () => refresh(el, false)
  query('auto').onchange = (e) => {
    if (!save('checkNewNames', e.target.checked)) {
      e.target.checked = savedOption()
      return
    }
    if (e.target.checked && r.available && r.missing.length) refresh(el, true)
  }
}

async function refresh(el, automatic) {
  const state = panels.get(el)
  if (!state || state.busy) return
  const r = catalog.scan(state.deck, state.mode)
  const names = automatic ? r.missing : r.rows.map((c) => c.name)
  if (!names.length) return
  state.busy = true
  state.message = 'Checking ' + count(names.length, 'name') + '…'
  render(el)
  try {
    if (!navigator.onLine) throw Error()
    const left = await catalog.refresh(names, automatic)
    state.message = left.length
      ? count(left.length, 'name') + ' could not be refreshed. Review the available data.'
      : 'Updated ' + count(names.length, 'name') + ' in this tab.'
    state.view = ''
    state.filter = ''
  } catch (e) {
    state.message = e.message?.startsWith('Scryfall paused')
      ? e.message
      : 'Refresh incomplete. Check your connection or review the available data.'
  } finally {
    state.busy = false
    redrawChecks()
  }
}

export function redrawChecks() {
  for (const el of document.querySelectorAll('.deckCheck')) if (panels.get(el)?.ready) render(el)
}

export async function mountCheck(el, deck, mode, options = {}) {
  if (!el || !deck) return
  const state = { deck, mode, ...options }
  panels.set(el, state)
  el.textContent = 'Checking deck…'
  await loaded
  if (!el.isConnected || panels.get(el) !== state) return
  state.ready = true
  const r = catalog.scan(deck, mode)
  state.open = options.expand || r.review
  render(el, r)
  if ((options.preview || options.auto) && savedOption() && r.available && r.missing.length)
    await refresh(el, true)
}
