import { useSyncExternalStore } from 'react'
import { fromGIndex, gIndex, surah, TOTAL_AYAT } from '../../../lib/quran'
import { nextKey } from '../productionStorage'
import { quarantine, readRaw, safeWrite } from '../storageSafety'
import type { RecallOutcome, ReviewItem, RetentionState } from './contracts'

export type Evidence = {
  s: number; a: number; state: RetentionState
  quality: RecallOutcome; last: number; due: number
  independent: number; streak: number; hints: number; lapses: number
  attempts: number; intervalDays: number; events: string[]
}
type Ledger = Record<string, Evidence>
const key = nextKey('.revision.v1')
const day = 86_400_000
const sameDayDelay = 3 * 60 * 60 * 1000
const intervals = [0, 1, 3, 7, 14, 30]
const empty: Ledger = {}
const subs = new Set<() => void>()
const keyOf = (s: number, a: number) => String(gIndex(s, a))
const qualities: RecallOutcome[] = ['independent', 'hints', 'difficult', 'unable']

export function assess(previous: Evidence | undefined, s: number, a: number, quality: RecallOutcome, hints: number, id: string, clock: number): Evidence {
  if (previous?.events.includes(id)) return previous
  const last = Math.max(previous?.last ?? 0, clock)
  // A disclosed answer always counts as assisted, even if the learner selects independent.
  quality = quality === 'independent' && hints > 0 ? 'hints' : quality
  const success = quality === 'independent'
  const eligible = !previous || clock >= previous.due
  const independent = (previous?.independent ?? 0) + Number(success)
  const streak = success ? (previous?.streak ?? 0) + Number(eligible) : 0
  const intervalDays = success && !eligible ? previous.intervalDays : intervals[Math.min(intervals.length - 1, Math.max(0, streak - 1))]
  const nextDate = new Date(last)
  nextDate.setDate(nextDate.getDate() + intervalDays)
  const due = success && !eligible ? previous.due : intervalDays ? nextDate.getTime() : last + (success ? sameDayDelay : quality === 'hints' ? 60 * 60 * 1000 : 15 * 60 * 1000)
  const state: RetentionState = success
    ? streak >= 6 ? 'established' : streak >= 4 ? 'strong' : streak >= 2 ? 'consolidating' : 'initial'
    : quality === 'hints' && !previous?.independent ? 'new' : 'needs-review'
  return { s, a, state, quality, last, due, intervalDays, independent, streak,
    hints: (previous?.hints ?? 0) + hints, lapses: (previous?.lapses ?? 0) + Number(!success && Boolean(previous?.streak)),
    attempts: (previous?.attempts ?? 0) + 1, events: [id, ...(previous?.events ?? [])].slice(0, 32) }
}

function read(): Ledger {
  const { raw } = readRaw(key)
  if (!raw) return empty
  try {
    const value = JSON.parse(raw)
    if (value?.v !== 1 || !value.items || typeof value.items !== 'object' || Array.isArray(value.items)) throw new Error('shape')
    const items: Ledger = {}
    for (const [id, row] of Object.entries(value.items) as [string, Evidence][]) {
      const n = Number(id)
      if (Number.isInteger(n) && n > 0 && n <= TOTAL_AYAT && row && fromGIndex(n).join(':') === [row.s, row.a].join(':') &&
          qualities.includes(row.quality) && Array.isArray(row.events) && row.events.every((evt) => typeof evt === 'string') &&
          [row.last, row.due, row.intervalDays, row.attempts, row.independent, row.streak, row.hints, row.lapses].every(Number.isFinite)) items[id] = row
    }
    if (Object.keys(items).length !== Object.keys(value.items).length) quarantine(key, raw, true)
    return items
  } catch {
    quarantine(key, raw)
    return empty
  }
}

let snapshot: Ledger | undefined
export const getRevision = () => snapshot ??= read()
export const useRevision = () => useSyncExternalStore((f) => {
  subs.add(f)
  const external = (event: StorageEvent) => { if (event.key === key) { snapshot = undefined; f() } }
  window.addEventListener('storage', external)
  return () => { subs.delete(f); window.removeEventListener('storage', external) }
}, getRevision, () => empty)

export function recordRecall(s: number, a: number, quality: RecallOutcome, hints: number, id: string, clock = Date.now()) {
  if (!Number.isInteger(s) || !Number.isInteger(a) || s < 1 || s > 114 || a < 1 || a > surah(s).ayat || !qualities.includes(quality)) return
  const items = read()
  const idx = keyOf(s, a)
  const result = assess(items[idx], s, a, quality, Math.max(0, Math.min(200, hints || 0)), id, clock)
  if (items[idx] === result) return result
  const updated = { ...items, [idx]: result }
  if (safeWrite(key, JSON.stringify({ v: 1, items: updated }))) {
    snapshot = updated
    subs.forEach((f) => f())
  }
  return result
}

export function revisionQueue(items: Ledger, now = Date.now()) {
  const cutoff = Number.isFinite(now) ? now : Date.now()
  const queue = Object.values(items).sort((a, b) => a.due - b.due || a.s - b.s || a.a - b.a)
  const today = new Date(cutoff)
  today.setHours(0, 0, 0, 0)
  const due = queue.filter((r) => r.due <= cutoff)
  return { due, overdue: due.filter((r) => r.due < today.getTime()),
    upcoming: queue.filter((r) => r.due > cutoff && r.due <= cutoff + 7 * day), suggestReduceNew: due.length >= 5 }
}

export const smartRevision = {
  due: (on: string) => revisionQueue(getRevision(), Date.parse(on)).due.map(asItem),
  overdue: (on: string) => revisionQueue(getRevision(), Date.parse(on)).overdue.map(asItem),
  upcoming: (from: string, days: number) => {
    const start = Date.parse(from)
    return Object.values(getRevision()).filter((r) => r.due > start && r.due <= start + days * day).sort((a, b) => a.due - b.due).map(asItem)
  },
  workload: (on: string) => {
    const queue = revisionQueue(getRevision(), Date.parse(on))
    return { reviews: queue.due.length, suggestReduceNew: queue.suggestReduceNew }
  },
}

function asItem(r: Evidence): ReviewItem {
  return { s: r.s, from: r.a, to: r.a, state: r.state, lastAssessment: r.quality,
    lastAt: new Date(r.last).toISOString(), dueAt: new Date(r.due).toISOString() }
}
