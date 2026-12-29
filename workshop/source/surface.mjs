const clamp = (x, l, h) => Math.min(h, Math.max(l, x))
const edges = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
]
const faces = [
  [0, 4, 6, 2],
  [1, 3, 7, 5],
  [0, 1, 5, 4],
  [2, 6, 7, 3],
  [0, 2, 3, 1],
  [4, 5, 7, 6],
]
const cases = Array.from({ length: 256 }, (_, bits) => {
  let links = []
  for (let face of faces) {
    let e = face.map((a, i) => edges.findIndex((pair) => pair.includes(a) && pair.includes(face[(i + 1) % 4])))
    for (let i = 0; i < 4; i++) {
      if (!((bits >> face[i]) & 1) || (bits >> face[(i + 1) % 4]) & 1) continue
      let j = (i + 3) % 4
      while ((bits >> face[j]) & 1) j = (j + 3) % 4
      links[e[i]] = e[j]
    }
  }
  let loops = []
  for (let i = 0; i < 12; i++)
    if (links[i] != null) {
      let a = i,
        ring = []
      do {
        ring.push(a)
        let b = links[a]
        links[a] = null
        a = b
      } while (a !== i)
      loops.push(ring)
    }
  return loops
})
function surface({ f, nx, ny, nz }) {
  const xy = nx * ny,
    D = [0, 1, nx, nx + 1, xy, xy + 1, xy + nx, xy + nx + 1]
  let verts = new Float32Array(3 * 65536),
    inds = new Uint32Array(6 * 65536),
    nv = 0,
    ni = 0
  const add = (x, y, z) => {
    if (nv === verts.length) {
      if (nv > 3800000) throw Error('Too many fine details. Try a lower resolution or a cleaner outline.')
      const v = new Float32Array(nv * 2)
      v.set(verts)
      verts = v
    }
    verts[nv++] = x
    verts[nv++] = y
    verts[nv++] = z
    return nv / 3 - 1
  }
  const tri = (a, b, c) => {
    if (ni === inds.length) {
      let v = new Uint32Array(ni * 2)
      v.set(inds)
      inds = v
    }
    inds[ni++] = a
    inds[ni++] = b
    inds[ni++] = c
  }
  const cache = new Int32Array(xy * 6),
    ring = new Int32Array(12)
  for (let z = 0; z < nz - 1; z++) {
    cache.fill(0, ((z + 1) % 2) * xy * 3, (((z + 1) % 2) + 1) * xy * 3)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 0, q = z * xy + y * nx; x < nx - 1; x++, q++) {
        let bits =
          (f[q] > 0) |
          ((f[q + 1] > 0) << 1) |
          ((f[q + nx] > 0) << 2) |
          ((f[q + nx + 1] > 0) << 3) |
          ((f[q + xy] > 0) << 4) |
          ((f[q + xy + 1] > 0) << 5) |
          ((f[q + xy + nx] > 0) << 6) |
          ((f[q + xy + nx + 1] > 0) << 7)
        if (!bits || bits === 255) continue
        for (let loop of cases[bits]) {
          let n = 0,
            sx = 0,
            sy = 0,
            sz = 0
          for (let e of loop) {
            const [a, b] = edges[e],
              axis = e >> 2,
              p = q + D[a],
              key = (p % (2 * xy)) * 3 + axis
            let id = cache[key] - 1
            if (id < 0) {
              const u = clamp(f[p] / (f[p] - f[q + D[b]]), 0.02, 0.98)
              id = add(
                x + (a & 1) + (axis === 0 ? u : 0),
                y + ((a >> 1) & 1) + (axis === 1 ? u : 0),
                z + (a >> 2) + (axis === 2 ? u : 0),
              )
              cache[key] = id + 1
            }
            ring[n++] = id
            sx += verts[3 * id]
            sy += verts[3 * id + 1]
            sz += verts[3 * id + 2]
          }
          if (n === 3) tri(ring[0], ring[1], ring[2])
          else if (n === 4) {
            tri(ring[0], ring[1], ring[2])
            tri(ring[0], ring[2], ring[3])
          } else {
            const center = add(sx / n, sy / n, sz / n)
            for (let k = 0; k < n; k++) tri(ring[k], ring[(k + 1) % n], center)
          }
        }
      }
  }
  if (!ni) throw Error('No overlap between outlines. Check the view labels, cutouts and orientation.')
  return { pos: verts.slice(0, nv), idx: inds.slice(0, ni) }
}
export { surface }
