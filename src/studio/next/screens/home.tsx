import { migration } from '../productionStorage'
import { TasmeeLink } from '../TasmeeLink'
// رحلتك اليوم — unified home dashboard (design preview).
import { useContext, useEffect, useState, type ReactNode } from 'react'
import { MushafCtx } from './mushaf'
import { navTo } from '../../mushaf/page'
import { Chrome, Demo, Icon, toAr, useDevice, useProto } from '../core'
import { collection, timeOfDay } from '../azkar/catalog'
import { progressOf, todaySummary, useAzkar } from '../azkar/store'
const azkarTitle = (id: string) => collection(id)?.ar ?? 'أذكار'
import { fromGIndex, gIndex, loadMushaf, pageOf, surah } from '../../../lib/quran'
import { ACHIEVEMENTS, ACTIVITY_AR, PHASE_AR, derived, fmtDate, rangeAr, taskProgress, unitAr, usePreview, weekTasks } from '../progress'
import { useSession } from '../session'
import { DataBar } from '../previewUi'
import { useStartTask } from '../taskNav'
import { IsoQuranBook } from '../quranBook'
import { IsoJourneyIcon, type JourneyIconId } from '../journeyIcons'
import { useGuided } from '../learning/store'
import { PRESET_AR } from '../learning/contracts'
import { useStartGuided } from './guided'
import { Illustration } from '../illustrations'
import { dailyWork } from '../learning/dashboard'
import { useRevision } from '../learning/revision'

function useAyahOfDay(enabled: boolean) {
  const d = new Date()
  const day = Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 0).getTime()) / 864e5)
  const [s, a] = fromGIndex(((day * 131) % 6236) + 1)
  const [t, setT] = useState<{ text: string; hafs: boolean } | null>(null)
  useEffect(() => {
    if (!enabled) return
    loadMushaf(s).then((r) => setT({ text: r.ayat[a - 1], hafs: r.hafs }))
  }, [s, a, enabled])
  return { s, a, t }
}

function Ring({ v, color, size = 64, children }: { v: number; color: string; size?: number; children: ReactNode }) {
  const r = size / 2 - 5
  const c = 2 * Math.PI * r
  return (
    <span className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute -rotate-90"><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity=".14" strokeWidth="5" /><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} /></svg>
      {children}
    </span>
  )
}

