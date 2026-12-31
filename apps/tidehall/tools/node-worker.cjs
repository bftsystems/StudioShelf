// Stands in for a browser's worker when the checks run in Node.
const { parentPort, workerData } = require('node:worker_threads')
const fs = require('node:fs')
const vm = require('node:vm')
const { fileURLToPath } = require('node:url')
const run = (url) => {
  const filename = fileURLToPath(url)
  return vm.runInThisContext(fs.readFileSync(filename, 'utf8'), { filename })
}
globalThis.self = globalThis
globalThis.postMessage = (m) => parentPort.postMessage(m)
globalThis.importScripts = run
parentPort.on('message', (data) => self.onmessage({ data }))
run(workerData)
