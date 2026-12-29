'use strict'
const $ = (id) => document.getElementById(id),
  local =
    location.pathname.startsWith('/api/formcast/') &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
const initial = {
  subject: 'Elven archivist with copper bob, green eyes and pointed ears',
  pose: 'Standing, holding a closed spellbook against her chest',
  mood: 'Quiet determination',
  look: 'Emerald cape, dark teal tunic, bronze hair clip and brown boots',
  body: 'Adult, slender, balanced stance',
  seed: 247631,
  negative:
    'cropped, cut off, floating objects, text, watermark, pedestal, background, dramatic shadows, extra arms, missing feet, blurry',
  views: '1',
  quality: 'Adaptive',
  count: '1',
  style: 'Painted anime resin',
}
const brief = () => Object.fromEntries(Object.keys(initial).map((k) => [k, $(k).value]))
function apply(b) {
  for (let k in initial) {
    if (typeof b?.[k] === 'string' || typeof b?.[k] === 'number')
      $(k).value = String(b[k]).slice(0, $(k).maxLength > 0 ? $(k).maxLength : 100)
    if (!$(k).value) $(k).value = initial[k]
  }
  sync()
}
function compose(b) {
  return [
    b.views === '4'
      ? 'Four view character turnaround sheet, exactly four identical full length figures in one horizontal row, front, right profile, back, left profile, same scale and pose'
      : 'Solo, full body from head to toe, centered front view',
    b.subject,
    b.pose,
    b.look,
    b.mood,
    b.body,
    b.style +
      ' collectible figurine, sculpted details, clean silhouette, plain white background, soft lighting, orthographic view, visible shoes',
  ]
    .filter(Boolean)
    .join(', ')
}
function sync() {
  $('prompt').textContent = compose(brief())
  try {
    localStorage.figureBrief = JSON.stringify(brief())
  } catch {}
}
function file(accept, fn) {
  let i = document.createElement('input')
  i.type = 'file'
  i.accept = accept
  i.onchange = async () => {
    try {
      if (i.files[0]) await fn(i.files[0])
    } catch (e) {
      $('message').textContent = e.message
    }
  }
  i.click()
}
function download(blob, name) {
  let a = document.createElement('a')
  a.download = name
  a.href = URL.createObjectURL(blob)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 15000)
}
let pic,
  tiles = [],
  renders = [],
  job,
  abort = false,
  angles,
  scale = 1
function setTheme() {
  document.body.classList.toggle('dark', localStorage.shelfDark === '1')
}
setTheme()
$('theme').onclick = () => {
  localStorage.shelfDark = localStorage.shelfDark === '1' ? 0 : 1
  setTheme()
}
let start = initial
try {
  start = location.hash.startsWith('#brief=')
    ? JSON.parse(decodeURIComponent(location.hash.slice(7)))
    : JSON.parse(localStorage.figureBrief || 'null') || initial
} catch {}
apply(start)
if (location.hash) history.replaceState(null, '', location.pathname)
$('form').oninput = sync
$('random').onclick = () => {
  $('seed').value = crypto.getRandomValues(new Uint32Array(1))[0]
  sync()
}
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(compose(brief()))
    $('message').textContent = 'Prompt copied.'
  } catch {
    $('message').textContent = 'Select the assembled prompt below to copy.'
  }
}
$('save').onclick = () => download(new Blob([JSON.stringify(brief(), null, 2)]), 'figure-brief.json')
$('load').onclick = () => file('.json', async (f) => apply(JSON.parse(await f.text())))
async function board(src, n, title) {
  let img = new Image()
  img.src = src
  await img.decode()
  pic = img
  scale = Math.min(1, 4096 / Math.max(pic.width, pic.height))
  $('split').value = n
  $('board').textContent = title
  split()
}
$('sample').onclick = () => board('archivist.png', 4, 'The archivist · Example')
$('sample').onclick()
$('upload').onclick = () =>
  file('image/png,image/webp,image/jpeg', async (f) => {
    let u = URL.createObjectURL(f)
    try {
      await board(u, 1, f.name)
    } finally {
      URL.revokeObjectURL(u)
    }
  })
