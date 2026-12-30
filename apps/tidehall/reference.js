// A personal reference stays in this tab. No card effects are executed from a file.
import { $, handlers, dialog, esc, btn, toast } from './ui.js'
let book = null,
  query = ''
function search() {
  dialog(
    'Table reference',
    `<p class="hint">Open your own text file or notes. The contents stay in this tab until you remove them or reload.</p>
    <div class="buttons"><button id="pickBook">${book ? 'Replace file' : 'Open text file'}</button><input id="bookFile" hidden type="file" accept=".txt,.md,text/plain">${book ? btn('clearBook', 'Remove', 'trash-2', 'link') : ''}</div>
    ${
      book
        ? `<label>${esc(book.name)}<input type="search" id="bookQuery" autofocus placeholder="Word, phrase or rule number" maxlength="125" value="${esc(query)}"></label>
    <p id="bookCount" class="hint" role="status"></p><div id="bookResults"></div>`
        : ''
    }`,
    true,
  )
  const picker = $('#bookFile')
  $('#pickBook').onclick = () => picker.click()
  picker.onchange = async () => {
    try {
      const file = picker.files[0]
      if (!file) return
      if (file.size > 4000000) throw Error('Choose a text file under 4 MB.')
      const text = await file.text()
      if (!text.trim() || text.includes('\0')) throw Error('Choose a nonempty UTF-8 text file.')
      if (!picker.isConnected || !$('#modal').open) return
      book = {
        name: file.name,
        lines: text
          .split(/\r\n?|\n/)
          .filter((x) => x.trim())
          .flatMap((x) => x.match(/[\s\S]{1,2800}/g) || []),
      }
      query = ''
      search()
    } catch (e) {
      toast(e.message)
    }
  }
  if (!book) return
  const field = $('#bookQuery')
  const results = $('#bookResults')
  const display = () => {
    query = field.value
    const needle = query.toLowerCase().trim()
    let n = 0,
      html = ''
    for (const text of book.lines) {
      const i = text.toLowerCase().indexOf(needle)
      if (i < 0) continue
      n++
      if (n <= 40)
        html +=
          '<p>' +
          (needle
            ? esc(text.slice(0, i)) +
              '<mark>' +
              esc(text.slice(i, i + needle.length)) +
              '</mark>' +
              esc(text.slice(i + needle.length))
            : esc(text)) +
          '</p>'
    }
    $('#bookCount').textContent =
      n > 40 ? 'Showing the first 40 of ' + n + ' lines. Refine your search.' : n + ' matching lines'
    results.innerHTML = html
    results.scrollTop = 0
  }
  field.oninput = display
  display()
}
Object.assign(handlers, {
  searchBook: search,
  clearBook() {
    book = null
    query = ''
    search()
  },
})
