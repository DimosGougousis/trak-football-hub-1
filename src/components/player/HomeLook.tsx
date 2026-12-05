import { useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { differenceInCalendarDays, format, parseISO } from 'date-fns'
import { ChartLine, ChevronRight } from 'lucide-react'
import { toast } from 'sonner'
import { fetchOwnAbsences } from '@/components/trak/WeekStrip'
import { TaskCard } from '@/components/trak/TaskCard'
import { CantMakeItButton } from '@/components/parent/CantMakeIt'
import { EventHero } from '@/components/player/EventPopUpLook'
import { EventRow } from '@/components/player/EventRow'
import { ObjectivePath } from '@/components/player/ObjectivePath'
import { useTrainingAttendance } from '@/components/player/SeasonSoFar'
import { Section } from '@/components/player/Section'
import { SectionLabel } from '@/components/trak/standard/SectionLabel'
import { useOwnSlots, useSharedPlan, useSharedRoles } from '@/lib/games/shared-plans'
import { wasOpened } from '@/lib/games/news'
import { dayInZone } from '@/lib/evaluation'
import { objectiveSteps, useMySeason } from '@/lib/my-season'
import { localTodayISO } from '@/lib/event-time'
import { seasonTotals, usePlayerMatches } from '@/lib/player-matches'
import { reportDate, useFamilyReports } from '@/lib/player-report'
import { useReportsOwnAbsence, type PlayerEvent } from '@/lib/player-events'
import { fromCoach, taskGroup, tasksToShow, useAnswerTask, useMyTasks, type MyTask } from '@/lib/tasks'
import { useOnline } from '@/lib/online'
import { useSeenMarks } from '@/lib/seen-marks'
import { updatedWords } from '@/components/trak/UpdatedBadge'
import { dateLocale, useTranslation } from '@/lib/i18n'

/* TRAK-736 (Player look 13/15, index TRAK-723): Home in the player look, answering "what's next for me?" first. The
   parts, in this order on phone and laptop (L13): the next match on the stadium photo (else the next event of any kind
   on its own photo; nothing with no event), Today or Tonight's other events as slice 5's rows, This week (the strip,
   its key and the chosen day's rows), the consent and parent invite cards, From Coach (an unopened report and the
   tasks waiting, newest first), Working on (the open objectives' paths) and Your season (four counts in kit
   lettering). The face, name and level block leaves Home: the top bar and the card carry them. */

export const eventPath = (event: { id: string }) => `/player/events/${encodeURIComponent(event.id)}`
const card = 'rounded-2xl border border-line bg-surface'
const headLink = 'rounded-md text-sm font-medium text-ink-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-primary'
const match = (event: PlayerEvent) => event.kind === 'match' || event.kind === 'tournament'
const phoneZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** The academy's time zone, from the season plan; the phone's until it's read. */
export const useAcademyZone = () => useMySeason().data?.time_zone || phoneZone()

/** What leads Home: the next match; with none coming, the next event of any kind; with none, nothing. */
export function leadOf(events: PlayerEvent[]) {
  const on = events.filter(event => event.status !== 'cancelled')
  return on.find(match) ?? on[0]
}

/** Slice 5's rows for these events, each with the player's answer, place and Updated. Keyed under Can't make it's
 *  ['parent', 'absence', child], so an answer or an Undo redraws them. */
export function useEventRows(childId: string, events: PlayerEvent[], part: string, changed?: ReadonlyMap<string, string>) {
  const self = useReportsOwnAbsence(childId)
  const ids = events.map(event => event.id)
  const absences = useQuery({
    queryKey: ['parent', 'absence', childId, part, ids.join(',')],
    queryFn: ({ signal }) => fetchOwnAbsences(childId, ids, signal),
    enabled: ids.length > 0,
  })
  const roles = useSharedRoles(childId)
  const slots = useOwnSlots(childId)
  return (event: PlayerEvent) => <EventRow key={event.id} event={event} to={eventPath(event)} childId={childId} self={self}
    role={roles.data?.get(event.id)} slot={slots.data?.get(event.id)}
    absence={absences.data ? (absences.data.has(event.id) ? absences.data.get(event.id) ?? '' : null) : undefined}
    updated={changed?.has(event.id) ? updatedWords(event.updatedAt, changed.get(event.id)) : undefined} />
}

/** The lead: the event's photo, how far off it is on the academy's clock, the day and start in kit lettering, and for
 *  a match the player's place, Game plan once the plan is shared, and Can't make it. */
export function HomeLead({ event, childId, zone }: { event: PlayerEvent; childId: string; zone: string }) {
  const { t } = useTranslation()
  const self = useReportsOwnAbsence(childId)
  const plan = useSharedPlan(event, childId, true)
  const absence = useQuery({
    queryKey: ['parent', 'absence', childId, 'lead', event.id],
    queryFn: ({ signal }) => fetchOwnAbsences(childId, [event.id], signal),
  })
  const away = differenceInCalendarDays(parseISO(event.academy?.date ?? event.date), parseISO(dayInZone(zone, new Date())))
  const far = away <= 0 ? t('coachHome:today') : away === 1 ? t('common:tomorrow') : t('common:inDays', { count: away })
  const when = far.charAt(0).toLocaleUpperCase() + far.slice(1)
  const time = event.time ?? '–'
  const start = away <= 0 ? time : `${format(parseISO(event.date), 'EEE', { locale: dateLocale() })} ${time}`
  return <EventHero event={event} childId={childId} label={t(match(event) ? 'common:nextMatch' : 'common:nextUp')} when={when} start={start}>
    {match(event) && plan.data && <Link to={eventPath(event)}
      className="inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-6 text-[15px] font-medium text-surface hover:opacity-90 focus-visible:ring-2 focus-visible:ring-primary">
      {t('coachHome:gamePlan')}
    </Link>}
    {self && absence.data && <CantMakeItButton event={{ ...event, absent: absence.data.has(event.id) }} child={{ id: childId, name: 'you' }} self />}
  </EventHero>
}

/** Today's other events: "Tonight" when they all start from 17:00, else "Today". */
export function TodayEvents({ childId, events, leadId, changed }: { childId: string; events: PlayerEvent[]; leadId?: string; changed?: ReadonlyMap<string, string> }) {
  const { t } = useTranslation()
  const today = localTodayISO()
  const shown = events.filter(event => event.date === today && event.id !== leadId)
  const row = useEventRows(childId, shown, 'today', changed)
  if (!shown.length) return null
  const tonight = shown.every(event => event.time && event.time >= '17:00')
  return <section aria-labelledby="home-today" className="arc grid gap-3">
    <SectionLabel id="home-today">{t(tonight ? 'common:tonight' : 'coachHome:today')}</SectionLabel>
    <div className="grid gap-2">{shown.map(row)}</div>
  </section>
}

/** This week's chosen day, as rows; "Nothing planned" on an empty day. */
export function WeekDayRows({ childId, events, changed }: { childId: string; events: PlayerEvent[]; changed?: ReadonlyMap<string, string> }) {
  const { t } = useTranslation()
  const row = useEventRows(childId, events, 'week-day', changed)
  return events.length ? <div className="grid gap-2 px-4 pb-4 laptop:px-5 laptop:pb-5">{events.map(row)}</div>
    : <p className="m-0 px-5 pb-5 text-sm text-ink-3">{t('coachHome:nothingPlanned')}</p>
}

type Waiting = { at: string; key: string; node: ReactNode }

/** What the coach sent that's waiting, newest first: the latest report while unopened, and the tasks not answered yet.
 *  A task answered here stays, with its Undo, until the tasks change or Home opens again (as My tasks keeps it). With
 *  nothing waiting, nothing. */
export function FromCoach({ childId }: { childId: string }) {
  // TRAK-681 fix 11: draw again when what was seen arrives from the account.
  useSeenMarks()
  const { t } = useTranslation()
  const reports = useFamilyReports(childId, true)
  const tasks = useMyTasks()
  const answer = useAnswerTask()
  const online = useOnline()
  const now = Date.now()
  const all = tasksToShow(tasks.data ?? [], now)
  // The tasks waiting when the list last changed; one answered since keeps its place.
  const ids = all.map(task => task.task_id).sort().join(',')
  const kept = useRef<{ ids: string; waiting: Set<string> }>()
  if (kept.current?.ids !== ids) kept.current = { ids, waiting: new Set(all.filter(task => taskGroup(task, now) !== 'answered').map(task => task.task_id)) }
  const waiting = all.filter(task => kept.current!.waiting.has(task.task_id))
  const latest = reports.data?.[0]
  const fresh = latest && !wasOpened(childId, childId, 'report', latest.evaluation_id, latest.sent_at) ? latest : null
  const send = (task: MyTask, undo: boolean) => answer.mutate({ taskId: task.task_id, undo }, { onError: () => toast(t('common:taskDidntSave')) })
  const items: Waiting[] = [
    ...(fresh ? [{ at: fresh.sent_at, key: `report-${fresh.evaluation_id}`, node: <div className="flex items-center gap-3 px-5 py-4">
      <span aria-hidden="true" className="grid size-10 flex-none place-items-center rounded-xl bg-raised text-ink-2"><ChartLine size={18} /></span>
      <span className="grid min-w-0 flex-1">
        <span className="text-[15px] font-medium text-ink">{t('common:yourNewReport')}</span>
        <span className="text-sm text-ink-3">{format(parseISO(fresh.report.report_day), 'EEE d MMM', { locale: dateLocale() })}</span>
      </span>
      <Link to={`/player/development/reports/${encodeURIComponent(fresh.evaluation_id)}`}
        aria-label={`${t('coachHome:open')}: ${t('common:reportOn', { date: reportDate(fresh.report.report_day) })}`}
        className="inline-flex min-h-9 items-center rounded-full bg-ink px-4 text-sm font-medium text-surface hover:opacity-90 focus-visible:ring-2 focus-visible:ring-primary">
        {t('coachHome:open')}
      </Link>
    </div> }] : []),
    ...waiting.map(task => ({ at: task.sent_at, key: `task-${task.task_id}`,
      node: <TaskCard task={task} offline={!online} line={false} onAnswer={undo => send(task, undo)} /> })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  if (!items.length) return null
  const names = [...new Set([fresh?.coachName, ...waiting.map(task => task.coach_name)].map(name => name?.trim()).filter(Boolean))]
  const heading = names.length > 1 ? t('common:fromYourCoaches') : fromCoach(names[0])
  return <section aria-labelledby="home-from-coach" className="arc grid gap-3">
    <SectionLabel id="home-from-coach"><span className="inline-flex items-center gap-2">
      {heading}
      <span aria-label={t('common:waitingCount', { count: items.length })} className="grid min-w-5 place-items-center rounded-full bg-ink px-1.5 text-[11px] font-semibold tracking-normal text-surface">
        {items.length}
      </span>
    </span></SectionLabel>
    <ul className={`m-0 list-none divide-y divide-line overflow-hidden p-0 ${card}`}>
      {items.map(item => <li key={item.key}>{item.node}</li>)}
    </ul>
  </section>
}

/** The open objectives, each as its path; one opens its pop-up in Development › Objectives. */
export function WorkingOn() {
  const { t } = useTranslation()
  const read = useMySeason()
  const open = (read.data?.objectives ?? []).filter(objective => objective.status !== 'met')
  return <Section label={t('common:workingOnNow')} action={<Link to="/player/development" className={headLink}>{t('nav:development')}</Link>}
    read={read} empty={t('common:noObjectivesYet')} isEmpty={() => !open.length}>
    {() => <ul className={`m-0 list-none divide-y divide-line overflow-hidden p-0 ${card}`}>
      {open.map(objective => {
        const { now, before } = objectiveSteps(objective)
        return <li key={objective.id}>
          <Link to={`/player/development/objectives/${encodeURIComponent(objective.id)}`}
            className="grid gap-3 px-5 py-4 hover:bg-raised focus-visible:bg-raised">
            <span className="flex items-center justify-between gap-3 text-[15px] font-medium text-ink">
              {objective.title}<ChevronRight size={16} aria-hidden="true" className="flex-none text-ink-3" />
            </span>
            <ObjectivePath label={objective.title} now={now} before={before} />
          </Link>
        </li>
      })}
    </ul>}
  </Section>
}

/** Matches played, goals, assists and trainings attended, in kit lettering. */
export function YourSeason({ childId }: { childId: string }) {
  const { t } = useTranslation()
  const matches = usePlayerMatches(childId)
  const training = useTrainingAttendance(childId)
  const read = {
    data: matches.data && training.data !== undefined ? { matches: matches.data, training: training.data } : undefined,
    isError: matches.isError || training.isError,
    isFetching: matches.isFetching || training.isFetching,
    refetch: () => { if (matches.isError) void matches.refetch(); if (training.isError) void training.refetch() },
  }
  return <Section label={t('common:yourSeasonNow')} action={<Link to="/player/stats" className={headLink}>{t('nav:stats')}</Link>}
    read={read} empty="" isEmpty={() => false} lines={2}>
    {({ matches, training }) => {
      const c = seasonTotals(matches)
      const counts: [string, number][] = [[t('nav:matches'), c.played], [t('common:goals'), c.goals], [t('common:assists'), c.assists],
        [t('nav:trainings'), training?.attended ?? 0]]
      return <dl className="m-0 grid grid-cols-4 gap-3">{counts.map(([label, value]) => <div key={label} className="flex flex-col-reverse gap-1">
        <dt className="text-sm text-ink-3">{label}</dt>
        <dd data-figure="" className="m-0 font-kit text-[40px] leading-none text-ink">{value}</dd>
      </div>)}</dl>
    }}
  </Section>
}
