import { Link } from 'react-router-dom'
import { aboutWord, answerWord, dueLabel, fromCoach, type MyTask } from '@/lib/tasks'
import { useTranslation } from '@/lib/i18n'
import { ConfirmButton } from './ConfirmButton'

/* TRAK-669 (coach–player rename 2/6, Makis's contract): one task on the player's My tasks (TRAK-579), moved here from
   MyTasks.tsx unchanged. Updated when the coach has changed what it's about; its title, who it's from and when it's
   due on the academy's clock; and its one answer (ConfirmButton), with Undo until it's due.
   TRAK-677: in the language showing, and "From Coach · Training plan" says what it's about (Makis's rules). */

export function TaskCard({ task, offline, onAnswer }: { task: MyTask; offline: boolean; onAnswer: (undo: boolean) => void }) {
  const { t } = useTranslation()
  const label = answerWord(task.answer_kind)
  return (
    <article className="grid gap-4 rounded-2xl border border-line bg-surface p-5 laptop:p-6">
      <div className="grid gap-2">
        {task.outdated && <span className="w-fit rounded-full px-[9px] py-[3px] text-[12px] font-semibold"
          style={{ color: 'rgb(var(--t-brand))', background: 'rgb(var(--t-brand) / 0.12)' }}>{t('common:updated')}</span>}
        {/* TRAK-601: a training plan's Got it opens the plan to read first. */}
        <h3 className="text-base font-medium text-ink">{task.source_type === 'training_plan' && task.source_id
          ? <Link to={`/player/event/${task.source_id}`} state={{ from: '/player/home' }}
            className="rounded-md underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-brand">{task.title}</Link>
          : task.title}</h3>
        <p className="text-sm text-ink-3">{/* TRAK-684: the coach's name. */}{[fromCoach(task.coach_name), aboutWord(task.source_type), task.due_at && dueLabel(task.due_at, task.time_zone)].filter(Boolean).join(' · ')}</p>
      </div>
      <ConfirmButton label={label} name={task.title} answered={task.answered} outdated={task.outdated} disabled={offline}
        onAnswer={() => onAnswer(false)} onUndo={() => onAnswer(true)} />
    </article>
  )
}
