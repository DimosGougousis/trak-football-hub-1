import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, Clock, MapPin, Users } from 'lucide-react'
import { TOP_BAR as RAIL_TOP_BAR } from '@/components/arc/blocks/sidebar-rail/sidebar-rail'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/integrations/supabase/client'
import { useSideMenuScreen } from '@/lib/side-menu-screen'
import { isCancelled, type EventRow } from '@/lib/coach-events'
import { venueName } from '@/lib/venue-link'
import { gameWhen } from '@/components/coach/games/useGames'
import { EventLogistics } from '@/components/coach/EventLogistics'
import { useDraftActions } from '@/components/coach/useDraftActions'
import { CoachTrail } from '@/components/coach/CoachTrail'
import { LoadError, WIDE_COLUMN } from '@/components/trak'
import { LoadingSkeleton } from '@/components/trak/LoadingSkeleton'
import { Badge } from '@/components/arc/badge/badge'
import { PageHeader } from '@/components/arc/blocks/page-header/page-header'
import { useTranslation } from '@/lib/i18n'

/* TRAK-689 (Imad, 2 Dec): an event's own page, for an event that is neither a match nor a training (a team photo, a
   meeting), which had only the 4-step form. The header a match's page has, with no tabs: the page is its Logistics.
   A match or a training opens here too where its own tab is switched off (eventPagePath). */

const metaIcon = { size: 14, strokeWidth: 1.75, 'aria-hidden': true } as const

export default function CoachEvent() {
  const { eventId } = useParams()
  const { user } = useAuth()
  const { t } = useTranslation()
  const event = useQuery({
    queryKey: ['coach', user?.id, 'event', eventId], enabled: !!user && !!eventId,
    queryFn: async (): Promise<EventRow | null> => {
      const { data, error } = await supabase.from('coach_calendar_events').select('*').eq('id', eventId!).eq('coach_user_id', user!.id).maybeSingle()
      if (error) throw error
      return data
    },
  })
  const trail = !event.isPending && <CoachTrail className="mt-5" current={event.data?.title ?? t('coachSchedule:event')} />
  return (
    <div className="min-h-screen bg-ground pb-24">
      <div className={WIDE_COLUMN}>
        {event.error ? <>{trail}<div className="pt-6"><LoadError what={t('coachSchedule:thisEventWhat')} onRetry={() => void event.refetch()} retrying={event.isFetching} /></div></>
          : event.isPending ? <LoadingSkeleton label={t('coachSchedule:loadingEvent')} lines={4} rows={2} className="pt-6" />
          : !event.data ? <>{trail}<p className="pt-10 text-[15px] text-ink-2">{t('coachSchedule:notInEvents')}</p></>
          : <EventPage key={event.data.id} row={event.data} />}
      </div>
    </div>
  )
}

function EventPage({ row }: { row: EventRow }) {
  const { t } = useTranslation()
  const wide = useSideMenuScreen()
  const draft = useDraftActions(row, '/coach/schedule')
  const { day, time, academy } = gameWhen(row)
  return (
    <PageHeader className="[--ph-bleed:1.25rem] tablet:[--ph-bleed:2rem]" top={wide ? `${RAIL_TOP_BAR}px` : '0px'}
      title={row.title} crumbs={<CoachTrail current={row.title} />}
      status={isCancelled(row) ? <Badge tone="danger" dot>{t('coachHome:noteCancelled')}</Badge>
        : <Badge tone={row.published ? 'success' : 'neutral'} dot>{row.published ? t('coachHome:notePublished') : t('coachHome:stateDraft')}</Badge>}
      details={<>
        <span><CalendarDays {...metaIcon} /><strong>{day}</strong></span>
        {time && <span><Clock {...metaIcon} />{time}{academy && ` · ${academy}`}</span>}
        {venueName(row.venue) && <span><MapPin {...metaIcon} /><strong>{venueName(row.venue)}</strong></span>}
        {row.squad && <span><Users {...metaIcon} />{row.squad}</span>}
      </>}
      primary={draft.publish} menu={draft.remove ? [draft.remove] : undefined}>
      <EventLogistics row={row} />
    </PageHeader>
  )
}