$('download').onclick = () => {
  if (!pic) return
  let c = document.createElement('canvas')
  c.width = pic.width * scale
  c.height = pic.height * scale
  c.getContext('2d').drawImage(pic, 0, 0, c.width, c.height)
  c.toBlob((b) => download(b, 'figure.png'))
}
function split() {
  if (!pic) return
  let n = +$('split').value,
    nx = n >= 20 ? n % 10 : n,
    ny = n >= 20 ? 2 : 1
  $('cuts').replaceChildren()
  angles = [0, 90, 180, 270, -1, -2]
  function lines(count, letter) {
    let a = [0]
    for (let i = 1; i < count; i++) {
      let l = document.createElement('label')
      l.textContent = letter + ' ' + i
      let r = document.createElement('input')
      r.type = 'range'
      r.min = (i - 0.46) / count
      r.max = (i + 0.46) / count
      r.step = 0.001
      r.value = i / count
      r.oninput = () => {
        a[i] = +r.value
        draw()
      }
      l.append(r)
      $('cuts').append(l)
      a.push(i / count)
    }
    a.push(1)
    return a
  }
  let xs = lines(nx, 'Column'),
    ys = lines(ny, 'Row')
  function draw() {
    let c = $('sheet'),
      g = c.getContext('2d')
    c.width = pic.width * scale
    c.height = pic.height * scale
    g.drawImage(pic, 0, 0, c.width, c.height)
    $('tiles').replaceChildren()
    tiles = []
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        let b = document.createElement('div'),
          t = document.createElement('canvas'),
          k = tiles.length,
          x = Math.round(xs[i] * c.width),
          y = Math.round(ys[j] * c.height)
        t.width = Math.round(xs[i + 1] * c.width) - x
        t.height = Math.round(ys[j + 1] * c.height) - y
        t.getContext('2d').drawImage(c, -x, -y)
        let s = document.createElement('select')
        s.setAttribute('aria-label', 'Angle ' + (k + 1))
        ;['Front', 'Right', 'Back', 'Left', 'Top', 'Bottom', 'Skip'].forEach((z, h) =>
          s.add(new Option(z, [0, 90, 180, 270, -1, -2, 999][h])),
        )
        s.value = angles[k]
        s.onchange = () => (angles[k] = +s.value)
        b.append(t, s)
        $('tiles').append(b)
        tiles.push(t)
      }
    g.strokeStyle = '#c57936'
    g.lineWidth = c.width / 650
    g.setLineDash([9, 6])
    for (let x of xs.slice(1, -1)) {
      g.beginPath()
      g.moveTo(x * c.width, 0)
      g.lineTo(x * c.width, c.height)
      g.stroke()
    }
    for (let y of ys.slice(1, -1)) {
      g.beginPath()
      g.moveTo(0, y * c.height)
      g.lineTo(c.width, y * c.height)
      g.stroke()
    }
  }
  draw()
}
$('split').onchange = split
$('send').onclick = async () => {
  try {
    let frames = tiles
      .map((c, i) => ({ a: angles[i], src: c.toDataURL() }))
      .filter((v) => v.a !== 999)
      .sort((a, b) => (a.a === 0 ? -1 : b.a === 0 ? 1 : 0))
    if (!frames.length || !frames.some((m) => !m.a) || new Set(frames.map((v) => v.a)).size !== frames.length)
      throw Error('Keep one front and use each other angle only once.')
    let height = +$('height').value
    if (!(height >= 10 && height <= 1500)) throw Error('Choose 10 to 1500 mm.')
    await new Promise((ok, no) => {
      let r = indexedDB.open('BFT-Shelf', 1)
      r.onupgradeneeded = () => r.result.createObjectStore('projects')
      r.onerror = () => no(r.error)
      r.onsuccess = () => {
        let t = r.result.transaction('projects', 'readwrite')
        t.objectStore('projects').put(
          { frames, height, name: $('board').textContent, brief: brief() },
          'figure',
        )
        t.oncomplete = ok
        t.onabort = () => no(t.error)
      }
    })
    location.href = './index.html#figure'
  } catch (e) {
    $('transfer').textContent = e.message
  }
}
async function api(path, body) {
  let r = await fetch(
    path,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { cache: 'no-store' },
  )
  if (!r.ok) throw Error('Local engine returned ' + r.status + '. Check the terminal and selected model.')
  return r.json()
}
let low = false
async function device() {
  let data = await api('./api/status')
  if (!$('model').length) for (let f of data.images) $('model').add(new Option(f, f))
  low = data.free < 6800
  $('device').textContent =
    data.device +
    ' · ' +
    Math.round((data.free / 1024) * 10) / 10 +
    ' GB free of ' +
    Math.round((data.total / 1024) * 10) / 10 +
    ' GB. ' +
    (!data.images.length ? 'Run Install-Figure-Model.cmd, then restart Formcast.' : '')
  return data
}
if (local) {
  $('gpu').hidden = false
  $('run').textContent = 'Generate references'
  device().catch((e) => ($('message').textContent = e.message))
} else
  $('device').textContent =
    'Open the Windows companion on this computer first. You can also import a render or use the example below.'
