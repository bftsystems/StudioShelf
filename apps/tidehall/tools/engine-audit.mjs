// Read-only. A new commit is a reason for review, never a reason to bypass tests.
import { writeFileSync } from 'node:fs'
import { sources, checkSources } from '../play/build.js'
import { version } from '../play/version.js'

const report = { checked: new Date().toISOString(), version, installed: sources }
try {
  report.latest = await checkSources()
  const { engineChanged, upstreamChanged } = report.latest
  if (engineChanged || upstreamChanged) {
    const which = [engineChanged && 'browser engine', upstreamChanged && 'upstream Forge'].filter(Boolean).join(' and ')
    console.log('::warning title=Tidehall rules update::Review a new revision of ' + which + '. Rebuild and test before deploying.')
  }
} catch (error) {
  report.error = error.message
  process.exitCode = 1
} finally {
  console.log(JSON.stringify(report, null, 2))
  if (process.env.TIDEHALL_ENGINE_REPORT) writeFileSync(process.env.TIDEHALL_ENGINE_REPORT, JSON.stringify(report, null, 2))
}
