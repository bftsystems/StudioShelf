// Run with: node apps/cylindrical-lithophane/checks.mjs
// Builds many shapes and checks that every file is one sealed, printable solid.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const S = createRequire(import.meta.url)('./shapes.js')

/** Every edge of a sealed solid is shared by exactly two triangles that run it in opposite directions. */
export function sealed(file) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  const n = view.getUint32(80, true)
  assert.equal(file.byteLength, 84 + 50 * n)
  const ids = new Map()
  const edges = new Map()
  let flat = 0
  let volume = 0
  let steep = 0
  const pts = []
  for (let i = 0; i < n; i++) {
    const at = 84 + 50 * i + 12
    const v = []
    const p = []
    for (let k = 0; k < 3; k++) {
      const q = [0, 4, 8].map((o) => view.getFloat32(at + 12 * k + o, true))
      const key = q.join()
      if (!ids.has(key)) ids.set(key, ids.size), pts.push(q)
      v.push(ids.get(key))
      p.push(q)
    }
    if (new Set(v).size < 3) flat++
    for (let k = 0; k < 3; k++) {
      const key = v[k] * 4194304 + v[(k + 1) % 3]
      edges.set(key, (edges.get(key) || 0) + 1)
    }
    const [a, b, c] = p
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6000
    const u = b.map((x, k) => x - a[k])
    const w = c.map((x, k) => x - a[k])
    const m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const area = Math.hypot(...m) / 2
    const lowest = Math.min(a[2], b[2], c[2])
    if (area > 0 && m[2] / 2 / area < -Math.sin((47 * Math.PI) / 180) && lowest > 0.05) steep += area
  }
  let open = 0
  for (const [key, times] of edges) {
    const a = Math.floor(key / 4194304)
    const b = key % 4194304
    if (times !== 1 || edges.get(b * 4194304 + a) !== 1) open++
  }
  // Pieces that hang together.
  const parent = pts.map((_, i) => i)
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  for (const key of edges.keys()) parent[find(Math.floor(key / 4194304))] = find(key % 4194304)
  const pieces = new Set(pts.map((_, i) => find(i))).size
  const size = [0, 1, 2].map((k) => Math.max(...[0].map(() => pts.reduce((m, p) => Math.max(m, p[k]), -1e9))) - pts.reduce((m, p) => Math.min(m, p[k]), 1e9))
  return { n, open, flat, volume, steep, pieces, size, low: pts.reduce((m, p) => Math.min(m, p[2]), 1e9) }
}

const defaults = { min: 0.8, max: 3.2, frame: 4, relief: 'out', detail: 'draft', gap: 0.3, faces: [] }
const wave = (lay) => lay.faces.map((f) => Float32Array.from({ length: (f.cols + 1) * (lay.rows + 1) }, (_, i) => 0.5 + 0.5 * Math.sin(i * 0.37 + f.index) * Math.cos((i % (f.cols + 1)) * 0.21)))
const bright = (lay) => lay.faces.map((f) => new Float32Array((f.cols + 1) * (lay.rows + 1)).fill(1))
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.02, `${what}: ${a} instead of ${b}`)

