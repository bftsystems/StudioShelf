import { el, btn, iconBtn, read, save } from './text.js'
import { indexView } from './table.js'
import { named } from './over.js'
import { shareBoard } from './viewer.js'
import * as cards from './cards.js'
const validImage = (s) => typeof s === 'string' && /^data:image\/(jpeg|webp);base64,[a-z\d/+]+=*$/i.test(s)
const mats = { Ocean: '#215375', Pine: '#1e544e', Orchid: '#59386a', Ember: '#733b36', Slate: '#424761' }
const dimming = () => Math.max(0, Math.min(80, Number(read('th3:dim', 30)) || 0))
export function dress(game) {
  const { root, table } = game
  root.classList.toggle('effects-off', game.settings.effects === false)
  if (game.styled === table.stripViews && game.styled?.size) return
  game.styled = table.stripViews
  const skin = read('th3:mat', 'Ocean'),
    url = read('th3:cloth', '')
  const shade = 'rgba(9, 15, 31,' + dimming() / 100 + ')'
  const background = validImage(url) ? 'url("' + url + '") center/cover' : 'linear-gradient(145deg,' + (mats[skin] || mats.Ocean) + ',#111934)'
  root.style.setProperty('--custom-mat', 'linear-gradient(' + shade + ',' + shade + '),' + background)
  for (const p of game.view?.players || []) {
    const n = table.stripViews?.get(p.id)?.name
    if (!n) continue
    const avatar = read('th3:avatar:' + p.name, '')
    if (validImage(avatar)) {
      n.style.setProperty('--avatar', 'url("' + avatar + '")')
      n.classList.add('has-avatar')
    } else n.classList.remove('has-avatar')
  }
}
function fileControl(title, k, width, height, game) {
  const preview = el('img.skin-preview', { alt: title })
  const refresh = () => {
    const src = read(k, '')
    preview.hidden = !validImage(src)
    if (!preview.hidden) preview.src = src
    else preview.removeAttribute('src')
    game.styled = null
    dress(game)
  }
  refresh()
  const input = el('input', {
    type: 'file',
    accept: 'image/png,image/webp,image/jpeg',
    hidden: true,
    onchange: async () => {
      try {
        const f = input.files[0]
        if (!f) return
        if (f.size > 15000000) throw Error('Use an image under 15 MB.')
        const img = await createImageBitmap(f)
        const canvas = el('canvas', { width, height }),
          scale = Math.max(width / img.width, height / img.height)
        const w = img.width * scale,
          h = img.height * scale
        canvas.getContext('2d').drawImage(img, (width - w) / 2, (height - h) / 2, w, h)
        img.close()
        if (!save(k, canvas.toDataURL('image/jpeg', 0.83))) throw Error('Browser storage full.')
        if (k === 'th3:cloth') for (const n of input.closest('details')?.querySelectorAll('.swatch') || []) n.setAttribute('aria-pressed', 'false')
        refresh()
      } catch (e) {
        game.over.toast(e.message)
      } finally {
        input.value = ''
      }
    },
  })
  return el(
    'div.row',
    {},
    preview,
    input,
    btn(title, () => input.click()),
    btn(
      'Reset',
      () => {
        save(k, '')
        refresh()
      },
      { 'aria-label': 'Reset ' + title },
    ),
  )
}
export function personalize(g) {
  const dim = el('output', {}, dimming() + '%')
  const brightness = el('input', {
    type: 'range',
    min: 0,
    max: 80,
    step: 5,
    value: dimming(),
    'aria-label': 'Playmat dimming',
    oninput: (e) => {
      const n = Number(e.target.value)
      if (!save('th3:dim', n)) return g.over.toast('Unable to save this setting.')
      dim.textContent = n + '%'
      g.styled = null
      dress(g)
    },
  })
  return el(
    'details',
    {},
    el('summary', {}, 'Playmat & portraits'),
    el('p', {}, 'Pictures stay on this device. Pick a color or choose your own picture.'),
    el(
      'div.row',
      {},
      Object.entries(mats).map(([k, v]) =>
        el('button.swatch', {
          title: k,
          'aria-label': k,
          style: 'background:' + v,
          'aria-pressed': String(!read('th3:cloth', '') && read('th3:mat', 'Ocean') === k),
          onclick: (e) => {
            g.styled = null
            const details = e.currentTarget.closest('details')
            for (const node of details.querySelectorAll('.swatch')) node.setAttribute('aria-pressed', String(node === e.currentTarget))
            const preview = details.querySelector('.skin-preview')
            if (preview) preview.hidden = true
            save('th3:cloth', '')
            save('th3:mat', k)
            dress(g)
          },
        }),
      ),
    ),
    el('label.row', {}, 'Playmat dimming', brightness, dim),
    fileControl('Set playmat', 'th3:cloth', 1200, 480, g),
    (g.view?.players || []).map((p) => fileControl('Portrait for ' + p.name, 'th3:avatar:' + p.name, 96, 96, g)),
  )
}
export function damageRows(view, p, over) {
  const index = indexView(view)
  return Object.entries(p.commanderDamage || {}).map(([id, n]) => {
    const card = index.get(id)?.card,
      name = card?.identity.name || (!/^card-|^\d+$/.test(id) ? id : 'Commander')
    const art = cards.find(name)?.faces?.[0]?.img?.art
    return el(
      'li.command-stat',
      {},
      art ? el('img', { src: art, alt: '' }) : el('span.crest', {}, name[0]),
      btn(name, () => over.inspect(card || named(name))),
      el('progress', { max: 21, value: n }),
      el('b' + (n >= 16 ? '.threat' : ''), { title: Math.max(0, 21 - n) + ' more damage to reach 21' }, n + '/21'),
    )
  })
}
export function stackView(g) {
  const list = el('div.stack-detail'),
    region = el(
      'div.bench.simple',
      {},
      el(
        'header',
        {},
        el('h2', {}, 'Stack · next to resolve first'),
        iconBtn('close', 'Close', () => close()),
      ),
      list,
    )
  const close = () => {
    g.refreshStack = null
    shut()
  }
  const shut = g.over.dialog('workbench', region, { label: 'Stack', dismiss: close })
  g.refreshStack = () => {
    if (!region.isConnected) {
      g.refreshStack = null
      return
    }
    const view = g.view,
      index = indexView(view)
    const label = (id) =>
      view.players.find((p) => p.id === id)?.name || index.get(id)?.card.identity?.name || view.stack.find((s) => s.id === id)?.identity?.name || 'Target'
    list.replaceChildren(
      ...view.stack
        .slice()
        .reverse()
        .map((s, i) => {
          const title = s.faceDown || s.isFaceDown || s.hidden || s.identity?.faceDown ? '' : s.identity?.name
          return el(
            'section.view-seat',
            {},
            el('h3', {}, i + 1 + '. ' + (title || 'Face down')),
            el('p', {}, label(s.controllerId), ...(s.targets || []).map((t) => ' → ' + label(t.id))),
            title && el('p', {}, s.text || ''),
            title && btn('Read card', () => g.over.inspect(index.get(s.sourceId)?.card || named(title))),
          )
        }),
    )
    if (!view.stack.length) list.append(el('p', {}, 'All items have resolved or left the stack.'))
  }
  g.refreshStack()
}
export function damageTable(g) {
  const groups = el('div')
  const close = () => {
    g.refreshDamage = null
    shut()
  }
  const shut = g.over.dialog(
    'workbench',
    el('div.bench.simple', {}, el('header', {}, el('h2', {}, 'Commander damage'), iconBtn('close', 'Close', close)), groups),
    { label: 'Commander damage', dismiss: close },
  )
  g.refreshDamage = () => {
    if (!groups.isConnected) {
      g.refreshDamage = null
      return
    }
    groups.replaceChildren(
      ...g.view.players.map((p) => {
        const rows = damageRows(g.view, p, g.over)
        return el(
          'section.view-seat',
          {},
          el('h3', {}, p.name + ' · ' + p.life + ' life'),
          rows.length ? el('ul', {}, rows) : el('p', {}, 'No commander damage taken'),
        )
      }),
    )
  }
  g.refreshDamage()
}
export function highlights(g, before, v) {
  g.refreshStack?.()
  g.refreshDamage?.()
  const n = v.stack.length
  g.stackButton.hidden = !n
  g.stackButton.textContent = 'Stack · ' + n
  dress(g)
  if (!before || matchMedia('(prefers-reduced-motion: reduce)').matches || g.settings.effects === false) return
  const was = indexView(before)
  const spot = (id) => g.table.views.get(id)?.node || g.table.stripViews.get(id)?.node
  function fly(from, to, kind, color = '#f6c261') {
    const a = spot(from)?.getBoundingClientRect(),
      b = spot(to)?.getBoundingClientRect()
    if (!a?.width || !b?.width) return
    const x = a.x + a.width / 2,
      y = a.y + a.height / 2,
      dx = b.x + b.width / 2 - x,
      dy = b.y + b.height / 2 - y
    const node = el('span.spark.' + kind, { style: 'left:' + x + 'px;top:' + y + 'px;--tint:' + color })
    g.root.append(node)
    const anim = node.animate(
      [
        { opacity: 0, transform: 'scale(.25)' },
        { opacity: 1, offset: 0.24, transform: 'translate(' + dx * 0.22 + 'px,' + (dy * 0.22 - 28) + 'px)' },
        { opacity: 0.95, offset: 0.8, transform: 'translate(' + dx * 0.9 + 'px,' + dy * 0.9 + 'px)' },
        { opacity: 0, transform: 'translate(' + dx + 'px,' + dy + 'px) scale(2)' },
      ],
      { duration: kind === 'mana' ? 550 : 390, easing: 'ease-out' },
    )
    anim.onfinish = () => node.remove()
  }
  for (const p of v.players) {
    const diff = p.life - before.players.find((x) => x.id === p.id)?.life
    const badge = g.table.stripViews?.get(p.id)?.life
    if (diff && badge)
      badge.animate([{ color: diff > 0 ? '#85ffcb' : '#ffa49d', transform: 'scale(1.28)' }, { transform: 'scale(1)' }], { duration: 530, easing: 'ease-out' })
  }
  const top = v.stack.at(-1)
  for (const z of v.zones.filter((z) => z.zone === 'battlefield'))
    for (const c of z.cards) {
      const prior = was.get(c.id)?.card
      if (!prior) continue
      if (c.tapped && !prior.tapped && c.types?.includes('Land')) {
        const spell = top?.controllerId === c.controllerId && ['stack:' + top.id, top.sourceId].find((id) => spot(id))
        const color = { Plains: '#ffeba7', Island: '#84d9ff', Swamp: '#d5aaff', Mountain: '#ff855b', Forest: '#69ffc6' }[c.identity.name]
        fly(c.id, spell || c.controllerId, 'mana', color)
      }
      if (c.isAttacking && !prior.isAttacking) fly(c.id, c.attackTargetId || c.attackingPlayerId, 'strike', '#ff936a')
    }
  for (const b of v.combatAssignments || [])
    if (!(before.combatAssignments || []).some((o) => o.attackerId === b.attackerId && o.blockerId === b.blockerId))
      fly(b.blockerId, b.attackerId, 'strike', '#9adfff')
}
export async function spectatorLink(g) {
  try {
    const url = await shareBoard(g)
    if (!url) return
    const input = el('input', { readOnly: true, value: url, 'aria-label': 'Spectator link' })
    const count = el('p', { role: 'status' })
    const feed = g.broadcast
    feed.changed = () => {
      count.textContent = feed.count + ' of 8 spectator seats in use'
    }
    feed.changed()
    const close = () => {
      feed.changed = null
      shut()
    }
    const shut = g.over.dialog(
      'workbench',
      el(
        'div.bench.simple',
        {},
        el('header', {}, el('h2', {}, 'Share the public board'), iconBtn('close', 'Close', close)),
        el('p', {}, 'Anyone with the link can watch this match. Hands, library contents, chat and voice stay private.'),
        count,
        input,
        btn('Copy spectator link', async () => {
          try {
            await navigator.clipboard.writeText(url)
            g.over.toast('Copied')
          } catch {
            input.select()
          }
        }),
        btn('Stop sharing', () => {
          g.broadcast?.stop()
          close()
        }),
      ),
      { label: 'Spectator link', dismiss: close },
    )
  } catch {
    g.over.toast('Unable to start spectator mode. Check your connection.')
  }
}
