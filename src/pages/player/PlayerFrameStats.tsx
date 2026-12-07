import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { MobileShell } from '@/components/trak'
import { familyColumns, familyStack } from '@/components/trak/FamilyPage'
import { Section } from '@/components/player/Section'
import { BandLadder } from '@/components/player/BandLadder'
import { SeasonTiles as LookTiles, StatRows, YourJobs } from '@/components/player/StatsLook'
import { SeasonColumns, YourLevel } from '@/components/player/ReportsLook'
import { useFeature } from '@/components/trak/parked'
import { nextEvaluation, useMySeason } from '@/lib/my-season'
import { useTrainingAttendance, type Attendance } from '@/components/player/SeasonSoFar'
import { useSideMenuScreen } from '@/lib/side-menu-screen'
import { didJobOf, matchDay, matchTitle, seasonTotals, usePlayerMatches, type PlayerMatch } from '@/lib/player-matches'
import { ratingsOn, useFamilyReports } from '@/lib/player-report'
import { useTranslation } from '@/lib/i18n'

/* TRAK-705 (Player frame 10/14, index TRAK-690; Imad, 2 Dec): Stats in the player frame, from stats.js. The player's own
   season, never compared with anyone. Season so far: matches played of the squad's, starts, goals, assists, and
   trainings attended of the counted ones. Match by match, newest first: each match links to its pop-up in Matches, with
   goals, assists and Did the job, or "Didn't play". Your level this season: slice 7's ladder, with a link to Reports.
   Reads slice 9's matches_for_player, child_training_attendance (as Home's Season so far) and the sent reports. No
   minutes or "Coming later" card (TRAK-692). Structure only (R1). Switch off: no Stats page (PlayerSection opens Home).
   TRAK-734: with player_look on, the look's Stats (StatsLook), which adds the season plan for Objectives on track.
   TRAK-774 (Stats and Development 1/6, index TRAK-773): Stats is "how am I doing right now?". With the look on, Your
   level comes first and This season last (both from Development › Reports, TRAK-732); Objectives on track leaves for
   Development. The season plan stays for This season's next report. */

const card = 'rounded-2xl border border-line bg-surface'
const link = 'rounded-md font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'

function SeasonTiles({ matches, training }: { matches: PlayerMatch[]; training: Attendance }) {
  const { t } = useTranslation()
  const c = seasonTotals(matches)
  const tiles: [string, string][] = [
    [t('common:matchesPlayed'), t('common:playedOf', { played: c.played, total: c.of })],
    [t('common:starts'), String(c.starts)],
    [t('common:goals'), String(c.goals)],
    [t('common:assists'), String(c.assists)],
  ]
  // As Home's Season so far: no trainings tile while none counts.
  if (training?.total) tiles.push([t('common:trainingsAttended'), t('common:attendedOf', { attended: training.attended, total: training.total })])
  // Two columns, never three (Imad, 2 Dec); the layout waits for design.
  return <dl className="m-0 grid grid-cols-2 gap-3">{tiles.map(([label, value]) => <div key={label} className={`${card} p-5 laptop:p-6`}>
    <dt className="text-sm text-ink-3">{label}</dt>
    <dd data-figure="" className="m-0 mt-1 text-[22px] font-medium leading-tight tracking-[-0.01em] text-ink tabular-nums">{value}</dd>
  </div>)}</dl>
}

function MatchTable({ matches }: { matches: PlayerMatch[] }) {
  const { t } = useTranslation()
  const head = 'py-2.5 text-sm font-normal text-ink-3'
  return <div className={`overflow-hidden ${card}`}>
    <table className="w-full border-collapse text-[15px] text-ink">
      <thead><tr className="border-b border-line">
        <th scope="col" className={`${head} pl-5 pr-2 text-left`}>{t('common:match')}</th>
        <th scope="col" className={`${head} px-2 text-right`}>{t('common:goals')}</th>
        <th scope="col" className={`${head} px-2 text-right`}>{t('common:assists')}</th>
        <th scope="col" className={`${head} pl-2 pr-5 text-right`}>{t('common:didTheJob')}</th>
      </tr></thead>
      <tbody className="divide-y divide-line">{matches.map(m => {
        const did = didJobOf(m)
        return <tr key={m.event_id}>
          <th scope="row" className="py-3 pl-5 pr-2 text-left font-normal">
            <Link to={`/player/matches/${encodeURIComponent(m.event_id)}`} className={`${link} inline-flex min-h-6 items-center break-words hover:underline`}>
              {matchTitle(m)}
            </Link>
            <span className="block text-sm text-ink-3">{matchDay(m, 'd MMM')}</span>
          </th>
          {m.played ? <>
            <td className="px-2 text-right tabular-nums">{m.goals}</td>
            <td className="px-2 text-right tabular-nums">{m.assists}</td>
            <td className="pl-2 pr-5 text-right">{did && t(`common:jobVerdict_${did}`)}</td>
          </> : <td colSpan={3} className="pl-2 pr-5 text-right text-ink-3">{t('common:didntPlay')}</td>}
        </tr>
      })}</tbody>
    </table>
  </div>
}

