import { toast } from 'sonner'
import { Badge } from '@/components/arc/badge/badge'
import { LoadError } from '@/components/trak/LoadError'
import { useTranslation } from '@/lib/i18n'
import { ANSWER, useAnswerTask, useMyTasks } from '@/lib/tasks'
import { ConfirmButton } from '@/components/trak/ConfirmButton'
import { planTask, usePlayerPlan, workingOn } from '@/lib/player-plans'
import { DrillCard } from '@/components/trak/DrillCard'
import type { PlayerEvent } from '@/lib/player-events'

/* TRAK-601 (coach–player P13, Makis's list of 23 Nov; Imad, 27 Nov: drills and set-up): a training's plan as its squad's
   players read it. One Got it for the whole plan, at the top: Updated and asked again after the coach saves a change,
   Undo until the training starts. "What we're working on" is the plan's parts. Each practice: its part and minutes, the
   drill, its picture when it's one of Trak's, the set-up and its details. Nothing for a training without a plan, or
   where the academy has tasks off. */

export function TrainingPlan({ event }: { event: PlayerEvent }) {
  const { t } = useTranslation()
  const plan = usePlayerPlan(event.kind === 'training' ? event.id : null)
  if (event.kind !== 'training') return null
  if (plan.isError) return <LoadError what="the training plan" onRetry={() => plan.refetch()} retrying={plan.isFetching} />
  if (!plan.data?.length) return null
  return <section aria-labelledby="training-plan" className="arc grid gap-4 rounded-2xl border border-line bg-surface p-5 laptop:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="training-plan" className="text-lg font-medium text-ink">{t('common:trainingPlan')}</h2>
      <GotIt eventId={event.id} />
    </div>
    <div className="grid gap-1">
      <h3 className="text-sm text-ink-3">{t('common:workingOn')}</h3>
      <p className="text-[15px] font-medium text-ink">{workingOn(plan.data)}</p>
    </div>
    {/* TRAK-672: each drill is DrillCard (src/components/trak/, Makis's contract). */}
    <ol className="grid gap-4">{plan.data.map(practice => <DrillCard key={practice.position} practice={practice} />)}</ol>
  </section>
}

/** The event sheet's line: what the training works on, when it has a plan. */
export function PlanInSheet({ event }: { event: PlayerEvent }) {
  const { t } = useTranslation()
  const plan = usePlayerPlan(event.kind === 'training' ? event.id : null)
  if (event.kind !== 'training' || !plan.data?.length) return null
  return <div className="grid gap-1 text-[14px]">
    <p className="text-ink-3">{t('common:workingOn')}</p>
    <p className="font-medium text-ink">{workingOn(plan.data)}</p>
  </div>
}

function GotIt({ eventId }: { eventId: string }) {
  const { t } = useTranslation()
  const task = planTask(useMyTasks().data, eventId)
  const answer = useAnswerTask()
  if (!task) return null
  const send = (undo: boolean) => answer.mutate({ taskId: task.task_id, undo }, { onError: () => toast("That didn't save. Try again.") })
  return <span className="flex items-center gap-3">
    {task.outdated && <Badge tone="info" size="sm">{t('common:updated')}</Badge>}
    {/* TRAK-669: the task's one answer is ConfirmButton, as on My tasks. */}
    <ConfirmButton label={ANSWER.got_it} answered={task.answered} outdated={task.outdated} onAnswer={() => send(false)} onUndo={() => send(true)} />
  </span>
}
