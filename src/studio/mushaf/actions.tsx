// Ayah actions for the Mushaf preview. Every action here does something real
// with an existing, safe implementation; nothing is simulated:
//   play     → EveryAyah recitation audio (lib/quran.ayahAudioUrl, default reciter)
//   tafsir   → Quran Foundation API, shown verbatim with book and author (lib/tafsir)
//   copy     → exact ayah text + reference to the clipboard
//   share    → system share sheet when available, otherwise copy
//   bookmark → preview-only marker (never written to the app store)
//   hifz     → opens the host's memorization-scope selector for this exact ayah
//   mic      → hands the ayah to the recitation screen when a host provides it
import { useEffect, useRef, useState } from 'react'
import { I } from '../kit'
import { RECITERS, TOTAL_AYAT, ayahAudioUrl, fromGIndex, gIndex, surah, toAr } from '../../lib/quran'
import { TAFSIRS, TAFSIR_SOURCE, loadTafsir, tafsirBook, type TafsirText } from '../../lib/tafsir'
import type { PageData } from './page'

export type ActId = 'play' | 'tafsir' | 'bookmark' | 'hifz' | 'mic' | 'copy' | 'share' | 'repeat' | 'review' | 'last' | 'note' | 'meaning'
export const ACTS: { id: ActId; n: string; l: string }[] = [
  { id: 'play', n: 'play', l: 'استماع' },
  { id: 'tafsir', n: 'tafsir', l: 'التفسير' },
  { id: 'bookmark', n: 'bookmark', l: 'علامة' },
  { id: 'hifz', n: 'sprout', l: 'حفظ' },
  { id: 'mic', n: 'mic', l: 'تسميع' },
  { id: 'copy', n: 'copy', l: 'نسخ' },
  { id: 'share', n: 'share', l: 'مشاركة' },
]

type AyahAction = { id: ActId; n: string; l: string }
export type AyahExtras = {
  review: (s: number, a: number) => string | null
  last: (s: number, a: number) => void
  readNote: (s: number, a: number) => string
  writeNote: (s: number, a: number, text: string) => void
}
export const PRIMARY_ACTIONS = ACTS.filter((act) => ['hifz', 'mic', 'play', 'tafsir'].includes(act.id))
export const SECONDARY_ACTIONS: AyahAction[] = [
  { id: 'repeat', n: 'repeat', l: 'كرّر الاستماع ٣ مرات' },
  { id: 'review', n: 'repeat', l: 'مراجعة' },
  { id: 'last', n: 'bookmark', l: 'آخر موضع قراءة' },
  { id: 'note', n: 'note', l: 'ملاحظة شخصية' },
  { id: 'meaning', n: 'book', l: 'معنى الكلمات' },
  ...ACTS.filter((act) => ['bookmark', 'copy', 'share'].includes(act.id)),
]
export function MoreAyahActions({ onAct, label }: { onAct: (act: ActId) => void; label?: (act: ActId) => string }) {
  return <details className="mt-2">
    <summary className="mp-press cursor-pointer rounded-xl px-3 py-2.5 text-sm font-semibold">المزيد من الخيارات</summary>
    <div className="grid grid-cols-2 gap-1">
      {SECONDARY_ACTIONS.map((act) => <button key={act.id} type="button" className="mp-press min-h-11 rounded-xl bg-(--ui-ink)/[.05] px-2 text-sm" onClick={() => onAct(act.id)}>{label?.(act.id) ?? act.l}</button>)}
    </div>
  </details>
}

export const ayahText = (d: PageData | null, s: number, a: number) => d?.blocks.find((b) => b.s === s)?.ayat.find((x) => x.a === a)?.t ?? ''
const ref = (s: number, a: number) => `سورة ${surah(s).ar} · الآية ${toAr(a)}`

export type AyahBookmarks = { marks: Record<string, true>; toggle: (a: number, s?: number) => void }

