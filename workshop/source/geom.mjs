import Module from 'manifold-3d'
import { Delaunay } from 'd3-delaunay'
import { surface } from './surface.mjs'
let M,
  C,
  Mesh,
  details = [],
  parts = [],
  svgpath,
  raw = null
const seq = (n) => Array.from({ length: Math.max(0, Math.floor(n)) }, (_, i) => i),
  TAU = Math.PI * 2
function requireOK(
  ok,
  msg = 'Some features don’t fit. Increase the body or reduce the wall, bore or clearance.',
) {
  if (!ok) throw Error(msg)
}
function block(x, y, z, w, d, h) {
  requireOK(Math.min(w, d, h) > 0)
  return M.cube([w, d, h]).translate([x, y, z])
}
function cyl(x, y, z, r, h, r2 = r, n = 72) {
  requireOK(Math.min(h, r, r2) > 0)
  return M.cylinder(h, r, r2, n).translate([x, y, z])
}
const union = (list) => (list.length > 1 ? M.union(list) : list[0]),
  cut = (solid, holes) => (holes.length ? solid.subtract(union(holes)) : solid)
function bounds(m) {
  let { min, max } = m.boundingBox()
  return max.map((x, i) => x - min[i])
}
function center(m) {
  return m.translate(m.boundingBox().min.map((a) => -a))
}
function put(name, m) {
  if (!m || m.isEmpty()) return
  let mesh = center(m).getMesh()
  requireOK(mesh.triVerts.length, 'Empty solid')
  parts.push({
    name,
    pos: mesh.vertProperties,
    idx: mesh.triVerts,
    size: bounds(m),
    vol: m.volume(),
    area: m.surfaceArea(),
    shells: m.decompose().length,
  })
}
function toMesh(p, i, reversed = false) {
  let data = new Mesh({ numProp: 3, vertProperties: p, triVerts: i })
  data.merge()
  let m = M.ofMesh(data)
  if (!reversed && m.volume() < 0) {
    let a = i.slice()
    for (let j = 0; j < i.length; j += 3) {
      a[j] = i[j + 1]
      a[j + 1] = i[j]
    }
    return toMesh(p, a, true)
  }
  return m
}
function plate(w, d, h, r = 0) {
  r = Math.min(r, w / 2 - 0.01, d / 2 - 0.01)
  return r > 0
    ? C.square([w - 2 * r, d - 2 * r])
        .offset(r, 'Round', 2, 32)
        .extrude(h)
        .translate([r, r, 0])
    : block(0, 0, 0, w, d, h)
}
function hardware(s) {
  let { shape: k, w, d, h, t, gap: g, bore: b } = s,
    r = b / 2 + g
  let ring = (a, z = 0, H = h, R = r) => cyl(0, 0, z, a, H).subtract(cyl(0, 0, z - 1, R, H + 2))
  if (k === 'fastener') {
    let p = s.pitch,
      a = b / 2,
      l = s.length,
      core = a - 0.56 * p
    requireOK(
      core > 0.5 && l / p < 65 && s.hex > b + 2 * g + 1,
      'Check thread pitch, head size and length. Limit 65 turns.',
    )
    function thread(H, pad) {
      let R = core + pad,
        outline = seq(96).map((i) => {
          let u = i / 96,
            r = R + 0.56 * p * Math.max(0, Math.min(1, (0.48 - Math.abs(u - 0.5)) * 2.7))
          return [r * Math.cos(u * TAU), r * Math.sin(u * TAU)]
        })
      return new C([outline]).extrude(H, Math.ceil((H / p) * 36), (H / p) * 360)
    }
    let hex = (H) => cyl(0, 0, 0, s.hex / Math.sqrt(3), H, s.hex / Math.sqrt(3), 6)
    put('Nut', hex(h).subtract(thread(h + 2 * p, g).translate([0, 0, -p])))
    put('Washer', ring(s.hex * 0.61, 0, Math.min(h / 2, 2)))
    details.push('Printable helical profile, not an ISO thread gauge. Print a test nut and check engagement.')
    return hex(h).add(thread(l, 0).translate([0, 0, h]))
  }
  if (k === 'gridbin') {
    let W = s.cols * 42 - 0.5,
      D = s.rows * 42 - 0.5,
      H = s.levels * 7,
      feet = []
    let at = (a, z, r) => plate(a, a, 0.02, r).translate([-a / 2, -a / 2, z])
    for (let i of seq(s.cols))
      for (let j of seq(s.rows))
        feet.push(
          union([
            M.hull([at(35.6, 0, 0.8), at(37.2, 0.78, 1.6)]),
            at(37.2, 0.78, 1.6)
              .scale([1, 1, 92])
              .translate([0, 0, -0.78 * 91]),
            M.hull([at(37.2, 2.58, 1.6), at(41.5, 4.74, 3.75)]),
          ]).translate([20.75 + i * 42, 20.75 + j * 42, 0]),
        )
    let tray = plate(W, D, H - 4.75, 3.75)
      .translate([0, 0, 4.75])
      .subtract(plate(W - 2 * t, D - 2 * t, H, 2).translate([t, t, 4.75 + t]))
    if (s.rim) {
      let lip = plate(W, D, 3.9, 3.75).subtract(plate(W - 2.4, D - 2.4, 6, 2.55).translate([1.2, 1.2, -1]))
      tray = tray.add(lip.translate([0, 0, H - 0.1]))
    }
    details.push(
      '42 mm pitch with 4.75 mm feet. Test one cell against your baseplate. Optional raised rim is a retaining edge.',
    )
    return tray.add(union(feet))
  }
  if (k === 'handle') {
    requireOK(w > 3 * t && h > t && Math.min(d, t) > 2 * r)
    return cut(
      block(0, 0, 0, w, d, h).subtract(block(t, -1, -1, w - 2 * t, d + 2, h - t + 1)),
      [t / 2, w - t / 2].map((x) => cyl(x, d / 2, -1, r, h - t / 2)),
    )
  }
  if (k === 'sand')
    return plate(w, d, h, s.rad)
      .subtract(block(t, -1, t, w - 2 * t, d + 2, h))
      .add(block(0, 0, h - t, w, d, t))
  if (k === 'bushing' || k === 'grommet' || k === 'bearing') {
    requireOK(r < w / 2 && t < h)
    let q = ring(w / 2)
    q = q.add(ring(w / 2 + s.lip, 0, t, k === 'bearing' ? Math.max(0.5, r - 2) : r))
    return k === 'grommet' ? q.add(ring(w / 2 + s.lip, h - t, t)) : q
  }
  if (k === 'foot' || k === 'insert') {
    requireOK(w / 2 > r && h > t)
    return cyl(0, 0, 0, w / 2, h).subtract(cyl(0, 0, t, r, h))
  }
  if (k === 'pulley') {
    requireOK(h > 2 * t && w / 2 - t > r)
    return union([ring(w / 2 - t), ring(w / 2, 0, t), ring(w / 2, h - t, t)])
  }
  if (k === 'rack') {
    let p = Math.PI * s.module,
      H = 2.25 * s.module,
      y = t - 0.02,
      q = (H * Math.tan(Math.PI / 9)) / 2
    return block(0, 0, 0, p * s.teeth, t, h).add(
      union(
        seq(s.teeth).map((i) => {
          let x = (i + 0.5) * p
          return new C([
            [
              [x - p / 4 - q, y],
              [x + p / 4 + q, y],
              [x + p / 4 - q, y + H],
              [x - p / 4 + q, y + H],
            ],
          ]).extrude(h)
        }),
      ),
    )
  }
  if (k === 'hinge') {
    let R = r + t,
      L = h / 3
    requireOK(L > g * 2 && w > R * 2)
    function leaf(i) {
      let m = block(R + g, -R, 0, w - R - g, t, h)
      for (let j = i; j < 3; j += 2) {
        let z = j * L + g / 2,
          H = L - g
        m = m.add(
          cyl(0, 0, z, R, H)
            .add(block(0, -R, z, w, t, H))
            .subtract(cyl(0, 0, z - 1, r, H + 2)),
        )
      }
      return m
    }
    put('Opposite leaf', leaf(1).mirror([1, 0, 0]))
    put('Hinge pin', cyl(0, 0, 0, b / 2, h))
    return leaf(0)
  }
  if (k === 'calibrate') {
    put('20 mm cube', block(0, 0, 0, 20, 20, 20))
    return cut(
      block(0, 0, 0, 75, 20, 5),
      [3, 4, 5, 6, 8, 10].map((v, i) => cyl(7 + 12 * i, 10, -1, v / 2, 7)),
    )
  }
  throw Error('Choose a supported design.')
}
function edits(m, s) {
  for (let o of s.ops || []) {
    m = center(m)
    let size = bounds(m),
      [w, d, h] = size
    if (o.off) continue
    if (o.kind === 'mirror') m = m.mirror([1, 0, 0])
    else if (o.kind === 'copy') m = m.add(m.translate([w + o.depth, 0, 0]))
    else if (o.kind === 'join' || o.kind === 'subtract') {
      let tool = center(toMesh(o.raw.pos, o.raw.idx)).translate(o.at)
      m = o.kind === 'join' ? m.add(tool) : m.subtract(tool)
    } else {
      let a = +o.axis,
        sign = o.sign,
        j = (a + 1) % 3,
        k = (a + 2) % 3,
        point = o.at.slice(),
        R = o.dia / 2,
        l = o.depth,
        cutting = ['hole', 'pocket'].includes(o.kind)
      if (o.lock === 'center') {
        point[j] = size[j] / 2
        point[k] = size[k] / 2
      }
      if (o.lock === 'axis') point[j] = size[j] / 2
      let axis = [
        [0, 90 * sign, 0],
        [-90 * sign, 0, 0],
        [sign === 1 ? 0 : 180, 0, 0],
      ][a]
      let q =
        o.kind === 'pad' || o.kind === 'pocket'
          ? plate(o.dia, o.span, l + 0.04, Math.min(o.fillet || 0, R)).translate([-R, -o.span / 2, 0])
          : cyl(0, 0, 0, R, l + 0.04)
      q = q
        .translate([0, 0, cutting ? -l : -0.04])
        .rotate(axis)
        .translate(point)
      m = cutting ? m.subtract(q) : m.add(q)
    }
    requireOK(!m.isEmpty(), 'An operation removed the body. Edit or suppress it.')
  }
  return m
}
function maker(s) {
  let { w, d, h, t, bore: b, gap: g } = s
  if (s.kind === 'assistant') {
    let kit = s.kit.map((o, i) => {
      let m = forge({
        ...s,
        shape: 'bin',
        test: false,
        lid: false,
        w: o.w,
        d: o.d,
        h: o.h,
        cols: o.cols,
        rows: o.rows,
        rad: 3,
      })
      if (i) put(o.name, m)
      return m
    })
    details.push('Body is ' + s.kit[0].name + '. Print each listed module once.')
    return kit[0]
  }
  if (s.kind === 'gearbox') {
    let a = forge({ ...s, shape: 'gear' })
    put('Driven gear', forge({ ...s, shape: 'gear', teeth: s.driven }))
    return a
  }
  if (s.kind === 'cable') {
    let p = b + 2 * t + g * 2 + 1,
      width = s.n * p + 2 * s.ear
    let body = block(0, 0, 0, width, t, h)
    for (let i of seq(s.n))
      body = body.add(
        forge({ ...s, shape: 'clip', test: false }).translate([s.ear + (i + 0.5) * p, b / 2 + g + t, 0]),
      )
    return cut(
      body,
      [s.ear / 2, width - s.ear / 2].map((x) =>
        cyl(0, 0, -1, s.screw / 2, t + 2)
          .rotate([-90, 0, 0])
          .translate([x, 0, h / 2]),
      ),
    )
  }
  if (s.kind === 'puzzle') {
    let solid = field(s),
      X = w / s.cols,
      Y = d / s.rows,
      r = Math.min(X, Y) * 0.145,
      first
    requireOK(r > g * 3, 'Choose larger pieces or reduce the gap.')
    for (let i of seq(s.cols))
      for (let j of seq(s.rows)) {
        let x = i * X,
          y = j * Y,
          c = C.square([X, Y]).translate([x, y])
        for (let [ax, ay, dx, dy, dir] of [
          [i, j, -1, 0, -1],
          [i + 1, j, 1, 0, 1],
          [i, j, 0, -1, -1],
          [i, j + 1, 0, 1, 1],
        ]) {
          if ((dx && (ax === 0 || ax === s.cols)) || (dy && (ay === 0 || ay === s.rows))) continue
          let turn = (ax + ay) % 2 ? 1 : -1,
            u = x + (X * (1 + dx)) / 2 + Math.abs(dx) * turn * r * 0.62,
            v = y + (Y * (1 + dy)) / 2 + Math.abs(dy) * turn * r * 0.62
          let tab = C.circle(r, 40).translate([u, v])
          c = turn === dir ? c.add(tab) : c.subtract(tab)
        }
        let piece = solid.intersect(c.offset(-g / 2, 'Round').extrude(s.base + h + 1))
        if (!first) first = piece
        else put('Column ' + (i + 1) + ' row ' + (j + 1), piece)
      }
    details.push(
      'Body is column 1, row 1. Origin at lower left. Pieces use a shared edge with half the fit gap removed per side.',
    )
    return first
  }
  let body = plate(w, d, h, s.rad || 0)
  if (s.kind === 'jig' && s.fence) body = body.add(block(0, -t, 0, w, t, h + s.drop))
  for (let [x, y, a, q] of s.holes) {
    let u = a / 2,
      v = q ? q / 2 : u
    requireOK(
      x > u && x < w - u && y > v && y < d - v,
      'A cutout reaches the edge. Increase the plate or move its center.',
    )
    body = body.subtract(q ? block(x - u, d - y - v, -1, a, q, h + 2) : cyl(x, d - y, -1, u, h + 2))
  }
  return body
}

