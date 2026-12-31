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
  const levels = new Map()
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
    if (Math.max(a[2], b[2], c[2]) - lowest < 1e-6) {
      const level = levels.get(lowest) || levels.set(lowest, [0, 0]).get(lowest)
      level[m[2] > 0 ? 1 : 0] += area
    }
  }
  const folded = Math.max(0, ...[...levels.values()].map((l) => Math.min(...l)))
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
  return { n, open, flat, volume, steep, folded, pieces, size, low: pts.reduce((m, p) => Math.min(m, p[2]), 1e9) }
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
        assert.ok(r.folded < 0.5, `${what}: folded`)
        near(r.size[2], 2.4 + 10 + 4, `${what}: height`)
        parts++
      }
  }
  for (const vents of [false, true]) {
    const r = sealed(S.stl(S.lid(lay, { vents })))
    assert.deepEqual([r.open, r.flat, r.pieces], [0, 0, 1], `${name}: lid, vents ${vents}`)
    assert.ok(r.volume > 1 && r.steep < 1 && r.folded < 0.5, `${name}: lid, vents ${vents}`)
    near(r.size[2], 6.4, `${name}: lid height`)
    parts++
  }
}
console.log(`PASS ${parts} bases, lids and stands are sealed and print flat without support`)

// ---- slide-in panels ----

/** The triangles of a part where it sits in the lamp, moved by `by`. */
function triangles(part, by = [0, 0, 0]) {
  const { turn = 0, at = [0, 0, 0] } = part.place || {}
  const [c, d] = [Math.cos(turn), Math.sin(turn)]
  // `by` counts along the part's own width and thickness, then up.
  const move = [at[0] + c * by[0] - d * by[1], at[1] + d * by[0] + c * by[1], at[2] + by[2]]
  return part.surfaces.flatMap(({ data, index }) => {
    const list = []
    for (let i = 0; i < index.length; i += 3)
      list.push([0, 1, 2].map((k) => {
        const v = index[i + k] * S.STRIDE
        return [c * data[v] - d * data[v + 1] + move[0], d * data[v] + c * data[v + 1] + move[1], data[v + 2] + move[2]]
      }))
    return list
  })
}
const boxes = new WeakMap()
/** Is a point inside a solid? Counts how often a line straight up crosses its surface. */
function within(p, solid) {
  let flat = boxes.get(solid)
  if (!flat) {
    flat = new Float64Array(solid.length * 5)
    solid.forEach(([a, b, c], i) => flat.set([Math.min(a[0], b[0], c[0]), Math.max(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]), Math.max(a[1], b[1], c[1]), Math.max(a[2], b[2], c[2])], i * 5))
    boxes.set(solid, flat)
  }
  const [x, y, z] = p
  let hits = 0
  for (let i = 0, k = 0; i < solid.length; i++, k += 5) {
    if (x < flat[k] || x > flat[k + 1] || y < flat[k + 2] || y > flat[k + 3] || z > flat[k + 4]) continue
    const [a, b, c] = solid[i]
    const e = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])
    const f = (c[0] - b[0]) * (y - b[1]) - (c[1] - b[1]) * (x - b[0])
    const g = (a[0] - c[0]) * (y - c[1]) - (a[1] - c[1]) * (x - c[0])
    if (!((e > 0 && f > 0 && g > 0) || (e < 0 && f < 0 && g < 0))) continue
    if ((f * a[2] + g * b[2] + e * c[2]) / (e + f + g) > z) hits++
  }
  return hits % 2 === 1
}
/** Points spread over a solid's surface, a hair below it. */
function samples(solid, most) {
  const step = Math.max(1, Math.floor(solid.length / most))
  const out = []
  for (let i = 0; i < solid.length; i += step)
    for (const w of [[0.34, 0.33, 0.33], [0.9, 0.06, 0.04], [0.05, 0.89, 0.06], [0.04, 0.05, 0.91]]) {
      const [a, b, c] = solid[i]
      const p = [0, 1, 2].map((k) => a[k] * w[0] + b[k] * w[1] + c[k] * w[2])
      const u = b.map((x, k) => x - a[k])
      const v = c.map((x, k) => x - a[k])
      const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      const l = Math.hypot(...m) || 1
      out.push(p.map((x, k) => x - (m[k] / l) * 0.004 + 0.00013 * (k + 1)))
    }
  return out
}
const clash = (a, b, most = 900) => samples(a, most).some((p) => within(p, b)) || samples(b, most).some((p) => within(p, a))