export function useAyahActions(onRecite?: (s: number, a: number) => void, onMemorize?: (s: number, a: number) => void, bookmarks?: AyahBookmarks, extras?: AyahExtras) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  const [loadingAudio, setLoadingAudio] = useState(false)
  const [bookmark, setBookmark] = useState<string | null>(null)
  const [tafsir, setTafsir] = useState<{ s: number; a: number; noteOnly?: boolean } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => () => audio.current?.pause(), [])

  const copy = (text: string) =>
    navigator.clipboard?.writeText(text).then(
      () => setToast('نُسخت الآية مع مرجعها'),
      () => setToast('تعذّر النسخ في هذا المتصفح'),
    ) ?? setToast('تعذّر النسخ في هذا المتصفح')

  const isMarked = (k: string) => bookmarks ? !!bookmarks.marks[k] : bookmark === k
  const run = (act: ActId, s: number, a: number, text: string) => {
    const k = `${s}:${a}`
    const full = `${text} ﴿${ref(s, a)}﴾`
    if (act === 'play' || act === 'repeat') {
      if (playing === k) return audio.current?.pause(), setPlaying(null)
      if (audio.current) { audio.current.onended = null; audio.current.pause() }
      const el = new Audio(ayahAudioUrl(RECITERS[0].id, s, a))
      audio.current = el
      let remaining = act === 'repeat' ? 2 : 0
      el.onended = () => {
        if (audio.current !== el) return
        if (remaining-- > 0) { void el.play().catch(() => setPlaying(null)); return }
        setPlaying(null)
      }
      setLoadingAudio(true)
      el.play().then(
        () => (setPlaying(k), setLoadingAudio(false)),
        () => (setLoadingAudio(false), setToast('تعذّر تشغيل التلاوة (تحقّق من الاتصال)')),
      )
    } else if (act === 'tafsir' || act === 'note') setTafsir({ s, a, noteOnly: act === 'note' })
    else if (act === 'review' && extras) {
      const error = extras.review(s, a)
      if (error) setToast(error)
    } else if (act === 'last' && extras) {
      extras.last(s, a)
      setToast('حُفظ موضع القراءة')
    } else if (act === 'meaning') setToast('معاني الكلمات المنفردة غير متاحة. يمكنك فتح التفسير.')
    else if (act === 'bookmark') {
      if (bookmarks) bookmarks.toggle(a, s)
      else setBookmark(isMarked(k) ? null : k)
      setToast(isMarked(k) ? 'أُزيلت العلامة' : 'وُضعت علامة')
    } else if (act === 'hifz') {
      if (onMemorize) onMemorize(s, a)
      else setToast('ابدأ الحفظ من شاشة رحلة الحفظ')
    } else if (act === 'mic') {
      if (onRecite) onRecite(s, a)
      else setToast('التسميع متاح من شاشة «تصحيح التلاوة والتجويد»')
    } else if (act === 'copy') void copy(full)
    else if (act === 'share') {
      if (navigator.share) navigator.share({ text: full }).catch(() => {})
      else void copy(full)
    }
  }
  const label = (act: ActId, s: number, a: number) => (act === 'play' && playing === `${s}:${a}` ? 'إيقاف' : act === 'play' && loadingAudio ? 'يحمّل…' : act === 'bookmark' && isMarked(`${s}:${a}`) ? 'إزالة' : ACTS.find((x) => x.id === act)?.l ?? SECONDARY_ACTIONS.find((x) => x.id === act)?.l ?? '')
  return { run, label, playing, bookmark, bookmarks: bookmarks?.marks, tafsir, closeTafsir: () => setTafsir(null), toast }
}

