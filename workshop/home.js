const $ = (s) => document.querySelector(s)
let faves = new Set(JSON.parse(localStorage.studioFavorites || '[]')),
  only = false,
  q = '',
  cat = 0
$('.brand').insertAdjacentHTML('afterbegin', mark)
$('#search').insertAdjacentHTML('afterbegin', ic('search'))
$('#favs').setAttribute('aria-label', 'Favorites')
$('#favs').insertAdjacentHTML('afterbegin', ic('star'))
$('#library').insertAdjacentHTML('afterbegin', ic('folder-open'))
function art(id, idx) {
  if (id === 'figure')
    return '<img alt="" src="./apps/formcast/archivist.png" style="width:100%;height:100%;object-fit:contain;background:white;padding:5px">'
  if (id === 'tidehall')
    return '<img alt="" src="./apps/tidehall/harbor.webp" style="width:100%;height:100%;object-fit:cover;object-position:75% 35%">'
  let palettes = [
    ['e4e7d8', '406149', '99b491'],
    ['efdfc9', '945328', 'e4a564'],
    ['d9e6e7', '28566a', '78a8bc'],
    ['e6dff0', '60517d', 'b7a3d6'],
    ['f2ded6', '873e35', 'dc8d70'],
    ['dceae0', '286353', '81baa3'],
  ]
  let [bg, s, t] = palettes[idx % 6],
    a = '#' + s,
    b = '#' + t,
    c = '#fff9eb'
  const P = (d, f = 'none', w = 2) => '<path d="' + d + '" fill="' + f + '" stroke-width="' + w + '"/>',
    E = (x, y, rx, ry = rx, f = c) =>
      '<ellipse cx="' + x + '" cy="' + y + '" rx="' + rx + '" ry="' + ry + '" fill="' + f + '"/>',
    loop = (n, cb) => Array.from({ length: n }, (_, i) => cb(i)).join('')
  const box = (x, y, w, h, d) =>
    '<g transform="translate(' +
    x +
    ' ' +
    y +
    ')">' +
    P('M0 0l' + w + ' ' + w / 2 + 'v' + h + 'l-' + w + ' -' + w / 2 + 'Z', b) +
    P('M' + w + ' ' + w / 2 + 'l' + d + ' -' + d / 2 + 'v' + h + 'l-' + d + ' ' + d / 2 + 'Z', a) +
    P('M0 0l' + w + ' ' + w / 2 + ' ' + d + ' -' + d / 2 + ' -' + w + ' -' + w / 2 + 'Z', c) +
    '</g>'
  const waves = (y) =>
    loop(17, (i) => P('M' + (65 + i * 6) + ' ' + (y - ((i % 5) + 1) * 4) + 'v' + ((i % 5) + 1) * 8, 'none', 3))
  const designs = {
    assistant:
      box(49, 56, 70, 24, 67) +
      P('M66 47l68 34M87 36l68 34M82 72l63-32') +
      P('M180 12l4 16 16 4-16 4-4 16-4-16-16-4 16-4Z', b),
    clone: box(58, 59, 36, 14, 45) + box(128, 59, 36, 14, 45) + E(97, 57, 10, 5, b) + E(167, 57, 10, 5, b),
    jig: box(42, 40, 100, 12, 49) + loop(6, (i) => E(77 + i * 14, 34 + i * 7, 5, 3, a)),
    fit: P('M70 98V17h75v81H70Z', c) + P('M70 17l38 14v76l-38-9Z', b) + box(119, 64, 30, 30, 40),
    nest: box(54, 52, 75, 21, 65) + P('M82 47l49 24 10-5-49-24Z', a) + P('M108 35l44 22 7-4-44-22Z', b),
    cut:
      P('M44 22h152v76H44Z', c) +
      P('M45 23h42v74H45ZM89 23h60v33H89ZM152 23h43v50h-43Z', b) +
      P('M89 58h60v39H89Z'),
    mount:
      box(43, 50, 82, 9, 71) +
      [0, 1, 2, 3]
        .map((i) => E(65 + (i % 2) * 52 + (i > 1 ? 54 : 0), 51 + (i % 2) * 26 - (i > 1 ? 27 : 0), 5, 3, a))
        .join(''),
    doctor:
      box(60, 47, 42, 41, 46) +
      E(141, 50, 30, 30, c) +
      P('M162 71l23 23', 'none', 9) +
      P('M126 51h9l5-13 6 22 5-9h7'),
    floor:
      P('M50 20h140v80H50V20Zm70 0v45m70-5h-45M50 72h38', 'none', 5) + P('M160 91h-23V68a23 23 0 0123 23Z', b),
    style:
      box(44, 53, 95, 8, 49) + loop(6, (i) => box(58 + i * 11, 14 + i * 6, 10, 44, 28)) + E(150, 60, 15, 21, b),
    cable: loop(
      4,
      (i) =>
        P('M' + (56 + i * 17) + ' 22v27q0 34 42 34h32', 'none', 9) +
        P('M' + (56 + i * 17) + ' 22v27q0 34 42 34h32', 'none', 5).replace(
          'stroke-width',
          'stroke="' + c + '" stroke-width',
        ),
    ),
    acoustic: [53, 145]
      .map(
        (x) => P('M' + x + ' 20h43v80h-43Z', b) + E(x + 21, 40, 9) + E(x + 21, 73, 16) + E(x + 21, 73, 6, 6, a),
      )
      .join(''),
    panel:
      P('M44 24h152v72H44Z', c) +
      E(83, 60, 26, 26, b) +
      P('M83 60l10-17', 'none', 4) +
      loop(3, (i) => E(131 + i * 21, 46, 7, 7, a) + E(131 + i * 21, 74, 7, 7, b)),
    gearbox: [90, 151]
      .map(
        (x, i) =>
          E(x, 60, 36 - i * 11, 36 - i * 11, b) +
          E(x, 60, 10) +
          loop(
            12,
            (j) =>
              '<g transform="translate(' +
              x +
              ' 60) rotate(' +
              j * 30 +
              ')">' +
              P('M-5 ' + (i ? 23 : 34) + 'v6h10v-6', b) +
              '</g>',
          ),
      )
      .join(''),
    puzzle: P('M61 21h54v25c-20-9-20 22 0 14v35H61Z', b) + P('M122 26h54v74h-54V65c-20 9-20-22 0-14Z', c),
    filament:
      E(150, 58, 34, 42, b) +
      P('M91 17h57q44 37 0 81H91Z', b) +
      loop(7, (i) => P('M' + (99 + 7 * i) + ' 17q43 38 0 81')) +
      E(91, 58, 34, 42, c) +
      E(91, 58, 11, 15, a),

    forge:
      box(63, 50, 55, 25, 57) +
      P('M74 50l44 21 45-21-44-22Z', b) +
      P('M77 51l42 -14 41 14M119 37v33M95 43l41 19M99 62l42-21', c, 3),
    room:
      box(55, 66, 49, 8, 76) +
      P('M55 66V26l49 24v40ZM55 26l76-23v38L55 66Z', b) +
      P('M69 30l32-10v20L69 50Zm16-5v20', c) +
      box(93, 55, 34, 17, 27) +
      box(115, 75, 16, 10, 23),
    measure:
      '<g transform="rotate(-23 118 61)">' +
      P('M57 44H179V78H57Z', c) +
      loop(25, (i) => P('M' + (58 + i * 5) + ' 44v' + (i % 5 ? 10 : 19), 'none', 1.5)) +
      P('M57 86v8m0-4h122m0-4v8M65 90l7-3v6Z', a) +
      '</g>',
    formcast: loop(12, (i) => {
      let x = 19 + Math.pow(Math.sin(i * 0.49), 2) * 25
      return E(120 + 6 * Math.sin(i * 0.48), 94 - i * 6.6, x, x * 0.31, i % 3 ? b : c)
    }),
    prep:
      box(54, 83, 62, 5, 68) +
      P('M65 80V18h105v60M74 79V28h87v50M74 41h87', c) +
      P('M104 32h32v18l-16 12-16-12Z', b) +
      box(96, 75, 23, 12, 24),
    trace:
      P('M60 39V22h21m78 0h21v17m0 43v17h-21M81 99H60V82') +
      P('M78 47L146 32Q177 33 161 61L101 89Q63 90 78 47Z', b) +
      E(95, 67, 11) +
      E(149, 48, 8),
    cabinet:
      P('M77 14H163V103H77ZM119 14v89M77 42h86M77 71h86', c) +
      loop(3, (j) =>
        loop(4, (i) =>
          P(
            'M' +
              (83 + i * 8 + (j % 2) * 42) +
              ' ' +
              (41 + 29 * j) +
              'v-' +
              (16 + i * 2) +
              'h6v' +
              (16 + i * 2) +
              'Z',
            b,
          ),
        ),
      ),
    blueprint:
      P('M64 18h112v86H64ZM72 26h96v37h-46V26m0 37v32H72V26', c) +
      P('M50 18v86m-6-86h12m-12 86h12M180 89l-44 17 44-46Z', b),
    light: loop(
      3,
      (i) =>
        P('M' + (93 + 27 * i) + ' 12v25M' + (80 + 27 * i) + ' 63l13-26 13 26Z', c) +
        E(93 + 27 * i, 64, 13, 4, b) +
        P('M' + (93 + 27 * i) + ' 76v14m-9-12-5 9m23-9 5 9'),
    ),
    cost:
      loop(5, (i) => E(101, 87 - i * 10, 43, 14, i === 4 ? c : b)) +
      E(101, 47, 19, 6, b) +
      E(149, 75, 26, 26, c) +
      P('M157 64q-20-6-17 4t17 9q7 16-18 10m10-33v42'),
    boxfit:
      box(60, 59, 59, 28, 60) + box(61, 38, 28, 20, 30) + box(91, 53, 28, 20, 30) + box(93, 24, 28, 19, 28),
    shelf: loop(
      6,
      (i) =>
        '<g transform="translate(' +
        (66 + i * 17) +
        ' 97) rotate(' +
        (i === 5 ? 15 : 0) +
        ')">' +
        P('M0 0v-' + (54 + (i % 3) * 11) + 'h14V0Z', i % 2 ? b : c) +
        P('M0-10h14M0-15h14') +
        '</g>',
    ),
    line:
      P('M63 92L94 35 109 57 128 18 179 92ZM93 37l21 54 14-73 12 48 12-9M63 92h116', c) + E(83, 30, 10, 10, b),
    relief: loop(10, (i) =>
      P(
        'M' + (60 + i * 3) + ' ' + (78 - i * 4) + 'q15-35 41-11t44-7t34-4l-4 22q-37 10-55 2t-56 9Z',
        i % 2 ? c : b,
        1.4,
      ),
    ),
    shadow:
      loop(4, (i) => P('M' + (56 + i * 13) + ' ' + (35 - i * 5) + 'l77 6v65l-77-6Z', i === 3 ? c : b)) +
      E(147, 44, 9, 9, b) +
      P('M96 84l27-37 12 21 9-8 28 29Z', b),
    pattern: loop(3, (j) =>
      loop(4, (i) =>
        P('M' + (57 + 29 * i + (j % 2) * 14) + ' ' + (34 + j * 24) + 'l7-13h15l7 13-7 13h-15Z', i % 2 ? b : c),
      ),
    ),
    terrain: loop(
      10,
      (i) =>
        '<g transform="translate(120 60) scale(' +
        (1 - i * 0.09) +
        ')">' +
        P('M-64 15Q-78-18-31-22Q-8-56 24-38T55-4Q87 17 34 29Q14 53-20 37T-64 15Z', i % 2 ? b : c) +
        '</g>',
    ),
    mold: box(41, 57, 34, 23, 42) + box(120, 57, 34, 23, 42) + E(79, 55, 18, 10, b) + E(157, 55, 18, 10, b),
    circuit:
      P('M35 60h45l6-11 12 22 13-22 13 22 13-22 13 22 8-11h46M53 60V26h131v34M53 60v32h131V60') +
      E(53, 60, 5, 5, b) +
      E(184, 60, 5, 5, b) +
      P('M103 18h34v16h-34ZM103 85h34v14h-34Z', b),
    litho:
      P('M83 31L120 46V106L83 89Z', b) +
      P('M120 46L157 31V89L120 106Z', b) +
      P('M83 31L120 16L157 31L120 46Z') +
      P('M90 42L113 51V95L90 85ZM127 51L150 42V85L127 95Z', 'none', 1.4) +
      P('M90 78l7-15 6 9 10-17M127 84l8-20 6 6 9-15', 'none', 1.4) +
      E(143, 54, 3.4, 3.4, c),
    lantern:
      P('M88 36q32-58 64 0M82 34h76l12 15-8 51H78l-9-51Z', b) +
      P('M69 49h101M94 50v50m50 0V50M118 55l6 13 12 4-12 6-6 14-5-14-12-6 12-4Z', c),
    vocal:
      waves(60) +
      P('M97 54q0 30 23 30t23-30M120 84v18m-15 0h30', c) +
      P('M105 39a15 15 0 0130 0v19a15 15 0 01-30 0Z', b),
    rhythm: P('M83 99l22-80h30l22 80Z', c) + P('M96 53h46l15 46H83ZM118 87L84 16', b) + E(102, 52, 6, 6, c),
    partwright:
      loop(5, (i) => P('M47 ' + (38 + i * 11) + 'h146', 'none', 1)) +
      P('M100 74V29L151 20V66M100 39l51-9', b) +
      E(90, 78, 10, 7, a) +
      E(141, 69, 10, 7, a),
  }
  return (
    '<svg viewBox="0 0 240 120" aria-hidden="true" style="background:#' +
    bg +
    '" fill="none" stroke="' +
    a +
    '" stroke-linejoin="round" stroke-linecap="round" stroke-width="2"><g opacity=".09" stroke-width=".75">' +
    loop(26, (i) => '<path d="M' + i * 10 + ' 0v120M0 ' + i * 10 + 'h240"/>') +
    '</g>' +
    designs[id] +
    '</svg>'
  )
}
function draw() {
  $('.tidehall-feature').hidden = !!(q || only || cat)
  const list = catalog.filter(
    ([id, n, g, d]) =>
      (!cat || cat === g) &&
      (!only || faves.has(id)) &&
      (n + ' ' + d + ' ' + groups[g]).toLowerCase().includes(q),
  )
  $('.filters').innerHTML = groups
    .map((g, i) => '<button data-cat="' + i + '" class="' + (cat === i ? 'on' : '') + '">' + g + '</button>')
    .join('')
  $('#cards').innerHTML =
    list
      .map(
        ([id, n, g, d, icon, path]) =>
          '<article><a href="' +
          (id === 'figure'
            ? './apps/formcast/figures.html'
            : path
              ? './apps/' + path + '/index.html'
              : './workshop/index.html#' + id) +
          '"><div class="art">' +
          art(
            id,
            catalog.findIndex((t) => t[0] === id),
          ) +
          '</div><div class="blurb"><small class="mono">' +
          groups[g] +
          '</small><h2>' +
          n +
          '</h2><p>' +
          d +
          '</p><div>Open tool ' +
          ic('arrow-up-right', 16) +
          '</div></div></a><button class="fav ' +
          (faves.has(id) ? 'picked' : '') +
          '" data-fav="' +
          id +
          '" aria-label="Toggle favorite ' +
          n +
          '" aria-pressed="' +
          faves.has(id) +
          '">' +
          ic('star', 16) +
          '</button></article>',
      )
      .join('') ||
    '<section><h2>' +
      (only ? 'No matching favorites' : 'No tools found') +
      '</h2><p>Try another search or category.</p></section>'
  $('#total').textContent = list.length + ' of ' + catalog.length + ' tools'
  $('#favs').classList.toggle('on', only)
}
document.onclick = (e) => {
  let b = e.target.closest('button')
  if (!b) return
  if (b.dataset.cat) {
    cat = +b.dataset.cat
    only = false
  } else if (b.dataset.fav) {
    let id = b.dataset.fav
    faves.has(id) ? faves.delete(id) : faves.add(id)
    localStorage.studioFavorites = JSON.stringify([...faves])
  } else if (b.id === 'favs') {
    only = !only
    cat = 0
  }
  draw()
}
$('input').oninput = (e) => {
  q = e.target.value.toLowerCase().trim()
  draw()
}
onkeydown = (e) => {
  if (e.key === '/' && document.activeElement !== $('input')) {
    e.preventDefault()
    $('input').focus()
  }
}
draw()

let recent = JSON.parse(localStorage.studioRecent || '[]')
  .map((id) => catalog.find((v) => v[0] === id))
  .filter(Boolean)
  .slice(0, 4)
if (recent.length) {
  let el = document.createElement('div')
  el.className = 'row recent'
  el.innerHTML =
    '<small>Recent</small>' +
    recent.map((v) => '<a class="btn" href="' + (v[0] === 'tidehall' ? './apps/tidehall/' : './workshop/index.html#' + v[0]) + '">' + v[1] + '</a>').join('')
  $('.filters').before(el)
}
document.documentElement.classList.toggle('dark', localStorage.shelfDark === '1')
$('#theme').onclick = () =>
  (localStorage.shelfDark = document.documentElement.classList.toggle('dark') ? '1' : '0')
