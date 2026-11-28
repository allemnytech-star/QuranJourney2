import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createServer } from 'vite'

let Capture
runInNewContext(readFileSync(new URL('../tilawa/capture.js', import.meta.url), 'utf8'), {
  sampleRate: 100,
  AudioWorkletProcessor: class { port = { packets: [], postMessage(value) { this.packets.push(value) } } },
  registerProcessor: (_, processor) => { Capture = processor },
})
const overloaded = new Capture({ processorOptions: { limit: 12 } })
overloaded.process([[Float32Array.from({ length: 13 * 32 + 7 }, (_, i) => i)]])
assert.equal(overloaded.port.packets.filter((p) => p.samples).length, 12)
assert.equal(overloaded.port.packets[12].overflow, true)
assert.equal(overloaded.port.packets[12].frames, 416)
assert.equal(overloaded.port.packets[12].discarded, 7)
overloaded.port.onmessage({ data: 'flush' })
assert.equal(overloaded.port.packets.length, 13)
overloaded.port.onmessage({ data: 'ack' })
const pcm = overloaded.port.packets.filter((p) => p.samples).flatMap((p) => [...p.samples])
assert.deepEqual(pcm, Array.from({ length: 13 * 32 }, (_, i) => i))
assert.equal(overloaded.port.packets.at(-1).flushed, true)
assert.equal(overloaded.port.packets.at(-1).frames, 416)
assert.equal(overloaded.process([[new Float32Array(32)]]), false)
console.log('PASS bounded 12-packet queue, exact prefix recovery, overrun accounting and flush')

const root = fileURLToPath(new URL('../../../..', import.meta.url))
const data = new Map()
globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }
const server = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false }, resolve: { alias: { '@': resolve(root, 'src') } } })
const load = (name) => server.ssrLoadModule(resolve(root, 'src/studio/next', name))
try {
  const { activityWeek } = await load('learning/dashboard.ts')
  const { saveReport, getReports } = await load('tilawa/reports.ts')
  const now = new Date(2026, 10, 29, 12)
  const at = now.toISOString()
  const records = [{ from: 1, to: 5, at, source: 'journey' }, { from: 4, to: 6, at, source: 'task' },
    { from: 7, to: 80, at, source: 'demo' }]
  const week = activityWeek({ memorized: records, revisions: [{ from: 1, to: 2, at, source: 'session' }] }, now)
  assert.equal(week.length, 7)
  assert.equal(week.at(-1).hifz, 6)
  assert.equal(week.at(-1).revision, 2)
  assert.equal(week[0].hifz, 0)
  const part = { id: 'partial-1', at, ms: 4160, engine: 'test', model: 'light',
    recited: [{ s: 36, a: 2 }], observations: [], uncertain: [],
    capture: { problem: 'capacity', capturedMs: 4160, processedMs: 4160, discardedMs: 70, computeMs: 3012, peakQueue: 12 } }
  assert.ok(saveReport(part))
  assert.ok(saveReport(part))
  assert.deepEqual(getReports(), [part])
  assert.equal(JSON.parse(data.get('quranJourney.production.tilawaReports.v1')).sessions.length, 1)
  console.log('PASS deduplicated dashboard counts and one persisted partial report with matching capture metrics')
} finally { await server.close() }