/** Verbatim Tafsir (Al-Muyassar) with book, author and source; loading and error states are explicit. */
export function TafsirPanel({ s, a, onClose, extras, noteOnly = false }: { s: number; a: number; onClose: () => void; extras?: AyahExtras; noteOnly?: boolean }) {
  const [offset, setOffset] = useState(0)
  const [bookId, setBookId] = useState(16)
  const [size, setSize] = useState(16)
  const base = gIndex(s, a)
  const position = Math.max(1, Math.min(TOTAL_AYAT, base + offset))
  const [rs, ra] = fromGIndex(position)
  const [t, setT] = useState<{ d: TafsirText | null; err: boolean; n: number }>({ d: null, err: false, n: 0 })
  const book = tafsirBook(bookId)
  useEffect(() => {
    let live = true
    setT((x) => ({ ...x, d: null, err: false }))
    if (noteOnly) return
    loadTafsir(book.id, rs, ra).then(
      (d) => live && setT((x) => ({ ...x, d })),
      () => live && setT((x) => ({ ...x, err: true })),
    )
    return () => {
      live = false
    }
  }, [rs, ra, book.id, t.n, noteOnly])
  return (
    <div>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <p className="text-[15px] font-semibold">{noteOnly ? 'ملاحظة شخصية' : book.ar} · {ref(rs, ra)}</p>
          {!noteOnly && <p className="text-[11.5px] text-(--ui-muted)">{book.author}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="إغلاق التفسير" className="mp-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-(--ui-ink)/[.06] text-(--ui-muted)"><I n="x" s={15} /></button>
      </div>
      {!noteOnly && <>
      {extras && <div className="mb-3 flex flex-wrap gap-2 text-xs">
        <select aria-label="مصدر التفسير" className="min-h-11 min-w-0 max-w-full rounded-lg bg-(--ui-card) px-2 ring-1 ring-(--ui-ink)/20" value={book.id} onChange={(e) => setBookId(Number(e.target.value))}>
          {TAFSIRS.map((row) => <option key={row.id} value={row.id}>{row.ar} · {row.kind}</option>)}
        </select>
        <button type="button" className="min-h-11 px-2" disabled={position <= 1} onClick={() => setOffset((n) => n - 1)}>الآية السابقة</button>
        <button type="button" className="min-h-11 px-2" disabled={position >= TOTAL_AYAT} onClick={() => setOffset((n) => n + 1)}>الآية التالية</button>
        <label className="flex min-h-11 items-center gap-2">حجم التفسير <input type="range" min={14} max={24} value={size} onChange={(e) => setSize(Number(e.target.value))} /></label>
        <a className="inline-flex min-h-11 items-center px-2 underline" href={ayahAudioUrl(RECITERS[0].id, rs, ra)} target="_blank" rel="noreferrer">التلاوة المرجعية</a>
      </div>}
      <div className="mp-scroll max-h-[220px] overflow-y-auto rounded-[16px] bg-(--ui-ink)/[.04] p-4 leading-[1.9]" style={{ fontSize: size }}>
        {t.err ? (
          <div className="text-center">
            <p>تعذّر تحميل التفسير الآن.</p>
            <button type="button" onClick={() => setT((x) => ({ ...x, n: x.n + 1 }))} className="mp-press mt-3 h-9 rounded-full bg-(--ui-ink) px-4 text-[12.5px] font-semibold text-(--ui-bg)">أعد المحاولة</button>
          </div>
        ) : !t.d ? (
          <div className="space-y-2" aria-label="جارٍ تحميل التفسير">{[90, 80, 86].map((w) => <div key={w} className="h-3 animate-pulse rounded-full bg-(--ui-ink)/10" style={{ width: `${w}%` }} />)}</div>
        ) : (
          t.d.paragraphs.map((p, i) => <p key={i} className="mb-2 last:mb-0">{p.map((x, k) => <span key={k} className={x.quote ? 'mp-text text-[1.05em]' : ''}>{x.t}</span>)}</p>)
        )}
      </div>
      <p className="mt-2 text-[11px] text-(--ui-muted)">النص كما ورد في المصدر · <a href={TAFSIR_SOURCE.url} className="underline">{TAFSIR_SOURCE.name}</a></p>
      </>}
      {extras && <label key={position} className="mt-3 grid gap-1 text-sm font-semibold">تأمّلي الشخصي
        <textarea className="min-h-20 rounded-xl bg-(--ui-ink)/[.05] p-2 text-sm font-normal" defaultValue={extras.readNote(rs, ra)}
          onBlur={(e) => { if (e.currentTarget.value !== extras.readNote(rs, ra)) extras.writeNote(rs, ra, e.currentTarget.value) }} />
      </label>}
    </div>
  )
}

export function ActionToast({ msg }: { msg: string | null }) {
  if (!msg) return null
  return <div role="status" className="mp-glass pointer-events-none absolute bottom-28 left-1/2 z-50 -translate-x-1/2 w-max max-w-[calc(100%-2rem)] rounded-2xl px-4 py-2 text-center text-[12.5px] text-(--ui-ink)">{msg}</div>
}
