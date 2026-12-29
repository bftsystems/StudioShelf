'use strict'
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)],
  side = $('aside'),
  out = $('.preview'),
  dlg = $('dialog'),
  title = $('.title')
const el = (tag, html = '', cls = '', parent) => {
  let v = document.createElement(tag)
  v.className = cls
  v.innerHTML = html
  parent?.append(v)
  return v
}
const fmt = (x, d = 2) =>
    Number.isFinite(+x) ? Number((+x).toFixed(d)).toLocaleString('en-US', { maximumFractionDigits: d }) : '—',
  clamp = (x, l, h) => Math.max(l, Math.min(h, x)),
  range = (n) => Array.from({ length: Math.max(0, Math.floor(n)) }, (_, i) => i),
  sum = (a) => a.reduce((p, x) => p + x, 0),
  uid = () => crypto.randomUUID(),
  clone = structuredClone
let state = {},
  app,
  tool,
  projectName = '',
  paint,
  redraw,
  dispose,
  killView,
  job,
  revision = 0,
  timer,
  notice,
  undo = [],
  redo = [],
  liveId = null
function warn(s) {
  let t = $('#toast')
  t.textContent = s
  t.hidden = false
  clearTimeout(notice)
  notice = setTimeout(() => (t.hidden = true), 3800)
}
function check(ok, s) {
  if (!ok) throw Error(s)
}
function busy(s = '') {
  $('#busy').textContent = s
}
function button(parent, name, fn, cls = '') {
  let b = el('button', name, cls, parent)
  b.onclick = async () => {
    try {
      await fn(b)
    } catch (e) {
      warn(e.message)
      console.warn(e)
    }
  }
  return b
}
function download(name, b) {
  let a = el('a')
  a.href = URL.createObjectURL(b instanceof Blob ? b : new Blob([b]))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
const dataURL = (f) =>
  new Promise((ok, no) => {
    let r = new FileReader()
    r.onload = () => ok(r.result)
    r.onerror = no
    r.readAsDataURL(f)
  })
function picker(types, cb) {
  let f = el('input')
  f.type = 'file'
  f.accept = types
  f.onchange = () => Promise.resolve(cb(f.files[0])).catch((e) => warn(e.message))
  f.click()
}
function modal(head) {
  dlg.innerHTML =
    '<div class="row"><h2>' + esc(head) + '</h2><button class="push" aria-label="Close">✕</button></div>'
  dlg.querySelector('button').onclick = () => dlg.close()
  if (!dlg.open) dlg.showModal()
  return dlg
}
const db = new Promise((ok, no) => {
  let r = indexedDB.open('BFT-Shelf', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('projects')
  r.onerror = () => no(r.error)
  r.onsuccess = () => ok(r.result)
})
async function storage(method, ...args) {
  let d = await db
  return new Promise((ok, no) => {
    let tx = d.transaction('projects', method.startsWith('get') ? 'readonly' : 'readwrite'),
      r = tx.objectStore('projects')[method](...args)
    tx.oncomplete = () => ok(r.result)
    tx.onabort = () => no(tx.error)
  })
}
function save() {
  let d = modal('Save a project')
  el('p', 'Projects stay in this browser. Download a copy to move your work or keep a backup.', '', d)
  let input = el('input', '', '', d)
  input.value = projectName || tool[1] + ' ' + new Date().toLocaleDateString()
  input.select()
  let r = el('div', '', 'row', d)
  r.style.marginTop = '14px'
  const record = () => ({
    thumb: thumb(),
    shelf: 1,
    id: uid(),
    name: input.value.trim() || tool[1],
    app,
    state,
    time: Date.now(),
  })
  button(
    r,
    'Save copy',
    async () => {
      let p = record()
      await storage('put', p, p.id)
      projectName = p.name
      dlg.close()
      warn('Saved in Projects')
    },
    'primary',
  )
  button(r, 'Download file', () => {
    let p = record()
    download(p.name.replace(/[^\w-]/g, '-') + '.shelf', JSON.stringify(p))
    dlg.close()
  })
}
async function projects() {
  let d = modal('Projects')
  button(
    d,
    'Open .shelf file',
    () =>
      picker('.shelf,.json', async (f) => {
        let p = JSON.parse(await f.text())
        check(
          p.shelf === 1 && catalog.some((t) => !t[5] && t[0] === p.app) && p.state && validSettings(p.state),
          'Invalid or unsupported Studio Shelf settings.',
        )
        navigate(p.app, p.state, p.name)
      }),
    'primary',
  )
  let list = (await storage('getAll')).filter((t) => t.shelf).sort((a, b) => b.time - a.time)
  if (!list.length) el('p', 'Save your first project from a tool, or import a project file.', '', d)
  for (let p of list) {
    let b = el('div', '', 'box', d)
    b.style.marginTop = '12px'
    if (p.thumb?.startsWith('data:image/')) {
      let img = el('img', '', 'projthumb', b)
      img.src = p.thumb
    }
    el('h3', esc(p.name), '', b)
    el('p', esc(catalog.find((t) => t[0] === p.app)?.[1] + ' · ' + new Date(p.time).toLocaleString()), '', b)
    let r = el('div', '', 'row', b)
    button(r, 'Open', () => navigate(p.app, p.state, p.auto ? '' : p.name))
    button(r, 'Backup', () => download(p.app + '.shelf', JSON.stringify(p)))
    button(r, 'Delete', async () => {
      if (confirm('Delete this saved copy?')) {
        await storage('delete', p.id)
        if (p.auto) delete memo[p.app]
        b.remove()
      }
    })
  }
}
function navigate(id, s, name = '') {
  history.pushState(null, '', '#' + id)
  resume(id, s, name)
}
function validSettings(o, depth = 0) {
  if (depth > 12) return false
  if (o == null || typeof o === 'boolean' || (typeof o === 'number' && isFinite(o))) return true
  if (typeof o === 'string')
    return o.length < 120000000 && !/[<>]/.test(o) && !/^\s*(?:https?:|file:|javascript:|blob:)/i.test(o)
  return (
    typeof o === 'object' &&
    Object.keys(o).length < 20000 &&
    Object.entries(o).every(
      ([k, v]) =>
        /^[a-z0-9_]+$/i.test(k) &&
        !['__proto__', 'constructor', 'prototype'].includes(k) &&
        validSettings(v, depth + 1),
    )
  )
}
function choose() {
  let d = modal('All tools'),
    i = el('input', '', '', d)
  i.placeholder = 'Find a tool'
  let g = el('div', '', '', d)
  function fill() {
    g.replaceChildren()
    for (let [id, n, , desc, icon, path] of catalog)
      if ((n + ' ' + desc).toLowerCase().includes(i.value.toLowerCase()))
        button(
          g,
          ic(icon) + esc(n),
          () =>
            path
              ? location.assign(
                  path === 'figure' ? '../apps/formcast/figures.html' : '../apps/' + path + '/index.html',
                )
              : navigate(id),
          'ghost',
        )
  }
  i.oninput = fill
  fill()
  i.focus()
}
function parseNum(v) {
  v = ('' + v).trim().replaceAll(',', '').replace(/["″]$/, '')
  let m = v.match(/^([+-]?)(?:(\d+)[ -])?(\d+)\/(\d+)$/)
  return m ? (m[1] === '-' ? -1 : 1) * (+(m[2] || 0) + m[3] / m[4]) : v === '' ? NaN : +v
}
function frac(n, d = 16) {
  let a = Math.round(Math.abs(n) * d),
    b = Math.floor(a / d),
    c = a % d
  while (c && c % 2 === 0) {
    c /= 2
    d /= 2
  }
  return (n < 0 ? '−' : '') + (!c || b ? b : '') + (c ? (b ? ' ' : '') + c + '/' + d : '') + '″'
}
function switchUnits(oldValue, newValue) {
  const factor = (v) => (v === 'in' ? 25.4 : v === 'cm' ? 10 : 1)
  if (state.done)
    state.done = state.done
      .split(/[,;]/)
      .map((x) => +((parseNum(x) * factor(oldValue)) / factor(newValue)).toFixed(8))
      .join(',')
  for (let k of ['boards', 'panels', 'list']) {
    if (typeof state[k] !== 'string') continue
    let lines = state[k].split('\n')
    state[k] = lines
      .map((line) => {
        let row = line.split(/[,x×]/)
        return row
          .map((x, i) =>
            i === row.length - 1 || !Number.isFinite(parseNum(x))
              ? x
              : +((parseNum(x) * factor(oldValue)) / factor(newValue)).toFixed(8),
          )
          .join(',')
      })
      .join('\n')
  }
}
const init = (k, v) => (state[k] ??= v),
  unit = () => state.unit || 'mm',
  mult = () => (unit() === 'in' ? 25.4 : unit() === 'cm' ? 10 : 1),
  dist = (v, n = 2) => fmt(v / mult(), n) + ' ' + unit()
const section = (s) => el('h3', s, '', side),
  hint = (s) => el('p', s, '', side),
  act = (s, f, c) => button(side, s, f, c),
  note = (s) => el('p', s, 'note', out),
  box = (s) => el('div', s ? '<h3>' + s + '</h3>' : '', 'box', out),
  row = (p) => el('div', '', 'row', p),
  error = (s) => el('p', esc(s), 'error', out)
function stats(o) {
  el(
    'div',
    Object.entries(o)
      .map(([k, v]) => '<div><small>' + esc(k) + '</small><b>' + esc(v) + '</b></div>')
      .join(''),
    'stats',
    out,
  )
}
function field(k, n, v, type = 'text', half = false, opts = {}) {
  let l = el('label', esc(n), half ? 'half' : '', side),
    t = el(['select', 'textarea'].includes(type) ? type : 'input', '', '', l)
  t.dataset.key = k
  let val = init(k, v)
  if (type === 'select') for (let [a, b] of Object.entries(opts)) t.add(new Option(b, a))
  else if (type !== 'textarea') t.type = type
  if (type === 'checkbox') {
    l.className = 'check'
    l.prepend(t)
    t.checked = val
  } else t.value = val
  t[type === 'select' || type === 'checkbox' ? 'onchange' : 'oninput'] = () => {
    if (k === 'unit') switchUnits(state.unit, t.value)
    state[k] = type === 'checkbox' ? t.checked : t.value
    if (type === 'select' || type === 'checkbox') {
      let from = t.getBoundingClientRect().top
      controls()
      let next = side.querySelector('[data-key=' + k + ']')
      if (next && innerWidth <= 860) window.scrollBy(0, next.getBoundingClientRect().top - from)
    }
    update()
  }
  return t
}
function num(k, n, v, min = -1e6, max = 1e6, unitDim = false, integer = false) {
  let u = unitDim ? mult() : 1,
    t = field(k, n + (unitDim ? ' · ' + unit() : ''), v, 'text', true)
  t.value = +Number(state[k] / u).toFixed(5)
  t.inputMode = unitDim ? 'text' : 'decimal'
  t.oninput = () => {
    let z = parseNum(t.value) * u,
      valid = Number.isFinite(z) && z >= min - 1e-7 && z <= max + 1e-7 && (!integer || Number.isInteger(z))
    t.style.borderColor = valid ? '' : '#c63d16'
    t.setCustomValidity(
      valid ? '' : 'Use ' + fmt(min / u, 4) + ' to ' + fmt(max / u, 4) + (integer ? ' in whole numbers' : ''),
    )
    if (valid) {
      state[k] = clamp(z, min, max)
      update()
    } else {
      busy('Check input')
      out.inert = true
      out.style.opacity = '.55'
    }
  }
  t.onblur = () => {
    if (!t.checkValidity()) {
      warn(t.validationMessage)
      t.value = +Number(state[k] / u).toFixed(5)
      t.style.borderColor = ''
      t.setCustomValidity('')
      update()
    }
  }
  return t
}
const dim = (k, n, v, min = 0.1, max = 10000) => num(k, n, v, min, max, true),
  count = (k, n, v, min = 1, max = 200) => num(k, n, v, min, max, false, true)
const opt = (k, n, o, v) => field(k, n, v ?? Object.keys(o)[0], 'select', false, o),
  ch = (k, n, v = false) => field(k, n, v, 'checkbox'),
  txt = (k, n, v = '', lines = 0) => {
    let a = field(k, n, v, lines ? 'textarea' : 'text')
    if (lines) a.rows = lines
    return a
  },
  color = (k, n, v) => field(k, n, v, 'color', true)
const units = (v = 'mm') =>
  opt(
    'unit',
    'Measurements',
    { mm: 'Millimeters', in: 'Inches · accepts 2 3/8', cm: 'Centimeters' },
    prefs().unit || v,
  )
function file(k, n, types = 'image/*', callback) {
  let l = el('label', esc(n), '', side),
    i = el('input', '', '', l)
  i.type = 'file'
  i.accept = types
  i.onchange = async () => {
    let f = i.files[0]
    if (!f) return
    try {
      check(f.size < 75e6, 'Choose a file under 75 MB.')
      let u = await dataURL(f)
      if (callback) await callback(u, f)
      else state[k] = u
      state[k + 'Name'] = f.name
      controls()
      update()
    } catch (e) {
      warn(e.message)
    }
  }
  if (state[k]) {
    el('small', esc(state[k + 'Name'] || 'Imported'), 'note', l)
    button(side, 'Clear file', () => {
      delete state[k]
      controls()
      update()
    })
  }
}
function csv(name, rows) {
  download(
    name + '.csv',
    new Blob(
      [
        '\uFEFF' +
          rows
            .map((r) =>
              r.map((v) => '"' + ('' + v).replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"').join(','),
            )
            .join('\r\n'),
      ],
      { type: 'text/csv' },
    ),
  )
}
function table(title, headers, data, parent) {
  let b = parent || box(title)
  let t = el(
    'div',
    '<table><thead><tr>' +
      headers.map((x) => '<th>' + esc(x) + '</th>').join('') +
      '</tr></thead><tbody>' +
      data.map((r) => '<tr>' + r.map((x) => '<td>' + esc(x) + '</td>').join('') + '</tr>').join('') +
      '</tbody></table>',
    'scroll',
    b,
  )
  button(b, 'Download CSV', () => csv(app, [headers, ...data])).style.marginTop = '12px'
  return b
}
function panel() {
  let p = el('div', '', 'panel', out),
    g = el('div', '', 'stage', p),
    a = el('div', '', 'actions', p)
  button(a, '⛶', () => {
    g.parentElement.classList.toggle('expanded')
    window.dispatchEvent(new Event('resize'))
  }).setAttribute('aria-label', 'Full screen')
  return [g, a]
}
const rect = (x, y, w, h, c = '#dae4d8', s = '#416555', r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}" stroke="${s}"/>`
const line = (x, y, a, b, c = '#46665a', w = 1) =>
  `<path d="M${x} ${y}L${a} ${b}" stroke="${c}" stroke-width="${w}" fill="none"/>`
const label = (x, y, t, size = 15, c = '#264338', anchor = 'middle') =>
  `<text x="${x}" y="${y}" font-size="${size}" font-family="sans-serif" text-anchor="${anchor}" fill="${c}">${esc(t)}</text>`
const circle = (x, y, r, c = '#fff', s = '#356754') =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${s}"/>`
const palette = ['#9fbca7', '#eeb888', '#98bec8', '#c0acd5', '#df9986', '#dcc779']
function svg(w, h, body, ww = w, hh = h) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ww}mm" height="${hh}mm" viewBox="0 0 ${w} ${h}">${body}</svg>`
}
async function imageLoad(u) {
  let i = new Image()
  i.src = u
  await i.decode()
  return i
}
function canvas(w, h) {
  let c = el('canvas')
  c.width = w
  c.height = h
  return c
}
async function pdf(xml, W, H, scale = false) {
  let p = new jsPDF({ compress: true, unit: 'mm', format: 'letter', orientation: W > H ? 'l' : 'p' }),
    w = p.internal.pageSize.getWidth() - 20,
    h = p.internal.pageSize.getHeight() - 28,
    r = scale ? 1 : Math.min(w / W, h / H),
    cols = Math.ceil((W * r) / w - 1e-7),
    rows = Math.ceil((H * r) / h - 1e-7)
  check(cols * rows <= 80, 'Over 80 pages at full size. Export SVG or reduce the work area.')
  let img = await imageLoad('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml))
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      let c = canvas(Math.round(w * 8), Math.round(h * 8)),
        ctx = c.getContext('2d')
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, c.width, c.height)
      ctx.drawImage(img, -i * c.width, -j * c.height, (W * r * c.width) / w, (H * r * c.height) / h)
      if (j || i) p.addPage()
      p.addImage(c, 'PNG', 10, 10, w, h)
      p.setDrawColor(130)
      p.rect(10, 10, w, h)
      p.setFontSize(9)
      p.text(
        (scale ? '100% | Print actual size' : 'Fit to page') +
          '  |  Row ' +
          (j + 1) +
          ' / ' +
          rows +
          '  Col ' +
          (i + 1) +
          ' / ' +
          cols +
          '  |  50 mm check',
        10,
        h + 17,
      )
      p.setDrawColor(10)
      p.line(w - 42, h + 16, w + 8, h + 16)
    }
  download(app + '.pdf', p.output('blob'))
}
function drawing(w, h, body, physical = false) {
  let [g, a] = panel(),
    xml = svg(w, h, body)
  g.innerHTML = xml
  button(a, 'SVG', () => download(app + '.svg', xml))
  button(a, 'PDF', () => pdf(xml, w, h))
  if (physical) button(a, '1∶1 tiled PDF', () => pdf(xml, w, h, true), 'primary')
  return [g.querySelector('svg'), a]
}
function pt(e, v) {
  let p = new DOMPoint(e.clientX, e.clientY).matrixTransform(v.getScreenCTM().inverse())
  return [p.x, p.y]
}
function controls() {
  side.replaceChildren()
  redraw()
  localSuggestions()
  section('Project')
  act('Reset to example', () => {
    if (confirm('Reset these settings? Save a copy first to keep your changes.')) navigate(app, {})
  })
  act('See result ↑', () => document.querySelector('main').scrollIntoView(), 'mobile primary')
}
function update(now = false) {
  take()
  out.inert = false
  out.style.opacity = ''
  clearTimeout(timer)
  let id = ++revision
  job?.terminate()
  job = null
  busy('')
  timer = setTimeout(
    async () => {
      killView?.()
      killView = null
      out.replaceChildren()
      try {
        await paint(id)
      } catch (e) {
        if (id === revision) {
          error(e.message)
          console.warn(e)
        }
      } finally {
        if (id === revision) busy('')
      }
    },
    now ? 0 : 160,
  )
}

const stl = (p, f) => {
  const b = new ArrayBuffer(84 + (f.length / 3) * 50),
    d = new DataView(b)
  new Uint8Array(b).set(strToU8('Formcast | millimeters | Z up'))
  d.setUint32(80, f.length / 3, true)
  let k = 84
  function num(v) {
    d.setFloat32(k, v, true)
    k += 4
  }
  for (let i = 0; i < f.length; i += 3) {
    let a = f[i] * 3,
      j = f[i + 1] * 3,
      c = f[i + 2] * 3
    let x = p[j] - p[a],
      y = p[j + 1] - p[a + 1],
      z = p[j + 2] - p[a + 2],
      u = p[c] - p[a],
      v = p[c + 1] - p[a + 1],
      w = p[c + 2] - p[a + 2]
    let nx = y * w - z * v,
      ny = z * u - x * w,
      nz = x * v - y * u,
      r = Math.hypot(nx, ny, nz) || 1
    num(nx / r)
    num(ny / r)
    num(nz / r)
    for (let q of [a, j, c]) {
      num(p[q])
      num(p[q + 1])
      num(p[q + 2])
    }
    k += 2
  }
  return new Blob([b], { type: 'model/stl' })
}
function markup(p, f, xml) {
  const chunks = []
  let buf = xml
    ? '<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model"><mesh><vertices>'
    : '# Formcast, units mm, +Z up\no Formcast\n'
  const flush = () => {
    chunks.push(strToU8(buf))
    buf = ''
  }
  for (let i = 0; i < p.length; i += 3) {
    let a = p[i],
      b = p[i + 1],
      c = p[i + 2]
    buf += xml ? `<vertex x="${a}" y="${b}" z="${c}"/>` : `v ${a} ${b} ${c}\n`
    if (buf.length > 262144) flush()
  }
  if (xml) buf += '</vertices><triangles>'
  for (let i = 0; i < f.length; i += 3) {
    let a = f[i],
      b = f[i + 1],
      c = f[i + 2]
    buf += xml ? `<triangle v1="${a}" v2="${b}" v3="${c}"/>` : `f ${a + 1} ${b + 1} ${c + 1}\n`
    if (buf.length > 262144) flush()
  }
  if (xml) buf += '</triangles></mesh></object></resources><build><item objectid="1"/></build></model>'
  flush()
  if (!xml) return new Blob(chunks, { type: 'model/obj' })
  let data = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0)),
    pos = 0
  for (let c of chunks) {
    data.set(c, pos)
    pos += c.length
  }
  const pkg = zipSync(
    {
      '[Content_Types].xml': strToU8(
        '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
      ),
      '_rels/.rels': strToU8(
        '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
      ),
      '3D/3dmodel.model': data,
    },
    { level: 4 },
  )
  return new Blob([pkg], { type: 'model/3mf' })
}

function selectIn(p, items, fn) {
  let t = el('select', '', '', p)
  for (let [k, v] of Object.entries(items)) t.add(new Option(v, k))
  t.onchange = () => fn(t.value)
  return t
}
let savedCamera = null,
  viewKey = null
