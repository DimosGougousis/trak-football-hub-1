import { useId } from 'react'
import { useTranslation } from '@/lib/i18n'
import { LockIcon } from '@/components/icons/LockIcon'
import { Tooltip } from '@/components/arc/tooltip/tooltip'

/** Imad's lock at a card's top right (TRAK-328): "Only you can see this" on hover, focus or a tap. `what` names it for
 *  screen readers. On Tactics & analysis, and the evaluation's How they scored (TRAK-374).
 *  TRAK-605 (Imad, 3 Dec): a screen reader hears "Only you can see this" whether the bubble is open or not, so reading
 *  down the page without stopping on the lock says it too. */
export function OnlyYou({ what }: { what: string }) {
  const { t } = useTranslation()
  const said = useId()
  return <Tooltip content={t('coachMatches:onlyYouSee')} openOnTap>
    <button type="button" aria-label={t('coachMatches:whoSees', { what })} aria-describedby={said}
      className="-m-1.5 grid size-9 shrink-0 place-items-center rounded-full text-ink-2 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      <LockIcon size={20} />
      <span id={said} hidden>{t('coachMatches:onlyYouSee')}</span>
    </button>
  </Tooltip>
}
