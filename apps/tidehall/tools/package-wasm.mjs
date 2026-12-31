// Remove only the optional debug names. Store the compressed module in two
// equally sized parts for the static host. Always publish them together.
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
const wasm = readFileSync(process.argv[2])
if (!WebAssembly.validate(wasm)) throw Error('Invalid input module')
let at = 8
const parts = [wasm.subarray(0, at)]
function length() {
  let n = 0
  for (let i = 0; i < 5; ++i) {
    const b = wasm[at++]
    n += (b & 127) * 128 ** i
    if (b < 128) return n
  }
  throw Error('Invalid section size')
}
while (at < wasm.length) {
  const start = at
  const id = wasm[at++]
  const size = length()
  const end = at + size
  let name = ''
  if (id === 0) {
    const n = length()
    name = wasm.toString('utf8', at, at + n)
  }
  if (name !== 'name') parts.push(wasm.subarray(start, end))
  at = end
}
const module = Buffer.concat(parts)
if (!WebAssembly.validate(module)) throw Error('Invalid packaged module')
const bytes = gzipSync(module, { level: 9 })
const mid = Math.ceil(bytes.length / 2)
writeFileSync(new URL('../engine/forge.bin', import.meta.url), bytes.subarray(0, mid))
writeFileSync(new URL('../engine/forge-tail.bin', import.meta.url), bytes.subarray(mid))
console.log('Compressed WebAssembly size', bytes.length)
