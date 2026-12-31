// The page: settings, photos and where they sit, the preview, saving and the files.
;(() => {
  'use strict'
  const S = LithoShapes
  const $ = (id) => document.getElementById(id)
  const all = (query, root = document) => [...root.querySelectorAll(query)]
  const clamp = (v, low, high) => Math.max(low, Math.min(high, v))
  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
  const MOST = 8

  // ---- what the page remembers -----------------------------------------------------------------

  const slot = (photo = 'sample') => ({ photo, zoom: 1, x: 0, y: 0, turn: 0, bright: 0, contrast: 100, invert: false, light: false })
  const fresh = () => ({
    shape: 'box',
    mode: 'around',
    box: { width: 100, depth: 100, height: 120 },
    lantern: { sides: 6, side: 60, height: 120 },
    cylinder: { diameter: 80, height: 85, around: 1 },
    panel: { width: 150, height: 110 },
    frame: { box: 4, lantern: 4, cylinder: 2, panel: 5 },
    kinds: { box: Array(4).fill('photo'), lantern: Array(MOST).fill('photo'), cylinder: Array(MOST).fill('photo') },
    slide: { on: false },
    min: 0.8,
    max: 3.2,
    relief: 'out',
    detail: 'standard',
    gap: 0.3,
    seam: true,
    slots: Array.from({ length: MOST }, () => slot()),
    around: slot(),
    base: { on: false, light: 60, pocket: 12, cable: 8, through: false },
    lid: { on: false, vents: false },
    stand: { on: true },
  })
  let state = fresh()
  let side = 0
  /** id → { name, width, height, levels: canvases from large to small, thumb } */
  const photos = new Map()

  const sides = () => S.faceCount({ shape: state.shape, sides: state.lantern.sides, around: state.cylinder.around })
  const kinds = () => (state.shape === 'panel' ? ['photo'] : state.kinds[state.shape].slice(0, sides()))
  const ring = () => state.shape === 'box' || state.shape === 'lantern'
  /** A frame with a panel per side, instead of a shade in one piece? */
  const slides = () => ring() && state.slide.on
  /** One photo for the whole outside, or one for every side? */
  const isAround = () => (state.shape === 'panel' ? false : sides() === 1 || state.mode === 'around')
  const current = () => (isAround() ? state.around : state.slots[side])
  const spec = (detail = state.detail) => ({
    shape: state.shape,
    ...state[state.shape],
    ...(state.shape === 'lantern' ? { sides: Number(state.lantern.sides) } : {}),
    min: state.min,
    max: state.max,
    frame: state.frame[state.shape],
    relief: state.relief,
    gap: state.gap,
    detail,
    faces: kinds(),
    slide: slides(),
  })

  // ---- keeping it on this device ---------------------------------------------------------------

  const store = (() => {
    let opened
    const open = () =>
      (opened ||= new Promise((ok, no) => {
        // This name is older than the tool's. A new one would lose what people have saved.
        const r = indexedDB.open('lithophane-studio', 1)
        r.onupgradeneeded = () => {
          r.result.createObjectStore('photos', { keyPath: 'id' })
          r.result.createObjectStore('work')
        }
        r.onsuccess = () => ok(r.result)
        r.onerror = () => no(r.error)
      }))
    const run = async (name, mode, use) => {
      const db = await open()
      return new Promise((ok, no) => {
        const t = db.transaction(name, mode)
        const q = use(t.objectStore(name))
        t.oncomplete = () => ok(q?.result)
        t.onerror = t.onabort = () => no(t.error)
      })
    }
    return {
      photos: () => run('photos', 'readonly', (s) => s.getAll()),
      keep: (p) => run('photos', 'readwrite', (s) => s.put(p)),
      drop: (id) => run('photos', 'readwrite', (s) => s.delete(id)),
      work: () => run('work', 'readonly', (s) => s.get('now')),
      save: (v) => run('work', 'readwrite', (s) => s.put(v, 'now')),
      clear: async () => {
        await run('photos', 'readwrite', (s) => s.clear())
        await run('work', 'readwrite', (s) => s.clear())
      },
    }
  })()
  let saving
  let canSave = true
  const saved = (text) => ($('saved').textContent = text)
  function saveSoon() {
    clearTimeout(saving)
    saving = setTimeout(save, 350)
  }
  async function save() {
    clearTimeout(saving)
    if (!canSave) return
    try {
      await store.save(JSON.stringify({ v: 1, side, state }))
      saved('Saved on this device')
    } catch {
      canSave = false
      saved('This browser can’t save your work. Keep the tab open.')
    }
  }
  addEventListener('pagehide', save)
  document.addEventListener('visibilitychange', () => document.hidden && save())

  /** Takes only what fits from an earlier visit, so an old or broken save cannot stop the page. */
  function restore(from, onto) {
    for (const key of Object.keys(onto)) {
      const [a, b] = [from?.[key], onto[key]]
      if (Array.isArray(b)) {
        if (Array.isArray(a)) b.forEach((v, i) => (typeof v === 'object' ? restore(a[i], v) : typeof a[i] === typeof v && (b[i] = a[i])))
      } else if (b && typeof b === 'object') restore(a, b)
      else if (typeof a === typeof b && (typeof a !== 'number' || Number.isFinite(a))) onto[key] = a
    }
    return onto
  }

  // ---- photos ----------------------------------------------------------------------------------

  /** Keeps a photo at a useful size, plus halved copies so it stays smooth when drawn small. */
  function take(image, name, id) {
    const w = image.naturalWidth || image.width || 1200
    const h = image.naturalHeight || image.height || 900
    const k = Math.min(1, (Math.max(w / h, h / w) > 2.5 ? 3000 : 1600) / Math.max(w, h))
    const levels = []
    for (let [cw, ch, from] = [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), image]; levels.length < 7; [cw, ch, from] = [Math.ceil(cw / 2), Math.ceil(ch / 2), levels.at(-1)]) {
      const canvas = document.createElement('canvas')
      canvas.width = cw
      canvas.height = ch
      const ctx = canvas.getContext('2d')
      if (!levels.length) {
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, cw, ch)
      }
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(from, 0, 0, cw, ch)
      levels.push(canvas)
      if (Math.max(cw, ch) < 60) break
    }
    const small = levels.find((c) => Math.min(c.width, c.height) < 240) || levels.at(-1)
    const photo = { id, name, width: levels[0].width, height: levels[0].height, levels, thumb: small.toDataURL('image/jpeg', 0.8) }
    photos.set(id, photo)
    return photo
  }
  async function decode(file) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      // An image element also opens drawings and formats that only this browser knows.
    }
    const url = URL.createObjectURL(file)
    try {
      return await new Promise((ok, no) => {
        const image = new Image()
        image.onload = () => ok(image)
        image.onerror = () => no(Error('unreadable'))
        image.src = url
      })
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
  }
  async function add(files) {
    const list = [...files].filter((f) => f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp|avif|gif|bmp|svg)$/i.test(f.name || '')).slice(0, 12)
    if (!list.length) return
    note('photoNotice', '')
    $('add').disabled = true
    const added = []
    const failed = []
    for (const file of list) {
      try {
        const image = await decode(file)
        const photo = take(image, (file.name || 'Photo').replace(/\.[^.]+$/, ''), crypto.randomUUID?.() || String(Date.now() + Math.random()))
        image.close?.()
        added.push(photo)
        photo.levels[0].toBlob(async (blob) => {
          try {
            await store.keep({ id: photo.id, name: photo.name, bytes: await blob.arrayBuffer() })
          } catch {
            canSave = false
            saved('This browser can’t save your photos. Keep the tab open.')
          }
        }, 'image/jpeg', 0.9)
      } catch {
        failed.push(file.name || 'a photo')
      }
    }
    $('add').disabled = false
    if (failed.length) note('photoNotice', `This browser can’t open ${failed.join(', ')}. Save it as JPEG or PNG and try again.`)
    if (added.length) assign(added)
  }
  /** Puts new photos where they make sense. */
  function assign(added) {
    const untouched = state.around.photo === 'sample' && state.slots.every((s) => s.photo === 'sample')
    const lit = kinds().flatMap((k, i) => (k === 'photo' ? [i] : []))
    if (untouched) {
      // First photos: use them everywhere, so every shape has something to show.
      const order = [...lit, ...state.slots.keys()].filter((v, i, a) => a.indexOf(v) === i)
      order.forEach((i, k) => (state.slots[i] = slot(added[k % added.length].id)))
      state.around = slot(added[0].id)
      const wide = added[0].width / added[0].height > 2.2
      if (state.shape === 'cylinder' && added.length > 1) state.cylinder.around = [2, 3, 4, 6].findLast((n) => n <= added.length) || 1
      state.mode = added.length === 1 && wide ? 'around' : 'each'
    } else if (isAround()) state.around = { ...slot(added[0].id) }
    else {
      const from = Math.max(0, lit.indexOf(side))
      added.slice(0, lit.length).forEach((p, k) => (state.slots[lit[(from + k) % lit.length]] = slot(p.id)))
    }
    changed()
  }

  /** Where a photo lands on an area, in millimeters. It never leaves a gap it could cover. */
  function place(photo, s, w, h) {
    const odd = s.turn % 2
    const pw = odd ? photo.height : photo.width
    const ph = odd ? photo.width : photo.height
    const cover = Math.max(w / pw, h / ph)
    const least = Math.min(w / pw, h / ph) / cover
    const zoom = clamp(s.zoom, least, MOST)
    const k = cover * zoom
    const mx = Math.abs(pw * k - w) / 2
    const my = Math.abs(ph * k - h) / 2
    return { x: clamp(s.x * w, -mx, mx), y: clamp(s.y * h, -my, my), mx, my, k, zoom, least }
  }
  /** Draws it. The context measures in millimeters, `density` says how many pixels one has. */
  function paint(ctx, photo, s, w, h, density) {
    const p = place(photo, s, w, h)
    let level = 0
    while (level + 1 < photo.levels.length && p.k * density * 2 ** (level + 1) <= 1) level++
    ctx.save()
    ctx.translate(w / 2 + p.x, h / 2 + p.y)
    ctx.rotate((s.turn * Math.PI) / 2)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(photo.levels[level], (-photo.width * p.k) / 2, (-photo.height * p.k) / 2, photo.width * p.k, photo.height * p.k)
    ctx.restore()
  }
  const scratch = document.createElement('canvas')
  /** Brightness from 0 to 1 for a grid of points, first row at the top. */
  function brightness(width, height, draw, s) {
    scratch.width = width
    scratch.height = height
    const ctx = scratch.getContext('2d', { willReadFrequently: true })
    draw(ctx)
    const { data } = ctx.getImageData(0, 0, width, height)
    const out = new Float32Array(width * height)
    const empty = s.light ? 1 : 0
    for (let i = 0, k = 0; k < out.length; i += 4, k++) {
      const alpha = data[i + 3] / 255
      let v = 0
      if (alpha) {
        v = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255
        v = clamp(((v - 0.5) * s.contrast) / 100 + 0.5 + s.bright / 100, 0, 1)
        if (s.invert) v = 1 - v
      }
      out[k] = v * alpha + empty * (1 - alpha)
    }
    return out
  }
  const photoOf = (s) => photos.get(s.photo) || photos.get('sample')

  function tones(lay) {
    const around = isAround()
    return lay.faces.map((f) => {
      if (f.kind !== 'photo') return null
      const s = around ? state.around : state.slots[f.index]
      const area = around ? lay.around : f
      const cols = f.cols + 1
      const rows = lay.rows + 1
      const [sx, sy] = [f.cols / f.width, lay.rows / f.height]
      const seen = brightness(
        cols,
        rows,
        (ctx) => {
          ctx.setTransform(sx, 0, 0, sy, 0.5 - (around ? f.along * sx : 0), 0.5)
          paint(ctx, photoOf(s), s, area.width, area.height, Math.max(sx, sy))
        },
        s,
      )
      const out = new Float32Array(seen.length)
      for (let r = 0; r < rows; r++) out.set(seen.subarray((rows - 1 - r) * cols, (rows - r) * cols), r * cols)
      if (lay.around.closed && state.seam) {
        const n = Math.max(2, Math.round(f.cols * 0.03))
        for (let r = 0; r < rows; r++)
          for (let d = 0; d < n; d++) {
            const [a, b] = [r * cols + d, r * cols + f.cols - 1 - d]
            const t = 1 - d / n
            const k = t * t * (3 - 2 * t)
            const mid = (out[a] + out[b]) / 2
            out[a] += (mid - out[a]) * k
            out[b] += (mid - out[b]) * k
          }
      }
      return out
    })
  }

  // ---- building and showing --------------------------------------------------------------------

  let view
  try {
    view = new LithoView($('stage'), (ray) => {
      if (!lay || (!ring() && sides() === 1)) return
      const i = S.faceAt(lay, ray.from, ray.to)
      if (i >= 0) pick(i, false)
    })
  } catch {
    view = null
  }
  let lay
  let parts = []
  let inView = []
  let sizes = []
  let framed

  const note = (id, text) => ($(id).textContent = text)
  function trouble(text) {
    $('trouble').hidden = !text
    $('trouble').textContent = text || ''
  }

  function build(quick) {
    let next
    try {
      const s = spec(quick ? 'draft' : state.detail)
      if (s.max < s.min) throw new RangeError('The thickest wall has to be at least as thick as the thinnest.')
      next = S.layout(s)
      parts = next.slide ? [S.frame(next), ...S.panels(next, tones(next))] : [S.shade(next, tones(next))]
    } catch (error) {
      parts = []
      trouble(error instanceof RangeError ? error.message : 'This shape could not be built. Try other sizes.')
      if (!(error instanceof RangeError)) console.error(error)
      finish(false)
      return
    }
    lay = next
    trouble(view ? '' : 'The 3D preview needs WebGL, which this browser has turned off. Downloads still work.')
    note('lampNotice', '')
    try {
      if (state.shape === 'panel') {
        if (state.stand.on) parts.push(S.stand(lay))
      } else {
        // Slide-in panels always need something on top, so without a lid they get an open ring.
        if (state.lid.on || lay.slide) parts.push(S.lid(lay, { vents: state.lid.vents, ring: !state.lid.on }))
        if (state.base.on) parts.push(S.base(lay, state.base))
      }
    } catch (error) {
      note('lampNotice', error.message)
    }
    if (!quick) sizes = parts.map((p) => S.measure(p))
    if (view) {
      if (!quick || !framed) {
        // Panels that sit in the frame never reach beyond it.
        const m = parts.flatMap((p, i) => (p.place ? [] : [quick ? S.measure(p) : sizes[i]]))
        framed = { low: [0, 1, 2].map((k) => Math.min(...m.map((x) => x.low[k]))), high: [0, 1, 2].map((k) => Math.max(...m.map((x) => x.high[k]))) }
      }
      const lit = state.shape !== 'panel' && !state.base.through && parts.some((p) => p.id === 'base') ? [S.bulb(state.base)] : []
      inView = [...parts, ...lit]
      arrange()
      view.show(inView, { ...framed, min: state.min, max: state.max })
    }
    finish(!quick)
  }
  /** How far each part moves when the lamp is taken apart. The panel you are editing slides out. */
  function arrange() {
    const h = lay.s.height
    const out = inView.find((p) => p.face === side) || inView.find((p) => p.face !== undefined)
    for (const p of inView) p.lift = p === out ? h * 0.6 : p.id === 'lid' ? h * (lay.slide ? 0.8 : 0.3) : ['base', 'light', 'stand'].includes(p.id) ? h * -0.3 : 0
  }
  function finish(complete) {
    const ready = parts.length > 0 && complete
    $('download').disabled = !parts.length
    $('apart').hidden = parts.length < 2
    if (parts.length === 1) apart(false)
    helps()
    if (!ready) {
      if (!parts.length) $('parts').replaceChildren(), ($('extent').textContent = '')
      return
    }
    $('extent').textContent = sizes[0].size.map((v) => number.format(v)).join(' × ') + ' mm'
    const order = ['shade', 'frame', 'base', 'lid', 'stand']
    const rank = (p) => (p.face === undefined ? order.indexOf(p.id) : order.length + p.face)
    const rows = parts.map((part, i) => ({ part, m: sizes[i] })).sort((a, b) => rank(a.part) - rank(b.part))
    const list = kinds()
    $('parts').replaceChildren(
      ...rows.map(({ part, m }) => {
        const li = document.createElement('li')
        const text = document.createElement('div')
        const name = document.createElement('b')
        name.textContent = part.name + (list[part.face] === 'solid' ? ', plain' : '')
        const info = document.createElement('small')
        const full = part.id === 'shade' || part.face !== undefined
        info.textContent = `${m.size.map((v) => number.format(v)).join(' × ')} mm, ${full ? '' : 'up to '}${Math.max(1, Math.round(m.volume * 1.24))} g`
        text.append(name, info)
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'round'
        button.innerHTML = '<svg aria-hidden="true"><use href="#i-download"/></svg> STL'
        button.setAttribute('aria-label', `Download the ${part.name.toLowerCase()} as STL`)
        button.addEventListener('click', () => download(part))
        li.append(text, button)
        return li
      }),
    )
    const large = sizes.some((m) => Math.max(m.size[0], m.size[1]) > 220 || m.size[2] > 250)
    const [what, brim] = slides() ? ['panels', true] : state.shape === 'panel' ? ['panel', true] : ['shade', false]
    $('advice').textContent =
      (large ? 'This is larger than many printer beds, so check yours first. ' : '') +
      `Print the ${what} standing up in white, with ${brim ? 'a brim, ' : ''}100% infill and layers of 0.12 mm or less.` +
      (parts.length > 1 ? ' The other parts can be any color and normal infill. Nothing needs supports.' : ' It needs no supports.')
  }

  let waiting = 0
  let settle
  /** Rebuilds with the next frame. While something is being dragged, a coarser version keeps up. */
  function rebuild(quick = false) {
    clearTimeout(settle)
    if (quick) settle = setTimeout(() => rebuild(), 170)
    waiting ||= requestAnimationFrame(() => {
      waiting = 0
      build(quick)
    })
  }

  // ---- files -----------------------------------------------------------------------------------

  function stem(part) {
    const list = kinds()
    const used = isAround() ? [state.around] : list[part?.face] === 'photo' ? [state.slots[part.face]] : list.flatMap((k, i) => (k === 'photo' ? [state.slots[i]] : []))
    const name = photoOf(used[0]).name.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').trim().slice(0, 40) || 'photo'
    // A panel printed later has to match its frame, so the files say what size they are for.
    const size = slides() ? `-${Object.values(state[state.shape]).join('x')}` : ''
    return `${name}-${state.shape}${size}`
  }
  function send(data, name) {
    const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'model/stl' }))
    const link = document.createElement('a')
    link.href = url
    link.download = name
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
    note('said', `Downloaded ${name}.`)
  }
  function download(part) {
    // A change may still be waiting for its final, detailed version.
    if (waiting || settle) {
      clearTimeout(settle)
      settle = 0
      build(false)
      if (part) part = parts.find((p) => p.id === part.id)
    }
    if (!parts.length) return
    const file = (p) => `${stem(p)}-${p.name.toLowerCase().replaceAll(' ', '-')}.stl`
    if (part || parts.length === 1) return send(S.stl(part || parts[0]), file(part || parts[0]))
    send(S.zip(parts.map((p) => ({ name: file(p), data: S.stl(p) }))), `${stem()}-lamp.zip`)
  }

  // ---- the controls ----------------------------------------------------------------------------

  const labels = () => Array.from({ length: sides() }, (_, i) => S.faceName({ ...spec(), sides: sides() }, i))
  function changed({ quick = false } = {}) {
    render()
    rebuild(quick)
    saveSoon()
  }

  const read = (path) => (path === 'frame' ? state.frame[state.shape] : path.split('.').reduce((o, k) => o[k], state))
  function write(path, value) {
    if (path === 'frame') return void (state.frame[state.shape] = value)
    const keys = path.split('.')
    const last = keys.pop()
    keys.reduce((o, k) => o[k], state)[last] = value
  }
  const check = (name, value) => all(`input[name="${name}"]`).forEach((i) => (i.checked = i.value === String(value)))

  function render() {
    const n = sides()
    side = clamp(side, 0, n - 1)
    const list = kinds()
    const around = isAround()
    if (!around && list[side] !== 'photo' && !ring() && n > 1 && state.shape !== 'cylinder') side = 0
    for (const e of all('[data-for]')) e.hidden = !e.dataset.for.split(' ').includes(state.shape)
    check('shape', state.shape)
    check('mode', state.mode)
    check('count', state.cylinder.around)
    check('relief', state.relief)
    check('glow', list.filter((k) => k === 'photo').length)
    check('kind', list[side])
    check('build', state.slide.on ? 'slide' : 'one')
    for (const input of all('[data-bind]')) {
      const value = read(input.dataset.bind)
      if (input.type === 'checkbox') input.checked = value
      else if (input !== document.activeElement) {
        input.value = typeof value === 'number' ? String(+value.toFixed(3)) : value
        input.removeAttribute('aria-invalid')
      }
    }
    $('modes').hidden = n === 1
    $('eachName').textContent = state.shape === 'cylinder' ? 'Separate photos' : 'A photo per side'
    $('sides').hidden = n === 1
    $('kindOpen').hidden = !ring()
    $('frameLabel').textContent = state.shape === 'cylinder' ? 'Rim' : 'Frame'
    $('baseFields').hidden = !state.base.on
    $('ventRow').hidden = !state.lid.on
    const extra = state.shape === 'panel' ? state.stand.on : state.base.on || state.lid.on
    $('gapRow').hidden = !extra && !slides()
    $('slideHelp').hidden = !slides()
    $('lidHelp').textContent = slides() ? 'Closes the top. Without it you get an open ring that holds the panels.' : 'Drops into the top and keeps the light in.'
    $('baseText').textContent = `Holds the ${slides() ? 'frame' : 'shade'} and an LED light, with a slot for the cable.`
    drawPlan(list)
    chips(list)

    const s = current()
    const shown = around || list[side] === 'photo'
    $('photoPart').hidden = !shown
    $('photoTitle').textContent = around && n > 1 ? 'The photo around it' : n > 1 ? labels()[side] : 'Your photo'
    tray(s)
    $('bright').value = s.bright
    $('contrast').value = s.contrast
    $('brightOut').textContent = (s.bright > 0 ? '+' : '') + s.bright
    $('contrastOut').textContent = `${s.contrast}%`
    $('invert').checked = s.invert
    $('seam').checked = state.seam
    $('seamRow').hidden = !(state.shape === 'cylinder' && n === 1)
    $('everywhere').hidden = around || n === 1
    $('remove').hidden = photoOf(s).id === 'sample'
    check('empty', s.light ? 'light' : 'dark')
    drawPlacer()
  }

  /** The shape seen from above, front at the bottom. Tap a side to edit it. */
  function drawPlan(list) {
    const n = list.length
    const svg = $('plan')
    if (n < 2) return svg.replaceChildren()
    const make = (tag, attributes) => {
      const e = document.createElementNS('http://www.w3.org/2000/svg', tag)
      for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v)
      return e
    }
    const box = state.shape === 'box'
    const round = state.shape === 'cylinder'
    const long = box ? Math.max(state.box.width, state.box.depth) : 1
    const [w, d] = box ? [(state.box.width / long) * 37, (state.box.depth / long) * 37] : [37, 37]
    const turn = (Math.PI * 2) / n
    svg.replaceChildren(
      ...list.map((kind, i) => {
        const a = -Math.PI / 2 + i * turn
        let line
        let mark
        if (box) {
          const [x, y] = [[0, 1], [1, 0], [0, -1], [-1, 0]][i]
          const c = [50 + x * w, 50 + y * d]
          const t = y ? [Math.max(5, w - 7), 0] : [0, Math.max(5, d - 7)]
          line = `M${c[0] - t[0]} ${c[1] - t[1]}L${c[0] + t[0]} ${c[1] + t[1]}`
          mark = [c[0] + x * 10, c[1] + y * 10]
        } else {
          const at = (r, b) => `${50 + r * Math.cos(b)} ${50 - r * Math.sin(b)}`
          const half = turn / 2 - 0.13
          line = round ? `M${at(38, a - half)}A38 38 0 0 0 ${at(38, a + half)}` : `M${at(41, a - half)}L${at(41, a + half)}`
          mark = [50 + 50 * Math.cos(a), 50 - 50 * Math.sin(a)]
        }
        const g = make('g', { class: `${kind}${i === side ? ' chosen' : ''}` })
        g.append(make('path', { d: line, class: 'hit' }), make('path', { d: line, class: 'bar-line' }), make('circle', { cx: mark[0], cy: mark[1], r: 3, class: 'mark' }))
        g.addEventListener('click', () => pick(i))
        return g
      }),
    )
  }
  function chips(list) {
    const box = $('chips')
    const names = labels()
    const now = all('label', box)
    if (now.length !== list.length || now.some((l, i) => l.dataset.name !== names[i])) {
      now.forEach((l) => l.remove())
      names.forEach((name, i) => {
        const label = document.createElement('label')
        label.dataset.name = name
        const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'side', value: String(i) })
        const span = document.createElement('span')
        span.textContent = state.shape === 'box' ? name : String(i + 1)
        input.setAttribute('aria-label', name)
        input.addEventListener('change', () => pick(i))
        label.append(input, span)
        box.append(label)
      })
    }
    check('side', side)
  }
  function pick(i, turn = true) {
    if (i === side && !turn) return look()
    side = i
    note('sideNotice', '')
    render()
    look()
    if (inView.length) arrange()
    if (view?.wanted) view.slide()
    saveSoon()
    if (!turn && matchMedia('(max-width: 860px)').matches) $('photosPart').scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
  function apart(on) {
    if (on === ($('apart').getAttribute('aria-pressed') === 'true')) return
    $('apart').setAttribute('aria-pressed', String(on))
    view?.takeApart(on)
  }
  const look = () => lay && view?.turnTo(-Math.PI / 2 + (side * Math.PI * 2) / sides(), 0.16)

  function tray(s) {
    const box = $('tray')
    const have = new Map(all('button[data-id]', box).map((b) => [b.dataset.id, b]))
    const own = [...photos.values()].filter((p) => p.id !== 'sample')
    const list = [...own, photos.get('sample')].filter(Boolean)
    for (const [id, b] of have) if (!photos.has(id)) b.remove()
    list.forEach((p) => {
      let b = have.get(p.id)
      if (!b) {
        b = document.createElement('button')
        b.type = 'button'
        b.dataset.id = p.id
        b.title = p.name
        b.setAttribute('aria-label', p.name)
        const img = new Image()
        img.src = p.thumb
        img.alt = ''
        b.append(img)
        b.addEventListener('click', () => {
          const now = current()
          if (now.photo === p.id) return
          Object.assign(now, slot(p.id))
          changed()
        })
      }
      const used = photoOf(s).id === p.id
      if (used && b.getAttribute('aria-pressed') !== 'true') requestAnimationFrame(() => (box.scrollLeft = b.offsetLeft - box.clientWidth + b.offsetWidth + 24))
      b.setAttribute('aria-pressed', String(used))
      if (box.lastElementChild !== b) box.append(b)
    })
  }

  // ---- placing a photo -------------------------------------------------------------------------

  /** The area the photo can move in, in millimeters. */
  function areaNow() {
    let l
    try {
      l = S.layout(spec('draft'))
    } catch {
      return null
    }
    return isAround() ? { ...l.around, lay: l } : { width: l.faces[side].width, height: l.faces[side].height, lay: l }
  }
  const glow = Array.from({ length: 256 }, (_, i) => {
    // The same colors as the backlit preview.
    const thick = 0.8 + 2.4 * (1 - i / 255)
    const [t, b, w] = [thick, 3.2, 0.8].map((v) => Math.exp(-0.87 * v))
    const g = clamp((t - b) / (w - b), 0, 1)
    const mix = (a, c, k) => a + (c - a) * k
    return [[0.15, 0.91, 1], [0.064, 0.504, 0.944], [0.028, 0.217, 0.773]].map(([a, m, z]) => mix(mix(a, m, g ** 0.83), z, g ** 2.4) * 250)
  })
  let placing
  function drawPlacer() {
    const canvas = $('placer')
    const area = $('photoPart').hidden ? null : areaNow()
    placing = area
    if (!area || area.width < 1 || area.height < 1) return
    const room = canvas.parentElement.clientWidth || 320
    const k = Math.min(room / area.width, (innerWidth <= 860 ? 300 : 250) / area.height)
    const [w, h] = [Math.max(30, Math.round(area.width * k)), Math.max(30, Math.round(area.height * k))]
    const density = Math.min(2, devicePixelRatio || 1)
    canvas.style.width = `${w}px`
    canvas.style.height = `${h}px`
    canvas.width = Math.round(w * density)
    canvas.height = Math.round(h * density)
    const s = current()
    const photo = photoOf(s)
    const scale = canvas.width / area.width
    const tone = brightness(
      canvas.width,
      canvas.height,
      (ctx) => {
        ctx.setTransform(scale, 0, 0, canvas.height / area.height, 0, 0)
        paint(ctx, photo, s, area.width, area.height, scale)
      },
      s,
    )
    const ctx = canvas.getContext('2d')
    const image = ctx.createImageData(canvas.width, canvas.height)
    for (let i = 0; i < tone.length; i++) {
      const c = glow[Math.round(tone[i] * 255)]
      image.data[4 * i] = c[0]
      image.data[4 * i + 1] = c[1]
      image.data[4 * i + 2] = c[2]
      image.data[4 * i + 3] = 255
    }
    ctx.putImageData(image, 0, 0)
    if (isAround() && area.order.length > 1) {
      // Corners and sides without a photo hide what is behind them.
      const { lay: l } = area
      for (const [j, i] of area.order.entries()) {
        const f = l.faces[i]
        if (f.kind !== 'photo') {
          ctx.fillStyle = '#1b1713d9'
          ctx.fillRect((f.along - l.post) * scale, 0, (f.width + 2 * l.post) * scale, canvas.height)
        }
        if (j) {
          ctx.fillStyle = f.kind === 'photo' ? '#2a1a0f' : '#1b1713'
          ctx.fillRect((f.along - 2 * l.post) * scale, 0, 2 * l.post * scale, canvas.height)
        }
        if (i === side && ring()) {
          ctx.strokeStyle = '#ffc17a'
          ctx.lineWidth = 2 * density
          ctx.strokeRect(f.along * scale + density, density, f.width * scale - 2 * density, canvas.height - 2 * density)
        }
      }
    }
    const p = place(photo, s, area.width, area.height)
    const range = Math.log(MOST / p.least)
    $('zoom').value = Math.round((Math.log(p.zoom / p.least) / range) * 1000)
    $('zoom').setAttribute('aria-valuetext', `${Math.round(p.zoom * 100)}%`)
    $('emptyRow').hidden = p.zoom >= 0.999
    hint(area, photo, s, p)
  }
  /** Points out a better way when most of a photo is being cut off. */
  function hint(area, photo, s, p) {
    const odd = s.turn % 2
    const shape = (odd ? photo.height / photo.width : photo.width / photo.height) / (area.width / area.height)
    const cut = isAround() && shape < 0.55 && p.zoom >= 0.95
    $('hint').hidden = !cut
    if (!cut) return
    const cylinder = state.shape === 'cylinder' && sides() === 1
    const own = new Set(state.slots.map((x) => x.photo).filter((id) => id !== 'sample')).size
    $('hint').querySelector('span').textContent = `Only ${Math.round(shape * 100)}% of this photo fits around the shape.`
    const button = $('hint').querySelector('button')
    button.textContent = cylinder ? (own > 1 ? 'Put your photos side by side' : 'Show it 3 times instead') : own > 1 ? 'Use a photo per side instead' : 'Use it on every side instead'
    button.onclick = () => {
      const { photo: id, bright, contrast, invert } = state.around
      if (own < 2) state.slots = state.slots.map(() => ({ ...slot(id), bright, contrast, invert }))
      state.mode = 'each'
      if (cylinder) state.cylinder.around = own > 1 ? [2, 3, 4, 6].findLast((n) => n <= own) : 3
      changed()
    }
  }

  const fingers = new Map()
  const stretch = () => {
    const [a, b] = [...fingers.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  function shift(dx, dy) {
    const s = current()
    const p = place(photoOf(s), s, placing.width, placing.height)
    s.x = clamp(p.x + dx, -p.mx, p.mx) / placing.width
    s.y = clamp(p.y + dy, -p.my, p.my) / placing.height
  }
  /** Zooms while the point under the fingers stays where it is. */
  function zoomAt(k, fx = 0, fy = 0) {
    const s = current()
    const p = place(photoOf(s), s, placing.width, placing.height)
    const zoom = clamp(p.zoom * k, p.least, MOST)
    const r = zoom / p.zoom
    s.zoom = zoom
    s.x = (fx + (p.x - fx) * r) / placing.width
    s.y = (fy + (p.y - fy) * r) / placing.height
    const q = place(photoOf(s), s, placing.width, placing.height)
    s.x = q.x / placing.width
    s.y = q.y / placing.height
  }
  const moved = () => {
    drawPlacer()
    rebuild(true)
    saveSoon()
  }
  const spot = (e) => {
    const b = $('placer').getBoundingClientRect()
    return [((e.clientX - b.left) / b.width - 0.5) * placing.width, ((e.clientY - b.top) / b.height - 0.5) * placing.height]
  }
  $('placer').addEventListener('pointerdown', (e) => {
    if (!placing || (e.pointerType === 'mouse' && e.button)) return
    $('placer').setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  })
  $('placer').addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId)
    if (!f || !placing) return
    const per = placing.width / $('placer').clientWidth
    const before = fingers.size === 2 ? stretch() : 0
    shift(((e.clientX - f.x) * per) / fingers.size, ((e.clientY - f.y) * per) / fingers.size)
    Object.assign(f, { x: e.clientX, y: e.clientY })
    if (before) {
      const [a, b] = [...fingers.values()]
      zoomAt(stretch() / before, ...spot({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }))
    }
    moved()
  })
  for (const type of ['pointerup', 'pointercancel']) $('placer').addEventListener(type, (e) => fingers.delete(e.pointerId))
  $('placer').addEventListener(
    'wheel',
    (e) => {
      if (!placing) return
      e.preventDefault()
      zoomAt(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 16 : 1) * 0.0015), ...spot(e))
      moved()
    },
    { passive: false },
  )
  $('placer').addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] }[e.key]
    if (!placing) return
    if (step) shift(step[0] * placing.width, step[1] * placing.height)
    else if (e.key === '+' || e.key === '=') zoomAt(1.1)
    else if (e.key === '-') zoomAt(1 / 1.1)
    else return
    e.preventDefault()
    moved()
  })
  $('zoom').addEventListener('input', () => {
    if (!placing) return
    const s = current()
    const p = place(photoOf(s), s, placing.width, placing.height)
    const want = p.least * Math.exp((Number($('zoom').value) / 1000) * Math.log(MOST / p.least))
    zoomAt(want / p.zoom)
    moved()
  })
  $('fill').addEventListener('click', () => (Object.assign(current(), { zoom: 1, x: 0, y: 0 }), changed()))
  $('whole').addEventListener('click', () => (Object.assign(current(), { zoom: 0.001, x: 0, y: 0 }), changed()))
  $('turn').addEventListener('click', () => {
    const s = current()
    Object.assign(s, { turn: (s.turn + 1) % 4, x: 0, y: 0 })
    changed()
  })
  for (const id of ['bright', 'contrast'])
    $(id).addEventListener('input', () => {
      current()[id] = Number($(id).value)
      changed({ quick: true })
    })
  $('invert').addEventListener('change', () => ((current().invert = $('invert').checked), changed()))
  $('seam').addEventListener('change', () => ((state.seam = $('seam').checked), changed()))
  $('everywhere').addEventListener('click', () => {
    const now = state.slots[side]
    state.slots = state.slots.map(() => ({ ...now }))
    changed()
    note('said', 'Every side now shows this photo.')
  })

  $('remove').addEventListener('click', () => {
    const id = photoOf(current()).id
    photos.delete(id)
    store.drop(id).catch(() => {})
    // Sides that showed it go back to another photo of yours, or to the sample.
    const next = [...photos.keys()].filter((k) => k !== 'sample').at(-1) || 'sample'
    state.slots = state.slots.map((s) => (s.photo === id ? slot(next) : s))
    if (state.around.photo === id) state.around = slot(next)
    changed()
  })

  // ---- settings --------------------------------------------------------------------------------

  const choose = (name, use) => all(`input[name="${name}"]`).forEach((i) => i.addEventListener('change', () => i.checked && use(i.value)))
  choose('look', (v) => view?.setMode(v))
  choose('shape', (v) => {
    state.shape = v
    side = 0
    framed = null
    note('sideNotice', mend())
    changed()
    view?.reset()
  })
  /** A shade in one piece needs its open sides next to each other. Says what had to change. */
  function mend() {
    if (!ring()) return ''
    const list = state.kinds[state.shape]
    if (!kinds().includes('photo')) list[0] = 'photo'
    const now = kinds()
    if (slides() || (S.runs(now, true).length === 1 && now.filter((k) => k !== 'open').length > 1)) return ''
    list.forEach((k, i) => k === 'open' && (list[i] = 'solid'))
    return 'In one piece, open sides have to be next to each other. They are solid now.'
  }
  choose('build', (v) => {
    state.slide.on = v === 'slide'
    framed = null
    note('sideNotice', mend())
    changed()
    if (!state.slide.on) return
    // Once the new parts are built, they slide together to show how it works.
    requestAnimationFrame(() => view?.assemble())
  })
  choose('mode', (v) => ((state.mode = v), changed()))
  choose('relief', (v) => ((state.relief = v), changed()))
  choose('empty', (v) => ((current().light = v === 'light'), changed()))
  choose('count', (v) => {
    state.cylinder.around = Number(v)
    // One photo per side only makes sense with sides.
    if (Number(v) > 1 && state.mode === 'around' && photoOf(state.around).width / photoOf(state.around).height < 2) state.mode = 'each'
    changed()
  })
  choose('glow', (v) => {
    const lit = { 1: [0], 2: [0, 2], 3: [0, 1, 3], 4: [0, 1, 2, 3] }[v]
    const next = state.kinds.box.map((k, i) => (lit.includes(i) ? 'photo' : k === 'open' ? 'open' : 'solid'))
    state.kinds.box = slides() || S.runs(next, true).length === 1 ? next : next.map((k) => (k === 'open' ? 'solid' : k))
    if (!lit.includes(side)) side = 0
    note('sideNotice', '')
    changed()
  })
  choose('kind', (v) => {
    const list = state.kinds[state.shape]
    const next = kinds()
    next[side] = v
    const problem = !next.includes('photo') ? 'Keep at least one side for a photo.' : slides() ? '' : next.filter((k) => k !== 'open').length < 2 && ring() ? 'Keep at least two sides so it can stand. For a single photo, pick the panel.' : S.runs(next, ring()).length > 1 ? 'Open sides have to be next to each other, or the shade falls apart.' : ''
    note('sideNotice', problem)
    if (!problem) list[side] = v
    changed()
  })
  for (const input of all('[data-bind]')) {
    const path = input.dataset.bind
    if (input.type === 'checkbox') {
      input.addEventListener('change', () => (write(path, input.checked), (framed = null), changed()))
      continue
    }
    if (input.tagName === 'SELECT') {
      input.addEventListener('change', () => (write(path, path === 'lantern.sides' ? Number(input.value) : input.value), note('sideNotice', mend()), changed()))
      continue
    }
    const range = () => [Number(input.min), Number(input.max)]
    input.addEventListener('input', () => {
      const v = input.valueAsNumber
      const [low, high] = range()
      const fine = v >= low && v <= high
      if (fine) input.removeAttribute('aria-invalid')
      else input.setAttribute('aria-invalid', 'true')
      limits(input, fine ? '' : `${input.closest('.num').firstChild.textContent.trim() || 'This'} works from ${low} to ${high} mm.`)
      if (!fine) return
      write(path, v)
      changed({ quick: true })
    })
    // Leaving the field settles on the nearest size that works.
    input.addEventListener('blur', () => {
      const v = input.valueAsNumber
      if (Number.isFinite(v)) write(path, clamp(v, ...range()))
      limits(input, '')
      changed()
    })
    input.addEventListener('keydown', (e) => e.key === 'Enter' && input.blur())
  }
  /** Says under a group of fields what its sizes can be. */
  function limits(input, text) {
    const box = input.closest('.fields')
    let p = box.nextElementSibling
    if (!p?.classList.contains('limits')) {
      if (!text) return
      p = document.createElement('p')
      p.className = 'notice limits'
      p.setAttribute('role', 'status')
      box.after(p)
    }
    p.textContent = text
  }
  function helps() {
    const wide = lay?.slide && lay.slide.edge > state.frame[state.shape] + 0.05
    $('postHelp').hidden = !wide
    if (wide) $('postHelp').textContent = `The corner posts are ${number.format(lay.slide.edge)} mm wide, because they have to hold the panels.`
    const room = lay && state.shape !== 'panel' ? S.roomForLight({ ...lay, s: { ...lay.s, gap: state.gap } }) : 0
    $('baseHelp').textContent = `There is room for a light up to ${room} mm wide. Set the cable slot to 0 for a battery light.`
  }

  // ---- everything around it --------------------------------------------------------------------

  $('add').addEventListener('click', () => $('files').click())
  $('files').addEventListener('change', () => {
    const list = [...$('files').files]
    $('files').value = ''
    add(list)
  })
  let over = 0
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files')
  addEventListener('dragenter', (e) => hasFiles(e) && (over++, ($('drop').hidden = false)))
  addEventListener('dragleave', (e) => hasFiles(e) && --over <= 0 && ((over = 0), ($('drop').hidden = true)))
  addEventListener('dragover', (e) => hasFiles(e) && e.preventDefault())
  addEventListener('drop', (e) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    over = 0
    $('drop').hidden = true
    add(e.dataTransfer.files)
  })
  addEventListener('paste', (e) => {
    const list = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'))
    if (list.length) e.preventDefault(), add(list)
  })
  $('download').addEventListener('click', () => download())
  $('closer').addEventListener('click', () => view?.zoomBy(1.2))
  $('farther').addEventListener('click', () => view?.zoomBy(1 / 1.2))
  $('home').addEventListener('click', () => view?.reset())
  $('apart').addEventListener('click', () => apart($('apart').getAttribute('aria-pressed') !== 'true'))
  let sure
  $('restart').addEventListener('click', async () => {
    const b = $('restart')
    if (!sure) {
      b.textContent = 'Clear your photos and settings?'
      b.classList.add('sure')
      sure = setTimeout(() => {
        sure = 0
        b.textContent = 'Start over'
        b.classList.remove('sure')
      }, 4000)
      return
    }
    clearTimeout(sure)
    sure = 0
    b.textContent = 'Start over'
    b.classList.remove('sure')
    clearTimeout(saving)
    await store.clear().catch(() => {})
    for (const id of [...photos.keys()]) if (id !== 'sample') photos.delete(id)
    state = fresh()
    side = 0
    framed = null
    changed()
    view?.reset()
  })
  let width = innerWidth
  addEventListener('resize', () => innerWidth !== width && ((width = innerWidth), drawPlacer()))

  async function start() {
    take(makeDemoImage(), 'Mountain lake', 'sample')
    try {
      const [kept, work] = await Promise.all([store.photos(), store.work()])
      for (const p of kept || []) {
        try {
          const image = await decode(new Blob([p.bytes], { type: 'image/jpeg' }))
          take(image, p.name, p.id)
          image.close?.()
        } catch {
          store.drop(p.id).catch(() => {})
        }
      }
      if (work) {
        const w = JSON.parse(work)
        restore(w.state, state)
        for (const list of Object.values(state.kinds)) list.forEach((k, i) => ['photo', 'solid', 'open'].includes(k) || (list[i] = 'photo'))
        side = Number(w.side) || 0
        mend()
        saved('Saved on this device')
      }
    } catch {
      canSave = false
      saved('This browser can’t save your work. Keep the tab open.')
    }
    render()
    build(false)
  }
  // For checks and for the curious.
  globalThis.studio = { get state() { return state }, get parts() { return parts }, get lay() { return lay }, get view() { return view }, photos, build, changed, pick, save }
  start()
})()
