// Formcast interface and image tools
;(() => {
  'use strict'
  const T = window.FormcastThree
  function canvas(w, h) {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return c
  }
  function resize(source, w, h) {
    const c = canvas(w, h),
      g = c.getContext('2d', { willReadFrequently: true })
    g.imageSmoothingQuality = 'high'
    g.drawImage(source, 0, 0, w, h)
    return c
  }
  async function decode(src, name, max = 1152) {
    const img = new Image()
    img.src = src
    await img.decode()
    const f = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.round(img.naturalWidth * f),
      h = Math.round(img.naturalHeight * f)
    if (Math.min(w, h) < 4) throw Error('Choose an image at least four pixels across.')
    const c = resize(img, w, h),
      m = { name, c, w, h, dx: 0, dy: 0, zoom: 100, threshold: 15, source: 'background', invert: false }
    pixels(m)
    m.source = m.alpha ? 'alpha' : 'background'
    m.mask = segment(m)
    return m
  }
  function pixels(m) {
    const { c, w, h } = m,
      N = w * h,
      rgba = c.getContext('2d').getImageData(0, 0, w, h).data
    const light = (m.light = new Uint8Array(N))
    let count = 0,
      rr = [],
      gg = [],
      bb = []
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i++) {
        const p = i * 4
        light[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]
        if (rgba[p + 3] < 115) count++
        if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) {
          rr.push(rgba[p])
          gg.push(rgba[p + 1])
          bb.push(rgba[p + 2])
        }
      }
    const median = (a) => a.sort((x, y) => x - y)[a.length >> 1],
      r = median(rr),
      g = median(gg),
      b = median(bb)
    const d = (m.bg = new Uint8Array(N)),
      alpha = (m.trans = new Uint8Array(N))
    let noisy = 0
    for (let i = 0; i < N; i++) {
      let k = i * 4
      d[i] = Math.sqrt(((rgba[k] - r) ** 2 + (rgba[k + 1] - g) ** 2 + (rgba[k + 2] - b) ** 2) / 3)
      alpha[i] = rgba[k + 3]
      if ((i % w === 0 || i % w === w - 1 || i < w || i >= N - w) && d[i] > 36) noisy++
    }
    m.noisy = noisy > 0.08 * (2 * w + 2 * h)
    m.alpha = count > 0.005 * N
  }
  function segment(m) {
    const arr = { alpha: m.trans, background: m.bg, light: m.light, dark: m.light, smart: m.smart }[m.source]
    const mask = new Uint8Array(m.w * m.h)
    const cut = (m.source === 'alpha' ? 50 : m.threshold) * 2.55
    for (let i = 0; i < mask.length; i++) {
      const yes = m.source === 'frame' || (m.source === 'dark' ? arr[i] < cut : arr[i] >= cut)
      mask[i] = yes !== m.invert ? 1 : 0
    }
    if (m.source === 'background' || m.source === 'smart') removeDust(mask, m.w, m.h)
    return mask
  }
  function removeDust(mask, w, h) {
    const n = mask.length,
      seen = new Uint8Array(n),
      q = new Int32Array(n)
    let max = 0
    for (let k = 0; k < n; k++)
      if (mask[k] && !seen[k]) {
        let t = 1
        q[0] = k
        seen[k] = 1
        for (let i = 0; i < t; i++) {
          let p = q[i]
          if (p % w > 0 && mask[p - 1] && !seen[p - 1]) {
            q[t++] = p - 1
            seen[p - 1] = 1
          }
          if (p % w < w - 1 && mask[p + 1] && !seen[p + 1]) {
            q[t++] = p + 1
            seen[p + 1] = 1
          }
          if (p >= w && mask[p - w] && !seen[p - w]) {
            q[t++] = p - w
            seen[p - w] = 1
          }
          if (p < n - w && mask[p + w] && !seen[p + w]) {
            q[t++] = p + w
            seen[p + w] = 1
          }
        }
        max = Math.max(max, t)
        if (t < Math.max(n * 0.00065, max * 0.0015)) for (let i = 0; i < t; i++) mask[q[i]] = 0
      }
  }
  function cover(m) {
    let n = 0
    for (let a of m.mask) n += a
    return n / m.mask.length
  }
  function rotate(m, flip) {
    delete m.depthMap
    const { w, h, c, mask, smart } = m,
      W = flip ? w : h,
      H = flip ? h : w
    const out = canvas(W, H),
      g = out.getContext('2d', { willReadFrequently: true })
    if (flip) {
      g.translate(w, 0)
      g.scale(-1, 1)
    } else {
      g.translate(h, 0)
      g.rotate(Math.PI / 2)
    }
    g.drawImage(c, 0, 0)
    function turn(a) {
      const b = new Uint8Array(a.length)
      for (let j = 0, i = 0; j < h; j++)
        for (let k = 0; k < w; k++, i++) b[flip ? j * w + w - 1 - k : k * h + h - 1 - j] = a[i]
      return b
    }
    Object.assign(m, { c: out, w: W, h: H, mask: turn(mask), smart: smart && turn(smart) })
    pixels(m)
  }
  let inferenceWorker,
    pending = Promise.resolve(),
    loaded
  function getAI() {
    if (!loaded)
      loaded = new Promise((resolve, reject) => {
        if (window.formcastAI) return resolve()
        const script = document.createElement('script')
        script.src = './cutout.js'
        script.onload = resolve
        script.onerror = () => {
          loaded = null
          reject(Error('The optional cutout files could not load. Try the background or brightness tools.'))
        }
        document.head.append(script)
      })
    return loaded
  }
  async function smart(m) {
    if (m.smart) return
    await getAI()
    const task = pending.then(
      () =>
        new Promise((resolve, reject) => {
          if (!inferenceWorker) {
            const url = URL.createObjectURL(new Blob([window.formcastAI.code], { type: 'text/javascript' }))
            inferenceWorker = new Worker(url)
            URL.revokeObjectURL(url)
            inferenceWorker.postMessage(window.formcastAI.bytes)
          }
          let timeout = setTimeout(() => fail('Cutout took too long. Try a plain background.'), 75000)
          function fail(msg) {
            clearTimeout(timeout)
            inferenceWorker?.terminate()
            inferenceWorker = null
            reject(Error(msg))
          }
          inferenceWorker.onerror = (e) => fail(e.message || 'Smart cutout unavailable.')
          inferenceWorker.onmessage = ({ data }) => {
            clearTimeout(timeout)
            if (data.error) return fail(data.error)
            const c = canvas(320, 320),
              ctx = c.getContext('2d'),
              im = ctx.createImageData(320, 320)
            for (let i = 0; i < data.length; i++) {
              im.data[4 * i] = data[i]
              im.data[4 * i + 3] = 255
            }
            ctx.putImageData(im, 0, 0)
            const d = resize(c, m.w, m.h).getContext('2d').getImageData(0, 0, m.w, m.h).data
            m.smart = new Uint8Array(d.length / 4)
            for (let i = 0; i < m.smart.length; i++) m.smart[i] = d[i * 4]
            resolve()
          }
          const rgba = resize(m.c, 320, 320).getContext('2d').getImageData(0, 0, 320, 320).data
          inferenceWorker.postMessage(rgba, [rgba.buffer])
        }),
    )
    pending = task.catch(() => {})
    return task
  }

  const vertexShader = `
varying vec3 n,p;
varying float occ;
attribute float ao;
void main(){
 n=normalize(normalMatrix*normal);
 p=position;
 occ=ao;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
  const fragmentShader = `
varying vec3 n,p;
varying float occ;
uniform vec3 tint;
void main(){
 vec3 N=normalize(n);
 vec3 l=normalize(vec3(-.62,.86,.47));
 vec3 r=normalize(vec3(.8,.56,-.64));
 float a=dot(N,l),b=dot(N,r);
 float dif=sqrt(clamp((a+.24)*.84,.0,1.));
 float spec=pow(max(dot(N,normalize(l+vec3(0.,0.,1.))),0.),30.);
 float rim=pow(1.-clamp(N.z,0.,1.),3.);
 float gloss=pow(max(.0,dot(N,normalize(vec3(.92,.42,.2)))),8.);
 vec3 c=tint*(.48+.415*dif+.072*N.y+.21*max(b,0.)) + vec3(.078,.071,.056)*spec +
 vec3(.16,.16,.16)*gloss+.15*rim+vec3(-.038,-.018,.004)*(1.-dif);
 c*=.52+.48*occ;
 gl_FragColor=vec4(c,1.);
}`
  const groundShader = `
