// Never take TURN details from a link or another player. A temporary credential
// belongs only to the player who entered it and survives a reload of this tab.
const relayKey = 'th:turn'

export function validRelay(server) {
  if (!server || typeof server.urls !== 'string' || server.urls.length > 512) return false
  const match = /^(turns?):([a-z0-9.-]+|\[[a-f0-9:]+\])(?::(\d{1,5}))?(?:\?transport=(tcp|udp))?$/.exec(server.urls)
  if (!match || (match[3] && (+match[3] < 1 || +match[3] > 65535)) || (match[1] === 'turns' && match[4] === 'udp')) return false
  return [server.username, server.credential].every((v) => typeof v === 'string' && v.trim() && v.length <= 1024)
}

export function savedRelay() {
  try {
    const server = JSON.parse(sessionStorage.getItem(relayKey))
    if (validRelay(server)) return server
  } catch {
    // Storage can be unavailable in a private window.
  }
  return null
}

export function setRelay(server) {
  if (!server) return sessionStorage.removeItem(relayKey)
  if (!validRelay(server)) throw Error('Invalid TURN settings')
  // Have the browser check its own URL support before saving.
  new RTCPeerConnection({ iceServers: [server] }).close()
  sessionStorage.setItem(relayKey, JSON.stringify(server))
}

export function peerOptions(defaults = window.peerjs?.util?.defaultConfig, relay = savedRelay()) {
  // Keep PeerJS's own credentials with its own servers. Offer TCP as well
  // as UDP so the browser can try both transports during the same handshake.
  const iceServers = (defaults?.iceServers || []).map((server) => {
    const urls = [server.urls].flat()
    const tcp = urls.filter((url) => /^turn:[^?]+$/.test(url)).map((url) => url + '?transport=tcp')
    return tcp.length ? { ...server, urls: [...new Set([...urls, ...tcp])] } : server
  })
  iceServers.push({ urls: 'stun:stun.cloudflare.com:3478' })
  if (relay) iceServers.unshift(relay)
  return { secure: true, debug: 0, config: { ...defaults, iceServers } }
}
