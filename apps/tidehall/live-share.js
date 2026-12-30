const $ = (selector) => document.querySelector(selector)
const clip = (n, low, high) => Math.max(low, Math.min(high, n))
export const canPresent = () =>
  !!(navigator.mediaDevices?.getDisplayMedia && HTMLCanvasElement.prototype.captureStream)
export function region(w, h, [top, bottom, left, right]) {
  const x = Math.ceil((w * left) / 100),
    y = Math.ceil((h * top) / 100)
  const width = Math.floor((w * (100 - right)) / 100) - x,
    height = Math.floor((h * (100 - bottom)) / 100) - y
  if (!(x >= 0 && y >= 0 && width > 0 && height > 0 && width + x <= w && height + y <= h))
    throw Error('Check the selected area.')
  const scale = Math.min(1, 1920 / width, 1200 / height)
  return {
    x,
    y,
    width,
    height,
    outW: Math.max(2, 2 * Math.floor((width * scale) / 2)),
    outH: Math.max(2, 2 * Math.floor((height * scale) / 2)),
  }
}
const stopStream = (stream) => stream?.getTracks().forEach((t) => t.stop())
export class TabShare {
  constructor(link, notify) {
    this.link = link
    this.notify = notify
    this.source = $('#source')
    this.canvas = $('#sent')
    this.context = this.canvas.getContext('2d', { alpha: false })
    this.dialog = $('#mask')
    this.inputs = ['top', 'bottom', 'left', 'right'].map((part) => $('#' + part + 'Edge'))
    this.inputs.forEach(
      (el, i) =>
        (el.oninput = () => {
          el.value = Math.min(Number(el.value), 85 - Number(this.inputs[i ^ 1].value))
          this.outline()
        }),
    )
    const wrap = $('#cropWrap')
    const point = (e) => {
      const r = wrap.getBoundingClientRect()
      return [
        Math.round(clip((100 * (e.clientX - r.x)) / r.width, 0, 100)),
        Math.round(clip((100 * (e.clientY - r.y)) / r.height, 0, 100)),
      ]
    }
    let start
    wrap.onpointerdown = (e) => {
      if (e.isPrimary) {
        start = point(e)
        wrap.setPointerCapture(e.pointerId)
      }
    }
    wrap.onpointermove = (e) => {
      if (!start || !wrap.hasPointerCapture(e.pointerId)) return
      const [x, y] = point(e),
        [a, b] = start
      if (Math.abs(x - a) < 15 || Math.abs(y - b) < 15) return
      this.set([Math.min(y, b), 100 - Math.max(y, b), Math.min(x, a), 100 - Math.max(x, a)])
    }
    wrap.onpointerup = wrap.onpointercancel = () => {
      start = null
    }
    $('#reset').onclick = () => this.set([5, 34, 3, 3])
    $('#discard').onclick = $('#stop').onclick = () => this.stop()
    $('#pause').onclick = () => this.pause('Sharing paused. Review your crop to resume.')
    $('#hideMask').onclick = () => this.dialog.close()
    $('#crop').onclick = () => this.preview()
    $('#selectTab').onclick = $('#startPreview').onclick = () => this.choose()
    $('#goLive').onclick = () => this.start()
    this.source.onresize = () => {
      if (!this.input || !this.source.videoWidth) return
      if (this.output && this.changed())
        this.pause('The shared tab changed size. Review your crop before resuming.')
      if (this.dialog.open) this.outline()
    }
    this.render()
  }
  get edges() {
    return this.inputs.map((el) => Number(el.value))
  }
  set(values) {
    this.inputs.forEach((el, i) => (el.value = values[i]))
    this.outline()
  }
  outline() {
    const [t, b, l, r] = this.edges
    $('#selection').style.inset = t + '% ' + r + '% ' + b + '% ' + l + '%'
    const src = this.source
    if (src.videoWidth)
      $('#cropWrap').style.width = 'min(100%, ' + (42 * src.videoWidth) / src.videoHeight + 'dvh)'
    this.render()
  }
  render() {
    const active = !!this.output
    $('#mineState').textContent = active ? 'Connecting video' : this.input ? 'Paused · private' : 'Private'
    $('#near').classList.toggle('broadcasting', active)
    if (!active) {
      $('#myPort').classList.remove('zoomed')
      this.canvas.style.transformOrigin = ''
      $('#myZoom').textContent = 'Zoom'
    }
    if (!canPresent())
      $('#myPort .waiting p').textContent =
        'Watch and chat here. To share a playtester tab, use desktop Chrome or Edge.'
    $('#selectTab').hidden = !!this.input || !canPresent()
    $('#stop').hidden = $('#crop').hidden = !this.input
    $('#startPreview').hidden = !canPresent()
    $('#selectTab').disabled = !canPresent()
    $('#startPreview').textContent = this.input ? 'Review crop' : 'Select a tab'
    $('#pause').hidden = !active
    this.canvas.hidden = !active
    $('#myZoom').disabled = !active
    $('#myPort .waiting').hidden = active
    $('#goLive').disabled = !(this.link.ready && this.source.videoWidth && this.input)
    $('#cropNote').textContent = !this.link.ready
      ? 'Your preview is private. You can share once your friend joins.'
      : 'Pause before opening your library or changing tabs. Press Esc in Tidehall to pause.'
  }
  async choose() {
    if (this.input) return this.preview()
    if (!canPresent()) return this.notify('To share, open Tidehall in desktop Chrome or Edge.')
    if (this.choosing) return
    this.choosing = true
    const request = (this.request = Symbol())
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'browser', frameRate: { ideal: 15, max: 24 } },
        audio: false,
        selfBrowserSurface: 'exclude',
        surfaceSwitching: 'exclude',
        monitorTypeSurfaces: 'exclude',
      })
      if (this.request !== request) {
        stopStream(stream)
        return
      }
      const track = stream.getVideoTracks()[0]
      if (!track || track.getSettings().displaySurface !== 'browser') {
        stopStream(stream)
        throw Error(
          'Choose a browser tab in desktop Chrome or Edge. Entire screens and windows are excluded.',
        )
      }
      this.input = stream
      track.onended = () => {
        if (this.input === stream) this.stop('Tab capture ended.')
      }
      track.onmute = () => {
        if (this.input === stream && this.output)
          this.pause('The tab stopped sending video. Review the crop before resuming.')
      }
      this.source.srcObject = stream
      await this.source.play()
      if (this.input !== stream) return
      this.set([5, 34, 3, 3])
      this.preview()
    } catch (e) {
      if (this.request === request)
        this.stop(e.name === 'NotAllowedError' ? 'No tab was selected. Sharing is off.' : e.message)
    } finally {
      this.choosing = false
    }
  }
  changed() {
    const track = this.input?.getVideoTracks()[0]
    const now = track?.getSettings()
    return (
      !track ||
      track.readyState !== 'live' ||
      track.muted ||
      now.displaySurface !== 'browser' ||
      this.source.videoWidth !== this.w ||
      this.source.videoHeight !== this.h ||
      now.width !== this.sourceWidth ||
      now.height !== this.sourceHeight
    )
  }
  preview() {
    if (!this.input) return
    if (this.output) this.pause('Private preview. Sharing paused.')
    this.dialog.showModal()
    this.outline()
  }
  start() {
    if (!this.input || this.output || !this.link.ready) return
    const track = this.input.getVideoTracks()[0]
    const settings = track.getSettings()
    this.w = this.source.videoWidth
    this.h = this.source.videoHeight
    this.sourceWidth = settings.width
    this.sourceHeight = settings.height
    if (this.changed() || !this.w || !this.h) {
      $('#cropNote').textContent = 'Wait for a live tab preview before sharing.'
      return
    }
    try {
      const box = region(this.w, this.h, this.edges)
      this.canvas.width = box.outW
      this.canvas.height = box.outH
      this.box = box
      this.paint()
      // Only the canvas track leaves this page. The original tab never goes to PeerJS.
      this.output = this.canvas.captureStream(15)
      this.output.getVideoTracks()[0].contentHint = 'detail'
      this.link.share(this.output)
      this.timer = setInterval(() => {
        if (this.changed()) {
          this.pause('The shared tab changed size or stopped. Review the crop before resuming.')
          return
        }
        this.paint()
      }, 83)
      this.dialog.close()
      this.render()
      this.notify('Sharing only the previewed area. Pause before private actions or changing the layout.')
    } catch (e) {
      this.pause(e.message)
      this.dialog.close()
    }
  }
  paint() {
    const { x, y, width, height, outW, outH } = this.box
    this.context.drawImage(this.source, x, y, width, height, 0, 0, outW, outH)
  }
  pause(text) {
    clearInterval(this.timer)
    this.context.fillStyle = '#07131e'
    this.context.fillRect(0, 0, this.canvas.width, this.canvas.height)
    stopStream(this.output)
    this.output = null
    this.link.stopSending()
    this.render()
    if (text) this.notify(text)
  }
  stop(text = 'Sharing off.') {
    this.request = null
    this.pause()
    const old = this.input
    this.input = null
    stopStream(old)
    this.source.srcObject = null
    this.dialog.close()
    this.render()
    if (text) this.notify(text)
  }
}
