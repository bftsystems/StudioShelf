// Loads the rules engine and its card data, and runs one game at a time in a
// worker. See worker.js for how messages travel.
import { fold, front, shardOf } from './names.js'
import { version, enginePath } from './release.js'

const here = new URL('../', import.meta.url)
export const files = {
  worker: new URL('play/worker.js?v=' + version, here).href,
  // The version makes a kept copy safe to use: a new engine has a new address.
  launcher: new URL(enginePath + 'forge.js?v=' + version, here).href,
  wasm: new URL(enginePath + 'forge.bin?v=' + version, here).href,
  tail: new URL(enginePath + 'forge-tail.bin?v=' + version, here).href,
  cards: new URL(enginePath + 'cards.bin?v=' + version, here).href,
  common: new URL(enginePath + 'common.bin?v=' + version, here).href,
}
// Replaced by the tests, which run the same code in Node.
export const platform = {
  async read(url, progress) {
    const r = await fetch(url)
    if (!r.ok) throw Error('Could not download the rules engine (' + r.status + ').')
    if (!r.body?.getReader) return new Uint8Array(await r.arrayBuffer())
    const chunks = []
    let size = 0
    const reader = r.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      size += value.length
      progress?.(size)
    }
    const all = new Uint8Array(size)
    let at = 0
    for (const c of chunks) {
      all.set(c, at)
      at += c.length
    }
    return all
  },
  spawn: (url) => new Worker(url),
  isolated: () => self.crossOriginIsolated === true && typeof SharedArrayBuffer === 'function',
  /** Is there room for a second copy of a running game? Phones are better off without. */
  roomy: () => (navigator.hardwareConcurrency || 2) >= 4 && (navigator.deviceMemory || 8) >= 8 && !matchMedia('(pointer: coarse)').matches,
}

// Garbage-collected WebAssembly: Chrome 119, Firefox 120, Safari 18.2.
const modernWasm = () => {
  try {
    return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 95, 1, 120, 0]))
  } catch {
    return false
  }
}
export function blocker() {
  if (typeof WebAssembly !== 'object' || !modernWasm()) return 'old'
  if (typeof DecompressionStream !== 'function') return 'old'
  if (!platform.isolated()) return 'isolation'
  return ''
}

const unzip = (bytes) => new Response((bytes instanceof Blob ? bytes : new Blob([bytes])).stream().pipeThrough(new DecompressionStream('gzip')))
const sizes = { wasm: 6.94e6, tail: 6.94e6, cards: 6.18e6, common: 0.07e6 }
let pack = null,
  raw
export function cardPack(progress) {
  return (raw ||= platform.read(files.cards, progress).catch((e) => {
    raw = null
    throw e
  }))
}
const listeners = new Set()
const got = { wasm: 0, tail: 0, cards: 0, common: 0 }
const share = () => {
  const total = sizes.wasm + sizes.tail + sizes.cards + sizes.common
  const now = Object.keys(sizes).reduce((s, k) => s + Math.min(got[k], sizes[k]), 0)
  return now / total
}
/** Downloads everything once. Safe to call early and as often as you like. */
export function prepare(progress) {
  if (progress) {
    listeners.add(progress)
    progress(share())
  }
  pack ||= (async () => {
    const read = (k) =>
      platform.read(files[k], (n) => {
        got[k] = n
        for (const f of listeners) f(share())
      })
    const [wasm, tail, cards, common] = await Promise.all([
      read('wasm'),
      read('tail'),
      cardPack((n) => {
        got.cards = n
      }),
      read('common'),
    ])
    const packed = new Blob([wasm, tail])
    const module = await WebAssembly.compile(await unzip(packed).arrayBuffer())
    const head = new DataView(cards.buffer, cards.byteOffset, cards.byteLength)
    if (String.fromCharCode(...cards.subarray(0, 4)) !== 'TDH1') throw Error('The card data did not download correctly.')
    const count = head.getUint32(4, true)
    const shards = []
    let at = 8 + 4 * count
    for (let i = 0; i < count; i++) {
      const n = head.getUint32(8 + 4 * i, true)
      shards.push([at, at + n])
      at += n
    }
    const base = await unzip(common).json()
    base.text = base.files.map(([f, t]) => f + '\0' + t + '\0').join('')
    delete base.files
    return { module, cards, shards, base }
  })()
  pack.catch(() => (pack = null))
  return pack.finally(() => progress && listeners.delete(progress))
}

/** Finds the scripts for these cards. Names the engine does not know come back in `missing`. */
export async function findCards(names) {
  const { cards, shards } = await prepare()
  const wanted = new Map()
  for (const name of names) {
    const key = fold(front(name))
    if (key) wanted.set(key, name)
  }
  const byShard = new Map()
  for (const key of wanted.keys()) {
    const s = shardOf(key)
    byShard.set(s, [...(byShard.get(s) || []), key])
  }
  const found = new Map()
  await Promise.all(
    [...byShard].map(async ([s, keys]) => {
      const text = await unzip(cards.subarray(...shards[s])).text()
      const want = new Set(keys)
      for (const row of text.split('\x02')) {
        const key = row.slice(0, row.indexOf('\x01'))
        if (!want.has(key)) continue
        const [, file, set, line, script, others] = row.split('\x01')
        found.set(key, {
          file,
          set: set === '' ? -1 : Number(set),
          line,
          script,
          name: script.match(/^Name:(.*)$/m)[1].trim(),
          others: others ? others.split('\x03') : [],
        })
      }
    }),
  )
  return { found, missing: [...wanted].filter(([key]) => !found.has(key)).map(([, name]) => name) }
}

