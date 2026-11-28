import { gIndex, pageOf } from '../../../lib/quran'
import { getReports } from '../tilawa/reports'
import { getRevision } from './revision'
import { buildSequence, CUMULATIVE_WINDOW, fitToMinutes, followUps } from './sequence'
import type { GuidedCard } from './contracts'
import type { GuidedSession } from './store'

export type AdaptiveSignals = { strong: number[]; weak: Record<number, number[]>; busy: boolean }

export function learningSignals(g0: number, g1: number, own: { s: number; a: number; words: number[]; reviewed: string | null }[]): AdaptiveSignals {
  const records = Object.entries(getRevision())
  const strong = records.filter(([id, r]) => +id >= g0 && +id <= g1 && r.streak >= 2).map(([id]) => +id)
  const weak: AdaptiveSignals['weak'] = {}
  const add = (s: number, a: number, words: number[]) => {
    const id = gIndex(s, a)
    if (id >= g0 && id <= g1) weak[id] = [...new Set([...(weak[id] ?? []), ...words])].slice(0, 16)
  }
  for (const row of own) if (!row.reviewed) add(row.s, row.a, row.words)
  for (const [, row] of records) if (row.quality !== 'independent') add(row.s, row.a, [])
  for (const report of getReports()) for (const o of report.observations) {
    if (o.state === 'confirmed' && !o.reviewed && !o.dismissed) add(o.s, o.a, [o.w])
  }
  return { strong, weak, busy: records.filter(([, r]) => r.due <= Date.now()).length >= 5 }
}

export function sessionSequence(gs: GuidedSession): GuidedCard[] {
  const { passage: p, preference, minutes, done, preset, adaptive } = gs
  if (!adaptive || preset === 'tadabbur-moment' || preset === 'minute') return followUps(fitToMinutes(buildSequence(p, preference, preset), minutes), done)
  const { s, from, to } = p
  const end = preset === 'five' ? Math.min(to, from + 1) : to
  const out: GuidedCard[] = []
  const push = (type: GuidedCard['type'], a: number, b = a, extra: Partial<GuidedCard> = {}) => {
    const card = { id: `${type}:${s}:${a}-${b}`, type, s, from: a, to: b, ...extra }
    out.push(card)
    return card.id
  }
  const review = preset === 'quick-review' || preference === 'retention'
  const allowance = minutes === null ? end - from + 1 : Math.max(1, Math.floor(minutes / (adaptive.busy ? 5 : 3)))
  const coreRetryBudget = Math.min(6, Math.max(1, allowance))
  let retries = 0
  let group = from
  for (let a = from; a <= end; a++) {
    const id = gIndex(s, a)
    const strong = adaptive.strong.includes(id)
    const recall = `recall:${s}:${a}-${a}`
    if (!review && !strong && (a === from && preference !== 'fast' || preference === 'tadabbur' && a - from < allowance)) push('understand', a)
    push('recall', a, a, { reason: review ? 'استرجع قبل النظر إلى النص' : undefined })
    const outcome = done[recall]
    const prompted = outcome?.status === 'done' && outcome.recall && (outcome.recall !== 'independent' || (outcome.hintsUsed ?? 0) > 0)
    const flagged = id in adaptive.weak
    if (outcome?.status !== 'deferred' && outcome?.status !== 'skipped' && retries < coreRetryBudget && (prompted || flagged && !outcome)) {
      const listenId = `listen:${s}:${a}-${a}`
      if (outcome?.recall === 'unable' || done[listenId]) push('listen', a, a, { optional: true })
      push('weak', a, a, { optional: true, reason: prompted ? 'تدرّب على ما احتجت مساعدة فيه' : 'تدرّب على موضع سبق أن احتاج تركيزًا' })
      retries++
    } else if (done[`weak:${s}:${a}-${a}`]) {
      if (done[`listen:${s}:${a}-${a}`]) push('listen', a, a, { optional: true })
      push('weak', a, a, { optional: true })
      retries++
    }
    const pageTransition = a > from && pageOf(s, a) !== pageOf(s, a - 1)
    if (pageTransition) push('connect', a - 1, a, { optional: true, reason: 'استرجع بداية الصفحة التالية' })
    const count = a - group + 1
    if (count > 1 && (a === from + 1 || count === CUMULATIVE_WINDOW || a === end)) {
      push('cumulative', group, a)
      const transition = group > from ? group - 1 : a - 1
      if ((review || preference === 'mastery' || flagged || prompted) && pageOf(s, transition) === pageOf(s, transition + 1)) push('connect', transition, transition + 1, { optional: true })
      group = a + 1
    }
  }
  if (end > from) push('recite', from, end)
  if (!review && preference === 'tadabbur' && allowance > 1) push('reflect', from, end, { optional: true })
  push('complete', from, end)
  return out
}
