import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { LoadError } from '@/components/trak/LoadError'
import { SeeMoreList } from '@/components/trak/SeeMoreList'
import { TaskCard } from '@/components/trak/TaskCard'
import { answerWord, tasksToShow, useAnswerTask, useMyTasks, type MyTask } from '@/lib/tasks'
import { offlineLine, useOnline } from '@/lib/online'
import { useTranslation } from '@/lib/i18n'

/* TRAK-579 (coach–player P02, Makis's PR list of 23 Nov): what the coach asked the player to confirm, on Home under
   the week. One card per task with the one answer it asks for; Undo until it's due, then the card goes. A Got it the
   coach has since changed comes back first, marked Updated. Nothing when there's nothing to answer, which is also
   every academy with the tasks switch off (my_tasks returns no rows), so no empty line and no skeleton that vanishes.
   TRAK-669: each card is TaskCard, its button ConfirmButton (src/components/trak/, Makis's contract).
   TRAK-677: in the language showing. */

export function MyTasks() {
  const { t } = useTranslation()
  const { data, isError, isFetching, refetch } = useMyTasks()
  const answer = useAnswerTask()
  const online = useOnline()
  const [now, setNow] = useState(Date.now)
  const [said, setSaid] = useState('')
  const sorted = tasksToShow(data ?? [], now)
  // Kostas, 1 Dec: still to answer comes first, but a card stays where it is when it's answered, so the player sees
  // their tick. The order is set again when a task arrives or leaves, and on the next visit.
  const ids = sorted.map(t => t.task_id).sort().join(',')
  const order = useRef<{ ids: string; order: string[] }>()
  if (order.current?.ids !== ids) order.current = { ids, order: sorted.map(t => t.task_id) }
  const shown = order.current.order.flatMap(id => sorted.filter(t => t.task_id === id))

  // Redraw when the soonest one falls due, so it leaves with its Undo (again if the timer fires a little early).
  const next = Math.min(...shown.map(t => (t.due_at ? Date.parse(t.due_at) : Infinity)))
  useEffect(() => {
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => setNow(Date.now()), Math.min(Math.max(next - Date.now(), 0), 2 ** 31 - 1))
    return () => clearTimeout(timer)
  }, [next, now])

  // Kostas, 1 Dec: one box for all the tasks, like the week above it (its title inside, the same border and corners),
  // each task a row under a thin line, rather than a box per task.
  const box = { border: '1px solid var(--border)', borderRadius: 'var(--radius-surface)', background: 'var(--surface)' }
  const heading = <h2 id="my-tasks" className="text-lg font-medium text-ink">{t('common:myTasks')}</h2>
  if (!data) {
    return isError
      ? <section aria-labelledby="my-tasks" className="arc"><div className="grid gap-3 p-5" style={box}>{heading}
        <LoadError what={t('common:yourTasks')} onRetry={() => refetch()} retrying={isFetching} /></div></section>
      : null
  }
  if (!shown.length) return null

  const send = (task: MyTask, undo: boolean) => {
    const what = `${answerWord(task.answer_kind)}: ${task.title}`
    setSaid(undo ? t('common:taskTakenBack', { what }) : what)
    answer.mutate({ taskId: task.task_id, undo }, {
      onError: () => { setSaid(''); toast(t('common:taskDidntSave')) },
    })
  }
  return (
    <section aria-labelledby="my-tasks" className="arc">
      <div className="overflow-hidden" style={box}>
        <div className="grid gap-1 px-5 pb-4 pt-5">
          {heading}
          {!online && <p className="text-sm text-ink-2">{offlineLine()}</p>}
        </div>
        {/* Each row brings its own line on top; See more sits under the last one, behind a line too. */}
        <div className="grid [&>button]:rounded-none [&>button]:border-t [&>button]:border-[color:var(--border-subtle)] [&>button]:py-3">
          <SeeMoreList items={shown} render={task => <TaskCard key={task.task_id} task={task} offline={!online} onAnswer={undo => send(task, undo)} />} />
        </div>
      </div>
      <p role="status" aria-live="polite" className="sr-only">{said}</p>
    </section>
  )
}
