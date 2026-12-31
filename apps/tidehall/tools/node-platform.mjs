// Runs the rules engine in Node, for the checks. The page's own engine.js and
// worker.js are used as they are; only loading files and starting the worker differ.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import v8 from 'node:v8'
import { Worker } from 'node:worker_threads'
import { platform } from '../play/engine.js'

// Optimising the engine goes on for minutes in the background and would keep a
// finished check from ending.
v8.setFlagsFromString('--liftoff-only')

platform.read = async (url) => new Uint8Array(fs.readFileSync(fileURLToPath(url)))
platform.isolated = () => true
platform.roomy = () => false
platform.spawn = (url) => {
  const worker = new Worker(new URL('node-worker.cjs', import.meta.url), { workerData: url, argv: ['--serve'] })
  const page = { postMessage: (m) => worker.postMessage(m), terminate: () => worker.terminate() }
  worker.on('message', (data) => page.onmessage?.({ data }))
  worker.on('error', (e) => page.onerror?.({ message: e.stack || String(e) }))
  return page
}
