import { Check } from 'lucide-react'
import { Button } from '@/components/arc/button/button'
import { useTranslation } from '@/lib/i18n'

/* TRAK-669 (coach–player rename 2/6, Makis's contract): a task's one answer, wherever a task asks for it. Until it is
   answered (or after the coach changed what it's about) it's the button; once answered it's a tick and the answer's
   word, with Undo beside it where the place allows it. My tasks (TaskCard) and the training plan show both states; the
   bell asks with its own alert action, so there it shows only the answered state. */

export function ConfirmButton({ label, answered, outdated = false, onAnswer, onUndo, disabled = false, name }: {
  /** The answer the coach asked for: "Got it", "Done" or "Ready for review". */
  label: string
  answered: boolean
  /** The coach changed what it's about since the answer: ask again. */
  outdated?: boolean
  onAnswer: () => void
  /** Leave out for no Undo. */
  onUndo?: () => void
  disabled?: boolean
  /** The task's title, so a screen reader hears which task each button answers ("Got it: Bring water"). */
  name?: string
}) {
  const { t } = useTranslation()
  const of = name ? `: ${name}` : ''
  if (!answered || outdated) {
    return <span><Button size="sm" disabled={disabled} aria-label={name ? `${label}${of}` : undefined} onClick={onAnswer}>{label}</Button></span>
  }
  const tick = <span className="flex items-center gap-1.5 text-sm font-medium text-ink"><Check size={16} aria-hidden="true" />{label}</span>
  if (!onUndo) return tick
  return <span className="flex items-center gap-3">
    {tick}
    <Button size="sm" variant="ghost" disabled={disabled} aria-label={`${t('common:taskUndo')} ${label}${of}`} onClick={onUndo}>{t('common:taskUndo')}</Button>
  </span>
}
