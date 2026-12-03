import { Link } from 'react-router-dom'
import { aboutWord, answerWord, dueLabel, fromCoach, taskGroup, type MyTask } from '@/lib/tasks'
import { useTranslation } from '@/lib/i18n'
import { AnswerButton } from './AnswerButton'

/* TRAK-669 (coach–player rename 2/6, Makis's contract): one task on the player's My tasks (TRAK-579), moved here from
   MyTasks.tsx unchanged. Updated when the coach has changed what it's about; its title, who it's from and when it's
   due on the academy's clock; and its one answer (AnswerButton, TRAK-697), with Undo until it's due.
   TRAK-677: in the language showing, and "From Coach · Training plan" says what it's about (Makis's rules).
   Kostas, 1 Dec: a row in My tasks' one box, under a thin line: what, who and when, then the answer under them, so
   every line stays whole on a phone. */

export function TaskCard({ task, offline, onAnswer, line = true }: {
  task: MyTask; offline: boolean; onAnswer: (undo: boolean) => void
  /** The thin line on top, between rows in My tasks; off for a card on its own (Send a task's preview). */
  line?: boolean
}) {
  const { t } = useTranslation()
  const label = answerWord(task.answer_kind)
  const dueToday = !!task.due_at && taskGroup(task) === 'today'
  return (
    <article className="grid gap-3 px-5 py-4" style={line ? { borderTop: '1px solid var(--border-subtle)' } : undefined}>
      <div className="grid min-w-0 gap-1.5">
        {/* TRAK-688: a training plan that changed after the Got it says Updated too, and its Got it stands. */}
        {(task.outdated || task.updated) && <span className="w-fit rounded-full px-[9px] py-[3px] text-[12px] font-semibold"
          style={{ color: 'rgb(var(--t-brand))', background: 'rgb(var(--t-brand) / 0.12)' }}>{t('common:updated')}</span>}
        {/* TRAK-601: a training plan's Got it opens the plan to read first. */}
        <h3 className="text-base font-medium text-ink">{task.source_type === 'training_plan' && task.source_id
          ? <Link to={`/player/event/${task.source_id}`} state={{ from: '/player/home' }}
            className="rounded-md underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-brand">{task.title}</Link>
          : task.title}</h3>
        {/* TRAK-684: the coach's name. Kostas, 1 Dec: due today says so in the warning colour, the one hint of priority. */}
        {dueToday
          ? <p className="text-sm text-ink-3">{[fromCoach(task.coach_name), aboutWord(task.source_type)].filter(Boolean).join(' · ')} · <span
            className="font-medium text-warning">{dueLabel(task.due_at!, task.time_zone)}</span></p>
          : <p className="text-sm text-ink-3">{[fromCoach(task.coach_name), aboutWord(task.source_type), task.due_at && dueLabel(task.due_at, task.time_zone)].filter(Boolean).join(' · ')}</p>}
      </div>
      <div>
        {/* TRAK-697: AnswerButton, filled as before (primary); Undo until it's due. */}
        <AnswerButton primary label={label} name={task.title} answered={task.answered} outdated={task.outdated} disabled={offline}
          undoUntil={task.due_at} onAnswer={() => onAnswer(false)} onUndo={() => onAnswer(true)} />
      </div>
    </article>
  )
}
