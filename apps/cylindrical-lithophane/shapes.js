// The shapes LithophaneGlow can print. All sizes are in millimeters, z points up
// and the front of every shape faces -y. Works in the page and in Node.
;(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make()
  else root.LithoShapes = make()
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict'

  const TAU = Math.PI * 2
  const LIMIT = 600000
  // Two rows or columns this far apart make a crisp step from the frame to the photo.
  const STEP = 0.08
  const pitches = { draft: 1.15, standard: 0.75, fine: 0.45 }
  const boxNames = ['Front', 'Right', 'Back', 'Left']

  const faceCount = (s) => (s.shape === 'box' ? 4 : s.shape === 'lantern' ? s.sides : s.shape === 'cylinder' ? s.around : 1)
  const faceName = (s, i) => (s.shape === 'box' ? boxNames[i] : s.shape === 'lantern' ? `Side ${i + 1}` : faceCount(s) > 1 ? `Photo ${i + 1}` : 'Photo')
  const isRing = (s) => s.shape === 'box' || s.shape === 'lantern'

  // A frame with slide-in panels: the walls beside a groove, how far a groove covers the edge of
  // a panel, the ring under the panels, the thickness of the cap, and the sliver of plain panel
  // that shows between the frame and the photo.
  const CHEEK = 1.6
  const GRIP = 3
  const FOOT = 3
  const CAP = 2.4
  const REVEAL = 0.5

  /** Where the grooves go. Everything is measured from the corner along a side, or inwards from it. */
  function grooves(s, turn, half) {
    const slot = s.max + 2 * s.gap
    // Two grooves end shortly before they would meet inside the corner post.
    const least = (CHEEK + slot) * half + CHEEK / 2 / Math.cos(turn / 2)
    const edge = Math.max(least + GRIP, s.frame)
    // Room to the left and right of a panel. More than this and it could slip out of one groove.
    const play = Math.min(s.gap + 0.2, 1)
    return { slot, play, depth: 2 * CHEEK + slot, edge, end: edge - GRIP, sill: Math.max(FOOT + 3, s.frame), skirt: Math.max(4, s.frame - CAP) }
  }

  /** Groups of sides that hang together. An open side leaves a gap between them. */
  function runs(kinds, ring) {
    const n = kinds.length
    if (!ring || !kinds.includes('open')) return [kinds.map((_, i) => i)]
    const found = []
    for (let i = 0; i < n; i++) {
      if (kinds[i] === 'open' || kinds[(i + n - 1) % n] !== 'open') continue
      const run = []
      for (let k = i; kinds[k % n] !== 'open'; k++) run.push(k % n)
      found.push(run)
    }
    return found
  }

  /** Where every side sits, how big its photo is, and how finely it is divided. */
  function layout(s) {
    const n = faceCount(s)
    const kinds = Array.from({ length: n }, (_, i) => s.faces?.[i] || 'photo')
    const ring = isRing(s)
    const groups = runs(kinds, ring)
    if (!kinds.includes('photo')) throw new RangeError('Keep at least one side for a photo.')
    if (groups.length > 1 && !s.slide) throw new RangeError('Open sides have to be next to each other, or the shade falls apart.')
    const turn = TAU / (s.shape === 'panel' ? 4 : n)
    const half = Math.tan(turn / 2)
    const radius = s.shape === 'cylinder' ? s.diameter / 2 : 0
    const slide = ring && s.slide ? grooves(s, turn, half) : null
    // How thick the walls are where the base and the lid meet them.
    const wall = slide ? slide.depth : s.max
    const post = slide
      ? slide.edge + REVEAL
      : s.shape === 'cylinder' ? (n > 1 ? Math.max(s.frame, 2) / 2 : 0) : s.shape === 'panel' ? Math.max(s.frame, 1) : Math.max(s.frame, s.max, s.max * half + 0.5)
    const z0 = slide ? slide.sill + REVEAL : s.frame
    const z1 = slide ? s.height - slide.skirt - REVEAL : s.height - s.frame
    const faces = kinds.map((kind, i) => {
      const angle = -Math.PI / 2 + (s.shape === 'panel' ? 0 : i * turn)
      const length =
        s.shape === 'cylinder' ? (TAU * radius) / n : s.shape === 'box' ? (i % 2 ? s.depth : s.width) : s.shape === 'lantern' ? s.side : s.width
      const reach = s.shape === 'cylinder' ? radius : s.shape === 'box' ? (i % 2 ? s.width : s.depth) / 2 : s.shape === 'lantern' ? s.side / 2 / half : s.max / 2
      return { index: i, name: faceName(s, i), kind, angle, length, reach, nx: Math.cos(angle), ny: Math.sin(angle), width: length - 2 * post, height: z1 - z0 }
    })
    const narrow = Math.min(...faces.filter((f) => slide || f.kind === 'photo').map((f) => f.length))
    if (narrow - 2 * post < 8)
      throw new RangeError(slide ? `Slide-in panels need sides of at least ${Math.ceil(2 * post + 8)} mm. Make it wider or pick one piece.` : 'The sides are too narrow for this frame. Make them wider or the frame thinner.')
    if (z1 - z0 < 5) throw new RangeError('The frame leaves no height for the photo. Make the shape taller or the frame thinner.')
    if (ring && Math.min(...faces.map((f) => f.reach)) <= wall + (slide ? s.gap + LIP_WALL + 2 : 2)) throw new RangeError(slide ? 'This is too small for slide-in panels. Make it wider or pick one piece.' : 'The walls are too thick for this size.')
    if (s.shape === 'cylinder' && radius <= s.max + 1) throw new RangeError('The thickest wall has to be smaller than half the diameter.')

    let pitch = pitches[s.detail] || pitches.standard
    let rows = 0
    let triangles = 0
    for (let tries = 0; tries < 8; tries++) {
      rows = Math.max(8, Math.ceil((z1 - z0) / pitch))
      let columns = 0
      for (const f of faces) {
        f.cols = f.kind === 'photo' ? Math.max(8, Math.ceil(f.width / pitch)) : 0
        if (f.kind !== 'open') columns += f.kind === 'photo' ? f.cols + 8 : s.shape === 'cylinder' ? Math.ceil(f.length / 2) + 4 : 6
      }
      triangles = 4 * columns * (rows + 4)
      if (triangles <= LIMIT) break
      pitch *= Math.sqrt(triangles / LIMIT) * 1.005
    }
    // The faces in the order in which one photo runs around them. The seam falls on a corner.
    let order = faces.map((_, i) => (i + n - Math.floor((n - 1) / 2)) % n)
    if (kinds.some((k) => k !== 'photo')) {
      let best = null
      for (let from = 0; from < n; from++) {
        if (kinds[from] !== 'photo') continue
        const lit = kinds.map((k, i) => (k === 'photo' ? (i - from + n) % n : 0))
        const span = Math.max(...lit) + 1
        if (!best || span < best.length) best = Array.from({ length: span }, (_, k) => (from + k) % n)
      }
      order = best
    }
    let along = -post
    for (const i of order) {
      faces[i].along = along + post
      along += faces[i].length
    }
    const around = { order, width: along - post, height: z1 - z0, closed: s.shape === 'cylinder' && n === 1 }
    return { s, faces, group: groups[0], closed: s.shape !== 'panel' && (!ring || !kinds.includes('open')), ring, turn, half, radius, post, wall, slide, z0, z1, rows, pitch, around }
  }

  // ---- the shade -------------------------------------------------------------------------------

  /** Walks around the shade once. Every column has a point outside and one inside. */
  function columns(lay) {
    const { s, faces, half, turn, post, radius } = lay
    const list = []
    const add = (ox, oy, ix, iy, nx, ny, face, sample) => list.push({ ox, oy, ix, iy, nx, ny, face, sample })
    if (s.shape === 'cylinder') {
      const inner = radius - s.max
      const at = (angle, face, sample) => {
        const x = Math.cos(angle)
        const y = Math.sin(angle)
        add(radius * x, radius * y, inner * x, inner * y, x, y, face, sample)
      }
      if (faces.length === 1) {
        const { cols } = faces[0]
        for (let c = 0; c < cols; c++) at(-Math.PI * 1.5 + (TAU * c) / cols, 0, c)
        return list
      }
      const bar = post / radius
      const step = STEP / radius
      for (const f of faces) {
        const from = f.angle - turn / 2
        const to = f.angle + turn / 2
        at(from, -1, -1)
        at(from + bar, -1, -1)
        if (f.kind === 'photo') for (let c = 0; c <= f.cols; c++) at(from + bar + step + ((to - from - 2 * bar - 2 * step) * c) / f.cols, f.index, c)
        else {
          const count = Math.max(4, Math.ceil(f.length / 2))
          for (let c = 1; c < count; c++) at(from + bar + ((to - from - 2 * bar) * c) / count, -1, -1)
        }
        at(to - bar, -1, -1)
      }
      return list
    }
    const round = lay.ring ? Math.min(2, s.max) : 0
    const run = lay.group.map((i) => faces[i])
    run.forEach((f, k) => {
      const tx = -f.ny
      const ty = f.nx
      const left = lay.closed || k > 0
      const right = lay.closed || k < run.length - 1
      const put = (uo, ui, sample) => add(f.nx * f.reach + tx * uo, f.ny * f.reach + ty * uo, f.nx * (f.reach - s.max) + tx * ui, f.ny * (f.reach - s.max) + ty * ui, f.nx, f.ny, sample < 0 ? -1 : f.index, sample)
      const end = f.length / 2
      const edge = f.width / 2
      const spare = (post - s.max * half) / 3
      put(-end + (left ? round * half : 0), -end + (left ? s.max * half + spare : 0), -1)
      if (f.kind === 'photo') {
        put(-edge, -edge, -1)
        for (let c = 0; c <= f.cols; c++) {
          const u = -edge + STEP + ((2 * edge - 2 * STEP) * c) / f.cols
          put(u, u, c)
        }
        put(edge, edge, -1)
      }
      put(end - (right ? round * half : 0), end - (right ? s.max * half + spare : 0), -1)
      if (!right) return
      // A small rounding on the outside of the corner. The inside stays square.
      const g = run[(k + 1) % run.length]
      const gx = -g.ny
      const gy = g.nx
      const cx = f.nx * (f.reach - round) + tx * (end - round * half)
      const cy = f.ny * (f.reach - round) + ty * (end - round * half)
      const inside = end - s.max * half
      const inG = g.length / 2 - s.max * half
      for (let i = 1; i < 4; i++) {
        const a = f.angle + (turn * i) / 4
        const x = Math.cos(a)
        const y = Math.sin(a)
        const [ix, iy] =
          i < 3
            ? [f.nx * (f.reach - s.max) + tx * (inside - (i === 1 ? spare / 2 : 0)), f.ny * (f.reach - s.max) + ty * (inside - (i === 1 ? spare / 2 : 0))]
            : [g.nx * (g.reach - s.max) + gx * (-inG + spare / 2), g.ny * (g.reach - s.max) + gy * (-inG + spare / 2)]
        add(cx + round * x, cy + round * y, ix, iy, x, y, -1, -1)
      }
    })
    return list
  }

  const STRIDE = 9

  /**
   * Builds the shade. `tones[i]` holds the brightness of side i, 0 to 1, in rows from
   * the bottom up with cols + 1 values each.
   */
  function shade(lay, tones) {
    const { s, z0, z1, rows, closed } = lay
    const cols = columns(lay)
    const C = cols.length
    const zs = []
    const rowAt = []
    const level = (z, r) => (zs.push(z), rowAt.push(r))
    const rim = s.frame > 0
    if (rim) {
      // The first layers of a print spread out. A slanted lower edge still drops into its groove.
      if (lay.bevel) level(0, -2), level(lay.bevel, -1)
      else level(0, -1)
      level(z0, -1)
    }
    const from = rim ? z0 + STEP : 0
    for (let r = 0; r <= rows; r++) level(from + ((z1 - from) * r) / rows, r)
    if (rim) level(s.height, -1)
    const R = zs.length
    const outer = new Float32Array(C * R * STRIDE)
    const inner = new Float32Array(C * R * STRIDE)
    const relief = s.max - s.min
    const outside = s.relief !== 'in'
    for (let r = 0; r < R; r++) {
      const z = zs[r]
      const row = rowAt[r]
      for (let c = 0; c < C; c++) {
        const p = cols[c]
        let t = s.max
        if (row >= 0 && p.sample >= 0) {
          t = s.min + relief * (1 - tones[p.face][row * (lay.faces[p.face].cols + 1) + p.sample])
          // The rim above sticks out. Growing towards it at 45 degrees lets it print without support.
          if (rim) t = Math.max(t, s.max - (z1 - z))
        }
        if (row === -2) t = s.max - lay.bevel
        const cut = s.max - t
        const at = (r * C + c) * STRIDE
        const o = outside ? cut : 0
        const i = outside ? 0 : cut
        outer[at] = p.ox - p.nx * o
        outer[at + 1] = p.oy - p.ny * o
        inner[at] = p.ix + p.nx * i
        inner[at + 1] = p.iy + p.ny * i
        outer[at + 2] = inner[at + 2] = z
        outer[at + 6] = inner[at + 6] = t
        outer[at + 7] = inner[at + 7] = c
        outer[at + 8] = inner[at + 8] = r
      }
    }
    const photo = (r, c) => r >= 0 && r < R && rowAt[r] >= 0 && cols[c].sample >= 0
    const wrap = (c) => (closed ? (c + C) % C : Math.max(0, Math.min(C - 1, c)))
    const normals = (data, sign, bumpy) => {
      for (let r = 0; r < R; r++)
        for (let c = 0; c < C; c++) {
          const at = (r * C + c) * STRIDE
          let x = cols[c].nx
          let y = cols[c].ny
          let z = 0
          if (bumpy && photo(r, c)) {
            const l = (photo(r, wrap(c - 1)) && cols[wrap(c - 1)].face === cols[c].face ? wrap(c - 1) : c) + r * C
            const g = (photo(r, wrap(c + 1)) && cols[wrap(c + 1)].face === cols[c].face ? wrap(c + 1) : c) + r * C
            const d = (photo(r - 1, c) ? r - 1 : r) * C + c
            const u = (photo(r + 1, c) ? r + 1 : r) * C + c
            const ax = data[g * STRIDE] - data[l * STRIDE]
            const ay = data[g * STRIDE + 1] - data[l * STRIDE + 1]
            const bx = data[u * STRIDE] - data[d * STRIDE]
            const by = data[u * STRIDE + 1] - data[d * STRIDE + 1]
            const bz = data[u * STRIDE + 2] - data[d * STRIDE + 2]
            x = ay * bz
            y = -ax * bz
            z = ax * by - ay * bx
          }
          const k = sign / (Math.hypot(x, y, z) || 1)
          data[at + 3] = x * k
          data[at + 4] = y * k
          data[at + 5] = z * k
        }
    }
    normals(outer, 1, outside)
    normals(inner, -1, !outside)
    const quads = closed ? C : C - 1
    const outIndex = new Uint32Array(quads * (R - 1) * 6)
    const inIndex = new Uint32Array(outIndex.length)
    let n = 0
    for (let r = 0; r < R - 1; r++)
      for (let c = 0; c < quads; c++) {
        const a = r * C + c
        const b = r * C + ((c + 1) % C)
        const d = a + C
        const e = b + C
        outIndex.set([a, b, e, a, e, d], n)
        inIndex.set([a, e, b, a, d, e], n)
        n += 6
      }
    const edges = new Solid(2)
    const at = (data, r, c) => {
      const i = (r * C + (c % C)) * STRIDE
      return [data[i], data[i + 1], data[i + 2]]
    }
    for (let c = 0; c < quads; c++) {
      edges.quad(at(outer, 0, c + 1), at(outer, 0, c), at(inner, 0, c), at(inner, 0, c + 1))
      edges.quad(at(outer, R - 1, c), at(outer, R - 1, c + 1), at(inner, R - 1, c + 1), at(inner, R - 1, c))
    }
    if (!closed)
      for (let r = 0; r < R - 1; r++) {
        edges.quad(at(inner, r, 0), at(outer, r, 0), at(outer, r + 1, 0), at(inner, r + 1, 0))
        edges.quad(at(outer, r, C - 1), at(inner, r, C - 1), at(inner, r + 1, C - 1), at(outer, r + 1, C - 1))
      }
    return { id: 'shade', name: s.shape === 'panel' ? 'Panel' : 'Shade', surfaces: [{ kind: 0, data: outer, index: outIndex }, { kind: 1, data: inner, index: inIndex }, edges.surface()] }
  }

  // ---- plain solids: base, lid and stand -------------------------------------------------------

  class Solid {
    constructor(kind = 3) {
      this.kind = kind
      this.points = []
    }
    tri(a, b, c) {
      this.points.push(a, b, c)
    }
    quad(a, b, c, d) {
      this.tri(a, b, c)
      this.tri(a, c, d)
    }
    /** An upright wall along a path. Seen from the right of the path, it faces you. */
    wall(path, z0, z1, closed = true) {
      for (let i = 0; i < path.length - (closed ? 0 : 1); i++) {
        const a = path[i]
        const b = path[(i + 1) % path.length]
        this.quad([...a, z0], [...b, z0], [...b, z1], [...a, z1])
      }
    }
    /** A flat ring between two loops around the middle. */
    band(outer, inner, z, up, closed = true) {
      const put = (a, b, c) => (up ? this.tri([...a, z], [...b, z], [...c, z]) : this.tri([...a, z], [...c, z], [...b, z]))
      const angles = (loop, start) => {
        const list = [Math.atan2(loop[0][1], loop[0][0])]
        if (start !== undefined) while (list[0] - start > Math.PI) list[0] -= TAU
        if (start !== undefined) while (start - list[0] > Math.PI) list[0] += TAU
        for (let i = 1; i < loop.length; i++) {
          let a = Math.atan2(loop[i][1], loop[i][0])
          while (a < list[i - 1] - 1e-9) a += TAU
          list.push(a)
        }
        return list
      }
      let A = outer
      let B = inner
      if (closed) {
        // Start the inner loop where the outer one starts.
        const want = Math.atan2(A[0][1], A[0][0])
        let best = 0
        let gap = 9
        B.forEach((p, i) => {
          const d = Math.abs(((Math.atan2(p[1], p[0]) - want + 3 * Math.PI) % TAU) - Math.PI)
          if (d < gap) (gap = d), (best = i)
        })
        B = [...B.slice(best), ...B.slice(0, best)]
        A = [...A, A[0]]
        B = [...B, B[0]]
      }
      const a = angles(A)
      const b = angles(B, a[0])
      let i = 0
      let j = 0
      while (i < A.length - 1 || j < B.length - 1) {
        if (j >= B.length - 1 || (i < A.length - 1 && a[i + 1] <= b[j + 1])) {
          put(A[i], A[i + 1], B[j])
          i++
        } else {
          put(A[i], B[j + 1], B[j])
          j++
        }
      }
    }
    /** A flat area seen from its middle, for loops that go once around it. */
    disc(loop, z, up) {
      const m = [0, 0, z]
      loop.forEach((p, i) => {
        const q = loop[(i + 1) % loop.length]
        if (up) this.tri(m, [...p, z], [...q, z])
        else this.tri(m, [...q, z], [...p, z])
      })
    }
    /** Any flat outline without holes, counterclockwise. `place` turns its points into 3D. */
    area(loop, place, up = true) {
      for (const [a, b, c] of clip(loop)) up ? this.tri(place(a), place(b), place(c)) : this.tri(place(a), place(c), place(b))
    }
    move(dx, dy, dz) {
      this.points = this.points.map(([x, y, z]) => [x + dx, y + dy, z + dz])
      return this
    }
    surface() {
      const n = this.points.length
      const data = new Float32Array(n * STRIDE)
      const index = new Uint32Array(n)
      for (let i = 0; i < n; i += 3) {
        const [a, b, c] = [this.points[i], this.points[i + 1], this.points[i + 2]]
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
        const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
        const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        const l = Math.hypot(...m) || 1
        for (let k = 0; k < 3; k++) {
          data.set(this.points[i + k], (i + k) * STRIDE)
          data.set([m[0] / l, m[1] / l, m[2] / l, 0, 0, 0], (i + k) * STRIDE + 3)
          index[i + k] = i + k
        }
      }
      return { kind: this.kind, data, index }
    }
  }

  /** Cuts a flat outline into triangles, one corner at a time. */
  function clip(loop) {
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    const left = loop.slice()
    const out = []
    let guard = left.length * left.length
    for (let i = 0; left.length > 3 && guard-- > 0; ) {
      const n = left.length
      i %= n
      const a = left[(i + n - 1) % n]
      const b = left[i]
      const c = left[(i + 1) % n]
      const ear = cross(a, b, c) > 1e-10 && !left.some((p) => p !== a && p !== b && p !== c && cross(a, b, p) >= -1e-10 && cross(b, c, p) >= -1e-10 && cross(c, a, p) >= -1e-10)
      if (ear) {
        out.push([a, b, c])
        left.splice(i, 1)
      } else i++
    }
    if (left.length === 3) out.push(left)
    return out
  }

  /** The outline of the shade, moved outwards by `grow`, with rounded corners. */
  function outline(lay, grow, round) {
    const { s, faces, half, turn, radius } = lay
    if (s.shape === 'cylinder') {
      const n = 120
      return Array.from({ length: n }, (_, i) => [(radius + grow) * Math.cos((TAU * i) / n), (radius + grow) * Math.sin((TAU * i) / n)])
    }
    const loop = []
    for (const f of faces) {
      const reach = f.reach + grow
      const end = f.length / 2 + grow * half
      const r = Math.max(0.2, Math.min(round, end * 0.9, reach * 0.9))
      const cx = f.nx * (reach - r) - f.ny * (end - r * half)
      const cy = f.ny * (reach - r) + f.nx * (end - r * half)
      for (let i = 0; i <= 6; i++) {
        const a = f.angle + (turn * i) / 6
        loop.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
      }
    }
    // Points along the straight sides too, so a ring to a round hole has no folds.
    return loop.flatMap((p, i) => {
      const q = loop[(i + 1) % loop.length]
      const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 5)
      return Array.from({ length: n }, (_, k) => [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n])
    })
  }
  const circle = (r, n = 96) => Array.from({ length: n }, (_, i) => [r * Math.cos((TAU * i) / n), r * Math.sin((TAU * i) / n)])
  /** How far the loop's sides are from the middle at the narrowest point. */
  const inside = (loop) =>
    Math.min(
      ...loop.map((p, i) => {
        const q = loop[(i + 1) % loop.length]
        return Math.abs(p[0] * q[1] - p[1] * q[0]) / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1)
      }),
    )

  /** Splits a loop at the cable slot, which runs from the middle to the back. */
  function slotted(loop, width) {
    const w = width / 2
    const cross = (x) => {
      for (let i = 0; i < loop.length; i++) {
        const p = loop[i]
        const q = loop[(i + 1) % loop.length]
        if (p[0] >= x && q[0] < x && p[1] + q[1] > 0) return { i, point: [x, p[1] + ((q[1] - p[1]) * (p[0] - x)) / (p[0] - q[0])] }
      }
      throw new RangeError('The cable slot does not fit.')
    }
    const enter = cross(w)
    const leave = cross(-w)
    const walk = (a, b) => {
      const list = []
      for (let i = (a + 1) % loop.length; ; i = (i + 1) % loop.length) {
        list.push(loop[i])
        if (i === b) break
      }
      return list
    }
    const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6
    const mouth = enter.i === leave.i ? [] : walk(enter.i, leave.i).filter((p) => !same(p, enter.point) && !same(p, leave.point))
    const rest = walk(leave.i, enter.i).filter((p) => !same(p, enter.point) && !same(p, leave.point))
    const c = [leave.point, ...rest, enter.point]
    return { c, mouth, full: [...c, ...mouth] }
  }

  const LIP = 4
  const LIP_WALL = 2
  const LEDGE = 3
  const FLOOR = 2.4

  /** The biggest light that fits inside the lip of the base. */
  function roomForLight(lay) {
    const { s } = lay
    return Math.max(0, Math.floor(2 * (inside(outline(lay, -(lay.wall + s.gap + LIP_WALL), 0.8)) - 1)))
  }

  /** A foot for the shade: a lip that holds it, a pocket or hole for the light and a slot for its cable. */
  function base(lay, o) {
    const { s } = lay
    const room = roomForLight(lay)
    if (o.light > room) throw new RangeError(`A ${o.light} mm light does not fit. This base has room for ${room} mm.`)
    if (o.cable && o.light < o.cable + 6) throw new RangeError('The light has to be wider than its cable slot.')
    const through = !!o.through
    const floor = FLOOR
    const top = floor + o.pocket
    const O = outline(lay, LEDGE, 5)
    const A = outline(lay, -(lay.wall + s.gap), 1.2)
    const B = outline(lay, -(lay.wall + s.gap + LIP_WALL), 0.8)
    const K = circle(o.light / 2)
    const m = new Solid()
    const back = (path) => path.slice().reverse()
    const ringUp = (O, A, B, K, closed) => {
      m.band(O, A, top, true, closed)
      m.wall(A, top, top + LIP, closed)
      m.band(A, B, top + LIP, true, closed)
      m.wall(back(B), top, top + LIP, closed)
      m.band(B, K, top, true, closed)
    }
    if (!o.cable) {
      m.wall(O, 0, top)
      ringUp(O, A, B, K, true)
      if (through) {
        m.wall(back(K), 0, top)
        m.band(O, K, 0, false)
      } else {
        m.wall(back(K), floor, top)
        m.disc(K, floor, true)
        m.disc(O, 0, false)
      }
      return finish(m, 'base', 'Base', [0, 0, -top])
    }
    const [o2, a2, b2, k2] = [O, A, B, K].map((loop) => slotted(loop, o.cable))
    m.wall(o2.full, 0, floor)
    m.wall(o2.c, floor, top, false)
    ringUp(o2.c, a2.c, b2.c, k2.c, false)
    m.wall(back(k2.c), floor, top, false)
    const flat = (p) => [p[0], p[1], floor]
    const mouth = [o2.c.at(-1), ...o2.mouth, o2.c[0]]
    if (through) {
      m.wall(back(k2.full), 0, floor)
      m.band(o2.full, k2.full, 0, false)
      m.area([k2.c.at(-1), ...mouth, k2.c[0], ...back(k2.mouth)], flat)
    } else {
      m.disc(o2.full, 0, false)
      m.area([...k2.c, ...mouth], flat)
    }
    // The two sides of the slot.
    for (const end of [0, -1]) {
      const [yo, ya, yb, yk] = [o2, a2, b2, k2].map((l) => l.c.at(end)[1])
      const x = o2.c.at(end)[0]
      const cut = [
        [yk, floor],
        [yo, floor],
        [yo, top],
        [ya, top],
        [ya, top + LIP],
        [yb, top + LIP],
        [yb, top],
        [yk, top],
      ]
      for (const [p, q, r] of clip(cut)) {
        const v = [p, q, r].map(([y, z]) => [x, y, z])
        if (end) m.tri(v[0], v[2], v[1])
        else m.tri(...v)
      }
    }
    return finish(m, 'base', 'Base', [0, 0, -top])
  }

  /** The light itself, to show where it goes. It is not one of the files. */
  function bulb(o) {
    const m = new Solid(4)
    const K = circle(o.light / 2 - 1, 64)
    m.wall(K, -o.pocket + 0.2, -0.5)
    m.disc(K, -0.5, true)
    return { id: 'light', name: 'Light', surfaces: [m.surface()] }
  }

  /**
   * A lid with a lip that drops into the top of the shade. On a frame with slide-in panels it also
   * reaches down the outside, which locks the posts and panels. `ring` leaves its middle open.
   */
  function lid(lay, o) {
    const { s, slide } = lay
    const thick = CAP
    const round = lay.ring ? Math.min(2, s.max) : 0
    const grow = slide ? s.gap + LIP_WALL : 0
    const O = outline(lay, grow, round + grow)
    const A = outline(lay, -(lay.wall + s.gap), 1.2)
    const B = outline(lay, -(lay.wall + s.gap + LIP_WALL), 0.8)
    const room = inside(B)
    if (B.some((p) => !Number.isFinite(p[0])) || room < 1) throw new RangeError('This shape is too small for a lid.')
    const m = new Solid()
    const back = (path) => path.slice().reverse()
    // Built the way it sits: lip down, from the bottom of the lip at -LIP to the top at `thick`.
    if (slide) {
      const I = outline(lay, s.gap, round + s.gap)
      m.wall(O, -slide.skirt, thick)
      m.band(O, I, -slide.skirt, false)
      m.wall(back(I), -slide.skirt, 0)
      m.band(I, A, 0, false)
    } else {
      m.wall(O, 0, thick)
      m.band(O, A, 0, false)
    }
    m.wall(A, -LIP, 0)
    m.band(A, B, -LIP, false)
    if (o.ring) {
      m.wall(back(B), -LIP, thick)
      m.band(O, B, thick, true)
      return finish(m, 'lid', 'Top ring', [0, 0, s.height], true)
    }
    m.wall(back(B), -LIP, 0)
    if (!o.vents || room < 14) {
      m.disc(B, 0, false)
      m.disc(O, thick, true)
      return finish(m, 'lid', 'Lid', [0, 0, s.height], true)
    }
    const slots = room > 30 ? 12 : 8
    const parts = 6
    const n = slots * parts * 2
    const big = circle(room * 0.72, n)
    const small = circle(room * 0.34, n)
    const open = (i) => Math.floor(i / parts) % 2 === 0
    m.band(B, big, 0, false)
    m.band(O, big, thick, true)
    m.disc(small, 0, false)
    m.disc(small, thick, true)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const [p, q, u, v] = [big[i], big[j], small[i], small[j]]
      const at = (a, z) => [...a, z]
      if (!open(i)) {
        m.quad(at(p, thick), at(q, thick), at(v, thick), at(u, thick))
        m.quad(at(p, 0), at(u, 0), at(v, 0), at(q, 0))
        continue
      }
      m.quad(at(q, 0), at(p, 0), at(p, thick), at(q, thick))
      m.quad(at(u, 0), at(v, 0), at(v, thick), at(u, thick))
      if (!open((i + n - 1) % n)) m.quad(at(p, 0), at(u, 0), at(u, thick), at(p, thick))
      if (!open(j)) m.quad(at(v, 0), at(q, 0), at(q, thick), at(v, thick))
    }
    return finish(m, 'lid', 'Lid', [0, 0, s.height], true)
  }

  // ---- a frame with slide-in panels ------------------------------------------------------------

  /** A ring to stand on and a grooved post at every corner. The panels drop in from above. */
  function frame(lay) {
    const { s, faces, half, turn, slide } = lay
    const { depth, edge, end, sill } = slide
    const near = CHEEK
    const far = CHEEK + slide.slot
    const round = Math.min(2, s.max)
    const m = new Solid()
    /** A point on side f: `u` from its middle, `d` inwards. */
    const on = (f, u, d) => [f.nx * (f.reach - d) - f.ny * u, f.ny * (f.reach - d) + f.nx * u]
    const at = (z) => (p) => [...p, z]
    const flat = (z, loop, up = true) => (up ? m.quad(...loop.map(at(z))) : m.quad(...loop.map(at(z)).reverse()))
    const outer = []
    const inner = []
    faces.forEach((f, i) => {
      const g = faces[(i + 1) % faces.length]
      const [F, G] = [f.length / 2, g.length / 2]
      const middle = on(f, F - round * half, round)
      const curve = Array.from({ length: 5 }, (_, k) => {
        const a = f.angle + (turn * k) / 4
        return [middle[0] + round * Math.cos(a), middle[1] + round * Math.sin(a)]
      })
      const outside = [on(f, F - edge, 0), ...curve, on(g, edge - G, 0)]
      const within = [on(g, edge - G, depth), on(f, F - depth * half, depth), on(f, F - edge, depth)]
      const post = [
        ...outside,
        on(g, edge - G, near), on(g, end - G, near), on(g, end - G, far), on(g, edge - G, far),
        ...within,
        on(f, F - edge, far), on(f, F - end, far), on(f, F - end, near), on(f, F - edge, near),
      ]
      m.wall(post, sill, s.height)
      m.area(post, at(s.height))
      m.area([...outside, ...within], at(0), false)
      outer.push(...outside)
      inner.unshift(...within)

      // The groove along the ring, below this side's panel.
      const [e, w] = [F - end, F - edge]
      const p = (u, d) => on(f, u, d)
      m.wall([p(-w, near), p(-e, near), p(-e, far), p(-w, far), p(w, far), p(e, far), p(e, near), p(w, near)], FOOT, sill)
      for (const [a, b] of [[-e, -w], [-w, w], [w, e]]) flat(FOOT, [p(a, near), p(b, near), p(b, far), p(a, far)])
      for (const [a, b] of [[0, near], [far, depth]]) flat(sill, [p(-w, a), p(w, a), p(w, b), p(-w, b)])
      flat(0, [p(-w, 0), p(w, 0), p(w, depth), p(-w, depth)], false)
    })
    m.wall(outer, 0, sill)
    m.wall(inner, 0, sill)
    return finish(m, 'frame', 'Frame', [0, 0, 0])
  }

  /**
   * One flat panel per side, except for open ones. Each is built standing at the origin, the way it
   * is printed. `place` says how it turns and moves into the frame.
   */
  function panels(lay, tones) {
    const { s, slide } = lay
    return lay.faces
      .filter((f) => f.kind !== 'open')
      .map((f) => {
        const width = f.length - 2 * (slide.end + slide.play)
        const height = s.height - FOOT - 0.4
        const own = {
          ...lay,
          s: { ...s, shape: 'panel', width, height, frame: 1 },
          faces: [{ ...f, index: 0, angle: -Math.PI / 2, nx: 0, ny: -1, length: width, reach: s.max / 2 }],
          group: [0],
          closed: false,
          ring: false,
          post: (width - f.width) / 2,
          z0: lay.z0 - FOOT,
          z1: lay.z1 - FOOT,
          bevel: Math.min(0.5, s.max / 4),
        }
        const reach = f.reach - CHEEK - s.gap - s.max / 2
        return { ...shade(own, [tones[f.index]]), id: `panel-${f.index}`, name: `${f.name} panel`, face: f.index, place: { turn: f.angle + Math.PI / 2, at: [f.nx * reach, f.ny * reach, FOOT] } }
      })
  }

  /** A stand with a groove for a flat panel. */
  function stand(lay) {
    const { s } = lay
    const deep = Math.max(4, Math.min(8, s.frame || 4))
    const y = Math.max(18, Math.min(45, s.height * 0.2))
    const g = s.max / 2 + s.gap
    const x = s.width / 2
    const low = -3
    const cut = [
      [-y, low],
      [y, low],
      [y, low + 3],
      [g + 3.5, deep],
      [g, deep],
      [g, 0],
      [-g, 0],
      [-g, deep],
      [-g - 3.5, deep],
      [-y, low + 3],
    ]
    const m = new Solid()
    cut.forEach((p, i) => {
      const q = cut[(i + 1) % cut.length]
      m.quad([-x, ...p], [-x, ...q], [x, ...q], [x, ...p])
    })
    for (const [p, q, r] of clip(cut)) {
      m.tri([x, ...p], [x, ...q], [x, ...r])
      m.tri([-x, ...p], [-x, ...r], [-x, ...q])
    }
    return finish(m, 'stand', 'Stand', [0, 0, 0])
  }

  /** Puts a part where it belongs in the lamp. `turned` parts are printed upside down. */
  function finish(solid, id, name, place, turned = false) {
    solid.move(...place)
    return { id, name, turned, surfaces: [solid.surface()] }
  }

  // ---- numbers and files -----------------------------------------------------------------------

  const count = (part) => part.surfaces.reduce((n, f) => n + f.index.length / 3, 0)

  /** Size in millimeters and volume in cubic centimeters. */
  function measure(part) {
    const low = [Infinity, Infinity, Infinity]
    const high = [-Infinity, -Infinity, -Infinity]
    let volume = 0
    for (const { data, index } of part.surfaces) {
      for (let i = 0; i < data.length; i += STRIDE)
        for (let k = 0; k < 3; k++) {
          if (data[i + k] < low[k]) low[k] = data[i + k]
          if (data[i + k] > high[k]) high[k] = data[i + k]
        }
      for (let i = 0; i < index.length; i += 3) {
        const a = index[i] * STRIDE
        const b = index[i + 1] * STRIDE
        const c = index[i + 2] * STRIDE
        volume +=
          data[a] * (data[b + 1] * data[c + 2] - data[b + 2] * data[c + 1]) +
          data[a + 1] * (data[b + 2] * data[c] - data[b] * data[c + 2]) +
          data[a + 2] * (data[b] * data[c + 1] - data[b + 1] * data[c])
      }
    }
    return { low, high, size: high.map((h, k) => h - low[k]), volume: volume / 6000 }
  }

  /** A binary STL, lying the way it should be printed. */
  function stl(part) {
    const { low, high } = measure(part)
    const total = count(part)
    const file = new ArrayBuffer(84 + 50 * total)
    new Uint8Array(file, 0, 80).set(new TextEncoder().encode(`LithophaneGlow ${part.name} | Units: millimeters`))
    const view = new DataView(file)
    view.setUint32(80, total, true)
    const turn = part.turned
    let at = 84
    const p = new Float64Array(9)
    for (const { data, index } of part.surfaces)
      for (let i = 0; i < index.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          const v = index[i + k] * STRIDE
          p[k * 3] = Math.fround(data[v])
          p[k * 3 + 1] = Math.fround(turn ? -data[v + 1] : data[v + 1])
          p[k * 3 + 2] = Math.fround(turn ? high[2] - data[v + 2] : data[v + 2] - low[2])
        }
        const ux = p[3] - p[0]
        const uy = p[4] - p[1]
        const uz = p[5] - p[2]
        const vx = p[6] - p[0]
        const vy = p[7] - p[1]
        const vz = p[8] - p[2]
        const nx = uy * vz - uz * vy
        const ny = uz * vx - ux * vz
        const nz = ux * vy - uy * vx
        const l = Math.hypot(nx, ny, nz) || 1
        view.setFloat32(at, nx / l, true)
        view.setFloat32(at + 4, ny / l, true)
        view.setFloat32(at + 8, nz / l, true)
        for (let k = 0; k < 9; k++) view.setFloat32(at + 12 + 4 * k, p[k], true)
        at += 50
      }
    return new Uint8Array(file)
  }

  /** Several files in one ZIP, stored as they are. */
  function zip(files) {
    const table = Array.from({ length: 256 }, (_, n) => {
      for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
      return n >>> 0
    })
    const chunks = []
    const list = []
    let offset = 0
    for (const { name, data } of files) {
      let crc = 0xffffffff
      for (const b of data) crc = table[(crc ^ b) & 255] ^ (crc >>> 8)
      crc = (crc ^ 0xffffffff) >>> 0
      const title = new TextEncoder().encode(name)
      const head = (sign, extra) => {
        const v = new DataView(new ArrayBuffer(extra ? 46 : 30))
        v.setUint32(0, sign, true)
        const o = extra ? 2 : 0
        if (extra) v.setUint16(4, 20, true)
        v.setUint16(4 + o, 20, true)
        v.setUint16(6 + o, 0x800, true)
        v.setUint16(12 + o, 0x21, true)
        v.setUint32(14 + o, crc, true)
        v.setUint32(18 + o, data.length, true)
        v.setUint32(22 + o, data.length, true)
        v.setUint16(26 + o, title.length, true)
        if (extra) v.setUint32(42, offset, true)
        return new Uint8Array(v.buffer)
      }
      const local = head(0x04034b50, false)
      list.push(head(0x02014b50, true), title)
      chunks.push(local, title, data)
      offset += local.length + title.length + data.length
    }
    const size = list.reduce((n, b) => n + b.length, 0)
    const end = new DataView(new ArrayBuffer(22))
    end.setUint32(0, 0x06054b50, true)
    end.setUint16(8, files.length, true)
    end.setUint16(10, files.length, true)
    end.setUint32(12, size, true)
    end.setUint32(16, offset, true)
    return new Blob([...chunks, ...list, new Uint8Array(end.buffer)], { type: 'application/zip' })
  }

  /** Which side does a line of sight hit first? */
  function faceAt(lay, [ox, oy, oz], [dx, dy, dz]) {
    const { s, faces, radius } = lay
    let best = -1
    let near = Infinity
    const inHeight = (t) => oz + t * dz >= 0 && oz + t * dz <= s.height
    if (s.shape === 'cylinder') {
      const a = dx * dx + dy * dy
      const b = ox * dx + oy * dy
      const d = b * b - a * (ox * ox + oy * oy - radius * radius)
      if (d < 0) return -1
      const t = (-b - Math.sqrt(d)) / a
      if (t < 0 || !inHeight(t)) return -1
      const angle = Math.atan2(oy + t * dy, ox + t * dx) + Math.PI / 2
      return ((Math.round((angle / TAU) * faces.length) % faces.length) + faces.length) % faces.length
    }
    for (const f of faces) {
      const facing = dx * f.nx + dy * f.ny
      if (facing >= 0) continue
      const t = (f.reach - ox * f.nx - oy * f.ny) / facing
      if (t < 0 || t >= near || !inHeight(t)) continue
      if (Math.abs((oy + t * dy) * f.nx - (ox + t * dx) * f.ny) > f.length / 2) continue
      near = t
      best = f.index
    }
    return best
  }

  return { layout, shade, frame, panels, base, bulb, lid, stand, roomForLight, measure, count, stl, zip, faceAt, runs, faceCount, faceName, STRIDE }
})