const slides = [
  ['box', { shape: 'box', width: 100, depth: 80, height: 90 }],
  ['small box', { shape: 'box', width: 40, depth: 36, height: 40 }],
  ['box, opposite sides open', { shape: 'box', width: 90, depth: 60, height: 70, faces: [P, O, P, O] }],
  ['box, one photo', { shape: 'box', width: 90, depth: 60, height: 70, faces: [P, _, O, _] }],
  ['box, wide frame', { shape: 'box', width: 120, depth: 90, height: 100, frame: 14 }],
  ['box, thick walls and loose fit', { shape: 'box', width: 120, depth: 90, height: 100, max: 5, gap: 0.6 }],
  ['box, loosest fit', { shape: 'box', width: 90, depth: 80, height: 70, gap: 1.5 }],
  ['box, thin walls and tight fit', { shape: 'box', width: 90, depth: 90, height: 60, min: 0.6, max: 1.6, gap: 0.1, frame: 0 }],
  ['triangle', { shape: 'lantern', sides: 3, side: 90, height: 80 }],
  ['pentagon', { shape: 'lantern', sides: 5, side: 60, height: 80, faces: [P, _, P, O, P] }],
  ['hexagon', { shape: 'lantern', sides: 6, side: 55, height: 110 }],
  ['octagon', { shape: 'lantern', sides: 8, side: 45, height: 90 }],
]
let slid = 0
for (const [name, shape] of slides)
  for (const relief of ['out', 'in']) {
    const s = { ...defaults, ...shape, relief, slide: true }
    const lay = S.layout(s)
    const frame = S.frame(lay)
    const panels = S.panels(lay, wave(lay))
    const caps = [S.lid(lay, { ring: true }), S.lid(lay, {}), S.lid(lay, { vents: true })]
    const base = S.base(lay, { light: Math.min(20, S.roomForLight(lay)), pocket: 10, cable: 0 })
    assert.equal(panels.length, lay.faces.filter((f) => f.kind !== 'open').length)
    for (const part of [frame, ...panels, ...caps, base]) {
      const r = sealed(S.stl(part))
      const what = `${name}, slide-in, ${part.name}`
      assert.deepEqual([r.open, r.flat, r.pieces], [0, 0, 1], what)
      assert.ok(r.volume > 0.5, `${what}: inside out`)
      if (!part.place || part.face === undefined) assert.ok(r.steep < 1 && r.folded < 0.5, `${what}: overhang ${r.steep}, folded ${r.folded}`)
      near(r.low, 0, `${what}: height above the bed`)
      assert.ok(Math.abs(S.measure(part).volume - r.volume) < 0.01 * r.volume, `${what}: volume`)
      slid++
    }
    near(sealed(S.stl(frame)).size[2], s.height, `${name}: frame height`)
    if (shape.shape === 'box') near(S.measure(frame).size[0], s.width, `${name}: frame width`), near(S.measure(frame).size[1], s.depth, `${name}: frame depth`)
    if (relief === 'in') continue
    for (const panel of panels) assert.ok(S.measure(panel).size[1] <= s.max + 1e-4, `${name}: panel thickness`)
    // A plain panel fills all the room that a photo panel can take up, and it is quick to test.
    const kinds = lay.faces.map((f) => (f.kind === 'open' ? O : _))
    const plain = lay.faces.flatMap((f) => {
      if (f.kind === 'open') return []
      const one = S.layout({ ...s, faces: kinds.map((k, i) => (i !== f.index && k === _ && !kinds.slice(0, i).some((x, j) => x === _ && j !== f.index) ? P : k)) })
      return S.panels(one, bright(one)).filter((p) => p.face === f.index)
    })
    assert.equal(plain.length, panels.length)
    plain.forEach((p, i) => S.measure(p).size.forEach((v, k) => near(v, S.measure(panels[i]).size[k], `${name}: plain and photo panel`)))
    const F = triangles(frame)
    const caught = []
    for (const panel of plain) {
      // It slides all the way down, with the fit gap free on every side.
      for (const z of [0, 0.3, 12, s.height * 0.6]) for (const [x, y] of [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) assert.ok(!clash(triangles(panel, [x * lay.slide.play * 0.95, y * s.gap * 0.9, z]), F, 250), `${name}: ${panel.name} hits the frame at ${x} ${y} ${z}`)
      // Without a way out: sideways, forwards, backwards or down it is stopped.
      for (const by of [[lay.slide.play + 0.1, 0, 0], [-lay.slide.play - 0.1, 0, 0], [0, s.gap * 1.2, 0], [0, -s.gap * 1.2, 0], [0, 0, -0.2], ...[-1, 1].flatMap((x) => [-1, 1].map((y) => [x * lay.slide.play * 0.95, y * s.gap * 1.2, 0]))]) caught.push(clash(triangles(panel, by), F, 1500))
      for (const cap of caps) assert.ok(!clash(triangles(panel), triangles(cap), 250), `${name}: ${panel.name} hits the ${cap.name}`)
      // The cap keeps it from coming out again.
      caught.push(clash(triangles(panel, [0, 0, 0.6]), triangles(caps[0]), 1500))
    }
    assert.ok(caught.every(Boolean), `${name}: a panel is loose`)
    for (const other of [...caps, base]) for (const [x, y] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) assert.ok(!clash(triangles(other, [x * s.gap * 0.9, y * s.gap * 0.9, other === base ? -0.01 : 0.01]), F, 400), `${name}: the ${other.name} hits the frame`)
  }
console.log(`PASS ${slid} frames, slide-in panels, caps and bases are sealed, and the panels slide in, stay in and touch nothing`)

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
  assert.throws(() => S.layout({ ...defaults, shape: 'box', width: 26, depth: 70, height: 60, slide: true }), /at least/)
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
