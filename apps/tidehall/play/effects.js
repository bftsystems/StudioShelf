// One transparent, non-interactive layer. All coordinates are local to the
// felt, using the same landing places as the cards (including safe-area insets).
import { el } from './text.js'

const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const ease = (t) => 1 - (1 - t) ** 3
const mana = { W: '#ffe89e', U: '#64cbff', B: '#cb91ff', R: '#ff884f', G: '#70ebb1' }
const colors = {
  draw: '#bde8ff',
  turn: '#ffda88',
  tap: '#fff2bb',
  untap: '#87cfff',
  mana: '#ffda84',
  land: '#e8d6a6',
  cast: '#70e8ff',
  ability: '#afa3ff',
  target: '#ffda8e',
  release: '#9adeff',
  enter: '#ffdb8b',
  token: '#ffd36e',
  counter: '#9fffee',
  attack: '#ff854b',
  block: '#85daff',
  hit: '#ff6a4a',
  wound: '#ff8d55',
  heal: '#6dffbd',
  fall: '#ff9663',
  exile: '#ca91ff',
  win: '#ffda88',
}
const duration = { draw: 425, tap: 245, untap: 340, mana: 530, attack: 475, block: 495, target: 560, fall: 620, exile: 690, release: 380, turn: 850, win: 1400 }
const delay = { target: 145, land: 140, enter: 145, cast: 80, block: 35 }
const paths = new Set(['attack', 'block', 'mana', 'draw', 'cast', 'ability', 'target'])
export const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
function glow(g, x, y, r, color, strength) {
  const gradient = g.createRadialGradient(x, y, 0, x, y, r)
  gradient.addColorStop(0, '#fffde8')
  gradient.addColorStop(0.13, color)
  gradient.addColorStop(1, color + '00')
  g.globalAlpha = clamp(strength)
  g.fillStyle = gradient
  g.fillRect(x - r, y - r, r * 2, r * 2)
}
function star(g, x, y, r, color) {
  g.fillStyle = color
  g.beginPath()
  g.moveTo(x, y - r)
  for (let i = 1; i < 8; i++) {
    const a = (i * TAU) / 8
    const size = i % 2 ? r * 0.25 : r
    g.lineTo(x + Math.sin(a) * size, y - Math.cos(a) * size)
  }
  g.closePath()
  g.fill()
}
function arc(g, r, start, end, color, w, alpha) {
  g.globalAlpha = clamp(alpha)
  g.strokeStyle = color
  g.lineWidth = w
  g.beginPath()
  g.arc(0, 0, r, start, end)
  g.stroke()
}

