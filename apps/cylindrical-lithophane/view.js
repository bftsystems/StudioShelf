// Draws the parts in 3D. Drag turns the model, scroll or pinch zooms, a tap says which side was hit.
class LithoView {
  constructor(canvas, onTap) {
    this.canvas = canvas
    this.onTap = onTap
    this.mode = 'backlit'
    this.parts = []
    this.wall = [0.8, 3.2]
    this.home = { yaw: -0.96, pitch: 0.3 }
    Object.assign(this, this.home, { zoom: 1, frame: 0, center: [0, 0, 50], scale: 0.01 })
    // 0 is the finished lamp, 1 has its parts moved apart. `lifts` is how far each one is now.
    this.apart = this.wanted = 0
    this.lifts = new Map()
    this.pointers = new Map()
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false })
    if (!gl) throw new Error('This browser has no WebGL 2.')
    this.gl = gl
    this.#program()
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
    canvas.addEventListener('webglcontextrestored', () => {
      this.#program()
      this.#upload()
      this.draw()
    })
    this.#input()
    new ResizeObserver(() => this.draw()).observe(canvas)
  }

  #program() {
    const { gl } = this
    const vertex = `#version 300 es
      precision highp float;
      layout(location=0) in vec3 aPosition;
      layout(location=1) in vec3 aNormal;
      layout(location=2) in float aWall;
      layout(location=3) in vec2 aGrid;
      uniform mat4 uView; uniform vec3 uCenter; uniform float uScale; uniform vec2 uTurn; uniform vec3 uMove;
      out vec3 vPoint; out vec3 vNormal; out float vWall; out vec2 vGrid;
      vec3 turned(vec3 v) { return vec3(uTurn.x * v.x - uTurn.y * v.y, uTurn.y * v.x + uTurn.x * v.y, v.z); }
      void main() {
        vPoint = (turned(aPosition) + uMove - uCenter) * uScale;
        vNormal = turned(aNormal); vWall = aWall; vGrid = aGrid;
        gl_Position = uView * vec4(vPoint, 1.);
      }`
    const fragment = `#version 300 es
      precision highp float;
      in vec3 vPoint; in vec3 vNormal; in float vWall; in vec2 vGrid;
      uniform vec3 uEye; uniform vec3 uLight; uniform vec2 uWall; uniform int uMode; uniform int uKind;
      out vec4 color4;
      float lines(vec2 grid) {
        vec2 off = abs(fract(grid + .5) - .5);
        vec2 px = max(fwidth(grid), vec2(.001));
        vec2 cover = 1. - smoothstep(px * .3, px * 1.03, off);
        // Lines closer together than the screen can show turn into an even tone.
        vec2 dense = smoothstep(vec2(.3), vec2(.8), px);
        cover = mix(cover, vec2(.42), dense);
        return max(cover.x, cover.y);
      }
      void main() {
        vec3 normal = normalize(vNormal);
        vec3 eye = normalize(uEye - vPoint);
        vec3 light = uLight;
        float facing = max(dot(normal, eye), 0.);
        float lambert = max(dot(normal, light), 0.);
        float gloss = pow(max(dot(normal, normalize(eye + light)), 0.), 22.);
        vec3 color;
        if (uKind == 4) {
          // The light in the base.
          color = uMode == 0 ? mix(vec3(1., .78, .47), vec3(1., .96, .84), pow(facing, .6)) : vec3(.80, .79, .74) * (.5 + .5 * lambert);
        } else if (uKind == 3) {
          // Frame, base, lid and stand: a dark, plain filament that sets off the glow.
          color = vec3(.30, .245, .20) * (.42 + .62 * lambert + .12 * pow(facing, .5)) + vec3(.07, .06, .05) * gloss;
          if (uMode == 0) color = color * .88 + vec3(.05, .026, .01);
        } else if (uMode == 0) {
          float through = exp(-.87 * vWall);
          float black = exp(-.87 * uWall.y);
          float glow = clamp((through - black) / max(exp(-.87 * uWall.x) - black, .01), 0., 1.);
          color = mix(vec3(.15, .064, .028), vec3(.91, .504, .217), pow(glow, .83));
          color = mix(color, vec3(1., .944, .773), pow(glow, 2.4));
          color *= mix(.80, 1.03, clamp(exp(-.11 * (uWall.x - .7)), 0., 1.));
          if (uKind == 0) {
            color *= .55 + .43 * pow(facing, .4);
            color += vec3(.075, .039, .017) * lambert + vec3(.04, .024, .012) * gloss;
          } else if (uKind == 1) {
            // The inside faces the light, so it is bright whatever the photo.
            color = mix(vec3(.80, .52, .28), vec3(1., .82, .56), .35 + .65 * glow) * (.50 + .42 * pow(facing, .45));
          } else color = (vec3(.62, .47, .33) + vec3(.11, .1, .07) * gloss) * (.66 + .3 * lambert);
        } else if (uMode == 1) {
          color = vec3(.75, .72, .65) * (.34 + .45 * lambert + .18 * pow(facing, .3)) + vec3(.12, .11, .08) * gloss;
          if (uKind == 1) color *= .73;
        } else {
          float edge = uKind == 2 ? .3 : lines(vGrid);
          vec3 back = vec3(.119, .09, .103) * (.75 + .24 * lambert);
          color = mix(back, vec3(.97, .625, .326) * (.51 + .47 * pow(facing, .4)), edge);
          if (uKind == 1) color *= .72;
        }
        color4 = vec4(color, 1.);
      }`
    const compile = (type, source) => {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
      return shader
    }
    const program = gl.createProgram()
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex))
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.CULL_FACE)
    this.at = Object.fromEntries(['View', 'Center', 'Scale', 'Turn', 'Move', 'Eye', 'Light', 'Wall', 'Mode', 'Kind'].map((n) => [n, gl.getUniformLocation(program, 'u' + n)]))
    this.buffers = []
  }

  /**
   * Shows these parts. `low` and `high` are the box to fit in view, so small edits do not make it jump.
   * A part's `place` turns and moves it into the lamp, `lift` is how far it moves up when taken apart.
   */
  show(parts, { low, high, min, max }) {
    this.parts = parts
    this.wall = [min, max]
    const fit = (low, high) => {
      const size = high.map((h, k) => h - low[k])
      return { center: high.map((h, k) => (h + low[k]) / 2), size: Math.max(size[2], Math.hypot(size[0], size[1]) * 0.93) }
    }
    const lifts = parts.map((p) => p.lift || 0)
    this.fits = [fit(low, high), fit([low[0], low[1], low[2] + Math.min(0, ...lifts)], [high[0], high[1], high[2] + Math.max(0, ...lifts)])]
    for (const id of this.lifts.keys()) if (!parts.some((p) => p.id === id)) this.lifts.delete(id)
    for (const p of parts) if (!this.lifts.has(p.id) || !this.sliding) this.lifts.set(p.id, (p.lift || 0) * this.apart)
    this.#upload()
    this.draw()
  }

  /** Moves the parts apart, or back together. */
  takeApart(on) {
    this.wanted = on ? 1 : 0
    this.slide()
  }

  /** Shows once how the parts go together. */
  assemble() {
    if (this.wanted) return
    this.apart = 1
    for (const p of this.parts) this.lifts.set(p.id, p.lift || 0)
    this.slide(1100)
  }

  /** Moves every part to where it should be now. */
  slide(time = 480) {
    const { apart, wanted } = this
    const from = new Map(this.lifts)
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    const id = (this.sliding = {})
    const step = (now) => {
      if (this.sliding !== id) return
      const t = still ? 1 : Math.min(1, Math.max(0, (now - start) / time))
      const k = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2
      this.apart = apart + (wanted - apart) * k
      for (const p of this.parts) {
        const a = from.get(p.id) || 0
        this.lifts.set(p.id, a + ((p.lift || 0) * wanted - a) * k)
      }
      this.draw()
      if (t < 1) requestAnimationFrame(step)
      else this.sliding = null
    }
    requestAnimationFrame(step)
  }

  #upload() {
    const { gl } = this
    for (const b of this.buffers) {
      gl.deleteVertexArray(b.array)
      gl.deleteBuffer(b.data)
      gl.deleteBuffer(b.index)
    }
    this.buffers = this.parts.flatMap((part) =>
      part.surfaces.map(({ kind, data, index }) => {
        const b = { part, kind, count: index.length, array: gl.createVertexArray(), data: gl.createBuffer(), index: gl.createBuffer() }
        gl.bindVertexArray(b.array)
        gl.bindBuffer(gl.ARRAY_BUFFER, b.data)
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.index)
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.DYNAMIC_DRAW)
        for (const [at, size, from] of [[0, 3, 0], [1, 3, 12], [2, 1, 24], [3, 2, 28]]) {
          gl.enableVertexAttribArray(at)
          gl.vertexAttribPointer(at, size, gl.FLOAT, false, 36, from)
        }
        return b
      }),
    )
    gl.bindVertexArray(null)
  }

  setMode(mode) {
    this.mode = mode
    this.draw()
  }

  zoomBy(k) {
    this.zoom = Math.max(0.5, Math.min(4, this.zoom * k))
    this.draw()
  }

  reset() {
    this.zoom = 1
    this.turnTo(this.home.yaw, this.home.pitch)
  }

  /** Turns the shortest way round, or jumps when motion is not wanted. */
  turnTo(yaw, pitch = 0.2) {
    const { PI } = Math
    const from = { yaw: this.yaw, pitch: this.pitch }
    const way = ((((yaw - from.yaw + PI) % (2 * PI)) + 2 * PI) % (2 * PI)) - PI
    const start = performance.now()
    const time = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 380
    const id = (this.turning = {})
    const step = (now) => {
      if (this.turning !== id) return
      const t = Math.min(1, Math.max(0, (now - start) / time))
      const k = 1 - (1 - t) ** 3
      this.yaw = from.yaw + way * k
      this.pitch = from.pitch + (pitch - from.pitch) * k
      this.draw()
      if (t < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }

  #input() {
    const { canvas, pointers } = this
    const spread = () => {
      const [a, b] = pointers.values()
      return Math.hypot(a.x - b.x, a.y - b.y)
    }
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button) return
      this.turning = null
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      canvas.setPointerCapture(e.pointerId)
      this.tap = pointers.size === 1 ? { x: e.clientX, y: e.clientY } : null
    })
    canvas.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId)
      if (!p) return
      if (this.tap && Math.hypot(e.clientX - this.tap.x, e.clientY - this.tap.y) > 6) this.tap = null
      if (pointers.size === 1 && !this.tap) {
        this.yaw -= (e.clientX - p.x) * 0.009
        this.pitch = Math.max(-1.3, Math.min(1.45, this.pitch + (e.clientY - p.y) * 0.009))
      }
      const before = pointers.size === 2 ? spread() : 0
      Object.assign(p, { x: e.clientX, y: e.clientY })
      if (before) this.zoomBy(spread() / before)
      this.draw()
    })
    const up = (e) => {
      if (!pointers.delete(e.pointerId)) return
      if (this.tap && e.type === 'pointerup') this.onTap?.(this.#ray(e.clientX, e.clientY))
      this.tap = null
    }
    for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, up)
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        this.zoomBy(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 16 : 1) * 0.0013))
      },
      { passive: false },
    )
    canvas.addEventListener('keydown', (e) => {
      const turn = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.13], ArrowDown: [0, -0.13] }[e.key]
      if (turn) {
        this.turning = null
        this.yaw += turn[0]
        this.pitch = Math.max(-1.3, Math.min(1.45, this.pitch + turn[1]))
      } else if (e.key === '+' || e.key === '=') this.zoomBy(1.15)
      else if (e.key === '-') this.zoomBy(1 / 1.15)
      else if (e.key === 'Home') this.reset()
      else return
      e.preventDefault()
      this.draw()
    })
  }

  #camera() {
    const { width, height } = this.canvas
    const aspect = width / height
    const [s, c, u, v] = [Math.sin(this.yaw), Math.cos(this.yaw), Math.sin(this.pitch), Math.cos(this.pitch)]
    const distance = Math.max(1.2, (4.9 * Math.max(1, 0.95 / aspect)) / this.zoom)
    const out = [c * v, s * v, u]
    return { aspect, distance, right: [-s, c, 0], up: [-c * u, -s * u, v], out, eye: out.map((k) => k * distance), tan: Math.tan(0.32) }
  }

  /** The line of sight through a point on the screen, in the model's millimeters. */
  #ray(x, y) {
    const box = this.canvas.getBoundingClientRect()
    const { aspect, right, up, out, eye, tan } = this.#camera()
    const h = (((x - box.left) / box.width) * 2 - 1) * tan * aspect
    const v = (1 - ((y - box.top) / box.height) * 2) * tan
    return { from: eye.map((k, i) => k / this.scale + this.center[i]), to: right.map((k, i) => k * h + up[i] * v - out[i]) }
  }

  draw() {
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0
      this.#paint()
    })
  }

  #paint() {
    const { gl, canvas, at } = this
    const box = canvas.getBoundingClientRect()
    if (box.width < 1 || box.height < 1 || gl.isContextLost()) return
    const density = Math.min(devicePixelRatio || 1, 2)
    const [w, h] = [Math.round(box.width * density), Math.round(box.height * density)]
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h
    gl.viewport(0, 0, w, h)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    if (this.fits) {
      const [a, b] = this.fits
      this.center = a.center.map((c, k) => c + (b.center[k] - c) * this.apart)
      this.scale = 2 / (a.size + (b.size - a.size) * this.apart)
    }
    const { aspect, distance, right, up, out, eye, tan } = this.#camera()
    const f = 1 / tan
    const [near, far] = [0.05, 28]
    const d = -(far + near) / (far - near)
    const o = (-2 * far * near) / (far - near)
    const view = []
    for (let k = 0; k < 3; k++) view.push((right[k] * f) / aspect, up[k] * f, d * out[k], -out[k])
    view.push(0, 0, o - d * distance, distance)
    gl.uniformMatrix4fv(at.View, false, new Float32Array(view))
    gl.uniform3fv(at.Center, this.center)
    gl.uniform1f(at.Scale, this.scale)
    gl.uniform3fv(at.Eye, eye)
    // The room light comes over your left shoulder, so no side is ever in the dark.
    const light = out.map((k, i) => k * 0.62 + up[i] * 0.55 - right[i] * 0.56)
    gl.uniform3fv(at.Light, light)
    gl.uniform2fv(at.Wall, this.wall)
    gl.uniform1i(at.Mode, { backlit: 0, solid: 1, wireframe: 2 }[this.mode])
    for (const b of this.buffers) {
      const { turn = 0, at: [x, y, z] = [0, 0, 0] } = b.part.place || {}
      gl.uniform2f(at.Turn, Math.cos(turn), Math.sin(turn))
      gl.uniform3f(at.Move, x, y, z + (this.lifts.get(b.part.id) || 0))
      gl.uniform1i(at.Kind, b.kind)
      gl.bindVertexArray(b.array)
      gl.drawElements(gl.TRIANGLES, b.count, gl.UNSIGNED_INT, 0)
    }
    gl.bindVertexArray(null)
  }
}
