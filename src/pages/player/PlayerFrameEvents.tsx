import { cloneElement, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { endOfMonth, format, startOfMonth } from 'date-fns'
import { ChevronRight } from 'lucide-react'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/contexts/AuthContext'
import { MobileShell } from '@/components/trak'
import { Badge } from '@/components/arc/badge/badge'
import { Calendar } from '@/components/arc/calendar/calendar'
import { DayEvents, LoadedWeekStrip, type StripEvent } from '@/components/trak/WeekStrip'
import { updatedWords } from '@/components/trak/UpdatedBadge'
import { Section } from '@/components/player/Section'
import { DetailLink, FROM_LIST } from '@/components/player/DetailOverList'
import { changedEventZones, useMyTasks } from '@/lib/tasks'
import { usePlansReady } from '@/lib/player-plans'
import { CANCELLED_COLOR, EVENT_COLOR } from '@/lib/coach-events'
import { eventDay, eventHeading, eventTime, toPlayerEvent, useUpcomingEvents, type PlayerEvent } from '@/lib/player-events'
import { venueName } from '@/lib/venue-link'
import { useTranslation } from '@/lib/i18n'

/* TRAK-699 (Player frame 5/14, index TRAK-690; Imad, 2 Dec): Events in the player frame, from schedule.js
   (schedulePage, monthGrid): one column of three parts. This week is Home's week picker (a dot per event, the legend,
   the chosen day's events). Coming up is the next 5 events from today, cancelled ones left out, a changed one marked
   Updated. Month is today's calendar (TRAK-171): Monday first, today marked, a dot per event in its day and the chosen
   day's events under it, a cancelled one struck through. Every event opens /player/events/<id>, the pop-up slice 6
   (TRAK-704) builds. Structure only (R1). Switch off: this route opens Home; Trainings, Matches and the calendar stay. */

const LIST = '/player/events'
const eventPath = (event: { id: string }) => `${LIST}/${encodeURIComponent(event.id)}`
const iso = (date: Date) => format(date, 'yyyy-MM-dd')
const card = 'rounded-2xl border border-line bg-surface'

/** Coming up: the next 5 from today (the read is soonest first), cancelled ones left out. */
const comingUp = (events: PlayerEvent[]) => events.filter(event => event.status !== 'cancelled').slice(0, 5)

function ComingUp({ childId, changed }: { childId: string; changed: ReadonlyMap<string, string> }) {
  const { t } = useTranslation()
  return <Section label={t('common:comingUp')} read={useUpcomingEvents(childId)} what={t('common:yourEvents')}
    empty={t('common:nothingPlannedYet')} isEmpty={events => !comingUp(events).length}>
    {events => <ul className={`m-0 list-none divide-y divide-line overflow-hidden p-0 ${card}`}>
      {comingUp(events).map(event => {
        const where = venueName(event.venue)
        return <li key={event.id}>
          <DetailLink to={eventPath(event)} className="flex min-h-[52px] items-center gap-3 px-5 py-3 text-left hover:bg-raised focus-visible:bg-raised">
            <span aria-hidden="true" className="w-1 self-stretch rounded-full" style={{ background: EVENT_COLOR[event.kind] }} />
            <span className="grid min-w-0 flex-1">
              <span className="truncate text-[15px] font-medium text-ink">{eventHeading(event)}</span>
              <span className="text-sm text-ink-3">{eventDay(event)}, {eventTime(event)}{where && `, ${where}`}</span>
            </span>
            {changed.has(event.id) && <Badge tone="info" size="sm">{updatedWords(event.updatedAt, changed.get(event.id))}</Badge>}
            <ChevronRight size={16} aria-hidden="true" className="flex-none text-ink-3" />
          </DetailLink>
        </li>
      })}
    </ul>}
  </Section>
}

function Month({ childId, open }: { childId: string; open: (event: StripEvent) => void }) {
  const { t } = useTranslation()
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [selected, setSelected] = useState(() => iso(new Date()))
  const read = useQuery({
    queryKey: ['player-events', 'month', childId, iso(month)],
    // The month on screen stays while the next one reads, so the calendar never blinks to a skeleton.
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('child_events', { p_child: childId })
        .gte('event_date', iso(month)).lte('event_date', iso(endOfMonth(month))).order('event_date', { ascending: true })
      if (error) throw error
      return (data ?? []).map(row => toPlayerEvent(row as Record<string, unknown>)).filter((e): e is StripEvent => e !== null)
    },
  })
  return <Section label={t('common:month')} read={read} what={t('common:yourEvents')} empty="" isEmpty={() => false} lines={6}>
    {events => {
      const onDay = (date: string) => events.filter(e => e.date === date).sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'))
      return <div className={`${card} grid gap-2 px-5 pt-2 pb-3`}>
        <div className="flex justify-center">
          <Calendar locale="en-GB" showToday value={new Date(`${selected}T12:00:00`)} onChange={date => setSelected(iso(date))}
            month={month} onMonthChange={next => setMonth(startOfMonth(next))}
            marks={date => onDay(iso(date)).map(e => e.status === 'cancelled' ? { color: CANCELLED_COLOR, hollow: true } : EVENT_COLOR[e.kind])} />
        </div>
        <DayEvents day={selected} today={selected === iso(new Date())} events={onDay(selected)}
          renderSheet={(event, trigger) => cloneElement(trigger, {
            onClick: () => open(event),
            // A cancelled event's title struck through, as in the week picker.
            className: event.status === 'cancelled' ? `${trigger.props.className} [&_.truncate]:line-through` : trigger.props.className,
          })} />
      </div>
    }}
  </Section>
}

export default function PlayerFrameEvents() {
  const { user } = useAuth()
  const navigate = useNavigate()
  // TRAK-580, TRAK-601: the week's "Updated" and "Plan ready", as on Home.
  const changed = changedEventZones(useMyTasks().data)
  const planned = usePlansReady().data?.events
  if (!user) return null
  const open = (event: { id: string }) => navigate(eventPath(event), { state: FROM_LIST })
  return <MobileShell>
    <div className="grid gap-6 pb-4 laptop:gap-8">
      {/* The week picker titles itself "This week". */}
      <LoadedWeekStrip key={user.id} loadKey={user.id} absentFor={user.id} picker changed={changed} planned={planned}
        renderSheet={(event, trigger) => cloneElement(trigger, { onClick: () => open(event) })}
        load={(from, to) => supabase.rpc('child_events', { p_child: user.id })
          .gte('event_date', from).lte('event_date', to).order('event_date', { ascending: true })} />
      <ComingUp childId={user.id} changed={changed} />
      <Month childId={user.id} open={open} />
    </div>
  </MobileShell>
}
