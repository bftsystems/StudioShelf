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
  return el('div.deck-box' + (list.length > 1 ? '.pair' : ''), {}, list.map((n) => liveCard(n, deck, opts)))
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
      n.fill = async () => pic.replaceChildren(boxOf(await load()))
      watch.observe(n)
      return n
    }
    const look = async (deck) => {
      const got = await deckSheet(over, deck, mode)
      if (got === 'changed') draw()
      else if (got) done(got)
    }
    const draw = async () => {
      tabs.replaceChildren(...[['ready', 'Ready to play'], ['mine', 'My decks']].map(([k, t]) => el('button' + (tab === k ? '.on' : ''), { type: 'button', 'aria-pressed': tab === k, onclick: () => ((tab = k), (limit = 36), draw()) }, t)))
      if (tab === 'mine') {
        const list = lib.myDecks().filter((d) => (mode === 'commander' ? d.leaders.length : !d.leaders.length) && (!q || fold(d.title + d.leaders.join()).includes(q)))
        grid.replaceChildren(
          el('button.tile.add', { type: 'button', onclick: () => importDeck(over, mode).then((d) => d && look(d)) }, el('div.pic', {}, icon('plus', 34)), el('b', {}, 'Bring in a deck'), el('small', {}, 'Paste a list or a link')),
          ...list.map((d) => tile(d.title, d.leaders.join(', ') || plural(lib.size(d), 'card'), async () => d, () => look(d))),
        )
        return
      }
      const rows = (await lib.readyMade(mode)).filter((r) => !q || fold([r.name, r.chief, r.set, r.type, r.date].join(' ')).includes(q))
      grid.replaceChildren(
        ...rows.slice(0, limit).map((r) => tile(r.name, r.chief ? `${r.chief.replace(/ · /g, ' and ')}, ${r.date.slice(0, 4)}` : `${r.type.replace(/ Deck$/, '')}, ${r.date.slice(0, 4)}`, () => lib.openReady(r), async () => look(await lib.openReady(r)))),
        rows.length > limit ? el('div.more', {}, btn('Show more decks', () => ((limit += 60), draw()))) : '',
        rows.length ? '' : el('p.nothing', {}, 'No deck by that name. Try a commander, or bring in your own list.'),
      )
    }
    const shut = over.dialog(
      'library',
      el('div.library-in', {}, el('header', {}, el('h2', {}, title), iconBtn('close', 'Close', () => done(null))), el('div.finder', {}, tabs, search, btn('Bring in a deck', () => importDeck(over, mode).then((d) => d && look(d)), {}, 'plus')), grid),
      { dismiss: () => done(null), label: title },
    )
    draw()
  })
}

const order = ['Commander', 'Creature', 'Planeswalker', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Battle', 'Land', 'Other']
/** A deck laid open: what is in it, what to know, and "Play this deck". */
export function deckSheet(over, deck, mode, { choose = 'Play this deck' } = {}) {
  return new Promise((resolve) => {
    let mine = deck.id?.startsWith('mine-')
    const list = el('div.contents')
    const flags = el('div.flags')
    const ok = btn(choose, () => done(deck), { kind: 'main' })
    const tools = el('div.acts')
    const done = (v) => {
      off()
      shut()
      resolve(v)
    }
    const draw = () => {
      const by = new Map(order.map((o) => [o, new Map()]))
      const put = (group, n) => by.get(group).set(n, (by.get(group).get(n) || 0) + 1)
      for (const n of deck.leaders) put('Commander', n)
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
              el('h4', {}, `${group === 'Other' ? 'Cards' : group === 'Sorcery' ? 'Sorceries' : group === 'Commander' ? (m.size > 1 ? 'Commanders' : 'Commander') : group + 's'}, ${[...m.values()].reduce((s, n) => s + n, 0)}`),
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
    const setLeader = () => {
      const legends = [...new Set(deck.main)].filter((n) => /Legendary.*(?:Creature|Planeswalker|Vehicle|Spacecraft)/.test(cards.faceOf(cards.find(n), n)?.type || ''))
      return legends.length && over.pick({ title: 'Who leads this deck?', list: legends.map((n) => ({ ...named(n, cards.find(n)), id: n })), min: 1, max: 2, confirm: 'Make commander', cancel: 'Cancel', peek: false }).then((got) => {
        if (!got) return
        deck = { ...deck, main: deck.main.filter((n) => !got.includes(n)).concat(deck.leaders), leaders: got }
        draw()
        judge()
      })
    }
    let round = 0
    const judge = async () => {
      const mine = ++round
      const out = lib.notes(deck, mode)
      let missing = []
      try {
        ;({ missing } = await lib.playable(deck, mode))
      } catch {
        /* the engine files are still on their way; dealing checks again */
      }
      if (mine !== round) return
      flags.replaceChildren()
      ok.disabled = !deck.main.length
      if (mode === 'commander' && !deck.leaders.length) {
        ok.disabled = true
        flags.append(el('p', {}, 'Choose the commander for this deck.', btn('Choose', setLeader)))
      }
      if (lib.size(deck) < 20) {
        ok.disabled = true
        flags.append(el('p', {}, `${plural(lib.size(deck), 'card')} is too few to play with.`))
      }
      // A name nobody knows is a typo; a card the engine lacks is just new or odd.
      const typo = cards.status.offline ? [] : missing.filter((n) => !cards.find(n))
      missing = missing.filter((n) => !typo.includes(n))
      if (typo.length) flags.append(el('p', {}, `No card is called ${typo.slice(0, 6).join(', ')}${typo.length > 6 ? ` and ${typo.length - 6} more` : ''}. Check the spelling, or a basic land takes its place.`))
      const lead = deck.leaders.filter((l) => missing.includes(l) || typo.includes(l))
      if (lead.length) {
        ok.disabled = true
        flags.append(el('p', {}, `The rules engine does not know ${lead.join(' and ')} yet, so this deck can only be used on the open table.`))
      } else if (missing.length) flags.append(el('p', {}, `Not in the rules engine yet: ${missing.join(', ')}. ${missing.length > 1 ? 'They are' : 'It is'} swapped for ${missing.length > 1 ? 'basic lands' : 'a basic land'} when you play.`))
      for (const t of out) if (!/No commander/.test(t)) flags.append(el('p', {}, t))
    }
    const drawTools = () =>
      tools.replaceChildren(
        ok,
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
              lib.removeDeck(deck.id)
              done('changed')
            })
          : '',
      )
    const shut = over.dialog('deckview', el('div.deckview-in', {}, el('div.cover-side', {}, boxOf(deck), el('h2', {}, deck.title), el('p', {}, plural(lib.size(deck), 'card')), tools, flags), list, iconBtn('close', 'Close', () => done(null))), { dismiss: () => done(null), label: deck.title })
    const off = cards.onCards(() => {
      draw()
      clearTimeout(late)
      late = setTimeout(judge, 120)
    })
    let late = 0
    drawTools()
    draw()
    judge()
    cards.want(lib.names(deck).map((name) => ({ name, set: deck.prints?.[name]?.[0], number: deck.prints?.[name]?.[1] })))
  })
}