function graph(b, seed, model) {
  let draft = b.quality === 'Draft' || (b.quality === 'Adaptive' && low),
    [width, height] = b.views === '4' ? (draft ? [1216, 576] : [1536, 768]) : draft ? [640, 896] : [832, 1216]
  const node = (class_type, inputs) => ({ class_type, inputs })
  return {
    1: node('CheckpointLoaderSimple', { ckpt_name: model }),
    2: node('CLIPTextEncode', { clip: ['1', 1], text: compose(b) }),
    3: node('CLIPTextEncode', { clip: ['1', 1], text: b.negative }),
    4: node('EmptyLatentImage', { width, height, batch_size: 1 }),
    5: node('KSampler', {
      model: ['1', 0],
      positive: ['2', 0],
      negative: ['3', 0],
      latent_image: ['4', 0],
      seed,
      steps: draft ? 20 : 32,
      cfg: 6.5,
      sampler_name: 'dpmpp_2m',
      scheduler: 'karras',
      denoise: 1,
    }),
    6: node('VAEDecode', { samples: ['5', 0], vae: ['1', 2] }),
    7: node('PreviewImage', { images: ['6', 0] }),
  }
}
$('stop').onclick = async () => {
  abort = true
  if (job) {
    await api('/api/queue', { delete: [job] }).catch(() => {})
    await api('/api/interrupt', { prompt_id: job }).catch(() => {})
  }
}
$('form').onsubmit = async (e) => {
  e.preventDefault()
  let b = brief(),
    msg = $('message')
  if (!b.subject.trim()) {
    msg.textContent = 'Describe your character first.'
    return
  }
  if (!local) {
    window.open(
      'http://127.0.0.1:8198/api/formcast/figures.html#brief=' + encodeURIComponent(JSON.stringify(b)),
      '_blank',
      'noopener,noreferrer',
    )
    msg.textContent = 'If the local page is unavailable, start Formcast AI v3 on your PC and try again.'
    return
  }
  $('run').disabled = true
  $('stop').hidden = false
  abort = false
  try {
    await device()
    let ck = $('model').value
    if (!ck) throw Error('Add an SDXL checkpoint and restart.')
    for (let r of renders) URL.revokeObjectURL(r)
    renders = []
    $('gallery').replaceChildren()
    for (let k = 0; k < +b.count && !abort; k++) {
      let seed = (+b.seed + k) >>> 0,
        start = Date.now()
      job = (await api('/api/prompt', { client_id: crypto.randomUUID(), prompt: graph(b, seed, ck) })).prompt_id
      if (!job) throw Error('No job ID received.')
      while (!abort) {
        let seconds = Math.floor((Date.now() - start) / 1000)
        if (seconds > 2400) throw Error('Timed out. Check the local queue before retrying.')
        msg.textContent = 'Generating ' + (k + 1) + ' of ' + b.count + ' · ' + seconds + ' s · seed ' + seed
        await new Promise((ok) => setTimeout(ok, 1100))
        let h = (await api('/api/history/' + encodeURIComponent(job)))[job]
        if (!h) continue
        let file = h.outputs?.['7']?.images?.[0]
        if (!file)
          throw Error(
            h.status?.messages
              ?.find((x) => x[0] === 'execution_error')?.[1]
              ?.exception_message?.slice(0, 250) || 'No image returned. Check your checkpoint or try Draft.',
          )
        let response = await fetch('/api/view?' + new URLSearchParams(file))
        if (!response.ok) throw Error('Could not open the generated image.')
        let u = URL.createObjectURL(await response.blob())
        renders.push(u)
        let select = document.createElement('button')
        select.textContent = 'Seed ' + seed
        select.onclick = () => board(u, b.views, 'Generated · ' + seed)
        $('gallery').append(select)
        await select.onclick()
        break
      }
      job = null
      await device()
    }
    msg.textContent = abort ? 'Queue stopped.' : 'Ready. Inspect each angle before building.'
    if (!abort) $('board').scrollIntoView({ behavior: 'smooth' })
  } catch (e) {
    msg.textContent = e.message
  } finally {
    $('run').disabled = false
    $('stop').hidden = true
    job = null
  }
}