function viewport(stage, actions, items, walk = false) {
  let screen = canvas(10, 10),
    context = screen.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true })
  if (!context) return softwareView(stage, actions, items)
  let r = new T.WebGLRenderer({ canvas: screen, context, antialias: true, preserveDrawingBuffer: true }),
    world = new T.Scene(),
    cam = new T.PerspectiveCamera(36, 1, 0.1, 1e5),
    c = r.domElement
  stage.append(c)
  r.setPixelRatio(Math.min(2, devicePixelRatio))
  world.background = new T.Color('#ecf0e9')
  let group = new T.Group()
  world.add(group)
  for (let a of items) {
    let g = a.pos ? new T.BufferGeometry() : new T.BoxGeometry(...a.size)
    if (a.pos) {
      g.setAttribute('position', new T.BufferAttribute(a.pos, 3))
      g.setIndex(new T.BufferAttribute(a.idx, 1))
      if (a.colors) {
        g = g.toNonIndexed()
        g.setAttribute('color', new T.BufferAttribute(a.colors, 3))
      }
      g.computeVertexNormals()
    }
    let material = new T.MeshStandardMaterial({
      flatShading: true,
      roughness: 0.75,
      color: a.colors ? '#ffffff' : a.color || '#679580',
      vertexColors: !!a.colors,
      side: T.DoubleSide,
      transparent: !!a.alpha,
      opacity: a.alpha ?? 1,
    })
    if (a.photo && a.photo.startsWith('data:image/')) {
      material.map = new T.TextureLoader().load(a.photo, () => render())
      material.map.colorSpace = T.SRGBColorSpace
      material.color.set('#fff')
    }
    let m = new T.Mesh(g, material)
    if (a.at) m.position.set(...a.at)
    group.add(m)
    if (!a.pos && !a.photo) {
      let wire = new T.LineSegments(
        new T.EdgesGeometry(g),
        new T.LineBasicMaterial({ color: '#34443d', transparent: true, opacity: 0.35 }),
      )
      wire.position.copy(m.position)
      group.add(wire)
    }
  }
  let b = new T.Box3().setFromObject(group),
    o = b.getCenter(new T.Vector3()),
    size = b.getSize(new T.Vector3()),
    D = Math.max(1, size.length()),
    light = new T.DirectionalLight(0xfff5de, 2.4)
  light.position.set(-1, -2, 4)
  world.add(light, new T.HemisphereLight(0xffffff, 0x8c9f9a, 2))
  let fill = new T.DirectionalLight(0xd6eeff, 1.1)
  fill.position.set(1, 3, 2)
  world.add(fill)
  if (walk) world.children.filter((x) => x.isLight).forEach((x) => (x.intensity *= state.brightness / 100))
  let grid = new T.GridHelper(D * 2, 40, 0x9cad9c, 0xd2dcd2)
  grid.rotation.x = Math.PI / 2
  grid.position.set(o.x, o.y, b.min.z - D * 0.002)
  world.add(grid)
  cam.up.set(0, 0, 1)
  cam.near = D * 0.0001
  cam.far = D * 50
  cam.position.set(...o.toArray()).add(new T.Vector3(0.9, -1.35, 1).multiplyScalar(D))
  if (app === 'forge') directEdit(c, cam, group)
  let orbit = new OrbitControls(cam, c)
  orbit.target.copy(o)
  orbit.minDistance = D * 0.02
  orbit.maxDistance = D * 10
  let walking = false
  function render() {
    r.render(world, cam)
  }
  function fit() {
    let w = stage.clientWidth,
      h = stage.clientHeight
    cam.aspect = w / h
    cam.updateProjectionMatrix()
    r.setSize(w, h, false)
    render()
  }
  let key = app + '-' + items[0]?.name
  function look(x, y, z) {
    walking = false
    cam.fov = 36
    orbit.enableZoom = true
    orbit.target.copy(o)
    cam.position
      .copy(o)
      .add(new T.Vector3(x, y, z).normalize().multiplyScalar(D * 1.58 * Math.max(1, 0.94 / cam.aspect)))
    cam.updateProjectionMatrix()
    orbit.update()
    render()
  }
  fit()
  if (savedCamera && viewKey === key) {
    let [v, t] = savedCamera
    cam.position.copy(v).multiplyScalar(D).add(o)
    orbit.target.copy(t).multiplyScalar(D).add(o)
    orbit.update()
    render()
  } else look(1, -1.45, 1.05)
  orbit.addEventListener('change', render)
  let ro = new ResizeObserver(fit)
  ro.observe(stage)
  button(actions, 'Orbit', () => look(1, -1.45, 1.05))
  button(actions, 'Top', () => look(0, -0.00001, 1))
  button(actions, 'Front', () => look(0, -1, 0))
  button(actions, 'Edges', () => {
    group.children.forEach((m) => {
      if (m.isMesh) m.material.wireframe = !m.material.wireframe
    })
    render()
  })
  function move(dir) {
    if (!walking) return
    let delta = new T.Vector3()
    cam.getWorldDirection(delta)
    delta.z = 0
    delta.normalize()
    if ('ad'.includes(dir)) delta.applyAxisAngle(cam.up, Math.PI / 2)
    delta.multiplyScalar('wa'.includes(dir) ? 180 : -180)
    cam.position.add(delta)
    orbit.target.add(delta)
    orbit.update()
    render()
  }
  function keydown(e) {
    if (walking && e.key.length === 1 && 'wasd'.includes(e.key) && !e.target.closest('input,select,textarea'))
      move(e.key)
  }
  if (walk) {
    button(actions, 'Walk inside', () => {
      walking = true
      cam.position.set(o.x, b.min.y + size.y * 0.16, Math.min(1610, size.z * 0.72))
      orbit.target.copy(cam.position).add(new T.Vector3(0, D * 0.022, -D * 0.003))
      orbit.enableZoom = false
      cam.fov = 74
      cam.updateProjectionMatrix()
      orbit.update()
      render()
      warn('Drag to look. Move with WASD or the arrows.')
    })
    for (let [d, t] of Object.entries({ a: '←', w: '↑', s: '↓', d: '→' })) button(actions, t, () => move(d))
    window.addEventListener('keydown', keydown)
  }
  button(actions, 'PNG', () => {
    render()
    c.toBlob((blob) => download(app + '.png', blob))
  })
  killView = () => {
    if (!walking) {
      viewKey = key
      savedCamera = [cam.position.clone().sub(o).divideScalar(D), orbit.target.clone().sub(o).divideScalar(D)]
    } else savedCamera = null
    ro.disconnect()
    window.removeEventListener('keydown', keydown)
    orbit.dispose()
    world.traverse((a) => {
      a.geometry?.dispose()
      a.material?.map?.dispose()
      a.material?.dispose()
    })
    r.dispose()
    r.forceContextLoss()
  }
}
async function loadModel(url, name) {
  check(/^data:/.test(url), 'Choose an embedded model.')
  let buf = await (await fetch(url)).arrayBuffer(),
    ext = name.split('.').pop().toLowerCase(),
    obj
  if (ext === 'stl' || ext === 'ply') {
    let g = new (ext === 'stl' ? STLLoader : PLYLoader)().parse(buf)
    check(g.index || ext === 'stl', 'A point cloud needs a triangulated mesh. Select the meshed PLY.')
    obj = new T.Mesh(g)
  } else if (ext === 'obj') obj = new OBJLoader().parse(new TextDecoder().decode(buf))
  else if (ext === '3mf') obj = new ThreeMFLoader().parse(buf)
  else if (ext === 'glb') {
    let mgr = new T.LoadingManager()
    mgr.setURLModifier((u) => {
      check(/^(blob:|data:)/.test(u), 'External textures are unsupported. Embed assets in the GLB.')
      return u
    })
    obj = (await new GLTFLoader(mgr).parseAsync(buf, '')).scene
    obj.rotateX(Math.PI / 2)
    obj.scale.multiplyScalar(1000)
  } else throw Error('Unsupported mesh format.')
  let pos = [],
    idx = []
  obj.updateMatrixWorld(true)
  obj.traverse((m) => {
    if (m.isMesh) {
      let g = m.geometry.clone().applyMatrix4(m.matrixWorld),
        p = g.getAttribute('position'),
        offset = pos.length / 3
      check(offset + p.count <= 3600000, 'Simplify this mesh to under 1.2 million triangles first.')
      for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i))
      for (let i = 0; i < (g.index?.count || p.count); i++) idx.push(offset + (g.index ? g.index.getX(i) : i))
    }
  })
  check(idx.length && idx.length % 3 === 0, 'No triangular surface found.')
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) }
}
function printSettings() {
  section('Printer & fit')
  let profile = prefs()
  for (let k of ['printer', 'bx', 'by', 'bz', 'material', 'compX', 'compY', 'compZ'])
    if (profile[k] != null) init(k, profile[k])
  opt('material', 'Material', { PLA: 'PLA', PETG: 'PETG', ABS: 'ABS', TPU: 'TPU' })
  let beds = { nep: [320, 320, 385], a1: [256, 256, 256], mini: [180, 180, 180], std: [220, 220, 250] }
  opt('printer', 'Build volume', {
    nep: 'Neptune 4 Plus · 320 × 320 × 385',
    a1: '256 × 256 × 256 mm',
    std: '220 × 220 × 250 mm',
    mini: '180 × 180 × 180 mm',
    custom: 'Custom',
  })
  if (state.printer === 'custom') {
    dim('bx', 'Bed X', 320, 10)
    dim('by', 'Bed Y', 320, 10)
    dim('bz', 'Height', 385, 10)
  } else [state.bx, state.by, state.bz] = beds[state.printer]
  if (app === 'forge' && state.shape !== 'calibrate') {
    ch('compensate', 'Apply measured cube correction')
    if (state.compensate) for (let k of ['X', 'Y', 'Z']) num('comp' + k, 'Cube ' + k + ' · mm', 20, 17, 23)
  }
  ch('split', 'Split oversized body')
  if (state.split) {
    ch('pins', 'Add alignment dowels', true)
    if (state.pins) {
      dim('pin', 'Pin Ø', 4, 1, 50)
      dim('length', 'Length', 12, 2, 100)
      dim('fit', 'Radial gap', 0.2, 0, 2)
    }
  }
}
function runSolid(s) {
  return new Promise((ok, no) => {
    let w = (job = new Worker('solid.js'))
    w.onmessage = (e) => {
      w.terminate()
      e.data.error ? no(Error(e.data.error)) : ok(e.data)
    }
    w.onerror = (e) => {
      w.terminate()
      no(Error(e.message || 'Serve this folder on GitHub Pages or localhost to use the geometry worker.'))
    }
    w.postMessage(s)
  })
}
function analyze(m) {
  let { pos: p, idx: f } = m,
    risk = 0,
    colors = new Float32Array(f.length * 3),
    thin = 0,
    heat = state.heat || 'plain'
  let v = [0, 1, 2].map(() => new T.Vector3()),
    u = new T.Vector3(),
    l = new T.Vector3(),
    n = new T.Vector3(),
    color = new T.Color()
  let bvh,
    mesh,
    ray = new T.Ray()
  if (heat === 'wall') {
    let g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(p, 3))
    g.setIndex(new T.BufferAttribute(f.slice(), 1))
    bvh = new MeshBVH(g)
  }
  for (let i = 0; i < f.length; i += 3) {
    for (let j = 0; j < 3; j++) v[j].fromArray(p, f[i + j] * 3)
    n.crossVectors(u.subVectors(v[1], v[0]), l.subVectors(v[2], v[0]))
    let area = n.length() / 2
    n.normalize()
    let bad = n.z < -Math.sin(((state.angle || 45) * Math.PI) / 180) && v.some((q) => q.z > 0.08)
    if (bad) risk += area
    if (heat === 'wall') {
      ray.origin
        .copy(v[0])
        .add(v[1])
        .add(v[2])
        .multiplyScalar(1 / 3)
        .addScaledVector(n, -0.0001)
      ray.direction.copy(n).negate()
      let hit = bvh.raycastFirst(ray, T.DoubleSide, 0, state.minwall)
      bad = !!hit
      if (bad) thin += area
    }
    if (heat !== 'plain') {
      color.set(bad ? '#e56337' : '#81afa2')
      for (let j = 0; j < 3; j++) color.toArray(colors, (i + j) * 3)
    }
  }
  m.colors = heat === 'plain' ? null : colors
  return { risk, thin }
}
async function createSolid(id, extra = {}) {
  busy('Building…')
  let s = { ...state, kind: app, ...extra }
  if (s.model) s.raw = await loadModel(s.model, s.modelName)
  delete s.model
  delete s.image
  if (s.ops?.length) {
    s.ops = clone(s.ops)
    for (let o of s.ops)
      if (o.mesh) {
        o.raw = await loadModel(o.mesh, 'tool.stl')
        delete o.mesh
      }
  }
  if (s.shape === 'stencil' || s.text) s.letters = textMask(s.caption)
  if (id !== revision) return
  delete s.after
  let { parts, details, svgpath } = await runSolid(s)
  if (id !== revision) return
  let active = Math.max(
    0,
    parts.findIndex((m) => !m.name.startsWith('Dowel')),
  )
  function show() {
    killView?.()
    killView = null
    out.replaceChildren()
    let m = parts[active],
      { pos, idx, size, vol, name, shells } = m,
      base = app + '-' + name.replace(/ /g, '-'),
      { risk, thin } = analyze(m)
    let [g, a] = panel(),
      r = row(a)
    r.style.width = '100%'
    if (parts.length > 1) {
      let t = selectIn(
        r,
        parts.map((m) => m.name),
        (i) => {
          active = +i
          show()
        },
      )
      t.value = active
      t.setAttribute('aria-label', 'Part')
      button(r, 'All STL · ZIP', async () => {
        let zip = {}
        for (let m of parts) zip[m.name + '.stl'] = new Uint8Array(await stl(m.pos, m.idx).arrayBuffer())
        download(app + '.zip', zipSync(zip))
      })
    }
    if (app !== 'prep')
      button(r, 'Print Prep →', async () =>
        navigate('prep', { model: await dataURL(stl(pos, idx)), modelName: base + '.stl' }),
      )
    button(r, parts.length > 1 ? 'Quote all →' : 'Quote →', () =>
      navigate('cost', {
        volume: sum(parts.map((m) => m.vol * (Number(m.name.match(/× (\d+)/)?.[1]) || 1))) / 1000,
        byVol: true,
        qty: 1,
        density: { PLA: 1.24, PETG: 1.27, ABS: 1.04, TPU: 1.21 }[s.material] || 1.24,
        kg: prefs().kg || 22,
        packageParts: parts.map((m) => m.name),
      }),
    )
    let format = selectIn(
      a,
      {
        stl: 'STL',
        '3mf': '3MF',
        obj: 'OBJ',
        ...(shells === 1 && idx.length < 120000 ? { step: 'Faceted STEP' } : {}),
      },
      () => {},
    )
    format.setAttribute('aria-label', 'File type')
    format.style.minWidth = '109px'
    button(
      a,
      ic('download') + ' Export',
      () => {
        let f = format.value
        download(
          base + '.' + f,
          f === 'stl' ? stl(pos, idx) : f === 'step' ? step(pos, idx) : markup(pos, idx, f === '3mf'),
        )
      },
      'primary',
    )
    if (svgpath && !s.split && active === 0)
      button(a, 'Outline SVG', () =>
        download(
          base + '.svg',
          svg(
            s.w,
            s.d,
            '<path fill-rule="evenodd" d="' +
              svgpath.map((p) => 'M' + p.map(([x, y]) => x + ',' + (s.d - y)).join('L') + 'Z').join('') +
              '"/>',
          ),
        ),
      )
    viewport(g, a, [m])
    if (app === 'forge' && !active) editDimensions(g)
    el('span', esc(size.map((x) => fmt(x / mult(), 3)).join(' × ') + ' ' + unit()), 'chip', g)
    stats({
      Volume: fmt(vol / 1000) + ' cm³',
      Triangles: fmt(idx.length / 3),
      Surfaces: shells,
      ...(app === 'prep'
        ? {
            [s.heat === 'wall' ? 'Thin sample' : 'Overhangs']:
              fmt(((s.heat === 'wall' ? thin : risk) * 100) / m.area, 1) + '%',
          }
        : { 'Solid PLA¹': fmt(vol * 0.00124, 1) + ' g' }),
    })
    if (s.bx && parts.some((t) => t.size.some((x, i) => x > [s.bx, s.by, s.bz][i] + 0.01)))
      error(
        'At least one part exceeds this bed in its current orientation. Check every exported part and allow room for a brim.',
      )
    if (shells > 1)
      error('Multiple shells detected. Check for isolated pieces or enclosed cavities before printing.')
    if (app === 'prep')
      note(
        'Orange highlights the selected check. Thin areas use triangle center rays, so small features can be missed. Verify the result in a slicer.',
      )
    else note('¹ Solid plastic at 1.24 g/cm³. Slicer settings determine actual use.')
    for (let text of details) note(esc(text))
    if (extra.after) extra.after()
  }
  show()
}
// CPU depth buffer for browsers where WebGL2 is disabled.
function softwareView(stage, actions, items) {
  let c = canvas(800, 600),
    ctx = c.getContext('2d'),
    az = -1.05,
    elv = 0.55,
    zoom = 1,
    drag = null,
    raf
  stage.append(c)
  let list = items.map((o) => {
    if (o.pos) return o
    let g = new T.BoxGeometry(...o.size)
    g.translate(...o.at)
    return { ...o, pos: g.attributes.position.array, idx: g.index.array }
  })
  function draw() {
    c.width = Math.min(1150, stage.clientWidth * 1.3)
    c.height = Math.max(1, Math.round((c.width * stage.clientHeight) / stage.clientWidth))
    let W = c.width,
      H = c.height,
      frame = ctx.createImageData(W, H),
      depth = new Float32Array(W * H).fill(-Infinity),
      sx = Math.sin(az),
      cx = Math.cos(az),
      sy = Math.sin(elv),
      cy = Math.cos(elv)
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity
    for (let m of list) {
      let p = m.pos,
        v = (m.screen = new Float32Array(p.length))
      for (let i = 0; i < p.length; i += 3) {
        let x = -sx * p[i] + cx * p[i + 1],
          q = cx * p[i] + sx * p[i + 1],
          y = sy * q - cy * p[i + 2]
        v[i] = x
        v[i + 1] = y
        v[i + 2] = cy * q + sy * p[i + 2]
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
      }
    }
    let k = Math.min(W / (x1 - x0), H / (y1 - y0)) * 0.77 * zoom
    for (let m of list) {
      if (m.alpha && items.length > 1) continue
      let v = m.screen,
        f = m.idx,
        col = new T.Color(m.color || '#5d967f').convertLinearToSRGB()
      for (let i = 0; i < v.length; i += 3) {
        v[i] = W / 2 + (v[i] - (x0 + x1) * 0.5) * k
        v[i + 1] = H / 2 + (v[i + 1] - (y0 + y1) * 0.5) * k
        v[i + 2] *= k
      }
      for (let i = 0; i < f.length; i += 3) {
        let a = f[i] * 3,
          b = f[i + 1] * 3,
          d = f[i + 2] * 3,
          x = v[a],
          y = v[a + 1],
          u = v[b] - x,
          j = v[b + 1] - y,
          l = v[d] - x,
          n = v[d + 1] - y,
          U = v[b + 2] - v[a + 2],
          V = v[d + 2] - v[a + 2],
          det = u * n - j * l
        if (Math.abs(det) < 1e-7) continue
        let nx = j * V - U * n,
          ny = U * l - u * V,
          brightness = 110 + 145 * Math.abs((nx * -0.45 - ny * 0.76 + det * 0.46) / Math.hypot(nx, ny, det)),
          color = m.colors ? new T.Color().fromArray(m.colors, 3 * i).convertLinearToSRGB() : col
        let minX = Math.max(0, Math.ceil(Math.min(x, x + u, x + l))),
          maxX = Math.min(W - 1, Math.max(x, x + u, x + l)),
          maxY = Math.min(H - 1, Math.max(y, y + j, y + n))
        for (let Y = Math.max(0, Math.ceil(Math.min(y, y + j, y + n))); Y <= maxY; Y++)
          for (let X = minX; X <= maxX; X++) {
            let q = ((X - x) * n - (Y - y) * l) / det,
              t = ((Y - y) * u - (X - x) * j) / det
            if (q < -0.00001 || t < -0.00001 || q + t > 1.00001) continue
            let at = X + W * Y,
              z = v[a + 2] + q * U + t * V
            if (z <= depth[at]) continue
            depth[at] = z
            let m = at * 4
            frame.data[m] = color.r * brightness
            frame.data[m + 1] = color.g * brightness
            frame.data[m + 2] = color.b * brightness
            frame.data[m + 3] = 255
          }
      }
    }
    ctx.putImageData(frame, 0, 0)
  }
  let queue = () => {
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(draw)
  }
  c.onpointerdown = (e) => {
    drag = [e.clientX, e.clientY, az, elv]
    c.setPointerCapture(e.pointerId)
  }
  c.onpointermove = (e) => {
    if (drag) {
      az = drag[2] - (e.clientX - drag[0]) * 0.012
      elv = clamp(drag[3] + (e.clientY - drag[1]) * 0.01, -1.57, 1.57)
      queue()
    }
  }
  c.onpointerup = c.onpointercancel = () => (drag = null)
  for (let [n, x, y] of [
    ['Orbit', -1.05, 0.55],
    ['Front', -Math.PI / 2, 0],
    ['Top', -Math.PI / 2, Math.PI / 2],
  ])
    button(actions, n, () => {
      az = x
      elv = y
      zoom = 1
      queue()
    })
  for (let [n, q] of [
    ['−', 0.83],
    ['+', 1.2],
  ])
    button(actions, n, () => {
      zoom = clamp(zoom * q, 0.2, 5)
      queue()
    })
  let ro = new ResizeObserver(queue)
  ro.observe(stage)
  queue()
  killView = () => {
    ro.disconnect()
    cancelAnimationFrame(raf)
  }
  note(
    'Software preview · drag to orbit. WebGL 2 enables textures, edges and walking. Mesh exports are unchanged.',
  )
}

function partsPage() {
  const s = state
  redraw = () => {
    section(tool[1])
    if (app === 'forge') {
      opt('shape', 'Design', {
        bin: 'Drawer organizer / box',
        washer: 'Washer or spacer',
        knob: 'Fluted knob',
        adapter: 'Tapered pipe adapter',
        angle: 'Right-angle bracket',
        bookend: 'Bookend',
        gear: 'Spur gear',
        clip: 'Cable clip',
        pcb: 'Electronics enclosure',
        grid: 'Drill plate',
        stencil: 'Letter stencil',
        blank: 'Replacement blank',
        ...extras,
      })
      let k = s.shape
      if (s.lastShape !== k) {
        if (s.lastShape)
          for (let key of ['w', 'd', 'h', 't', 'rows', 'cols', 'bore', 'rad', 'lid']) delete s[key]
        s.lastShape = k
        s.ops = []
        for (let key of [
          'hex',
          'pitch',
          'length',
          'gap',
          'lip',
          'lid',
          'pw',
          'pd',
          'port',
          'post',
          'raise',
          'ph',
          'vents',
          'test',
          'teeth',
          'module',
          'compensate',
        ])
          delete s[key]
      }
      if (k === 'pi' || k === 'sensor') {
        let pi = k === 'pi'
        for (let [a, b] of Object.entries(
          pi
            ? { w: 98, d: 67, h: 30, pw: 58, pd: 49, bore: 2.6, post: 6, port: 52 }
            : { w: 60, d: 41, h: 24, pw: 42, pd: 25, bore: 2.6, post: 6, port: 15 },
        ))
          init(a, b)
        hint('Confirm hole spacing and port position on your board. Use a pocket feature for extra openings.')
        k = 'pcb'
      }
      units()
      if (extras[k]) hardwareFields(s, k)
      else {
        let dims = {
          bin: [164, 96, 38],
          washer: [20, 0, 5],
          adapter: [32, 48, 52],
          knob: [36, 0, 15],
          clip: [0, 0, 12],
          angle: [60, 44, 52],
          bookend: [86, 120, 145],
          gear: [0, 0, 8],
          pcb: [106, 76, 34],
          grid: [98, 64, 4],
          stencil: [138, 45, 2],
          blank: [80, 42, 12],
        }[k]
        section('Dimensions')
        if (dims[0]) dim('w', k === 'adapter' ? 'Bottom ID' : dims[1] ? 'Width' : 'Outer Ø', dims[0], 1)
        if (dims[1]) dim('d', k === 'adapter' ? 'Top ID' : 'Depth', dims[1], 1)
        dim('h', 'Height', dims[2], 0.3)
        if (['bin', 'pcb', 'adapter', 'angle', 'clip', 'bookend', 'stencil'].includes(k))
          dim(
            't',
            k === 'stencil' ? 'Bridge' : 'Wall',
            k === 'stencil' ? 1.3 : k === 'angle' || k === 'bookend' ? 5 : 2.4,
            0.4,
          )
        if (['bin', 'pcb', 'grid', 'blank'].includes(k)) dim('rad', 'Corner radius', 4, 0)
        if (['washer', 'angle', 'grid', 'knob', 'gear', 'clip', 'pcb'].includes(k))
          dim(
            'bore',
            k === 'clip' ? 'Cable Ø' : 'Bore Ø',
            k === 'pcb' ? 2.8 : k === 'clip' ? 8 : 6,
            k === 'gear' || k === 'washer' || k === 'knob' ? 0 : 0.1,
          )
        if (k === 'clip') dim('open', 'Opening', 5, 1)
        if (k === 'knob') count('flutes', 'Flutes', 12, 4, 60)
        if (k === 'adapter') dim('cuff', 'Straight ends', 12, 0.5)
        if (['bin', 'grid'].includes(k)) {
          count('cols', 'Columns', 3, 1, 24)
          count('rows', 'Rows', 2, 1, 24)
        }
        if (k === 'grid') {
          dim('px', 'X pitch', 30)
          dim('py', 'Y pitch', 30)
        }
        if (k === 'pcb') {
          section('Mounting & ports')
          dim('pw', 'X spacing', 75)
          dim('pd', 'Y spacing', 50)
          dim('post', 'Post Ø', 7)
          dim('raise', 'Standoff', 6)
          dim('port', 'Port width', 16, 0)
          dim('ph', 'Port height', 9)
          count('vents', 'Air slots', 9, 0, 50)
        }
        if (k === 'gear') {
          count('teeth', 'Teeth', 24, 12, 160)
          dim('module', 'Module', 2, 0.25, 15)
          dim('back', 'Backlash', 0.08, 0, 2)
        }
        if (['angle', 'bookend'].includes(k)) ch('gusset', 'Side gussets', true)
        if (k === 'stencil') txt('caption', 'Stencil text', 'STUDIO')
        if (['bin', 'pcb'].includes(k)) ch('lid', 'Make matching lid', true)
        if (!['blank', 'stencil', 'bookend'].includes(k)) {
          dim('gap', 'Radial gap', 0.2, 0, 5)
          ch('test', 'Include fit coupon')
          hint('The gap applies to each side of the fit. A 6 mm bore with 0.2 mm gap becomes 6.4 mm.')
        }
        if (k === 'blank') dim('chamfer', 'Chamfer', 0, 0)
      }
      operations(s)
    } else if (app === 'pattern') {
      units()
      opt('style', 'Pattern', { hex: 'Honeycomb', vor: 'Voronoi', round: 'Circles', sq: 'Squares' })
      dim('w', 'Width', 142)
      dim('d', 'Depth', 90)
      dim('cell', 'Cell pitch', 16, 1)
      dim('t', 'Web', 2)
      dim('frame', 'Border', 4)
      dim('h', 'Thickness', 3)
      if (s.style === 'vor') count('seed', 'Seed', 76, 1, 99999)
    } else {
      file('model', 'STL, 3MF, OBJ, GLB or PLY', '.stl,.3mf,.obj,.glb,.ply')
      if (!s.model) hint('Using a sample solid. Mesh units default to mm. GLB uses meters.')
      units()
      opt('sizeBy', 'Resize using', {
        percent: 'Scale percentage',
        x: 'Set original X width',
        y: 'Set original Y depth',
        z: 'Set original Z height',
      })
      if (s.sizeBy === 'percent') num('scale', 'Scale %', 100, 0.001, 100000)
      else {
        dim('target', 'Target length', 100, 0.1, 100000)
        hint(
          'Uniform resize before orientation and added features. Use the original axis of a known measurement.',
        )
      }
      ch('rebuild', 'Voxel repair')
      if (s.rebuild || s.hollow) count('res', 'Resolution', 112, 36, 225)
      if (app === 'mold') {
        dim('t', 'Margin', 12, 3)
        ch('openMold', 'Open tray')
        num('seam', 'Split %', 50, 1, 100)
        if (!s.openMold) {
          dim('gap', 'Key gap', 0.25, 0, 1)
          dim('pour', 'Sprue Ø', 5, 0)
          num('x', 'Sprue X %', 50, 0, 100)
          num('y', 'Sprue Y %', 50, 0, 100)
        }
      } else {
        opt('face', 'Orientation', {
          0: 'As imported',
          auto: 'Find best of six faces',
          1: 'Flip',
          2: 'X +90°',
          3: 'X −90°',
          4: 'Y +90°',
          5: 'Y −90°',
        })
        dim('simplify', 'Simplify by', 0, 0, 5)
        opt('heat', 'Surface check', { over: 'Overhangs', wall: 'Thin walls', plain: 'Plain surface' })
        if (s.heat === 'wall') dim('minwall', 'Wall limit', 1.2, 0.1)
        else num('angle', 'Overhang °', 45, 1, 89)
        section('Modify mesh')
        ch('hollow', 'Hollow body')
        if (s.hollow) {
          dim('wall', 'Wall', 2)
          dim('drain', 'Drain Ø', 5, 0)
          num('dx', 'Drain X %', 35, 0, 100)
          num('dy', 'Drain Y %', 50, 0, 100)
        }
        ch('foot', 'Round base')
        if (s.foot) {
          dim('fd', 'Base Ø', 118)
          dim('ft', 'Thickness', 3)
        }
        ch('socket', 'Magnet or insert pocket')
        if (s.socket) {
          dim('sd', 'Insert Ø', 6)
          dim('gap', 'Radial gap', 0.15, 0)
          dim('depth', 'Depth', 3)
          num('sx', 'Center X %', 17, 0, 100)
          num('sy', 'Center Y %', 50, 0, 100)
          hint('Cuts upward from the original bottom. Check clearance before adding a base.')
        }
        ch('text', 'Top lettering')
        if (s.text) {
          txt('caption', 'Label', 'BFT')
          ch('engrave', 'Engrave')
          dim('tw', 'Width', 20)
          dim('th', 'Height', 5)
          dim('tz', 'Depth', 1)
          num('tx', 'X %', 50, 0, 100)
          num('ty', 'Y %', 72, 0, 100)
          hint('Place text on a flat top surface and check that it touches.')
        }
      }
    }
    printSettings()
  }
  paint = (id) => createSolid(id, ['pi', 'sensor'].includes(s.shape) ? { shape: 'pcb' } : {})
}
function step(p, f) {
  let a = [],
    add = (s) => {
      a.push('#' + (a.length + 1) + '=' + s + ';')
      return '#' + a.length
    },
    list = (r) => '(' + r.join(',') + ')',
    xyz = (r) => list(r.map((n) => Number(n).toFixed(8))),
    v = range(p.length / 3).map((i) =>
      add("CARTESIAN_POINT(''," + xyz([...p.subarray(i * 3, i * 3 + 3)]) + ')'),
    )
  let nodes = v.map((x) => add("VERTEX_POINT(''," + x + ')')),
    edgeMap = new Map()
  let pt = (i) => new T.Vector3().fromArray(p, 3 * i),
    direction = (u) => add("DIRECTION(''," + xyz(u.clone().normalize().toArray()) + ')')
  function edge(i, j) {
    let key = i < j ? i + ',' + j : j + ',' + i
    if (!edgeMap.has(key)) {
      let d = pt(j).sub(pt(i)),
        vector = add("VECTOR(''," + direction(d) + ',' + d.length().toFixed(9) + ')'),
        ln = add("LINE(''," + v[i] + ',' + vector + ')')
      edgeMap.set(key, [i, add("EDGE_CURVE(''," + nodes[i] + ',' + nodes[j] + ',' + ln + ',.T.)')])
    }
    let [first, e] = edgeMap.get(key)
    return add("ORIENTED_EDGE('',*,*," + e + ',' + (first === i ? '.T.' : '.F.') + ')')
  }
  let faces = range(f.length / 3).map((i) => {
    let [a, b, c] = f.subarray(3 * i, 3 * i + 3),
      u = pt(b).sub(pt(a)),
      n = u.clone().cross(pt(c).sub(pt(a)))
    check(n.length() > 1e-12, 'Degenerate facet. Try the simplify control in Print Prep.')
    let loop = add("EDGE_LOOP(''," + list([edge(a, b), edge(b, c), edge(c, a)]) + ')'),
      bound = add("FACE_OUTER_BOUND(''," + loop + ',.T.)'),
      axis = add("AXIS2_PLACEMENT_3D(''," + v[a] + ',' + direction(n) + ',' + direction(u) + ')'),
      plane = add("PLANE(''," + axis + ')')
    return add("ADVANCED_FACE('',(" + bound + '),' + plane + ',.T.)')
  })
  let shell = add("CLOSED_SHELL(''," + list(faces) + ')'),
    solid = add("MANIFOLD_SOLID_BREP('Part'," + shell + ')'),
    u = add('(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))'),
    ang = add('(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))'),
    sr = add('(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())'),
    ctx = add(
      '(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNIT_ASSIGNED_CONTEXT(' +
        list([u, ang, sr]) +
        ")REPRESENTATION_CONTEXT('','3D'))",
    ),
    rep = add("ADVANCED_BREP_SHAPE_REPRESENTATION('',(" + solid + '),' + ctx + ')'),
    ac = add("APPLICATION_CONTEXT('automotive_design')"),
    pc = add("PRODUCT_CONTEXT(''," + ac + ",'mechanical')"),
    prod = add("PRODUCT('Part','Part','',(" + pc + '))'),
    pd = add("PRODUCT_DEFINITION_FORMATION('',''," + prod + ')'),
    dc = add("PRODUCT_DEFINITION_CONTEXT('part definition'," + ac + ",'design')"),
    def = add("PRODUCT_DEFINITION('design',''," + pd + ',' + dc + ')'),
    shape = add("PRODUCT_DEFINITION_SHAPE('',''," + def + ')')
  add('SHAPE_DEFINITION_REPRESENTATION(' + shape + ',' + rep + ')')
  return (
    "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('Faceted solid'),'2;1');\nFILE_NAME('Part.step','" +
    new Date().toISOString().slice(0, 19) +
    "',('BFT'),('Studio Shelf'),'','','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN'));\nENDSEC;\nDATA;\n" +
    a.join('\n') +
    '\nENDSEC;\nEND-ISO-10303-21;\n'
  )
}

