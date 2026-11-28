import { ASSESS_AR, type RecallOutcome } from './contracts'
export function RecallAssessment({ value, onPick }: { value: RecallOutcome | null; onPick: (r: RecallOutcome) => void }) {
  return (
    <div className="mt-4">
      <p className="mb-2 text-[12.5px] text-muted">كيف كان استرجاعك؟ تقييمك وحده يحدّد ما يُسجَّل؛ لا يُحتسب حفظًا بعد.</p>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="تقييم الاسترجاع">
        {(Object.keys(ASSESS_AR) as RecallOutcome[]).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onPick(k)} className={`press rounded-2xl py-2.5 text-[12.5px] font-semibold ${k === 'independent' ? 'bg-leaf/12 text-leaf' : k === 'unable' ? 'bg-night/[.06]' : 'bg-gold-soft/70'} ${value === k ? 'ring-2 ring-night/40' : ''}`} data-assess={k}>{ASSESS_AR[k]}</button>
        ))}
      </div>
    </div>
  )
}

/** Several ayat from memory (cumulative group or full passage): each ayah hidden, revealable and retryable. */
