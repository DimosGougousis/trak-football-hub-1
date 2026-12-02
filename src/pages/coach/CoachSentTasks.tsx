import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { NavBar, WIDE_COLUMN } from '@/components/trak'
import { LoadError } from '@/components/trak/LoadError'
import { LoadingSkeleton } from '@/components/trak/LoadingSkeleton'
import { SquadBadge } from '@/components/coach/pitch-ready'
import { PageTop } from '@/components/coach/PageTop'
import { WhoAnswered } from '@/components/coach/WhoAnswered'
import { useCreateSaved } from '@/components/coach/coach-frame-context'
import { useCoachSquad } from '@/lib/coach-squad'
import { squadName } from '@/lib/coach-week'
import { sentLine, useSentTasks, type SentTask } from '@/lib/task-answers'
import { useTranslation } from '@/lib/i18n'

/* TRAK-670 board 3 (Tarek's mockup, 1 Dec; Kostas, 2 Dec): Sent tasks, its own row in the coach's menu. Every task
   the coach sent from "+", newest first, past ones included, each with who answered (WhoAnswered). It shows the squad
   picked in the menu, as every coach page does (TRAK-305), rather than squad buttons of its own. Sending stays in "+";
   a task sent from there while this page is open joins the list. Behind the academy's tasks switch (App.tsx). */

export default function CoachSentTasks() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()
  const coachSquad = useCoachSquad(user?.id)
  const sent = useSentTasks(user?.id)
  useCreateSaved(() => void sent.refetch())
  const [now] = useState(() => Date.now())
  const title = t('coachTasks:sentTasks')
  const shown = sent.data?.filter(task => coachSquad.inSquad(task.squad))

  let list
  if (sent.isError) list = <LoadError what={t('coachTasks:yourSentTasks')} onRetry={() => void sent.refetch()} retrying={sent.isFetching} />
  else if (!shown) list = <LoadingSkeleton label={t('coachTasks:loadingSent')} lines={2} rows={2} />
  else if (!shown.length) list = <p className="text-sm text-ink-2">{t('coachTasks:noneSent')}</p>
  else list = shown.map(task => <SentCard key={task.task_id} task={task} showSquad={coachSquad.everySquad} now={now} />)

  return (
    <div className="min-h-screen bg-ground pb-24">
      <div className={WIDE_COLUMN}>
        {/* A menu page, as Matches and Training: no trail, and the squad in view beside the title. */}
        <PageTop title={title} pill={<SquadBadge>{coachSquad.everySquad ? t('coachHome:allSquads') : squadName(coachSquad.squad)}</SquadBadge>} />
        <div className="grid gap-3">{list}</div>
      </div>
      <NavBar role="coach" activeTab={location.pathname} onNavigate={navigate} />
    </div>
  )
}

function SentCard({ task, showSquad, now }: { task: SentTask; showSquad: boolean; now: number }) {
  return (
    <article className="grid gap-3 rounded-2xl border border-line bg-surface px-5 pt-5 pb-3 laptop:px-6 laptop:pt-6 laptop:pb-4">
      <p className="text-sm text-ink-3">{sentLine(task, showSquad, now)}</p>
      <p className="whitespace-pre-wrap break-words text-base text-ink">{task.title}</p>
      <WhoAnswered about={task.task_id} name={task.title} />
    </article>
  )
}
