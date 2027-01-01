// Original tabletop foley. Short filtered noise, impacts and resonances, with
// one shared output stage. Voice chat is an independent WebRTC stream.
import { read, save } from './text.js'

const clamp = (n) => Math.min(100, Math.max(0, Number(n) || 0))
export const sound = {
  on: read('th2:sound', true),
  volume: clamp(read('th3:volume', 68)),
  alerts: clamp(read('th3:alerts', 55)),
}
let ctx, noise, master, table, alerts, bus
const active = new Set()
const last = new Map()
const level = (n) => (n / 100) ** 1.45
function adjust(node, n) {
  if (!node) return
  node.gain.cancelScheduledValues(ctx.currentTime)
  node.gain.setTargetAtTime(n, ctx.currentTime, 0.012)
}
export function setVolume(channel, value) {
  if (channel !== 'alerts' && channel !== 'volume') return
  sound[channel] = clamp(value)
  save('th3:' + channel, sound[channel])
  adjust(channel === 'alerts' ? alerts : table, level(sound[channel]))
}
export function silence() {
  for (const source of active) {
    try {
      source.stop()
    } catch {
      /* already ended */
    }
  }
  active.clear()
  last.clear()
}
export function setSound(on) {
  sound.on = on
  save('th2:sound', on)
  if (on) unlock()
  else silence()
  adjust(master, on ? 1 : 0)
}
export function unlock() {
  if (!sound.on) return false
  try {
    if (!ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext
      if (!Audio) return false
      ctx = new Audio({ latencyHint: 'interactive' })
      master = ctx.createGain()
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -14
      limiter.ratio.value = 8
      limiter.attack.value = 0.002
      limiter.release.value = 0.14
      table = ctx.createGain()
      alerts = ctx.createGain()
      table.gain.value = level(sound.volume)
      alerts.gain.value = level(sound.alerts)
      table.connect(master)
      alerts.connect(master)
      master.connect(limiter).connect(ctx.destination)
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
      const d = noise.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    }
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(() => {})
    return !!noise && ctx.state !== 'closed'
  } catch {
    return false
  }
}
function voice(src, lastNode, t, len, gain, rise = 0.006) {
  if (active.size >= 48) return
  const g = ctx.createGain()
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(gain, t + rise)
  g.gain.exponentialRampToValueAtTime(0.0002, t + len)
  g.gain.linearRampToValueAtTime(0, t + len + 0.008)
  lastNode.connect(g).connect(bus)
  active.add(src)
  src.onended = () => {
    active.delete(src)
    g.disconnect()
  }
  if (src.buffer) src.start(t, Math.random() * 0.5)
  else src.start(t)
  src.stop(t + len + 0.012)
}
function brush(t, len, from, to, gain, q = 0.85, rise) {
  const src = ctx.createBufferSource(),
    f = ctx.createBiquadFilter()
  src.buffer = noise
  src.loop = true
  f.type = 'bandpass'
  f.Q.value = q
  f.frequency.setValueAtTime(from, t)
  f.frequency.exponentialRampToValueAtTime(to, t + len)
  src.connect(f)
  voice(src, f, t, len, gain, rise)
}
function ring(t, hz, end, len, gain, rise, type = 'sine') {
  const src = ctx.createOscillator()
  src.type = type
  src.frequency.setValueAtTime(hz, t)
  src.frequency.exponentialRampToValueAtTime(end, t + len)
  voice(src, src, t, len, gain, rise)
}
function thud(t, strength = 1) {
  brush(t, 0.16, 740, 120, 0.44 * strength, 0.6)
  ring(t, 162, 54, 0.23, 0.22 * strength, 0.004, 'triangle')
}
function glass(t, hz, strength = 1) {
  ring(t, hz, hz * 1.015, 0.42, 0.088 * strength)
  ring(t, hz * 2.67, hz * 2.64, 0.22, 0.038 * strength)
  brush(t, 0.042, 4800, 2000, 0.13 * strength)
}
const sounds = {
  draw(t) {
    brush(t, 0.16, 1150, 4600, 0.18, 0.85, 0.042)
    brush(t + 0.073, 0.082, 4300, 1200, 0.11)
  },
  land(t) {
    brush(t, 0.12, 3100, 720, 0.15)
    thud(t + 0.067, 0.63)
  },
  tap: (t) => brush(t, 0.072, 2400, 980, 0.17),
  untap(t) {
    brush(t, 0.17, 620, 2300, 0.15, 1, 0.025)
    brush(t + 0.065, 0.085, 920, 2600, 0.11)
  },
  shuffle(t) {
    for (let i = 0; i < 14; i++) brush(t + i * 0.032 + Math.random() * 0.008, 0.048, 3600, 1330, 0.06 + (i % 7) * 0.012)
    thud(t + 0.49, 0.55)
  },
  mana(t, hue) {
    const hz = { W: 846, U: 670, B: 374, R: 512, G: 445 }[hue] || 593
    brush(t, 0.18, 700, 2900, 0.17, 1.7)
    ring(t, hz * 0.64, hz * 1.15, 0.24, 0.085, 0.025)
    glass(t + 0.072, hz, 0.38)
  },
  cast(t) {
    brush(t, 0.36, 330, 6250, 0.33, 1.7, 0.127)
    ring(t, 122, 572, 0.33, 0.105, 0.085)
    glass(t + 0.16, 882, 0.8)
  },
  ability(t) {
    brush(t, 0.2, 510, 3400, 0.24, 2, 0.06)
    glass(t + 0.06, 994, 0.7)
  },
  release(t) {
    brush(t, 0.25, 2900, 240, 0.16, 1.35, 0.04)
    ring(t, 396, 162, 0.24, 0.056)
  },
  enter(t) {
    brush(t, 0.28, 1800, 120, 0.34, 1.3, 0.062)
    thud(t + 0.11)
    glass(t + 0.12, 537, 0.65)
  },
  token(t) {
    brush(t, 0.23, 500, 3900, 0.16, 1.7, 0.064)
    glass(t + 0.045, 736)
  },
  counter(t) {
    glass(t, 1080, 0.75)
    brush(t + 0.03, 0.09, 920, 245, 0.14)
  },
  attack(t) {
    brush(t, 0.28, 350, 3900, 0.45, 0.86, 0.075)
    brush(t + 0.07, 0.22, 3100, 270, 0.21, 1.2, 0.045)
    ring(t, 180, 65, 0.24, 0.108, 0.045)
  },
  block(t) {
    brush(t, 0.14, 5350, 1650, 0.38)
    thud(t, 0.75)
    glass(t, 632, 1.1)
    ring(t, 1364, 1304, 0.35, 0.045)
  },
  hit(t) {
    thud(t, 1.3)
    brush(t + 0.028, 0.19, 2200, 162, 0.24)
  },
  heal(t) {
    brush(t, 0.44, 950, 3600, 0.115, 1, 0.105)
    ring(t, 457, 810, 0.54, 0.107, 0.094)
    glass(t + 0.12, 938, 0.65)
  },
  fall(t) {
    thud(t, 0.76)
    brush(t, 0.42, 3700, 105, 0.34, 1.6, 0.052)
    for (let i = 0; i < 5; i++) brush(t + 0.055 + i * 0.037, 0.08, 2100 - i * 220, 380, 0.105)
  },
  exile(t) {
    brush(t, 0.41, 2600, 98, 0.29, 2, 0.095)
    ring(t, 884, 105, 0.42, 0.1, 0.06)
  },
  turn(t) {
    glass(t, 571, 1.1)
    ring(t, 278, 281, 0.65, 0.085, 0.02)
  },
  ask: (t) => glass(t, 776),
  dice(t) {
    for (let i = 0; i < 7; i++) brush(t + i * i * 0.016, 0.043, 2500 - i * 150, 1100, 0.24 - i * 0.02, 2.5)
  },
  win(t) {
    brush(t, 0.62, 320, 5100, 0.3, 1, 0.18)
    glass(t + 0.17, 825)
    glass(t + 0.19, 556)
    thud(t + 0.17, 0.7)
  },
  lose(t) {
    thud(t, 0.8)
    brush(t, 0.62, 1320, 175, 0.32, 1.1, 0.132)
    ring(t, 240, 76, 0.59, 0.096)
  },
}
const cooldown = { mana: 135, draw: 140, hit: 120, turn: 600, enter: 160, untap: 250, ask: 900, counter: 140, cast: 105, token: 170 }
export function play(kind, hue, preview = false) {
  const name = kind === 'wound' ? 'hit' : kind
  const alert = name === 'turn' || name === 'ask'
  if (!sound.on || !Object.hasOwn(sounds, name) || !(alert ? sound.alerts : sound.volume)) return
  if (!preview && document.hidden && !alert) return
  const now = performance.now()
  if (!preview && now - (last.get(name) ?? -Infinity) < (cooldown[name] || 85)) return
  if (!unlock()) return
  if (!preview) last.set(name, now)
  bus = alert ? alerts : table
  sounds[name](ctx.currentTime + 0.006, hue)
}
// One confirmation per action type. A whole army blocking together should
// sound like one clash, not a dozen copies of the same impact.
export function playCues(cues) {
  const kinds = new Map()
  for (const cue of cues) if (!cue.silent && !kinds.has(cue.kind)) kinds.set(cue.kind, cue.hue)
  if (kinds.has('turn')) play('turn')
  let budget = 3
  for (const name of [
    'hit',
    'heal',
    'block',
    'attack',
    'wound',
    'cast',
    'enter',
    'exile',
    'fall',
    'token',
    'mana',
    'counter',
    'ability',
    'land',
    'draw',
    'release',
    'untap',
    'tap',
  ]) {
    if (!kinds.has(name) || (name === 'wound' && kinds.has('hit'))) continue
    play(name, kinds.get(name))
    if (--budget === 0) break
  }
}
