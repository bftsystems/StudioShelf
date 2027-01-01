import { paperEmpower } from './empower-list.js'
import { checkSources } from './build.js'
import { version, archived, sources } from './release.js'
import { printLines, editCopy } from './copies.js'
import { workshop } from './studio.js'
import { checkDeck, catalogue, inspect } from './compat.js'
// Choosing a deck: ready-made decks shown by the card on the box, your own
// decks, pasting a list, and a close look before you sit down with one.
import { el, btn, iconBtn, icon, plural, symbols } from './text.js'
import { still, named } from './over.js'
import * as lib from './decklib.js'
import * as cards from './cards.js'
import { fold } from './names.js'

/** A picture of a deck: its commander, or the card that stands for it. */
export function boxOf(deck, opts = {}) {
  const [first, second] = deck?.leaders?.length ? deck.leaders : [lib.faceCard(deck || {})]
  const print = (n) => deck.prints?.[n]
  const list = [first, second].filter(Boolean)
  cards.want(list.map((name) => ({ name, set: print(name)?.[0], number: print(name)?.[1] })))
  return el(
    'div.deck-box' + (list.length > 1 ? '.pair' : ''),
    {},
    list.map((n) => liveCard(n, deck, opts)),
  )
}
// Rebuilds the drawn face once the card's type and text are known.
function liveCard(name, deck) {
  const holder = el('div.live')
  const prints = new Map(Object.entries(deck?.prints || {}).map(([n, p]) => [cards.key(n), p]))
  const draw = () => holder.replaceChildren(still(named(name, cards.find(name)), { prints }))
  draw()
  if (!cards.find(name)) {
    const off = cards.onCards(() => {
      if (cards.find(name)) {
        off()
        draw()
      }
    })
  }
  return holder
}

export const newDeck = (over, mode) =>
  workshop(over, { title: 'New deck', main: [], leaders: [], side: [], planes: [], schemes: [], tokens: [], prints: {} }, mode)

/** Opens the library over the page. Resolves with a deck, or null. */
export function openLibrary(over, { mode, title = 'Choose a deck' }) {
  return new Promise((resolve) => {
    let tab = 'ready'
    let q = ''
    let limit = 36
    const grid = el('div.shelf')
    const tabs = el('div.segments')
    const search = el('input', {
      type: 'search',
      placeholder: mode === 'commander' ? 'Deck or commander' : 'Deck name',
      'aria-label': 'Search decks',
      oninput: (e) => {
        q = fold(e.target.value)
        limit = 36
        draw()
      },
    })
    const done = (deck) => {
      watch.disconnect()
      shut()
      resolve(deck)
    }
    const watch = new IntersectionObserver(
      (seen) => {
        for (const s of seen)
          if (s.isIntersecting) {
            watch.unobserve(s.target)
            s.target.fill?.()
          }
      },
      { root: grid, rootMargin: '300px' },
    )
    const tile = (label, note, load, open) => {
      const pic = el('div.pic')
      const n = el('button.tile', { type: 'button', onclick: open }, pic, el('b', {}, label), note && el('small', {}, note))
      n.fill = async () => {
        const d = await load()
        pic.replaceChildren(boxOf(d))
        try {
          const rep = inspect(d, mode, await catalogue())
          if (!rep.ok) n.append(el('small.warn', {}, 'Review before play'))
        } catch {
          /* The deck sheet will provide retry controls. */
        }
      }
      watch.observe(n)
      return n
    }
    const look = async (deck) => {
      const got = await deckSheet(over, deck, mode)
      if (got === 'changed') draw()
      else if (got && got !== 'switch') done(got)
    }
    const draw = async () => {
      tabs.replaceChildren(
        ...[
          ['ready', 'Browse decks'],
          ['mine', 'My decks'],
        ].map(([k, t]) =>
          el('button' + (tab === k ? '.on' : ''), { type: 'button', 'aria-pressed': tab === k, onclick: () => ((tab = k), (limit = 36), draw()) }, t),
        ),
      )
      if (tab === 'mine') {
        const list = lib
          .myDecks()
          .filter((d) => (mode === 'commander' ? d.leaders.length : !d.leaders.length) && (!q || fold(d.title + d.leaders.join()).includes(q)))
        grid.replaceChildren(
          el(
            'button.tile.add',
            { type: 'button', onclick: () => importDeck(over, mode).then((d) => d && look(d)) },
            el('div.pic', {}, icon('plus', 34)),
            el('b', {}, 'Bring in a deck'),
            el('small', {}, 'Paste a list or a link'),
          ),
          ...list.map((d) =>
            tile(
              d.title,
              d.leaders.join(', ') || plural(lib.size(d), 'card'),
              async () => d,
              () => look(d),
            ),
          ),
        )
        return
      }
      const rows = (await lib.readyMade(mode)).filter((r) => !q || fold([r.name, r.chief, r.set, r.type, r.date].join(' ')).includes(q))
      grid.replaceChildren(
        ...rows.slice(0, limit).map((r) =>
          tile(
            r.name,
            r.chief ? `${r.chief.replace(/ · /g, ' and ')}, ${r.date.slice(0, 4)}` : `${r.type.replace(/ Deck$/, '')}, ${r.date.slice(0, 4)}`,
            () => lib.openReady(r),
            async () => look(await lib.openReady(r)),
          ),
        ),
        rows.length > limit
          ? el(
              'div.more',
              {},
              btn('Show more decks', () => ((limit += 60), draw())),
            )
          : '',
        rows.length ? '' : el('p.nothing', {}, 'No deck by that name. Try a commander, or bring in your own list.'),
      )
    }
    const build = async () => {
      const d = await newDeck(over, mode)
      if (d && d !== 'switch') look(d)
    }
    const shut = over.dialog(
      'library',
      el(
        'div.library-in',
        {},
        el(
          'header',
          {},
          el('h2', {}, title),
          iconBtn('close', 'Close', () => done(null)),
        ),
        el(
          'div.finder',
          {},
          tabs,
          search,
          btn('Build a deck', build),
          btn('Rules coverage', () => coverage(over)),
          btn('Bring in a deck', () => importDeck(over, mode).then((d) => d && look(d)), {}, 'plus'),
        ),
        grid,
      ),
      { dismiss: () => done(null), label: title },
    )
    draw()
  })
}

