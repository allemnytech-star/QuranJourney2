import { useMemo, useState, type ReactNode } from 'react'
import { SURAHS, surah, TOTAL_AYAT } from '../../../lib/quran'
import { Chrome, toAr, useProto } from '../core'
import { derived, planProgress, unitAr, usePreview } from '../progress'
import { RETENTION_AR, type RetentionState } from '../learning/contracts'
import { activityWeek } from '../learning/dashboard'
import { revisionQueue, useRevision } from '../learning/revision'
import { useGuided } from '../learning/store'
import { useReports } from '../tilawa/reports'
import { Illustration } from '../illustrations'

const panel = 'min-w-0 rounded-3xl bg-card p-4 ring-1 ring-line sm:p-5'
const navigation = 'press min-h-11 rounded-full bg-gold-soft px-4 text-sm font-semibold'
const states = Object.entries(RETENTION_AR) as [RetentionState, string][]
const dateLabel = new Intl.DateTimeFormat('ar', { weekday: 'short' })

function Bar({ label, value, total }: { label: string; value: number; total: number }) {
  return <div className="space-y-1.5">
    <div className="flex justify-between gap-2 text-sm"><span>{label}</span><span className="tabular-nums">{toAr(value)} / {toAr(total)}</span></div>
    {total > 0 && <progress className="qj-release-bar block h-2 w-full" aria-label={label} value={value} max={total} />}
  </div>
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return <section className={panel}><h2 className="mb-3 text-base font-bold">{title}</h2>{children}</section>
}

