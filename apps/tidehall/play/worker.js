// Runs one game of the Forge rules engine. A classic worker on purpose: the
// engine's launcher is a plain script that has to be loaded with importScripts.
// The engine blocks this thread for the whole game, so answers arrive through a
// shared buffer per seat. Messages going out use postMessage, which still works
// while the thread is blocked and keeps running when the tab is in the background.
'use strict'
const SEAT_BYTES = 4 * 1024 * 1024
const post = (type, data) => self.postMessage({ type, ...data })
for (const level of ['log', 'warn', 'error'])
  console[level] = (...args) => post('log', { level, text: args.map(String).join(' ').slice(0, 2000) })

const seats = []
// The computers look at the clock for every card they consider. Counting that
// tells the page how much they did since anybody was last asked something.
let looks = 0
const wake = Atomics.notify.bind(Atomics)
// The engine writes a message, sets the signal to 4 (more) or 1 (last), then notifies. Pass the text
// on at that moment and mark it read, so nobody has to poll the buffer.
Atomics.notify = (array, index, count) => {
  const seat = seats.findIndex((s) => s.signal.buffer === array.buffer)
  const state = seat >= 0 && Atomics.load(array, 0)
  if (state === 1 || state === 4) {
    const channel = seats[seat]
    const { signal, data, decoder } = channel
    // A large board can span buffers, including a split UTF-8 character.
    channel.json += decoder.decode(data.slice(0, Atomics.load(signal, 1)), { stream: state === 4 })
    Atomics.store(signal, 0, 3)
    if (state === 1) {
      post('message', { seat, json: channel.json, looks })
      channel.json = ''
      looks = 0
    }
  }
  return wake(array, index, count)
}

// The page compiles the engine once and hands over the module, so a rematch or
// a take-back does not compile it again. The launcher expects to fetch a file,
// so give it a stand-in and swap the module back when it asks for an instance.
function useModule(module) {
  const file = {}
  self.fetch = async () => ({ ok: true, arrayBuffer: async () => file })
  const instantiate = WebAssembly.instantiate.bind(WebAssembly)
  const counted = (imports) => {
    const now = imports.interop?.['performance.now']
    if (typeof now !== 'function') return imports
    const look = () => {
      if (++looks % 100 === 0) post('pulse', { looks })
      return now()
    }
    return { ...imports, interop: { ...imports.interop, 'performance.now': look } }
  }
  WebAssembly.instantiate = async (source, imports) =>
    source === file ? { module, instance: await instantiate(module, counted(imports)) } : instantiate(source, imports)
}

async function start({ launcher, module, assets, request, people }) {
  useModule(module)
  self.__forgeAssets = assets
  self.__forgeWasmUrl = 'forge.wasm'
  self.scriptArgs = ['--serve']
  const ready = new Promise((resolve) => (self.__forgeBootResolve = resolve))
  importScripts(launcher)
  await ready
  self.__forgeAssets = ''
  const buffers = Array.from({ length: people }, () => new SharedArrayBuffer(SEAT_BYTES))
  for (const b of buffers) seats.push({ decoder: new TextDecoder(), json: '', signal: new Int32Array(b, 0, 2), data: new Uint8Array(b, 8) })
  self.__forgeSeatSabs = buffers
  self.__forgeSab = buffers[0]
  post('seats', { buffers })
  const result = self.__forgeStartGame(JSON.stringify(request))
  const error = result && JSON.parse(String(result)).error
  if (error) throw Error(error)
  post('over', {})
}

self.onmessage = ({ data }) => {
  if (data?.type !== 'start') return
  start(data).catch((e) => post('crash', { message: String(e?.message || e), stack: String(e?.stack || '').slice(0, 6000) }))
}
post('ready', {})