function furniture(o, y, z, items) {
  let { name, type, x, w, d, h, color, photo } = o,
    turn = o.turn || 0,
    swap = turn % 2,
    W = swap ? d : w,
    D = swap ? w : d,
    t = Math.min(W * 0.045, D * 0.11, h * 0.026, 24)
  function add(u, v, k, a, b, H, c = color) {
    let [X, Y, A, B] = [
      [u, v, a, b],
      [D - v - b, u, b, a],
      [W - u - a, D - v - b, a, b],
      [v, W - u - a, b, a],
    ][turn]
    items.push(boxItem(name, x + X, y + Y, z + k, A, B, H, c, photo))
  }
  if (type === 'Bookcase' || type === 'Closet') {
    let n = clamp(o.bays || Math.round(W / 840), 1, 16),
      shelves = clamp(o.shelves ?? Math.max(2, Math.round(h / 356) - 1), 0, 20),
      L = h / (shelves + 1)
    add(0, D - t, 0, W, t, h, color)
    for (let j of range(shelves + 2)) add(0, 0, Math.min(h - t, j * L), W, D, t)
    for (let j of range(n + 1)) add(Math.min(W - t, (j * W) / n), 0, 0, t, D, h)
    if (type === 'Closet')
      for (let j of range(n * 2)) add((j * W) / (n * 2) + t * 0.2, 0, 0, W / (n * 2) - t * 0.4, t, h)
    else if (o.books !== false && n * (shelves + 1) <= 80) {
      for (let j of range(n))
        for (let k of range(shelves + 1)) {
          let len = (W / n - 3 * t) / 12
          for (let i = 0; i < 8 + ((j + k) % 4); i++) {
            let ht = (0.51 + 0.072 * ((i * i + j + k) % 5)) * (L - 2 * t)
            add(
              (j * W) / n + t * 1.1 + i * len,
              D * 0.24,
              k * L + t,
              len * 0.925,
              D * 0.66,
              ht,
              ['#e4cb96', '#7d4940', '#bd8650', '#a5b8ba', '#d9c1a4', '#547064'][(j * 7 + i + k * k) % 6],
            )
          }
        }
    }
  } else if (type === 'Desk') {
    add(0, 0, h - t * 1.6, W, D, 1.6 * t)
    for (let u of [W * 0.055, W * 0.945 - 2 * t])
      for (let v of [D * 0.09, D * 0.91 - 2 * t]) add(u, v, 0, 2 * t, 2 * t, h - t * 1.6, '#684c35')
    add(W * 0.13, D * 0.55, h * 0.74, W * 0.74, D * 0.35, h * 0.26 - t * 1.6)
  } else if (type === 'Chair' || type === 'Sofa') {
    add(0.02 * W, 0, 0.12 * h, 0.96 * W, 0.96 * D, 0.27 * h)
    add(0, 0.78 * D, 0.3 * h, W, 0.22 * D, 0.7 * h)
    for (let u of [0, 0.855 * W]) add(u, 0, 0.15 * h, 0.145 * W, D * 0.78, h * 0.51)
    let n = type === 'Chair' ? 1 : 3
    for (let i of range(n)) {
      add(W * (0.15 + (0.7 * i) / n), D * 0.02, h * 0.39, (W * 0.69) / n, D * 0.74, h * 0.13)
      add(W * (0.15 + (0.7 * i) / n), D * 0.68, h * 0.52, (W * 0.69) / n, D * 0.12, h * 0.44)
    }
    for (let u of [0.08 * W, 0.84 * W])
      for (let v of [0.07 * D, 0.82 * D]) add(u, v, 0, 0.08 * W, 0.08 * D, 0.12 * h, '#684c35')
  } else if (type === 'Bed') {
    add(0, 0, 0, W, D, h * 0.33)
    add(W * 0.02, D * 0.02, h * 0.33, W * 0.96, D * 0.9, h * 0.29, '#f5ecda')
    add(0, D * 0.92, 0, W, D * 0.08, h)
    add(0, D * 0.01, h * 0.61, W, D * 0.59, h * 0.04)
    for (let i of [0, 1])
      add(W * (0.055 + 0.47 * i), D * 0.68, h * 0.62, W * 0.42, D * 0.17, h * 0.11, '#fbf6e3')
  } else if (type === 'Window') {
    add(0, 0, 0, W, D, h)
    let X = Math.max(W, D),
      wide = W > D
    for (let f of [0, 0.5, 0.98])
      add(wide ? X * f : 0, wide ? 0 : X * f, 0, wide ? X * 0.02 : W, wide ? D : X * 0.02, h, '#fff9e6')
  } else add(0, 0, 0, W, D, h)
}
function layoutPage() {
  ;({ room, boxfit, measure, blueprint, cabinet })[app]()
}
const inch = 25.4
function boxItem(name, x, y, z, w, d, h, color, photo) {
  return { name, at: [x + w / 2, y + d / 2, z + h / 2], size: [w, d, h], color, photo }
}
function room() {
  let s = state
  init('items', [
    {
      name: 'Library wall',
      type: 'Bookcase',
      bays: 4,
      shelves: 6,
      books: true,
      x: 48,
      y: 0,
      w: 3352.8,
      d: 356,
      h: 2420,
      color: '#497164',
    },
    { name: 'Reading chair', type: 'Chair', x: 330, y: 1230, w: 840, d: 870, h: 870, color: '#da9e67' },
    { name: 'Desk', type: 'Desk', turn: 1, x: 2630, y: 1270, w: 680, d: 1524, h: 770, color: '#a8bcc9' },
    { name: 'Entry', type: 'Door', x: 1140, y: 2442.8, w: 910, d: 910, h: 2030, color: '#f7d5a3' },
    { name: 'Window', type: 'Window', x: 0, y: 630, w: 80, d: 1130, h: 1220, color: '#98cbe0' },
  ])
  let selection = 0,
    keys = [
      'name',
      'type',
      'x',
      'y',
      'w',
      'd',
      'h',
      'color',
      'photo',
      'photoName',
      'turn',
      'books',
      'shelves',
      'bays',
      'customMesh',
      'customMeshName',
    ],
    current = () => s.items[selection]
  function select(i) {
    selection = i
    s.active = i
    for (let k of keys) {
      delete s[k]
      if (current()?.[k] != null) s[k] = current()[k]
    }
  }
  function sync() {
    if (current()) for (let k of keys) current()[k] = s[k]
  }
  select(s.active || 0)
  redraw = () => {
    section('Room')
    units('in')
    dim('rw', 'Width', 136 * inch, 100)
    dim('rd', 'Depth', 3352.8, 100)
    dim('rh', 'Height', 2743.2, 100)
    dim('snap', 'Snap grid', 25.4, 1)
    opt('view', 'View', { plan: 'Floor plan', three: 'Explore in 3D' })
    color('wall', 'Wall paint', '#f4e6cf')
    color('floor', 'Floor', '#dfcdb4')
    num('brightness', 'Light %', 95, 10, 170)
    section('Furnishings & openings')
    let addPreset = selectIn(
      side,
      {
        '': 'Add a furniture preset…',
        Sofa: 'Sofa',
        Desk: 'Desk',
        Chair: 'Chair',
        Bed: 'Queen bed',
        Bookcase: 'Bookcase',
        Closet: 'Closet',
        Door: 'Door zone',
        Outlet: 'Outlet',
        Window: 'Window',
      },
      (type) => {
        if (!type) return
        let [w, d, h] = {
          Sofa: [2080, 915, 880],
          Desk: [1524, 686, 760],
          Chair: [850, 870, 900],
          Bed: [1524, 2032, 920],
          Bookcase: [838, 356, 1900],
          Closet: [1620, 600, 2340],
          Door: [915, 915, 2030],
          Outlet: [76, 40, 114],
          Window: [1020, 64, 1160],
        }[type]
        sync()
        s.items.push({
          name: type,
          type,
          x: Math.max(0, (s.rw - w) / 2),
          y: ['Door', 'Outlet', 'Window'].includes(type) ? 0 : Math.max(0, (s.rd - d) / 2),
          w,
          d,
          h,
          color: palette[s.items.length % 6],
        })
        select(s.items.length - 1)
        controls()
        update()
      },
    )
    addPreset.setAttribute('aria-label', 'Add preset')
    if (current()) {
      let t = selectIn(
        side,
        s.items.map((o) => o.name),
        (i) => {
          sync()
          select(+i)
          controls()
          update()
        },
      )
      t.value = selection
      t.setAttribute('aria-label', 'Active item')
      txt('name', 'Name', s.name)
      opt(
        'type',
        'Item type',
        {
          Furniture: 'Custom block',
          Bookcase: 'Bookcase',
          Chair: 'Chair',
          Desk: 'Desk or table',
          Sofa: 'Sofa',
          Bed: 'Bed',
          Closet: 'Closet',
          Door: 'Door clearance',
          Window: 'Window',
          Outlet: 'Outlet',
        },
        s.type,
      )
      dim('w', 'Width', 800)
      dim('d', 'Depth', 600)
      dim('h', 'Height', 750)
      dim('x', 'From left', 0, -10000)
      dim('y', 'From top', 0, -10000)
      color('color', 'Finish', '#98af9e')
      if (s.type === 'Bookcase') {
        count('bays', 'Bay count', Math.max(1, Math.round((s.turn % 2 ? s.d : s.w) / 840)), 1, 16)
        count('shelves', 'Shelves', 5, 0, 20)
        ch('books', 'Show books', true)
      }
      file('photo', 'Surface photo · optional')
      let r = row(side)
      button(r, 'Rotate 90°', () => {
        ;[s.w, s.d] = [s.d, s.w]
        s.turn = ((s.turn || 0) + 1) % 4
        sync()
        controls()
        update()
      })
      button(r, 'Remove', () => {
        s.items.splice(selection, 1)
        select(0)
        controls()
        update()
      })
    }
    act(
      '+ Add item',
      () => {
        sync()
        s.items.push({
          name: 'New item',
          x: 200,
          y: 600,
          w: 700,
          d: 600,
          h: 750,
          color: palette[s.items.length % 6],
          type: 'Furniture',
        })
        select(s.items.length - 1)
        controls()
        update()
      },
      'primary',
    )
    file('plan', 'Floor plan underlay · optional')
    hint(
      'The underlay stretches to the room rectangle. Crop to the inside walls first. Door rectangles reserve a swing area.',
    )
    roomMore(s, current, sync, select)
    section('Materials')
    num('coverage', 'ft² / gallon', 350, 1)
    count('coats', 'Coats', 2, 1, 8)
    num('waste', 'Extra %', 10, 0, 100)
  }
  paint = async (id) => {
    sync()
    let P = outlineOf(s),
      W = s.rw,
      D = s.rd,
      H = s.rh,
      scale = Math.max(W, D) / 800,
      A = s.items,
      solid = (o) => !['Window', 'Outlet'].includes(o.type),
      problems = []
    for (let [i, a] of A.entries()) {
      if (
        !within(a, P) ||
        wallCross(a, s) ||
        a.x < 0 ||
        a.y < 0 ||
        a.x + a.w > W + 0.1 ||
        a.y + a.d > D + 0.1 ||
        a.h > H
      )
        problems.push(a.name + ' extends outside the room.')
      for (let b of A.slice(0, i))
        if (solid(a) && solid(b) && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d)
          problems.push(a.name + ' overlaps ' + b.name + '.')
      for (let b of A.slice(0, i))
        if (solid(a) && solid(b) && !intersects(a, b, 0) && intersects(a, b, s.aisle))
          problems.push('Clearance below ' + dist(s.aisle) + ' between ' + a.name + ' and ' + b.name + '.')
    }
    const change = (v) => {
      s.view = v
      controls()
      update(true)
    }
    if (s.view === 'plan') {
      let m = 54 * scale,
        body = roomPlan(s, P, m, scale)
      body +=
        label(m + W / 2, m * 0.57, dist(W), 19 * scale) +
        label(m + W / 2, D + m * 1.63, 'Depth ' + dist(D), 18 * scale)
      for (let [j, o] of A.entries()) {
        let { x, y, w, d, name } = o
        body +=
          '<g data-i="' +
          j +
          '" transform="translate(' +
          (m + x) +
          ' ' +
          (m + y) +
          ')" style="cursor:move" stroke-width="' +
          (j === selection ? 4 : 1.5) * scale +
          '">' +
          rect(0, 0, w, d, esc(o.color), j === selection ? '#925126' : '#3e6255', Math.min(w, d) * 0.045)
        if (o.type === 'Door')
          body +=
            '<g transform="rotate(' +
            90 * (o.turn || 0) +
            ' ' +
            w / 2 +
            ' ' +
            d / 2 +
            ')"><path d="M0 0H' +
            w +
            'A' +
            w +
            ' ' +
            d +
            ' 0 0 1 0 ' +
            d +
            'Z" stroke="#ab6e33" fill="#fdf5dbca"/></g>'
        if (o.type === 'Bookcase')
          for (let i = 1; i < Math.min(16, o.bays); i++)
            body +=
              w > d
                ? line((w * i) / o.bays, 0, (w * i) / o.bays, d, '#e0e9dd', scale)
                : line(0, (d * i) / o.bays, w, (d * i) / o.bays, '#e0e9dd', scale)
        if (o.type === 'Chair' || o.type === 'Sofa')
          body += rect(w * 0.12, d * 0.15, w * 0.76, d * 0.8, '#fffbeb40', '#92613d', 35)
        if (w > scale * 65 && d > scale * 25)
          body += label(
            w / 2,
            d / 2 + 5 * scale,
            name,
            Math.min(22 * scale, (1.6 * w) / Math.max(1, name.length)),
            o.color === '#497164' ? 'white' : '#172f29',
          )
        body += '</g>'
      }
      let [v, a] = drawing(W + 2 * m, D + 2 * m, body)
      button(a, 'Explore 3D', () => change('three'), 'primary')
      let drag
      v.onpointerdown = (e) => {
        let target = e.target.closest('[data-i]')
        if (!target) return
        let o = A[target.dataset.i]
        drag = { target, o, x: o.x, y: o.y, p: pt(e, v) }
        v.setPointerCapture(e.pointerId)
      }
      v.onpointermove = (e) => {
        if (!drag) return
        let { o, p, x, y, target } = drag,
          [u, j] = pt(e, v),
          snap = (n, k, m) => {
            let t = [0, ...A.filter((v) => v !== o).flatMap((a) => [a[k], a[k] + a[m], a[k] - o[m]])].find(
              (z) => Math.abs(z - n) < s.snap * 0.55,
            )
            return t ?? Math.round(n / s.snap) * s.snap
          }
        o.x = clamp(snap(x + u - p[0], 'x', 'w'), 0, Math.max(0, W - o.w))
        o.y = clamp(snap(y + j - p[1], 'y', 'd'), 0, Math.max(0, D - o.d))
        target.setAttribute('transform', 'translate(' + (m + o.x) + ' ' + (m + o.y) + ')')
      }
      v.onpointerup = v.onpointercancel = () => {
        if (drag) {
          select(+drag.target.dataset.i)
          drag = null
          controls()
          update(true)
        }
      }
      note('Drag an item to move it, or select it to edit its exact position. Save copies to compare layouts.')
    } else {
      let [g, a] = panel(),
        items = roomStructure(s, P)
      for (let o of A) {
        let y = D - o.y - o.d
        if (o.type === 'Door') {
          items.push({ ...boxItem(o.name, o.x, y, 0, o.w, o.d, 10, o.color), alpha: 0.5 })
          continue
        }
        let z = o.type === 'Window' ? Math.min(900, H - o.h) : o.type === 'Outlet' ? 300 : 0
        if (o.customMesh) await addRoomMesh(o, y, items)
        else furniture(o, y, z, items)
      }
      if (id !== revision) return
      button(a, 'Floor plan', () => change('plan'), 'primary')
      viewport(g, a, items, true)
    }
    comparison(s, P)
    if (A.some((o) => o.type === 'Window'))
      note(
        'Gold shows approximate incoming sunlight direction for the chosen hour and wall orientation. Local obstructions and seasonal solar elevation are excluded.',
      )
    for (let p of problems) error(p)
    let doors = A.filter((o) => o.type === 'Door'),
      per = sum(P.map(([x, y], i) => Math.hypot(x - P[(i + 1) % P.length][0], y - P[(i + 1) % P.length][1]))),
      area =
        per * H -
        sum(A.filter((o) => ['Door', 'Window'].includes(o.type)).map((o) => Math.max(o.w, o.d) * o.h)),
      ft = 304.8
    stats({
      'Floor + extra': fmt((areaOf(P) / ft ** 2) * (1 + s.waste / 100), 1) + ' ft²',
      Baseboard: fmt((per - sum(doors.map((o) => Math.max(o.w, o.d)))) / ft, 1) + ' ft',
      'Wall paint': fmt((Math.max(0, area) * s.coats) / ft ** 2 / s.coverage, 2) + ' gal',
      Conflicts: problems.length,
    })
    table(
      'Room schedule',
      ['Name', 'Width', 'Depth', 'Height', 'Left', 'Top'],
      A.map((o) => [o.name, ...[o.w, o.d, o.h, o.x, o.y].map((x) => dist(x))]),
    )
  }
}
function cutInputs() {
  dim('sw', 'Stock width', 2438.4)
  dim('sh', 'Stock height', 1219.2)
  dim('kerf', 'Saw kerf', 3.175, 0)
  num('price', 'Cost / sheet', 55, 0)
  ch('turn', 'Allow 90° rotation', true)
}
function nest(parts, probe = false, W = state.sw, H = state.sh, price = state.price) {
  let s = state,
    sheets = [],
    k = s.kerf
  for (let [name, w, h] of parts.slice().sort((a, b) => b[1] * b[2] - a[1] * a[2])) {
    let best = null
    for (let j = 0, limit = sheets.length; j <= limit; j++) {
      if (j === sheets.length) {
        if (best) break
        sheets.push({ free: [[0, 0, W, H]], parts: [] })
      }
      let sheet = sheets[j]
      for (let [i, [x, y, u, v]] of sheet.free.entries())
        for (let [a, b] of s.turn
          ? [
              [w, h],
              [h, w],
            ]
          : [[w, h]]) {
          if (a > u + 1e-5 || b > v + 1e-5) continue
          let score = u * v - a * b + Math.min(u - a, v - b)
          if (!best || best.score > score) best = { sheet, i, x, y, u, v, a, b, score }
        }
    }
    check(best, 'A panel exceeds the sheet. Check orientation and dimensions.')
    let { sheet, i, x, y, u, v, a, b } = best
    sheet.parts.push([name, x, y, a, b])
    sheet.free.splice(i, 1)
    if (u - a > v - b) sheet.free.push([x + a + k, y, u - a - k, v], [x, y + b + k, a, v - b - k])
    else sheet.free.push([x + a + k, y, u - a - k, b], [x, y + b + k, u, v - b - k])
  }
  if (probe) return sheets.length
  let pick = 0,
    b = box('Sheet layout'),
    r = row(b),
    v = el('div', '', '', b),
    render = () => {
      let sheet = sheets[pick]
      v.innerHTML = svg(
        W,
        H,
        rect(0, 0, W, H, '#f6efdc') +
          sheet.parts
            .map(
              ([n, x, y, w, h], i) =>
                rect(x, y, w, h, palette[i % 6]) +
                label(x + w / 2, y + h / 2 + 8, n, Math.min(W / 50, (w * 1.6) / n.length, h * 0.5)),
            )
            .join(''),
      )
      v.firstChild.style.cssText = 'width:100%;height:auto;margin-top:12px'
    }
  selectIn(
    r,
    sheets.map((_, i) => 'Sheet ' + (i + 1)),
    (i) => {
      pick = +i
      render()
    },
  )
  button(r, 'Sheet SVG', () => download('sheet-' + (+pick + 1) + '.svg', v.innerHTML))
  render()
  stats({
    'Stock sheets': sheets.length,
    'Panel yield': fmt((sum(parts.map((p) => p[1] * p[2])) / (sheets.length * W * H)) * 100, 1) + '%',
    'Stock cost': '$' + fmt(price * sheets.length),
  })
  table(
    'Cut map · origin at top left',
    ['Sheet', 'Panel', 'X', 'Y', 'Width', 'Height'],
    sheets.flatMap((q, i) => q.parts.map(([n, ...a]) => [i + 1, n, ...a.map((x) => dist(x, 3))])),
  )
  note(
    'Greedy rectangular nesting with kerf. Check grain and trim allowances. Sheets assume one material thickness.',
  )
}
function cabinet() {
  let s = state
  redraw = () => {
    section('Cabinet')
    units('in')
    dim('w', 'Bay width', 838.2)
    dim('h', 'Height', 1714.5)
    dim('d', 'Depth', 355.6)
    dim('t', 'Panel', 19.05)
    count('bays', 'Bays', 4, 1, 14)
    count('rows', 'Shelves / bay', 4, 0, 18)
    dim('gap', 'Shelf gap / end', 1.5, 0)
    ch('back', 'Full back panel')
    ch('doors', 'Two overlay doors per bay')
    opt('view', 'Preview', { front: 'Elevation', three: '3D assembly' })
    act(
      'Place in Roomwright →',
      () =>
        place({
          items: [
            {
              name: 'Shelving',
              x: 0,
              y: 0,
              w: s.w * s.bays,
              d: s.d,
              h: s.h,
              type: s.doors ? 'Closet' : 'Bookcase',
              bays: s.bays,
              shelves: s.rows,
              books: false,
              color: '#567f6c',
            },
          ],
        }),
      'primary',
    )
    section('Sheet goods')
    cutInputs()
    cabinetMore(s)
  }
  paint = () => {
    let { w, h, d, t, bays: B, rows: R, gap } = s,
      inner = w - 2 * t,
      slot = (h - t * (R + 2)) / (R + 1),
      D = d - (s.back ? t : 0) - (s.doors ? t : 0),
      W = w * B,
      S = Math.max(h, W) / 800,
      items = [],
      parts = [],
      body = '',
      m = 48 * S
    check(slot > 0 && inner > 2 * gap && D > 0, 'These shelves do not fit. Check the thickness and count.')
    for (let i of range(B)) {
      let x = i * w
      function add(n, X, y, z, a, b, c, sw, sh) {
        items.push(boxItem(n, x + X, y, z, a, b, c, n === 'Door' ? '#709782' : '#588470'))
        parts.push([n, sw, sh])
      }
      for (let v of [0, w - t]) add('Side', v, 0, 0, t, D, h, h, D)
      for (let z of [0, h - t]) add('Rail', t, 0, z, inner, D, t, inner, D)
      for (let j of range(R))
        add('Shelf', t + gap, 0, (j + 1) * (slot + t), inner - 2 * gap, D, t, inner - 2 * gap, D)
      if (s.back) add('Back', 0, D, 0, w, t, h, w, h)
      if (s.doors) for (let X of [0, w / 2]) add('Door', X + 2, -t, 2, w / 2 - 4, t, h - 4, w / 2 - 4, h - 4)
      body +=
        rect(m + x, m, w, h, '#436b59') +
        range(R + 1)
          .map((j) => rect(m + x + t, m + t + j * (slot + t), inner, slot, '#d8e4d7'))
          .join('') +
        label(m + x + w / 2, m * 0.72, dist(w), Math.min(16 * S, w / 6))
      if (s.doors) body += line(m + x + w / 2, m, m + x + w / 2, m + h, '#334f43', 3 * S)
    }
    if (s.view === 'front')
      drawing(
        W + 2 * m,
        h + 2 * m,
        body + label(m + W / 2, h + m * 1.65, dist(W) + ' overall · ' + dist(h) + ' high', 18 * S),
      )
    else {
      let [g, a] = panel()
      viewport(g, a, items)
    }
    stats({ 'Overall width': dist(W), 'Clear opening': dist(slot, 3), Panels: parts.length })
    let dict = {}
    for (let p of parts) (dict[p.join('|')] ??= { p, n: 0 }).n++
    table(
      'Panel schedule',
      ['Item', 'Qty', 'Length', 'Width'],
      Object.values(dict).map(({ p, n }) => [p[0], n, dist(p[1], 3), dist(p[2], 3)]),
    )
    nest(parts)
    cabinetGuide(s, parts, D)
  }
}
function entries(raw, n) {
  let a = raw
    .trim()
    .split(/\n/)
    .filter((x) => x.trim())
    .map((line) => line.split(/\s*[,x×]\s*/).map(parseNum))
  check(
    a.length &&
      a.every(
        (row) =>
          row.length === n && row.every((v) => v > 0 && Number.isFinite(v)) && Number.isInteger(row.at(-1)),
      ) &&
      sum(a.map((r) => r.at(-1))) <= 500,
    'Use one line per item, with positive dimensions and a whole quantity. Limit 500 pieces.',
  )
  return a.flatMap((v) => range(v.at(-1)).map(() => v.slice(0, -1).map((x) => x * mult())))
}
function measure() {
  let s = state
  redraw = () => {
    section('Layout')
    opt('job', 'Calculate', {
      spaces: 'Equal cuts / spacers',
      shelves: 'Shelf spacing',
      pictures: 'Picture hanging',
      studs: 'Studs & mounting',
      drill: 'Drill template',
      boards: 'Board cutting',
      sheets: 'Sheet nesting',
      stairs: 'Stair geometry',
      miter: 'Miter angles',
    })
    let k = s.job
    units('in')
    if (k === 'sheets') {
      txt('panels', 'Width, height, quantity · ' + unit(), '33,14,4\n27,14,4\n30,18,3', 5)
      cutInputs()
      return
    }
    if (k === 'miter') {
      num('deg', 'Inside angle °', 112, 1, 179)
      dim('trim', 'Trim width', 63.5)
      return
    }
    if (k === 'boards') {
      dim('stock', 'Stock length', 2438.4)
      dim('saw', 'Kerf', 3.175, 0)
      txt('boards', 'Length, quantity · ' + unit(), '32,4\n21,5\n14,3', 5)
      num('rate', 'Cost / board', 12, 0)
      return
    }
    dim(
      k + 'Length',
      { shelves: 'Opening', stairs: 'Total rise' }[k] || 'Span',
      { spaces: 11.75, shelves: 37, drill: 8, pictures: 112, studs: 120, stairs: 108 }[k] * inch,
    )
    if (k === 'studs') {
      dim('spacing', 'Centers', 406.4)
      dim('first', 'First center', 38.1, 0)
      dim('mount', 'Mount span', 812.8)
    } else
      count(
        k + 'N',
        { spaces: 'Cut count', shelves: 'Shelves', stairs: 'Risers', pictures: 'Frames', drill: 'Columns' }[k],
        { spaces: 5, shelves: 2, pictures: 3, drill: 4, stairs: 15 }[k],
        k === 'stairs' ? 2 : 1,
        120,
      )
    if (k === 'shelves') dim('thick', 'Board', 19.05)
    if (k === 'pictures') {
      dim('width', 'Frame width', 457.2)
      dim('eye', 'Hook below top', 38.1, 0)
      dim('top', 'Top height', 1828.8)
    }
    if (k === 'drill') {
      dim('height', 'Height', 76.2)
      count('rn', 'Rows', 2)
      dim('rim', 'Inset', 12.7, 0)
      dim('dia', 'Hole Ø', 4)
    }
    if (k === 'stairs') dim('run', 'Total run', 3556)
    if (k === 'spaces') txt('done', 'Already cut · comma-separated lengths in ' + unit(), '')
    if (k === 'spaces' || k === 'shelves' || k === 'pictures')
      opt('tape', 'Tape precision', { 8: '1/8 inch', 16: '1/16 inch', 32: '1/32 inch', 64: '1/64 inch' }, '16')
  }
  paint = () => {
    let k = s.job,
      n = s[k + 'N'],
      W = s[k + 'Length'],
      D = +s.tape || 16
    if (k === 'spaces' && s.done?.trim()) return adjustCuts(s, n, W, D)
    if (k === 'sheets') {
      nest(entries(s.panels, 3).map(([w, h], j) => ['P' + (j + 1), w, h]))
      return
    }
    if (k === 'boards') {
      let lengths = entries(s.boards, 2)
          .flat()
          .sort((a, b) => b - a),
        bins = []
      for (let x of lengths) {
        check(x <= s.stock, 'A cut exceeds the stock length.')
        let b = bins.filter((q) => q.free >= x + s.saw - 1e-6).sort((a, b) => a.free - b.free)[0]
        if (!b) {
          b = { free: s.stock, cuts: [] }
          bins.push(b)
        }
        b.free -= x + (b.cuts.length ? s.saw : 0)
        b.cuts.push(x)
      }
      drawing(
        900,
        bins.length * 64 + 40,
        bins
          .map((b, j) => {
            let x = 20
            return (
              rect(20, j * 64 + 20, 860, 45, '#eceee3') +
              b.cuts
                .map((z, i) => {
                  let w = (z / s.stock) * 860,
                    a =
                      rect(x, 20 + j * 64, w, 45, palette[i % 6]) +
                      label(x + w / 2, 48 + j * 64, dist(z), Math.min(15, w / 5))
                  x += w + (s.saw / s.stock) * 860
                  return a
                })
                .join('')
            )
          })
          .join(''),
      )
      stats({
        Boards: bins.length,
        'Material cost': '$' + fmt(s.rate * bins.length),
        Yield: fmt((sum(lengths) * 100) / bins.length / s.stock) + '%',
      })
      table(
        'Longest cuts first',
        ['Board', 'Cuts', 'Remainder¹'],
        bins.map((b, j) => [j + 1, b.cuts.map((x) => dist(x)).join(' + '), dist(b.free)]),
      )
      note('¹ Kerf between parts is included. Allow for end trimming and the last separation cut from scrap.')
      return
    }
    if (k === 'miter') {
      let a = (s.deg * Math.PI) / 180
      drawing(
        600,
        420,
        line(265, 300, 515, 300, '#518477', 35) +
          line(265, 300, 265 + 240 * Math.cos(a), 300 - 240 * Math.sin(a), '#d69455', 35) +
          line(265, 300, 265 + 150 * Math.cos(a / 2), 300 - 150 * Math.sin(a / 2), '#425053', 3) +
          label(300, 365, s.deg + '° inside', 21),
      )
      stats({
        'Saw from square': fmt((180 - s.deg) / 2) + '°',
        Bisector: fmt(s.deg / 2) + '°',
        'Long to short offset': dist(s.trim / Math.tan(a / 2)),
      })
      return
    }
    if (k === 'stairs') {
      let h = W / n,
        d = s.run / (n - 1)
      drawing(
        s.run + d,
        W + h,
        range(n)
          .map(
            (i) =>
              line(i * d, W - i * h, i * d, W - (i + 1) * h, '#436a5c', 8) +
              (i === n - 1 ? '' : line(i * d, W - (i + 1) * h, (i + 1) * d, W - (i + 1) * h, '#436a5c', 8)),
          )
          .join(''),
      )
      stats({
        Rise: dist(h, 4),
        'Tread run': dist(d, 4),
        Pitch: fmt((Math.atan(h / d) * 180) / Math.PI) + '°',
        Treads: n - 1,
      })
      note('Conceptual geometry only. Check local requirements and actual floor finishes before construction.')
      return
    }
    if (k === 'drill') {
      let H = s.height
      check(2 * s.rim < Math.min(W, H), 'Inset leaves no space.')
      let places = range(n).flatMap((i) =>
        range(s.rn).map((j) => [
          n === 1 ? W / 2 : s.rim + (i * (W - 2 * s.rim)) / (n - 1),
          s.rn === 1 ? H / 2 : s.rim + (j * (H - 2 * s.rim)) / (s.rn - 1),
        ]),
      )
      check(places.length <= 2000, 'Limit 2,000 holes.')
      drawing(
        W,
        H,
        rect(0, 0, W, H, '#fff') +
          places
            .map(
              ([x, y]) =>
                circle(x, y, s.dia / 2, 'none') +
                line(x - 3, y, x + 3, y, '#333', 0.16) +
                line(x, y - 3, x, y + 3, '#333', 0.16),
            )
            .join(''),
        true,
      )
      table(
        'From upper left',
        ['Hole', 'X', 'Y'],
        places.map(([x, y], i) => [i + 1, dist(x, 4), dist(y, 4)]),
      )
      return
    }
    let t = k === 'shelves' ? s.thick : k === 'pictures' ? s.width : 0,
      space = (W - n * t) / (t ? n + 1 : n),
      marks,
      rows = []
    if (k === 'studs') {
      check(s.first <= W && W / s.spacing < 500, 'Check the first stud and spacing.')
      marks = range(1 + (W - s.first) / s.spacing).map((i) => s.first + i * s.spacing)
      stats({
        'Expected centers': marks.length,
        'Within mount span': Math.min(marks.length, Math.floor(s.mount / s.spacing) + 1),
      })
      note('Predicted centers only. Verify each position on the actual wall.')
    } else {
      check(space > 0, 'The requested pieces exceed the available span.')
      marks = range(n).map((i) => (i + 1) * space + i * t + (k === 'pictures' ? t / 2 : 0))
      stats({
        [t ? 'Clear gap' : 'Exact cut']: dist(space, 5),
        'Nearest tape': frac(space / inch, D),
        ...(k === 'pictures' ? { 'Hook height': dist(s.top - s.eye) } : { 'Total span': dist(W) }),
      })
    }
    let body = rect(40, 108, 800, 76, '#fffef8')
    marks.forEach((x, i) => {
      let a = 40 + (800 * x) / W,
        y = (800 * t) / W
      if (t) body += rect(a - (k === 'pictures' ? y / 2 : 0), 93, y, 106, palette[i % 6])
      body += line(a, 65, a, 222, '#455f56', 2) + circle(a, 146, 5, '#264f44')
      if (marks.length <= 16) body += label(a, 50, i + 1, 17)
      rows.push([
        i + 1,
        dist(x, 5),
        frac(x / inch, D),
        ...(k === 'spaces'
          ? [frac((Math.round((x / inch) * D) - Math.round(((marks[i - 1] || 0) / inch) * D)) / D, D)]
          : []),
      ])
    })
    drawing(880, 292, body + label(440, 264, dist(W) + ' overall', 20))
    table(
      k === 'pictures'
        ? 'Hook center positions'
        : k === 'shelves'
          ? 'Shelf undersides from bottom'
          : 'Mark from one reference edge',
      ['#', 'Exact mark', 'Tape mark', ...(k === 'spaces' ? ['Cut between marks'] : [])],
      rows,
    )
    if (k === 'spaces')
      note('Rounded cumulative positions distribute the difference across cuts. Saw kerf is separate.')
  }
}
function blueprint() {
  let s = state,
    start = null
  init('lines', [
    [30, 30, 210, 30, 'line'],
    [210, 30, 210, 125, 'line'],
    [210, 125, 30, 125, 'line'],
    [30, 125, 30, 30, 'line'],
    [60, 60, 65, 60, 'circle'],
    [180, 60, 185, 60, 'circle'],
  ])
  redraw = () => {
    section('Drawing surface')
    units()
    dim('w', 'Width', 240)
    dim('h', 'Height', 160)
    dim('snap', 'Snap', 5, 0.01)
    file('sketch', 'Sketch underlay')
    opt('mode', 'Draw', {
      line: 'Line',
      rect: 'Rectangle',
      circle: 'Circle · center and edge',
      cal: 'Set scale from two points',
    })
    if (s.mode === 'cal') dim('ref', 'Actual length', 100)
    ch('labels', 'Show measurements', true)
    hint(
      'Click two points in the drawing. Calibrating scales the entire drawing, including any existing shapes.',
    )
    act('Undo last', () => {
      s.lines.pop()
      start = null
      update()
    })
    act('Clear drawing', () => {
      s.lines = []
      start = null
      update()
    })
    section('Coordinates')
    dim('x1', 'Start X', 10, 0)
    dim('y1', 'Start Y', 10, 0)
    dim('x2', 'End X', 65, 0)
    dim('y2', 'End Y', 45, 0)
    act('Add from coordinates', () => add(s.x1, s.y1, s.x2, s.y2), 'primary')
  }
  function add(x, y, u, v) {
    start = null
    if (s.mode === 'cal') {
      let r = s.ref / Math.hypot(u - x, v - y)
      check(isFinite(r), 'Choose distinct points.')
      s.w *= r
      s.h *= r
      s.lines = s.lines.map(([a, b, c, d, k]) => [a * r, b * r, c * r, d * r, k])
      s.mode = 'line'
      controls()
    } else s.lines.push([x, y, u, v, s.mode])
    update(true)
  }
  paint = () => {
    let { w, h } = s,
      z = Math.max(w, h) / 750,
      body =
        rect(0, 0, w, h, '#fff') +
        (s.sketch
          ? '<image href="' +
            esc(s.sketch) +
            '" width="' +
            w +
            '" height="' +
            h +
            '" opacity=".38" preserveAspectRatio="none"/>'
          : ''),
      step = Math.max(s.snap, w / 100, h / 100)
    body +=
      range(w / step + 1)
        .map((i) => line(i * step, 0, i * step, h, '#dde6ed', 0.6 * z))
        .join('') +
      range(h / step + 1)
        .map((i) => line(0, i * step, w, i * step, '#dde6ed', 0.6 * z))
        .join('')
    let data = []
    for (let [x, y, u, v, k] of s.lines) {
      let r = Math.hypot(u - x, v - y),
        n =
          k === 'rect'
            ? dist(Math.abs(u - x)) + ' × ' + dist(Math.abs(v - y))
            : k === 'circle'
              ? 'Ø ' + dist(2 * r)
              : dist(r)
      body +=
        '<g stroke-width="' +
        1.6 * z +
        '">' +
        (k === 'circle'
          ? circle(x, y, r, 'none')
          : k === 'rect'
            ? rect(Math.min(x, u), Math.min(y, v), Math.abs(u - x), Math.abs(v - y), 'none')
            : line(x, y, u, v, '#205476', 1.6 * z)) +
        '</g>' +
        (s.labels ? label((x + u) / 2, (y + v) / 2 - 6 * z, n, 13 * z, '#19567a') : '')
      data.push([k, dist(x), dist(y), dist(u), dist(v), n])
    }
    if (start) body += circle(...start, 5 * z, '#f08033')
    let [v, a] = drawing(w, h, body, true)
    v.onclick = (e) => {
      let [x, y] = pt(e, v).map((x) => (s.mode === 'cal' ? x : Math.round(x / s.snap) * s.snap))
      if (x < 0 || x > w || y < 0 || y > h) return
      if (!start) {
        start = [x, y]
        update(true)
      } else add(...start, x, y)
    }
    button(a, 'Undo', () => {
      if (!start) s.lines.pop()
      start = null
      update(true)
    })
    note(
      start
        ? 'Choose the second point.'
        : 'Choose the first point. Use 100% print size and verify the 50 mm bar.',
    )
    table('Entities', ['Shape', 'X₁', 'Y₁', 'X₂', 'Y₂', 'Size'], data)
  }
}
function boxfit() {
  let s = state
  redraw = () => {
    section('Container')
    units()
    dim('w', 'Width', 420)
    dim('d', 'Depth', 310)
    dim('h', 'Height', 245)
    dim('gap', 'Gap ≥', 2, 0)
    txt('list', 'Width, depth, height, qty · ' + unit(), '155,100,72,6\n72,72,118,8\n180,118,40,2', 5)
    ch('rotate', 'Allow side rotations', true)
  }
  paint = () => {
    let parts = entries(s.list, 4).map((a, i) => ({ i, a, vol: a[0] * a[1] * a[2] })),
      size = [s.w, s.d, s.h],
      perms = s.rotate
        ? [
            [0, 1, 2],
            [1, 0, 2],
            [1, 2, 0],
            [0, 2, 1],
            [2, 1, 0],
            [2, 0, 1],
          ]
        : [
            [0, 1, 2],
            [1, 0, 2],
          ],
      best
    for (let mode of ['vol', 'long', 'base']) {
      let free = [{ p: [0, 0, 0], b: size }],
        placed = [],
        score = 0
      let order = (q) => (mode === 'long' ? Math.max(...q.a) : mode === 'base' ? q.a[0] * q.a[1] : q.vol)
      for (let q of parts.sort((a, b) => order(b) - order(a))) {
        let fit
        for (let [j, { p, b }] of free.entries())
          for (let r of perms) {
            let a = r.map((i) => q.a[i])
            if (a.some((x, i) => x > b[i])) continue
            let cost = p[2] * 1e7 + b[0] * b[1] - a[0] * a[1]
            if (!fit || cost < fit.cost) fit = { j, a, cost, p, b }
          }
        if (!fit) continue
        let { j, a, p, b } = fit
        free.splice(j, 1)
        placed.push({ p, a, i: q.i })
        score += q.vol
        for (let k of range(3)) {
          let t = p.slice(),
            u = b.slice()
          t[k] += a[k] + s.gap
          u[k] -= a[k] + s.gap
          for (let j = 0; j < k; j++) u[j] = a[j]
          if (u[k] > 0) free.push({ p: t, b: u })
        }
      }
      if (!best || score > best.score) best = { score, placed }
    }
    let { score, placed } = best,
      [g, a] = panel()
    viewport(g, a, [
      { ...boxItem('Container', 0, 0, 0, ...size, '#b9d2d7'), alpha: 0.14 },
      ...placed.map(({ i, p, a }) => boxItem('Item ' + i, ...p, ...a, palette[i % 6])),
    ])
    stats({
      Packed: placed.length + ' / ' + parts.length,
      'Volume used': fmt((score / (s.w * s.d * s.h)) * 100, 1) + '%',
      'Free volume': fmt((s.w * s.d * s.h - score) / 1e6) + ' L',
    })
    if (placed.length < parts.length)
      error(
        'Unplaced items · ' +
          parts
            .filter((q) => !placed.some((x) => x.i === q.i))
            .map((q) => q.i + 1)
            .join(', '),
      )
    note(
      'Best filled volume of three rectangular packing orders. Check weight, support and opening clearance separately.',
    )
    table(
      'Packing order · ' + unit(),
      ['Item', 'X', 'Y', 'Z', 'Width', 'Depth', 'Height'],
      placed.map(({ p, a, i }) => [i + 1, ...[...p, ...a].map((x) => fmt(x / mult(), 3))]),
    )
  }
}

