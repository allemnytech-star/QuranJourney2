import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../../../..', import.meta.url))
const memory = new Map()
globalThis.localStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  key: (i) => [...memory.keys()][i] ?? null,
  get length() { return memory.size },
}
globalThis.location = new URL('https://quran.test/#/guided')
const server = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false }, resolve: { alias: { '@': resolve(root, 'src') } } })
const load = (name) => server.ssrLoadModule(resolve(root, 'src/studio/next', name))

try {
  const { assess, recordRecall, revisionQueue, getRevision } = await load('learning/revision.ts')
  const { sessionSequence, learningSignals } = await load('learning/adaptive.ts')
  const { getGuided, guided } = await load('learning/store.ts')
  const { scopeOfAyat, scopeOfPages, scopeOfSurah, scopeChunks } = await load('learning/scope.ts')
  const { saveReport, dismissObservation } = await load('tilawa/reports.ts')

  const clock = Date.parse('2026-11-20T08:00:00Z')
  const initial = assess(undefined, 1, 2, 'independent', 0, 'a', clock)
  assert.equal(initial.state, 'initial')
  assert.equal(initial.due - clock, 10_800_000)
  assert.equal(assess(initial, 1, 2, 'independent', 0, 'a', initial.due), initial)
  const immediate = assess(initial, 1, 2, 'independent', 0, 'b', clock + 1000)
  assert.equal(immediate.streak, 1)
  assert.equal(immediate.due, initial.due)
  let later = immediate
  for (const [i, gap] of [1, 3, 7, 14, 30].entries()) {
    later = assess(later, 1, 2, 'independent', 0, 'later-' + i, later.due)
    assert.equal(later.intervalDays, gap)
  }
  assert.equal(later.state, 'established')
  const lapse = assess(later, 1, 2, 'unable', 0, 'unable', later.due + 60_000)
  assert.equal(lapse.state, 'needs-review')
  assert.equal(lapse.lapses, 1)
  assert.equal(lapse.independent, 7)
  assert.ok(lapse.due - lapse.last < initial.due - initial.last)
  const hints = assess(undefined, 1, 3, 'independent', 1, 'viewed', clock)
  assert.equal(hints.quality, 'hints')
  assert.equal(hints.independent, 0)
  assert.equal(revisionQueue({ 2: lapse }, lapse.due + 172_800_000).overdue.length, 1)
  assert.equal(revisionQueue({ 2: lapse }, clock).due.length, 0)
  assert.equal(assess(lapse, 1, 2, 'independent', 0, 'rollback', clock).last, lapse.last)
  console.log('PASS independent, assisted and failed recall, due spacing, missed days, rollback and event deduplication')

  memory.set('quranJourney.production.v1', 'leave-existing-data-alone')
  const issue = { kind: 'observation', id: 'actual-schema', s: 1, a: 3, w: 2, type: 'missing-word', state: 'confirmed' }
  assert.equal(saveReport({ id: 'fixture', at: new Date(clock).toISOString(), ms: 1200, model: 'light', engine: 'fixture',
    recited: [], uncertain: [], observations: [issue, { ...issue, a: 4, id: 'tentative', state: 'suspected' }, { ...issue, a: 5, id: 'resolved', state: 'resolved' }] }), true)
  assert.deepEqual(learningSignals(1, 12, []).weak, { 3: [2] })
  assert.equal(dismissObservation('fixture', 'actual-schema'), true)
  assert.deepEqual(learningSignals(1, 12, []).weak, {})
  assert.deepEqual(getRevision(), {})

  const manual = scopeOfPages(1, 2)
  assert.deepEqual([manual.g0, manual.g1], [1, 12])
  assert.equal(guided.startScope(manual, 'daily', null), true)
  const active = getGuided().session
  assert.equal(active.scope.source, 'manual')
  guided.setPresentation('mushaf')
  guided.assessPage(1, 2, 'independent', 0)
  guided.assessPage(1, 2, 'independent', 0)
  guided.assessPage(3, 1, 'independent', 0)
  const initialized = getGuided().session
  assert.equal(initialized.id, active.id)
  const shared = initialized.done['recall:1:2-2']
  assert.equal(shared.recall, 'independent')
  assert.equal(Object.keys(getRevision()).length, 1)
  assert.equal(getRevision()[2].attempts, 1)
  guided.setPresentation('focus')
  assert.equal(getGuided().session.done['recall:1:2-2'], shared)
  assert.equal(guided.setSegment(1), true)
  assert.equal(getGuided().session.passage.s, 2)
  assert.equal(guided.setSegment(0), true)
  assert.equal(getGuided().session.done['recall:1:2-2'], shared)
  assert.equal(memory.get('quranJourney.production.v1'), 'leave-existing-data-alone')
  assert.equal(scopeChunks(scopeOfSurah(2)).reduce((n, p) => n + p.to - p.from + 1, 0), 286)
  assert.equal(guided.startScope(scopeOfAyat(2, 1, 20), 'daily', 60), true)
  const long = getGuided().session
  assert.equal(long.passage.to, 20)
  assert.equal(getGuided().saved[0].id, active.id)
  const sequence = sessionSequence(long)
  assert.equal(sequence.filter((c) => c.type === 'recall').length, 20)
  assert.equal(sequence.findIndex((c) => c.type === 'recall'), 1)
  assert.deepEqual(sequence.filter(({ type }) => type === 'cumulative').map(({ from, to }) => [from, to]), [[1,2],[3,7],[8,12],[13,17],[18,20]])
  const failures = Object.fromEntries(sequence.filter((c) => c.type === 'recall').map((c) =>
    [c.id, { status: 'done', recall: 'unable', at: new Date(clock).toISOString() }]))
  const adapted = sessionSequence({ ...long, done: failures })
  assert.equal(adapted.filter((c) => c.type === 'weak').length, 6)
  assert.equal(adapted.filter((c) => c.type === 'listen').length, 6)
  assert.equal(adapted.at(-1).type, 'complete')
  assert.equal(sessionSequence({ ...long, done: { 'recall:2:1-1': { status: 'done', recall: 'independent', at: new Date(clock).toISOString() } } }).some((c) => c.type === 'weak'), false)
  assert.equal(sessionSequence({ ...long, minutes: 5, done: failures }).filter((c) => c.type === 'weak').length, 1)
  assert.equal(recordRecall(1, 8, 'independent', 0, 'invalid'), undefined)
  console.log('PASS canonical scopes, adaptive order, bounded retries, shared page recall, protected progress and confirmed-only Tilawa signals')

  let Capture
  runInNewContext(readFileSync(new URL('../tilawa/capture.js', import.meta.url), 'utf8'), {
    sampleRate: 100, AudioWorkletProcessor: class { port = { frames: [], postMessage(value) { this.frames.push(value) } } },
    registerProcessor: (_, cls) => { Capture = cls },
  })
  const capture = new Capture()
  capture.process([[new Float32Array(4 * 32 + 7).fill(0.5)]])
  capture.port.onmessage({ data: 'flush' })
  assert.equal(capture.port.frames.length, 4)
  capture.port.onmessage({ data: 'ack' })
  assert.deepEqual(Array.from(capture.port.frames[4].samples), Array(7).fill(0.5))
  assert.equal(capture.port.frames[5].flushed, true)
  assert.equal(capture.process([[new Float32Array(32)]]), false)
  const empty = new Capture()
  empty.port.onmessage({ data: 'flush' })
  assert.equal(empty.port.frames.length, 1)
  assert.equal(empty.port.frames[0].flushed, true)
  console.log('PASS audio worklet flushes exactly the trailing samples within the bounded queue')
} finally {
  await server.close()
}
