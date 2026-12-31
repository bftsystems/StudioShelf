// Card sounds made on the spot, so there is nothing to download.
import { read, save } from './text.js'
let ctx = null,
  noise = null
export const sound = { on: read('th2:sound', true) }
export function setSound(on) {
  sound.on = on
  save('th2:sound', on)
}
function audio() {
  if (!sound.on) return null
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume()
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
      const d = noise.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    }
    return ctx
  } catch {
    return null
  }
}
// A short breath of filtered noise: card on card, card on cloth.
function brush(at, { len = 0.07, from = 2600, to = 900, gain = 0.16, q = 0.8 }) {
  const s = ctx.createBufferSource(),
    f = ctx.createBiquadFilter(),
    g = ctx.createGain()
  s.buffer = noise
  s.loop = true
  f.type = 'bandpass'
  f.Q.value = q
  f.frequency.setValueAtTime(from, at)
  f.frequency.exponentialRampToValueAtTime(to, at + len)
  g.gain.setValueAtTime(0, at)
  g.gain.linearRampToValueAtTime(gain, at + 0.006)
  g.gain.exponentialRampToValueAtTime(0.0008, at + len)
  s.connect(f).connect(g).connect(ctx.destination)
  s.start(at, Math.random() * 0.8)
  s.stop(at + len + 0.02)
}
function tone(at, { hz = 440, len = 0.25, gain = 0.06, type = 'sine', to = hz }) {
  const o = ctx.createOscillator(),
    g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(hz, at)
  o.frequency.exponentialRampToValueAtTime(to, at + len)
  g.gain.setValueAtTime(0, at)
  g.gain.linearRampToValueAtTime(gain, at + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0006, at + len)
  o.connect(g).connect(ctx.destination)
  o.start(at)
  o.stop(at + len + 0.02)
}
const plays = {
  draw: (t) => brush(t, { len: 0.11, from: 1500, to: 4200, gain: 0.1 }),
  play: (t) => {
    brush(t, { len: 0.06, from: 3000, to: 1200, gain: 0.12 })
    brush(t + 0.055, { len: 0.09, from: 700, to: 180, gain: 0.34, q: 0.6 })
  },
  tap: (t) => brush(t, { len: 0.05, from: 2400, to: 1300, gain: 0.1 }),
  shuffle: (t) => {
    for (let i = 0; i < 16; i++) brush(t + i * 0.034 + Math.random() * 0.01, { len: 0.035, from: 3400, to: 1700, gain: 0.05 + (i % 8) * 0.008 })
    brush(t + 0.62, { len: 0.1, from: 800, to: 240, gain: 0.26 })
  },
  hit: (t) => {
    brush(t, { len: 0.12, from: 520, to: 90, gain: 0.5, q: 0.5 })
    tone(t, { hz: 130, to: 52, len: 0.2, gain: 0.16, type: 'triangle' })
  },
  heal: (t) => {
    tone(t, { hz: 523, len: 0.24, gain: 0.04 })
    tone(t + 0.09, { hz: 784, len: 0.34, gain: 0.04 })
  },
  turn: (t) => {
    tone(t, { hz: 392, len: 0.5, gain: 0.05, type: 'triangle' })
    tone(t + 0.13, { hz: 587, len: 0.7, gain: 0.045, type: 'triangle' })
  },
  ask: (t) => tone(t, { hz: 660, len: 0.18, gain: 0.03, type: 'triangle' }),
  dice: (t) => {
    for (let i = 0; i < 7; i++) brush(t + i * i * 0.016, { len: 0.03, from: 2500 - i * 150, to: 1100, gain: 0.2 - i * 0.02, q: 2.5 })
  },
  win: (t) => [392, 494, 587, 784].forEach((hz, i) => tone(t + i * 0.13, { hz, len: 0.8, gain: 0.055, type: 'triangle' })),
  lose: (t) => [392, 330, 262].forEach((hz, i) => tone(t + i * 0.2, { hz, len: 0.8, gain: 0.05, type: 'triangle' })),
}
const last = {}
export function play(name) {
  const now = performance.now()
  if (now - (last[name] || 0) < 45) return
  last[name] = now
  if (audio()) plays[name]?.(ctx.currentTime + 0.005)
}
