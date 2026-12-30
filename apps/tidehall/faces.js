// Player-supplied artwork and notes live on this device, separate from shared deck lists.
import { $, handlers, esc, toast, dialog, close, btn, filt } from './ui.js'
const local = new Map()
const overrides = new WeakMap()
const key = (s) => filt(s.trim()).replace(/\s+/g, ' ')
const db = new Promise((resolve, reject) => {
  const req = indexedDB.open('tidehall-images', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('faces')
  req.onerror = req.onblocked = () => reject(Error('Card storage unavailable in this browser.'))
  req.onsuccess = () => resolve(req.result)
}).catch(() => null)
export const ready = db
  .then(
    (d) =>
      new Promise((resolve) => {
        if (!d) return resolve(false)
        const req = d.transaction('faces').objectStore('faces').openCursor()
        req.onsuccess = () => {
          const c = req.result
          if (!c) return resolve(true)
          local.set(c.key, c.value)
          c.continue()
        }
        req.onerror = () => resolve(false)
      }),
  )
  .catch(() => false)
export const mine = (name) => local.get(key(name))
export const custom = (c) => (c.down ? undefined : overrides.get(c) || mine(c.name))
export function associate(c, value) {
  if (value && !c.down) overrides.set(c, value)
  else overrides.delete(c)
}
async function commit(changes) {
  const d = await db
  if (!d) throw Error('Enable site storage to save custom faces.')
  await new Promise((resolve, reject) => {
    const tx = d.transaction('faces', 'readwrite')
    tx.oncomplete = resolve
    tx.onabort = () => reject(Error('Could not save card faces. Check available space.'))
    const store = tx.objectStore('faces')
    for (const [id, value] of changes) value ? store.put(value, id) : store.delete(id)
  })
  for (const [id, value] of changes) value ? local.set(id, value) : local.delete(id)
  document.dispatchEvent(new Event('tidehall-faces'))
}
async function picture(file) {
  if (!/^(image\/(jpeg|png|webp))$/.test(file.type) || file.size > 12000000)
    throw Error('Choose JPG, WebP or PNG images up to 12 MB.')
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const ratio = Math.min(1, 620 / bitmap.width, 875 / bitmap.height)
    canvas.width = Math.max(1, Math.round(ratio * bitmap.width))
    canvas.height = Math.max(1, Math.round(ratio * bitmap.height))
    const ctx = canvas.getContext('2d')
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    for (const q of [0.9, 0.78, 0.65, 0.5, 0.35]) {
      const image = canvas.toDataURL('image/jpeg', q)
      if (image.startsWith('data:image/jpeg;base64,') && image.length <= 240000) return image
    }
    throw Error('Select a smaller image for ' + file.name)
  } finally {
    bitmap.close()
  }
}
function blank(name) {
  return { name, image: '', text: '', whole: false }
}
const picker = 'image/png,image/jpeg,image/webp'
const stylePicker = (whole) =>
  `<label>Display<select id="faceStyle"><option value="image">Art inside Tidehall frame</option><option ${whole ? 'selected' : ''} value="full">Entire card image</option></select></label>`
