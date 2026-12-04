import { cloneElement, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Info } from 'lucide-react'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/contexts/AuthContext'
import { MobileShell } from '@/components/trak'
import { Badge } from '@/components/arc/badge/badge'
import { CategoryBar } from '@/components/trak/CategoryBar'
import { LoadedWeekStrip } from '@/components/trak/WeekStrip'
import { Section } from '@/components/player/Section'
import { MyTasks } from '@/components/player/MyTasks'
import { OwnConsentCard, WaitingForParent } from '@/components/player/OwnConsentCard'
import { PlayerParentInviteCard } from '@/components/player/PlayerParentInviteCard'
import { ObjectiveStatusChip } from '@/components/player/ObjectiveStatusChip'
import { useSideMenuScreen } from '@/lib/side-menu-screen'
import { changedEventZones, useMyTasks } from '@/lib/tasks'
import { usePlansReady } from '@/lib/player-plans'
import { objectiveWord, useMySeason, type MySeason } from '@/lib/my-season'
import { overallOf, ratingsOn, reportDate, useFamilyReports } from '@/lib/player-report'
import { eventHeading, useUpcomingEvents, type PlayerEvent } from '@/lib/player-events'
import { KIT_SLOT_LABELS } from '@/lib/kit-templates'
import { localTodayISO } from '@/lib/event-time'
import { wasOpened } from '@/lib/games/news'
import { useTranslation } from '@/lib/i18n'
import { useSeenMarks } from '@/lib/seen-marks'

/* TRAK-698 (Player frame 4/14, index TRAK-690; Imad, 2 Dec): Home inside the player frame, in home.js's order: today's
   line, This week, My tasks, My development, Latest from your coach (TRAK-752 took This season and Season so far off). Structure only (R1):
   today's cards and look. Each part reads on its own (R7, Section). The consent and parent invite cards stay where
   today's Home has them, after My tasks. For you, Can't make it and the calendar prompt leave Home: they move to
   Matches (slice 9), an event's pop-up (slice 6) and Profile (slice 12). An event opens at /player/events/<id> and a
   report at /player/development/reports/<id>, the pop-ups slices 6 and 7 build. With the switch off, today's Home. */

const card = 'rounded-2xl border border-line bg-surface p-5 laptop:p-6'
const textLink = 'inline-flex min-h-11 items-center gap-1 justify-self-start rounded-md text-sm font-medium text-brand focus-visible:ring-2 focus-visible:ring-primary'
const eventPath = (event: { id: string }) => `/player/events/${encodeURIComponent(event.id)}`
const openObjectives = (plan: MySeason | null) => plan?.objectives.filter(o => o.status !== 'met') ?? []

/** "Training today at 17:00. Bring: blue kit and water." Nothing on a day without an event, or before it's read. */
function TodayLine({ events }: { events: PlayerEvent[] | undefined }) {
  const { t } = useTranslation()
  const today = localTodayISO()
  const event = events?.find(e => e.date === today && e.status !== 'cancelled')
  if (!event) return null
  const what = eventHeading(event)
  const kit = event.kit ?? (event.kitSnapshot ? `${KIT_SLOT_LABELS[event.kitSnapshot.slot]} kit` : null)
  return <p className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink-2">
    <Info size={18} aria-hidden="true" className="flex-none text-brand" />
    <span>{event.time ? t('common:homeToday', { what, time: event.time }) : t('common:homeTodayUntimed', { what })}
      {kit && ` ${t('common:homeBring', { kit })}`}</span>
  </p>
}

type ConsentStatus = { required: boolean; age?: number | null; consent_age?: number; threshold?: number; own_choice?: boolean | null }

/** Today's Home's consent cards, with the same rules (TRAK-177). */
function ConsentCards() {
  const { user } = useAuth()
  const [choseHere, setChoseHere] = useState(false)
  const status = useQuery({
    queryKey: ['player-home', 'consent', user?.id],
    enabled: !!user,
    queryFn: async () => {
      // `as any`: generated types predate the consent migration.
      const { data, error } = await (supabase.rpc as any)('my_consent_status')
      if (error) throw error
      return data as ConsentStatus | null
    },
  })
  const consent = status.data
  const decidesForSelf = consent?.age != null && consent.consent_age != null
    && consent.age >= consent.consent_age && consent.age < (consent.threshold ?? 18)
  return <div className="empty:hidden">
    {decidesForSelf && (choseHere || consent?.own_choice !== true) && (
      <OwnConsentCard turned={!consent?.required && consent?.own_choice == null}
        onChange={() => { setChoseHere(true); void status.refetch() }} />
    )}
    {consent?.required && !decidesForSelf && <WaitingForParent />}
  </div>
}

