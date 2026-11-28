import { gIndex, TOTAL_AYAT } from '../../../lib/quran'
import { dateStr, weekTasks, type PState } from '../progress'
import { revisionQueue, type Evidence } from './revision'

export function dailyWork(st: PState, ledger: Record<string, Evidence>, now = Date.now()) {
  const tasks = weekTasks(st).find((day) => day.today)?.tasks.filter((task) => task.state === 'open') ?? []
  const hifz = tasks.find((task) => task.activity === 'hifz' && task.g0 != null && task.g1 != null)
  const revision = tasks.find((task) => task.activity === 'revision' && task.g0 != null && task.g1 != null)
  const queue = revisionQueue(ledger, now)
  return {
    due: queue.due,
    revision,
    hifz,
    newAyahs: hifz?.g0 != null && hifz.g1 != null ? hifz.g1 - hifz.g0 + 1 : 0,
    weakAyahs: new Set(Object.values(ledger).filter((item) => item.state === 'needs-review').map((item) => gIndex(item.s, item.a))),
  }
}

/** Count unique ayahs per local calendar day and keep the two kinds of evidence separate. */
export function activityWeek(st: Pick<PState, 'memorized' | 'revisions'>, now = new Date()) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now)
    date.setDate(date.getDate() - (6 - i))
    return [dateStr(date), { date, hifz: new Set<number>(), revision: new Set<number>() }] as const
  })
  const byDate = new Map(days)
  for (const [kind, records] of [['hifz', st.memorized], ['revision', st.revisions]] as const) {
    for (const { from, to, at, source } of records) {
      if (source === 'demo') continue
      const when = new Date(at)
      if (!Number.isFinite(when.getTime())) continue
      const row = byDate.get(dateStr(when))
      if (!row) continue
      for (let g = Math.max(1, from); g <= Math.min(TOTAL_AYAT, to); g++) row[kind].add(g)
    }
  }
  return days.map(([, row]) => ({ date: row.date, hifz: row.hifz.size, revision: row.revision.size }))
}
