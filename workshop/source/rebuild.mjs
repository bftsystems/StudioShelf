import { build } from 'esbuild'
import { copyFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
for (let [entry, target] of [
  ['lib', 'vendor'],
  ['geom', 'solid'],
]) {
  await build({
    entryPoints: [entry + '.mjs'],
    outfile: '../' + target + '.js',
    bundle: true,
    minify: true,
    format: 'iife',
    external: ['node:module', 'module'],
    define: { 'import.meta.url': 'self.location.href' },
  })
}
await copyFile('node_modules/manifold-3d/manifold.wasm', '../v/manifold.wasm')