function utilitiesPage() {
  ;({ shelf, cost, light, circuit })[app]()
}
function bars(items) {
  let max = Math.max(...items.map((t) => t[1]), 0.01)
  drawing(
    800,
    items.length * 61 + 50,
    items
      .map(
        ([labelText, n, display], i) =>
          label(166, 54 + i * 61, labelText, 16, '#334e44', 'end') +
          rect(190, 29 + i * 61, 448, 34, '#e2e6df', 'none', 5) +
          rect(190, 29 + i * 61, (n / max) * 448, 34, palette[i % 6], 'none', 5) +
          label(656, 53 + i * 61, display || fmt(n), 16, '#334e44', 'start'),
      )
      .join(''),
  )
}
function cost() {
  let s = state
  redraw = () => {
    section(s.packageParts ? 'Complete set' : 'Material per part')
    if (s.packageParts) hint(esc(s.packageParts.join(' · ')))
    ch('byVol', 'Estimate from solid volume')
    if (s.byVol) {
      num('volume', 'Volume · cm³', 98, 0.01)
      num('density', 'g / cm³', prefs().density || 1.24, 0.1, 30)
      num('fill', 'Plastic %', 42, 1, 100)
      hint('Plastic fraction includes walls, top and bottom. Use slicer grams for a more accurate quote.')
    } else num('grams', 'Slicer grams', 87, 0)
    num('kg', 'USD / kg', prefs().kg || 22, 0)
    num('scrap', 'Waste %', 5, 0, 200)
    section('Production')
    num('hours', 'Print hours', 4.5, 0)
    num('machine', 'Wear $/h', 0.4, 0)
    num('watts', 'Mean watts', 145, 0)
    num('kwh', 'USD / kWh', 0.13, 0)
    num('fail', 'Failure %', 5, 0, 99)
    section('Order')
    count('qty', 'Quantity', 4, 1, 100000)
    num('setup', 'Setup min', 12, 0)
    num('finish', 'Min / part', 8, 0)
    num('labor', 'Labor $/h', 22, 0)
    num('other', 'Other costs', 3, 0)
    num('margin', 'Margin %', 25, 0, 99)
  }
  paint = () => {
    let money = (x) => '$' + x.toFixed(2),
      g = (s.byVol ? (s.volume * s.density * s.fill) / 100 : s.grams) * (1 + s.scrap / 100),
      q = s.qty / (1 - s.fail / 100)
    let v = [
        ['Filament', ((g * s.kg) / 1000) * q],
        ['Electricity', ((s.watts * s.hours * s.kwh) / 1000) * q],
        ['Machine wear', s.hours * s.machine * q],
        ['Labor', ((s.setup + s.finish * s.qty) / 60) * s.labor],
        ['Other', s.other],
      ],
      total = sum(v.map((t) => t[1])),
      quote = total / (1 - s.margin / 100)
    stats({
      'Cost per part': money(total / s.qty),
      'Price per part': money(quote / s.qty),
      'Order total': money(quote),
      'Gross profit': money(quote - total),
    })
    let data = v.concat([['Gross profit', quote - total]])
    bars(data.map(([n, x]) => [n, x, money(x)]))
    note(
      'Estimate assumes failed prints consume a full run of material, energy and machine time. Margin is a percentage of selling price. Taxes and shipping are excluded unless entered under other costs.',
    )
    table(
      'Order breakdown',
      ['Item', 'USD'],
      [...data, ['Quote', quote]].map(([k, x]) => [k, x.toFixed(2)]),
    )
  }
}
function light() {
  let s = state
  redraw = () => {
    section('Strip layout')
    opt('topology', 'Feed', { parallel: 'Independent parallel runs', series: 'Continuous strip · one end' })
    txt('runs', 'Lengths in meters · one per line', '2.4\n2.4\n1.2\n1.2', 5)
    num('v', 'Supply V', 24, 1, 60)
    num('power', 'Watts / m', 9.6, 0.1)
    num('density', 'LEDs / m', 60, 1)
    num('headroom', 'Reserve %', 25, 0)
    num('stock', 'Reel m', 5, 0.1)
    section('DC feed leads')
    num('wire', 'One way m', 2, 0)
    num('area', 'Copper mm²', 0.82, 0.001)
    num('limit', 'Drop target %', 3, 0.1, 30)
    hint(
      'Idealized DC load and copper lead loss only. Verify component ratings and power injection limits with the strip supplier.',
    )
  }
  paint = () => {
    let a = s.runs.trim().split('\n').map(parseNum)
    check(a.length < 51 && a.every((x) => x > 0 && isFinite(x)), 'Use up to 50 positive run lengths.')
    let parallel = s.topology === 'parallel',
      length = sum(a),
      load = length * s.power,
      R = (0.01724 * 2 * s.wire) / s.area,
      I = load / s.v,
      max = Math.max(...a)
    stats({
      'Total length': fmt(length) + ' m',
      Load: fmt(load) + ' W',
      'Total current': fmt(I) + ' A',
      'With reserve': fmt(load * (1 + s.headroom / 100)) + ' W',
    })
    let body =
      rect(18, 35, 125, 64, '#d6e3d8') +
      label(80, 60, fmt(s.v) + ' V DC', 15) +
      label(80, 82, fmt(I) + ' A', 15)
    for (let [j, x] of a.entries()) {
      let y = 60 + j * 72,
        L = (x / max) * 420
      body +=
        line(143, 68, 173, 68) +
        line(173, 68, 173, parallel ? y : 60) +
        (parallel || !j
          ? line(173, y, 220, y)
          : line(220 + (a[j - 1] / max) * 420, y - 72, 220, y, '#b56e2a')) +
        rect(220, y - 13, L, 26, '#fae5a3', '#b59242', 5) +
        range(Math.max(1, L / 19))
          .map((i) => circle(228 + i * 19, y, 4, '#fff9d5', '#dfa947'))
          .join('') +
        label(668, y + 6, fmt(x) + ' m', 16, '#43524c', 'start')
    }
    drawing(775, 75 + a.length * 72, body)
    let loss = R * (parallel ? (max * s.power) / s.v : I)
    if ((loss / s.v) * 100 > s.limit) error('Lead loss exceeds your target. Recheck length and cross section.')
    table(
      'Maximum-load estimate',
      ['Run', 'Length', 'LEDs', 'Power', 'Draw', 'Lead loss'],
      a.map((x, i) => [
        i + 1,
        x + ' m',
        Math.round(x * s.density),
        fmt(x * s.power) + ' W',
        fmt((x * s.power) / s.v) + ' A',
        parallel ? fmt((R * x * s.power) / s.v, 3) + ' V' : 'Shared',
      ]),
    )
    note(
      'Approx. ' +
        Math.ceil(length / s.stock) +
        ' reels by total length before cut waste. Highest lead drop ' +
        fmt(loss, 3) +
        ' V (' +
        fmt((loss * 100) / s.v) +
        '%). Excludes strip traces, connectors and temperature effects. One-line diagram omits the return path.',
    )
  }
}
function circuit() {
  let s = state
  redraw = () => {
    section('DC circuit')
    opt('mode', 'Circuit', {
      led: 'LED series resistor',
      div: 'Loaded voltage divider',
      ohm: 'Ohm’s law',
      parallel: 'Parallel resistors',
      bands: '4-band resistor decoder',
    })
    if (s.mode === 'bands') {
      let names = ['Black', 'Brown', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Violet', 'Gray', 'White']
      for (let [k, l, v] of [
        ['a', 'First', '4'],
        ['b', 'Second', '7'],
        ['m', 'Multiplier', '2'],
      ])
        opt(k, l, Object.assign({}, names, k === 'm' ? { '-1': 'Gold', '-2': 'Silver' } : {}), v)
      opt('tol', 'Tolerance', { 1: 'Brown ±1%', 2: 'Red ±2%', 5: 'Gold ±5%', 10: 'Silver ±10%' }, '5')
      return
    }
    num('v', 'Supply V', 12, 0.01, 60)
    if (s.mode === 'led') {
      num('vf', 'LED Vf', 2.1, 0.01)
      count('leds', 'Series LEDs', 3)
      num('ma', 'Target mA', 15, 0.01)
    } else {
      num('r1', 'R1 Ω', 1000, 0.01)
      if (s.mode !== 'ohm') num('r2', 'R2 Ω', 2200, 0.01)
      if (s.mode === 'div') num('rl', 'Load Ω · 0 off', 0, 0)
    }
    hint(
      'Illustrative steady-state calculations for low-voltage DC. Check actual part ratings, tolerances and dissipation.',
    )
  }
  paint = () => {
    let k = s.mode,
      V = s.v,
      R = s.r1,
      r = s.r2,
      amp,
      drop = V,
      desc = '',
      result = {},
      nodes = []
    if (k === 'bands') {
      let codes = [
        '#222',
        '#824932',
        '#dc4c40',
        '#f39535',
        '#e4cc47',
        '#41865d',
        '#4784c9',
        '#9573be',
        '#949494',
        '#fff',
      ]
      R = (10 * s.a + +s.b) * 10 ** s.m
      let colors = [
        codes[s.a],
        codes[s.b],
        s.m === '-1' ? '#cea548' : s.m === '-2' ? '#bfc1bc' : codes[s.m],
        { 1: codes[1], 2: codes[2], 5: '#cea548', 10: '#bfc1bc' }[s.tol],
      ]
      drawing(
        720,
        320,
        line(55, 160, 665, 160, '#7f8b87', 9) +
          rect(143, 98, 434, 124, '#e3ceaa', '#947957', 44) +
          colors.map((c, j) => rect([209, 266, 323, 477][j], 98, 28, 124, c, 'none')).join(''),
      )
      stats({
        Resistance: fmt(R, 4) + ' Ω',
        Tolerance: '±' + s.tol + '%',
        Minimum: fmt(R * (1 - s.tol / 100), 4) + ' Ω',
        Maximum: fmt(R * (1 + s.tol / 100), 4) + ' Ω',
      })
      return
    }
    if (k === 'led') {
      drop = V - s.vf * s.leds
      check(drop > 0, 'Supply voltage must exceed the total LED forward voltage.')
      let ideal = (drop * 1000) / s.ma,
        base = 10 ** Math.floor(Math.log10(ideal))
      R = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2, 10]
        .map((x) => x * base)
        .find((x) => x >= ideal)
      result = { Ideal: fmt(ideal) + ' Ω', 'Next E12': fmt(R, 4) + ' Ω' }
      amp = drop / R
      desc = s.leds + ' LEDs · ' + fmt(V - drop) + ' V'
    } else if (k === 'div') {
      let r2 = s.rl ? 1 / (1 / s.rl + 1 / r) : r
      amp = V / (R + r2)
      drop = R * amp
      result = { Output: fmt(V - drop, 4) + ' V', Unloaded: fmt((V * r) / (R + r), 4) + ' V' }
      desc = 'R2 ∥ load · ' + fmt(r2) + ' Ω'
    } else {
      if (k === 'parallel') {
        R = 1 / (1 / R + 1 / r)
        result = { Equivalent: fmt(R, 4) + ' Ω' }
      }
      amp = V / R
    }
    stats({
      ...result,
      Source: fmt(amp * 1000, 4) + ' mA',
      [k === 'parallel' ? 'Total power' : 'R1 power']: fmt(drop * amp, 5) + ' W',
    })
    let body =
      line(114, 110, 114, 258) +
      line(114, 258, 625, 258) +
      line(625, 258, 625, 110) +
      line(114, 110, 625, 110) +
      circle(114, 182, 38) +
      label(114, 178, '+', 18) +
      label(114, 200, fmt(V) + ' V', 13) +
      label(367, 302, '0 V return', 16)
    function resistor(x, y, r) {
      return rect(x - 62, y - 22, 124, 44, '#e3c49c') + label(x, y + 6, fmt(r, 3) + ' Ω', 17)
    }
    if (k === 'parallel')
      body +=
        line(200, 110, 200, 185) +
        line(200, 185, 535, 185) +
        line(535, 185, 535, 110) +
        resistor(370, 110, s.r1) +
        resistor(370, 185, r)
    else
      body +=
        resistor(300, 110, R) +
        (desc ? rect(438, 86, 171, 48, '#cbe1d1') + label(524, 116, desc, 14) : '') +
        (k === 'div' ? circle(400, 110, 5, '#305542') + label(400, 61, 'Vout', 15) : '')
    drawing(720, 355, body)
  }
}
let ocrReady
function shelf() {
  let s = state
  redraw = () => {
    section('Scan a shelf')
    file('image', 'Book spines or cover')
    opt('rotate', 'Rotate image', {
      0: 'Horizontal',
      90: '90° clockwise',
      270: '90° counterclockwise',
      180: 'Upside down',
    })
    if (s.image)
      act(
        'Read text on device',
        async (b) => {
          let id = app
          b.disabled = true
          b.textContent = 'Loading OCR…'
          let worker
          try {
            ocrReady ??= new Promise((ok, no) => {
              let script = el('script')
              script.onload = ok
              script.onerror = no
              script.src = 'v/tesseract.min.js'
              document.head.append(script)
            })
            await ocrReady
            let path = new URL('v/', location.href).href
            worker = await Tesseract.createWorker('eng', 1, {
              workerPath: path + 'worker.min.js',
              corePath: path + 'tesseract-core-lstm.wasm.js',
              langPath: path,
              logger: (m) => {
                b.textContent = m.status + ' ' + Math.round(m.progress * 100) + '%'
              },
            })
            await worker.setParameters({ tessedit_pageseg_mode: '11' })
            let c = await rotated()
            let v = await worker.recognize(c)
            if (state !== s) return
            s.review = v.data.text.trim()
            controls()
            update()
            warn(
              s.review
                ? 'Review recognized lines before adding.'
                : 'No text detected. Rotate or crop the image.',
            )
          } finally {
            await worker?.terminate()
            b.disabled = false
            b.textContent = 'Read text on device'
          }
        },
        'primary',
      )
    txt('review', 'New titles · one per line', '', 4)
    txt('location', 'Shelf label', 'Library · A1')
    act('Add reviewed titles', () => {
      let t = s.review
        .split('\n')
        .map((a) => a.trim())
        .filter(Boolean)
      if (!t.length) return warn('Enter a title or read an image first.')
      s.catalog = [s.catalog, ...t.map((x) => x + ' | ' + s.location)].filter(Boolean).join('\n')
      s.review = ''
      controls()
      update()
    })
    section('Collection')
    txt('query', 'Find a title or location')
    txt('catalog', 'Title | Shelf · editable list', '', 8)
  }
  async function rotated() {
    let img = await imageLoad(s.image),
      r = Math.min(1, 2400 / Math.max(img.width, img.height)),
      w = img.width * r,
      h = img.height * r,
      c = s.rotate % 180 ? canvas(h, w) : canvas(w, h),
      g = c.getContext('2d')
    g.translate(c.width / 2, c.height / 2)
    g.rotate((s.rotate * Math.PI) / 180)
    g.drawImage(img, -w / 2, -h / 2, w, h)
    return c
  }
  paint = async (id) => {
    let a = s.catalog.trim().split('\n').filter(Boolean),
      list = a
        .filter((x) => x.toLowerCase().includes(s.query.toLowerCase()))
        .map((x) => x.split('|').map((t) => t.trim()))
    stats({
      Books: a.length,
      Matches: list.length,
      'Repeated titles': a.length - new Set(a.map((x) => x.split('|')[0].toLowerCase().trim())).size,
    })
    if (s.image) {
      let c = await rotated()
      if (id !== revision) return
      c.className = 'imageView'
      box('Reading direction').append(c)
    } else {
      let b = box('Start your collection')
      b.innerHTML += svg(
        700,
        230,
        range(23)
          .map(
            (j) =>
              rect(j * 28 + 25, 30 + (j % 5) * 13, 25, 174 - (j % 5) * 13, palette[j % 6], '#fff', 2) +
              line(j * 28 + 37, 48 + (j % 5) * 13, j * 28 + 37, 112 + (j % 5) * 13, '#fff', 3),
          )
          .join('') + rect(10, 204, 680, 9, '#577061'),
      ).replace('width="700mm" height="230mm"', 'width="100%"')
      el(
        'p',
        'Take a straight-on picture of a few book spines and rotate the lettering so it reads left to right. You can also type or paste titles.',
        '',
        b,
      )
    }
    if (list.length) table('Catalog', ['Title', 'Location'], list)
    note(
      'English OCR runs locally. Decorative type and vertical text often need edits. Save a project to keep your catalog.',
    )
  }
}