varying vec3 p;
uniform vec3 dim;
uniform float stepmm,lines,zoom,fade;
void main(){
 vec2 uv=p.xy/stepmm;
 vec2 g=abs(fract(uv-.5)-.5)/max(fwidth(uv),vec2(.001));
 float line=1.-min(min(g.x,g.y),1.);
 float dist=length(p.xy)/zoom;
 float a=exp(-dist*dist*1.6);
 vec2 t=p.xy/max(dim.xy*.5,vec2(.0001));
 float shadow=.42*exp(-dot(t,t)*.64)+.44*(1.-smoothstep(.75,1.12,length(t)));
 float grid=lines*line*a*.25;
 gl_FragColor=vec4(vec3(.56)*grid/(grid+shadow+.00001),fade*clamp(grid+shadow,.0,.87));
}`
  class View {
    constructor() {
      this.canvas = $('scene')
      this.wrap = $('stage')
      this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 50000)
      this.cam.up.set(0, 0, 1)
      this.scene = new T.Scene()
      try {
        this.gl = new T.WebGLRenderer({
          canvas: this.canvas,
          alpha: true,
          antialias: true,
          preserveDrawingBuffer: true,
        })
        this.gl.setPixelRatio(Math.min(devicePixelRatio, 2))
      } catch (_) {
        this.gl = null
      }
      if (!this.gl) this.fallback = this.canvas.getContext('2d')
      this.dims = [70, 70, 100]
      this.grid = true
      this.color = [0.963, 0.922, 0.855]
      this.mat = new T.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { tint: { value: new T.Vector3(...this.color) } },
      })
      this.wire = new T.MeshBasicMaterial({ wireframe: true, color: 0xf5bf88, transparent: true, opacity: 0.5 })
      this.bg = new T.Mesh(
        new T.PlaneGeometry(16000, 16000),
        new T.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: {
            dim: { value: new T.Vector3() },
            stepmm: { value: 10 },
            lines: { value: 1 },
            zoom: { value: 1 },
            fade: { value: 1 },
          },
          vertexShader:
            'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
          fragmentShader: groundShader,
        }),
      )
      this.scene.add(this.bg)
      this.reset()
      this.events()
      new ResizeObserver(() => this.render()).observe(this.wrap)
    }
    reset() {
      this.yaw = -0.59
      this.pitch = 0.27
      this.zoom = 1
      this.pan = [0, 0]
      this.render()
    }
    aim(a, p) {
      this.yaw = a
      this.pitch = p
      this.pan = [0, 0]
      this.render()
    }
    update(mesh, dims) {
      this.obj?.geometry.dispose()
      if (this.obj) this.scene.remove(this.obj)
      this.obj = null
      this.data = mesh
      this.dims = dims || [70, 70, 100]
      if (mesh) {
        let g = new T.BufferGeometry(),
          p = mesh.pos.slice()
        for (let i = 0; i < p.length; i++) p[i] = (p[i] - 0.5) * dims[i % 3]
        g.setAttribute('position', new T.BufferAttribute(p, 3))
        g.setIndex(new T.BufferAttribute(mesh.idx, 1))

        g.computeVertexNormals()
        // Smooth lighting across triangulation noise without changing exported positions.
        const f = mesh.idx,
          n = g.attributes.normal.array,
          ao = mesh.ao.slice()
        const x = new Float32Array(n.length),
          y = new Float32Array(ao.length),
          cnt = new Float32Array(ao.length)
        for (let k = 0; k < 4; k++) {
          x.fill(0)
          y.fill(0)
          cnt.fill(0)
          for (let u = 0; u < f.length; u += 3)
            for (let j = 0; j < 3; j++) {
              const i = f[u + j],
                b = f[u + ((j + 1) % 3)],
                a = 3 * i,
                c = 3 * b
              const dot = n[a] * n[c] + n[a + 1] * n[c + 1] + n[a + 2] * n[c + 2]
              if (dot < 0.75) continue
              x[a] += n[c]
              x[a + 1] += n[c + 1]
              x[a + 2] += n[c + 2]
              y[i] += ao[b]
              cnt[i]++
            }
          for (let i = 0, a = 0; i < cnt.length; i++, a += 3)
            if (cnt[i]) {
              const u = x[a] + n[a] * 2,
                v = x[a + 1] + n[a + 1] * 2,
                w = x[a + 2] + n[a + 2] * 2,
                s = 1 / Math.sqrt(u * u + v * v + w * w)
              n[a] = u * s
              n[a + 1] = v * s
              n[a + 2] = w * s
              ao[i] = Math.round((ao[i] * 2 + y[i]) / (cnt[i] + 2))
            }
        }
        g.setAttribute('ao', new T.BufferAttribute(ao, 1, true))
        this.obj = new T.Mesh(g, this.wired ? this.wire : this.mat)
        this.scene.add(this.obj)
      }
      this.render()
    }
    render() {
      if (this.frame) return
      this.frame = requestAnimationFrame(() => {
        this.frame = 0
        this.draw()
      })
    }
    draw() {
      const w = this.wrap.clientWidth,
        h = this.wrap.clientHeight
      if (!w || !h) return
      if (this.w !== w || this.h !== h) {
        if (this.gl) this.gl.setSize(w, h, false)
        else {
          this.canvas.width = w
          this.canvas.height = h
        }
        this.w = w
        this.h = h
      }
      const c = this.cam,
        a = this.yaw,
        b = this.pitch,
        d = this.dims
      const length = Math.max(...d)
      const size = Math.max(
        d[2] * 1.27 + Math.max(d[0], d[1]) * 0.31,
        Math.hypot(d[0], d[1]) * 0.94,
        (1.28 * Math.max(d[0], d[1]) * h) / w,
      )
      // Reserve space for the orbit toolbar, including on short screens.
      this.span = (size / this.zoom) * (1.065 + Math.max(0, 650 - h) * 0.00042)
      const dy = this.span * 0.5,
        dx = (dy * w) / h
      c.left = -dx
      c.right = dx
      c.top = dy
      c.bottom = -dy
      c.position
        .set(Math.sin(a) * Math.cos(b), -Math.cos(a) * Math.cos(b), Math.sin(b))
        .multiplyScalar(length * 5 + 200)
      c.lookAt(0, 0, 0)
      c.translateX((-this.pan[0] * this.span) / h)
      c.translateY(((this.pan[1] - Math.min(16, h * 0.024)) * this.span) / h)
      c.updateProjectionMatrix()
      c.updateMatrixWorld()
      const u = this.bg.material.uniforms
      u.dim.value.set(...d)
      u.zoom.value = this.span
      u.stepmm.value = 10 ** Math.floor(Math.log10(this.span / 9))
      if (this.span / u.stepmm.value > 35) u.stepmm.value *= 5
      else if (this.span / u.stepmm.value > 19) u.stepmm.value *= 2
      u.lines.value = +this.grid
      u.fade.value = clamp(b * 12, 0, 1)
      this.bg.position.z = -d[2] / 2 - 0.001
      this.bg.visible = !!this.obj && b > 0.02
      if (this.obj) this.obj.material = this.wired ? this.wire : this.mat
      if (this.gl) this.gl.render(this.scene, c)
      else this.software()
      this.axes()
      if (this.auto) {
        this.yaw += 0.012
        this.render()
      }
    }
    axes() {
      const g = $('axes').getContext('2d'),
        m = this.cam.matrixWorldInverse.elements
      g.setTransform(2, 0, 0, 2, 0, 0)
      g.clearRect(0, 0, 92, 92)
      const colors = ['#f27d72', '#86d29a', '#80b5ff']
      const list = []
      for (let k = 0; k < 3; k++)
        for (let s of [-1, 1])
          list.push({ k, s, x: 46 + m[k * 4] * 31 * s, y: 46 - m[k * 4 + 1] * 31 * s, z: m[k * 4 + 2] * s })
      list.sort((a, b) => a.z - b.z)
      for (let { x, y, k, s } of list) {
        g.lineWidth = s > 0 ? 1.8 : 1.1
        g.strokeStyle = colors[k] + (s > 0 ? 'ee' : '62')
        g.beginPath()
        g.moveTo(46, 46)
        g.lineTo(x, y)
        g.stroke()
        g.fillStyle = s > 0 ? colors[k] : '#3a3e44'
        g.beginPath()
        g.arc(x, y, s > 0 ? 8 : 3, 0, Math.PI * 2)
        g.fill()
        g.stroke()
        if (s > 0) {
          g.textAlign = 'center'
          g.textBaseline = 'middle'
          g.font = 'bold 10px Inter, sans-serif'
          g.fillStyle = '#1b1e23'
          g.fillText('XYZ'[k], x, y + 0.4)
        }
      }
      this.axisList = list
    }
    events() {
      const c = this.canvas,
        pts = new Map()
      let pinch = 0
      function dist() {
        let [a, b] = Array.from(pts.values())
        return Math.hypot(a[0] - b[0], a[1] - b[1])
      }
      c.oncontextmenu = (e) => e.preventDefault()
      c.onpointerdown = (e) => {
        c.setPointerCapture(e.pointerId)
        pts.set(e.pointerId, [e.clientX, e.clientY])
        if (pts.size === 2) pinch = dist()
        this.auto = false
        $('spin').classList.remove('active')
      }
      c.onpointermove = (e) => {
        const p = pts.get(e.pointerId)
        if (!p) return
        const x = e.clientX - p[0],
          y = e.clientY - p[1]
        pts.set(e.pointerId, [e.clientX, e.clientY])
        if (pts.size === 2) {
          const r = dist()
          if (pinch > 1) this.zoom = clamp((this.zoom * r) / pinch, 0.2, 11)
          pinch = r
          this.pan[0] += x / 2
          this.pan[1] += y / 2
        } else if (e.buttons === 2 || e.shiftKey || e.buttons === 4) {
          this.pan[0] += x
          this.pan[1] += y
        } else {
          this.yaw -= x * 0.009
          this.pitch = clamp(this.pitch + y * 0.009, -1.5707, 1.5707)
        }
        this.render()
      }
      c.onpointerup = c.onpointercancel = c.onlostpointercapture = (e) => pts.delete(e.pointerId)
      c.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault()
          this.zoom = clamp(this.zoom * Math.exp(-0.0014 * e.deltaY), 0.2, 11)
          this.render()
        },
        { passive: false },
      )
      c.onkeydown = (e) => {
        if (!['ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft', '+', '-', '=', '0'].includes(e.key)) return
        e.preventDefault()
        if (e.key === '0') this.reset()
        else if (e.key.startsWith('Arrow')) {
          this.yaw += 0.14 * ((e.key === 'ArrowRight') - (e.key === 'ArrowLeft'))
          this.pitch = clamp(this.pitch + 0.14 * ((e.key === 'ArrowUp') - (e.key === 'ArrowDown')), -1.57, 1.57)
        } else this.zoom = clamp(this.zoom * (e.key === '-' ? 0.9 : 1.1), 0.2, 11)
        this.render()
      }
      $('axes').onclick = (e) => {
        const r = e.target.getBoundingClientRect()
        const pt = this.axisList.findLast(
          (v) =>
            Math.hypot(
              v.x - ((e.clientX - r.left) * 92) / r.width,
              v.y - ((e.clientY - r.top) * 92) / r.height,
            ) < 11,
        )
        if (!pt) {
          this.reset()
          return
        }
        const { k, s } = pt
        this.aim(k === 0 ? (s * Math.PI) / 2 : k === 1 && s === 1 ? Math.PI : 0, k === 2 ? s * 1.5707 : 0)
      }
    }
    // A depth-buffered software path keeps orbit and export available without WebGL.
    software() {
      const ctx = this.fallback,
        w = this.w,
        h = this.h
      if (!ctx) return
      ctx.clearRect(0, 0, w, h)
      if (!this.obj) return
      const g = this.obj.geometry,
        vs = g.attributes.position.array,
        ns = g.attributes.normal.array,
        idx = g.index.array
      const M = this.cam.matrixWorldInverse.elements,
        k = h / this.span
      let a = new Float32Array(vs.length),
        s = new Float32Array(vs.length / 3)
      const point = (x, y, z) => [
        (M[0] * x + M[4] * y + M[8] * z + M[12]) * k + w * 0.5,
        h * 0.5 - (M[1] * x + M[5] * y + M[9] * z + M[13]) * k,
      ]
      if (this.grid && this.pitch > 0.02) {
        let r = this.bg.material.uniforms.stepmm.value
        ctx.strokeStyle = '#8883'
        ctx.beginPath()
        for (let i = -20; i <= 20; i++) {
          ctx.moveTo(...point(i * r, -20 * r, this.bg.position.z))
          ctx.lineTo(...point(i * r, 20 * r, this.bg.position.z))
          ctx.moveTo(...point(-20 * r, i * r, this.bg.position.z))
          ctx.lineTo(...point(20 * r, i * r, this.bg.position.z))
        }
        ctx.stroke()
      }
      for (let i = 0; i < a.length; i += 3) {
        let x = vs[i],
          y = vs[i + 1],
          z = vs[i + 2]
        ;[a[i], a[i + 1]] = point(x, y, z)
        a[i + 2] = M[2] * x + M[6] * y + M[10] * z
        x = ns[i]
        y = ns[i + 1]
        z = ns[i + 2]
        let nx = M[0] * x + M[4] * y + M[8] * z,
          ny = M[1] * x + M[5] * y + M[9] * z,
          nz = M[2] * x + M[6] * y + M[10] * z
        s[i / 3] =
          (0.5 + 0.48 * Math.sqrt(Math.max(0, -0.5 * nx + 0.76 * ny + 0.47 * nz + 0.2)) + 0.13 * ny) *
          (128 + g.attributes.ao.array[i / 3] * 0.5)
      }
      const im = ctx.getImageData(0, 0, w, h),
        d = im.data,
        zbuf = new Float32Array(w * h).fill(-1e9)
      for (let t = 0; t < idx.length; t += 3) {
        let i = idx[t] * 3,
          j = idx[t + 1] * 3,
          l = idx[t + 2] * 3,
          x = a[i],
          y = a[i + 1],
          ux = a[j] - x,
          uy = a[j + 1] - y,
          vx = a[l] - x,
          vy = a[l + 1] - y,
          area = ux * vy - uy * vx
        if (area >= 0) continue
        const x1 = Math.min(w - 1, Math.max(x, a[j], a[l])),
          y1 = Math.min(h - 1, Math.max(y, a[j + 1], a[l + 1]))
        for (let Y = Math.max(0, Math.ceil(Math.min(y, a[j + 1], a[l + 1]))); Y <= y1; Y++)
          for (let X = Math.max(0, Math.ceil(Math.min(x, a[j], a[l]))); X <= x1; X++) {
            const u = ((X - x) * vy - (Y - y) * vx) / area,
              v = ((Y - y) * ux - (X - x) * uy) / area,
              r = 1 - u - v
            if (Math.min(r, u, v) < -1e-7) continue
            let z = r * a[i + 2] + u * a[j + 2] + v * a[l + 2],
              p = Y * w + X
            if (z <= zbuf[p]) continue
            zbuf[p] = z
            let light = r * s[i / 3] + u * s[j / 3] + v * s[l / 3]
            if (this.wired) light = Math.min(u, v, r) < 0.095 ? 247 : 60
            for (let q = 0; q < 3; q++) d[4 * p + q] = this.color[q] * light
            d[4 * p + 3] = 255
          }
      }
      ctx.putImageData(im, 0, 0)
    }
  }

  const $ = (s) => document.getElementById(s),
    all = (s) => Array.from(document.querySelectorAll(s))
  const clamp = (x, l, h) => Math.max(l, Math.min(h, x))
  const icon = (name) => '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-' + name + '"/></svg>'
  function icons(root = document) {
    root.querySelectorAll('[data-i]').forEach((i) => (i.outerHTML = icon(i.dataset.i)))
  }
  icons()
  const view = new View(),
    dlg = $('dialog')
  let showCutouts = false
  const angles = [0, 90, 180, 270, -1, -2],
    names = ['Front', 'Right', 'Back', 'Left', 'Top', 'Bottom']
  const label = (a) => names[angles.indexOf(a)] ?? Math.round(a * 100) / 100 + '°'
  const fmt = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 1 })
  const dimsInputs = [$('x'), $('y'), $('z')]
  const modes = {
    multi: 'Intersect the outlines from all camera views.',
    inflate: 'Estimate rounded depth from the first outline.',
    extrude: 'Give the first outline a constant thickness.',
    relief: 'Raise lighter pixels on a flat back. Use Entire image for a rectangular print.',
    revolve: 'Spin the first profile around its vertical center.',
  }
  let photos = [],
    model = null,
    sample = false,
    worker,
    timer,
    exporting = false,
    busy = false,
    res = 168,
    format = 'stl',
    locked = true,
    custom = false,
    dims = [68, 68, 100],
    toastTimer
  const entry = $('files')
  function slider(el, out) {
    el.style.setProperty('--value', ((el.value - el.min) / (el.max - el.min)) * 100 + '%')
    $(out).textContent = el.value + '%'
  }
  function toast(msg) {
    clearTimeout(toastTimer)
    $('toast').textContent = msg
    $('toast').hidden = false
    toastTimer = setTimeout(() => ($('toast').hidden = true), 4400)
  }
  function modal(title, html, wide = false) {
    $('dtitle').textContent = title
    $('body').innerHTML = html
    icons($('body'))
    $('actions').replaceChildren()
    dlg.classList.toggle('wide', wide)
    if (!dlg.open) dlg.showModal()
    dlg.scrollTop = 0
  }
  function action(txt, fn = () => dlg.close(), cls = 'normal') {
    const b = document.createElement('button')
    b.textContent = txt
    b.className = cls
    b.onclick = fn
    $('actions').append(b)
    return b
  }
  $('close').onclick = () => dlg.close()
  dlg.addEventListener('click', (e) => {
    if (e.target !== dlg) return
    const a = dlg.getBoundingClientRect()
    if (e.clientX < a.left || e.clientX > a.right || e.clientY < a.top || e.clientY > a.bottom) dlg.close()
  })
  function name(n) {
    $('modelname').textContent = n || 'Untitled model'
  }
  function status(msg = '', progress = null, error = false) {
    $('notice').hidden = !msg
    $('notice').classList.toggle('error', error)
    $('ntext').textContent = msg
    $('progress').hidden = progress == null
    if (progress != null) $('progress').value = progress
  }
  function health(text, cls = '') {
    $('healthtext').textContent = text
    $('health').className = cls
  }
  function updateUI() {
    $('export').disabled = !model || busy || exporting
    $('checks').disabled = !model || busy
    $('format').disabled = exporting
    $('add').disabled = busy
    $('empty').hidden = !!photos.length || busy
    $('tools').hidden = $('axes').hidden = $('rename').hidden = !photos.length
    $('sample').hidden = !sample
    $('assign').hidden = photos.length < 2
    $('restore').hidden = !!photos.length
    $('masks').hidden = !photos.length
    toggle($('masks'), showCutouts)
    $('clear').hidden = !photos.length
    $('count').textContent = photos.length
    $('mode').querySelector('[value=multi]').disabled = photos.length < 2
    const mode = $('mode').value
    $('invertRow').hidden = mode !== 'relief'
    $('layRow').hidden = !['extrude', 'relief'].includes(mode)
    $('flatRow').hidden = layFlat()
    $('roundRow').hidden =
      mode !== 'multi' ||
      !photos.some((p) => [0, 180].includes(p.a)) ||
      !photos.some((p) => [90, 270].includes(p.a))
    $('modeHelp').textContent =
      (mode !== 'multi' && photos.length > 1 ? 'Only the first image is used. ' : '') + modes[mode]
    if (
      mode === 'multi' &&
      photos.length &&
      !photos.some((p) => p.a < 0) &&
      (!photos.some((p) => p.a === 0 || p.a === 180) || !photos.some((p) => p.a === 90 || p.a === 270))
    )
      $('modeHelp').textContent = 'Depth is estimated. Include a front and side view for scale.'
    for (let el of dimsInputs) el.disabled = !model || busy
    $('lock').disabled = !model || busy
    $('faces').textContent = model ? fmt(model.idx.length / 3) + ' triangles' : ''
    $('volume').textContent = model ? fmt((model.volume * dims[0] * dims[1] * dims[2]) / 1000) + ' cm³' : ''
    if (model)
      health(
        model.parts > 1 ? model.parts + ' shells' : model.removed ? 'Watertight · cleaned' : 'Watertight',
        model.parts > 1 ? 'alert' : '',
      )
    else health(busy ? 'Importing images' : photos.length ? 'Building mesh' : 'No model', 'off')
    $('sizeHint').textContent = locked
      ? 'Proportions linked. Change one dimension to scale the model.'
      : 'Proportions unlocked. Each dimension can be set independently.'
    $('lock').classList.toggle('active', locked)
    $('lock').innerHTML = icon(locked ? 'link-2' : 'unlink-2')
    $('lock').title = (locked ? 'Unlock' : 'Link') + ' proportions'
    $('lock').setAttribute('aria-label', $('lock').title)
    dimsInputs.forEach((el, i) => (el.value = model ? +dims[i].toFixed(2) : ''))
    slider($('smooth'), 'smoothValue')
    all('[data-res]').forEach((el) => el.classList.toggle('active', +el.dataset.res === res))
    all('[data-fmt]').forEach((el) => el.classList.toggle('active', el.dataset.fmt === format))
    $('fmtName').textContent = exporting ? '…' : format.toUpperCase()
    for (let el of all('.toolbar button,.seg button'))
      el.setAttribute('aria-pressed', el.classList.contains('active'))
  }
  function layFlat() {
    return ['extrude', 'relief'].includes($('mode').value) && $('lay').checked
  }
  function pose() {
    view.auto = false
    toggle($('spin'), false)
    view.reset()
    if (layFlat()) view.aim(-0.18, 1.04)
  }
  function thumbnail(m) {
    const f = 220 / Math.max(m.w, m.h)
    return resize(m.c, Math.max(1, Math.round(m.w * f)), Math.max(1, Math.round(m.h * f))).toDataURL(
      'image/png',
    )
  }
  function maskThumb(m) {
    const f = 220 / Math.max(m.w, m.h),
      w = Math.max(1, Math.round(m.w * f)),
      h = Math.max(1, Math.round(m.h * f))
    const c = canvas(w, h),
      g = c.getContext('2d'),
      d = g.createImageData(w, h)
    for (let j = 0, p = 0; j < h; j++)
      for (let i = 0; i < w; i++, p += 4) {
        const fg = m.mask[Math.floor((j * m.h) / h) * m.w + Math.floor((i * m.w) / w)]
        d.data[p] = fg ? 255 : 0
        d.data[p + 1] = fg ? 175 : 0
        d.data[p + 2] = fg ? 116 : 0
        d.data[p + 3] = fg ? 255 : 0
      }
    g.putImageData(d, 0, 0)
    return c.toDataURL()
  }
  $('masks').onclick = () => {
    showCutouts = !showCutouts
    gallery()
  }
  function gallery() {
    $('depthRow').hidden = !photos.some((m) => m.depthMap)
    $('gallery').classList.toggle('masks', showCutouts)
    $('gallery').replaceChildren()
    photos.forEach((m, i) => {
      let b = document.createElement('button')
      b.className = 'photo'
      b.title = 'Edit ' + m.name + ' · ' + label(m.a)
      m.thumb ??= thumbnail(m)
      let trouble = cover(m) < 0.004 || (cover(m) > 0.965 && m.source !== 'frame')
      b.innerHTML =
        '<img alt="" class="thumb"><span class="bar">' +
        label(m.a) +
        icon('pencil') +
        '</span>' +
        (trouble ? '<span class="warning" title="Check this cutout">' + icon('triangle-alert') + '</span>' : '')
      b.querySelector('img').src = showCutouts ? maskThumb(m) : m.thumb
      b.onclick = () => edit(i)
      $('gallery').append(b)
    })
    updateUI()
  }
  function runWorker(text) {
    const u = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))
    try {
      return new Worker(u)
    } finally {
      URL.revokeObjectURL(u)
    }
  }
  function stop() {
    worker?.terminate()
    worker = null
    clearTimeout(timer)
  }
  function build(delay = 0) {
    if (busy) return
    stop()
    model = null
    updateUI()
    if (!photos.length) {
      view.update(null)
      status()
      return
    }
    const fail = (msg) => {
      stop()
      status(msg, null, true)
      view.update(null)
      updateUI()
      health('Check images', 'alert')
    }
    status('Building mesh…', 3)
    timer = setTimeout(() => {
      try {
        const mode = $('mode').value
        const images = (mode === 'multi' ? photos.filter((m) => !m.omit) : photos.slice(0, 1)).map(
          ({ w, h, mask, a, light, dx, dy, zoom, depthMap }) => ({
            w,
            h,
            mask,
            a,
            depthMap,
            light: mode === 'relief' || depthMap ? light : null,
            dx,
            dy,
            zoom,
          }),
        )
        const w = (worker = runWorker(window.fc.build))
        w.onerror = (e) => {
          if (w === worker) fail(e.message || 'Mesh worker failed. Try a lower detail level.')
        }
        w.onmessage = ({ data: d }) => {
          if (w !== worker) return
          if (d.error) {
            fail(d.error)
            return
          }
          if (d.progress) {
            status(d.progress < 55 ? 'Combining outlines…' : 'Checking mesh…', d.progress)
            return
          }
          model = d.model
          stop()
          if (!custom) {
            let max = Math.max(...model.ratios)
            dims = model.ratios.map((v) =>
              clamp(targetZ && !layFlat() ? (v / model.ratios[2]) * targetZ : (v / max) * 100, 0.1, 5000),
            )
          }
          status()
          updateUI()
          view.update(model, dims)
          autosaveFC()
        }
        w.postMessage({
          images,
          res,
          mode,
          depthStrength: +$('strength').value / 100,
          protect: $('profile').value === 'figure',
          robust: +$('robust').value,
          smooth: +$('smooth').value,
          largest: $('largest').checked,
          round: $('round').checked,
          invert: $('invert').checked,
          flat: !layFlat() && $('flat').checked,
          lay: layFlat(),
        })
      } catch (e) {
        fail(e.message)
      }
    }, delay)
  }
  function defaults() {
    $('presetHint').textContent = ''
    targetZ = null
    $('profile').value = 'auto'
    snapshots = []
    variants = []
    $('robust').value = '0'
    res = 168
    locked = true
    custom = false
    $('smooth').value = 45
    $('round').checked = true
    $('flat').checked = false
    $('largest').checked = true
    $('invert').checked = false
    $('lay').checked = true
    showCutouts = false
    if (photos.length > 1) $('mode').querySelector('[value=multi]').disabled = false
    $('mode').value = photos.length > 1 ? 'multi' : 'inflate'
    if (photos.length && !sample) setPreset()
  }
  function resetView() {
    view.auto = false
    $('spin').classList.remove('active')
    view.wired = false
    $('wire').classList.remove('active')
    $('solid').classList.add('active')
    pose()
  }
  async function loadSample() {
    if (busy) return
    busy = true
    stop()
    status('Loading example…', 2)
    try {
      photos = await Promise.all(
        window.fc.sample.map(async (src, i) =>
          Object.assign(await decode(src, 'Knight · ' + names[i]), { a: angles[i] }),
        ),
      )
      sample = true
      name('Chess Knight')
      defaults()
      resetView()
    } catch (e) {
      toast('Unable to load example. ' + e.message)
    } finally {
      busy = false
      gallery()
      build()
    }
  }
  function clearProject() {
    if (busy) return
    photos = []
    sample = false
    name('Untitled model')
    defaults()
    resetView()
    gallery()
    build()
    showTab(false)
  }
  function newProject() {
    if (busy) return
    if (!photos.length || sample) {
      clearProject()
      return
    }
    modal(
      'Clear this project?',
      '<p>All images, cutouts and settings will be removed from this tab. Downloaded files are unaffected.</p>',
    )
    action('Cancel')
    action(
      'Clear project',
      () => {
        dlg.close()
        clearProject()
      },
      'primary',
    )
  }
  $('new').onclick = $('clear').onclick = newProject
  $('restore').onclick = $('example').onclick = loadSample
  $('add').onclick = $('emptyAdd').onclick = () => entry.click()
  entry.onchange = () => {
    const list = Array.from(entry.files)
    entry.value = ''
    ingest(list)
  }
  function angleOf(filename, used) {
    const s = filename.toLowerCase().split(/[^a-z]+/)
    let i = names.findIndex((k) => s.includes(k.toLowerCase()))
    if (i >= 0) return angles[i]
    const deg = filename.match(/(\d{1,3}(?:\.\d+)?)(?:deg|°)/)
    if (deg) return +deg[1] % 360
    for (let a of angles) if (!used.includes(a)) return a
    for (let a of [45, 135, 225, 315, 30, 60, 120, 150, 210, 240, 300, 330]) if (!used.includes(a)) return a
    return (used.length * 137.508) % 360
  }
  async function ingest(list) {
    if (busy || dlg.open || !list.length) return
    busy = true
    stop()
    updateUI()
    const successes = [],
      errors = [],
      old = sample ? [] : photos.slice(),
      used = old.map((m) => m.a)
    const autoOrbit =
      !old.length &&
      list.length > 6 &&
      !list.some((f) => /front|back|right|left|top|bottom|deg|°/i.test(f.name))
    let failSmart = false
    try {
      for (let i = 0; i < list.length; i++) {
        const file = list[i],
          u = URL.createObjectURL(file)
        status('Reading image ' + (i + 1) + ' of ' + list.length + '…', (i / list.length) * 100)
        try {
          const m = await decode(
            u,
            file.name,
            Math.max(448, Math.min(1152, Math.floor(4250 / Math.sqrt(old.length + list.length)))),
          )
          m.a = autoOrbit ? (i * 360) / list.length : angleOf(file.name, used)
          let area = cover(m)
          if (!m.alpha && (m.noisy || area < 0.015 || area > 0.9)) {
            status(
              'Finding the subject · ' + (i + 1) + ' of ' + list.length + '…',
              ((i + 0.5) / list.length) * 100,
            )
            try {
              await smart(m)
              m.source = 'smart'
              m.threshold = 50
              m.mask = segment(m)
              if (cover(m) < 0.002) throw Error()
            } catch (_) {
              failSmart = true
              m.source = 'background'
              m.threshold = 15
              m.mask = segment(m)
            }
          }
          used.push(m.a)
          successes.push(m)
        } catch (e) {
          errors.push(file.name)
        } finally {
          URL.revokeObjectURL(u)
        }
      }
      if (successes.length) {
        sample = false
        photos = old.concat(successes)
        if (!old.length) {
          name(
            successes[0].name
              .replace(/\.[^.]+$/, '')
              .replace(/[-_ ]+(front|top|left|right|back|bottom)$/i, '')
              .slice(0, 64),
          )
          defaults()
          resetView()
        } else {
          if (layFlat()) view.reset()
          custom = false
          $('mode').querySelector('[value=multi]').disabled = false
          $('mode').value = 'multi'
        }
      }
    } finally {
      busy = false
      gallery()
      build()
    }
    if (errors.length)
      toast('Could not open ' + errors.slice(0, 2).join(', ') + '. Try a PNG, JPEG or WebP image.')
    else if (failSmart) toast('Automatic cutout needs a check. Select a photo to edit its outline.')
    if (successes.length && photos.length > 1) assign(true)
    else if (successes.length && photos.length === 1)
      toast('Select the photo to adjust its outline. Choose a reconstruction mode under settings.')
  }
  let drops = 0
  document.addEventListener('dragenter', (e) => {
    if (!dlg.open && e.dataTransfer.types.includes('Files')) {
      drops++
      $('drag').hidden = false
    }
  })
  document.addEventListener('dragleave', () => {
    if (--drops <= 0) {
      drops = 0
      $('drag').hidden = true
    }
  })
  document.addEventListener('dragover', (e) => e.preventDefault())
  document.addEventListener('drop', (e) => {
    e.preventDefault()
    drops = 0
    $('drag').hidden = true
    ingest(Array.from(e.dataTransfer.files))
  })
  document.addEventListener('paste', (e) => {
    if (!dlg.open) ingest(Array.from(e.clipboardData.files))
  })
  function angleMenu(select, input, a) {
    select.innerHTML =
      angles.map((v) => '<option value="' + v + '">' + label(v) + '</option>').join('') +
      '<option value="angle">Angle (°)</option>'
    select.value = angles.includes(a) ? String(a) : 'angle'
    input.hidden = select.value !== 'angle'
    input.value = a < 0 ? 0 : +a.toFixed(2)
    select.onchange = () => {
      input.hidden = select.value !== 'angle'
    }
    return () => (select.value === 'angle' ? clamp(+input.value, 0, 359.99) : +select.value)
  }
  function assign(initial = false) {
    if (busy || photos.length < 2) return
    modal(
      'Assign camera views',
      '<p>Match each photo to the side facing the camera. A right view is taken from the object’s right as seen in the front photo. Use the same upright orientation.</p><div class="row" style="margin-top:15px"><button id="sides" class="normal">Standard sides</button><button class="normal" id="orbit">Even orbit</button></div><div id="assignList"></div><small style="margin-top:14px">Orbit starts at front (0°), then moves toward right (90°). For top and bottom orientation, see Photo guide.</small>',
    )
    let reads = []
    function rows(anglesList) {
      $('assignList').replaceChildren()
      reads = photos.map((m, i) => {
        const row = document.createElement('div')
        row.className = 'row'
        row.innerHTML =
          '<img alt=""><span class="filename"></span><select aria-label="View ' +
          (i + 1) +
          '"></select><input aria-label="Angle ' +
          (i + 1) +
          '" type="number" min="0" max="359.99" step=".01">'
        row.firstChild.src = m.thumb
        row.children[1].textContent = m.name
        $('assignList').append(row)
        return angleMenu(row.children[2], row.children[3], anglesList[i])
      })
    }
    rows(photos.map((m) => m.a))
    $('sides').onclick = () => rows(photos.map((m, i) => angles[i] ?? m.a))
    $('orbit').onclick = () => rows(photos.map((m, i) => (360 * i) / photos.length))
    action(initial ? 'Use current labels' : 'Cancel')
    action(
      'Apply views',
      () => {
        photos.forEach((m, i) => (m.a = reads[i]()))
        sample = false
        custom = false
        dlg.close()
        gallery()
        build()
      },
      'primary',
    )
  }
  $('assign').onclick = () => assign()
  function edit(i) {
    if (busy) return
    const orig = photos[i],
      m = { ...orig, mask: orig.mask.slice() }
    modal('Edit image · ' + label(m.a), $('edit').innerHTML, true)
    const readAngle = angleMenu($('angle'), $('deg'), m.a)
    const c = $('paint'),
      ctx = c.getContext('2d'),
      method = $('method'),
      cut = $('cut'),
      radius = $('radius')
    let justMask = false,
      erase = true,
      history = [],
      last = null,
      loading = false
    function render() {
      if (!c.isConnected) return
      c.width = m.w
      c.height = m.h
      const image = m.c.getContext('2d').getImageData(0, 0, m.w, m.h),
        d = image.data
      for (let k = 0, p = 0; k < m.mask.length; k++, p += 4) {
        if (justMask) {
          d[p] = d[p + 1] = d[p + 2] = m.mask[k] ? 255 : 14
          d[p + 3] = 255
        } else if (m.mask[k]) {
          d[p] = d[p] * 0.5 + 128
          d[p + 1] = d[p + 1] * 0.5 + 70
          d[p + 2] = d[p + 2] * 0.5 + 27
          d[p + 3] = 255
        } else d[p + 3] *= 0.56
      }
      ctx.putImageData(image, 0, 0)
      $('undo').disabled = !history.length
      $('cutrow').hidden = ['frame', 'alpha'].includes(m.source)
      slider(cut, 'cutV')
      slider(radius, 'radV')
    }
    function resetMask() {
      m.invert = $('negative').checked
      m.threshold = +cut.value
      m.mask = segment(m)
      history = []
      render()
    }
    method.value = m.source
    cut.value = m.threshold
    $('negative').checked = m.invert
    method.querySelector('[value=alpha]').disabled = !m.alpha
    for (let k of ['dx', 'dy', 'zoom']) $(k).value = m[k]
    method.onchange = async () => {
      if (method.value === 'smart' && !m.smart) {
        loading = true
        method.disabled = true
        save.disabled = true
        save.textContent = 'Finding subject…'
        try {
          await smart(m)
        } catch (e) {
          if (c.isConnected) {
            method.value = m.source
            alert(e.message)
          }
          return
        } finally {
          loading = false
          method.disabled = false
          save.disabled = false
          save.textContent = 'Apply changes'
        }
      }
      if (!c.isConnected) return
      m.source = method.value
      cut.value = m.source === 'background' ? 15 : 50
      resetMask()
    }
    cut.oninput = $('negative').onchange = resetMask
    radius.oninput = () => slider(radius, 'radV')
    function brushMode(flag) {
      erase = flag
      $('erase').classList.toggle('active', flag)
      $('keep').classList.toggle('active', !flag)
    }
    $('erase').onclick = () => brushMode(true)
    $('keep').onclick = () => brushMode(false)
    $('undo').onclick = () => {
      if (history.length) {
        m.mask = history.pop()
        render()
      }
    }
    $('contrast').onclick = () => {
      justMask = !justMask
      $('contrast').textContent = justMask ? 'Show photo' : 'Show mask'
      render()
    }
    $('rotate').onclick = () => {
      if (!loading) {
        rotate(m, false)
        history = []
        render()
      }
    }
    $('flip').onclick = () => {
      if (!loading) {
        rotate(m, true)
        history = []
        render()
      }
    }
    function draw(e, start) {
      const r = c.getBoundingClientRect(),
        w = $('work').getBoundingClientRect(),
        b = $('brush'),
        rad = (Math.min(m.w, m.h) * radius.value) / 200
      const x = ((e.clientX - r.left) * m.w) / r.width,
        y = ((e.clientY - r.top) * m.h) / r.height
      b.style.cssText =
        'display:block;left:' +
        (e.clientX - w.left) +
        'px;top:' +
        (e.clientY - w.top) +
        'px;width:' +
        (2 * rad * r.width) / m.w +
        'px;height:' +
        (2 * rad * r.width) / m.w +
        'px'
      if (!start && !last) return
      let [xx, yy] = last || [x, y],
        steps = Math.max(1, Math.ceil(Math.hypot(x - xx, y - yy) / (rad * 0.45)))
      for (let s = 0; s <= steps; s++) {
        const u = xx + ((x - xx) * s) / steps,
          v = yy + ((y - yy) * s) / steps
        for (let j = Math.max(0, Math.floor(v - rad)); j <= Math.min(m.h - 1, v + rad); j++) {
          let dx = Math.sqrt(Math.max(0, rad * rad - (v - j) ** 2))
          m.mask.fill(
            +!erase,
            j * m.w + clamp(Math.ceil(u - dx), 0, m.w),
            j * m.w + clamp(Math.floor(u + dx) + 1, 0, m.w),
          )
        }
      }
      last = [x, y]
      render()
    }
    c.onpointerdown = (e) => {
      if (loading) return
      c.setPointerCapture(e.pointerId)
      history.push(m.mask.slice())
      if (history.length > 12) history.shift()
      draw(e, true)
    }
    c.onpointermove = (e) => draw(e, false)
    c.onpointerleave = () => ($('brush').style.display = 'none')
    c.onpointercancel = c.onlostpointercapture = c.onpointerup = () => (last = null)
    action(
      'Remove',
      () => {
        photos.splice(i, 1)
        sample = false
        custom = false
        dlg.close()
        if (photos.length === 1) {
          $('mode').value = 'inflate'
          pose()
        }
        if (!photos.length) {
          clearProject()
          return
        }
        gallery()
        build()
      },
      'plain danger',
    )
    action('Cancel')
    const save = action(
      'Apply changes',
      () => {
        if (!cover(m)) {
          alert('The cutout is empty. Restore part of the subject or change the cutout.')
          return
        }
        for (let k of ['dx', 'dy', 'zoom']) m[k] = clamp(+$(k).value, +$(k).min, +$(k).max)
        m.a = readAngle()
        m.thumb = null
        photos[i] = m
        sample = false
        dlg.close()
        gallery()
        build()
      },
      'primary',
    )
    render()
  }
  $('reset').onclick = () => {
    defaults()
    gallery()
    pose()
    build()
  }
  $('mode').onchange = () => {
    custom = false
    locked = !['relief', 'extrude'].includes($('mode').value)
    pose()
    build()
  }
  $('smooth').oninput = () => {
    slider($('smooth'), 'smoothValue')
    build(190)
  }
  $('lay').onchange = () => {
    if (custom) dims = [dims[0], dims[2], dims[1]]
    pose()
    build()
  }
  for (let s of ['round', 'largest', 'flat', 'invert']) $(s).onchange = () => build()
  all('[data-res]').forEach(
    (el) =>
      (el.onclick = () => {
        res = +el.dataset.res
        build()
      }),
  )
  $('lock').onclick = () => {
    locked = !locked
    updateUI()
  }
  dimsInputs.forEach((el, k) => {
    el.onchange = () => {
      const val = +el.value
      if (model && val >= 0.1 && val <= 5000) {
        const next = dims.map((v, i) => (i === k ? val : locked ? (v * val) / dims[k] : v))
        if (Math.min(...next) >= 0.1 && Math.max(...next) <= 5000) {
          dims = next
          custom = true
          targetZ = dims[2]
          autosaveFC()
          view.update(model, dims)
        } else toast('All three dimensions must be between 0.1 and 5,000 mm.')
      } else toast('Enter a size between 0.1 and 5,000 mm.')
      updateUI()
    }
    el.onkeydown = (e) => {
      if (e.key === 'Enter') el.blur()
    }
  })
  function toggle(btn, state) {
    btn.classList.toggle('active', state)
    btn.setAttribute('aria-pressed', state)
  }
  $('wire').onclick = $('solid').onclick = (e) => {
    view.wired = e.currentTarget.id === 'wire'
    toggle($('wire'), view.wired)
    toggle($('solid'), !view.wired)
    view.render()
  }
  $('spin').onclick = () => {
    view.auto = !view.auto
    toggle($('spin'), view.auto)
    view.render()
  }
  $('grid').onclick = () => {
    view.grid = !view.grid
    toggle($('grid'), view.grid)
    view.render()
  }
  $('fit').onclick = pose
  $('expand').onclick = () => {
    const expanded = $('center').classList.toggle('full')
    $('expand').innerHTML = icon(expanded ? 'minimize-2' : 'maximize-2')
    $('expand').title = expanded ? 'Exit expanded preview' : 'Expand preview'
    $('expand').setAttribute('aria-label', $('expand').title)
  }
  function showTab(b) {
    document.body.classList.toggle('settings', b)
    toggle($('tabSettings'), b)
    toggle($('tabImages'), !b)
  }
  $('tabImages').onclick = () => showTab(false)
  $('tabSettings').onclick = () => showTab(true)
  $('rename').onclick = () => {
    modal('Rename model', '<label for="name">File name</label><input id="name" type="text" maxlength="64">')
    const inp = $('name')
    inp.value = $('modelname').textContent
    inp.select()
    const save = () => {
      if (inp.value.trim()) name(inp.value.trim())
      dlg.close()
    }
    inp.onkeydown = (e) => {
      if (e.key === 'Enter') save()
    }
    action('Cancel')
    action('Save', save, 'primary')
  }
  function menu(open) {
    $('formats').hidden = !open
    $('format').setAttribute('aria-expanded', open)
  }
  $('format').onclick = () => menu($('formats').hidden)
  all('[data-fmt]').forEach(
    (el) =>
      (el.onclick = () => {
        format = el.dataset.fmt
        menu(false)
        updateUI()
      }),
  )
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.split')) menu(false)
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !dlg.open) {
      menu(false)
      if ($('center').classList.contains('full')) $('expand').click()
    }
  })
  $('export').onclick = () => {
    if (!model || exporting || busy) return
    menu(false)
    const filename =
      $('modelname')
        .textContent.trim()
        .replace(/[^a-z0-9._-]+/gi, '-')
        .replace(/^-+|-+$/g, '') || 'Formcast'
    exporting = true
    updateUI()
    let w
    function finish() {
      w?.terminate()
      exporting = false
      updateUI()
    }
    try {
      w = runWorker(window.fc.export)
      w.onerror = (e) => {
        finish()
        toast('Export failed. Try a lower mesh detail level.')
      }
      w.onmessage = ({ data }) => {
        finish()
        if (data.error) {
          toast(data.error)
          return
        }
        const a = document.createElement('a')
        a.href = URL.createObjectURL(data.blob)
        a.download = filename + '.' + format
        document.body.append(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(a.href), 60000)
        toast(a.download + ' · ' + (data.blob.size / 1048576).toFixed(1) + ' MB')
      }
      w.postMessage({ pos: model.pos, idx: model.idx, dims, format })
    } catch (e) {
      finish()
      toast(e.message)
    }
  }
  $('checks').onclick = () => {
    if (!model) return
    modal(
      'Mesh report',
      '<p><strong>' +
        fmt(model.idx.length / 3) +
        ' triangles · ' +
        fmt(model.pos.length / 3) +
        ' vertices</strong><br>' +
        dims.map((v) => +v.toFixed(2)).join(' × ') +
        ' mm (X, Y, Z)<br>' +
        fmt((model.volume * dims[0] * dims[1] * dims[2]) / 1000) +
        ' cm³ of enclosed volume</p><h3>Closed surface</h3><p>Every mesh edge has two oppositely directed faces. Found ' +
        model.parts +
        ' connected shell' +
        (model.parts === 1 ? '' : 's') +
        '. ' +
        (model.removed
          ? 'Removed ' + model.removed + ' smaller shell(s). Turn off Keep largest piece to include them.'
          : '') +
        '</p><h3>Before printing</h3><p>Inspect the sliced layers for thin walls, disconnected regions, overhangs and first-layer contact. Check measurements with calipers. This test does not rule out self-intersections or verify fit.</p><p>For reliefs and extrusions, enable Place back on bed to orient the model. Use millimeters when importing STL or OBJ.</p>',
    )
    action('Done')
  }
  $('guide').onclick = () => {
    modal(
      'Photo guide',
      `<p>Formcast makes a solid from the visible outlines of one subject. It works best with crisp, straight-on views and a plain, contrasting background.</p>
   <h3>Photograph the sides</h3>
   <p>Start with <b>front and right</b>. Step back, zoom in, keep the camera level and center the entire object. Avoid dramatic perspective, shadows, reflections and changes in pose. Keep hands and turntables out of the frame.</p>
   <p>Name photos front, right, back, left, top and bottom for automatic labels. The right camera sits on your right as you face the front. For <b>top</b>, put the front edge at the bottom of the picture. For <b>bottom</b>, put it at the top. Keep the object's right edge on the right in both.</p>
   <p>For a full orbit, import evenly spaced side views in order from front toward right. Choose <b>Assign views → Even orbit</b>. You can also assign angles individually. More than six unlabelled photos start as an even orbit.</p>
   <h3>Refine the shape</h3>
   <p>Choose Cutouts to compare all outlines. Select a photo to edit its orange cutout. Try Smart cutout on complex backgrounds. The brush erases or restores areas. Rotate or flip incorrect views. Each outline is fit to its bounding box before carving. A bad view can remove good geometry.</p>
   <p>For figures, try rounded cross sections. Turn rounding and smoothing down for mechanical edges. Holes must be visible through a silhouette. Hidden recesses, faces, textures and interior dimensions cannot be recovered from outlines.</p>
   <h3>Use one image</h3>
   <p><b>Rounded solid</b> estimates thickness. <b>Extrude</b> gives logos or parts a uniform depth. <b>Photo relief</b> uses brightness for height, with a flat back. Select Entire image to include the whole frame. <b>Revolve</b> turns a centered profile around its vertical axis.</p>
   <h3>Inspect and size</h3>
   <p>Drag to orbit, scroll to zoom and Shift-drag to pan. On touch screens use two fingers to pan or zoom. Select an axis for a straight view. For a relief or extrusion, Place back on bed makes Z the print thickness. The chain links dimensions. Unlock it to set depth separately. Check the mesh report and inspect your slicer preview before printing.</p>
   <p>The sample is replaced on your first upload. Refreshing clears this session.</p>`,
    )
    action('Got it', () => dlg.close(), 'primary')
  }
  $('about').onclick = () => {
    modal(
      'About Formcast',
      '<p>Formcast is a browser-based silhouette modeler for Studio Shelf. Images are processed locally and resized to at most 1,152 pixels on the long edge. The optional U²-NetP model isolates the subject. Mesh generation uses geometry, with no generative model or camera-pose detection.</p><p>Example photographs are synthetic views of an original chess knight. Like your images, they are rebuilt by the mesh worker.</p><details><summary>Credits and licenses</summary><pre id="licenses"></pre></details>',
    )
    $('licenses').textContent = window.fc.licenses
    action('Done')
  }
  if (location.protocol === 'file:') $('home').href = 'https://bftsystems.github.io/StudioShelf/'
  $('back').onclick = () => location.assign($('home').href)
  // Formcast Studio · project archive, fit inspector, view synthesis and mesh handoff
  const localAI = !!$('generate'),
    workshop = localAI ? '../workshop/index.html#' : '../../workshop/index.html#'
  let variants = [],
    snapshots = [],
    latest = null
  function fcButton(p, n, fn, cls = 'normal') {
    let b = document.createElement('button')
    b.className = cls
    b.textContent = n
    b.onclick = async () => {
      try {
        await fn(b)
      } catch (e) {
        toast(e.message)
        if (dlg.open) {
          let msg = document.createElement('p')
          msg.textContent = e.message
          p.append(msg)
        }
      }
    }
    p.append(b)
    return b
  }
  function fcSection(title) {
    const box = document.createElement('div')
    box.className = 'fcGroup'
    let t = document.createElement('h3')
    t.textContent = title
    box.append(t)
    $('body').append(box)
    return box
  }
  function fcNote(b, text) {
    let p = document.createElement('small')
    p.textContent = text
    b.append(p)
  }
  function fcDownload(blob, n) {
    let a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = n
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 20000)
  }
  function fcToURL(blob) {
    return new Promise((ok, no) => {
      let r = new FileReader()
      r.onload = () => ok(r.result)
      r.onerror = no
      r.readAsDataURL(blob)
    })
  }
  async function prepNow() {
    if (!model) throw Error('Build a mesh first.')
    let blob = await new Promise((ok, no) => {
      let w = runWorker(window.fc.export)
      w.onmessage = ({ data }) => {
        w.terminate()
        data.error ? no(Error(data.error)) : ok(data.blob)
      }
      w.onerror = () => no(Error('Could not convert the mesh.'))
      w.postMessage({ pos: model.pos, idx: model.idx, dims, format: 'stl' })
    })
    let url = await fcToURL(blob)
    await new Promise((ok, no) => {
      let r = indexedDB.open('BFT-Shelf', 1)
      r.onupgradeneeded = () => r.result.createObjectStore('projects')
      r.onerror = () => no(r.error)
      r.onsuccess = () => {
        let tx = r.result.transaction('projects', 'readwrite')
        tx.objectStore('projects').put({ url }, 'transfer')
        tx.oncomplete = ok
        tx.onabort = () => no(tx.error)
      }
    })
    location.href = workshop + 'incoming'
  }
  function stateOfProject() {
    return {
      name: $('modelname').textContent,
      res,
      mode: $('mode').value,
      smooth: $('smooth').value,
      flags: Object.fromEntries(['round', 'lay', 'largest', 'flat', 'invert'].map((k) => [k, $(k).checked])),
      dims: dims.slice(),
      locked,
      robust: $('robust').value,
      orientation: $('orientation')?.value || '0',
    }
  }
  async function archive(auto = false) {
    let s = stateOfProject()
    s.profile = $('profile').value
    s.strength = +$('strength').value
    s.targetZ = targetZ
    s.formcast = 2
    s.photos = []
    for (let m of photos) {
      let { a, name, dx, dy, zoom, threshold, invert, source, omit } = m
      s.photos.push({
        a,
        name,
        dx,
        dy,
        zoom,
        threshold,
        invert,
        source,
        omit,
        image: m.c.toDataURL(),
        depth: m.depthMap ? await fcToURL(new Blob([m.depthMap])) : null,
        smart: m.smart ? await fcToURL(new Blob([m.smart])) : null,
        mask: await fcToURL(new Blob([m.mask])),
      })
    }
    if (localAI && aiField) {
      s.field = await fcToURL(new Blob([aiField]))
      s.info = aiInfo
    }
    let file = new Blob([JSON.stringify(s)])
    if (auto === true) return file
    fcDownload(file, 'Model.formcast')
  }
  async function restoreProject(file) {
    if (!file) return
    let p = JSON.parse(await file.text())
    if (
      p.formcast !== 2 ||
      !Array.isArray(p.photos) ||
      !p.photos.length ||
      !Array.isArray(p.dims) ||
      p.dims.length !== 3 ||
      !p.dims.every((v) => v > 0 && v <= 5000)
    )
      throw Error('Choose a valid Formcast project.')
    let set = []
    for (let t of p.photos) {
      if (!t.image.startsWith('data:image/png;') || !t.mask.startsWith('data:'))
        throw Error('Missing embedded image.')
      let m = await decode(t.image, String(t.name))
      for (let k of ['a', 'dx', 'dy', 'zoom', 'threshold', 'invert', 'source', 'omit']) m[k] = t[k]
      if (t.depth?.startsWith('data:')) m.depthMap = new Uint8Array(await (await fetch(t.depth)).arrayBuffer())
      if (t.smart?.startsWith('data:')) m.smart = new Uint8Array(await (await fetch(t.smart)).arrayBuffer())
      m.mask = new Uint8Array(await (await fetch(t.mask)).arrayBuffer())
      if (m.depthMap && m.depthMap.length !== m.w * m.h) delete m.depthMap
      if (m.mask.length !== m.w * m.h) throw Error('Mask dimensions changed.')
      set.push(m)
    }
    let savedField = p.field?.startsWith('data:') && localAI ? await (await fetch(p.field)).arrayBuffer() : null
    if (savedField) {
      let hd = new DataView(savedField),
        ns = [4, 8, 12].map((i) => hd.getUint32(i, true))
      if (
        hd.getUint32(0) !== 0x46435631 ||
        ns.some((x) => x > 257 || x < 16) ||
        ns.reduce((a, b) => a * b) + 16 !== savedField.byteLength
      )
        throw Error('Invalid shape field.')
    }
    stop()
    photos = set
    sample = false
    defaults()
    $('profile').value = p.profile || 'auto'
    $('strength').value = p.strength ?? 65
    targetZ = Number(p.targetZ) || null
    name(String(p.name))
    dims = p.dims.map(Number)
    custom = true
    locked = !!p.locked
    res = [96, 168, 264, 352].includes(p.res) ? p.res : 168
    if (localAI) {
      invalidateAI()
      if (savedField) {
        aiField = savedField
        aiInfo = { res: +p.info.res, views: +p.info.views, seed: +p.info.seed }
        $('aiOption').disabled = false
        $('aiOption').hidden = false
        $('orientation').value = p.orientation
      }
    }
    if (p.mode !== 'ai' || savedField) $('mode').value = p.mode
    if (!$('mode').value) $('mode').value = 'inflate'
    $('robust').value = p.robust || '0'
    $('smooth').value = p.smooth
    for (let k of ['round', 'lay', 'flat', 'largest', 'invert']) $(k).checked = !!p.flags[k]
    dlg.close()
    resetView()
    gallery()
    build()
  }
  function projection(a, mesh = model, scale = dims, N = 168) {
    const c = canvas(N, N),
      ctx = c.getContext('2d'),
      p = mesh.pos,
      f = mesh.idx,
      A = Math.cos((a * Math.PI) / 180),
      B = Math.sin((a * Math.PI) / 180),
      v = new Float32Array(p.length)
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity
    for (let i = 0; i < p.length; i += 3) {
      let x = (p[i] - 0.5) * scale[0],
        y = (p[i + 1] - 0.5) * scale[1],
        z = (p[i + 2] - 0.5) * scale[2]
      let u = a < 0 ? x : x * A + y * B,
        q = a < 0 ? (a === -1 ? -y : y) : -z
      v[i] = u
      v[i + 1] = q
      v[i + 2] = a < 0 ? (a === -1 ? z : -z) : x * B - y * A
      x0 = Math.min(x0, u)
      x1 = Math.max(x1, u)
      y0 = Math.min(y0, q)
      y1 = Math.max(y1, q)
    }
    let ratio = (x1 - x0) / (y1 - y0),
      k = (N - 10) / Math.max(x1 - x0, y1 - y0)
    for (let i = 0; i < v.length; i += 3) {
      v[i] = (v[i] - (x0 + x1) / 2) * k + N / 2
      v[i + 1] = (v[i + 1] - (y0 + y1) / 2) * k + N / 2
      v[i + 2] *= k
    }
    let zbuf = new Float32Array(N * N).fill(-1e8)
    for (let j = 0; j < f.length; j += 3) {
      let i = 3 * f[j],
        b = 3 * f[j + 1],
        d = 3 * f[j + 2],
        x = v[i],
        y = v[i + 1],
        u = v[b] - x,
        t = v[b + 1] - y,
        m = v[d] - x,
        n = v[d + 1] - y,
        det = u * n - m * t
      if (Math.abs(det) < 1e-9) continue
      for (let py = Math.ceil(Math.min(y, y + t, y + n)); py <= Math.max(y, y + t, y + n); py++)
        for (let px = Math.ceil(Math.min(x, x + u, x + m)); px <= Math.max(x, x + u, x + m); px++) {
          let r = ((px - x) * n - (py - y) * m) / det,
            s = (u * (py - y) - t * (px - x)) / det
          if (r >= -0.00001 && s >= -0.00001 && r + s <= 1.00001) {
            let q = py * N + px
            zbuf[q] = Math.max(zbuf[q], v[i] + r * (v[b] - v[i]) + s * (v[d] - v[i]))
          }
        }
    }
    let data = ctx.createImageData(N, N)
    for (let i = 0; i < N * N; i++)
      if (zbuf[i] > -1e7) {
        let u = zbuf[i + 1] - zbuf[i - 1],
          v = zbuf[i + N] - zbuf[i - N],
          t = 115 + (114 * (1 + u * 0.3 + v * 0.48)) / Math.hypot(1, u * 0.5, v * 0.5)
        data.data.set([t * 0.88, t * 0.96, t, 255], i * 4)
      }
    ctx.putImageData(data, 0, 0)
    return { c, zbuf, ratio, v }
  }
  function fitInspector() {
    modal(
      'View inspector',
      '<p>Green shows agreement. Orange shows missing material and purple shows extra material. Each comparison fits the cutout to its longest edge. Overlap measures the silhouette, not physical accuracy.</p><div class="inspectGrid" id="inspector"></div>',
      true,
    )
    let node = $('inspector'),
      N = 168
    photos.forEach((m, i) => {
      let box = document.createElement('div')
      node.append(box)
      let title = document.createElement('b')
      title.textContent = i + 1 + ' · ' + label(m.a)
      box.append(title)
      let a = projection(m.a),
        L = m.w,
        R = 0,
        T = m.h,
        B = 0
      for (let j = 0; j < m.mask.length; j++)
        if (m.mask[j]) {
          let x = j % m.w,
            y = Math.floor(j / m.w)
          L = Math.min(L, x)
          R = Math.max(R, x)
          T = Math.min(T, y)
          B = Math.max(B, y)
        }
      let w = R - L + 1,
        h = B - T + 1,
        k = ((Math.max(w, h) / (N - 10)) * 100) / m.zoom,
        g = a.c.getContext('2d'),
        im = g.createImageData(N, N),
        overlap = 0,
        total = 0
      for (let j = 0; j < N * N; j++) {
        let x = Math.round(((j % N) - N / 2) * k + (L + R) / 2 - (m.dx * w) / 100),
          y = Math.round((Math.floor(j / N) - N / 2) * k + (T + B) / 2 - (m.dy * h) / 100),
          inPhoto = x >= 0 && x < m.w && y >= 0 && y < m.h && m.mask[x + y * m.w],
          inMesh = a.zbuf[j] > -1e7
        if (inPhoto && inMesh) overlap++
        if (inPhoto || inMesh) total++
        im.data.set(
          inPhoto
            ? inMesh
              ? [64, 142, 107, 255]
              : [230, 131, 57, 255]
            : inMesh
              ? [141, 102, 190, 255]
              : [240, 243, 239, 255],
          j * 4,
        )
      }
      g.putImageData(im, 0, 0)
      box.append(a.c)
      fcNote(
        box,
        Math.round((100 * overlap) / (total || 1)) +
          '% overlap · ' +
          (w < 45 || h < 45
            ? 'Low detail'
            : L === 0 || T === 0 || R === m.w - 1 || B === m.h - 1
              ? 'Touches border'
              : m.name.includes('Estimated')
                ? 'Estimated view'
                : 'Edges clear'),
      )
      let check = document.createElement('label'),
        b = document.createElement('input')
      b.type = 'checkbox'
      b.checked = !m.omit
      b.onchange = () => (m.omit = !b.checked)
      check.append(b, ' Use in multi-view')
      box.append(check)
      fcButton(box, 'Edit mask', () => edit(i))
    })
    action(
      'Rebuild',
      () => {
        if (photos.filter((m) => !m.omit).length < 2) {
          fcNote(node, 'Enable at least two views to rebuild.')
          return
        }
        dlg.close()
        $('mode').value = 'multi'
        build()
      },
      'primary',
    )
    action('Close')
  }
  function studioPanel() {
    modal(
      'Formcast Studio',
      '<p>Develop a model, check it against your photos and finish it for printing.</p>',
      true,
    )
    let p = fcSection('Project')
    extended(p)
    if (photos.length) fcButton(p, 'Save .formcast', archive)
    fcButton(p, 'Open project', () => {
      let f = document.createElement('input')
      f.type = 'file'
      f.accept = '.formcast'
      f.onchange = () => restoreProject(f.files[0]).catch((e) => toast(e.message))
      f.click()
    })
    fcButton(p, 'Capture guide', () => $('guide').click())
    fcButton(p, 'Design by measurement', () => (location.href = workshop + 'forge'))
    if (!localAI)
      fcNote(
        p,
        'For generative 3D and photogrammetry, use the separate Formcast AI Windows companion. Projects transfer with .formcast files.',
      )
    if (!localAI) fcButton(p, 'Get Formcast AI for Windows ↗', () => window.open('../../downloads/', '_blank', 'noopener'))
    if (localAI)
      fcButton(p, 'Photo scan guide', () =>
        modal(
          'Photogrammetry',
          '<p>Use the included Photo-Scan.cmd with a separate COLMAP installation. Capture 40–120 overlapping images around a stationary, textured object in diffuse light. Include high and low passes. Keep the object and background fixed. Open the reconstructed meshed PLY in Print Prep, scale from a measured dimension and inspect the underside.</p>',
        ),
      )
    if (model) {
      fcButton(p, 'Open Print Prep →', prepNow, 'primary')
      let q = fcSection('Reconstruction')
      fcButton(q, 'Compare with photos', fitInspector)
      fcButton(q, 'Ultra · 352', () => {
        dlg.close()
        res = 352
        build()
      })
      fcButton(q, 'Snapshot', () => {
        snapshots.unshift({
          model,
          dims: dims.slice(),
          desc:
            $('mode').selectedOptions[0].textContent +
            ' · ' +
            dims.map((n) => n.toFixed(1)).join(' × ') +
            ' mm',
        })
        snapshots.length = Math.min(4, snapshots.length)
        studioPanel()
      })
      fcNote(
        q,
        'Keep up to four mesh snapshots in this tab. Ultra uses more memory and applies to photo reconstruction. Save projects before switching tools.',
      )
      for (let item of snapshots) {
        let b = fcButton(q, item.desc, () => {
          stop()
          model = item.model
          dims = item.dims.slice()
          custom = true
          dlg.close()
          updateUI()
          view.update(model, dims)
          toast('Snapshot restored. Rebuilding uses current inputs.')
        })
        b.prepend(projection(32, item.model, item.dims, 92).c)
      }
      let t = fcSection('Estimated missing views')
      fcNote(
        t,
        'These are shaded projections of the current mesh. They contain no additional evidence about hidden surfaces. Verify before using them as inputs.',
      )
      for (let a of [0, 90, 180, 270, -1, -2])
        if (!photos.some((m) => m.a === a))
          fcButton(t, '+ ' + label(a), async () => {
            let m = await decode(projection(a, model, dims, 512).c.toDataURL(), 'Estimated ' + label(a))
            m.a = a
            m.omit = true
            photos.push(m)
            gallery()
            studioPanel()
          })
    }
    if (localAI) aiVariantsUI()
    action('Done')
  }
  $('studioPanel').onclick = studioPanel
  $('robust').onchange = () => build()

  const depthURL =
    'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_quantized.onnx'
  async function depthDialog() {
    modal(
      'AI surface detail',
      '<p>Use Depth Anything V2 Small to estimate depth in the active front, side and back cutouts. This can add face, clothing and hand detail. Check the fit before printing. This process runs on your device.</p><p>First use downloads 27 MB of model weights from Hugging Face. Only the model request leaves your device. You can also <a href="' +
        depthURL +
        '" target="_blank" rel="noreferrer">download the weights</a> and choose the ONNX file.</p><input id="depthFile" type="file" accept=".onnx"><p id="depthInfo" role="status"></p><div id="depthImages" class="inspectGrid"></div>',
      true,
    )
    let msg = $('depthInfo'),
      pics = photos
        .filter((m) => !m.omit && [0, 90, 180, 270].includes(m.a) && !m.name.startsWith('Estimated'))
        .slice(0, 4)
    if (!pics.length) {
      msg.textContent = 'Assign a front or side photo first.'
      return
    }
    action(
      'Estimate depth',
      async (e) => {
        let w
        try {
          e.target.disabled = true
          msg.textContent = 'Loading local inference engine…'
          await getAI()
          let file = $('depthFile').files[0],
            model = file ? await file.arrayBuffer() : await dataStore('depthV2')
          if (!model) {
            msg.textContent = 'Downloading and verifying weights…'
            let r = await fetch(depthURL, { credentials: 'omit', referrerPolicy: 'no-referrer' })
            if (!r.ok) throw Error('Download failed. Choose the ONNX file manually.')
            model = await r.arrayBuffer()
          }
          let hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', model)))
            .map((x) => x.toString(16).padStart(2, '0'))
            .join('')
          if (hash !== 'fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d')
            throw Error('Unexpected checkpoint. Use model_quantized.onnx from the link above.')
          dataStore('depthV2', model).catch(() => {})
          w = runWorker(
            window.formcastAI.code.split('let sessionPromise')[0] + '\n;(' + depthKernel.toString() + ')()',
          )
          w.postMessage({ model, wasm: window.formcastAI.bytes.wasm })
          let results = []
          for (let [i, m] of pics.entries()) {
            if (!msg.isConnected || !dlg.open) return
            msg.textContent = 'Estimating ' + label(m.a) + ' · ' + (i + 1) + ' / ' + pics.length
            let r = Math.max(m.w, m.h),
              c = canvas(518, 518),
              g = c.getContext('2d'),
              w1 = Math.round((490 * m.w) / r),
              h1 = Math.round((490 * m.h) / r),
              x = 259 - (w1 >> 1),
              y = 259 - (h1 >> 1)
            g.fillStyle = 'white'
            g.fillRect(0, 0, 518, 518)
            g.drawImage(m.c, x, y, w1, h1)
            let val = await new Promise((ok, no) => {
              w.onmessage = ({ data }) => (data.error ? no(Error(data.error)) : ok(data))
              w.onerror = (e) => no(Error(e.message))
              w.postMessage(g.getImageData(0, 0, 518, 518).data)
            })
            let a = new Float32Array(m.w * m.h),
              inside = []
            for (let j = 0; j < a.length; j++)
              if (m.mask[j]) {
                let u = x + (((j % m.w) + 0.5) * w1) / m.w,
                  v = y + ((Math.floor(j / m.w) + 0.5) * h1) / m.h,
                  I = Math.floor(u) + Math.floor(v) * 518
                a[j] = val[I]
                if (j % 3 === 0) inside.push(a[j])
              }
            inside.sort((a, b) => a - b)
            let lo = inside[Math.floor(inside.length * 0.03)],
              hi = inside[Math.floor(inside.length * 0.992)]
            if (!(hi > lo)) throw Error('Depth is ambiguous. Check the cutout.')
            let map = Uint8Array.from(a, (z, j) =>
              m.mask[j] ? Math.round(clamp((z - lo) / (hi - lo), 0, 1) * 255) : 0,
            )
            let out = canvas(m.w, m.h),
              ctx = out.getContext('2d'),
              im = ctx.createImageData(m.w, m.h)
            for (let j = 0; j < a.length; j++) {
              let z = map[j]
              im.data.set([z, z, z, 255], j * 4)
            }
            ctx.putImageData(im, 0, 0)
            if (!msg.isConnected) return
            $('depthImages').append(out)
            results.push(map)
          }
          msg.textContent =
            'White represents the nearest details. Apply to the photo reconstruction, then adjust Depth contribution.'
          action(
            'Apply depth',
            () => {
              pics.forEach((m, j) => (m.depthMap = results[j]))
              $('strength').value = 65
              $('depthRow').hidden = false
              $('mode').value = photos.filter((m) => !m.omit).length > 1 ? 'multi' : 'inflate'
              dlg.close()
              gallery()
              build()
              showTab(true)
            },
            'primary',
          )
        } catch (err) {
          msg.textContent = err.message + ' You can still build from outlines.'
          e.target.disabled = false
        } finally {
          w?.terminate()
        }
      },
      'primary',
    )
  }
  function depthKernel() {
    let ready
    self.onmessage = async ({ data }) => {
      try {
        if (data.model) {
          ort.env.wasm.numThreads = 1
          ort.env.wasm.simd = true
          ort.env.wasm.proxy = false
          let path = URL.createObjectURL(
            new Blob([self.fflate.gunzipSync(Uint8Array.from(atob(data.wasm), (ch) => ch.charCodeAt(0)))], {
              type: 'application/wasm',
            }),
          )
          ort.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': path }
          ready = ort.InferenceSession.create(data.model, { executionProviders: ['wasm'] })
          ready.catch(() => {})
          return
        }
        let session = await ready,
          N = 518 ** 2,
          x = new Float32Array(N * 3)
        for (let j = 0; j < N; j++) {
          x[j] = (data[j * 4] / 255 - 0.485) / 0.229
          x[j + N] = (data[j * 4 + 1] / 255 - 0.456) / 0.224
          x[j + 2 * N] = (data[j * 4 + 2] / 255 - 0.406) / 0.225
        }
        let out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, 518, 518]) })
        let depth = out[session.outputNames[0]].data
        if (depth.length !== N) throw Error('Unexpected depth dimensions.')
        self.postMessage(depth)
      } catch (e) {
        self.postMessage({ error: String(e.message).slice(0, 220) })
      }
    }
  }
  $('depthAI').onclick = depthDialog
  $('strength').onchange = () => build()

  let undoStack = [],
    redoStack = [],
    recorded = null,
    restoring = false
  function rememberEdits() {
    if (restoring || busy || !photos.length) return
    const prefs = { ...stateOfProject(), targetZ, profile: $('profile').value, strength: $('strength').value }
    let shot = {
      prefs,
      photos: photos.map((m) => ({ ...m })),
      field: localAI ? aiField : null,
      info: localAI ? aiInfo : null,
      sample,
    }
    if (
      recorded &&
      recorded.field === shot.field &&
      JSON.stringify(prefs) === JSON.stringify(recorded.prefs) &&
      recorded.photos.length === photos.length &&
      photos.every((m, i) =>
        ['a', 'mask', 'omit', 'zoom', 'dx', 'dy', 'depthMap'].every((k) => recorded.photos[i][k] === m[k]),
      )
    )
      return
    if (recorded) {
      undoStack.push(recorded)
      if (undoStack.length > 12) undoStack.shift()
    }
    recorded = shot
    redoStack = []
  }
  function changeEdit(redo) {
    let stack = redo ? redoStack : undoStack
    if (!stack.length || busy) return toast(redo ? 'Nothing to redo.' : 'No earlier edits in this tab.')
    let item = stack.pop(),
      s = item.prefs
    if (recorded) (redo ? undoStack : redoStack).push(recorded)
    recorded = item
    restoring = true
    sample = item.sample
    photos = item.photos.map((m) => ({ ...m }))
    name(s.name)
    res = s.res
    locked = s.locked
    custom = true
    dims = s.dims.slice()
    targetZ = s.targetZ
    if (localAI) {
      aiField = item.field
      aiInfo = item.info
      $('orientation').value = s.orientation
      $('aiOption').disabled = !aiField
      $('aiOption').hidden = !aiField
    }
    $('mode').querySelector('[value=multi]').disabled = photos.length < 2
    for (let k of ['smooth', 'robust', 'mode', 'profile', 'strength']) $(k).value = s[k]
    for (let [k, v] of Object.entries(s.flags)) $(k).checked = v
    dlg.close()
    gallery()
    build()
    restoring = false
  }
  document.addEventListener('keydown', (e) => {
    if (dlg.open || busy || e.target.closest('input,textarea,select')) return
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      changeEdit(e.shiftKey)
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && photos.length) {
      e.preventDefault()
      archive()
    }
  })

  let targetZ = null,
    fcRecoveryTimer,
    fcSaveToken = 0
  const fdb = new Promise((resolve, reject) => {
    let r = indexedDB.open('BFT-Shelf', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('projects')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
  async function dataStore(key, val) {
    let db = await fdb
    return new Promise((ok, no) => {
      let t = db.transaction('projects', val ? 'readwrite' : 'readonly'),
        s = t.objectStore('projects'),
        r = val ? s.put(val, key) : s.get(key)
      t.oncomplete = () => ok(r.result)
      t.onabort = () => no(t.error)
    })
  }
  async function figureImport() {
    let s = await dataStore('figure')
    if (!s) throw Error('Choose your views in Figure Studio first.')
    let list = await Promise.all(
      s.frames.map(async (f) => {
        let m = await decode(f.src, 'Figure ' + label(f.a))
        if (!m.alpha) {
          m.threshold = 6
          m.mask = segment(m)
          if (m.noisy || cover(m) > 0.88 || cover(m) < 0.012) {
            try {
              await smart(m)
              m.threshold = 48
              m.source = 'smart'
              m.mask = segment(m)
            } catch {
              m.source = 'background'
              m.threshold = 15
              m.mask = segment(m)
            }
          }
        }
        return Object.assign(m, { a: f.a })
      }),
    )
    stop()
    photos = list
    sample = false
    if (localAI) invalidateAI()
    name(String(s.name).slice(0, 48))
    defaults()
    targetZ = +s.height
    $('profile').value = 'figure'
    setPreset()
    res = 264
    resetView()
    gallery()
    build()
    toast(
      localAI
        ? 'Inspect the cutouts, then choose Generate with AI.'
        : 'This preview uses outlines. Use the local AI edition for sculpted depth.',
    )
  }
  function limits(m) {
    let l = m.w,
      r = -1,
      t = m.h,
      b = -1,
      n = 0
    for (let i = 0; i < m.mask.length; i++)
      if (m.mask[i]) {
        n++
        let x = i % m.w,
          y = (i / m.w) | 0
        l = Math.min(l, x)
        r = Math.max(r, x)
        t = Math.min(t, y)
        b = Math.max(b, y)
      }
    return { l, r, t, b, w: r - l + 1, h: b - t + 1, n, fill: n / ((r - l + 1) * (b - t + 1)) }
  }
  function symmetry(m) {
    let { l, r, n } = limits(m),
      same = 0
    for (let i = 0; i < m.mask.length; i++) if (m.mask[i] && m.mask[i + l + r - 2 * (i % m.w)]) same++
    return same / (n || 1)
  }
  function setPreset() {
    const key = $('profile').value,
      top = photos.filter((m) => m.a < 0 && !m.omit),
      all = photos.filter((m) => !m.omit)
    let rectangular = (top.length ? top : all).every((m) => limits(m).fill > 0.9),
      hard = ['mechanical', 'architecture', 'precision'].includes(key) || (key === 'auto' && rectangular)
    $('round').checked = !hard
    $('smooth').value = hard ? 4 : key === 'figure' ? 24 : 40
    $('robust').value = key === 'figure' ? 0.5 : 0
    if (key === 'precision') res = 352
    if ($('mode').value !== 'ai')
      $('mode').value = key === 'spin' ? 'revolve' : photos.length > 1 ? 'multi' : hard ? 'extrude' : 'inflate'
    $('presetHint').textContent =
      key === 'auto'
        ? rectangular
          ? 'Box-like outline. Corners preserved. Switch to Organic if the section is round.'
          : 'Curved section suggested. Inspect holes and sharp corners.'
        : {
            figure: 'Reduced smoothing for small features. Inspect the face and hands.',
            spin: 'Uses the first centered profile around a vertical axis.',
            precision: 'High resolution. Use Studio → Calibrate from a ruler.',
            mechanical: 'Straight sections and low smoothing. Check bores in Print Prep.',
            architecture: 'Preserves right-angle silhouettes.',
            organic: 'Rounded cross-sections and smooth contours.',
          }[key]
  }
  $('profile').onchange = () => {
    setPreset()
    custom = false
    build()
  }
  $('figures').onclick = () => (location.href = './figures.html')
  function capture() {
    modal(
      'Guided capture',
      '<p>Keep the center, distance and light fixed. Rotate the object in quarter turns. Photograph the top with the rear edge at the top of the frame. Include a reference length in the plane of the subject for scale.</p><div id="shots" class="inspectGrid"></div><p id="shotInfo"></p>',
    )
    let files = []
    names.forEach((n, i) => {
      let b = fcButton($('shots'), n, () => {
        let p = document.createElement('input')
        p.type = 'file'
        p.accept = 'image/*'
        p.capture = 'environment'
        p.onchange = () => {
          let f = p.files[0]
          if (!f) return
          files[i] = new File([f], 'Capture-' + n + '.jpg', { type: f.type })
          b.textContent = '✓ ' + n
          let im = document.createElement('img')
          im.width = 78
          im.onload = () => URL.revokeObjectURL(im.src)
          im.src = URL.createObjectURL(f)
          b.prepend(im)
        }
        p.click()
      })
    })
    action(
      'Use photos',
      () => {
        if (!files[0]) {
          $('shotInfo').textContent = 'Start with a front view.'
          return
        }
        dlg.close()
        ingest(files.filter(Boolean))
      },
      'primary',
    )
  }
  function videoFrames() {
    modal(
      'Extract a turntable orbit',
      '<p>Choose a video with one complete, even rotation, starting at the front. The sharpest of three nearby frames is kept per interval. Correct the angles before building.</p><input id="movie" type="file" accept="video/*"><label>Views (4–24)<input type="number" value="12" id="frames"></label><label><input id="reverse" type="checkbox"> Reverse direction</label><p id="extract"></p>',
    )
    action(
      'Extract',
      async (e) => {
        let f = $('movie').files[0],
          n = +$('frames').value,
          rev = $('reverse').checked,
          info = $('extract')
        if (!f || !Number.isInteger(n) || n < 4 || n > 24) {
          info.textContent = 'Select a video and a valid frame count.'
          return
        }
        let v = document.createElement('video'),
          url = URL.createObjectURL(f),
          files = [],
          event = (k) =>
            new Promise((ok, no) => {
              let t = setTimeout(() => no(Error('Video decoder timed out.')), 18000)
              v['on' + k] = () => {
                clearTimeout(t)
                ok()
              }
              v.onerror = () => {
                clearTimeout(t)
                no(Error('Try an H.264 MP4.'))
              }
            })
        try {
          e.target.disabled = true
          v.muted = true
          v.playsInline = true
          v.preload = 'auto'
          v.src = url
          await event('loadeddata')
          if (!isFinite(v.duration) || !v.duration) throw Error('Check the duration.')
          for (let i = 0; i < n; i++) {
            if (!info.isConnected || !dlg.open) return
            info.textContent = 'Reading view ' + (i + 1) + ' / ' + n
            let best = -1,
              frame
            for (let dx of [0, -0.12, 0.12]) {
              let t = Math.max(0, ((i + dx) * v.duration) / n)
              if (Math.abs(v.currentTime - t) > 0.0001) {
                let p = event('seeked')
                v.currentTime = t
                await p
              }
              let pixels = resize(v, 154, 154).getContext('2d').getImageData(0, 0, 154, 154).data,
                s = 0
              for (let k = 620; k < pixels.length; k += 4)
                s += (pixels[k] - pixels[k - 4]) ** 2 + (pixels[k] - pixels[k - 616]) ** 2
              if (s > best) {
                best = s
                let r = Math.min(1, 1080 / Math.max(v.videoWidth, v.videoHeight))
                frame = resize(v, v.videoWidth * r, v.videoHeight * r)
              }
            }
            let a = (360 + ((rev ? -1 : 1) * 360 * i) / n) % 360
            files.push(
              new File([await new Promise((ok) => frame.toBlob(ok))], a.toFixed(2) + 'deg.png', {
                type: 'image/png',
              }),
            )
          }
          if (info.isConnected && dlg.open) {
            dlg.close()
            await ingest(files)
          }
        } catch (err) {
          info.textContent = err.message
        } finally {
          e.target.disabled = false
          URL.revokeObjectURL(url)
        }
      },
      'primary',
    )
  }
  function reference() {
    let m = photos.find((p) => p.a === 0) || photos[0],
      a = limits(m)
    modal(
      'Calibrate from a ruler',
      '<p>Tap two marks on the front photo and enter the distance between them. Keep the ruler at object depth. Erase it from the object mask. Height comes from the mask’s vertical extent.</p><label>Known distance · mm<input id="refMM" type="number" value="50"></label><div id="meter"></div><p id="mmResult"></p>',
    )
    let c = resize(m.c, m.w, m.h),
      p = []
    c.style.cssText = 'max-width:100%;max-height:49vh;display:block;cursor:crosshair;margin:auto'
    $('meter').append(c)
    c.onclick = (e) => {
      if (p.length === 2) {
        p = []
        c.getContext('2d').drawImage(m.c, 0, 0)
      }
      let r = c.getBoundingClientRect(),
        x = ((e.clientX - r.left) * m.w) / r.width,
        y = ((e.clientY - r.top) * m.h) / r.height,
        g = c.getContext('2d')
      p.push([x, y])
      g.fillStyle = '#ff7438'
      g.beginPath()
      g.arc(x, y, m.w * 0.012, 0, 7)
      g.fill()
      $('mmResult').textContent = p.length === 2 ? 'Ready to scale' : 'Pick the second mark'
    }
    action(
      'Apply scale',
      () => {
        if (p.length !== 2) return
        let h = (a.h * Number($('refMM').value)) / Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1])
        if (!(h >= 0.1 && h <= 5000) || layFlat()) {
          toast('Use an upright model and two distinct marks.')
          return
        }
        targetZ = h
        custom = false
        dlg.close()
        build()
      },
      'primary',
    )
    action('50 mm reference', () =>
      fcDownload(
        new Blob(
          [
            '<svg xmlns="http://www.w3.org/2000/svg" width="70mm" height="24mm" viewBox="0 0 70 24"><path d="M10 4v12M60 4v12M10 10h50" fill="none" stroke="black" stroke-width=".3"/><text x="35" y="21" font-size="4" text-anchor="middle">50 mm · verify scale</text></svg>',
          ],
          { type: 'image/svg+xml' },
        ),
        'scale.svg',
      ),
    )
  }
  function evidence(mesh, scale, N = 108) {
    let score = 0,
      n = 0,
      seen = new Uint8Array(mesh.pos.length / 3)
    for (let m of photos.filter((m) => !m.omit && !m.name.startsWith('Estimated')).slice(0, 20)) {
      let { zbuf, v } = projection(m.a, mesh, scale, N),
        { l, r, t, b, w, h } = limits(m),
        k = ((Math.max(w, h) / (N - 10)) * 100) / m.zoom,
        un = 0,
        ok = 0
      for (let j = 0; j < N * N; j++) {
        let x = Math.round(((j % N) - N / 2) * k + (l + r) / 2 - (m.dx * w) / 100),
          y = Math.round((Math.floor(j / N) - N / 2) * k + (t + b) / 2 - (m.dy * h) / 100),
          hit = x >= 0 && x < m.w && y >= 0 && y < m.h && m.mask[x + y * m.w],
          inside = zbuf[j] > -1e7
        if (hit || inside) un++
        if (hit && inside) ok++
      }
      score += ok / (un || 1)
      n++
      for (let i = 0; i < v.length; i += 3) {
        let x = v[i] | 0,
          y = v[i + 1] | 0,
          z = zbuf[x + y * N]
        if (z > -1e6 && Math.abs(z - v[i + 2]) < 1.7) seen[i / 3]++
      }
    }
    return { score: Math.round((100 * score) / (n || 1)), seen }
  }
  function coverage() {
    let { seen, score } = evidence(model, dims, 220)
    modal(
      'Surface coverage · ' + score + '% outline match',
      '<p>Rotate to inspect direct lines of sight from your active views. Orange means hidden, sage means one view and green means two or more. This estimates visibility, not depth accuracy.</p><div id="map"></div><input type="range" id="camangle" min="0" max="360" value="28" aria-label="View angle">',
    )
    function draw() {
      let { v, c, zbuf } = projection(+$('camangle').value, model, dims, 330),
        g = c.getContext('2d')
      for (let i = 0; i < v.length; i += 3) {
        let x = v[i] | 0,
          y = v[i + 1] | 0
        if (Math.abs(zbuf[x + 330 * y] - v[i + 2]) > 2) continue
        g.fillStyle = ['#f49350', '#a4c3a0', '#21896b'][Math.min(2, seen[i / 3])]
        g.fillRect(x - 1, y - 1, 3, 3)
      }
      $('map').replaceChildren(c)
      c.style.maxWidth = '100%'
    }
    $('camangle').oninput = draw
    draw()
    action('Done')
  }
  function extended(p) {
    if (undoStack.length) fcButton(p, 'Undo', () => changeEdit(false))
    if (redoStack.length) fcButton(p, 'Redo', () => changeEdit(true))
    fcButton(p, 'Figure Studio ↗', () => $('figures').click())
    fcButton(p, 'Guided photos', capture)
    fcButton(p, 'Video orbit', videoFrames)
    fcButton(p, 'Recover last autosave', async () => {
      let blob = await dataStore('fcRecovery')
      if (!blob) throw Error('No autosave yet.')
      await restoreProject(blob)
    })
    if (!model) return
    fcButton(p, 'Estimate AI depth', depthDialog)
    fcButton(p, 'Calibrate from a ruler', reference)
    fcButton(p, 'Surface coverage', coverage)
    let m = photos.find((m) => m.a === 0) || photos[0],
      sim = Math.round(symmetry(m) * 100)
    fcNote(
      p,
      'Front mirror agreement ' +
        sim +
        '%. ' +
        (sim > 90
          ? 'Symmetric reconstruction may help a damaged side.'
          : 'Keep the original for asymmetric poses.'),
    )
    for (let left of [true, false])
      fcButton(p, left ? 'Mirror left half' : 'Mirror right half', () => {
        let { l, r } = limits(m)
        m.mask = m.mask.slice()
        for (let y = 0; y < m.h; y++)
          for (let x = l; x < (l + r) / 2; x++) {
            let i = y * m.w + x,
              j = y * m.w + l + r - x
            if (left) m.mask[j] = m.mask[i]
            else m.mask[i] = m.mask[j]
          }
        if (localAI) invalidateAI()
        dlg.close()
        gallery()
        build()
      })
  }
  function autosaveFC() {
    rememberEdits()
    clearTimeout(fcRecoveryTimer)
    let id = ++fcSaveToken
    if (!photos.length || sample) return
    fcRecoveryTimer = setTimeout(async () => {
      try {
        let blob = await archive(true)
        if (id === fcSaveToken) await dataStore('fcRecovery', blob)
      } catch {
        toast('Autosave unavailable. Download a project copy.')
      }
    }, 1400)
  }

  updateUI()
  if (location.hash === '#figure')
    figureImport().catch((e) => {
      toast(e.message)
      loadSample()
    })
  else loadSample()
})()
