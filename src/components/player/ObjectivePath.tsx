import { progressLabel, PROGRESS_OPTIONS, type Progress } from '@/lib/objective-progress'
import { useTranslation } from '@/lib/i18n'

/* TRAK-725 (player look): an objective as a four-step path. Not yet fills one step in the quiet colour, Some progress
   two in amber, On track three and Met four in green. The step's word sits under it, with the step it moved from since
   the evaluation before. Tokens only, so it follows the look. */
const TONE: Record<Progress, string> = { not_yet: 'bg-ink-2', some_progress: 'bg-attention', on_track: 'bg-success', met: 'bg-success' }

export function ObjectivePath({ label, now, before = null }: { label: string; now: Progress; before?: Progress | null }) {
  const { t } = useTranslation()
  const step = PROGRESS_OPTIONS.findIndex(o => o.value === now) + 1
  const total = PROGRESS_OPTIONS.length
  return (
    <div role="img" aria-label={`${label}: ${progressLabel(now)}, ${t('common:stepOf', { n: step, total })}`}>
      <div aria-hidden="true" className="grid grid-cols-4 gap-1">
        {PROGRESS_OPTIONS.map((o, i) => <div key={o.value} data-filled={i < step ? '' : undefined} className={`h-1.5 rounded-full ${i < step ? TONE[now] : 'bg-line'}`} />)}
      </div>
      <p aria-hidden="true" className="mt-1.5 text-sm">
        <span className="font-medium text-ink">{progressLabel(now)}</span>
        {before && before !== now && <span className="text-ink-2"> {t('common:fromStep', { step: progressLabel(before) })}</span>}
      </p>
    </div>
  )
}
