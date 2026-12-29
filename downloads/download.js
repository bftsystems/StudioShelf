'use strict'
const get = document.querySelector('#get'), meter = document.querySelector('#meter')
const note = document.querySelector('#status'), save = document.querySelector('#save')
document.querySelector('#hash').textContent = bundle.sha256

get.onclick = async () => {
  get.disabled = true
  meter.max = bundle.files.length
  meter.value = 0
  meter.hidden = false
  note.textContent = 'Preparing the Windows ZIP…'
  try {
    if (!window.crypto?.subtle) throw Error('Use the HTTPS site in a recent browser.')
    const pieces = []
    for (let start = 0; start < bundle.files.length; start += 4) {
      const block = await Promise.all(bundle.files.slice(start, start + 4).map(async name => {
        const response = await fetch(name, {cache:'no-store'})
        if (!response.ok) throw Error('A download file is unavailable. Try again after refreshing.')
        return response.arrayBuffer()
      }))
      pieces.push(...block)
      meter.value = pieces.length
      note.textContent = 'Downloading… ' + Math.round(100 * meter.position) + '%'
    }
    const file = new Blob(pieces, {type:'application/zip'})
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    const digest = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('')
    if (digest !== bundle.sha256) throw Error('The ZIP did not pass verification. Refresh and try again.')
    save.href = URL.createObjectURL(file)
    save.hidden = false
    note.textContent = 'ZIP verified. If your download did not start, use the link below.'
    get.hidden = true
    get.style.display = 'none'
    save.click()
  } catch (error) {
    note.textContent = 'Download stopped. ' + error.message
    get.disabled = false
    get.textContent = 'Retry download'
  } finally {
    meter.hidden = true
  }
}