const order = ['Commander', 'Sideboard', 'Creature', 'Planeswalker', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Battle', 'Land', 'Other']
/** A deck laid open: what is in it, what to know, and "Play this deck". */
export function deckSheet(over, deck, mode, { choose = 'Play this deck' } = {}) {
  return new Promise((resolve) => {
    let mine = deck.id?.startsWith('mine-')
    const list = el('div.contents')
    const flags = el('div.flags')
    const ok = btn(
      choose,
      () => {
        if (!ok.disabled) done(deck)
      },
      { kind: 'main', disabled: true },
    )
    const tools = el('div.acts')
    const done = (v) => {
      closed = true
      clearTimeout(late)
      off()
      shut()
      resolve(v)
    }
    const draw = () => {
      const cover = list.closest('.deckview-in')?.querySelector('.cover-side')
      if (cover) {
        cover.querySelector('h2').textContent = deck.title
        cover.querySelector('p').textContent = plural(lib.size(deck), 'card')
        if (cover.dataset.face !== lib.faceCard(deck)) {
          cover.dataset.face = lib.faceCard(deck)
          cover.firstChild.replaceWith(boxOf(deck))
        }
      }
      const by = new Map(order.map((o) => [o, new Map()]))
      const put = (group, n) => by.get(group).set(n, (by.get(group).get(n) || 0) + 1)
      for (const n of deck.leaders) put('Commander', n)
      for (const n of deck.side || []) put('Sideboard', n)
      for (const n of deck.main) {
        const type = cards.faceOf(cards.find(n), n)?.type || ''
        put(order.slice(1).find((t) => (t === 'Land' ? /Land/.test(type) && !/Creature/.test(type) : type.includes(t))) || 'Other', n)
      }
      list.replaceChildren(
        ...[...by]
          .filter(([, m]) => m.size)
          .map(([group, m]) =>
            el(
              'section',
              {},
              el(
                'h4',
                {},
                `${group === 'Sideboard' ? 'Sideboard' : group === 'Other' ? 'Cards' : group === 'Sorcery' ? 'Sorceries' : group === 'Commander' ? (m.size > 1 ? 'Commanders' : 'Commander') : group + 's'}, ${[...m.values()].reduce((s, n) => s + n, 0)}`,
              ),
              [...m]
                .sort(([a], [b]) => (cards.find(a)?.value || 0) - (cards.find(b)?.value || 0) || a.localeCompare(b))
                .map(([n, k]) =>
                  el(
                    'button.entry',
                    {
                      type: 'button',
                      onclick: () => over.inspect(named(n, cards.find(n)), { canChangeArt: true }),
                      onpointerenter: (e) => e.pointerType === 'mouse' && over.hover(named(n, cards.find(n)), { x: e.clientX, w: innerWidth }),
                      onpointerleave: () => over.hoverEnd(),
                    },
                    el('i', {}, k > 1 ? String(k) : ''),
                    el('span', {}, n),
                    el('em', {}, symbols(cards.faceOf(cards.find(n), n)?.cost || '')),
                  ),
                ),
            ),
          ),
      )
    }
    const setLeader = async () => {
      const db = await catalogue()
      const legends = [...new Set(deck.main)].filter((n) => {
        const rec = db.get(cards.key(n))
        return rec?.leader || rec?.background
      })
      if (!legends.length) return over.toast('No eligible commanders found in the main deck. Open Deck builder to add one.')
      return (
        legends.length &&
        over
          .pick({
            title: 'Who leads this deck?',
            list: legends.map((n) => ({ ...named(n, cards.find(n)), id: n })),
            min: 1,
            max: 2,
            confirm: 'Make commander',
            cancel: 'Cancel',
            peek: false,
          })
          .then((got) => {
            if (!got) return
            for (const name of deck.leaders) deck = editCopy(deck, 'leaders', 0, name, 'main')
            for (const name of got) deck = editCopy(deck, 'main', deck.main.indexOf(name), name, 'leaders')
            draw()
            judge()
          })
      )
    }
    let round = 0,
      closed = false
    const build = async (issue, tab) => {
      const next = await workshop(over, deck, mode, issue, issue ? 'Repair' : tab || 'Build')
      if (!next) return
      if (next === 'switch') return done('switch')
      deck = next
      mine = deck.id?.startsWith('mine-')
      drawTools()
      draw()
      judge()
      cards.want(lib.names(deck).map((name) => ({ name })))
    }
    const judge = async () => {
      const current = ++round
      ok.disabled = true
      flags.replaceChildren(el('p', {}, 'Checking your cards…'))
      try {
        const report = await checkDeck(deck, mode)
        if (round !== current || closed) return
        ok.disabled = !report.ok
        const summary = el('strong.' + (report.ok ? 'good' : 'warn'), {}, report.ok ? 'No known incompatibilities' : 'Changes required before play')
        const copy = btn('Copy report', async () => {
          const lines = [
            'Tidehall · ' + report.version + ' · ' + mode,
            ...report.errors,
            ...report.issues.map((x) => x.zone + ' · ' + x.name + ' — ' + x.reason),
          ]
          try {
            await navigator.clipboard.writeText(lines.join('\n'))
            over.toast('Copied. Only affected cards and check results are included.')
          } catch {
            flags.append(el('textarea', { readOnly: true, value: lines.join('\n') }))
          }
        })
        const repairs = report.issues.slice(0, 8).map((x) =>
          el(
            'div',
            {},
            el('p', {}, x.name + ' · ' + x.reason),
            btn('Replace card', () => build(x), { 'aria-label': 'Replace ' + x.name }),
          ),
        )
        flags.replaceChildren(
          summary,
          ...report.errors.map((t) => el('p', {}, t)),
          ...repairs,
          ...(report.issues.length > 8 ? [el('p', {}, report.issues.length - 8 + ' more to repair')] : []),
          ...(!report.ok ? [btn('Choose another deck', () => done('switch')), btn('Check again', judge), copy] : []),
        )
        if (deck.planes?.length || deck.schemes?.length)
          flags.append(
            btn('Set aside planes and schemes', () => {
              deck = { ...deck, planes: [], schemes: [] }
              draw()
              judge()
            }),
          )
        if (mode === 'commander') flags.append(btn('Choose commander', setLeader))
        if (mode === 'sixty') for (const t of lib.notes(deck, mode)) if (!/^No commander/.test(t)) flags.append(el('p', {}, t))
      } catch (e) {
        if (current === round) flags.replaceChildren(el('p', {}, 'Card checks unavailable. Reconnect before playing.'), btn('Try again', judge))
      }
    }
    const drawTools = () =>
      tools.replaceChildren(
        ok,
        btn('Deck builder', () => build()),
        btn('Analysis & prices', () => build(null, 'Analysis')),
        ...(mine ? [btn('Deck versions', () => build(null, 'Versions'))] : []),
        btn('Export list', () => {
          const a = el('a', {
            download: (deck.title.replace(/[^\w -]/g, '') || 'Tidehall') + '.txt',
            href: URL.createObjectURL(new Blob([listText(deck)], { type: 'text/plain' })),
          })
          a.click()
          setTimeout(() => URL.revokeObjectURL(a.href), 1500)
        }),
        mine
          ? btn('Edit list', () => importDeck(over, mode, deck).then((d) => d && ((deck = d), draw(), judge())))
          : btn('Save to my decks', () => {
              deck = lib.saveDeck(deck)
              mine = true
              drawTools()
              over.toast('Saved to your decks.')
            }),
        mine
          ? btn('Remove', () => {
              if (!confirm('Remove this saved deck?')) return
              lib.removeDeck(deck.id)
              done('changed')
            })
          : '',
      )
    const shut = over.dialog(
      'deckview',
      el(
        'div.deckview-in',
        {},
        el('div.cover-side', {}, boxOf(deck), el('h2', {}, deck.title), el('p', {}, plural(lib.size(deck), 'card')), tools, flags),
        list,
        iconBtn('close', 'Close', () => done(null)),
      ),
      { dismiss: () => done(null), label: deck.title },
    )
    const off = cards.onCards(() => {
      draw()
      clearTimeout(late)
      if (mode === 'commander' && ok.disabled === false) late = setTimeout(judge, 180)
    })
    let late = 0
    drawTools()
    draw()
    judge()
    cards.want(lib.names(deck).map((name) => ({ name, set: deck.prints?.[name]?.[0], number: deck.prints?.[name]?.[1] })))
  })
}

export const listText = (d) => {
  return [
    ...(d.leaders.length ? ['Commander', ...printLines(d, 'leaders'), ''] : []),
    'Deck',
    ...printLines(d, 'main'),
    ...['side', 'planes', 'schemes', 'tokens'].flatMap((k) => (d[k]?.length ? ['', k === 'side' ? 'Sideboard' : k, ...printLines(d, k)] : [])),
  ].join('\n')
}
/** Paste a list, open a file, or try a Moxfield link. */
export function importDeck(over, mode, deck = null) {
  return new Promise((resolve) => {
    const say = el('p.note', { role: 'status' })
    const link = el('input', { type: 'url', placeholder: 'https://moxfield.com/decks/…', 'aria-label': 'Moxfield link', value: deck?.url || '' })
    const title = el('input', { type: 'text', maxLength: 75, placeholder: 'My deck', 'aria-label': 'Deck name', value: deck?.title || '' })
    const area = el('textarea', {
      rows: 10,
      spellcheck: false,
      'aria-label': 'Deck list',
      placeholder: mode === 'commander' ? 'Commander\n1 Hakbal of the Surging Soul\n\nDeck\n1 Sol Ring\n12 Island' : 'Deck\n4 Lightning Bolt\n20 Mountain',
      value: deck ? listText(deck) : '',
    })
    const file = el('input', {
      type: 'file',
      hidden: true,
      accept: '.txt,.dec,.json,.csv,text/csv,text/plain,application/json',
      onchange: async () => {
        const f = file.files[0]
        if (!f) return
        if (f.size > 3e6) {
          say.textContent = 'Use a file under 3 MB.'
          return
        }
        area.value = await f.text()
        title.value ||= f.name.replace(/\.[^.]+$/, '')
      },
    })
    const done = (v) => {
      shut()
      resolve(v)
    }
    const finish = (d) => {
      if (deck?.id?.startsWith('mine-')) return done(lib.saveDeck({ ...d, id: deck.id }))
      done(d)
    }
    const go = btn(
      deck ? 'Save changes' : 'Look at this deck',
      async () => {
        say.textContent = ''
        try {
          if (/^(https?:\/\/)?(www\.)?moxfield\.com\/decks\/[^\s]+$/i.test(area.value.trim())) {
            link.value = area.value.trim()
            area.value = ''
          }
          if (!area.value.trim() && link.value.trim()) {
            say.textContent = 'Asking Moxfield…'
            const d = await lib.importLink(link.value)
            if (title.value.trim()) d.title = title.value.trim()
            return finish(lib.tidy(d))
          }
          const d = lib.parseList(area.value, title.value.trim())
          if (link.value.trim()) d.url = link.value.trim()
          finish(lib.tidy(d))
        } catch (e) {
          say.textContent = e.message
        }
      },
      { kind: 'main' },
    )
    const shut = over.dialog(
      'chooser',
      el(
        'div.choose-in',
        {},
        el(
          'div.form',
          {},
          el('h2', {}, deck ? 'Edit deck' : 'Bring in a deck'),
          el(
            'p',
            {},
            'Paste a Moxfield URL, a JSON export or a list with Commander and Sideboard headings. CSV needs Name and Quantity. Board, Set Code, Collector Number and Finish are optional.',
          ),
          el('label', {}, 'Name', title),
          el('label', {}, 'Cards', area),
          el(
            'div.row',
            {},
            btn('Open a file', () => file.click()),
            file,
          ),
          el('label', {}, 'Or a Moxfield link', link),
          say,
          el(
            'div.acts',
            {},
            btn('Cancel', () => done(null)),
            go,
          ),
        ),
      ),
      { dismiss: () => done(null), label: 'Bring in a deck' },
    )
    area.focus()
  })
}

export async function coverage(over) {
  const field = el('input', { type: 'search', placeholder: 'Find a card or keyword', 'aria-label': 'Search coverage' })
  const rows = el('div.checklist', {}, 'Reading card scripts…')
  const status = el('p', { role: 'status' }, 'Tidehall checks daily and installs tested browser builds automatically.')
  const summary = el('p')
  const check = btn('Check for updates', async () => {
    check.disabled = true
    status.textContent = 'Checking Tidehall and Forge…'
    try {
      const [current, upstream] = await Promise.allSettled([
        fetch(new URL('./version.js?check=1', import.meta.url), { cache: 'no-store', signal: AbortSignal.timeout(15000) }).then(
          async (r) => r.ok && (await r.text()).match(/export const version = '([a-f0-9]+)'/)?.[1],
        ),
        checkSources(),
      ])
      const live = current.value
      const code = upstream.value
      status.textContent = archived
        ? 'This save uses an earlier build. Choose “Use latest engine” on the start page to switch back.'
        : !live
          ? 'Could not check the site. Try again online.'
          : live !== version
            ? 'A tested update is available. Reload Tidehall before starting a match.'
            : !code
              ? 'This is the published build. Could not check upstream Forge.'
              : code.engineChanged
                ? 'The browser bridge has a new Forge revision. It must pass Tidehall’s tests before release.'
                : code.upstreamChanged
                  ? 'You have the latest browser engine. Forge has newer source changes.'
                  : 'Tidehall and its Forge sources are up to date.'
    } finally {
      check.disabled = false
    }
  })
  const showBlocked = el('input', { type: 'checkbox', checked: true })
  const shut = over.dialog(
    'workbench',
    el(
      'div.bench.simple.engine-status',
      {},
      el(
        'header',
        {},
        el('h2', {}, 'Rules & engine'),
        iconBtn('close', 'Close', () => shut()),
      ),
      el('div.build-info', {}, el('b', {}, 'Forge ' + sources.forge.slice(0, 8) + ' · Tidehall ' + version), summary, el('div.row', {}, check, status)),
      el(
        'div.row',
        {},
        field,
        el('label', {}, showBlocked, ' Blocked only'),
        btn('Empower', () => {
          showBlocked.checked = false
          field.value = 'Empower Jace'
          show()
        }),
      ),
      rows,
    ),
    { label: 'Rules & engine', dismiss: () => shut() },
  )
  let records = []
  function show() {
    const q = fold(field.value)
    const list = records.filter((r) => (!showBlocked.checked || r.reason) && (!q || fold(r.name + ' ' + r.reason + ' ' + (r.keywords || '')).includes(q)))
    const count = list.length.toLocaleString()
    const matched =
      q === 'empower jace' && !showBlocked.checked
        ? paperEmpower.filter((name) => list.some((r) => !r.reason && cards.key(r.name) === cards.key(name))).length
        : null
    rows.replaceChildren(
      matched !== null && el('p.good', {}, matched + ' of ' + paperEmpower.length + ' paper Empower cards supported. Other print types also appear below.'),
      el('p', {}, (list.length > 200 ? 'First 200 of ' : '') + count + ' matches · Format legality is checked separately.'),
      ...list.slice(0, 200).map((r) => el('p', {}, r.name + ' — ', r.reason || el('span.good', {}, 'Supported'))),
    )
  }
  try {
    const db = await catalogue()
    records = [...db.values()].sort((a, b) => a.name.localeCompare(b.name))
    const supported = records.filter((r) => !r.reason).length
    summary.textContent =
      'Scripts checked ' +
      sources.date +
      ' · ' +
      supported.toLocaleString() +
      ' names supported · ' +
      (records.length - supported).toLocaleString() +
      ' blocked. Missing rules stop the deal.'
    field.oninput = showBlocked.onchange = show
    show()
  } catch {
    rows.textContent = 'Could not load the rules files. Reconnect and reopen this panel.'
  }
}