/** What kind of card each one is, by the engine's own data: "Creature Merfolk Scout". */
export async function typeLines(names) {
  const { found } = await findCards(names)
  const out = new Map()
  for (const n of names) {
    const t = found.get(fold(front(n)))?.script.match(/^Types:(.*)$/m)?.[1]
    if (t) out.set(n, t)
  }
  return out
}

// Kept for the next start: a take-back needs exactly the same files again.
let last = { key: '' }
function assetsFor(names) {
  const key = names.join('\n')
  if (last.key !== key) {
    last = { key, files: gather(names) }
    last.files.catch(() => (last = { key: '' }))
  }
  return last.files
}
/** The files the engine reads at start: shared data, this game's cards and their sets. */
async function gather(names) {
  const { base } = await prepare()
  const { found, missing } = await findCards(names)
  if (missing.length) throw Error('The rules engine does not know: ' + missing.join(', '))
  // Cards these can bring into the game, and what those can bring in turn.
  for (let round = 0, ask = found; round < 3 && ask.size; round++) {
    const wanted = [...ask.values()].flatMap((c) => c.others).filter((n) => !found.has(fold(n)))
    ask = wanted.length ? (await findCards([...new Set(wanted)])).found : new Map()
    for (const [key, card] of ask) found.set(key, card)
  }
  const lines = new Map()
  const parts = [base.text]
  for (const { file, set, line, script } of found.values()) {
    parts.push(file, '\0', script, '\0')
    if (set >= 0) lines.set(set, [...(lines.get(set) || []), line])
    else lines.set(-1, [...(lines.get(-1) || []), lines.size + 1 + ' C ' + script.match(/^Name:(.*)$/m)[1].trim()])
  }
  base.sets.forEach(([file, head], i) => {
    const cards = lines.get(i)
    parts.push(file, '\0', head + (cards ? '\n[cards]\n' + cards.join('\n') + '\n' : ''), '\0')
  })
  if (lines.has(-1))
    parts.push('res/editions/Tidehall.txt\0[metadata]\nCode=TDH\nDate=1993-08-05\nName=Tidehall\nType=Other\n\n[cards]\n' + lines.get(-1).join('\n') + '\n\0')
  return { text: parts.join(''), found }
}

const encoder = new TextEncoder()
/** One running game. `people` seats come first; the engine plays the others itself. */
export class Game {
  constructor({ onMessage, onOver, onCrash, onLog, onPulse }) {
    Object.assign(this, { onMessage, onOver, onCrash, onLog, onPulse })
    this.seats = []
    this.dead = false
  }
  async start(request, people) {
    const names = request.players.flatMap((p) => [...p.deck, ...(p.sideboard || [])].map((c) => c.name).concat(p.commanderNames))
    const [{ module }, assets] = await Promise.all([prepare(), assetsFor(names)])
    if (this.dead) return
    // Send the engine's own spelling of each name.
    const spell = (n) => assets.found.get(fold(front(n)))?.name || n
    const players = request.players.map((p) => ({
      ...p,
      deck: p.deck.map((c) => ({ ...c, name: spell(c.name) })),
      sideboard: (p.sideboard || []).map((c) => ({ ...c, name: spell(c.name) })),
      commanderNames: p.commanderNames.map(spell),
    }))
    const worker = (this.worker = platform.spawn(files.worker))
    worker.onerror = (e) => {
      e.preventDefault?.()
      this.#crash({ message: e.message || 'The rules engine stopped.' })
    }
    worker.onmessage = ({ data }) => {
      if (this.dead) return
      if (data.type === 'ready')
        worker.postMessage({
          type: 'start',
          launcher: files.launcher,
          module,
          assets: assets.text,
          request: { ...request, players },
          people,
        })
      else if (data.type === 'seats') this.seats = data.buffers.map((b) => ({ signal: new Int32Array(b, 0, 2), data: new Uint8Array(b, 8) }))
      else if (data.type === 'message') this.onMessage(data.seat, JSON.parse(data.json), data.looks)
      else if (data.type === 'pulse') this.onPulse?.(data.looks)
      else if (data.type === 'log') this.onLog?.(data.level, data.text)
      else if (data.type === 'over') this.onOver?.()
      else if (data.type === 'crash') this.#crash(data)
    }
  }
  #crash(e) {
    if (this.dead) return
    this.stop()
    this.onCrash?.(e)
  }
  #write(seat, message) {
    const s = this.seats[seat]
    const bytes = encoder.encode(JSON.stringify(message))
    if (!s || bytes.length > s.data.length) throw Error('That answer could not be delivered.')
    Atomics.store(s.signal, 1, bytes.length)
    s.data.set(bytes)
    Atomics.store(s.signal, 0, 2)
    Atomics.notify(s.signal, 0)
  }
  answer(seat, promptId, type, output) {
    this.#write(seat, { kind: 'response', promptId, action: { type, output } })
  }
  /** Conceding is allowed at any question put to that seat. */
  directive(seat, directive) {
    this.#write(seat, { kind: 'directive', directive })
  }
  stop() {
    this.dead = true
    this.worker?.terminate()
    this.worker = null
  }
}