const P = 'photo'
const _ = 'solid'
const O = 'open'
const shapes = [
  ['box, four photos', { shape: 'box', width: 100, depth: 80, height: 120 }, [100, 80, 120]],
  ['box, one photo', { shape: 'box', width: 90, depth: 40, height: 60, faces: [P, _, _, _] }, [90, 40, 60]],
  ['box, open back', { shape: 'box', width: 90, depth: 40, height: 60, faces: [P, _, O, _] }, [90, 40, 60]],
  ['box, open front', { shape: 'box', width: 90, depth: 40, height: 60, faces: [O, P, P, _] }, [90, 40, 60]],
  ['box, two open sides', { shape: 'box', width: 90, depth: 70, height: 60, faces: [P, P, O, O] }, [90, 70, 60]],
  ['box, front only', { shape: 'box', width: 90, depth: 70, height: 60, faces: [P, O, O, O] }, [90, 3.2, 60]],
  ['box, no frame', { shape: 'box', width: 90, depth: 70, height: 60, frame: 0 }, [90, 70, 60]],
  ['box, one thickness', { shape: 'box', width: 90, depth: 70, height: 60, min: 2, max: 2 }, [90, 70, 60]],
  ['triangle', { shape: 'lantern', sides: 3, side: 90, height: 80 }],
  ['pentagon', { shape: 'lantern', sides: 5, side: 60, height: 80, faces: [P, _, P, P, _] }],
  ['hexagon', { shape: 'lantern', sides: 6, side: 55, height: 110 }],
  ['hexagon, open back', { shape: 'lantern', sides: 6, side: 55, height: 110, faces: [P, P, _, O, _, P] }],
  ['octagon', { shape: 'lantern', sides: 8, side: 45, height: 90 }],
  ['cylinder', { shape: 'cylinder', around: 1, diameter: 80, height: 85, frame: 1.2 }, [80, 80, 85]],
  ['cylinder, no rim', { shape: 'cylinder', around: 1, diameter: 80, height: 85, frame: 0 }],
  ['cylinder, three photos', { shape: 'cylinder', around: 3, diameter: 90, height: 85, frame: 3 }],
  ['cylinder, half lit', { shape: 'cylinder', around: 2, diameter: 90, height: 85, frame: 3, faces: [P, _] }],
  ['panel', { shape: 'panel', width: 150, height: 100, frame: 5 }, [150, 3.2, 100]],
  ['panel, no frame', { shape: 'panel', width: 60, height: 90, frame: 0 }, [60, 3.2, 90]],
]
let built = 0
for (const [name, shape, size] of shapes)
  for (const relief of ['out', 'in'])
    for (const tone of [wave, bright]) {
      const lay = S.layout({ ...defaults, ...shape, relief })
      const part = S.shade(lay, tone(lay))
      const r = sealed(S.stl(part))
      const what = `${name}, relief ${relief}, ${tone.name}`
      assert.equal(r.open, 0, `${what}: open edges`)
      assert.equal(r.flat, 0, `${what}: collapsed triangles`)
      assert.equal(r.pieces, 1, `${what}: separate pieces`)
      assert.ok(r.volume > 1, `${what}: inside out`)
      near(r.low, 0, `${what}: height above the bed`)
      if (size && tone === wave) size.forEach((v, k) => near(r.size[k], v, `${what}: size ${'xyz'[k]}`))
      // A bright photo right below the rim is the worst case for the slope.
      if (tone === bright) assert.ok(r.steep < 1, `${what}: ${r.steep.toFixed(0)} mm² hangs over too steeply`)
      const m = S.measure(part)
      assert.ok(Math.abs(m.volume - r.volume) < 0.01 * r.volume, `${what}: volume`)
      built++
    }
console.log(`PASS ${built} shades are sealed, in one piece, the right size and slope under the rim`)

// The wall is never thinner or thicker than asked for.
for (const relief of ['out', 'in']) {
  const lay = S.layout({ ...defaults, shape: 'box', width: 100, depth: 80, height: 90, relief })
  const { surfaces } = S.shade(lay, wave(lay))
  const [a, b] = surfaces
  let low = 9
  let high = 0
  for (let i = 0; i < a.data.length; i += S.STRIDE) {
    if (a.data[i + 6] >= 3.2 - 1e-6) continue
    const e = Math.hypot(a.data[i] - b.data[i], a.data[i + 1] - b.data[i + 1])
    near(e, a.data[i + 6], 'wall')
    low = Math.min(low, e)
    high = Math.max(high, e)
  }
  assert.ok(low >= 0.8 - 1e-4 && high <= 3.2 + 1e-4)
}
console.log('PASS walls stay between the thinnest and thickest setting')