function forge(s) {
  if (
    [
      'fastener',
      'handle',
      'gridbin',
      'sand',
      'bushing',
      'grommet',
      'foot',
      'insert',
      'pulley',
      'rack',
      'hinge',
      'bearing',
      'calibrate',
    ].includes(s.shape)
  )
    return hardware(s)

  let { shape: k, w, d, h, t, bore: b, gap: g, rows: R, cols: L } = s,
    body,
    voids = []
  if (k === 'washer' || k === 'knob') {
    let r = w / 2
    requireOK(r > b / 2 + g)
    body = cyl(0, 0, 0, r, h)
    if (k === 'knob')
      body = cut(
        body,
        seq(s.flutes).map((i) =>
          cyl(
            r * Math.cos((i * TAU) / s.flutes),
            r * Math.sin((i * TAU) / s.flutes),
            -1,
            Math.min(r * 0.17, (r * 2) / s.flutes, r - b / 2 - g - 0.1),
            h + 2,
          ),
        ),
      )
    if (b > 0) body = body.subtract(cyl(0, 0, -1, b / 2 + g, h + 2))
  } else if (k === 'adapter') {
    let a = w / 2 + g,
      z = d / 2 + g,
      j = s.cuff
    requireOK(h > 2 * j, 'Height must exceed twice the cuff length.')
    body = union([
      cyl(0, 0, 0, a + t, j),
      cyl(0, 0, j, a + t, h - 2 * j, z + t),
      cyl(0, 0, h - j, z + t, j),
    ]).subtract(union([cyl(0, 0, -1, a, j + 1), cyl(0, 0, j, a, h - 2 * j, z), cyl(0, 0, h - j, z, j + 1)]))
  } else if (k === 'clip') {
    let r = b / 2 + g,
      q = s.open
    requireOK(q < 2 * r)
    let a = r + t
    body = cyl(0, 0, 0, a, h)
      .add(block(-a, -a, 0, 2 * a, t * 1.5, h))
      .subtract(cyl(0, 0, -1, r, h + 2))
      .subtract(block(-q / 2, 0, -1, q, a + 1, h + 2))
  } else if (k === 'gear') {
    let z = s.teeth,
      m = s.module,
      r = (z * m) / 2,
      rb = r * Math.cos(Math.PI / 9),
      root = r - 1.25 * m,
      tip = r + m,
      p = [],
      polar = (a, r) => p.push([r * Math.cos(a), r * Math.sin(a)]),
      inv = (r) => {
        let u = Math.acos(Math.min(1, rb / r))
        return Math.tan(u) - u
      },
      ang = (rad) => Math.PI / (2 * z) + inv(r) - inv(rad) - s.back / (2 * r)
    requireOK(root > b / 2 + g && ang(tip) > 0, 'Bore or backlash is too large for these teeth.')
    for (let j of seq(z)) {
      let a = (j * TAU) / z
      polar(a - Math.PI / z, root)
      for (let sign of [-1, 1])
        for (let i of seq(10)) {
          let v = (sign < 0 ? i : 9 - i) / 9,
            rad = root + (tip - root) * v
          polar(a + sign * ang(rad), rad)
        }
    }
    body = new C([p]).extrude(h)
    if (b) body = body.subtract(cyl(0, 0, -1, b / 2 + g, h + 2))
    details.push(
      'Pitch diameter ' +
        (2 * r).toFixed(2) +
        ' mm. Approximate 20° involute profile. Check meshing with a test pair.',
    )
  } else if (['angle', 'bookend'].includes(k)) {
    body = block(0, 0, 0, w, d, t).add(block(0, 0, 0, w, t, h))
    if (s.gusset) {
      let rib = new C([
        [
          [0, 0],
          [d * 0.72, 0],
          [0, h * 0.72],
        ],
      ])
        .extrude(t)
        .rotate([90, 0, 90])
      body = body.add(rib).add(rib.translate([w - t, 0, 0]))
    }
    if (k === 'angle') {
      requireOK(b * 2 < Math.min(w - t * 2, d - t, h - t))
      for (let x of [w * 0.25, w * 0.75])
        voids.push(
          cyl(x, d * 0.64, -1, b / 2 + g, t + 2),
          cyl(0, 0, 0, b / 2 + g, t + 2)
            .rotate([-90, 0, 0])
            .translate([x, -1, h * 0.64]),
        )
    }
  } else if (k === 'grid' || k === 'blank') {
    body = plate(w, d, h, s.rad)
    if (k === 'blank' && s.chamfer) {
      let a = s.chamfer
      requireOK(2 * a < Math.min(w, d, h))
      body = M.hull([
        plate(w, d, h - 2 * a, s.rad).translate([0, 0, a]),
        plate(w - 2 * a, d - 2 * a, h, Math.max(0, s.rad - a)).translate([a, a, 0]),
      ])
    }
    if (k === 'grid') {
      let px = L === 1 ? 0 : s.px,
        py = R === 1 ? 0 : s.py
      requireOK(
        (L - 1) * px + b + 2 * g < w && (R - 1) * py + b + 2 * g < d,
        'The hole pattern exceeds the plate.',
      )
      for (let j of seq(R))
        for (let i of seq(L))
          voids.push(cyl(w / 2 + (i - (L - 1) / 2) * px, d / 2 + (j - (R - 1) / 2) * py, -1, b / 2 + g, h + 2))
    }
  } else if (k === 'stencil') {
    body = block(0, 0, 0, w, d, h)
    let mask = chars(s, w * 0.88, d * 0.7, h + 2)
    body = body.subtract(mask.translate([w * 0.06, d * 0.15, -1]))
    for (let j of [d * 0.34, d * 0.64]) body = body.add(block(0, j - t / 2, 0, w, t, h))
  } else {
    requireOK(2 * t < Math.min(w, d) && h > t)
    let rounded = (w, d, h, r) => plate(w, d, h, r)
    body = rounded(w, d, h, s.rad).subtract(
      rounded(w - 2 * t, d - 2 * t, h, Math.max(0, s.rad - t)).translate([t, t, t]),
    )
    if (k === 'bin') {
      requireOK(w > (L + 1) * t && d > (R + 1) * t)
      for (let i of seq(L - 1)) body = body.add(block(((w - t) * (i + 1)) / L, 0, 0, t, d, h - (s.lid ? t : 0)))
      for (let j of seq(R - 1)) body = body.add(block(0, ((d - t) * (j + 1)) / R, 0, w, t, h - (s.lid ? t : 0)))
    } else {
      let u = s.post / 2,
        bottom = t + s.raise
      requireOK(
        bottom < h && s.pw + u * 2 + 2 * t < w && s.pd + u * 2 + 2 * t < d && u > b / 2 + g,
        'Check PCB spacing, post diameter, wall and standoff height.',
      )
      for (let x of [(w - s.pw) / 2, (w + s.pw) / 2])
        for (let y of [(d - s.pd) / 2, (d + s.pd) / 2]) {
          body = body.add(cyl(x, y, 0, u, bottom))
          voids.push(cyl(x, y, t, b / 2 + g, s.raise + 1))
        }
      if (s.port > 0) voids.push(block((w - s.port) / 2, -1, t + s.raise, s.port, t + 2, s.ph))
      for (let i of seq(s.vents))
        voids.push(block(-1, ((i + 1) * d) / (s.vents + 1) - 1, t + (h - t) * 0.4, t + 2, 2, (h - t) * 0.42))
    }
    if (s.lid) {
      let offset = t + g,
        l = rounded(w, d, t, s.rad),
        lip = rounded(w - 2 * offset, d - 2 * offset, t, Math.max(0, s.rad - offset)).subtract(
          block(t, t, -1, w - 2 * offset - 2 * t, d - 2 * offset - 2 * t, t + 2),
        )
      put('Lid', l.add(lip.translate([offset, offset, t])))
    }
  }
  body = cut(body, voids)
  if (s.test) {
    let v = b > 0 ? b : 6,
      step = v + 7
    let coupon = block(0, 0, 0, step * 4, step, 3)
    for (let i of seq(4)) coupon = coupon.subtract(cyl((i + 0.5) * step, step / 2, -1, v / 2 + g + i * 0.1, 5))
    put('Fit test', coupon.subtract(cyl(0, 0, -1, 2, 6)))
    details.push(
      'Coupon bores from the notched end · ' +
        seq(4)
          .map((i) => (v + 2 * g + i * 0.2).toFixed(2))
          .join(' / ') +
        ' mm.',
    )
  }
  return body
}
function chars(s, w, h, t) {
  let { polys, nx, ny } = s.letters
  requireOK(polys.length, 'Enter visible text.')
  return new C(polys, 'EvenOdd').scale([w / nx, h / ny]).extrude(t)
}
function pattern(s) {
  let { w, d, h, cell: r, t, frame: f } = s,
    p = [],
    seed = s.seed,
    rand = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296
  requireOK(
    (w * d) / r / r < 3500 && t < r * 0.85 && 2 * f < Math.min(w, d),
    'Use a larger cell or smaller border. Limit the panel to 3,500 cells.',
  )
  if (s.style === 'vor') {
    let pts = seq(Math.max(4, Math.ceil((w * d) / (r * r)))).map(() => [w * rand(), d * rand()])
    p = [...Delaunay.from(pts).voronoi([0, 0, w, d]).cellPolygons()].map((x) =>
      new C([x.slice(0, -1)], 'EvenOdd').offset(-t / 2, 'Miter'),
    )
  } else {
    let hex = s.style === 'hex',
      dy = hex ? r * 0.8660254 : r
    for (let j of seq(d / dy + 2))
      for (let i of seq(w / r + 2)) {
        let c =
          s.style === 'round'
            ? C.circle((r - t) / 2, 40)
            : hex
              ? new C(
                  [
                    seq(6).map((n) => [
                      (Math.sin((n * TAU) / 6) * (r - t)) / Math.sqrt(3),
                      (Math.cos((n * TAU) / 6) * (r - t)) / Math.sqrt(3),
                    ]),
                  ],
                  'EvenOdd',
                )
              : C.square([r - t, r - t], true)
        p.push(c.translate([i * r + (hex && j % 2 ? r / 2 : 0), j * dy]))
      }
  }
  let panel = C.square([w, d]).subtract(
    C.union(p).intersect(C.square([w - f * 2, d - f * 2]).translate([f, f])),
  )
  svgpath = panel.toPolygons()
  return panel.extrude(h)
}
function field(s) {
  let { nx, ny, z } = s.heights,
    pts = [],
    idx = [],
    i = (a, b) => a + b * nx
  for (let j of seq(ny))
    for (let k of seq(nx)) {
      pts.push((k * s.w) / (nx - 1), (j * s.d) / (ny - 1), s.base + z[i(k, j)] * s.h)
      if (j && k) {
        let a = i(k - 1, j - 1),
          b = a + 1
        idx.push(a, b, b + nx, a, b + nx, a + nx)
      }
    }
  let edge = [
      ...seq(nx),
      ...seq(ny - 1).map((j) => i(nx - 1, j + 1)),
      ...seq(nx - 1).map((j) => i(nx - 2 - j, ny - 1)),
      ...seq(ny - 2).map((j) => i(0, ny - 2 - j)),
    ],
    n = pts.length / 3,
    last = n + edge.length
  for (let j of seq(edge.length)) {
    let k = (j + 1) % edge.length,
      a = edge[j],
      b = edge[k]
    pts.push(pts[a * 3], pts[a * 3 + 1], 0)
    idx.push(a, n + j, n + k, a, n + k, b, last, n + k, n + j)
  }
  pts.push(s.w / 2, s.d / 2, 0)
  return toMesh(new Float32Array(pts), new Uint32Array(idx))
}
function imageSolid(s) {
  let solids = []
  for (let [i, { nx, ny, polys }] of s.masks.entries()) {
    let cross = new C(polys, 'EvenOdd').scale([s.w / nx, s.d / ny])
    if (s.offset) cross = cross.offset(s.offset, 'Round')
    if (s.kind === 'trace' && s.negative) {
      let t = s.t
      solids.push(
        block(-t, -t, 0, s.w + t * 2, s.d + t * 2, s.h + s.base).subtract(
          cross.extrude(s.h + 1).translate([0, 0, s.base]),
        ),
      )
      continue
    }
    if (s.kind === 'shadow' || s.frameOn)
      cross = cross.add(
        C.square([s.w, s.d]).subtract(
          C.square([s.w - s.frame * 2, s.d - s.frame * 2]).translate([s.frame, s.frame]),
        ),
      )
    if (!i) svgpath = cross.toPolygons()
    let solid = cross.extrude(s.h)
    requireOK(!solid.isEmpty(), 'This threshold produces a blank layer. Adjust the image or threshold.')
    solids.push(solid)
  }
  if (s.kind === 'shadow') {
    let t = s.frame,
      g = s.gap,
      H = s.layers * (s.h + g) + t
    put(
      'Sleeve',
      block(-t, -t, 0, s.w + 2 * t + 0.6, s.d + 2 * t + 0.6, H)
        .subtract(block(0, 0, t, s.w + 0.6, s.d + 0.6, H))
        .subtract(block(t, t, -1, s.w - 2 * t, s.d - 2 * t, H + 2)),
    )
    put(
      'Spacer × ' + (s.layers - 1),
      block(0, 0, 0, s.w, s.d, g).subtract(block(t, t, -1, s.w - 2 * t, s.d - 2 * t, g + 2)),
    )
    details.push(
      'Assemble lightest opening first, with one spacer between layers. Leave the back open for diffuse light.',
    )
  }
  solids.slice(1).forEach((m, i) => put('Layer ' + (i + 2), m))
  return solids[0]
}
function vox(p, idx, res, wall) {
  let lo = [Infinity, Infinity, Infinity],
    hi = lo.map((x) => -x)
  for (let i = 0; i < p.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], p[i])
    hi[i % 3] = Math.max(hi[i % 3], p[i])
  }
  let size = hi.map((x, i) => x - lo[i]),
    q = Math.max(...size) / res,
    [nx, ny, nz] = size.map((x) => Math.ceil(x / q) + 4),
    xy = nx * ny,
    N = xy * nz,
    f = new Float32Array(N).fill(-1),
    hits = Array.from({ length: xy }, () => [])
  requireOK(q > 0 && Math.min(...size) > 0, 'A flat surface needs thickness before it can be voxelized.')
  let v = p.map((x, i) => (x - lo[i % 3]) / q + 1.5031)
  for (let i = 0; i < idx.length; i += 3) {
    let a = idx[i] * 3,
      b = idx[i + 1] * 3,
      c = idx[i + 2] * 3,
      x = v[a],
      y = v[a + 1],
      u = v[b] - x,
      j = v[b + 1] - y,
      k = v[c] - x,
      l = v[c + 1] - y,
      det = u * l - j * k
    if (Math.abs(det) < 1e-10) continue
    for (let py = Math.ceil(Math.min(y, y + j, y + l)); py <= Math.max(y, y + j, y + l); py++)
      for (let px = Math.ceil(Math.min(x, x + u, x + k)); px <= Math.max(x, x + u, x + k); px++) {
        let U = ((px - x) * l - (py - y) * k) / det,
          V = (u * (py - y) - j * (px - x)) / det
        if (U >= 0 && V >= 0 && U + V <= 1)
          hits[px + nx * py].push(v[a + 2] * (1 - U - V) + U * v[b + 2] + V * v[c + 2])
      }
  }
  let odd = 0
  hits.forEach((r, i) => {
    r.sort((x, y) => x - y)
    r = r.filter((x, j) => !j || x - r[j - 1] > 0.00001)
    if (r.length % 2) {
      odd++
      if (r.length === 1) r.unshift(1.5)
      else r.splice(1, r.length - 2)
    }
    for (let k = 0; k < r.length; k += 2) for (let z = Math.ceil(r[k]); z < r[k + 1]; z++) f[i + xy * z] = 1
  })
  if (wall) {
    let d = f.map((x) => (x > 0 ? 1e5 : 0)),
      steps = []
    for (let z = -1; z <= 1; z++)
      for (let y = -1; y <= 1; y++)
        for (let x = -1; x <= 1; x++) {
          let j = x + y * nx + z * xy
          if (j > 0) steps.push([j, Math.hypot(x, y, z)])
        }
    for (let sign of [1, -1])
      for (let i = sign > 0 ? 0 : N - 1; i >= 0 && i < N; i += sign) {
        if (!d[i]) continue
        for (let [j, l] of steps) d[i] = Math.min(d[i], d[i - sign * j] + l)
      }
    let removed = 0
    for (let i = 0; i < N; i++)
      if (d[i] > Math.max(1, wall / q)) {
        f[i] = -1
        removed++
      }
    requireOK(removed, 'The wall is too thick to leave a cavity.')
    if (wall < q * 2) details.push('Wall is near the voxel size. Raise resolution and verify in your slicer.')
  }
  details.push(
    'Voxel rebuild · ' +
      q.toFixed(3) +
      ' mm spacing. ' +
      odd +
      ' ambiguous columns filled. Inspect small details and openings.',
  )
  let m = surface({ nx, ny, nz, f }),
    solid = center(toMesh(m.pos, m.idx)),
    a = bounds(solid)
  return solid.scale(size.map((v, i) => v / a[i]))
}
function orient(m, s) {
  const choices = [
    [0, 0, 0],
    [180, 0, 0],
    [90, 0, 0],
    [-90, 0, 0],
    [0, 90, 0],
    [0, -90, 0],
  ]
  if (s.face !== 'auto') return center(m.rotate(choices[+s.face || 0]))
  let scores = choices.map((rot, i) => {
    let a = center(m.rotate(rot)),
      { vertProperties: p, triVerts: f } = a.getMesh(),
      risk = 0,
      contact = 0
    for (let j = 0; j < f.length; j += 3) {
      let a = f[j] * 3,
        b = f[j + 1] * 3,
        c = f[j + 2] * 3,
        z = (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a])
      if (z < 0) {
        if (Math.max(p[a + 2], p[b + 2], p[c + 2]) < 0.04) contact -= z
        else risk -= z
      }
    }
    return { a, i, score: risk - contact * 0.65 }
  })
  let best = scores.sort((a, b) => a.score - b.score)[0]
  details.push(
    'Best of six faces for contact and downward area · ' +
      ['unchanged', 'flip', 'X +90°', 'X −90°', 'Y +90°', 'Y −90°'][best.i],
  )
  return best.a
}
function imported(s) {
  let { pos: p, idx: i } = s.raw || {},
    m
  if (!p)
    return s.kind === 'mold'
      ? center(M.sphere(21, 56).scale([1, 0.82, 0.68]))
      : center(
          plate(94, 64, 8, 8)
            .add(cyl(47, 32, 7, 27, 34, 19))
            .subtract(cyl(47, 32, -1, 11, 45)),
        )
  requireOK(p.every(Number.isFinite), 'The model contains invalid coordinates.')
  if (s.rebuild) m = vox(p, i, s.res, 0)
  else {
    try {
      m = toMesh(p, i)
      requireOK(m.volume() > 1e-7)
    } catch (e) {
      throw Error(
        'Could not read a closed solid. Enable voxel repair and check the result for filled openings.',
      )
    }
  }
  return center(m)
}
function resized(s) {
  let m = imported(s),
    size = bounds(m),
    i = ['x', 'y', 'z'].indexOf(s.sizeBy),
    ratio = i === -1 ? s.scale / 100 : s.target / size[i]
  details.push(
    'Source · ' +
      size.map((q) => Number(q.toFixed(3))).join(' × ') +
      ' mm. Scale ' +
      Number((100 * ratio).toFixed(4)) +
      '%.',
  )
  return m.scale(ratio)
}
function prep(s) {
  let m = orient(resized(s), s)
  if (s.simplify > 0) m = center(m.simplify(s.simplify))
  let [w, d, h] = bounds(m)
  if (s.hollow) {
    let mesh = m.getMesh()
    m = vox(mesh.vertProperties, mesh.triVerts, s.res, s.wall)
    m = m.scale(bounds(m).map((v, i) => [w, d, h][i] / v))
    if (s.drain > 0) m = m.subtract(cyl((w * s.dx) / 100, (d * s.dy) / 100, -1, s.drain / 2, h + 2))
    details.push('Drain bores go all the way through. Verify that every cavity opens to the exterior.')
  }
  if (s.socket) {
    let next = m.subtract(cyl((s.sx * w) / 100, (s.sy * d) / 100, -1, s.sd / 2 + s.gap, s.depth + 1))
    requireOK(next.volume() < m.volume() - 0.001, 'The pocket misses the part. Adjust the center or depth.')
    m = next
  }
  if (s.text) {
    let a = chars(s, s.tw, s.th, s.tz + 0.15).translate([
      (s.tx * w) / 100 - s.tw / 2,
      (s.ty * d) / 100 - s.th / 2,
      s.engrave ? h - s.tz : h - 0.15,
    ])
    m = s.engrave ? m.subtract(a) : m.add(a)
  }
  if (s.foot) {
    let base = cyl(w / 2, d / 2, -s.ft, s.fd / 2, s.ft + 0.25)
    if (s.socket)
      base = base.subtract(cyl((s.sx * w) / 100, (s.sy * d) / 100, -s.ft - 1, s.sd / 2 + s.gap, s.ft + 2))
    if (s.hollow && s.drain > 0)
      base = base.subtract(cyl((w * s.dx) / 100, (d * s.dy) / 100, -s.ft - 1, s.drain / 2, s.ft + 2))
    m = m.add(base)
  }
  return center(m)
}
function mold(s) {
  let m = resized(s),
    [w, d, h] = bounds(m),
    t = s.t,
    x = w + 2 * t,
    y = d + 2 * t,
    z = h + 2 * t,
    mid = t + (h * s.seam) / 100,
    eps = s.gap
  m = m.translate([t, t, t])
  if (s.openMold) return block(0, 0, 0, x, y, t + (h * s.seam) / 100).subtract(m)
  let shell = block(0, 0, 0, x, y, z).subtract(m),
    a = shell.intersect(block(-1, -1, 0, x + 2, y + 2, mid)),
    b = shell.intersect(block(-1, -1, mid, x + 2, y + 2, z - mid))
  let r = t * 0.22
  for (let [u, v] of [
    [t / 2, t / 2],
    [x - t / 2, t / 2],
    [t / 2, y - t / 2],
  ]) {
    a = a.add(cyl(u, v, mid - 0.1, r, t * 0.35 + 0.1, r * 0.8))
    b = b.subtract(cyl(u, v, mid - 0.1, r + eps, t * 0.35 + 0.1 + eps, r * 0.8 + eps))
  }
  if (s.pour)
    b = b.subtract(cyl(t + (w * s.x) / 100, t + (d * s.y) / 100, mid - 0.5, s.pour / 2, z - mid + 1, s.pour))
  put('Upper mold', center(b.rotate([180, 0, 0])))
  details.push(
    'Three tapered keys register the halves. Inspect the parting line, undercuts and sprue contact before casting.',
  )
  return a
}
function split(m, s) {
  let size = bounds(m),
    bed = [s.bx, s.by, s.bz],
    grid = size.map((x, i) => Math.ceil(x / bed[i] - 1e-6)),
    pitch = size.map((x, i) => x / grid[i])
  if (grid.every((x) => x === 1)) {
    put('Body', m)
    return
  }
  requireOK(grid.reduce((a, b) => a * b, 1) <= 64, 'More than 64 tiles. Increase bed size or scale down.')
  let holes = [],
    n = 0
  if (s.pins) {
    let r = s.pin / 2 + s.fit,
      L = s.length / 2 + s.fit
    for (let a of seq(3))
      for (let j = 1; j < grid[a]; j++) {
        let b = (a + 1) % 3,
          c = (a + 2) % 3,
          z = j * pitch[a],
          rot = [
            [0, 90, 0],
            [-90, 0, 0],
            [0, 0, 0],
          ][a]
        if (L > pitch[a] * 0.42) continue
        for (let v of seq(grid[b]))
          for (let u of seq(grid[c])) {
            let placed = []
            for (let t of [0.25, 0.75, 0.5, 0.15, 0.85])
              for (let q of [0.5, 0.25, 0.75]) {
                let p = [0, 0, 0]
                p[a] = z
                p[b] = (v + t) * pitch[b]
                p[c] = (u + q) * pitch[c]
                if (
                  placed.length >= 2 ||
                  placed.some((y) => Math.hypot(p[b] - y[b], p[c] - y[c]) < r * 4) ||
                  Math.min(t * pitch[b], q * pitch[c], (1 - t) * pitch[b], (1 - q) * pitch[c]) < r + 1.5
                )
                  continue
                let probe = (radius, depth) =>
                  M.cylinder(depth * 2, radius, radius, 32, true)
                    .rotate(rot)
                    .translate(p)
                if (
                  !probe(r + 1.4, L + 1.2)
                    .subtract(m)
                    .isEmpty()
                )
                  continue
                holes.push(probe(r, L))
                placed.push(p)
                n++
              }
          }
      }
    if (n) {
      m = cut(m, holes)
      put('Dowel × ' + n, cyl(0, 0, 0, s.pin / 2, s.length))
    }
    details.push(
      n + ' alignment pins. Only thick, enclosed regions receive sockets. Check fit before printing all tiles.',
    )
  }
  for (let x of seq(grid[0]))
    for (let y of seq(grid[1]))
      for (let z of seq(grid[2]))
        put(
          'Tile ' + [x + 1, y + 1, z + 1].join('-'),
          m.intersect(block(...[x, y, z].map((j, i) => j * pitch[i]), ...pitch)),
        )
}
onmessage = async ({ data: s }) => {
  try {
    let mod = await Module({ locateFile: () => new URL('v/manifold.wasm', self.location.href).href })
    mod.setup()
    ;({ Manifold: M, CrossSection: C, Mesh } = mod)
    let m = (
      {
        forge,
        prep,
        mold,
        pattern,
        terrain: field,
        relief: field,
        trace: imageSolid,
        line: imageSolid,
        shadow: imageSolid,
      }[s.kind] || maker
    )(s)
    if (s.ops?.length) m = edits(m, s)
    if (s.compensate) m = m.scale([s.compX, s.compY, s.compZ].map((n) => 20 / n))
    requireOK(m && !m.isEmpty() && m.volume() > 0.00001, 'No usable material remains. Check the dimensions.')
    if (s.kind === 'shadow')
      details.push('Print one spacer for each gap, and one copy of every layer and sleeve.')
    if (s.kind === 'line' || s.kind === 'shadow')
      details.push('Use the layer selector to preview each separate file when available.')
    let start = parts.length
    if (s.split) split(center(m), s)
    else put({ mold: 'Lower mold', shadow: 'Layer 1' }[s.kind] || 'Body', m)
    parts = parts.slice(start).concat(parts.slice(0, start))
    postMessage({ parts, details, svgpath })
  } catch (e) {
    postMessage({ error: e.message || 'Geometry failed. Check the dimensions and try again.' })
  }
}