// Narrow at the tail, bright at the head. Sweep a quadratic arc using a
// perpendicular displacement so the trail curves in both screen orientations.
function trail(g, { from: a, to: b, kind, color }, t) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dist = Math.hypot(dx, dy)
  if (dist < 12) return
  const bend = Math.min(85, dist * (kind === 'attack' ? 0.07 : 0.2))
  const head = clamp(t * 1.52),
    tail = clamp(t * 1.52 - 0.52)
  if (tail >= 1) return
  const point = (s, offset = 0) => {
    const k = (4 * s * (1 - s) * bend + offset) / dist
    return [a.x + dx * s + dy * k, a.y + dy * s - dx * k]
  }
  const [x, y] = point(head)
  const opacity = clamp((1 - t) * 3)
  const size = kind === 'attack' ? 1.4 : kind === 'draw' ? 0.58 : 1
  for (const [width, strength, tint] of [
    [11, 0.13, color],
    [4, 0.58, color],
    [1.7, 0.95, '#fffbe6'],
  ]) {
    g.strokeStyle = tint
    let p = point(tail)
    for (let i = 1; i <= 12; i++) {
      const u = i / 12,
        q = point(tail + (head - tail) * u)
      g.globalAlpha = opacity * u * strength
      g.lineWidth = Math.max(0.3, width * u * size)
      g.beginPath()
      g.moveTo(...p)
      g.lineTo(...q)
      g.stroke()
      p = q
    }
  }
  for (let i = 0; i < 12; i++) {
    const u = (i + 0.5) / 12
    const [sx, sy] = point(tail + (head - tail) * u, Math.sin(i * 61 + t * 7) * (1 - u) * 14)
    g.globalAlpha = 0.8 * u * opacity
    star(g, sx, sy, 1 + (i % 4), color)
  }
  glow(g, x, y, 19 * size, color, opacity * 0.95)
  g.globalAlpha = opacity
  star(g, x, y, 8 * size, '#ffffff')
}
function seal(g, r, angle, color, alpha) {
  // A compass rose drawn around the arriving card.
  arc(g, r, 0, TAU, color, 1, alpha * 0.7)
  arc(g, r * 0.91, 0, TAU, color, 0.8, alpha * 0.45)
  g.save()
  g.rotate(angle)
  for (let i = 0; i < 4; i++) {
    g.rotate(TAU / 4)
    arc(g, r * 1.09, 0.11, 1.14, color, 2, alpha * 0.78)
    g.globalAlpha = alpha
    star(g, r, 0, r * 0.13, '#fff4cb')
    for (let j = 1; j < 6; j++) {
      const a = (j * TAU) / 24
      const x = Math.cos(a),
        y = Math.sin(a)
      g.strokeStyle = color
      g.lineWidth = 1.2
      g.beginPath()
      g.moveTo(x * r * 0.92, y * r * 0.92)
      g.lineTo(x * r * (j === 3 ? 0.8 : 0.87), y * r * (j === 3 ? 0.8 : 0.87))
      g.stroke()
    }
  }
  g.restore()
}
function sparks(g, r, t, color, kind) {
  const n = kind === 'win' ? 36 : kind === 'tap' || kind === 'draw' ? 5 : 13
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996
    const u = clamp(t * (1 + (i % 4) * 0.14))
    const speed = 0.45 + ((i * 73) % 13) / 15
    const travel = kind === 'exile' ? (1 - u) ** 2 : ease(u)
    const d = r * (0.32 + speed * travel)
    const x = Math.cos(a) * d,
      y = Math.sin(a) * d + (kind === 'fall' ? r * u * u : kind === 'heal' ? -r * u * 0.85 : 0)
    g.globalAlpha = (1 - u) ** 1.25
    if (kind === 'fall' || kind === 'hit' || kind === 'wound') {
      g.fillStyle = i % 2 ? color : '#ffedbe'
      g.save()
      g.translate(x, y)
      g.rotate(a + u * 2)
      g.fillRect(-2, -1, 2 + (i % 5), 1 + (i % 3))
      g.restore()
    } else star(g, x, y, (2 + (i % 5)) * (1 - u * 0.65), i % 3 ? color : '#fffbdd')
  }
}
function impact(g, e, t) {
  const { kind, color, to, soft } = e
  const radius = clamp(to.w * 0.76, 24, 94)
  const fade = clamp(t * 9) * clamp((1 - t) * 1.8)
  const r = radius * (0.5 + 0.63 * ease(t))
  g.save()
  g.translate(to.x, to.y)
  if (soft) {
    arc(g, r, 0, TAU, color, 2, fade * 0.77)
    glow(g, 0, 0, r, color, fade * 0.22)
  } else if (kind === 'hit' || kind === 'attack' || kind === 'wound') {
    g.rotate(-0.68)
    glow(g, 0, 0, r * 1.2, color, 0.64 * fade)
    for (const n of [-1, 1]) {
      g.globalAlpha = fade
      g.fillStyle = n === 1 ? '#fff2c7' : color
      g.beginPath()
      g.moveTo(-r * 1.2, n * 7)
      g.quadraticCurveTo(-r * 0.24, n * 2 - 7, r * 1.25, n * 4)
      g.quadraticCurveTo(r * 0.22, n * 5 + 4, -r * 1.2, n * 7)
      g.fill()
    }
  } else if (kind === 'block') {
    glow(g, 0, 0, r * 1.25, color, 0.54 * fade)
    g.globalAlpha = fade
    g.strokeStyle = '#d4f7ff'
    g.lineWidth = 2.4
    g.fillStyle = color + '47'
    g.beginPath()
    g.moveTo(0, -r * 0.72)
    g.lineTo(r * 0.58, -r * 0.5)
    g.quadraticCurveTo(r * 0.6, r * 0.32, 0, r * 0.74)
    g.quadraticCurveTo(-r * 0.6, r * 0.32, -r * 0.58, -r * 0.5)
    g.closePath()
    g.fill()
    g.stroke()
    star(g, 0, -r * 0.04, r * 0.34, '#efffff')
  } else if (kind === 'exile' || kind === 'fall' || kind === 'release') {
    const size = radius * (1 - 0.92 * t * t)
    glow(g, 0, 0, size, color, 0.32 * fade)
    for (let n = 0; n < 3; n++) arc(g, size * (1 + n * 0.13), t * 5 + n * 2, t * 5 + n * 2 + 1.65, color, 2 * (1 - t) + 0.5, fade)
  } else if (['cast', 'ability', 'enter', 'token', 'turn', 'win'].includes(kind)) {
    glow(g, 0, 0, r * 1.35, color, 0.25 * fade)
    seal(g, r, (kind === 'turn' ? -1 : 1) * 0.82 * ease(t), color, fade)
  } else {
    if (kind === 'land') g.scale(1.16, 0.77)
    arc(g, r, 0, TAU, color, 2, fade * 0.84)
    arc(g, r * (0.63 + 0.24 * t), 0, TAU, color, 1, fade * 0.6)
    glow(g, 0, 0, r, color, 0.34 * fade)
    if (kind === 'heal' || kind === 'counter') {
      g.globalAlpha = fade
      g.fillStyle = '#eaffea'
      g.fillRect(-r * 0.35, -2, r * 0.7, 4)
      if (!(e.delta < 0)) g.fillRect(-2, -r * 0.35, 4, r * 0.7)
    }
  }
  g.restore()
  if (!soft) {
    g.save()
    g.translate(to.x, to.y)
    sparks(g, radius, t, color, kind)
    g.restore()
  }
}

