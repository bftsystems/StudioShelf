// Create this worker from a Blob so it also runs when opened from disk.
window.fc.build =
  '(' +
  function rebuildWorker() {
    // Formcast geometry worker. Right-handed +Z up. Front camera looks along +Y.
    // A padded, sampled implicit solid is polygonized with face-consistent contours.
    const clamp = (x, l, h) => Math.max(l, Math.min(h, x)),
      mix = (a, b, t) => a + (b - a) * t
    function box(m) {
      const { w, h, mask } = m
      let l = w,
        r = 0,
        t = h,
        b = 0
      for (let y = 0, k = 0; y < h; y++)
        for (let x = 0; x < w; x++, k++)
          if (mask[k]) {
            if (x < l) l = x
            if (x > r) r = x
            if (y < t) t = y
            if (y > b) b = y
          }
      if (r - l < 2 || b - t < 2)
        throw Error('One outline is empty or too small. Edit the image and adjust its cutout.')
      return { l, t, b, r, W: r - l + 1, H: b - t + 1, ratio: (r - l + 1) / (b - t + 1) }
    }
    // Two-pass chamfer transform with complementary inside and outside distances.
    function distances(m) {
      const { w, h, mask } = m,
        N = w * h,
        d = new Float32Array(N)
      for (let y = 0, i = 0; y < h; y++)
        for (let x = 0; x < w; x++, i++) {
          const a = mask[i]
          d[i] =
            x === 0 || x === w - 1 || !y || y === h - 1
              ? a
                ? 0.5
                : 2048
              : mask[i - 1] != a || mask[i + 1] != a || mask[i - w] != a || mask[i + w] != a
                ? 0.5
                : 2048
        }
      for (let i = 0; i < N; i++) {
        if (i % w) d[i] = Math.min(d[i], d[i - 1] + 1)
        if (i >= w)
          d[i] = Math.min(
            d[i],
            d[i - w] + 1,
            i % w ? d[i - w - 1] + 1.414 : 2048,
            (i + 1) % w ? d[i - w + 1] + 1.414 : 2048,
          )
      }
      for (let i = N - 1; i >= 0; i--) {
        if ((i + 1) % w) d[i] = Math.min(d[i], d[i + 1] + 1)
        if (i < N - w)
          d[i] = Math.min(
            d[i],
            d[i + w] + 1,
            i % w ? d[i + w - 1] + 1.414 : 2048,
            (i + 1) % w ? d[i + w + 1] + 1.414 : 2048,
          )
      }
      for (let i = 0; i < N; i++) if (!mask[i]) d[i] = -d[i]
      return d
    }
    function sampler(m, sw, sh, axis) {
      const { w, h, W, H, l, t, dx = 0, dy = 0, zoom = 100 } = m
      const scale = 100 / zoom,
        ax = (W / sw) * scale,
        ay = (H / sh) * scale
      const cx = l + (W - 1) * 0.5 - dx * W * 0.01,
        cy = t + (H - 1) * 0.5 - dy * H * 0.01
      const norm = 2 / (ax + ay),
        d = distances(m)
      return (u, v, lum = false) => {
        const x = cx + u * ax,
          y = cy - v * ay
        if (x < 0 || y < 0 || x > w - 1 || y > h - 1)
          return lum ? 0 : -Math.max(0.05, Math.max(-x, -y, x - w + 1, y - h + 1) * norm)
        const a = Math.min(w - 2, x | 0),
          b = Math.min(h - 2, y | 0),
          p = b * w + a
        const f = lum ? m.light : d
        return (
          mix(mix(f[p], f[p + 1], x - a), mix(f[p + w], f[p + w + 1], x - a), y - b) * (lum ? 1 / 255 : norm)
        )
      }
    }
    function avg(a, key = 'ratio') {
      return a.reduce((v, x) => v + x[key], 0) / a.length
    }
    function solid(o, progress) {
      const all = o.images
      if (!all.length) throw Error('Add at least one photo.')
      for (let m of all) Object.assign(m, box(m))
      const first = all[0],
        mode = o.mode
      const multi = mode === 'multi',
        revolve = mode === 'revolve',
        relief = mode === 'relief'
      const front = all.filter((m) => m.a === 0 || m.a === 180),
        side = all.filter((m) => m.a === 90 || m.a === 270)
      const top = all.filter((m) => m.a < 0),
        extra = all.filter((m) => m.a >= 0 && m.a % 90)
      let sx = front.length ? avg(front) : 0,
        sy = side.length ? avg(side) : 0,
        sz = 1
      if (top.length) {
        const q = avg(top)
        if (!sx && !sy) {
          sx = Math.sqrt(q)
          sy = 1 / sx
          sz = Math.min(sx, sy) * 0.5
        } else if (!sy) sy = sx / q
        else if (!sx) sx = sy * q
      }
      if (!sx) sx = sy || (extra.length ? avg(extra) : 1)
      if (!sy) sy = sx
      if (!multi) {
        sx = first.ratio
        sz = 1
        sy = revolve ? sx : sx * (mode === 'inflate' ? 0.6 : 0.16)
      }
      const unit = o.res / Math.max(sx, sy, sz)
      let X = Math.max(8, sx * unit),
        Y = Math.max(8, sy * unit),
        Z = Math.max(8, sz * unit)
      if (!multi && !revolve)
        Y = mode === 'inflate' ? Math.max(16, Math.min(X, Z) * 0.65) : relief ? Math.max(24, o.res * 0.21) : 8
      // Even sampling about the center, with air on every boundary.
      const nx = 2 * Math.ceil(X / 2) + 5,
        ny = 2 * Math.ceil(Y / 2) + 5,
        nz = 2 * Math.ceil(Z / 2) + 5
      const ox = (nx - 1) / 2,
        oy = (ny - 1) / 2,
        oz = (nz - 1) / 2,
        xy = nx * ny
      const f = new Float32Array(xy * nz)
      const cap = o.flat ? Math.max(0.9, 0.014 * Z) : 0
      const table = (a, n, m) => {
        const d = new Float32Array(n * m)
        d.fill(1e4)
        for (let item of a) {
          let up = item.a < 0,
            alongX = up || item.a === 0 || item.a === 180
          const s = sampler(item, alongX ? X : Y, up ? Y : Z)
          for (let j = 0, p = 0; j < m; j++)
            for (let i = 0; i < n; i++, p++) {
              const u = (i - (n - 1) * 0.5) * (item.a === 180 || item.a === 270 ? -1 : 1),
                v = (j - (m - 1) * 0.5) * (item.a === -2 ? -1 : 1)
              const val = s(u, v)
              d[p] = d[p] === 1e4 ? val : mix(Math.min(d[p], val), Math.max(d[p], val), o.robust || 0)
            }
        }
        return d
      }
      if (multi) {
        let fx = table(front, nx, nz),
          fy = table(side, ny, nz),
          fz = table(top, nx, ny)
        const range = (A, n, k) => {
          let a = 0,
            b = n - 1
          while (a < n && A[n * k + a] < 0) a++
          while (b >= 0 && A[n * k + b] < 0) b--
          if (a > b) return [0, 0.5]
          let l = a,
            r = b
          if (a > 0) l -= A[n * k + a] / (A[n * k + a] - A[n * k + a - 1])
          if (b < n - 1) r += A[n * k + b] / (A[n * k + b] - A[n * k + b + 1])
          return [(l + r) * 0.5, Math.max(0.51, (r - l) * 0.5)]
        }
        for (let k = 0, p = 0; k < nz; k++) {
          const [cx, rx] = range(fx, nx, k),
            [cy, ry] = range(fy, ny, k)
          const lz = Math.min(k - oz + Z * 0.5 - cap, oz + Z * 0.5 - k)
          let round = front.length && side.length && o.round
          for (let j = 0; j < ny; j++) {
            let l = Math.min(lz, fy[k * ny + j], Y * 0.5 - Math.abs(j - oy)),
              v = (j - cy) / ry
            for (let i = 0; i < nx; i++, p++) {
              let val = Math.min(l, X * 0.5 - Math.abs(i - ox), fx[k * nx + i], fz[j * nx + i])
              if (round && val > -3) {
                let u = (i - cx) / rx
                val = Math.min(val, (1 - Math.sqrt(u * u + v * v)) * Math.min(rx, ry))
              }
              f[p] = val
            }
          }
        }
        for (let h = 0; h < extra.length; h++) {
          let m = extra[h],
            s = sampler(m, m.ratio * Z, Z),
            c = Math.cos((m.a * Math.PI) / 180),
            r = Math.sin((m.a * Math.PI) / 180)
          for (let k = 0, p = 0; k < nz; k++)
            for (let j = 0; j < ny; j++)
              for (let i = 0; i < nx; i++, p++)
                if (f[p] > -1) {
                  f[p] = Math.min(f[p], s((i - ox) * c + (j - oy) * r, k - oz))
                }
          progress(20 + (30 * (h + 1)) / extra.length)
        }
      } else {
        const s = sampler(first, X, Z),
          g = new Float32Array(nx * nz)
        let max = 0
        for (let k = 0, p = 0; k < nz; k++)
          for (let i = 0; i < nx; i++, p++) {
            let d = (g[p] = s(i - ox, k - oz))
            if (d > max) max = d
          }
        for (let k = 0; k < nz; k++)
          for (let i = 0; i < nx; i++) {
            const x = i - ox,
              z = k - oz,
              v = g[k * nx + i],
              e = Math.min(z + Z * 0.5 - cap, Z * 0.5 - z)
            let low = -Y * 0.5,
              high = Y * 0.5
            if (mode === 'inflate') {
              high = Math.max(0.7, high * Math.sqrt(clamp(v / Math.max(max, 0.1), 0, 1)))
              low = -high
            }
            if (relief) {
              const a = s(x, z, true),
                light = o.invert ? 1 - a : a
              low = high - Y * (0.24 + 0.76 * light)
            }
            for (let j = 0; j < ny; j++) {
              const y = j - oy
              let val
              if (revolve) {
                let r = Math.sqrt(x * x + y * y)
                val = Math.min(X * 0.5 - r, Math.max(s(r, z), s(-r, z)))
              } else val = Math.min(v, y - low, high - y, X * 0.5 - Math.abs(x))
              f[k * xy + j * nx + i] = Math.min(e, val)
            }
          }
      }

      // Normalize relative depth against each visible ray's own physical span.
      if (o.depthStrength && (multi || mode === 'inflate'))
        for (let m of all) {
          if (!m.depthMap || m.a < 0 || m.a % 90) continue
          const side = multi && (m.a === 90 || m.a === 270),
            reverse = multi && (m.a === 180 || m.a === 90)
          const count = side ? ny : nx,
            span = side ? nx : ny,
            inc = side ? 1 : nx
          const depth = sampler({ ...m, light: m.depthMap }, side ? Y : X, Z)
          const dir = reverse ? -inc : inc
          const light = sampler(m, side ? Y : X, Z)
          for (let k = 1; k < nz - 1; k++)
            for (let i = 1; i < count - 1; i++) {
              let first = k * xy + i * (side ? nx : 1) + (reverse ? (span - 1) * inc : 0)
              let lo = 0,
                hi = span - 1
              while (lo < hi && f[first + lo * dir] < 0) lo++
              while (hi > lo && f[first + hi * dir] < 0) hi--
              if (hi - lo < 4) continue
              let u = (i - (count - 1) / 2) * (multi && (m.a === 180 || m.a === 270) ? -1 : 1),
                z = k - oz
              let d = depth(u, z, true),
                blur =
                  (depth(u - 2, z, true) +
                    depth(u + 2, z, true) +
                    depth(u, z + 2, true) +
                    depth(u, z - 2, true)) *
                  0.25
              const front =
                lo - f[first + lo * dir] / Math.max(0.001, f[first + lo * dir] - f[first + (lo - 1) * dir])
              const high =
                hi + f[first + hi * dir] / Math.max(0.001, f[first + hi * dir] - f[first + (hi + 1) * dir])
              const value = light(u, z, true),
                local =
                  (light(u - 2, z, true) +
                    light(u + 2, z, true) +
                    light(u, z + 2, true) +
                    light(u, z - 2, true)) *
                  0.25
              const detail = clamp(0.15 * (1 - d) + 0.35 * (blur - d) + 0.12 * (local - value), 0, 0.23)
              let shift =
                Math.min((high - front) * 0.24, detail * Math.min(span * 0.65, Z * 0.24)) * o.depthStrength
              for (let j = Math.max(1, lo - 2); j < front + shift + 1.5; j++) {
                let pos = first + j * dir
                f[pos] = Math.min(f[pos], j - front - shift)
              }
            }
        }
      // Force a strict exterior even with shifted masks. Never leave a zero on a lattice vertex.
      for (let k = 0, p = 0; k < nz; k++)
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++, p++) {
            if (!i || !j || !k || i === nx - 1 || j === ny - 1 || k === nz - 1) f[p] = -1
            else if (Math.abs(f[p]) < 0.001) f[p] = f[p] > 0 ? 0.001 : -0.001
          }
      progress(52)
      return { f, nx, ny, nz, ratios: multi ? null : [sx, sy, sz] }
    }
    // Cube corners are numbered x + 2y + 4z. Face rings wind outward.
    // Always connect around the occupied corner on checkerboard faces, so neighbors agree.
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
        let e = face.map((a, i) =>
          edges.findIndex((pair) => pair.includes(a) && pair.includes(face[(i + 1) % 4])),
        )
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
    function components(mesh, largest) {
      const { pos, idx } = mesh,
        n = pos.length / 3,
        p = new Int32Array(n).fill(-1)
      function root(a) {
        while (p[a] >= 0) {
          if (p[p[a]] >= 0) p[a] = p[p[a]]
          a = p[a]
        }
        return a
      }
      for (let i = 0; i < idx.length; i += 3) {
        let a = root(idx[i])
        for (let j = 1; j <= 2; j++) {
          let b = root(idx[i + j])
          if (a === b) continue
          if (p[a] > p[b]) {
            let t = a
            a = b
            b = t
          }
          p[a] += p[b]
          p[b] = a
        }
      }
      let count = 0,
        keep = 0
      for (let i = 0; i < n; i++)
        if (p[i] < 0) {
          count++
          if (p[i] < p[keep]) keep = i
        }
      if (!largest || count === 1) return { parts: count, removed: 0 }
      let map = new Int32Array(n).fill(-1),
        next = 0,
        q = 0
      for (let i = 0; i < n; i++)
        if (root(i) === keep) {
          map[i] = next++
          pos[3 * next - 3] = pos[3 * i]
          pos[3 * next - 2] = pos[3 * i + 1]
          pos[3 * next - 1] = pos[3 * i + 2]
        }
      for (let v of idx) if (map[v] >= 0) idx[q++] = map[v]
      mesh.idx = idx.slice(0, q)
      mesh.pos = pos.slice(0, next * 3)
      return { parts: 1, removed: count - 1 }
    }
    // A directed edge is visited once per triangle. On a closed, oriented 2-manifold
    // its reverse occurs exactly once. Also build the adjacency used by smoothing.
    function checkAndSmooth({ pos, idx }, strength, protect) {
      const n = pos.length / 3,
        start = new Uint32Array(n + 1),
        nb = new Uint32Array(idx.length)
      for (let i of idx) start[i + 1]++
      for (let i = 1; i <= n; i++) start[i] += start[i - 1]
      let next = start.slice()
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i],
          b = idx[i + 1],
          c = idx[i + 2]
        nb[next[a]++] = b
        nb[next[b]++] = c
        nb[next[c]++] = a
      }
      let bad = 0
      for (let i = 0; i < n; i++)
        for (let q = start[i]; q < start[i + 1]; q++) {
          let j = nb[q],
            matches = 0
          for (let k = start[j]; k < start[j + 1]; k++) if (nb[k] === i) matches++
          if (matches !== 1) bad++
        }
      if (bad) throw Error('Open or non-manifold surface. Change resolution or clean up the cutouts.')
      let other = new Float32Array(pos.length),
        cur = pos
      let iter = Math.round(strength * 0.23)
      for (let pass = 0; pass < iter; pass++) {
        let factor = 0.53
        for (let i = 0, p = 0; i < n; i++, p += 3) {
          let x = 0,
            y = 0,
            z = 0
          for (let j = start[i]; j < start[i + 1]; j++) {
            let k = 3 * nb[j]
            x += cur[k]
            y += cur[k + 1]
            z += cur[k + 2]
          }
          const count = start[i + 1] - start[i]
          if (protect)
            factor =
              0.53 / (1 + 2.7 * Math.hypot(cur[p] - x / count, cur[p + 1] - y / count, cur[p + 2] - z / count))
          other[p] = mix(cur[p], x / count, factor)
          other[p + 1] = mix(cur[p + 1], y / count, factor)
          other[p + 2] = mix(cur[p + 2], z / count, factor)
        }
        const sw = cur
        cur = other
        other = sw
      }
      if (cur !== pos) pos.set(cur)
    }
    // A local integral volume estimates cavity shading for the preview only.
    function occlusion({ nx, ny, nz, f }, pos) {
      const xy = nx * ny,
        p = new Int32Array(f.buffer)
      for (let z = 0, i = 0; z < nz; z++)
        for (let y = 0; y < ny; y++) {
          let run = 0
          for (let x = 0; x < nx; x++, i++) {
            run += +(f[i] > 0)
            p[i] = run + (y ? p[i - nx] : 0) + (z ? p[i - xy] : 0) - (y && z ? p[i - xy - nx] : 0)
          }
        }
      const occ = new Uint8Array(pos.length / 3),
        R = Math.max(nx, ny, nz)
      for (let i = 0, k = 0; i < pos.length; i += 3, k++) {
        let v = 0
        for (let r of [Math.round(R * 0.045), Math.round(R * 0.108)]) {
          const a = Math.max(0, Math.round(pos[i] - r)),
            b = Math.min(nx - 1, Math.round(pos[i] + r))
          const c = Math.max(0, Math.round(pos[i + 1] - r)) * nx,
            d = Math.min(ny - 1, Math.round(pos[i + 1] + r)) * nx
          const e = Math.max(0, Math.round(pos[i + 2] - r)) * xy,
            h = Math.min(nz - 1, Math.round(pos[i + 2] + r)) * xy
          let count =
            p[b + d + h] -
            p[a + d + h] -
            p[b + c + h] -
            p[b + d + e] +
            p[a + c + h] +
            p[b + c + e] +
            p[a + d + e] -
            p[a + c + e]
          v += Math.max(0, count / (8 * r * r * r) - 0.49)
        }
        occ[k] = clamp(1 - v * 1.9, 0, 1) * 255
      }
      return occ
    }
    function generate(o, progress = () => {}) {
      progress(8)
      let field = solid(o, progress)
      const mesh = surface(field)
      progress(73)
      const stats = components(mesh, o.largest)
      checkAndSmooth(mesh, o.smooth, o.protect)
      const ao = occlusion(field, mesh.pos)
      field.f = null
      const { pos, idx } = mesh,
        min = [Infinity, Infinity, Infinity],
        max = [-Infinity, -Infinity, -Infinity]
      for (let i = 0; i < pos.length; i++) {
        let a = i % 3
        min[a] = Math.min(min[a], pos[i])
        max[a] = Math.max(max[a], pos[i])
      }
      const size = max.map((v, i) => v - min[i])
      if (Math.min(...size) < 0.15) throw Error('The result is too thin. Check that the views overlap.')
      for (let i = 0; i < pos.length; i++) pos[i] = (pos[i] - min[i % 3]) / size[i % 3]
      let volume = 0
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i] * 3,
          b = idx[i + 1] * 3,
          c = idx[i + 2] * 3
        volume +=
          pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) +
          pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) +
          pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])
      }
      if (volume < 0)
        for (let i = 0; i < idx.length; i += 3) {
          let t = idx[i + 1]
          idx[i + 1] = idx[i + 2]
          idx[i + 2] = t
        }
      if (!isFinite(volume) || !volume) throw Error('The result has no volume. Check your cutouts.')
      const ratios = field.ratios || size
      if (o.mode === 'extrude' || o.mode === 'relief')
        ratios[1] = (o.mode === 'relief' ? 0.1 : 0.06) * Math.max(ratios[0], ratios[2])
      // Rigid rotation by -90 degrees about X, followed by translation onto Z=0.
      if (o.lay) {
        for (let i = 0; i < pos.length; i += 3) {
          const y = pos[i + 1]
          pos[i + 1] = pos[i + 2]
          pos[i + 2] = 1 - y
        }
        const d = ratios[1]
        ratios[1] = ratios[2]
        ratios[2] = d
      }
      progress(100)
      return { pos, idx, ao, ratios, volume: Math.abs(volume) / 6, ...stats }
    }

    onmessage = ({ data }) => {
      try {
        const model = generate(data, (progress) => postMessage({ progress }))
        postMessage({ model }, [model.pos.buffer, model.idx.buffer, model.ao.buffer])
      } catch (e) {
        postMessage({ error: e.message })
      }
    }
  }.toString() +
  ')()'