let parts = 0
for (const [name, shape] of shapes) {
  if (shape.shape === 'panel') {
    const lay = S.layout({ ...defaults, ...shape })
    const r = sealed(S.stl(S.stand(lay)))
    assert.deepEqual([r.open, r.flat, r.pieces], [0, 0, 1], `${name}: stand`)
    assert.ok(r.volume > 1 && r.steep < 1)
    parts++
    continue
  }
  const lay = S.layout({ ...defaults, ...shape })
  const room = S.roomForLight(lay)
  for (const light of [20, Math.max(20, room)]) {
    if (light > room) continue
    for (const cable of [0, 8])
      for (const through of [false, true]) {
        const part = S.base(lay, { light, pocket: 10, cable, through })
        const r = sealed(S.stl(part))
        const what = `${name}: base for ${light} mm, cable ${cable}, ${through ? 'hole' : 'pocket'}`
        assert.equal(r.open, 0, `${what}: ${r.open} open edges`)
        assert.deepEqual([r.flat, r.pieces], [0, 1], what)
        assert.ok(r.volume > 1, `${what}: inside out`)
        assert.ok(r.steep < 1, `${what}: overhang`)
        near(r.size[2], 2.4 + 10 + 4, `${what}: height`)
        parts++
      }
  }
  for (const vents of [false, true]) {
    const r = sealed(S.stl(S.lid(lay, { vents })))
    assert.deepEqual([r.open, r.flat, r.pieces], [0, 0, 1], `${name}: lid, vents ${vents}`)
    assert.ok(r.volume > 1 && r.steep < 1, `${name}: lid, vents ${vents}`)
    near(r.size[2], 6.4, `${name}: lid height`)
    parts++
  }
}
console.log(`PASS ${parts} bases, lids and stands are sealed and print flat without support`)

// The lip has room inside the shade, and the panel fits its groove.
{
  const lay = S.layout({ ...defaults, shape: 'box', width: 100, depth: 80, height: 90 })
  const base = S.base(lay, { light: 40, pocket: 10, cable: 0 }).surfaces[0].data
  let x = 0
  for (let i = 0; i < base.length; i += S.STRIDE) if (base[i + 2] > 0.1) x = Math.max(x, base[i])
  near(x, 50 - 3.2 - 0.3, 'lip')
  assert.throws(() => S.base(lay, { light: 200, pocket: 10, cable: 0 }), /does not fit/)
  assert.throws(() => S.layout({ ...defaults, shape: 'box', width: 90, depth: 70, height: 60, faces: [P, O, P, O] }), /next to each other/)
  assert.throws(() => S.layout({ ...defaults, shape: 'box', width: 90, depth: 70, height: 60, faces: [_, _, _, _] }), /at least one/)
  assert.throws(() => S.layout({ ...defaults, shape: 'box', width: 12, depth: 70, height: 60 }), /narrow/)
}
// Large and fine settings stay within the size limit.
for (const shape of [{ shape: 'box', width: 300, depth: 300, height: 300 }, { shape: 'cylinder', around: 1, diameter: 300, height: 300, frame: 2 }]) {
  const lay = S.layout({ ...defaults, ...shape, detail: 'fine' })
  assert.ok(S.count(S.shade(lay, bright(lay))) <= 610000)
}
// Tapping a side picks that side.
{
  const lay = S.layout({ ...defaults, shape: 'box', width: 100, depth: 80, height: 90 })
  assert.equal(S.faceAt(lay, [0, -300, 40], [0, 1, 0]), 0)
  assert.equal(S.faceAt(lay, [300, 5, 40], [-1, 0, 0]), 1)
  assert.equal(S.faceAt(lay, [0, 300, 40], [0, -1, 0]), 2)
  assert.equal(S.faceAt(lay, [0, -300, 400], [0, 1, 0]), -1)
  const can = S.layout({ ...defaults, shape: 'cylinder', around: 4, diameter: 90, height: 85 })
  assert.equal(S.faceAt(can, [300, 0, 40], [-1, 0, 0]), 1)
}
console.log('PASS fits, limits and picking')
