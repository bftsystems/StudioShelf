// A separate one-to-one room. Only the invited data peer can start a video call.
// No deck, tab identifier or captured frame is sent through signaling.
const uuid = () => crypto.randomUUID()
const valid = (s) => typeof s === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s)
export function invitation(hash) {
  const q = new URLSearchParams(hash.replace(/^#/, ''))
  const room = q.get('join'),
    key = q.get('key'),
    format = q.get('format') || 'commander'
  if (
    !['commander', 'standard'].includes(format) ||
    ((q.has('join') || q.has('key')) && !(valid(room) && valid(key)))
  )
    throw Error('Invalid invite. Ask the host to copy a fresh link.')
  return { room, key, format, deck: q.get('deck') || '' }
}
export class LiveLink {
  constructor({ room, key, format }, name, ui) {
    this.guest = !!room
    this.id = room || uuid()
    this.key = key || uuid()
    this.name = name
    this.format = format
    this.ui = ui
  }
  get url() {
    return location.href.split(/[?#]/)[0] + '#join=' + this.id + '&key=' + this.key + '&format=' + this.format
  }
  connect() {
    this.close()
    this.ui.status('Connecting')
    const id = 'th-pair-' + this.id
    const peer = (this.peer = new Peer(this.guest ? 'th-seat-' + uuid() : id, { secure: true, debug: 0 }))
    const timeout = () => {
      if (peer === this.peer && !this.ready)
        this.fail('Could not connect. Keep both windows open and try Reconnect.')
    }
    this.timer = setTimeout(timeout, 40000)
    peer.on('open', () => {
      if (peer !== this.peer) return
      if (!this.guest) {
        clearTimeout(this.timer)
        this.ui.status('Invite ready')
      } else this.accept(peer.connect(id, { reliable: true, serialization: 'json' }))
    })
    peer.on('connection', (conn) => {
      if (this.guest || this.peer !== peer || this.ready) return conn.close()
      this.accept(conn)
    })
    peer.on('call', (call) => {
      if (
        !this.ready ||
        this.peer !== peer ||
        call.peer !== this.channel?.peer ||
        call.metadata?.session !== this.session ||
        !valid(call.metadata?.tag) ||
        this.pausedTag === call.metadata.tag
      ) {
        call.close()
        return
      }
      this.endRemote()
      this.incoming = call
      const done = () => {
        if (this.incoming === call) this.endRemote()
      }
      call.on('close', done)
      call.on('error', done)
      call.on('stream', (stream) => {
        if (this.incoming !== call) return
        const video = stream.getVideoTracks()[0]
        if (!video) return done()
        video.addEventListener('ended', done, { once: true })
        this.ui.video(new MediaStream([video]))
        this.send({ type: 'viewing', tag: call.metadata.tag })
      })
      call.answer()
    })
    peer.on('disconnected', () => {
      if (peer === this.peer)
        this.fail('The room service disconnected. Sharing stopped. Reconnect when ready.')
    })
    peer.on('error', (err) => {
      if (peer !== this.peer) return
      if (this.ready && ['webrtc', 'peer-unavailable'].includes(err.type)) {
        this.ui.mediaError()
        return
      }
      this.fail(
        err.type === 'peer-unavailable'
          ? 'The host is unavailable. Check the invite and try again.'
          : 'Room service unreachable. Check the connection and try Reconnect.',
      )
    })
  }
  accept(conn) {
    const bound = this.peer
    const active = () => this.peer === bound && this.channel === conn
    const deadline = setTimeout(() => {
      if (!active()) conn.close()
    }, 25000)
    const end = () => {
      clearTimeout(deadline)
      if (!active()) return
      this.drop()
      this.ui.status(this.guest ? 'Disconnected' : 'Invite ready', 'Your friend left. Sharing stopped.')
    }
    conn.on('error', end)
    conn.on('close', end)
    conn.on('open', () => {
      if (this.guest) conn.send({ type: 'join', key: this.key, name: this.name, format: this.format })
    })
    let count = 0,
      start = Date.now()
    conn.on('data', (data) => {
      if (bound !== this.peer || !data || typeof data !== 'object') return
      if (Date.now() - start > 1000) {
        start = Date.now()
        count = 0
      }
      if (++count > 80) return conn.close()
      if (!active()) {
        if (
          this.ready ||
          data.format !== this.format ||
          typeof data.name !== 'string' ||
          !data.name.trim() ||
          data.name.length > 22 ||
          (this.guest
            ? data.type !== 'admit' || !valid(data.session)
            : data.type !== 'join' || data.key !== this.key)
        )
          return conn.close()
        clearTimeout(deadline)
        clearTimeout(this.timer)
        this.channel = conn
        this.ready = true
        this.session = this.guest ? data.session : uuid()
        if (!this.guest)
          conn.send({ type: 'admit', session: this.session, name: this.name, format: this.format })
        this.ui.joined(data.name)
        return
      }
      if (data.type === 'paused') {
        if (valid(data.tag)) {
          this.pausedTag = data.tag
          if (data.tag === this.incoming?.metadata?.tag) this.endRemote()
        }
      } else if (data.type === 'viewing') {
        if (data.tag === this.tag) {
          clearTimeout(this.mediaTimer)
          this.ui.viewing()
        }
      } else this.ui.receive(data)
    })
  }
  send(message) {
    if (this.ready && this.channel?.open) this.channel.send(message)
  }
  share(stream) {
    if (!this.ready || !this.channel?.open) throw Error('Wait for your friend to join.')
    this.stopSending()
    this.tag = uuid()
    const call = (this.outgoing = this.peer.call(this.channel.peer, stream, {
      metadata: { session: this.session, tag: this.tag },
    }))
    if (!call) throw Error('Could not open the video connection.')
    const failed = () => {
      if (this.outgoing === call) this.ui.mediaError()
    }
    this.mediaTimer = setTimeout(failed, 26000)
    call.on('error', failed)
    call.on('close', failed)
  }
  endRemote() {
    const old = this.incoming
    this.incoming = null
    old?.close()
    this.ui.video(null)
  }
  stopSending() {
    clearTimeout(this.mediaTimer)
    const old = this.outgoing
    this.outgoing = null
    if (old) {
      this.send({ type: 'paused', tag: this.tag })
      old.close()
    }
  }
  drop() {
    this.ready = false
    this.session = null
    this.stopSending()
    this.endRemote()
    const old = this.channel
    this.channel = null
    old?.close()
    this.ui.disconnected()
  }
  close() {
    clearTimeout(this.timer)
    const old = this.peer
    this.peer = null
    if (old) {
      this.drop()
      old.destroy()
    }
  }
  fail(message) {
    this.close()
    this.ui.status('Disconnected', message)
  }
}