const listText = (d) => {
  const lines = (names) => {
    const m = new Map()
    for (const n of names) m.set(n, (m.get(n) || 0) + 1)
    return [...m].map(([n, k]) => k + ' ' + n + (d.prints?.[n] ? ` (${d.prints[n][0].toUpperCase()}) ${d.prints[n][1]}` : ''))
  }
  return [...(d.leaders.length ? ['Commander', ...lines(d.leaders), ''] : []), 'Deck', ...lines(d.main)].join('\n')
}
/** Paste a list, open a file, or try a Moxfield link. */
export function importDeck(over, mode, deck = null) {
  return new Promise((resolve) => {
    const say = el('p.note', { role: 'status' })
    const link = el('input', { type: 'url', placeholder: 'https://moxfield.com/decks/…', 'aria-label': 'Moxfield link', value: deck?.url || '' })
    const title = el('input', { type: 'text', maxLength: 75, placeholder: 'My deck', 'aria-label': 'Deck name', value: deck?.title || '' })
    const area = el('textarea', { rows: 10, spellcheck: false, 'aria-label': 'Deck list', placeholder: mode === 'commander' ? 'Commander\n1 Hakbal of the Surging Soul\n\nDeck\n1 Sol Ring\n12 Island' : 'Deck\n4 Lightning Bolt\n20 Mountain', value: deck ? listText(deck) : '' })
    const file = el('input', {
      type: 'file',
      hidden: true,
      accept: '.txt,.dec,.json,text/plain,application/json',
      onchange: async () => {
        const f = file.files[0]
        if (!f || f.size > 3e6) return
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
          if (!area.value.trim() && link.value.trim()) {
            say.textContent = 'Asking Moxfield…'
            const d = await lib.importLink(link.value)
            return finish(lib.tidy(d))
          }
          const d = lib.parseList(area.value, title.value.trim())
          if (link.value.trim()) d.url = link.value.trim()
          finish(lib.tidy(d))
        } catch (e) {
          say.textContent = /Moxfield|browser could not/i.test(e.message) ? 'Moxfield does not let other sites read decks directly. Export the deck on Moxfield, copy the list and paste it above.' : e.message
        }
      },
      { kind: 'main' },
    )
    const shut = over.dialog(
      'chooser',
      el('div.choose-in', {}, el('div.form', {}, el('h2', {}, deck ? 'Edit deck' : 'Bring in a deck'), el('p', {}, 'Paste a list from Moxfield, Archidekt, MTG Arena or anywhere else: one card per line, with how many.'), el('label', {}, 'Name', title), el('label', {}, 'Cards', area), el('div.row', {}, btn('Open a file', () => file.click()), file), el('label', {}, 'Or a Moxfield link', link), say, el('div.acts', {}, btn('Cancel', () => done(null)), go))),
      { dismiss: () => done(null), label: 'Bring in a deck' },
    )
    area.focus()
  })
}