function contour(a, nx, ny) {
  let pairs = new Map(),
    stride = nx + 1
  function push(x, y) {
    if (!pairs.has(x)) pairs.set(x, [])
    pairs.get(x).push(y)
  }
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      let i = y * nx + x,
        j = y * stride + x
      if (!a[i]) continue
      if (!y || !a[i - nx]) push(j, j + 1)
      if (x === nx - 1 || !a[i + 1]) push(j + 1, j + stride + 1)
      if (y === ny - 1 || !a[i + nx]) push(j + stride + 1, j + stride)
      if (!x || !a[i - 1]) push(j + stride, j)
    }
  let polys = []
  while (pairs.size) {
    let first = pairs.keys().next().value,
      j = first,
      p = [],
      prev = null
    do {
      let q = pairs.get(j)
      if (!q) break
      let k = q.pop()
      if (!q.length) pairs.delete(j)
      if (k - j !== prev) p.push([j % stride, ny - Math.floor(j / stride)])
      prev = k - j
      j = k
    } while (j !== first)
    if (p.length > 2) polys.push(p)
  }
  return { nx, ny, polys }
}
function textMask(text) {
  let c = canvas(560, 128),
    g = c.getContext('2d')
  g.fillStyle = 'white'
  g.fillRect(0, 0, c.width, c.height)
  g.font = 'bold 105px sans-serif'
  g.fillStyle = 'black'
  g.textAlign = 'center'
  g.fillText(text, 280, 102, 555)
  let a = g.getImageData(0, 0, 560, 128).data
  return contour(
    Uint8Array.from(range(560 * 128), (i) => a[4 * i] < 155),
    560,
    128,
  )
}
function bridge(a, w, h, r, noise) {
  let groups = new Int32Array(a.length),
    queue = new Int32Array(a.length),
    parent = [0],
    path = new Int32Array(a.length).fill(-1),
    n = 0
  function neighbors(i, fn) {
    if (i % w) fn(i - 1)
    if (i % w < w - 1) fn(i + 1)
    if (i >= w) fn(i - w)
    if (i < a.length - w) fn(i + w)
  }
  for (let i = 0; i < a.length; i++)
    if (a[i] && !groups[i]) {
      let id = parent.length
      parent.push(id)
      queue[n] = i
      groups[i] = id
      let end = n + 1
      for (let j = n; j < end; j++)
        neighbors(queue[j], (k) => {
          if (a[k] && !groups[k]) {
            groups[k] = id
            queue[end++] = k
          }
        })
      if (end - n < noise) {
        for (let j = n; j < end; j++) a[queue[j]] = 0
      } else n = end
    }
  for (let i = 0; i < a.length; i++) if (!a[i]) groups[i] = 0
  let root = (i) => {
      while (parent[i] !== i) {
        parent[i] = parent[parent[i]]
        i = parent[i]
      }
      return i
    },
    count = 0
  function stroke(i) {
    while (i >= 0) {
      let x = i % w,
        y = Math.floor(i / w)
      for (let u = -r; u <= r; u++)
        for (let v = -r; v <= r; v++)
          if (u * u + v * v <= r * r + 0.5 && x + u >= 0 && x + u < w && y + v >= 0 && y + v < h)
            a[i + u + v * w] = 1
      i = path[i]
    }
  }
  for (let j = 0; j < n; j++) {
    let i = queue[j]
    neighbors(i, (k) => {
      if (!groups[k]) {
        groups[k] = groups[i]
        path[k] = i
        queue[n++] = k
      } else {
        let a = root(groups[i]),
          b = root(groups[k])
        if (a !== b) {
          parent[a] = b
          stroke(i)
          stroke(k)
          count++
        }
      }
    })
  }
  return count
}
function rectify(points, u, v) {
  let [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = points,
    a = x1 - x2,
    b = x3 - x2,
    c = x0 - x1 + x2 - x3,
    d = y1 - y2,
    e = y3 - y2,
    f = y0 - y1 + y2 - y3,
    D = a * e - b * d
  let g = (c * e - b * f) / D,
    h = (a * f - c * d) / D,
    K = 1 + g * u + h * v
  return [
    (x0 + u * (x1 - x0 + g * x1) + v * (x3 - x0 + h * x3)) / K,
    (y0 + u * (y1 - y0 + g * y1) + v * (y3 - y0 + h * y3)) / K,
  ]
}
async function tile(s) {
  let n = 2 ** s.zoom,
    lat = (s.lat * Math.PI) / 180,
    x = (n * (s.lon + 180)) / 360,
    y = (n * (1 - Math.asinh(Math.tan(lat)) / Math.PI)) / 2
  let c = canvas(256, 256),
    g = c.getContext('2d')
  await Promise.all(
    [0, 1].flatMap((j) =>
      [0, 1].map(async (i) => {
        let X = Math.floor(x - 0.5) + i,
          Y = Math.floor(y - 0.5) + j
        let local = s.zoom === 11 && [362, 363].includes(X) && [747, 748].includes(Y)
        let url = local
          ? 'v/terrain-' + X + '-' + Y + '.png'
          : 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' +
            s.zoom +
            '/' +
            ((X + n) % n) +
            '/' +
            Y +
            '.png'
        let r = await fetch(url, { mode: 'cors' }).catch(() => null)
        check(r, 'Map service unavailable. Load Boise or upload a grayscale height map.')
        check(r.ok, 'Tile unavailable. Try a lower zoom or import a height map.')
        g.drawImage(
          await createImageBitmap(await r.blob()),
          Math.round((X - x + 0.5) * 256),
          Math.round((Y - y + 0.5) * 256),
        )
      }),
    ),
  )
  s.tile = c.toDataURL()
  s.region = [s.lat, s.lon, s.zoom]
  s.span = (40075017 * Math.cos(lat)) / n
  delete s.image
}
function picturesPage() {
  let s = state,
    k = app,
    trace = ['trace', 'clone', 'nest'].includes(k),
    shadow = k === 'shadow',
    terrain = k === 'terrain',
    height = terrain || k === 'relief' || k === 'puzzle',
    corner = 0
  let full = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ]
  init('corners', clone(full))
  redraw = () => {
    section(terrain ? 'Elevation source' : 'Source image')
    if (terrain) {
      num('lat', 'Latitude', 43.616, -84.9, 84.9)
      num('lon', 'Longitude', -116.2, -180, 180)
      count('zoom', 'Zoom', 11, 3, 14)
      act(
        'Load real elevation',
        async (b) => {
          b.disabled = true
          b.textContent = 'Loading terrain…'
          try {
            await tile(s)
            controls()
            update()
          } finally {
            b.disabled = false
            b.textContent = 'Load real elevation'
          }
        },
        'primary',
      )
      hint('Boise is included. Other areas send tile coordinates to AWS. Uploaded images stay local.')
      act('Load Boise · offline', async () => {
        s.lat = 43.616
        s.lon = -116.2
        s.zoom = 11
        await tile(s)
        controls()
        update()
      })
    }
    file('image', terrain ? 'Or a grayscale height map' : 'Photo or artwork', 'image/*', async (u) => {
      s.image = u
      s.corners = clone(full)
      corner = 0
      delete s.tile
    })
    if (!s.image && !s.tile)
      hint(
        terrain
          ? 'The example uses local Boise elevation tiles.'
          : 'Showing a generated example. Upload a photo to replace it.',
      )
    units()
    dim('w', trace ? 'Paper width' : 'Width', trace ? 215.9 : 150)
    dim('d', trace ? 'Paper height' : 'Depth', trace ? 279.4 : terrain ? 150 : 110)
    if (trace) {
      act('Set reference corners', () => {
        corner = 1
        update(true)
      })
      act('Reset corners', () => {
        corner = 0
        s.corners = clone(full)
        update()
      })
      hint(
        'Use a flat object on contrasting paper. Choose the four paper corners clockwise from the top left. The paper defines scale.',
      )
    }
    if (k === 'clone') {
      opt('restore', 'Restore outline', {
        off: 'As traced',
        left: 'Mirror left to right',
        right: 'Mirror right to left',
        top: 'Mirror top down',
        bottom: 'Mirror bottom up',
      })
      num('axis', 'Symmetry line %', 50, 1, 99)
      hint(
        'Align the symmetry line with the part center. Bright holes remain open. Match thickness with calipers.',
      )
    }
    if (k === 'nest') {
      init('negative', true)
      init('offset', 0.6)
      init('h', 9)
      hint('Place separated tools on contrasting paper. Edge expansion adds clearance to every pocket.')
    }
    if (k === 'puzzle') {
      count('cols', 'Columns', 3, 1, 8)
      count('rows', 'Rows', 2, 1, 8)
      dim('gap', 'Seam gap', 0.3, 0, 3)
      init('h', 2)
      init('resolution', 90)
    }
    section('Surface')
    if (!height) {
      if (!shadow) num('threshold', 'Threshold', 145, 0, 255)
      if (k === 'line') {
        ch('outline', 'Edge detection')
        ch('frameOn', 'Outer frame', true)
        ch('connect', 'Bridge islands', true)
      }
      if (shadow || s.frameOn) dim('frame', 'Frame', 4, 0.5)
      if (shadow) {
        count('layers', 'Layers', 4, 2, 8)
        dim('gap', 'Spacing', 4, 0.5)
        ch('connect', 'Support islands', true)
      }
      if (s.connect) {
        dim('bridge', 'Bridge width', 1.5, 0.1, 12)
        count('noise', 'Min pixels', 6, 1, 500)
      }
      if (trace) {
        ch('negative', 'Recessed insert')
        dim('offset', 'Expand edge', 0, -10, 10)
        if (s.negative) {
          dim('base', 'Bottom', 3)
          dim('t', 'Rim', 5)
        }
      }
    } else {
      dim('base', 'Backing', 3, 0.5)
      num('contrast', 'Gamma', 1, 0.1, 6)
    }
    dim(
      'h',
      height ? 'Elevation' : s.negative ? 'Pocket depth' : 'Thickness',
      height ? (terrain ? 24 : 5) : shadow ? 1 : 3,
    )
    ch('invert', 'Invert tones')
    count('resolution', 'Longest edge', height ? 132 : 300, 48, height ? 350 : 750)
    num('blur', 'Blur px', height ? 1 : 0, 0, 12)
    printSettings()
  }
  paint = async (id) => {
    if (terrain && !s.tile && !s.image) {
      let temp = { lat: 43.616, lon: -116.2, zoom: 11 }
      await tile(temp)
      if (id !== revision) return
      Object.assign(s, { tile: temp.tile, span: temp.span, region: temp.region })
    }
    let src = s.image || s.tile,
      img = src ? await imageLoad(src) : null
    if (id !== revision) return
    let nx = Math.max(5, Math.round(s.resolution * Math.min(1, s.w / s.d))),
      ny = Math.max(5, Math.round(s.resolution * Math.min(1, s.d / s.w))),
      c = canvas(nx, ny),
      g = c.getContext('2d'),
      sample = canvas(
        img ? Math.min(img.width, 1900) : 720,
        img ? Math.round(img.height * Math.min(1, 1900 / img.width)) : 560,
      ),
      q = sample.getContext('2d')
    q.fillStyle = 'white'
    q.fillRect(0, 0, sample.width, sample.height)
    if (img) q.drawImage(img, 0, 0, sample.width, sample.height)
    else if (trace || k === 'line') {
      q.fillStyle = '#20232a'
      q.beginPath()
      q.roundRect(148, 70, 404, 408, 72)
      q.fill()
      q.fillStyle = 'white'
      for (let [x, y, r] of [
        [207, 134, 25],
        [493, 134, 25],
        [207, 410, 25],
        [493, 410, 25],
        [350, 274, 111],
      ]) {
        q.beginPath()
        q.arc(x, y, r, 0, 7)
        q.fill()
      }
      if (!trace) {
        q.fillStyle = '#222'
        q.beginPath()
        q.arc(350, 274, 68, 0, 7)
        q.fill()
      }
    } else {
      let grad = q.createLinearGradient(0, 0, 0, 560)
      grad.addColorStop(0, '#fafafa')
      grad.addColorStop(1, '#bbb')
      q.fillStyle = grad
      q.fillRect(0, 0, 720, 560)
      q.fillStyle = '#bbb'
      q.beginPath()
      q.arc(505, 142, 80, 0, 7)
      q.fill()
      for (let j = 0; j < 6; j++) {
        q.fillStyle = ['#cdcdcd', '#a2a2a2', '#888', '#636363', '#494949', '#222'][j]
        q.beginPath()
        q.moveTo(0, 560)
        for (let i = 0; i <= 720; i++)
          q.lineTo(i, 185 + 58 * j + Math.sin(i / 55 + j * 1.8) * 65 + Math.sin(i / 16 + j) * 9)
        q.lineTo(720, 560)
        q.fill()
      }
    }
    if (trace) {
      let inspect = () => {
        let b = box(
            corner
              ? 'Choose ' + ['', 'top left', 'top right', 'bottom right', 'bottom left'][corner] + ' corner'
              : 'Reference sheet',
          ),
          cc = canvas(sample.width, sample.height),
          ctx = cc.getContext('2d')
        cc.className = 'imageView'
        cc.style.maxHeight = '65vh'
        cc.style.objectFit = 'contain'
        cc.style.maxHeight = 'none'
        ctx.drawImage(sample, 0, 0)
        ctx.lineWidth = sample.width / 250
        ctx.strokeStyle = '#e36820'
        ctx.beginPath()
        for (let [x, y] of s.corners) ctx.lineTo(x * cc.width, y * cc.height)
        ctx.closePath()
        ctx.stroke()
        for (let [x, y] of s.corners) {
          ctx.beginPath()
          ctx.arc(x * cc.width, y * cc.height, cc.width / 90, 0, 7)
          ctx.fillStyle = '#fb8134'
          ctx.fill()
        }
        cc.onclick = (e) => {
          if (!corner) corner = 1
          let r = cc.getBoundingClientRect()
          s.corners[corner - 1] = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]
          corner = corner % 4 === 0 ? 0 : corner + 1
          update(true)
        }
        b.append(cc)
        button(b, 'Set four corners', () => {
          corner = 1
          update(true)
        })
      }
      if (corner) {
        inspect()
        note('Click the four corners of the known rectangle.')
        return
      }
      let source = q.getImageData(0, 0, sample.width, sample.height).data,
        d = g.createImageData(nx, ny)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++) {
          let [u, v] = rectify(s.corners, (x + 0.5) / nx, (y + 0.5) / ny),
            j = (Math.floor(v * sample.height) * sample.width + Math.floor(u * sample.width)) * 4
          for (let i = 0; i < 4; i++) d.data[(y * nx + x) * 4 + i] = source[j + i] ?? 255
        }
      g.putImageData(d, 0, 0)
      var after = inspect
    } else {
      g.imageSmoothingEnabled = !s.tile
      g.drawImage(sample, 0, 0, nx, ny)
    }
    let blur = canvas(nx, ny),
      b = blur.getContext('2d')
    b.filter = 'blur(' + s.blur + 'px)'
    b.drawImage(c, 0, 0)
    let pixels = (s.tile ? g : b).getImageData(0, 0, nx, ny).data,
      gray = new Float32Array(nx * ny),
      lo = Infinity,
      hi = -Infinity
    for (let i = 0; i < gray.length; i++) {
      let j = i * 4,
        x = (i % nx) / nx,
        y = Math.floor(i / nx) / ny
      let a = s.tile
        ? pixels[j] * 256 + pixels[j + 1] + pixels[j + 2] / 256 - 32768
        : terrain && !img
          ? Math.sin(12 * x + Math.sin(6 * y)) * Math.cos(9 * y) * 0.2 +
            Math.exp(-12 * ((x - 0.4) ** 2 + (y - 0.43) ** 2)) +
            0.04 * Math.sin(44 * x + 5 * y) * Math.cos(y * 31)
          : 0.299 * pixels[j] + 0.587 * pixels[j + 1] + 0.114 * pixels[j + 2]
      gray[i] = a
      lo = Math.min(lo, a)
      hi = Math.max(hi, a)
    }
    if (height) {
      check(hi - lo > 0.00001, 'The image has a single elevation. Choose a different region or image.')
      let z = gray.map((v, i) => {
        let j = (ny - 1 - Math.floor(i / nx)) * nx + (i % nx),
          t = (gray[j] - lo) / (hi - lo)
        return Math.pow(s.invert ? 1 - t : t, s.contrast)
      })
      if (s.tile && s.blur > 0)
        for (let r = 0; r < Math.round(s.blur); r++)
          z = z.map((v, i) =>
            i >= nx && i < nx * (ny - 1) && i % nx && i % nx < nx - 1
              ? (v * 4 + z[i - 1] + z[i + 1] + z[i - nx] + z[i + nx]) / 8
              : v,
          )
      await createSolid(id, {
        heights: { nx, ny, z },
        after: () => {
          if (s.tile)
            note(
              'Terrain data from AWS Terrain Tiles / Mapzen, including USGS elevation data. Center ' +
                s.region.join(' / ') +
                ' · approx. ' +
                fmt(s.span / 1000, 2) +
                ' km per side · ' +
                fmt(lo, 0) +
                ' to ' +
                fmt(hi, 0) +
                ' m. For equal XY scale use a square plate. <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Elevation data credits</a>',
            )
        },
      })
      return
    }
    let layers = shadow ? s.layers : 1,
      masks = [],
      count = 0
    for (let l = 0; l < layers; l++) {
      let threshold = shadow ? (255 * (l + 1)) / (layers + 1) : s.threshold
      let a = new Uint8Array(gray.length)
      for (let i = 0; i < a.length; i++) {
        let value = s.invert ? 255 - gray[i] : gray[i]
        a[i] = s.outline
          ? Math.hypot(gray[i + 1] - gray[i - 1], gray[i + nx] - gray[i - nx]) > threshold
          : value < threshold
        if (
          (s.frameOn || shadow) &&
          Math.min(
            ((i % nx) * s.w) / nx,
            ((nx - 1 - (i % nx)) * s.w) / nx,
            (Math.floor(i / nx) * s.d) / ny,
            ((ny - 1 - Math.floor(i / nx)) * s.d) / ny,
          ) <
            s.frame * 0.6
        )
          a[i] = 1
      }
      if (k === 'clone' && s.restore !== 'off') {
        let horiz = ['left', 'right'].includes(s.restore),
          low = ['left', 'top'].includes(s.restore),
          N = horiz ? nx : ny,
          pos = (s.axis * N) / 100
        for (let i = 0; i < a.length; i++) {
          let q = horiz ? i % nx : Math.floor(i / nx),
            j = Math.round(2 * pos - 1 - q)
          if (low ? q + 0.5 > pos : q + 0.5 < pos)
            a[i] = j >= 0 && j < N ? a[i + (j - q) * (horiz ? 1 : nx)] : 0
        }
      }
      if (s.connect) count += bridge(a, nx, ny, Math.max(1, Math.round((s.bridge * nx) / s.w / 2)), s.noise)
      let mask = contour(a, nx, ny)
      check(mask.polys.length > 0, 'No foreground. Adjust threshold or invert.')
      masks.push(mask)
    }
    await createSolid(id, {
      kind: trace ? 'trace' : k,
      masks,
      after: () => {
        note(
          'Sampling interval ≈ ' +
            fmt(s.w / nx, 3) +
            ' mm.' +
            (s.connect ? ' Added ' + count + ' bridges.' : '') +
            (trace ? ' Check a second known length before using this as a template.' : ''),
        )
        after?.()
      },
    })
  }
}

