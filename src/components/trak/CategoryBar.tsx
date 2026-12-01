import { BANDS } from '@/lib/types'
import { scoreColor, scoreToBand } from '@/lib/rating-engine'

interface CategoryBarProps {
  label: string
  /** TRAK-501: none yet draws the empty bar, with no band word. */
  score?: number
}

export function CategoryBar({ label, score }: CategoryBarProps) {
  const config = score == null ? null : BANDS.find(b => b.word.toLowerCase() === scoreToBand(score))!

  return (
    <div className="space-y-1">
      <div className="flex justify-between items-center min-h-4">
        {/* The design standard's caption role (14 px medium ink-3): the 9 px tracked capitals were below readable size. */}
        <span className="text-sm font-medium text-ink-3">
          {label}
        </span>
        {/* TRAK-557: the word in Trak's ink; the bar carries the colour. */}
        {config && <span className="text-sm text-ink">
          {config.word}
        </span>}
      </div>
      <div className="h-1.5 rounded-full bg-raised overflow-hidden">
        {config && score != null && <div
          className="h-full rounded-full"
          style={{ width: `${(score / 10) * 100}%`, backgroundColor: scoreColor(score) }}
        />}
      </div>
    </div>
  )
}