export function ProgressDashboard() {
  const { go } = useProto()
  const store = usePreview()
  const ledger = useRevision()
  const { weak } = useGuided()
  const reports = useReports()
  const [s, setS] = useState(1)
  const [j, setJ] = useState(1)
  const pd = derived(store)
  const evidence = Object.values(ledger)
  const queue = revisionQueue(ledger)
  const week = useMemo(() => activityWeek(store), [store])
  const max = Math.max(1, ...week.flatMap((d) => [d.hifz, d.revision]))
  const independentlyRecalled = evidence.filter((row) => row.independent > 0).length
  const retained = evidence.filter((row) => row.state === 'strong' || row.state === 'established').length
  const recordedMs = reports.reduce((ms, report) => ms + report.ms, 0)
  const repeated = new Map<string, number>()
  for (const r of weak) if (!r.reviewed) repeated.set(r.s + ':' + r.a, (repeated.get(r.s + ':' + r.a) ?? 0) + 1)
  const trouble = new Set([...repeated.keys(), ...evidence.filter((r) => r.state === 'needs-review').map((r) => r.s + ':' + r.a)])
  const activePlans = store.plans.filter((p) => p.status === 'active' && !p.demo)
  return <Chrome>
    <div className="mx-auto max-w-[1050px] space-y-4 px-3 py-5 sm:px-6 lg:py-8" data-progress-dashboard>
      <header className="qj-release-hero rounded-[28px] p-5 sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <div><h1 className="font-arabic-display text-3xl font-bold">تقدمي</h1><p className="mt-1 text-sm text-amber-100">حفظي ومراجعتي</p></div>
          <Illustration id="guided" size={58} />
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-2 min-[760px]:grid-cols-4">
          {[
            ['آيات حفظ مؤكّد', pd.memCount], ['آيات استرجعتها وحدي', independentlyRecalled],
            ['آيات جارٍ تثبيتها', evidence.filter((r) => r.state === 'consolidating').length],
            ['آيات قوية وراسخة', retained],
          ].map(([label, value]) => <div key={label} className="rounded-2xl border border-white/15 bg-white/[.07] px-3 py-3"><dt className="text-xs text-amber-100">{label}</dt><dd className="mt-1 text-xl font-bold tabular-nums">{toAr(Number(value))}</dd></div>)}
        </dl>
      </header>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="المراجعة">
          <p className="mb-2 text-sm">{toAr(queue.due.length)} مستحقة · {toAr(queue.overdue.length)} متأخرة · {toAr(trouble.size)} موضع يحتاج مراجعة</p>
          {[...repeated].sort((a, b) => b[1] - a[1]).filter(([, n]) => n > 1).slice(0, 4).map(([key, n]) => {
            const [s, a] = key.split(':').map(Number)
            return <div key={key} className="mb-2"><Bar label={surah(s).ar + ' · ' + toAr(a)} value={n} total={Math.max(...repeated.values())} /></div>
          })}
          {trouble.size === 0 && <p className="mb-3 text-sm text-muted">ستظهر مواضع المراجعة بعد تقييم استرجاعك.</p>}
          <button type="button" className={navigation} onClick={() => go('revision')}>افتح التثبيت</button>
        </Card>
        <Card title="درجات ثبات الحفظ">
          {evidence.length ? <div className="space-y-2">{states.map(([key, label]) =>
            <Bar key={key} label={label} value={evidence.filter((r) => r.state === key).length} total={evidence.length} />)}</div>
            : <p className="text-sm text-muted">قيّم استرجاع آية لبدء متابعة ثباتها.</p>}
        </Card>
        <Card title="الحفظ والمراجعة خلال سبعة أيام">
          {week.some((d) => d.hifz || d.revision) ? <div className="space-y-2">
            <p className="text-xs text-muted">حفظ مؤكّد بالزمردي، ومراجعة مسجّلة بالذهبي. كل آية تُحسب مرة في اليوم لكل نشاط.</p>
            {week.map(({ date, hifz, revision }) => <div key={date.getTime()} className="grid grid-cols-[auto_1fr] items-center gap-3">
              <span className="text-xs">{dateLabel.format(date)}</span>
              <div className="grid gap-1">
                <progress className="qj-release-bar block h-2 w-full" max={max} value={hifz} aria-label={dateLabel.format(date) + ' حفظ ' + toAr(hifz)} />
                <progress className="qj-release-bar qj-release-gold block h-2 w-full" max={max} value={revision} aria-label={dateLabel.format(date) + ' مراجعة ' + toAr(revision)} />
              </div>
            </div>)}
          </div> : <p className="text-sm text-muted">لا حفظ مؤكّد أو مراجعة مسجّلة هذا الأسبوع.</p>}
          <p className="mt-4 text-sm text-muted">{recordedMs > 0 ? 'مدة التسميع المسجّلة: ' + toAr(Math.round(recordedMs / 1000)) + ' ثانية' : 'لا توجد مدة تسميع مسجّلة بعد.'}</p>
        </Card>
        <Card title="السور والأجزاء">
          <div className="grid gap-3">
            <label className="grid gap-1 text-sm">السورة<select aria-label="السورة" className="min-h-11 rounded-xl bg-card px-3 ring-1 ring-line" value={s} onChange={(e) => setS(Number(e.target.value))}>{SURAHS.map((row) => <option key={row.n} value={row.n}>{row.ar}</option>)}</select></label>
            <Bar value={pd.surahMem(s)} total={surah(s).ayat} label={'حفظ سورة ' + surah(s).ar} />
            <label className="grid gap-1 text-sm">الجزء<select aria-label="الجزء" className="min-h-11 rounded-xl bg-card px-3 ring-1 ring-line" value={j} onChange={(e) => setJ(Number(e.target.value))}>{pd.juz.map((row) => <option key={row.j} value={row.j}>{toAr(row.j)}</option>)}</select></label>
            <Bar value={pd.juz[j - 1].memorised} total={pd.juz[j - 1].total} label={'حفظ الجزء ' + toAr(j)} />
            <button type="button" className={navigation} onClick={() => go('map')}>رحلة الحفظ</button>
          </div>
        </Card>
        <Card title="الخطط والنطاق المتبقي">
          <p className="mb-2 text-sm">{toAr(TOTAL_AYAT - pd.memCount)} آية خارج الحفظ المؤكّد</p>
          {activePlans.length ? <div className="mb-3 space-y-3">{activePlans.slice(0, 5).map((p) => {
            const progress = planProgress(store, p)
            const remaining = Math.max(0, progress.total - progress.done)
            return <div key={p.id}><Bar label={p.name} value={progress.done} total={progress.total} /><p className="mt-1 text-xs text-muted">متبقٍّ {toAr(remaining)} {unitAr(p.unit, remaining)}</p></div>
          })}</div> : <p className="mb-3 text-sm text-muted">لا توجد خطة نشطة.</p>}
          <button type="button" className={navigation} onClick={() => go('plans')}>خطط الحفظ</button>
        </Card>
      </div>
    </div>
  </Chrome>
}