export function HomeDashboard() {
  const device = useDevice()
  const { go, production } = useProto()
  const mushaf = useContext(MushafCtx)
  const st = usePreview()
  const revisionLedger = useRevision()
  const pd = derived(st)
  const start = useStartTask()
  const today = weekTasks(st).find((x) => x.today)!
  const tasks = today.tasks.filter((t) => t.state !== 'paused')
  const qDone = tasks.filter((t) => t.state === 'done').length
  const qTotal = tasks.length
  const now = timeOfDay()
  const az = useAzkar()
  const azNow = progressOf(az, now)
  const azOther = progressOf(az, now === 'morning' ? 'evening' : 'morning')
  const azSum = todaySummary(az)
  const aod = useAyahOfDay(!production)
  const hijri = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())
  const h = new Date().getHours()
  // No profile name exists in the preview, so the greeting never assumes one.
  const greet = h < 12 ? 'صباح الخير' : h < 18 ? 'طاب يومك' : 'مساء الخير'
  const ses = useSession()
  const reflections = Object.values(ses.s.notes).filter((x) => x.trim()).length
  const desk = device === 'desktop'
  // One "continue reading" target for the hero book and the Quran card: the page after the last recorded reading.
  const continuePg = pd.lastReading ? (pd.lastReading.unit === 'page' ? Math.min(604, pd.lastReading.to + 1) : pageOf(...fromGIndex(pd.lastReading.g1))) : mushaf.s.nav.pg
  const continueReading = () => (mushaf.set({ stage: 'reader', nav: navTo(continuePg) }), go('mushaf'))
  const g = useGuided()
  const startGuided = useStartGuided()
  const [startMsg, setStartMsg] = useState<string | null>(null)
  const open = g.session && !g.session.finishedAt ? g.session : null
  const daily = () => (open ? go(open.experience === 'free' ? 'ayah' : 'guided') : setStartMsg(startGuided('daily')))
  const bookState = qTotal === 0 ? 'rest' : qDone === qTotal ? 'done' : 'open'
  const bookLabel = `مصحف مفتوح على حامل، على الصفحتين الأولى (سورة الفاتحة) والثانية (أول سورة البقرة). ${qTotal ? `أُنجز ${toAr(qDone)} من ${toAr(qTotal)} من مهام اليوم.` : 'لا مهام اليوم.'} اضغط لمتابعة القراءة من الصفحة ${toAr(continuePg)}.`

  const journeys: { id: JourneyIconId; title: string; v: number; label: string; color: string; go: () => void }[] = [
    { id: 'quran', title: 'رحلة القرآن', v: qTotal ? qDone / qTotal : 0, label: qTotal ? `${toAr(qDone)} من ${toAr(qTotal)}` : 'يوم راحة', color: 'var(--color-leaf)', go: () => go('ayah') },
    { id: 'azkar', title: 'رحلة الأذكار', v: azNow.total ? azNow.done / azNow.total : 0, label: `${toAr(azNow.done)} من ${toAr(azNow.total)}`, color: 'var(--color-gold)', go: () => go('azkar-list', now) },
    { id: 'tadabbur', title: 'رحلة التدبّر', v: reflections ? 1 : 0, label: reflections ? `${toAr(reflections)} ${reflections >= 3 && reflections <= 10 ? 'تأمّلات' : 'تأمّل'}` : 'لم تبدأ', color: 'var(--color-sky)', go: () => go('ayah') },
  ]

  const hero = (
    <header className={`hero-fade relative text-white ${desk ? 'rounded-[32px] px-10 pb-28 pt-8' : 'px-5 pb-24 pt-14'}`}>
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-[12.5px] backdrop-blur"><Icon name="calendar" size={14} />{hijri}</span>
        <span className="ms-auto"><TasmeeLink className="bg-white text-night" /><DataBar compact /></span>
      </div>
      {/* Copy and the live Mushaf side by side (Mushaf on the right, aligned with the greeting and title). */}
      <div className={`mt-4 flex items-center ${desk ? 'gap-6' : 'gap-3'}`} dir="ltr">
        <div className="min-w-0 flex-1" dir="rtl">
          <p className={`${desk ? 'text-[15px]' : 'text-[13.5px]'} text-white/80`} data-greeting>{greet}، أهلًا بك</p>
          <h1 className={`mt-1 font-bold leading-[1.3] ${desk ? 'text-[2.2rem]' : 'text-[1.45rem]'}`}>رحلتك اليوم</h1>
          <p className={`mt-1 leading-relaxed text-white/80 ${desk ? 'text-[14px]' : 'text-[12.5px]'}`}>احفظ بفهم، وثبّت بذكاء.</p>
          {desk && (
            <>
              <button type="button" onClick={daily} className="press mt-4 inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[14.5px] font-semibold text-night shadow-[0_10px_24px_-12px_rgba(0,0,0,.5)]" data-start-today>
                <Icon name="play" size={16} fill />{open ? 'تابع ورد اليوم' : 'ابدأ ورد اليوم'}
              </button>
              {open && <p className="mt-2 text-[12px] text-white/80" data-resume>جلسة غير مكتملة: {PRESET_AR[open.preset].ar} · سورة {surah(open.passage.s).ar} · البطاقة {toAr(open.idx + 1)}</p>}
              {startMsg && <p role="alert" className="mt-2 rounded-xl bg-white/90 px-3 py-1.5 text-[12px] text-clay">{startMsg}</p>}
            </>
          )}
        </div>
        {/* Always open to pages 1–2 (Al-Fatiha, start of Al-Baqarah); a click opens the reader where you left off. */}
        <IsoQuranBook progress={qTotal ? qDone / qTotal : 0} state={bookState} onOpen={continueReading} label={bookLabel} className={`shrink-0 drop-shadow-[0_18px_22px_rgba(0,0,0,.2)] ${desk ? 'w-[220px]' : 'w-[132px]'}`} />
      </div>
      {!desk && (
        <div className="mt-3">
          <button type="button" onClick={daily} className="press inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-[14px] font-semibold text-night shadow-[0_10px_24px_-12px_rgba(0,0,0,.5)]" data-start-today>
            <Icon name="play" size={15} fill />{open ? 'تابع ورد اليوم' : 'ابدأ ورد اليوم'}
          </button>
          {open && <p className="mt-2 text-[12px] text-white/80" data-resume>جلسة غير مكتملة: {PRESET_AR[open.preset].ar} · سورة {surah(open.passage.s).ar} · البطاقة {toAr(open.idx + 1)}</p>}
          {startMsg && <p role="alert" className="mt-2 rounded-xl bg-white/90 px-3 py-1.5 text-[12px] text-clay">{startMsg}</p>}
        </div>
      )}
      <div className="mt-4" data-hero-progress>
        <div className="flex items-center gap-3">
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/25" role="progressbar" aria-valuemin={0} aria-valuemax={6236} aria-valuenow={pd.memCount} aria-label="الآيات المحفوظة من القرآن">
            <span className="block h-full rounded-full bg-white" style={{ width: `${Math.max(pd.memCount ? 1 : 0, (pd.memCount / 6236) * 100)}%` }} />
          </span>
          <span className="text-[12px] tabular-nums text-white/85">{toAr(Math.round((pd.memCount / 6236) * 100))}٪</span>
        </div>
        <div className="mt-1.5 flex justify-between text-[12px] text-white/80">
          <span>{toAr(pd.juz.filter((j) => j.status === 'done').length)}/٣٠ جزءًا مكتملًا</span>
          <span>{toAr(pd.memCount)}/{toAr(6236)} آية محفوظة</span>
        </div>
      </div>
    </header>
  )

  const trio = (
    <div className={`relative z-10 grid grid-cols-3 rounded-[28px] bg-card shadow-[0_24px_50px_-28px_rgba(16,24,40,.5)] ring-1 ring-line ${desk ? '-mt-20 mx-6 gap-3 p-3.5' : '-mt-16 mx-5 gap-1.5 p-2.5'}`}>
      {journeys.map((j) => (
        <button key={j.id} type="button" onClick={j.go} className={`iso-hit press flex flex-col items-center rounded-[20px] hover:bg-night/[.03] ${desk ? 'gap-2 px-3 py-3' : 'gap-1 px-1 py-2.5'}`}>
          <IsoJourneyIcon id={j.id} v={j.v} color={j.color} time={now} size={desk ? 88 : 66} />
          <span className={`font-semibold leading-tight ${desk ? 'text-[14px]' : 'text-[12.5px]'}`}>{j.title}</span>
          <span className={`text-muted ${desk ? 'text-[12px]' : 'text-[11px]'}`}>{j.label}</span>
          <span className={`mt-0.5 block h-1 overflow-hidden rounded-full bg-night/10 ${desk ? 'w-16' : 'w-11'}`} aria-hidden>
            <span className="block h-full rounded-full" style={{ width: `${j.v > 0 ? Math.max(12, Math.round(j.v * 100)) : 0}%`, background: j.color }} />
          </span>
        </button>
      ))}
    </div>
  )

  const learnCard = (
    <Card title="تعلّم اليوم" icon="sparkle" action={<Link onClick={() => go('guided')}>رحلتي الموجّهة</Link>}>
      {!g.profile.onboarded && (
        <button type="button" onClick={() => go('welcome')} className="press mb-3 flex w-full items-center gap-3 rounded-[16px] bg-gold-soft/50 p-3 text-start" data-onboarding-nudge>
          <Illustration id="welcome" size={36} />
          <span className="flex-1 text-[12.5px]"><b className="block text-[13px]">إعداد سريع (اختياري)</b>دقيقة واحدة لتناسبك الجلسات · يمكنك تخطّيه</span>
        </button>
      )}
      <div className="grid grid-cols-2 gap-2">
        {(['minute', 'five', 'quick-review', 'tadabbur-moment'] as const).map((k) => (
          <button key={k} type="button" onClick={() => setStartMsg(startGuided(k))} className="press flex items-center gap-2.5 rounded-[16px] bg-night/[.03] p-2.5 text-start hover:bg-night/[.06]" data-home-preset={k}>
            <Illustration id={k === 'minute' ? 'minute' : k === 'five' ? 'free' : k === 'quick-review' ? 'retention' : 'tadabbur'} size={34} />
            <span className="min-w-0"><span className="block text-[12.5px] font-semibold">{PRESET_AR[k].ar}</span><span className="block truncate text-[11px] text-muted">{PRESET_AR[k].sub}</span></span>
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1.5 text-[12px]">
        <button type="button" onClick={() => go('guided')} className="press h-10 rounded-full bg-night font-semibold text-parchment">موجّهة</button>
        <button type="button" onClick={() => go('ayah')} className="press h-10 rounded-full ring-1 ring-line">الحفظ الحر</button>
        <button type="button" onClick={() => go('revision')} className="press h-10 rounded-full ring-1 ring-line">تثبيت المحفوظ</button>
      </div>
      <p className="mt-3 text-[11.5px] text-muted">{g.weak.filter((w) => !w.reviewed).length ? `${toAr(g.weak.filter((w) => !w.reviewed).length)} مواضع تنتظر المراجعة · ` : ''}الوقت المتاح: {g.profile.minutes ? `${toAr(g.profile.minutes)} د` : 'غير محدّد'}</p>
    </Card>
  )

  const quranCard = (
    <Card title="رحلة القرآن" icon="book" action={<span className="flex gap-3"><Link onClick={() => go('plans')}>خططي</Link><Link onClick={() => go('week')}>خطة الأسبوع</Link></span>}>
      <ul className="space-y-3" data-home-tasks>
        {st.plans.length === 0 && <li className="text-[13px] text-muted">لا توجد خطط بعد. <button type="button" onClick={() => go('plans', 'new')} className="font-semibold text-gold underline">أنشئ خطتك الأولى</button></li>}
        {st.plans.length > 0 && tasks.length === 0 && <li className="text-[13px] text-muted">اليوم يوم راحة في خططك.</li>}
        {tasks.map((t) => {
          const done = t.state === 'done'
          const ph = taskProgress(st, t)
          return (
            <li key={t.id} className="flex items-center gap-3">
              <span className={`flex h-9 w-9 items-center justify-center rounded-full ${done ? 'bg-leaf/12 text-leaf' : 'bg-gold-soft text-gold'}`}><Icon name={done ? 'check' : t.activity === 'hifz' ? 'sprout' : t.activity === 'revision' ? 'repeat' : 'book'} size={16} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-medium">{ACTIVITY_AR[t.activity]} · <span className="text-muted">{t.plan.name}</span></p>
                <p className="text-[12px] text-muted">{t.from != null ? `${rangeAr(t.unit, t.from, t.to!)} · ${toAr(t.to! - t.from + 1)} ${unitAr(t.unit, t.to! - t.from + 1)}` : ''} · {PHASE_AR[ph.phase]}{ph.phase === 'progress' && ph.total > 1 ? ` ${toAr(ph.done)}/${toAr(ph.total)}` : ''}</p>
              </div>
              {t.state === 'open' && <button type="button" onClick={() => start(t)} className="press h-8 rounded-full bg-night px-3 text-[12px] font-semibold text-parchment">{ph.phase === 'progress' ? 'تابع' : 'ابدأ'}</button>}
            </li>
          )
        })}
      </ul>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => go('ayah')} className="press flex h-11 items-center justify-center gap-1.5 rounded-full bg-night text-[13px] font-semibold text-parchment"><Icon name="sprout" size={16} />تابع الحفظ</button>
        <button type="button" onClick={continueReading} className="press flex h-11 items-center justify-center gap-1.5 rounded-full bg-gold-soft text-[13px] font-semibold"><Icon name="book" size={16} />تابع القراءة في المصحف</button>
      </div>
      <p className="mt-3 text-[11.5px] text-muted">{pd.lastReading ? `آخر قراءة مسجّلة: ${rangeAr(pd.lastReading.unit, pd.lastReading.from, pd.lastReading.to)} · ${fmtDate(pd.lastReading.at.slice(0, 10))}${pd.lastReading.source === 'demo' ? ' (تجريبي)' : ''}` : 'لا قراءة مسجّلة بعد.'}</p>
    </Card>
  )

  const azkarCard = (
    <Card title="أذكار اليوم" icon={now === 'morning' ? 'sun' : 'moon'} action={<Link onClick={() => go('azkar')}>أذكاري</Link>}>
      <button type="button" onClick={() => go('azkar-list', now)} className="press flex w-full items-center gap-3 rounded-[18px] bg-gold-soft/50 p-3.5 text-start" data-home-azkar>
        <Ring v={azNow.total ? azNow.done / azNow.total : 0} color="var(--color-gold)" size={48}><span className="text-[11px] font-bold" data-home-azkar-count>{toAr(azNow.done)}/{toAr(azNow.total)}</span></Ring>
        <span className="flex-1"><span className="block text-[14px] font-semibold">{azkarTitle(now)}</span><span className="block text-[12px] text-muted">بحسب وقتك الآن · {azNow.done === azNow.total && azNow.total ? 'مكتملة' : azNow.done ? 'تابع' : 'ابدأ'}</span></span>
        <Icon name="chevron" size={16} className="rotate-180 text-muted" />
      </button>
      <button type="button" onClick={() => go('azkar-list', now === 'morning' ? 'evening' : 'morning')} className="press mt-2 flex w-full items-center justify-between rounded-[16px] px-3.5 py-2.5 text-[13px] text-muted hover:bg-night/[.03]">
        {azkarTitle(now === 'morning' ? 'evening' : 'morning')}<span className="tabular-nums">{toAr(azOther.done)}/{toAr(azOther.total)}</span>
      </button>
      <p className="mt-2 px-1 text-[11.5px] text-muted">اليوم: {toAr(azSum.completed)} ذكرًا مكتملًا · {toAr(azSum.reps)} تكرارًا</p>
    </Card>
  )

  const reflectCard = (
    <Card title="آية للتدبّر" icon="sparkle">
      <div className="mf-paper rounded-[18px] p-4">
        {aod.t ? <p className={`mf-text ${aod.t.hafs ? '' : 'tanzil'} line-clamp-4`} style={{ fontSize: 20, lineHeight: 2.05, textAlignLast: 'center' }}>{aod.t.text} <span className="mf-num">{toAr(aod.a)}</span></p> : <div className="h-16 animate-pulse rounded-xl bg-night/5" />}
        <p className="mt-1 text-center text-[11.5px] text-[var(--mf-ink-soft)]">سورة {surah(aod.s).ar} · {toAr(aod.a)}</p>
      </div>
      <button type="button" onClick={() => go('ayah')} className="press mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-night/[.05] text-[13px] font-semibold"><Icon name="note" size={16} />اكتب تأمّلك</button>
    </Card>
  )

  const earned = Object.values(st.achievements).sort((x, y) => y.at.localeCompare(x.at)).slice(0, 3)
  const recent = (
    <Card title="إنجازات قريبة" icon="star" action={<Link onClick={() => go('rewards')}>كل الإنجازات</Link>}>
      {earned.length === 0 ? <p className="text-[13px] text-muted">لا إنجازات بعد. تُمنح حين تُتمّ حفظًا مؤكّدًا أو مراجعة أو خطة.</p> : (
        <ul className="space-y-2.5" data-home-recent>
          {earned.map((e) => {
            const def = ACHIEVEMENTS.find((a) => a.id === e.id)
            return (
              <li key={e.id}>
                <button type="button" onClick={() => go(e.id.startsWith('juz-') ? 'map' : 'rewards')} className="press flex w-full items-center gap-3 rounded-[16px] p-2 text-start hover:bg-night/[.03]">
                  <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-gold-soft text-gold"><Icon name={def?.icon ?? 'star'} size={18} /></span>
                  <span className="flex-1"><span className="block text-[13.5px] font-medium">{def?.ar ?? e.id}</span><span className="block text-[11.5px] text-muted">{fmtDate(e.at.slice(0, 10))}{e.demo ? ' · تجريبي' : ''}</span></span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <p className="mt-3 text-[11.5px] text-muted">{toAr(pd.memCount)} آية محفوظة بتأكيد · {toAr(pd.juz.filter((j) => j.status === 'done').length)} أجزاء مكتملة</p>
    </Card>
  )

  const recovery = production && (migration === null || migration.legacy || migration.retainedInPreview.length > 0) && (
    <button type="button" onClick={() => go('settings')} className="press mt-4 min-h-11 rounded-full bg-card px-4 text-[13px] font-semibold ring-1 ring-line">
      الوصول إلى البيانات السابقة
    </button>
  )

  if (production) {
    const work = dailyWork(st, revisionLedger)
    const weak = new Set([...work.weakAyahs, ...g.weak.filter((row) => !row.reviewed).map((row) => gIndex(row.s, row.a))])
    const plan = (work.revision ?? work.hifz)?.plan ?? st.plans.find((p) => p.status === 'active' && !p.demo)
    const recommended = open ? 'تابع جلسة ' + surah(open.passage.s).ar
      : work.due.length || work.revision ? 'ابدأ بمراجعة ما سبق حفظه'
      : work.hifz ? 'ابدأ مهمة الحفظ في خطتك' : 'ابدأ جلسة حفظ موجّهة'
    const links = [
      { label: 'المصحف', art: 'mushaf', action: continueReading },
      { label: 'الحفظ', art: 'guided', action: () => go('guided') },
      { label: 'التسميع', art: 'recite', action: () => go('recite') },
      { label: 'التثبيت', art: 'retention', action: () => go('revision') },
      { label: 'خطط الحفظ', art: 'plans', action: () => go('plans') },
      { label: 'رحلة الحفظ', art: 'map', action: () => go('map') },
    ] as const
    return <Chrome>
      <div className="mx-auto max-w-[1020px] space-y-4 px-3 py-5 sm:px-6 lg:py-8" data-premium-home>
        <header className="qj-release-hero rounded-[28px] p-5 sm:p-7">
          <p className="text-xs text-amber-100">{hijri}</p>
          <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:gap-5">
            <div>
              <h1 className="font-arabic-display text-[1.55rem] font-bold sm:text-4xl">رحلتك اليوم</h1>
              <p className="mt-1 text-xs text-amber-100 sm:text-sm">احفظ بفهم، وثبّت بذكاء</p>
              <p data-daily-recommendation className="mt-3 text-sm font-semibold">{recommended}</p>
            </div>
            <IsoQuranBook progress={qTotal ? qDone / qTotal : 0} state={bookState} onOpen={continueReading} label={bookLabel} className="w-[86px] shrink-0 min-[360px]:w-[108px] sm:w-[170px]" />
          </div>
          <button type="button" onClick={daily} className="press mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#f6dc9d] px-5 text-sm font-bold text-[#152139]" data-start-today>
            <Icon name="play" size={16} fill />{open ? 'تابع ورد اليوم' : 'ابدأ ورد اليوم'}
          </button>
          {startMsg && <p role="alert" className="mt-3 text-sm text-amber-100">{startMsg}</p>}
        </header>
        <section className="rounded-3xl bg-card p-4 ring-1 ring-line sm:p-5" aria-label="مهام اليوم">
          <dl className="grid grid-cols-3 gap-2 text-sm" data-daily-work>
            {[['آيات حفظ مخطّطة', work.newAyahs], ['مراجعات مستحقّة', work.due.length], ['مواضع تحتاج مراجعة', weak.size]].map(([label, count]) =>
              <div key={label} className="rounded-2xl bg-night/[.05] p-2 sm:p-3"><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 text-lg font-bold tabular-nums">{toAr(Number(count))}</dd></div>)}
          </dl>
          {plan && <button className="press mt-2 min-h-11 text-start text-sm font-semibold" type="button" onClick={() => go('plans')}>الخطة النشطة · {plan.name}</button>}
        </section>
        <section className="grid grid-cols-2 gap-2 min-[630px]:grid-cols-3" aria-label="أدوات الحفظ">
          {links.map(({ label, art, action }) => <button key={label} type="button" onClick={action} className="press flex min-h-16 items-center gap-2 rounded-2xl bg-card px-2.5 py-2 text-start text-sm font-semibold ring-1 ring-line sm:gap-3 sm:px-4">
            <Illustration id={art} size={37} />{label}
          </button>)}
        </section>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {!g.profile.onboarded && <button type="button" onClick={() => go('welcome')} className="press min-h-11 font-semibold">خصّص رحلتك</button>}
          {([{ label: 'أذكاري', screen: 'azkar', art: 'azkar' }, { label: 'عالم الأطفال', screen: 'kids', art: 'kids' }, { label: 'الإنجازات', screen: 'rewards', art: 'achievements' }] as const).map(({ label, screen, art }) =>
            <button key={screen} type="button" onClick={() => go(screen)} className="press inline-flex min-h-11 items-center gap-1.5 font-semibold"><Illustration id={art} size={24} />{label}</button>)}
        </div>
        <DataBar compact />
        {recovery}
      </div>
    </Chrome>
  }

  if (desk)
    return (
      <Chrome>
        <div className="mx-auto max-w-[1000px] px-8 py-8">
          {hero}
          {recovery}
          {trio}
          <div className="mt-8 grid grid-cols-3 gap-5">
            <div className="col-span-2 space-y-5">{learnCard}{quranCard}{reflectCard}</div>
            <div className="space-y-5">{azkarCard}{recent}</div>
          </div>
        </div>
      </Chrome>
    )
  return (
    <Chrome bare>
      {hero}
      {recovery && <div className="px-5">{recovery}</div>}
      {trio}
      <div className="space-y-4 px-5 pt-5">{learnCard}{quranCard}{azkarCard}{reflectCard}{recent}</div>
    </Chrome>
  )
}

function Card({ title, icon, action, children }: { title: string; icon: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[26px] bg-card p-5 ring-1 ring-line">
      <div className="mb-4 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gold-soft text-gold"><Icon name={icon} size={16} /></span>
        <h2 className="flex-1 text-[15px] font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

function Link({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick} className="text-[12.5px] font-medium text-gold hover:underline">{children}</button>
}