function musicPage() {
  if (app === 'vocal') vocal()
  else rhythm()
}
function pitch(buffer, rate, lo, hi) {
  let energy = 0
  for (let x of buffer) energy += x * x
  let rms = Math.sqrt(energy / buffer.length)
  if (rms < 0.009) return null
  let last = Math.min(Math.floor(rate / lo) + 2, buffer.length >> 1),
    first = Math.floor(rate / hi),
    N = buffer.length - last,
    a = new Float32Array(last + 1),
    cum = 0
  for (let k = 1; k <= last; k++) {
    let diff = 0
    for (let i = 0; i < N; i++) {
      let d = buffer[i] - buffer[i + k]
      diff += d * d
    }
    cum += diff
    a[k] = cum ? (diff * k) / cum : 1
    if (k > first + 1 && a[k - 1] < 0.15 && a[k] > a[k - 1]) {
      let j = k - 1,
        offset = (0.5 * (a[j - 1] - a[k])) / (a[j - 1] + a[k] - 2 * a[j] || 1)
      return rate / (j + offset)
    }
  }
  return null
}
function vocal() {
  let s = state,
    ctx,
    source,
    stream,
    anim,
    points = [],
    min = Infinity,
    max = -Infinity,
    last = 0,
    start,
    analyser,
    detector,
    pending = [],
    record = [],
    message = 'Microphone off',
    held = 0
  let name = (x) =>
    ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][Math.round(x) % 12] +
    (Math.floor(Math.round(x) / 12) - 1)
  let stop = () => {
    cancelAnimationFrame(anim)
    stream?.getTracks().forEach((t) => t.stop())
    ctx?.close()
    stream = ctx = null
    message = 'Microphone off'
  }
  dispose = stop
  async function listen() {
    if (stream) {
      stop()
      controls()
      update(true)
      return
    }
    check(navigator.mediaDevices?.getUserMedia, 'Microphone access needs HTTPS or localhost.')
    let a = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
    if (s !== state) {
      a.getTracks().forEach((t) => t.stop())
      return
    }
    stream = a
    ctx = new AudioContext()
    await ctx.resume()
    source = ctx.createMediaStreamSource(a)
    analyser = ctx.createAnalyser()
    analyser.fftSize = 4096
    source.connect(analyser)
    detector = new Float32Array(4096)
    start = performance.now()
    message = 'Listening'
    controls()
    update(true)
    anim = requestAnimationFrame(loop)
  }
  function loop(t) {
    if (!ctx) return
    anim = requestAnimationFrame(loop)
    if (t - last < 50) return
    analyser.getFloatTimeDomainData(detector)
    let f = pitch(detector, ctx.sampleRate, 65, 1200),
      p = f && 69 + 12 * Math.log2(f / s.ref),
      target = s.aim === 'auto' ? Math.round(p) : +s.aim,
      cents = f ? Math.round((p - target) * 100) : null
    if (f) {
      pending.push(p)
      if (pending.length > 5) pending.shift()
      if (pending.length >= 4 && Math.max(...pending) - Math.min(...pending) < 0.8) {
        min = Math.min(min, p)
        max = Math.max(max, p)
      }
      held = Math.abs(cents) <= s.tol ? held + Math.min(100, t - last) / 1000 : 0
      if (record.length < 36000) record.push([((t - start) / 1000).toFixed(2), f.toFixed(2), name(p), cents])
    } else {
      held = 0
      pending = []
    }
    last = t
    points.push(cents)
    points = points.slice(-165)
    meter(p, f, cents)
  }
  function meter(p, f, cents) {
    let g = $('#pitchPlot')
    if (!g) return
    let gy = (n) => 256 - clamp(n, -100, 100) * 1.33
    g.innerHTML =
      rect(0, 0, 800, 440, '#f0f3e9', 'none') +
      label(400, 66, p ? name(p) + '   ' + fmt(f, 1) + ' Hz' : message, 36) +
      label(
        400,
        99,
        f ? (cents > 0 ? '+' : '') + cents + ' cents · ' + fmt(held, 1) + ' s centered' : 'Sing a steady vowel',
        19,
      ) +
      rect(78, gy(s.tol), 690, 2 * s.tol * 1.33, '#cfdfca', 'none') +
      [-100, -50, 0, 50, 100]
        .map((v) => line(78, gy(v), 768, gy(v), v === 0 ? '#446b54' : '#cfd5c9') + label(50, gy(v) + 6, v))
        .join('') +
      points
        .map((v, i) =>
          i && v !== null && points[i - 1] !== null
            ? line(
                768 - 4 * (points.length - i),
                gy(points[i - 1]),
                772 - 4 * (points.length - i),
                gy(v),
                '#b45a32',
                3,
              )
            : '',
        )
        .join('') +
      label(
        400,
        422,
        'Stable range · ' + (min !== Infinity ? name(min) + ' – ' + name(max) : 'waiting for a steady pitch'),
        18,
      )
  }
  redraw = () => {
    section('Voice practice')
    act(stream ? 'Stop microphone' : 'Start microphone', listen, 'primary')
    num('ref', 'A4 · Hz', 440, 410, 470)
    num('tol', 'Target ± cents', 18, 3, 50)
    opt(
      'aim',
      'Pitch target',
      Object.fromEntries([['auto', 'Nearest note'], ...range(49).map((i) => [i + 36, name(i + 36)])]),
      'auto',
    )
    act('Clear session', () => {
      points = []
      pending = []
      record = []
      held = 0
      min = Infinity
      max = -Infinity
      meter()
    })
    act('Export frequency log', () => csv('practice', [['Seconds', 'Hz', 'Note', 'Cents'], ...record]))
    hint(
      'Microphone audio stays on this device. Only calculated pitch values are logged. Best with one voice and a quiet room.',
    )
  }
  paint = () => {
    let [g, a] = panel()
    g.innerHTML = '<svg id="pitchPlot" viewBox="0 0 800 440"></svg>'
    button(a, stream ? 'Stop microphone' : 'Start microphone', listen, 'primary')
    meter()
    note(
      'The center line is your target. Above is sharp, below is flat. Use the range as a record of steady pitches heard during this session.',
    )
  }
}
function rhythm() {
  let s = state,
    ctx,
    anim,
    next = 0,
    start = 0,
    playing = false,
    hits = [],
    queue = [],
    ticker
  function stop() {
    playing = false
    clearInterval(ticker)
    cancelAnimationFrame(anim)
    let old = ctx
    ctx = null
    if (old) old.close()
  }
  function key(e) {
    if (e.code === 'Space' && !e.repeat && !e.target.matches('input,select,textarea')) {
      e.preventDefault()
      tap()
    }
  }
  document.addEventListener('keydown', key)
  dispose = () => {
    stop()
    document.removeEventListener('keydown', key)
  }
  function sync() {
    let n = s.beats * +s.sub
    if (s.steps?.length !== n) s.steps = range(n).map((i) => (i % s.sub === 0 ? (i === 0 ? 2 : 1) : 0))
  }
  function schedule() {
    if (!playing) return
    let dur = 60 / s.bpm / s.sub
    if (start + next * dur < ctx.currentTime - 2) next = Math.ceil((ctx.currentTime - start) / dur)
    while (start + next * dur < ctx.currentTime + 0.12) {
      let t = start + next * dur,
        i = next % s.steps.length,
        v = s.steps[i]
      if (v && t > ctx.currentTime - 0.01) {
        let tone = ctx.createOscillator(),
          gain = ctx.createGain()
        tone.type = 'triangle'
        tone.frequency.value = v === 2 ? 1300 : 820
        gain.gain.setValueAtTime(s.vol * 0.0035, t)
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.044)
        tone.connect(gain)
        gain.connect(ctx.destination)
        tone.start(t)
        tone.stop(t + 0.05)
      }
      next++
    }
  }
  function step() {
    if (!playing) return
    let now = Math.floor(((ctx.currentTime - start) * s.bpm * s.sub) / 60)
    $$('.beat button').forEach((b, i) => b.classList.toggle('playing', i === now % s.steps.length))
    anim = requestAnimationFrame(step)
  }
  async function togglePlay() {
    if (playing) stop()
    else {
      check(s.steps.some(Boolean), 'Enable at least one step.')
      ctx = new AudioContext()
      await ctx.resume()
      start = ctx.currentTime + 0.24
      next = 0
      hits = []
      playing = true
      schedule()
      ticker = setInterval(schedule, 25)
      step()
    }
    update(true)
  }
  function tap() {
    if (!playing) {
      let t = performance.now()
      if (t - queue.at(-1) > 2200) queue = []
      queue.push(t)
      queue = queue.slice(-8)
      if (queue.length > 1) {
        s.bpm = clamp(Math.round((60000 * (queue.length - 1)) / (t - queue[0])), 30, 260)
        controls()
        update(true)
      }
      return
    }
    let dur = 60 / s.bpm / s.sub,
      q = (ctx.currentTime - start - s.latency / 1000) / dur,
      x = Math.round(q),
      best = Infinity
    for (let j = Math.max(0, x - s.steps.length); j <= x + s.steps.length; j++)
      if (s.steps[j % s.steps.length] && Math.abs(q - j) < Math.abs(best)) best = q - j
    if (!isFinite(best)) return
    hits.push(best * dur * 1000)
    hits = hits.slice(-500)
    show()
  }
  function show() {
    let b = $('#timing')
    if (!b) return
    let v = hits.at(-1) || 0,
      avg = hits.length ? sum(hits.map(Math.abs)) / hits.length : 0
    b.innerHTML = svg(
      780,
      272,
      label(
        390,
        58,
        hits.length
          ? fmt(Math.abs(v), 0) + ' ms ' + (Math.abs(v) < 10 ? 'on time' : v < 0 ? 'early' : 'late')
          : playing
            ? 'Tap on the clicks'
            : 'Set your beat',
        31,
      ) +
        rect(70, 110, 640, 36, '#ebece4', 'none', 18) +
        rect(358, 110, 64, 36, '#a3c8ac', 'none', 8) +
        line(390, 89, 390, 166) +
        hits
          .slice(-18)
          .map((n, i, q) =>
            circle(
              390 + clamp(n, -200, 200) * 1.6,
              128,
              i === q.length - 1 ? 11 : 5,
              i === q.length - 1 ? '#c97236' : '#acc0ae',
            ),
          )
          .join('') +
        label(89, 185, 'Early') +
        label(683, 185, 'Late') +
        label(
          390,
          232,
          hits.length
            ? hits.length + ' taps · ' + fmt(avg, 1) + ' ms mean absolute error'
            : 'Space bar or tap pad',
          18,
        ),
    ).replace('width="780mm" height="272mm"', 'width="100%"')
  }
  redraw = () => {
    section('Practice loop')
    count('bpm', 'BPM', 92, 30, 260)
    count('beats', 'Beats / bar', 4, 1, 12)
    opt('sub', 'Subdivision', { 1: 'Quarter notes', 2: 'Eighth notes', 3: 'Triplets', 4: 'Sixteenths' }, '2')
    num('vol', 'Volume %', 45, 1, 100)
    num('latency', 'Offset ms', 0, -500, 500)
    sync()
    act('Reset to downbeats', () => {
      delete s.steps
      sync()
      update(true)
    })
    act('Export tap errors', () =>
      csv('timing', [['Tap', 'Error ms'], ...hits.map((x, i) => [i + 1, x.toFixed(2)])]),
    )
    hint(
      'Tap while stopped to set tempo. During playback, tap with the active clicks. Adjust offset for device latency.',
    )
  }
  paint = () => {
    sync()
    if (playing) {
      start = ctx.currentTime + 0.21
      next = 0
    }
    let b = box('Step pattern'),
      r = el('div', '', 'beat', b)
    r.style.gridTemplateColumns = 'repeat(' + Math.min(12, s.steps.length) + ',1fr)'
    s.steps.forEach((v, i) => {
      let q = button(
        r,
        v === 2 ? '◆' : v ? '●' : '·',
        () => {
          s.steps[i] = (s.steps[i] + 1) % 3
          q.textContent = ['·', '●', '◆'][s.steps[i]]
          q.className = 'b' + s.steps[i]
        },
        'b' + v,
      )
      q.title = 'Step ' + (i + 1)
    })
    el('p', 'Tap a step to cycle through rest, click and accent.', 'note', b)
    let g = box()
    el('div', '', '', g).id = 'timing'
    let a = row(g)
    button(a, playing ? 'Stop' : 'Play', togglePlay, 'primary')
    let pad = button(a, playing ? 'Tap · Space' : 'Tap tempo', () => {}, 'tap')
    pad.onpointerdown = (e) => {
      e.preventDefault()
      tap()
    }
    show()
    note('The meter compares each tap to the nearest enabled click. It does not penalize missed beats.')
  }
}

let memo = {},
  lastState = '',
  past = [],
  future = [],
  saveWait,
  loading = false,
  sessionID = 0
const prefs = () => JSON.parse(localStorage.shelfPrefs || '{}')
function take() {
  if (!app || loading) return
  let s = JSON.stringify(state)
  if (lastState !== s) {
    if (lastState) {
      past.push(lastState)
      if (past.length > 35 || (s.length > 2e6 && past.length > 4)) past.shift()
      future = []
    }
    lastState = s
  }
  clearTimeout(saveWait)
  saveWait = setTimeout(() => keep(), 650)
}
function thumb() {
  let c = $('.stage canvas') || $('.preview canvas')
  if (c) {
    try {
      let t = canvas(180, 112)
      t.getContext('2d').drawImage(c, 0, 0, 180, 112)
      return t.toDataURL('image/webp', 0.74)
    } catch {}
  }
  let svg = $('.stage svg')
  if (svg && svg.outerHTML.length < 200000)
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.outerHTML)
}
function keep() {
  clearTimeout(saveWait)
  if (!app || loading || !state) return
  let key = 'draft:' + app,
    p = {
      id: key,
      shelf: 1,
      name: 'Autosave · ' + (projectName || tool[1]),
      time: Date.now(),
      app,
      state: clone(state),
      thumb: thumb(),
      auto: true,
    }
  memo[app] = p
  storage('put', p, key).catch(() => warn('Storage full. Save a downloaded copy.'))
}
async function resume(id, s, name) {
  keep()
  let token = ++sessionID
  loading = true
  let hand = s !== undefined,
    defaultId = !id || id === 'projects' ? 'forge' : id
  let p = hand ? null : memo[defaultId] || (await storage('get', 'draft:' + defaultId).catch(() => null))
  if (token !== sessionID) return
  let payload = clone(s ?? p?.state ?? {})
  loading = false
  past = []
  future = []
  lastState = ''
  if (defaultId !== 'incoming')
    localStorage.studioRecent = JSON.stringify(
      [defaultId, ...JSON.parse(localStorage.studioRecent || '[]').filter((x) => x !== defaultId)].slice(0, 5),
    )
  return launch(id, payload, name || '')
}
function historyStep(dir) {
  let from = dir ? future : past,
    to = dir ? past : future
  if (!from.length) {
    warn(dir ? 'No changes to redo' : 'No earlier edit')
    return
  }
  to.push(lastState)
  lastState = from.pop()
  let y = window.scrollY,
    scroll = side.scrollTop
  launch(app, JSON.parse(lastState), projectName)
  side.scrollTop = scroll
  window.scrollTo(0, y)
}
async function place(data) {
  let old = memo.room || (await storage('get', 'draft:room')),
    s = clone(old?.state || { items: [] })
  let a = data.items[0]
  a.y = Math.max(0, ...s.items.filter((v) => v.x < a.w && v.type !== 'Window').map((v) => v.y + v.d))
  if (s.rd && a.y + a.d > s.rd) a.y = 0
  s.items.push(a)
  s.active = s.items.length - 1
  s.view = 'plan'
  navigate('room', s)
}
function instructions() {
  let d = modal(tool[1] + ' · Quick guide')
  let tutorial = {
    room: 'Set the interior dimensions, then drag items on the plan. Choose an arrangement goal to compare or walk through it.',
    forge:
      'Pick a design and measure the real part. Double-click a flat face to place a feature. Print a fit coupon before making the full part.',
    figure: 'Choose a pose, then compare the costume in each view.',
    assistant:
      'Describe the drawer and quantities. Check extracted dimensions and replace example footprints with real measurements before exporting.',
    cabinet: 'Enter one bay and the number of repeats. Check the pin and door templates against your hardware.',
    measure:
      'Choose a calculation. Enter fractions like 2 1/8. For uneven cuts, add completed lengths to the equal cuts calculator.',
  }
  el('p', esc(tutorial[app] || tool[3]), '', d)
  for (let [i, item] of [...new Set([...side.querySelectorAll('h3')].map((e) => e.textContent))]
    .slice(0, 5)
    .entries())
    button(d, i + 1 + ' · ' + esc(item), () => {
      dlg.close()
      ;[...side.querySelectorAll('h3')].find((h) => h.textContent === item)?.scrollIntoView({ block: 'center' })
    })
  el(
    'p',
    'Changes are saved on this device. Use Save for a named backup. Ctrl or ⌘ with Z undoes an edit, Shift Z redoes it and S saves. Press ? for this guide.',
    '',
    d,
  )
  button(d, 'Use my units, printer and material as defaults', () => {
    let p = prefs()
    for (let k of ['unit', 'printer', 'bx', 'by', 'bz', 'density', 'kg', 'compX', 'compY', 'compZ', 'material'])
      if (state[k] != null) p[k] = state[k]
    localStorage.shelfPrefs = JSON.stringify(p)
    warn('Defaults saved')
  })
  button(d, 'Light / dark', toggleTheme)
}
function toggleTheme() {
  localStorage.shelfDark = document.documentElement.classList.toggle('dark') ? '1' : '0'
}
function shell() {
  document.documentElement.classList.toggle('dark', localStorage.shelfDark === '1')
  let bar = el('div', '', 'row toolkit')
  $('.title').after(bar)
  button(bar, '↶ Undo', () => historyStep(false))
  button(bar, '↷ Redo', () => historyStep(true))
  button(bar, 'Guide & defaults', instructions)
  button(bar, '◐', toggleTheme).setAttribute('aria-label', 'Change theme')
  button(bar, 'Pin preview', () => document.body.classList.toggle('pin'), 'mobile')
  window.addEventListener('pagehide', keep)
  window.addEventListener('keydown', (e) => {
    if (dlg.open) return
    let field = e.target.closest('input,select,textarea')
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      save()
    }
    if (!field && (e.metaKey || e.ctrlKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
      e.preventDefault()
      historyStep(e.shiftKey || e.key === 'y')
    }
    if (!field && e.key === '?') instructions()
    if (e.key === 'Escape') document.querySelector('.expanded')?.classList.remove('expanded')
  })
}
function localSuggestions() {
  if (!['doctor', 'assistant', 'floor'].includes(app)) return
  section('Optional AI review')
  if (!location.pathname.startsWith('/api/workshop/')) {
    hint(
      'The Windows companion can use a local Ollama model for a second opinion. Open it on the PC running Formcast AI v3. Save a project file to carry your work across.',
    )
    act('Open local edition ↗', () =>
      window.open('http://127.0.0.1:8198/api/workshop/index.html#' + app, '_blank', 'noopener,noreferrer'),
    )
    return
  }
  txt('ollama', 'Installed local Ollama model', 'gemma3:4b')
  hint(
    'Use a local model with vision for images. Review suggested measurements and symptoms before using them.',
  )
  act('Analyze with local model', async (b) => {
    let s = state,
      t = app,
      payload = { task: t, model: s.ollama, brief: s.brief }
    if (t !== 'assistant') {
      check(s.image, 'Add an image.')
      let img = await imageLoad(s.image),
        r = Math.min(1, 1100 / Math.max(img.width, img.height)),
        c = canvas(img.width * r, img.height * r)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      payload.image = c.toDataURL('image/jpeg', 0.9).split(',')[1]
    }
    b.disabled = true
    b.textContent = 'Analyzing…'
    try {
      let res = await fetch('/api/formcast/api/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Studio-Request': '1' },
        body: JSON.stringify(payload),
      })
      check(res.ok, 'Check Ollama and the local model name.')
      let v = await res.json()
      if (s !== state) return
      let result = {}
      if (t === 'assistant') {
        check(
          [v.w, v.d, v.h].every((x) => Number.isFinite(x) && x >= 8 && x <= 5000) &&
            Array.isArray(v.tools) &&
            v.tools.length &&
            v.tools.every(
              (a) =>
                Array.isArray(a) &&
                a.length === 4 &&
                /^[\w -]{1,34}$/.test(a[0]) &&
                a.slice(1).every((n) => n > 0 && n < 5000),
            ),
          'The proposed dimensions are incomplete. Enter measured sizes below.',
        )
        result = { w: v.w, d: v.d, h: v.h, slots: v.tools.map((row) => row.join(',')).join('\n') }
      } else if (t === 'doctor') {
        check(
          ['string', 'lift', 'shift', 'gap', 'foot', 'support'].includes(v.symptom),
          'No clear symptom was identified.',
        )
        result.symptom = v.symptom
      } else {
        check(
          v.points?.length >= 3 &&
            v.points.length < 100 &&
            v.points.every((a) => a.length === 2 && a.every((x) => Number.isFinite(x) && x >= 0 && x <= 1)),
          'No usable boundary. Try tracing manually.',
        )
        result.points = v.points
      }
      let d = modal('Review local suggestion')
      el('p', esc(String(v.evidence || 'Verify each tool dimension before printing.').slice(0, 450)), '', d)
      if (result.points) {
        let c = el(
          'div',
          svg(
            1000,
            (1000 * s.d) / s.w,
            '<image href="' +
              esc(s.image) +
              '" width="1000" height="' +
              (1000 * s.d) / s.w +
              '"/><polygon fill="#e4905522" stroke="#d85e2a" stroke-width="6" points="' +
              result.points.map(([x, y]) => [x * 1000, (y * 1000 * s.d) / s.w]).join(' ') +
              '"/>',
          ),
          '',
          d,
        )
        c.firstChild.style.cssText = 'width:100%;height:auto'
      } else if (result.slots)
        el('p', esc([v.w, v.d, v.h].join(' × ') + ' mm · ' + result.slots.split('\n').join(' / ')), '', d)
      else el('p', esc(result.symptom), '', d)
      button(
        d,
        'Apply and review',
        () => {
          Object.assign(s, result)
          dlg.close()
          controls()
          update()
        },
        'primary',
      )
    } finally {
      b.disabled = false
      b.textContent = 'Analyze with local model'
    }
  })
}

const extras = {
  fastener: 'Bolt, nut & washer',
  bushing: 'Flanged bushing',
  insert: 'Insert boss',
  gridbin: 'Gridfinity · 42 mm bin',
  foot: 'Adjustable foot blank',
  grommet: 'Pass-through grommet',
  handle: 'Replacement pull handle',
  sand: 'Sanding block',
  pulley: 'Flanged pulley',
  rack: '20° gear rack',
  hinge: 'Hinge with pin',
  bearing: 'Bearing housing',
  calibrate: 'Calibration set',
  pi: 'Pi mounting enclosure',
  sensor: 'Sensor housing',
}
function hardwareFields(s, k) {
  let a = {
    fastener: [0, 0, 6, 0, 8],
    bushing: [16, 0, 16, 2, 8],
    insert: [14, 0, 12, 2, 5],
    foot: [32, 0, 16, 4, 6],
    grommet: [24, 0, 11, 2, 16],
    handle: [128, 18, 34, 13, 4],
    sand: [130, 66, 34, 8, 0],
    pulley: [44, 0, 14, 3, 6],
    rack: [0, 0, 8, 6, 0],
    hinge: [25, 0, 52, 2.5, 4],
    bearing: [30, 0, 10, 3, 22],
  }[k]
  if (k === 'calibrate') {
    hint(
      'Measure the 20 mm cube with calipers. The plate has 3, 4, 5, 6, 8 and 10 mm bores. Enter cube sizes under Printer & fit on another part.',
    )
    return
  }
  if (k === 'gridbin') {
    count('cols', 'Cells X', 2, 1, 7)
    count('rows', 'Cells Y', 2, 1, 7)
    count('levels', '7 mm units', 5, 2, 30)
    dim('t', 'Wall', 1.6, 0.6, 4)
    ch('rim', 'Raised retaining rim', true)
    return
  }
  let [w, d, h, t, b] = a
  if (w) dim('w', d ? 'Width' : 'Outside Ø', w)
  if (d) dim('d', 'Depth', d)
  dim('h', k === 'fastener' ? 'Head & nut height' : 'Height', h)
  if (t) dim('t', k === 'insert' || k === 'foot' ? 'Solid floor' : 'Wall or flange', t)
  if (b) {
    dim('bore', k === 'fastener' ? 'Major Ø' : 'Bore Ø', b)
    dim('gap', 'Radial gap', 0.2, 0, 3)
  }
  if (k === 'fastener') {
    dim('hex', 'Across flats', 13)
    dim('pitch', 'Pitch', 1.25, 0.4, 6)
    dim('length', 'Thread length', 20, 3, 125)
  }
  if (k === 'sand') dim('rad', 'Edge radius', 4, 0)
  if (k === 'rack') {
    count('teeth', 'Teeth', 18, 4, 90)
    dim('module', 'Module', 2, 0.3, 9)
  }
  if (['bushing', 'grommet', 'bearing'].includes(k)) dim('lip', 'Lip extension', 3)
}
function operations(s) {
  section('Edit solid')
  init('ops', [])
  hint(
    'Double-click a flat face in 3D to place a boss, hole or rectangular sketch. Dimensions are in mm. The history applies to the main body before splitting.',
  )
  let r = row(side)
  function add(kind) {
    s.ops.push({ kind, depth: 8 })
    controls()
    update()
  }
  button(r, 'Mirror X', () => add('mirror'))
  button(r, 'Duplicate', () => add('copy'))
  act('Combine STL…', () =>
    picker('.stl', async (f) => {
      check(f.size < 35e6, 'Keep the second part under 35 MB.')
      let mesh = await dataURL(f)
      feature({ kind: 'join', at: [0, 0, 0], mesh }, -1)
    }),
  )
  s.ops.forEach((o, i) => {
    let r = row(side)
    button(r, i + 1 + '. ' + esc(o.kind) + (o.off ? ' · off' : ''), () => feature(clone(o), i))
    button(r, o.off ? 'On' : 'Off', () => {
      o.off = !o.off
      controls()
      update()
    })
    button(r, '×', () => {
      s.ops.splice(i, 1)
      controls()
      update()
    })
  })
}
function feature(o, i) {
  let d = modal('Feature · millimeters'),
    types = o.mesh
      ? { join: 'Union', subtract: 'Subtract' }
      : ['copy', 'mirror'].includes(o.kind)
        ? { [o.kind]: o.kind }
        : { hole: 'Round hole', boss: 'Extrude circle', pad: 'Extrude rectangle', pocket: 'Rectangular pocket' }
  let kind = selectIn(d, types, (v) => (o.kind = v))
  kind.value = o.kind
  let fields = []
  function val(n, fn, v, min = -10000) {
    let l = el('label', n, '', d),
      t = el('input', '', '', l)
    t.type = 'number'
    t.step = 'any'
    t.min = min
    t.max = 10000
    t.required = true
    t.value = +(+v).toFixed(3)
    fields.push(t)
    t.oninput = () => fn(+t.value)
  }
  if (o.at) for (let j of range(3)) val('XYZ'[j] + ' from minimum', (v) => (o.at[j] = v), o.at[j])
  if (!o.mesh && o.at) {
    val('Diameter / width', (v) => (o.dia = v), o.dia, 0.1)
    val('Rectangle length', (v) => (o.span = v), o.span, 0.1)
    val('Rectangle corner radius', (v) => (o.fillet = v), o.fillet || 0, 0)
    let s = selectIn(
      d,
      { free: 'Free placement', axis: 'Center first in-plane axis', center: 'Center both axes' },
      (v) => (o.lock = v),
    )
    s.value = o.lock || 'free'
  }
  if (o.depth)
    val(o.kind === 'copy' ? 'Separation' : 'Extrusion / cut depth', (v) => (o.depth = v), o.depth, 0.1)
  button(
    d,
    'Apply operation',
    () => {
      check(
        fields.every((t) => t.reportValidity()),
        'Check dimensions.',
      )
      if (i < 0) state.ops.push(o)
      else state.ops[i] = o
      dlg.close()
      controls()
      update()
    },
    'primary',
  )
}
function directEdit(c, cam, group) {
  c.ondblclick = (e) => {
    let r = c.getBoundingClientRect(),
      ray = new T.Raycaster()
    ray.setFromCamera(
      { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY - r.top) / r.height) * 2 },
      cam,
    )
    let hit = ray.intersectObjects(
      group.children.filter((o) => o.isMesh),
      false,
    )[0]
    if (!hit) return
    let n = hit.face.normal.toArray(),
      axis = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)))
    if (Math.abs(n[axis]) < 0.999) return warn('Select a flat face parallel to a coordinate plane.')
    feature(
      { kind: 'hole', axis, sign: Math.sign(n[axis]), at: hit.point.toArray(), dia: 6, span: 10, depth: 10 },
      -1,
    )
  }
}
function editDimensions(g) {
  let b = button(
    g,
    'Edit size',
    () => {
      let d = modal('Edit dimensions'),
        fn = []
      for (let k of ['w', 'd', 'h', 't', 'bore']) {
        let f = side.querySelector('[data-key=' + k + ']')
        if (!f) continue
        let l = el('label', esc(f.parentElement.textContent), '', d),
          t = f.cloneNode()
        t.value = f.value
        l.append(t)
        fn.push(() => {
          f.value = t.value
          f.oninput()
          return f.reportValidity()
        })
      }
      button(
        d,
        'Apply',
        () => {
          if (fn.every((f) => f())) dlg.close()
        },
        'primary',
      )
    },
    'chip',
  )
  b.style.cssText = 'top:12px;left:auto;right:12px;bottom:auto;pointer-events:auto'
}

