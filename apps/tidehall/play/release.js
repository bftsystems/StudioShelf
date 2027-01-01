import { version as latest } from './version.js'
import { sources as installed } from './build.js'
import { archives } from './archives.js'

// Select once per page. Only allow releases retained by this site.
const requested = new URLSearchParams(globalThis.location?.search).get('engine')
const previous = archives.find((entry) => entry.version === requested)
export const version = previous?.version ?? latest
export const sources = previous?.sources ?? installed
export const archived = !!previous
export const enginePath = archived ? 'engine/archive/' + version + '/' : 'engine/'
export const available = (id) => id === latest || archives.some((entry) => entry.version === id)
export function engineUrl(id, hash = '') {
  if (!available(id)) throw Error('This engine is no longer available.')
  return location.origin + location.pathname + (id === latest ? '' : '?engine=' + id) + hash
}