export async function editFace(name = '', back = null) {
  await ready
  const data = mine(name) || blank(name)
  dialog(
    name ? 'Customize card' : 'New card face',
    `<form id="faceEditor">
    <label>Card name<input id="faceName" required maxlength="240" value="${esc(name)}" ${name ? 'readonly' : ''}></label>
    <label>${data.image ? 'Replace image' : 'Optional image'}<input type="file" id="faceImage" accept="${picker}"></label>
    ${stylePicker(data.whole)}
    <label>Card text<textarea rows="5" id="faceText" maxlength="2400" placeholder="Your own wording or play reminders">${esc(data.text)}</textarea></label>
    <p class="hint">Applies to every copy with this name on this device. Only use material you can share.</p>
    <div class="buttons"><button class="gold">Save face</button>${data.image || data.text ? '<button type="button" id="forgetFace">Reset face</button>' : ''}${back ? '<button id="faceCancel" type="button">Back</button>' : ''}</div>
  </form>`,
  )
  const restore = () => {
    close()
    back?.()
  }
  if (back) $('#faceCancel').onclick = restore
  if ($('#forgetFace'))
    $('#forgetFace').onclick = async () => {
      try {
        await commit([[key(name), null]])
        restore()
      } catch (e) {
        toast(e.message)
      }
    }
  $('#faceEditor').onsubmit = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const title = $('#faceName').value.trim(),
      text = $('#faceText').value.trim()
    const file = $('#faceImage').files[0],
      whole = $('#faceStyle').value === 'full'
    if (!title || (!text && !file && !data.image)) return toast('Enter a name and add some text or an image.')
    const save = form.querySelector('.gold')
    save.disabled = true
    try {
      const image = file ? await picture(file) : data.image
      await commit([[key(title), { name: title, text, image, whole }]])
      if (form.isConnected && $('#modal').open) restore()
    } catch (e) {
      toast(e.message)
    } finally {
      save.disabled = false
    }
  }
}
async function library() {
  if (!(await ready)) return toast('Card storage is unavailable in this browser.')
  dialog(
    'Card faces',
    `<p>Use your own illustrations, full card images or text. Names match across decks. Saved only in this browser.</p>
    <div class="form">
    <label>Images or text file<input id="faceFiles" type="file" multiple accept="${picker},.json"></label>
    ${stylePicker(true)}
    <p class="hint">Name each image after a card. To add text in bulk, choose a JSON file with entries like <code>[{"name":"Sea Guide","text":"Your card text"}]</code>. Import up to 150 files at once. New entries update matching names.</p>
    <div class="buttons"><button id="addMany" class="gold">Import files</button>${btn('newFace', 'Add one card', 'plus')}</div>
    <span id="faceStatus" role="status"></span>
    <h3>Saved here · ${local.size}</h3>
    <div class="personal">${[...local.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((v) => btn('changeFace', esc(v.name), 'pencil', 'link', v.name))
      .join('')}</div></div>`,
    true,
  )
  $('#addMany').onclick = async (e) => {
    const el = e.currentTarget,
      files = [...$('#faceFiles').files],
      whole = $('#faceStyle').value === 'full',
      status = $('#faceStatus')
    if (!files.length || files.length > 150) return toast('Choose 1–150 files.')
    const changes = new Map()
    const upsert = (raw, values) => {
      const name = typeof raw === 'string' && raw.trim()
      if (!name || name.length > 240) throw Error('Check the card name.')
      changes.set(key(name), { ...(changes.get(key(name)) || mine(name) || blank(name)), ...values })
      if (changes.size > 500) throw Error('Import up to 500 card names at once.')
    }
    el.disabled = true
    try {
      let index = 0
      for (const file of files) {
        status.textContent = 'Reading ' + ++index + ' of ' + files.length
        if (/\.json$/i.test(file.name)) {
          if (file.size > 3e6) throw Error('Choose a JSON file under 3 MB.')
          const rows = JSON.parse(await file.text())
          if (!Array.isArray(rows) || !rows.length || rows.length > 500)
            throw Error('Expected a list of 1–500 cards.')
          for (const row of rows) {
            if (typeof row?.text !== 'string' || !row.text.trim() || row.text.length > 2400)
              throw Error('Each entry needs up to 2,400 characters of text.')
            upsert(row.name, { text: row.text.trim() })
          }
        } else upsert(file.name.replace(/\.[^.]+$/, ''), { whole, image: await picture(file) })
        if (!el.isConnected || !$('#modal').open) return
      }
      await commit(changes)
      if (el.isConnected && $('#modal').open) {
        await library()
        toast('Saved ' + changes.size + ' card faces.')
      }
    } catch (e) {
      status.textContent = e.message
    } finally {
      el.disabled = false
    }
  }
}
Object.assign(handlers, {
  myCards: library,
  newFace: () => editFace('', library),
  changeFace: (name) => editFace(name, library),
})