const newApps = {
  clone: picturesPage,
  nest: picturesPage,
  puzzle: picturesPage,
  assistant: organize,
  jig: plates,
  mount: plates,
  panel: plates,
  cable: plates,
  gearbox: plates,
  filament: stock,
  doctor: doctor,
  floor: floorScan,
  fit: fitCheck,
  cut: cutSmart,
  style: styler,
  acoustic: acoustic,
}
function plates() {
  let s = state,
    k = app
  redraw = () => {
    section(tool[1])
    units()
    if (k === 'gearbox') {
      count('teeth', 'Driver teeth', 18, 12, 140)
      count('driven', 'Driven teeth', 36, 12, 140)
      dim('module', 'Module', 1.6, 0.3, 10)
      dim('bore', 'Shaft Ø', 5)
      dim('back', 'Backlash', 0.08, 0, 1)
      dim('gap', 'Radial gap', 0.15, 0, 2)
      dim('h', 'Face width', 9)
      num('rpm', 'Input RPM', 120, 0, 1e5)
      num('torque', 'Input N·m', 1, 0, 1e5)
      num('eff', 'Efficiency %', 90, 10, 100)
    } else if (k === 'cable') {
      count('n', 'Cable count', 5, 1, 36)
      dim('bore', 'Cable Ø', 6)
      dim('open', 'Mouth', 4)
      dim('gap', 'Radial gap', 0.3, 0)
      dim('t', 'Wall', 2)
      dim('h', 'Strip depth', 13)
      dim('ear', 'Tab width', 11)
      dim('screw', 'Screw Ø', 4)
    } else {
      let jig = k === 'jig',
        panel = k === 'panel'
      if (jig)
        opt('preset', 'Guide', {
          pins: 'Shelf pins',
          drill: 'Rectangular drill guide',
          align: 'Edge alignment fence',
        })
      dim('w', 'Width', jig ? 222 : panel ? 210 : 118)
      dim('d', 'Depth', jig ? 58 : panel ? 96 : 76)
      dim('h', 'Thickness', jig ? 9 : 4)
      dim('rad', 'Corner radius', 3, 0)
      if (panel) {
        hint(
          'One control per line in mm. Use X, Y, diameter for a round hole or X, Y, width, height for a rectangle. Coordinates from upper left.',
        )
        txt('cutouts', 'Control openings', '36,48,52\n92,48,12\n118,48,12\n165,48,42,28', 6)
        act('Add switch', () => {
          s.cutouts += '\n' + [Math.round(s.w / 2), Math.round(s.d * 0.2), 6].join(',')
          controls()
          update()
        })
      }
      if (jig) {
        init('fence', true)
        ch('fence', 'Add underside edge fence')
        if (s.fence) {
          dim('drop', 'Fence drop', 15)
          dim('t', 'Fence thickness', 4)
        }
      }
      if (s.preset !== 'align') {
        count('cols', 'Columns', jig ? 6 : 2, 1, 36)
        count('rows', 'Rows', jig ? 1 : 2, 1, 20)
        dim('bore', 'Guide Ø', jig ? 5 : 4.3)
        if (jig) {
          dim('pitch', 'X pitch', 32)
          dim('inset', 'From fence', 37)
          if (s.rows > 1) dim('rise', 'Row pitch', 12)
        } else {
          dim('mx', 'End inset', 9)
          dim('my', 'Side inset', 9)
        }
      }
    }
    printSettings()
  }
  paint = async (id) => {
    if (k === 'cable') {
      check(
        s.screw < Math.min(s.ear, s.h) && s.open < s.bore + 2 * s.gap,
        'Check the opening and tab dimensions.',
      )
      return createSolid(id)
    }
    if (k === 'gearbox') {
      let r = s.driven / s.teeth,
        A = (s.module * s.teeth) / 2,
        B = A * r,
        D = A + B
      return createSolid(id, {
        after: () => {
          stats({
            Ratio: fmt(r, 4) + ' ∶ 1',
            Output: fmt(s.rpm / r) + ' RPM',
            Torque: fmt((s.torque * r * s.eff) / 100) + ' N·m',
            Centers: dist(D),
          })
          let [v] = drawing(
            2 * D + 24,
            2 * Math.max(A, B) + 24,
            [
              [A + 12, A, s.teeth],
              [A + D + 12, B, s.driven],
            ]
              .map(
                ([x, R, n], i) =>
                  '<g transform="translate(' +
                  x +
                  ' ' +
                  (Math.max(A, B) + 12) +
                  ')"><g id="gear' +
                  i +
                  '">' +
                  circle(0, 0, R, palette[i], '#426354') +
                  range(n)
                    .map(
                      (j) =>
                        '<g transform="rotate(' +
                        ((j + (i ? 0.5 : 0)) * 360) / n +
                        ')">' +
                        rect(
                          -s.module * 0.72,
                          -R - s.module,
                          s.module * 1.44,
                          2 * s.module,
                          palette[i],
                          'none',
                        ) +
                        '</g>',
                    )
                    .join('') +
                  circle(0, 0, s.bore / 2) +
                  line(0, 0, R * 0.8, 0, '#40654e', s.module) +
                  '</g></g>',
              )
              .join(''),
          )
          let q = el('input', '', '', box('Turn driver · pitch diagram'))
          q.type = 'range'
          q.max = 360
          q.value = 0
          q.oninput = () =>
            [1, -1 / r].forEach((z, i) =>
              v.querySelector('#gear' + i).setAttribute('transform', 'rotate(' + q.value * z + ')'),
            )
        },
      })
    }
    let holes =
      s.preset === 'align'
        ? []
        : range(s.rows).flatMap((j) =>
            range(s.cols).map((i) =>
              k === 'jig'
                ? [s.w / 2 + (i - (s.cols - 1) / 2) * s.pitch, s.d - s.inset - j * (s.rise || 0), s.bore]
                : [
                    s.cols === 1 ? s.w / 2 : s.mx + (i * (s.w - 2 * s.mx)) / (s.cols - 1),
                    s.rows === 1 ? s.d / 2 : s.my + (j * (s.d - 2 * s.my)) / (s.rows - 1),
                    s.bore,
                  ],
            ),
          )
    if (k === 'panel')
      for (let line of s.cutouts.trim().split('\n').filter(Boolean)) {
        let p = line.split(',').map(parseNum)
        check([3, 4].includes(p.length) && p.every((v) => v > 0), 'Check the control rows.')
        holes.push(p)
      }
    check(holes.length <= 400, 'Limit 400 openings.')
    for (let [i, [x, y, a, b]] of holes.entries())
      for (let [u, v, c, d] of holes.slice(0, i)) {
        check(
          b || d
            ? Math.abs(x - u) > (a + c) / 2 || Math.abs(y - v) > ((b || a) + (d || c)) / 2
            : Math.hypot(x - u, y - v) > (a + c) / 2,
          'Two controls or holes overlap. Adjust their spacing.',
        )
      }
    await createSolid(id, {
      holes,
      after: () => {
        let [v] = drawing(
          s.w,
          s.d,
          rect(0, 0, s.w, s.d, '#fff', '#305443', s.rad) +
            holes
              .map(
                ([x, y, a, b]) =>
                  (b ? rect(x - a / 2, y - b / 2, a, b) : circle(x, y, a / 2)) +
                  line(x - 2, y, x + 2, y, '#304c46', 0.14) +
                  line(x, y - 2, x, y + 2, '#304c46', 0.14),
              )
              .join(''),
          true,
        )
        if (k === 'panel') {
          note('Tap the drawing to place a 6 mm pilot hole. Adjust its size in the control list.')
          v.onclick = (e) => {
            s.cutouts +=
              '\n' +
              pt(e, v)
                .map((n) => n.toFixed(2))
                .join(',') +
              ',6'
            controls()
            update()
          }
        }
        table(
          'Hole centers',
          ['#', 'X', 'Y', 'Opening'],
          holes.map(([x, y, a, b], i) => [i + 1, dist(x), dist(y), dist(a) + (b ? ' × ' + dist(b) : '')]),
        )
      },
    })
  }
}
const defaultBrief =
  'My drawer is 24 inches wide, 18 inches deep and 3 inches tall. Organize six screwdrivers, two pairs of pliers and a multimeter on my Neptune 4 Plus.'