export class EffectLayer {
  constructor(host) {
    this.host = host
    this.running = []
  }
  stop() {
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0
    this.running.length = 0
    this.canvas?.remove()
    this.canvas = this.g = null
  }
  emit(cue, to, from, soft = false) {
    if (!to || !Number.isFinite(to.x + to.y + to.w) || this.running.length >= 18 || !this.host.isConnected) return
    if (!this.canvas) {
      this.canvas = el('canvas.table-effects', { 'aria-hidden': 'true' })
      const w = this.host.clientWidth,
        h = this.host.clientHeight
      if (!w || !h) return this.stop()
      const scale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2100000 / (w * h)))
      this.canvas.width = Math.ceil(w * scale)
      this.canvas.height = Math.ceil(h * scale)
      this.g = this.canvas.getContext('2d')
      if (!this.g) return this.stop()
      this.g.scale(scale, scale)
      this.g.lineCap = 'round'
      this.host.append(this.canvas)
    }
    const kind = cue.kind
    const color = mana[cue.hue] || colors[kind] || '#ffdb87'
    const start = performance.now() + (delay[kind] || 0)
    this.running.push({ kind, to, from, color, soft, start, delta: cue.delta, len: soft ? 350 : duration[kind] || 670 })
    if (!this.frame) this.frame = requestAnimationFrame(this.draw)
  }
  draw = (time) => {
    this.frame = 0
    if (!this.host.isConnected || document.hidden || reduced()) return this.stop()
    const g = this.g
    if (!g) return
    g.save()
    g.resetTransform()
    g.clearRect(0, 0, this.canvas.width, this.canvas.height)
    g.restore()
    this.running = this.running.filter((e) => time < e.start + e.len)
    if (!this.running.length) return this.stop()
    for (const e of this.running) {
      const t = (time - e.start) / e.len
      if (t < 0) continue
      const traces = !e.soft && e.from && paths.has(e.kind)
      if (traces) trail(g, e, t)
      const wait = traces ? 0.48 : 0
      if (t >= wait) impact(g, e, (t - wait) / (1 - wait))
    }
    this.frame = requestAnimationFrame(this.draw)
  }
}

// Resolve to layout coordinates instead of measuring a card while it is
// animating from another zone. A departing card uses its previous position.
export function showCues(game, cues, oldPlaces) {
  if (!cues.length || game.settings.effects === false || document.hidden || reduced()) return
  const { table, felt } = game
  if (!table.lay) return
  const points = new Map()
  const bounds = felt.getBoundingClientRect()
  function position(id, previous = false) {
    if (!id) return
    const places = previous ? oldPlaces : table.places
    const place = places?.get(id)
    if (place && !place.hide) return { x: place.x, y: place.y, w: place.w }
    if (String(id).startsWith('stack:')) {
      for (const p of places?.values() || []) if (p.item && 'stack:' + p.item.id === id && !p.hide) return { x: p.x, y: p.y, w: p.w }
    }
    if (!points.has(id)) {
      const strip = table.stripViews?.get(id)
      if (!strip || strip.node.hidden) return
      const dial = strip.life.getBoundingClientRect(),
        frame = bounds
      points.set(id, { x: dial.left + dial.width / 2 - frame.left, y: dial.top + dial.height / 2 - frame.top, w: clamp(dial.height * 1.8, 38, 86) })
    }
    return points.get(id)
  }
  const soft = game.settings.subtle === true
  const counts = new Map()
  let left = soft ? 4 : 12
  for (const cue of cues) {
    if (!left) break
    const count = counts.get(cue.kind) || 0
    if (count >= (soft ? 2 : 5)) continue
    const to = position(cue.at, cue.previous)
    if (!to) continue
    const from = cue.library ? table.anchor(cue.library, 'library') : position(cue.from)
    game.effects.emit(cue, to, from, soft)
    counts.set(cue.kind, count + 1)
    left--
  }
}
