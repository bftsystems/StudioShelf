import { paths } from './icons.js'
export const $ = (s) => document.querySelector(s)
export const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
export const icon = (k, size = 18) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" width="${size}" height="${size}" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round">${paths[k] || ''}</svg>`
export const btn = (action, text, i = '', css = '', data = '', attr = '') =>
  `<button type="button" data-do="${action}" data-key="${esc(data)}" class="${css}" ${attr}>${i ? icon(i) : ''}${text}</button>`
export const small = (act, title, i, data = '', css = '') =>
  btn(act, '', i, 'icon ' + css, data, `aria-label="${esc(title)}" title="${esc(title)}"`)
export const external = (href, title, css = '') =>
  `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" class="${css}">${esc(title)} ${icon('arrow-up-right', 15)}</a>`
export const main = $('#main'),
  modal = $('#modal')
let timer
export function toast(t) {
  const el = $('#toast')
  el.textContent = t
  if (modal.open) modal.append(el)
  else document.body.append(el)
  el.classList.add('show')
  clearTimeout(timer)
  timer = setTimeout(() => el.classList.remove('show'), 4600)
}
export function close() {
  if (modal.open) modal.close()
  if (modal.querySelector('#toast')) document.body.append($('#toast'))
}
export function dialog(title, body, wide = false) {
  if (modal.querySelector('#toast')) document.body.append($('#toast'))
  modal.className = wide ? 'wide' : ''
  modal.innerHTML = `<div class="dtitle"><h2 id="dialog-title">${esc(title)}</h2>${small('close', 'Close', 'x')}</div><div class="dbody">${body}</div>`
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
  modal.querySelector('[autofocus]')?.focus()
}
export function ask(title, message, label, fn) {
  dialog(
    title,
    `<p>${esc(message)}</p><div class="buttons">${btn('close', 'Cancel')}<button class="gold" id="confirm">${esc(label)}</button></div>`,
  )
  $('#confirm').onclick = () => {
    close()
    safe(fn)
  }
}
export const handlers = { close }
export async function safe(fn) {
  try {
    await fn()
  } catch (e) {
    console.error(e)
    toast(e.message || 'Unable to complete that action.')
  }
}
document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-do]')
  if (!target) return
  const fn = handlers[target.dataset.do]
  if (fn) safe(() => fn(target.dataset.key, target, e))
})
modal.addEventListener('click', (e) => {
  if (e.target === modal) {
    const r = modal.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
  }
})
export function read(k, fallback = null) {
  try {
    return JSON.parse(localStorage.getItem('th:' + k)) ?? fallback
  } catch {
    return fallback
  }
}
export function save(k, v) {
  try {
    localStorage.setItem('th:' + k, JSON.stringify(v))
    return true
  } catch {
    toast('Local storage is full or unavailable. Export your deck to keep a copy.')
    return false
  }
}
export const initial = (name) => esc(Array.from(name)[0]?.toUpperCase() || '?')
export const avatar = (name, i = 0) => `<span class="avatar p${i}">${initial(name)}</span>`
export function getFile(filename, content) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
export function form(id, fn) {
  $(id).onsubmit = (e) => {
    e.preventDefault()
    safe(() => fn(new FormData(e.target)))
  }
}
export const filt = (x) =>
  String(x)
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
export const badge = (t, css = '') => `<span class="badge ${css}">${esc(t)}</span>`