function parseDrawer(q) {
  let words = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' '),
    a = q
      .toLowerCase()
      .replace(/\b(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g, (m) =>
        Math.max(1, words.indexOf(m)),
      )
      .replace(/(\d+)\s+(\d+)\/(\d+)/g, (_, x, y, z) => String(+x + y / z))
  let u = /(inches|inch|\bin\b|"|″)/.test(a) ? 25.4 : /\bcm\b/.test(a) ? 10 : 1,
    convert = (x, b) => +x * (b ? (/^in|["″]/.test(b) ? 25.4 : b === 'cm' ? 10 : 1) : u)
  let bundle = a.match(/([\d.]+)\s*[x×]\s*([\d.]+)\s*[x×]\s*([\d.]+)/)
  let dims = [
    /([\d.]+)\s*(inches|inch|in|mm|cm|"|″)?\s*(wide|width)/,
    /([\d.]+)\s*(inches|inch|in|mm|cm|"|″)?\s*(deep|depth|long)/,
    /([\d.]+)\s*(inches|inch|in|mm|cm|"|″)?\s*(high|height|tall)/,
  ].map((r, i) => {
    let m = a.match(r)
    return m ? convert(m[1], m[2]) : bundle ? convert(bundle[i + 1]) : 0
  })
  check(
    dims.every((v) => v >= 8 && v <= 5000),
    'Include width, depth and height, e.g. 24 × 18 × 3 inches.',
  )
  let slots = []
  for (let [name, pattern, w, d] of [
    ['Screwdriver', 'screwdrivers?', 34, 225],
    ['Pliers', 'pliers', 65, 185],
    ['Multimeter', 'multimeters?', 92, 185],
    ['Wrench', 'wrenches|wrench', 32, 190],
    ['Scissors', 'scissors', 78, 195],
    ['Pen', 'pens?|pencils?', 18, 170],
    ['Socket', 'sockets?', 30, 30],
    ['Caliper', 'calipers?', 85, 255],
    ['Bit', 'bits?', 14, 35],
    ['Cable', 'cables?', 80, 85],
    ['Knife', 'knives|knife', 35, 180],
  ]) {
    let m = a.match(new RegExp('(?:([0-9]+)\\s+(?:pairs? of )?)?\\b(?:' + pattern + ')\\b'))
    if (m) slots.push([name, +(m[1] || 1), w, d].join(','))
  }
  check(slots.length, 'Specify tools such as screwdrivers or pliers, or enter custom rows below.')
  return {
    w: dims[0],
    d: dims[1],
    h: dims[2],
    unit: u === 25.4 ? 'in' : u === 10 ? 'cm' : 'mm',
    slots: slots.join('\n'),
    printer: /neptune/.test(a) ? 'nep' : prefs().printer || 'nep',
  }
}
function organize() {
  let s = state
  if (!s.slots) Object.assign(s, parseDrawer(defaultBrief))
  redraw = () => {
    section('Drawer assistant')
    txt('brief', 'What would you like to organize?', defaultBrief, 6)
    act(
      'Read my description',
      () => {
        Object.assign(s, parseDrawer(s.brief))
        controls()
        update(true)
      },
      'primary',
    )
    hint(
      'Understands drawer dimensions and common tools. Review the example tool sizes below. Replace them with the widest and longest measurements including handles.',
    )
    units()
    dim('w', 'Inside width', 609.6)
    dim('d', 'Inside depth', 457.2)
    dim('h', 'Inside height', 76.2)
    dim('t', 'Wall', 2)
    dim('margin', 'Tool clearance', 2)
    dim('border', 'Drawer inset', 4)
    dim('cap', 'Tray height', 35)
    txt('slots', 'Name, count, width mm, length mm', s.slots, 6)
    printSettings()
  }
  paint = (id) => {
    let kit = [],
      gap = 2,
      H = Math.min(s.cap, s.h - 3, s.bz - 2),
      W = s.w - 2 * s.border,
      D = s.d - 2 * s.border
    check(H > s.t, 'Check tray height and wall thickness.')
    for (let row of s.slots.trim().split('\n')) {
      let [name, q, w, d] = row.split(',').map((t) => t.trim())
      check(
        /^[\w -]{1,34}$/.test(name) && +w > 0 && +d > 0 && Number.isInteger(+q) && q >= 1 && q <= 60,
        'Use name, count, width mm, length mm in each row.',
      )
      let a = +w + 2 * s.margin + s.t,
        b = +d + 2 * s.margin + s.t,
        max = Math.floor((Math.min(W, s.bx - 6) - s.t) / a)
      if (max < 1 || b + s.t > Math.min(D, s.by - 6)) {
        ;[a, b] = [b, a]
        max = Math.floor((Math.min(W, s.bx - 6) - s.t) / a)
      }
      check(
        max > 0 && b + s.t <= Math.min(D, s.by - 6),
        name + ' exceeds the drawer or print bed. Check the measured footprint.',
      )
      while (q > 0) {
        let cols = Math.min(max, +q)
        kit.push({ name: name + ' ' + (kit.length + 1), w: a * cols + s.t, d: b + s.t, h: H, cols, rows: 1 })
        q -= cols
        check(kit.length <= 48, 'Limit 48 modules.')
      }
    }
    kit.sort((a, b) => b.d - a.d)
    let placed = []
    for (let o of kit) {
      let spots = placed.flatMap((p) => [
        [p.x + p.w + gap, p.y],
        [p.x, p.y + p.d + gap],
        [0, p.y + p.d + gap],
        [p.x + p.w + gap, 0],
      ])
      spots.push([0, 0])
      let choices = [o, { ...o, w: o.d, d: o.w, rows: o.cols, cols: 1 }]
        .flatMap((q) => spots.map(([x, y]) => ({ ...q, x, y })))
        .filter(
          (b) =>
            b.w + b.x <= W &&
            b.d + b.y <= D &&
            b.w <= s.bx - 6 &&
            b.d <= s.by - 6 &&
            placed.every(
              (p) =>
                p.x >= b.x + b.w + gap ||
                b.x >= p.x + p.w + gap ||
                p.y >= b.y + b.d + gap ||
                b.y >= p.y + p.d + gap,
            ),
        )
      let best = choices.sort((a, b) => a.y + a.d - b.y - b.d || a.x - b.x)[0]
      check(best, 'No collision-free arrangement found. Reduce clearances or change row grouping.')
      placed.push(best)
    }
    return createSolid(id, {
      kit: placed,
      after: () => {
        let [v] = drawing(
          s.w,
          s.d,
          rect(0, 0, s.w, s.d, '#faf7ee') +
            placed
              .map(
                ({ x, y, w, d, cols, rows, name }, i) =>
                  '<g transform="translate(' +
                  (x + s.border) +
                  ' ' +
                  (y + s.border) +
                  ')">' +
                  rect(0, 0, w, d, palette[i % 6]) +
                  range(cols - 1)
                    .map((k) => line(((k + 1) * w) / cols, 0, ((k + 1) * w) / cols, d))
                    .join('') +
                  range(rows - 1)
                    .map((k) => line(0, ((k + 1) * d) / rows, w, ((k + 1) * d) / rows))
                    .join('') +
                  label(w / 2, d / 2, name, Math.min(11, (w * 1.6) / name.length)) +
                  '</g>',
              )
              .join(''),
        )
        table(
          'Print one of each',
          ['Module', 'Compartments', 'Width', 'Depth', 'Height'],
          placed.map((o) => [o.name, o.cols * o.rows, dist(o.w), dist(o.d), dist(o.h)]),
        )
        note(
          'Spacing reserves 3 mm per print bed edge. The quote covers the full kit. Verify actual tool height against drawer clearance.',
        )
      },
    })
  }
}

function stock() {
  let s = state
  init('spools', [])
  init('log', [])
  redraw = () => {
    section('Spool inventory')
    txt('spool', 'Material, color and brand', 'PLA · Pine')
    num('gross', 'Total weight · g', 1195, 0)
    num('tare', 'Empty spool · g', 195, 0)
    num('rate', 'USD / kg', 22, 0)
    act(
      'Add weighed spool',
      () => {
        check(s.gross > s.tare, 'Check spool tare.')
        s.spools.push({ name: s.spool, grams: s.gross - s.tare, rate: s.rate })
        s.selected = String(s.spools.length - 1)
        controls()
        update()
      },
      'primary',
    )
    if (s.spools.length) {
      section('Print log')
      opt(
        'selected',
        'Active spool',
        s.spools.map((o, i) => i + 1 + ' · ' + o.name),
        '0',
      )
      txt('print', 'Job name', 'Organizer')
      num('grams', 'Used / planned · g', 125, 0.01)
      act('Log usage', () => {
        let a = s.spools[+s.selected]
        check(s.grams <= a.grams, 'Insufficient filament. Choose another spool.')
        a.grams -= s.grams
        s.log.unshift([
          new Date().toLocaleDateString(),
          a.name,
          s.print,
          s.grams,
          '$' + fmt((s.grams * a.rate) / 1000),
        ])
        update()
      })
      act('Quote this print →', () =>
        navigate('cost', { grams: s.grams, qty: 1, kg: s.spools[+s.selected].rate }),
      )
    }
  }
  paint = () => {
    let t = s.spools
    stats({
      Spools: t.length,
      Remaining: fmt(sum(t.map((o) => o.grams))) + ' g',
      'Stock value': '$' + fmt(sum(t.map((o) => (o.rate * o.grams) / 1000))),
    })
    if (!t.length) {
      drawing(
        500,
        280,
        circle(250, 140, 116, '#cfdfd2') +
          circle(250, 140, 92, '#549379') +
          circle(250, 140, 47, '#fffef8') +
          label(250, 144, '0 g', 19),
      )
      note('Weigh the loaded spool and subtract the marked or measured empty weight. Add it to start tracking.')
      return
    }
    bars(t.map((o) => [o.name, o.grams, fmt(o.grams) + ' g']))
    let left = t[+s.selected].grams - s.grams
    if (left < 0) error('Short by ' + fmt(-left) + ' g.')
    else note(fmt(left) + ' g left after this job.')
    table(
      'Inventory',
      ['Spool', 'Remaining g', 'USD/kg'],
      t.map((o) => [o.name, fmt(o.grams), o.rate]),
    )
    if (s.log.length) table('Usage', ['Date', 'Spool', 'Job', 'Grams', 'Cost'], s.log)
  }
}
function doctor() {
  let s = state,
    advice = {
      string: [
        'Wisps between features',
        'Check whether the filament has absorbed moisture. Run a two-tower retraction test.',
        'Compare travel moves and tune retraction in small steps.',
      ],
      lift: [
        'Corners lifting',
        'Clean the build plate using its manufacturer’s procedure. Inspect the first layer.',
        'Check drafts, bed temperature and a wider brim.',
      ],
      shift: [
        'Layer offset',
        'With the machine stopped, check for obstructed travel and loose pulleys.',
        'Inspect for nozzle collisions and repeat with lower acceleration.',
      ],
      gap: [
        'Gaps or weak layers',
        'Check spool drag and extrusion consistency. Compare actual line width to your slicer setting.',
        'Test flow with a single-wall coupon.',
      ],
      foot: [
        'Flared first layer',
        'Compare the bottom and mid-wall widths with calipers.',
        'Check first layer compression and elephant-foot compensation.',
      ],
      support: [
        'Rough underside',
        'Review unsupported islands in the sliced preview.',
        'Try a different orientation, denser interface or a smaller support gap.',
      ],
    }
  redraw = () => {
    section('Failure review')
    file('image', 'Close-up on a plain background')
    opt('symptom', 'Visible symptom', Object.fromEntries(Object.entries(advice).map(([k, v]) => [k, v[0]])))
    opt('mat', 'Filament', { PLA: 'PLA', PETG: 'PETG', ABS: 'ABS', TPU: 'TPU' })
    dim('nozzle', 'Nozzle', 0.4)
    dim('layer', 'Layer height', 0.2)
    num('speed', 'Speed · mm/s', 90, 1)
    num('limit', 'Flow limit · mm³/s', 12, 0.1)
    num('contrast', 'Edge threshold', 45, 5, 220)
    ch('edges', 'Highlight fine edges', true)
  }
  paint = async (id) => {
    let flow = s.nozzle * 1.1 * s.layer * s.speed
    if (s.image) {
      let im = await imageLoad(s.image),
        r = Math.min(1, 1152 / Math.max(im.width, im.height)),
        c = canvas(im.width * r, im.height * r),
        g = c.getContext('2d')
      if (id !== revision) return
      g.drawImage(im, 0, 0, c.width, c.height)
      let data = g.getImageData(0, 0, c.width, c.height),
        p = data.data,
        v = new Float32Array(p.length / 4)
      for (let i = 0; i < v.length; i++) v[i] = (p[4 * i] + p[i * 4 + 1] * 2 + p[4 * i + 2]) / 4
      let marked = 0
      for (let i = c.width; i < v.length - c.width; i++)
        if (Math.abs(v[i - 1] - v[i + 1]) + Math.abs(v[i - c.width] - v[i + c.width]) > s.contrast) {
          marked++
          if (s.edges) p.set([255, 112, 35], 4 * i)
        }
      g.putImageData(data, 0, 0)
      let b = box('Inspection · ' + fmt((marked / v.length) * 100, 1) + '% edge pixels')
      c.className = 'imageView'
      b.append(c)
      note(
        'Orange highlights contrast, including normal layer lines. Select the visible symptom to get a troubleshooting sequence.',
      )
    }
    let [n, ...steps] = advice[s.symptom]
    stats({
      'Approx. flow': fmt(flow) + ' mm³/s',
      'Layer / nozzle': fmt((100 * s.layer) / s.nozzle) + '%',
      Material: s.mat,
    })
    if (flow > s.limit)
      error(
        'Flow exceeds the entered limit. Try ' +
          fmt(s.limit / (s.nozzle * 1.1 * s.layer), 1) +
          ' mm/s or slower.',
      )
    if (s.layer > s.nozzle * 0.8) error('Check whether your layer height is too large for this nozzle.')
    let b = box(n)
    steps.forEach((v, i) => el('p', i + 1 + '. ' + v, '', b))
    button(b, 'Make a calibration set →', () => navigate('forge', { shape: 'calibrate' }))
    note(
      'Use one change per test. Guidance is based on your symptom and entered settings. The photo is for visual inspection.',
    )
  }
}
function fitCheck() {
  let s = state
  redraw = () => {
    section('Object')
    units('in')
    dim('w', 'Width', 838.2)
    dim('d', 'Depth', 355.6)
    dim('h', 'Height', 1714.5)
    dim('gap', 'Clearance per side', 12.7, 0)
    section('Route')
    dim('door', 'Door width', 762)
    dim('head', 'Door height', 2010)
    dim('hall', 'Hall width', 970)
    dim('ceiling', 'Ceiling', 2440)
    ch('turn', '90° turn', true)
    if (s.turn) dim('landing', 'Square landing', 1200)
    ch('stairs', 'Straight stairs')
    if (s.stairs) {
      dim('sw', 'Stair width', 935)
      dim('sh', 'Vertical headroom', 2120)
      num('slope', 'Slope °', 35, 0, 65)
    }
  }
  paint = () => {
    let m = [s.w, s.d, s.h],
      W = Math.min(s.door, s.hall, s.stairs ? s.sw : 1e6),
      H = Math.min(s.head, s.ceiling, s.stairs ? s.sh * Math.cos((s.slope * Math.PI) / 180) : 1e6),
      A = []
    for (let i of range(3))
      for (let j of range(3))
        if (i !== j) {
          let w = m[i],
            h = m[j],
            l = m[3 - i - j],
            gap = Math.min(W - w, H - h, s.turn ? s.landing - Math.hypot(w, l) : 1e6) / 2 - s.gap
          A.push([w, h, l, gap])
        }
    A.sort((a, b) => b[3] - a[3])
    let [w, h, l, z] = A[0],
      q = Math.max(W, w) + 200,
      r = Math.max(H, h) + 200
    drawing(
      q,
      r,
      rect((q - W) / 2, r - H - 50, W, H, '#fbf8ef') +
        rect((q - w) / 2, r - h - 50, w, h, z >= 0 ? '#9fbca7' : '#e6ac97') +
        label(q / 2, r - h / 2, dist(w) + ' × ' + dist(h), 35),
    )
    stats({
      'Best case': z >= 0 ? 'Clears checks' : 'Review route',
      'Spare per side': dist(z),
      'Travel length': dist(l),
    })
    table(
      'Axis-aligned orientations',
      ['Across', 'Up', 'Along', 'Spare / side'],
      A.map((a) => a.map((v) => dist(v))),
    )
    note(
      'The turn test requires room for the full diagonal on a square landing. Stairs assume a carry parallel to the slope. Test tilt transitions, door hardware, railings and hand clearance separately.',
    )
  }
}
function acoustic() {
  let s = state
  redraw = () => {
    section('Room')
    units('in')
    dim('w', 'Width', 3454.4)
    dim('d', 'Length', 3352.8)
    dim('h', 'Height', 2743.2)
    dim('sep', 'Speaker spacing', 1800)
    dim('front', 'From front wall', 375)
    dim('seat', 'Listener from front', 1950)
    num('c', 'Sound speed m/s', 343, 300, 385)
    count('modes', 'Modes per axis', 4, 1, 10)
  }
  paint = () => {
    let { w, d, h, front: f, seat: y, sep: t } = s
    check(t < w && y < d && y > f, 'Fit the speakers and the listener inside the room.')
    let x = w / 2,
      a = x - t / 2,
      b = x + t / 2,
      Y = f + ((y - f) * a) / (a + x),
      L = Math.hypot(y - f, t / 2)
    drawing(
      w,
      d,
      rect(0, 0, w, d, '#f6efe1') +
        [a, b]
          .map(
            (u, i) =>
              line(u, f, x, y, '#306c55', 8) +
              circle(u, f, w * 0.028, '#347d64') +
              line(u, f, i ? w : 0, Y, '#cb8646', 6) +
              line(i ? w : 0, Y, x, y, '#cb8646', 6),
          )
          .join('') +
        circle(x, y, w * 0.036, '#df9458') +
        label(x, y + w * 0.1, 'Listening position', w / 30),
    )
    stats({
      'Speaker distance': dist(L),
      'Toe-in per side': fmt((Math.atan2(t / 2, y - f) * 180) / Math.PI, 1) + '°',
      'Side reflection from front': dist(Y),
    })
    table(
      'Axial resonances · Hz',
      ['Order', 'Width', 'Length', 'Height'],
      range(s.modes).map((i) => [i + 1, ...[w, d, h].map((x) => fmt(((i + 1) * s.c * 500) / x))]),
    )
    note(
      'Ideal rectangular room with centered seating. Orange paths show first side-wall reflections. Verify treatment with listening measurements.',
    )
  }
}
function styler() {
  let s = state
  redraw = () => {
    section('Shelf composition')
    units('in')
    dim('w', 'Clear width', 762)
    dim('h', 'Clear height', 380)
    dim('d', 'Depth', 300)
    count('rows', 'Openings', 3, 1, 8)
    color('paint', 'Shelf color', '#305444')
    dim('book', 'Book thickness', 26)
    dim('bh', 'Book height', 223)
    dim('bd', 'Book depth', 155)
    dim('figure', 'Figure height', 180)
    txt('shelves', 'Per shelf from bottom · books, figures, frames', '12,2,1\n18,0,1\n8,3,0', 5)
    file('art', 'Artwork for frames')
    hint('Check space for figure bases before ordering. Each frame reserves 160 mm.')
  }
  paint = () => {
    let { w, h, d, paint } = s,
      items = [boxItem('Back', 0, d, 0, w, 12, (h + 20) * s.rows, paint)],
      data = [],
      list = s.shelves.split('\n')
    for (let j = 0; j <= s.rows; j++) {
      let z = j * (h + 20)
      items.push(boxItem('Shelf', 0, 0, z, w, d, 20, paint))
      if (j === s.rows) break
      z += 20
      let [B, F, P] = (list[j] || '0,0,0').split(',').map(Number)
      check(
        [B, F, P].every((n) => Number.isInteger(n) && n >= 0 && n < 121),
        'Use three whole counts per shelf.',
      )
      let space = w - B * s.book - F * 104 - P * 160,
        x = Math.max(0, space / 2)
      if (space < 0 || (B && (s.bh > h || s.bd > d)) || (F && (s.figure > h || d < 100)) || (P && h < 205))
        error('Shelf ' + (j + 1) + ' needs more room.')
      for (let i of range(B)) {
        items.push(
          boxItem('Book', x, 18, z, s.book - 1, s.bd, s.bh * (1 - 0.02 * (i % 4)), palette[(i + j) % 6]),
        )
        x += s.book
      }
      for (let i of range(F)) {
        let H = s.figure
        for (let [a, b, c, l] of [
          [96, 0, 0.05, '#344943'],
          [45, 0.05, 0.42, '#506c72'],
          [68, 0.47, 0.33, palette[i % 6]],
          [45, 0.8, 0.2, '#e5bb8b'],
        ])
          items.push(boxItem('Display figure', x + 52 - a / 2, 60 - a / 2, z + H * b, a, a, H * c, l))
        x += 104
      }
      for (let i of range(P)) {
        items.push(
          boxItem('Frame', x + 5, 35, z, 150, 12, 205, '#c79755'),
          boxItem('Artwork', x + 14, 31, z + 10, 132, 4, 185, '#fff8eb', s.art),
        )
        x += 160
      }
      data.push([j + 1, B, F, P, dist(space)])
    }
    let [g, a] = panel()
    viewport(g, a, items)
    table('Shelf plan', ['Shelf', 'Books', 'Figures', 'Frames', 'Unused'], data)
    button(a, 'CabinetCraft →', () =>
      navigate('cabinet', { w: w + 38.1, d: s.d, h: (h + 19.05) * s.rows + 19.05, bays: 1, rows: s.rows - 1 }),
    )
  }
}

function cutSmart() {
  let s = state
  redraw = () => {
    section('Cut list')
    units('in')
    opt('job', 'Material', { boards: 'Boards', sheets: 'Sheet goods' })
    if (s.job === 'sheets') {
      txt('panels', 'Width, length, quantity', '33,14,4\n30,14,8\n32,66,4', 5)
      cutInputs()
      dim('altW', 'Alternate width', 1524)
      dim('altH', 'Alternate length', 1524)
      num('alt', 'Alternate price', 45, 0)
    } else {
      txt('boards', 'Length, quantity', '32,4\n21,6\n14,3', 5)
      dim('saw', 'Kerf', 3.175, 0)
      dim('stock', 'Short stock', 2438.4)
      num('rate', 'Short stock $', 12, 0)
      dim('long', 'Long stock', 3048)
      num('rate2', 'Long stock $', 14, 0)
      dim('trim', 'Trim per end', 5, 0)
    }
  }
  paint = () => {
    if (s.job === 'sheets') {
      let parts = entries(s.panels, 3).map(([a, b], i) => ['P' + (i + 1), a, b]),
        data = []
      for (let [w, h, p] of [
        [s.sw, s.sh, s.price],
        [s.altW, s.altH, s.alt],
      ]) {
        try {
          let n = nest(parts, true, w, h)
          data.push([w, h, n, p * n, p])
        } catch {}
      }
      check(data.length, 'These parts exceed both sheet choices.')
      data.sort((a, b) => a[3] - b[3])
      table(
        'Stock comparison',
        ['Width', 'Length', 'Sheets', 'Cost'],
        data.map(([w, h, n, c]) => [dist(w), dist(h), n, '$' + fmt(c)]),
      )
      let [w, h, , , p] = data[0]
      nest(parts, false, w, h, p)
      return
    }
    let list = entries(s.boards, 2)
        .flat()
        .sort((a, b) => b - a),
      N = list.length
    function option(stock) {
      let dp = [{ cost: 0 }],
        out = []
      for (let j = 1; j <= N; j++) {
        let need = 0
        for (let i = j - 1; i >= 0; i--) {
          need += list[i] + (i === j - 1 ? 0 : s.saw)
          if (!dp[i]) continue
          for (let [w, c] of stock)
            if (w - 2 * s.trim >= need - 1e-6 && (!dp[j] || dp[j].cost > dp[i].cost + c))
              dp[j] = {
                prev: i,
                w,
                c,
                cost: dp[i].cost + c,
                cuts: list.slice(i, j),
                free: w - 2 * s.trim - need,
              }
        }
      }
      if (!dp[N]) return
      for (let t = dp[N]; t.prev != null; t = dp[t.prev]) out.push(t)
      let bins = []
      for (let x of list) {
        let b = bins.filter((q) => q.free >= x + s.saw - 1e-6).sort((a, b) => a.free - b.free)[0]
        if (!b) {
          let [w, c] = stock.filter(([w]) => w - 2 * s.trim >= x - 1e-6).sort((a, b) => a[1] - b[1])[0]
          b = { w, c, free: w - 2 * s.trim, cuts: [] }
          bins.push(b)
        }
        b.free -= x + (b.cuts.length ? s.saw : 0)
        b.cuts.push(x)
      }
      return sum(bins.map((o) => o.c)) < dp[N].cost ? bins : out
    }
    let choices = [
        [s.stock, s.rate],
        [s.long, s.rate],
      ],
      plans = [option(choices), ...choices.map((v) => option([v]))].filter(Boolean),
      cost = (a) => sum(a.map((o) => o.c))
    check(plans.length, 'A cut exceeds all stock sizes including trim.')
    let best = plans.sort((a, b) => cost(a) - cost(b) || a.length - b.length)[0],
      scale = 810 / Math.max(s.stock, s.long)
    stats({
      Boards: best.length,
      Material: '$' + fmt(cost(best)),
      Yield: fmt((sum(list) * 100) / sum(best.map((o) => o.w))) + '%',
    })
    drawing(
      850,
      65 * best.length + 20,
      best
        .map((o, i) => {
          let y = 65 * i + 10,
            x = 20 + scale * s.trim
          return (
            rect(20, y, o.w * scale, 50, '#f0e4ce') +
            o.cuts
              .map((z, j) => {
                let w = z * scale,
                  r = rect(x, y, w, 50, palette[j % 6]) + label(x + w / 2, y + 28, dist(z), Math.min(15, w / 6))
                x += w + s.saw * scale
                return r
              })
              .join('')
          )
        })
        .join(''),
    )
    table(
      'Recommended stock',
      ['Buy', 'Cut sequence', 'Remainder', '$'],
      best.map((o) => [dist(o.w), o.cuts.map((x) => dist(x)).join(' · '), dist(o.free), fmt(o.c)]),
    )
    note(
      'Compares mixed and uniform stock using two packing strategies. Kerf is reserved between cuts. Allow for final separation from scrap.',
    )
  }
}
function floorScan() {
  let s = state,
    start
  init('points', [])
  redraw = () => {
    section('Plan source')
    units('in')
    file('image', 'Top-down plan or rectified floor photo', 'image/*', async (u) => {
      let i = await imageLoad(u)
      s.image = u
      s.d = (s.w * i.height) / i.width
      s.points = []
    })
    dim('w', 'Image width', 3454.4, 1, 1e5)
    dim('d', 'Image depth', 3352.8, 1, 1e5)
    opt('mode', 'Click mode', { trace: 'Trace perimeter', cal: 'Measure two points' })
    if (s.mode === 'cal') dim('ref', 'Known length', 914.4)
    hint(
      'Use a straight-down image or plan. Calibrate two points with a known length, then tap wall corners in order. A perspective photo requires rectification or manual measurements.',
    )
    act('Undo corner', () => {
      s.points.pop()
      start = null
      update()
    })
    act('Clear boundary', () => {
      s.points = []
      update()
    })
    act(
      'Open in Roomwright →',
      () => {
        let poly = outline(),
          p = poly.map((v) => v.slice()),
          x = Math.min(...p.map((v) => v[0])),
          y = Math.min(...p.map((v) => v[1])),
          rw = Math.max(...p.map((v) => v[0])) - x,
          rd = Math.max(...p.map((v) => v[1])) - y
        check(areaOf(p) > 100, 'Trace a valid outline.')
        navigate('room', {
          items: [],
          unit: s.unit,
          rw,
          rd,
          poly: p.map(([a, b]) => [(a - x) / rw, (b - y) / rd]),
          plan: s.image,
          underlay: [-x, -y, s.w, s.d],
        })
      },
      'primary',
    )
  }
  function outline() {
    return s.points.length
      ? s.points.map(([u, v]) => [u * s.w, v * s.d])
      : [
          [0, 0],
          [s.w, 0],
          [s.w, s.d],
          [0, s.d],
        ]
  }
  paint = () => {
    let a = outline(),
      q = Math.max(s.w, s.d) / 500,
      [v] = drawing(
        s.w,
        s.d,
        rect(0, 0, s.w, s.d, '#fff') +
          (s.image
            ? '<image href="' +
              esc(s.image) +
              '" width="' +
              s.w +
              '" height="' +
              s.d +
              '" preserveAspectRatio="none"/>'
            : '') +
          '<polygon points="' +
          a.join(' ') +
          '" fill="#528d6a33" stroke="#265743" stroke-width="' +
          q * 2 +
          '"/>' +
          a.map(([x, y], i) => circle(x, y, 5 * q, '#fbb766') + label(x, y + 18 * q, i + 1, 13 * q)).join('') +
          (start ? circle(...start, 6 * q, '#d46d35') : ''),
      )
    v.onclick = (e) => {
      let [x, y] = pt(e, v)
      if (s.mode === 'cal') {
        if (!start) start = [x, y]
        else {
          let scale = s.ref / Math.hypot(x - start[0], y - start[1])
          if (!isFinite(scale)) return
          s.w *= scale
          s.d *= scale
          start = null
          s.mode = 'trace'
          controls()
        }
      } else s.points.push([x / s.w, y / s.d])
      update(true)
    }
    stats({ Corners: a.length, Floor: fmt(areaOf(a) / 304.8 ** 2) + ' ft²' })
    table(
      'Boundary',
      ['From', 'To', 'Length'],
      a.map(([x, y], i) => [
        i + 1,
        ((i + 1) % a.length) + 1,
        dist(Math.hypot(x - a[(i + 1) % a.length][0], y - a[(i + 1) % a.length][1])),
      ]),
    )
  }
}
function areaOf(P) {
  return Math.abs(sum(P.map(([x, y], i) => x * P[(i + 1) % P.length][1] - y * P[(i + 1) % P.length][0]))) / 2
}
function outlineOf(s) {
  let W = s.rw,
    D = s.rd
  if (s.planShape === 'custom' && s.poly?.length > 2) return s.poly.map(([x, y]) => [x * W, y * D])
  if (s.planShape === 'ell') {
    let x = W - s.notch,
      y = D - s.notchD
    check(x > 0 && y > 0, 'Reduce the missing corner.')
    return [
      [0, 0],
      [W, 0],
      [W, y],
      [x, y],
      [x, D],
      [0, D],
    ]
  }
  return [
    [0, 0],
    [W, 0],
    [W, D],
    [0, D],
  ]
}
function within(o, P) {
  function inside(x, y) {
    let hit = false
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      let [a, b] = P[i],
        [c, d] = P[j]
      if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) hit = !hit
    }
    return hit
  }
  return [0.001, 0.5, 0.999].every((u) =>
    [0.001, 0.5, 0.999].every((v) => inside(o.x + u * o.w, o.y + v * o.d)),
  )
}
const obstacle = (o) => !['Window', 'Outlet'].includes(o.type)
function wallCross(o, s) {
  return (
    s.planShape === 'joined' &&
    o.x < s.divide + s.wallT / 2 &&
    o.x + o.w > s.divide - s.wallT / 2 &&
    (o.y < s.passage || o.y + o.d > s.passage + s.opening)
  )
}
function roomMore(s, current, sync, select) {
  section('Walls & openings')
  opt(
    'planShape',
    'Footprint',
    {
      rect: 'Rectangle',
      ell: 'L-shaped',
      joined: 'Two connected rooms',
      ...(s.poly ? { custom: 'Traced perimeter' } : {}),
    },
    s.poly ? 'custom' : 'rect',
  )
  if (s.planShape === 'ell') {
    dim('notch', 'Corner width', 950)
    dim('notchD', 'Corner depth', 840)
  }
  if (s.planShape === 'joined') {
    dim('divide', 'Divider from left', 1650)
    dim('passage', 'Opening from top', 1150, 0)
    dim('opening', 'Walk-through', 900)
  }
  dim('wallT', 'Wall thickness', 100)
  dim('aisle', 'Desired walkway', 700, 0)
  opt('sun', 'Top wall faces', { n: 'North', e: 'East', s: 'South', w: 'West' })
  num('hour', 'Local solar hour', 12, 6, 18)
  act('Calibrate or trace plan →', () => navigate('floor', { image: s.plan, w: s.rw, d: s.rd, unit: s.unit }))
  if (current()) {
    file('customMesh', 'Furniture mesh · fit to selected item', '.stl,.obj,.ply,.glb,.3mf')
    opt('align', 'Align selection', {
      left: 'Left wall',
      right: 'Right wall',
      top: 'Top wall',
      bottom: 'Bottom wall',
      center: 'Room center',
    })
    act('Apply alignment', () => {
      let a = s.align
      if (a === 'left' || a === 'right') s.x = a === 'left' ? 0 : s.rw - s.w
      else if (a === 'center') {
        s.x = (s.rw - s.w) / 2
        s.y = (s.rd - s.d) / 2
      } else s.y = a === 'top' ? 0 : s.rd - s.d
      sync()
      controls()
      update()
    })
  }
  section('Compare layouts')
  opt('goal', 'Arrangement goal', {
    open: 'Open center',
    storage: 'Preserve free wall length',
    reading: 'Reading nook',
    sun: 'Daylight near desk',
    sym: 'Balance left and right',
    tv: 'Entertainment seating',
  })
  act(
    'Suggest arrangement',
    () => {
      sync()
      let P = outlineOf(s),
        W = s.rw,
        D = s.rd,
        placed = s.items.filter((o) => !obstacle(o) || o.type === 'Door'),
        trial = clone(s.items),
        win = placed.find((o) => o.type === 'Window') || { x: W / 2, y: 0 },
        center = (o) => [o.x + o.w / 2, o.y + o.d / 2]
      for (let o of trial
        .filter((o) => obstacle(o) && o.type !== 'Door')
        .sort((a, b) => b.w * b.d - a.w * a.d)) {
        let best = Infinity,
          pick
        for (let x of range(21))
          for (let y of range(21)) {
            let q = { ...o, x: (x * (W - o.w)) / 20, y: (y * (D - o.d)) / 20 }
            if (!within(q, P) || wallCross(q, s) || placed.some((p) => obstacle(p) && intersects(p, q, 0)))
              continue
            let [u, v] = center(q),
              score = placed.filter((p) => obstacle(p) && intersects(p, q, s.aisle)).length * 100
            score +=
              s.goal === 'sym'
                ? Math.abs(sum(placed.filter(obstacle).map((p) => center(p)[0] - W / 2)) + u - W / 2)
                : (s.goal === 'sun' && o.type === 'Desk') || (s.goal === 'reading' && o.type === 'Chair')
                  ? Math.hypot(u - win.x, v - win.y)
                  : s.goal === 'storage'
                    ? Math.min(u, W - u) + Math.min(v, D - v)
                    : s.goal === 'tv' && ['Chair', 'Sofa'].includes(o.type)
                      ? Math.hypot(u - W / 2, v - D * 0.7)
                      : -Math.hypot(u - W / 2, v - D / 2)
            if (score < best) {
              best = score
              pick = q
            }
          }
        check(pick, 'Could not place ' + o.name + '. Adjust the furniture or footprint.')
        Object.assign(o, pick)
        placed.push(o)
      }
      s.before = clone(s.items)
      s.items = trial
      select(0)
      s.view = 'plan'
      controls()
      update()
    },
    'primary',
  )
  if (s.before)
    act('Swap layouts', () => {
      ;[s.before, s.items] = [s.items, s.before]
      select(0)
      controls()
      update()
    })
}
function intersects(a, b, g) {
  return a.x < b.x + b.w + g && b.x < a.x + a.w + g && a.y < b.y + b.d + g && b.y < a.y + a.d + g
}
function roomPlan(s, P, m, scale) {
  let a =
    '<polygon points="' +
    P.map(([x, y]) => [x + m, y + m]).join(' ') +
    '" fill="' +
    esc(s.floor) +
    '" stroke="#607669" stroke-width="' +
    s.wallT +
    '"/>'
  if (s.plan) {
    let [x, y, w, h] = s.underlay || [0, 0, s.rw, s.rd]
    a +=
      '<image href="' +
      esc(s.plan) +
      '" x="' +
      (m + x) +
      '" y="' +
      (m + y) +
      '" width="' +
      w +
      '" height="' +
      h +
      '" opacity=".58" preserveAspectRatio="none"/>'
  }
  if (s.planShape === 'joined') {
    check(s.divide < s.rw && s.passage + s.opening < s.rd, 'Check divider and passage dimensions.')
    for (let [y, d] of [
      [0, s.passage],
      [s.passage + s.opening, s.rd - s.passage - s.opening],
    ])
      a += rect(m + s.divide - s.wallT / 2, m + y, s.wallT, d, '#72857e')
  }
  let A = ((s.hour - 12) * Math.PI) / 12 + (['s', 'w', 'n', 'e'].indexOf(s.sun) * Math.PI) / 2
  for (let o of s.items.filter((o) => o.type === 'Window')) {
    let x = m + o.x + o.w / 2,
      y = m + o.y + o.d / 2
    a += line(x, y, x - Math.sin(A) * 1000, y + Math.cos(A) * 1000, '#f9c85699', 180)
  }
  return a
}
function comparison(s, P) {
  if (!s.before) return
  let b = box('Previous / current arrangement'),
    g = el('div', '', 'pairplan', b)
  for (let A of [s.before, s.items])
    g.insertAdjacentHTML(
      'beforeend',
      svg(
        s.rw,
        s.rd,
        '<polygon points="' +
          P.join(' ') +
          '" fill="#eeeade"/>' +
          A.map((o) => rect(o.x, o.y, o.w, o.d, esc(o.color))).join(''),
      ),
    )
}
function roomStructure(s, P) {
  let items = [],
    D = s.rd,
    H = s.rh,
    t = s.wallT
  function extrude(name, p, z, h, color) {
    let shape = new T.Shape(p.map(([x, y]) => new T.Vector2(x, D - y))),
      geo = new T.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }),
      pos = geo.attributes.position.array
    items.push({ name, pos, idx: Uint32Array.from(range(pos.length / 3)), at: [0, 0, z], color })
    geo.dispose()
  }
  extrude('Floor', P, -30, 30, s.floor)
  for (let i = 0; i < P.length; i++) {
    let [x, y] = P[i],
      [u, v] = P[(i + 1) % P.length],
      L = Math.hypot(x - u, y - v)
    if (!L || (y === D && v === D) || (x === s.rw && u === s.rw)) continue
    let a = ((v - y) * t) / L,
      b = ((x - u) * t) / L
    if (y === 0 && v === 0 && u > x) {
      let last = x
      for (let o of s.items
        .filter((o) => ['Door', 'Window'].includes(o.type) && o.y < 1 && o.x >= x && o.x + o.w <= u)
        .sort((a, b) => a.x - b.x)) {
        let z = o.type === 'Window' ? Math.max(0, Math.min(900, H - o.h)) : 0
        if (o.x > last) items.push(boxItem('Wall', last, D, 0, o.x - last, t, H, s.wall))
        if (z) items.push(boxItem('Sill', o.x, D, 0, o.w, t, z, s.wall))
        if (z + o.h < H) items.push(boxItem('Header', o.x, D, z + o.h, o.w, t, H - o.h - z, s.wall))
        last = o.x + o.w
      }
      if (u > last) items.push(boxItem('Wall', last, D, 0, u - last, t, H, s.wall))
    } else
      extrude(
        'Wall',
        [
          [x, y],
          [u, v],
          [u + a, v + b],
          [x + a, y + b],
        ],
        0,
        H,
        s.wall,
      )
  }
  if (s.planShape === 'joined') {
    let y = D - s.passage - s.opening
    for (let [b, h] of [
      [0, y],
      [D - s.passage, s.passage],
    ])
      if (h > 0) items.push(boxItem('Divider', s.divide - t / 2, b, 0, t, h, H, s.wall))
  }
  return items
}
async function addRoomMesh(o, y, items) {
  let { pos, idx } = await loadModel(o.customMesh, o.customMeshName),
    min = [Infinity, Infinity, Infinity],
    max = min.map((x) => -x)
  for (let i = 0; i < pos.length; i++) {
    let j = i % 3
    min[j] = Math.min(min[j], pos[i])
    max[j] = Math.max(max[j], pos[i])
  }
  let f = (i, j) => (pos[i + j] - min[j]) / Math.max(0.00001, max[j] - min[j])
  for (let i = 0; i < pos.length; i += 3) {
    let a = f(i, 0),
      b = f(i, 1),
      c = f(i, 2),
      [u, v] = [
        [a, b],
        [1 - b, a],
        [1 - a, 1 - b],
        [b, 1 - a],
      ][o.turn || 0]
    pos.set([o.x + u * o.w, y + v * o.d, c * o.h], i)
  }
  items.push({ name: o.name, pos, idx, color: o.color })
}
function cabinetMore(s) {
  section('Installation & finish')
  ch('buildGuide', 'Show assembly and drilling plans', true)
  if (!s.buildGuide) return
  dim('pinPitch', 'Shelf-pin pitch', 32, 5)
  dim('pinDia', 'Pin Ø', 5)
  dim('pinOffset', 'Setback', 37)
  dim('pinStart', 'First center', 64)
  dim('stile', 'Face stile', 38.1, 0)
  dim('rail', 'Face rail', 63.5, 0)
  dim('trimStock', 'Trim stock', 2438.4)
  dim('over', 'Wall at top', 3454.4)
  dim('under', 'Wall at floor', 3454.4)
  dim('slopeFloor', 'Floor variation', 3.175, 0)
  dim('crown', 'Crown face', 82.55, 0)
  num('spring', 'Spring angle °', 38, 1, 89)
  num('angleWall', 'Wall angle °', 90, 15, 165)
  num('cover', 'ft² / gallon', 350, 1)
  count('layers', 'Finish coats', 2, 1, 6)
  if (s.doors) {
    dim('cup', 'Hinge cup Ø', 35)
    dim('setback', 'Cup from edge', 5)
    dim('hingeY', 'Hinge end inset', 105)
    count('hinges', 'Hinges / door', 3, 2, 10)
  }
}
function cabinetGuide(s, parts, D) {
  if (!s.buildGuide) return
  let B = s.bays,
    W = s.w * B,
    H = s.h,
    T = s.t,
    a = (s.spring * Math.PI) / 180,
    q = (s.angleWall * Math.PI) / 360,
    ft = 304.8,
    sq = sum(parts.map((p) => 2 * p[1] * p[2])) / ft ** 2,
    trim = (B + 1) * H + 2 * W + W + 2 * s.d
  let pins = range(Math.max(0, 1 + (H - 2 * s.pinStart) / s.pinPitch)).map((j) => s.pinStart + j * s.pinPitch)
  check(
    pins.length && pins.length <= 300 && s.pinOffset < D / 2 && s.pinDia < s.pinPitch,
    'Check pin spacing and setback against the side depth.',
  )
  let x = (s.over - W) / 2,
    y = (s.under - W) / 2
  if (Math.min(x, y) < 0)
    error('Assembled width exceeds the narrowest measurement by ' + dist(-2 * Math.min(x, y)) + '.')
  table(
    'Scribe and level',
    ['Position', 'Allowance'],
    [
      ['Each end at top', dist(x, 4)],
      ['Each end at floor', dist(y, 4)],
      ['Shim at low point', dist(s.slopeFloor, 4)],
      ['Crown projection', dist(Math.sin(a) * s.crown)],
      ['Crown rise', dist(Math.cos(a) * s.crown)],
      ['Crown miter · flat', fmt((180 / Math.PI) * Math.atan(Math.sin(a) / Math.tan(q))) + '°'],
      ['Crown bevel · flat', fmt((180 / Math.PI) * Math.asin(Math.cos(a) * Math.cos(q))) + '°'],
    ],
  )
  table(
    'Trim & supplies',
    ['Material', 'Requirement', 'Order basis'],
    [
      ['Stiles', B + 1, dist(H) + ' × ' + dist(s.stile)],
      ['Face rails', B * 2, dist(s.w - 2 * s.stile) + ' × ' + dist(s.rail)],
      ['Crown', 'Front + 2 returns', dist(W + 2 * s.d)],
      ['Trim stock · minimum', Math.ceil((trim * 1.1) / s.trimStock), dist(s.trimStock) + ' lengths incl. 10%'],
      ['Primer', fmt((sq * 1.1) / s.cover, 2) + ' gal', 'Both panel faces + 10%'],
      ['Paint', fmt((sq * 1.1 * s.layers) / s.cover, 2) + ' gal', s.layers + ' coats'],
      ['Shelf pins', 4 * B * s.rows, dist(s.pinDia) + ' Ø'],
      ...(s.doors ? [['Hinges', 2 * B * s.hinges, 'Check overlay and cup depth']] : []),
    ],
  )
  let g = box('Installation sequence')
  let steps = [
    ['Level the plinth', 'Check the high point and verify both end gaps before cutting fillers.'],
    [
      'Build the bays',
      'Drill both sides using the same bottom reference. Dry-fit a shelf between the side panels.',
    ],
    ['Join and align', 'Check both diagonals and secure the units to suitable wall structure.'],
    ['Fit the trim', 'Scribe ends individually. Fit rails, then crown. Test compound cuts on offcuts first.'],
  ]
  g.innerHTML +=
    '<div class="pairplan">' +
    steps
      .map(
        ([name, text], i) =>
          '<div>' +
          svg(
            250,
            146,
            rect(22, 123, 204, 10, i ? '#c1b28c' : '#db9359') +
              range(i ? 3 : 0)
                .map(
                  (j) =>
                    rect(30 + j * 62, 14, 60, 109, i === 2 ? '#bed6c6' : '#e6ecdf') +
                    range(3)
                      .map((k) => line(30 + j * 62, 41 + k * 27, 90 + j * 62, 41 + k * 27))
                      .join(''),
                )
                .join('') +
              (i === 3
                ? rect(20, 5, 212, 12, '#d6985b') +
                  range(4)
                    .map((j) => rect(26 + j * 62, 18, 7, 105, '#d6985b'))
                    .join('')
                : '') +
              (i ? line(32, 119, 213, 17, '#cb9558', 2) : line(22, 132, 230, 140, '#917051', 2)),
          ) +
          '<b>' +
          (i + 1) +
          ' · ' +
          name +
          '</b><p>' +
          text +
          '</p></div>',
      )
      .join('') +
    '</div>'
  g.querySelectorAll('svg').forEach((v) => (v.style.cssText = 'width:100%;height:auto'))
  let pinBox = box('Shelf-pin drilling · from bottom')
  button(
    pinBox,
    'Generate fence jig →',
    () =>
      navigate('jig', {
        unit: s.unit,
        w: Math.min(8, pins.length) * s.pinPitch,
        d: s.pinOffset + 20,
        inset: s.pinOffset,
        pitch: s.pinPitch,
        bore: s.pinDia,
        cols: Math.min(8, pins.length),
        rows: 1,
        fence: true,
      }),
    'primary',
  )
  note(
    'Side template · two rows at ' +
      dist(s.pinOffset) +
      ' from either edge. First pin at ' +
      dist(s.pinStart) +
      '. Print at actual size and verify the 50 mm mark. The jig centers start half a pitch from its end.',
  )
  drawing(
    D,
    H,
    rect(0, 0, D, H, 'white') +
      pins
        .map((z) => [s.pinOffset, D - s.pinOffset].map((x) => circle(x, H - z, s.pinDia / 2, 'none')).join(''))
        .join(''),
    true,
  )
  if (s.doors) {
    let w = s.w / 2 - 4,
      h = H - 4,
      x = s.setback + s.cup / 2
    check(x + s.cup / 2 < w && h > 2 * s.hingeY, 'Check hinge position.')
    let ys = range(s.hinges).map((j) => s.hingeY + (j * (h - 2 * s.hingeY)) / (s.hinges - 1))
    table(
      'Door template · mirror for opposite leaf',
      ['Cup', 'Center from hinged edge', 'From top'],
      ys.map((y, j) => [j + 1, dist(x), dist(y)]),
    )
    drawing(w, h, rect(0, 0, w, h, 'white') + ys.map((y) => circle(x, y, s.cup / 2)).join(''), true)
  }
  note(
    'Overlay doors and face frames need hardware-specific clearances. Confirm the pin pattern, screw locations and trim joints before fabrication. Paint estimate excludes trim and panel edges.',
  )
}
function adjustCuts(s, n, W, D) {
  let a = s.done
    .split(/[,;\n]/)
    .filter((x) => x.trim())
    .map((x) => parseNum(x) * mult())
  check(
    a.length < n && a.every((x) => x > 0) && sum(a) < W,
    'Enter fewer finished lengths than pieces and keep their total below the span.',
  )
  let left = n - a.length,
    amount = (W - sum(a)) / left
  let cuts = a.concat(range(left).map(() => amount)),
    marks = cuts.map((x, i) => sum(cuts.slice(0, i + 1)))
  stats({ 'Still needed': left, 'New length': dist(amount, 5), 'Nearest tape': frac(amount / inch, D) })
  drawing(
    W,
    W * 0.24,
    marks
      .map(
        (x, i) =>
          rect(x - cuts[i], 0, cuts[i], W * 0.23, i < a.length ? '#f0b784' : '#9bbda5') +
          label(x - cuts[i] / 2, W * 0.13, i + 1, W * 0.04),
      )
      .join(''),
  )
  table(
    'Orange pieces already cut',
    ['Piece', 'Length', 'Tape cut', 'End mark'],
    cuts.map((x, i) => [
      i + 1,
      dist(x, 5),
      frac((Math.round((marks[i] / inch) * D) - Math.round(((marks[i - 1] || 0) / inch) * D)) / D, D),
      dist(marks[i], 4),
    ]),
  )
}

async function launch(id, s = {}, name = '') {
  clearTimeout(timer)
  revision++
  job?.terminate()
  dispose?.()
  killView?.()
  dispose = killView = job = savedCamera = null
  dlg.close()
  busy('')
  window.scrollTo(0, 0)
  let showProjects = id === 'projects'
  tool = catalog.find((t) => t[0] === id && !t[5]) || catalog.find((t) => t[0] === 'forge')
  app = tool[0]
  state = s
  projectName = name
  document.title = tool[1] + ' · Studio Shelf'
  title.innerHTML = '<h1>' + tool[1] + '</h1><p>' + tool[3] + '</p>'
  if (id === 'incoming') {
    let t = await storage('get', 'transfer')
    if (t) {
      history.replaceState(null, '', '#prep')
      return launch('prep', { model: t.url, modelName: 'Formcast.stl' })
    }
  }
  let fn = ['forge', 'prep', 'mold', 'pattern'].includes(app)
    ? partsPage
    : ['room', 'cabinet', 'blueprint', 'boxfit', 'measure'].includes(app)
      ? layoutPage
      : ['line', 'shadow', 'terrain', 'relief', 'trace'].includes(app)
        ? picturesPage
        : ['vocal', 'rhythm'].includes(app)
          ? musicPage
          : utilitiesPage
  if (newApps[app]) newApps[app]()
  else fn()
  controls()
  update(true)
  if (showProjects) projects()
}
$('#switch').onclick = choose
$('#open').onclick = projects
$('#save').onclick = save
$('#jump').onclick = () => side.scrollIntoView()
$('.brand').insertAdjacentHTML('afterbegin', mark)
shell()
onhashchange = () => resume(location.hash.slice(1))
resume(location.hash.slice(1))