export default function PlayerFrameStats() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const wide = useSideMenuScreen()
  const look = useFeature('player_look')
  const matches = usePlayerMatches(user?.id)
  const training = useTrainingAttendance(user?.id)
  // The look shows the level as Your level and This season; the plan gives This season's next report.
  const reports = useFamilyReports(user?.id, true)
  const plan = useMySeason(undefined, look)
  if (!user) return null

  if (look) {
    // As Reports did (TRAK-732): no report with ratings yet, no Your level and no This season.
    const rated = reports.data?.some(r => ratingsOn(r.report, r.report.report_day))
    return <MobileShell>
      <div className="arc grid gap-6 pb-4 laptop:gap-8">
        {rated && <YourLevel reports={reports.data!} />}
        {/* Zeros rather than an empty line, as Matches' This season. */}
        <Section label={t('common:seasonSoFar')} read={matches} what={t('common:yourMatchesWhat')} empty="" isEmpty={() => false} lines={2}>
          {data => <LookTiles matches={data} />}
        </Section>
        <Section label={t('common:yourJobs')} read={matches} what={t('common:yourMatchesWhat')} empty={t('common:noMatchesPlayedYet')}
          isEmpty={data => !data.some(m => m.played)}>
          {data => <YourJobs matches={data} />}
        </Section>
        <Section read={training} empty="" isEmpty={() => false} lines={1}>
          {data => <StatRows training={data} />}
        </Section>
        {rated && <Section label={t('common:thisSeason')} read={reports} empty="">
          {data => <SeasonColumns reports={data} next={plan.data ? nextEvaluation(plan.data) : null} />}
        </Section>}
      </div>
    </MobileShell>
  }

  // Season so far is one section over two reads: it shows once both are in, and its Retry reads both again.
  const season = {
    data: matches.data && training.data !== undefined ? { matches: matches.data, training: training.data } : undefined,
    isError: matches.isError || training.isError,
    isFetching: matches.isFetching || training.isFetching,
    refetch: () => Promise.all([matches.refetch(), training.refetch()]),
  }

  // As Reports: two columns on a laptop, so the ladder keeps its size.
  return <MobileShell width={wide ? 'wide' : 'page'}>
    <div className={`arc pb-4 ${familyColumns}`}>
      <div className={familyStack}>
        {/* Zeros rather than an empty line, as Matches' This season. */}
        <Section label={t('common:seasonSoFar')} read={season} empty="" isEmpty={() => false}>
          {data => <SeasonTiles {...data} />}
        </Section>
        <Section label={t('common:matchByMatch')} read={matches} what={t('common:yourMatchesWhat')} empty={t('coachMatches:noMatchesYet')} lines={4}>
          {data => <MatchTable matches={data} />}
        </Section>
      </div>
      <Section label={t('common:yourLevelThisSeason')} read={reports} what={t('common:yourReports')} empty={t('common:noReportYet')} lines={4}
        isEmpty={data => !data.some(r => ratingsOn(r.report, r.report.report_day))}>
        {data => <div className={`${card} grid gap-3 p-5 laptop:p-6`}>
          <BandLadder reports={data} />
          <Link to="/player/development/reports" className={`${link} inline-flex min-h-11 items-center gap-1 justify-self-start text-sm text-brand`}>
            {t('common:openMyReports')} <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>}
      </Section>
    </div>
  </MobileShell>
}
