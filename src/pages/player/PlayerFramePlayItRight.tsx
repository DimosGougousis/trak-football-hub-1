import { Navigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { MobileShell } from '@/components/trak'
import { SectionLabel } from '@/components/trak/standard/SectionLabel'
import { DevelopmentTabs } from '@/components/player/DevelopmentTabs'
import { useFeatureState } from '@/components/trak/parked'
import { PARTS } from '@/lib/library/play-it-right'
import { partCalls, partOfWeek, planWeek, weekCalls } from '@/lib/play-it-right-player'
import { useTranslation } from '@/lib/i18n'

/* TRAK-776 (Stats and Development 3/6, index TRAK-773; mockup Dsj7R9UmG1NQJPHjk77jdN): Development › Play It Right, the
   player's own practice, any time. This week's part of the code in kit lettering with the code's line for it; a bar per
   moment of the week and "N of M moments this week"; all six parts with "This week" on this week's; the line on who to
   talk to. The moments themselves open in TRAK-777; progress is kept in TRAK-778. Private to the player: nothing here
   reaches a coach (Kostas, 5 Dec). The content is the academy's code in English (as the coach's Play It Right). Only
   with the player look on; without it, Development. */

const card = 'rounded-2xl border border-line bg-surface'

/** This week: the part, its line, the week's bars and count. */
function ThisWeek({ week, done }: { week: number; done: number }) {
  const { t } = useTranslation()
  const part = partOfWeek(week)
  const total = weekCalls(week).length
  return <section aria-labelledby="pir-week" className={`${card} grid gap-4 p-5 laptop:p-6`}>
    <p className="m-0 text-sm text-ink-3">{t('playItRight:thisWeekPart', { n: part.n })}</p>
    <h2 id="pir-week" className="m-0 font-kit text-[44px] leading-none text-ink">{part.name}</h2>
    <p className="m-0 text-[15px] text-ink-2">{part.line}</p>
    <div className="grid gap-2">
      <div aria-hidden="true" className="grid gap-1" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}>
        {Array.from({ length: total }, (_, i) => <span key={i} data-done={i < done ? '' : undefined}
          className={`h-1.5 rounded-full ${i < done ? 'bg-success' : 'bg-line'}`} />)}
      </div>
      <p className="m-0 text-sm text-ink-3">{t('playItRight:weekCount', { done: Math.min(done, total), total })}</p>
    </div>
    <p className="m-0 text-sm text-ink-3">{t('playItRight:howLong')}</p>
  </section>
}

/** All six parts, any time: the part's number, name, and "This week" or how many moments it has. */
function AllParts({ week }: { week: number }) {
  const { t } = useTranslation()
  const now = partOfWeek(week)
  return <section aria-labelledby="pir-parts" className="grid gap-3">
    <SectionLabel id="pir-parts">{t('playItRight:allParts')}</SectionLabel>
    <ul className={`m-0 list-none divide-y divide-line overflow-hidden p-0 ${card}`}>
      {PARTS.map(p => <li key={p.id} className="flex items-center gap-3 px-5 py-3.5 laptop:px-6">
        <span aria-hidden="true" className="grid size-8 flex-none place-items-center rounded-full bg-raised text-sm font-medium text-ink-2">{p.n}</span>
        <span className="grid min-w-0 flex-1">
          <span className="text-[15px] font-medium text-ink">{p.name}</span>
          <span className="text-sm text-ink-3">{p.id === now.id ? t('playItRight:thisWeek') : t('playItRight:moments', { count: partCalls(p).length })}</span>
        </span>
      </li>)}
    </ul>
  </section>
}

export default function PlayerFramePlayItRight() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const look = useFeatureState('player_look')
  if (!user || !look.known) return null
  if (!look.on) return <Navigate to="/player/development" replace />
  const week = planWeek(user.created_at ? new Date(user.created_at) : null)

  return <MobileShell>
    <div className="arc grid gap-6 pb-4 laptop:gap-8">
      <DevelopmentTabs active="play-it-right" look />
      <ThisWeek week={week} done={0} />
      <AllParts week={week} />
      <p className="m-0 text-sm text-ink-3">{t('playItRight:talk')}</p>
    </div>
  </MobileShell>
}