function MyDevelopment() {
  const { t } = useTranslation()
  return <Section label={t('common:myDevelopment')} read={useMySeason()} empty={t('common:noObjectivesYet')} isEmpty={plan => !openObjectives(plan).length}>
    {plan => <div className={`${card} grid gap-3`}>
      <ul className="m-0 grid list-none gap-2.5 p-0">
        {openObjectives(plan).map(o => {
          const word = objectiveWord(o)
          return <li key={o.id} className="flex items-start justify-between gap-2.5">
            <span className="text-[15px] font-medium text-ink">{o.title}</span>
            {word && <ObjectiveStatusChip status={word} />}
          </li>
        })}
      </ul>
      <Link to="/player/development/objectives" className={textLink}>{t('common:openMyObjectives')} <ArrowRight size={16} aria-hidden="true" /></Link>
    </div>}
  </Section>
}

function LatestFromCoach({ childId }: { childId: string }) {
  // TRAK-681 fix 11: draw again when what was seen arrives from the account.
  useSeenMarks()
  const { t } = useTranslation()
  return <Section label={t('common:latestFromCoach')} read={useFamilyReports(childId, true)} empty={t('common:noReportYet')} lines={4}>
    {reports => {
      const latest = reports[0]
      const now = ratingsOn(latest.report, latest.report.report_day)
      const fresh = !wasOpened(childId, childId, 'report', latest.evaluation_id, latest.sent_at)
      const note = latest.note?.trim()
      return <article aria-label={t('common:reportOn', { date: reportDate(latest.report.report_day) })} className={`${card} grid gap-4`}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[15px] font-medium text-ink">{t('common:reportOn', { date: reportDate(latest.report.report_day) })}</h3>
          {fresh && <Badge tone="success" size="sm">{t('common:new')}</Badge>}
        </div>
        {now && <CategoryBar label={t('common:overall')} score={overallOf(now)} />}
        {note && <blockquote className="m-0 grid gap-1 border-l-2 border-line pl-3">
          <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink">{note}</p>
          {latest.coachName && <footer className="text-sm text-ink-3">{latest.coachName}</footer>}
        </blockquote>}
        <Link to={`/player/development/reports/${encodeURIComponent(latest.evaluation_id)}`} className={textLink}>
          {t('common:readYourReport')} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </article>
    }}
  </Section>
}

export default function PlayerFrameHome() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const navigate = useNavigate()
  const wide = useSideMenuScreen()
  // TRAK-580, TRAK-601: the week's "Updated" and "Plan ready", as today's Home.
  const changedEvents = changedEventZones(useMyTasks().data)
  const plansReady = usePlansReady().data?.events
  const childId = user?.id ?? ''
  const upcoming = useUpcomingEvents(childId)
  if (!user) return null
  return <MobileShell width={wide ? 'wide' : 'page'}>
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 pb-4">
      <TodayLine events={upcoming.data} />
      <div className="grid content-start gap-6">
        {/* The week picker titles itself "This week". An event opens its pop-up at its own link (slice 6). */}
        <LoadedWeekStrip key={user.id} loadKey={user.id} absentFor={user.id} picker changed={changedEvents} planned={plansReady}
          renderSheet={(event, trigger) => cloneElement(trigger, { onClick: () => navigate(eventPath(event)) })}
          load={(from, to) => supabase.rpc('child_events', { p_child: user.id })
            .gte('event_date', from).lte('event_date', to).order('event_date', { ascending: true })} />
        <MyTasks key={user.id} />
        <ConsentCards />
        <PlayerParentInviteCard playerUserId={user.id} hideWhenLinked />
      </div>
      <div className="grid content-start gap-6">
        <MyDevelopment />
        <LatestFromCoach childId={user.id} />
      </div>
    </div>
  </MobileShell>
}
