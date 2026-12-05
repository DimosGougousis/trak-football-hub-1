import { useId, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { MobileShell, LoadError } from '@/components/trak'
import { Skeleton } from '@/components/arc/skeleton/skeleton'
import { Badge, type BadgeTone } from '@/components/arc/badge/badge'
import { SectionLabel } from '@/components/trak/standard/SectionLabel'
import { Section } from '@/components/player/Section'
import { DetailLink, DetailOverList } from '@/components/player/DetailOverList'
import { useMarkOpened, wasOpened } from '@/lib/games/news'
import { matchOutcome } from '@/lib/games/results'
import type { Against, DidJob } from '@/lib/games/evaluation'
import { againstOf, didJobOf, matchCounts, matchDay, matchTitle, usePlayerMatches, type PlayerMatch } from '@/lib/player-matches'
import { useTranslation } from '@/lib/i18n'
import { useFeature } from '@/components/trak/parked'
import { MatchDetailLook, NextMatch, PlayedRows, SeasonCard } from '@/components/player/MatchesLook'

/* TRAK-702 (Player frame 9/14, index TRAK-690; Imad, 2 Dec): Matches in the player frame, from games.js (gamesPage,
   matchRow, matchModal). This season: matches played of the squad's, jobs done (and how many partly), and the matches
   above what the coach expected. Your matches, newest first: the day, vs or at the opponent, the result and the score;
   New until the player opens a match they played (the "For you" news); their job and both verdicts, or "Didn't play".
   A match opens over the list at /player/matches/<event id> (TRAK-696): the coach's message under "Coach's Evaluation"
   (Imad, 4 Dec), the job with both verdicts, then the result, started or came on, and goals and assists. The player's
   own data only (matches_for_player); no minutes (TRAK-692). Structure only (R1). Switch off: today's Matches tab, and
   a match at /player/event/<id>, are as today. TRAK-730: with player_look on, the look's Matches (MatchesLook). */

const LIST = '/player/matches'
const EVER = new Date(0).toISOString()
const card = 'rounded-2xl border border-line bg-surface'
const JOB_TONE: Record<DidJob, BadgeTone> = { yes: 'success', partly: 'warning', not_yet: 'neutral' }
const AGAINST_TONE: Record<Against, BadgeTone> = { above: 'success', met: 'info', below: 'warning' }

/** One labelled part of the pop-up. */
function Part({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  return <section aria-labelledby={id} className="grid gap-3">
    <SectionLabel id={id}>{label}</SectionLabel>
    {children}
  </section>
}

/** Did the job (Yes / Partly / No) and the coach's view (Below / Met / Above), each when there is one. */
function Verdicts({ match }: { match: PlayerMatch }) {
  const { t } = useTranslation()
  const did = didJobOf(match), against = againstOf(match)
  if (!did && !against) return null
  return <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-3">
    {did && <span className="inline-flex items-center gap-1.5">{t('common:didTheJob')}
      <Badge tone={JOB_TONE[did]} size="sm">{t(`common:jobVerdict_${did}`)}</Badge></span>}
    {against && <span className="inline-flex items-center gap-1.5">{t('common:coachsView')}
      <Badge tone={AGAINST_TONE[against]} size="sm">{t(`common:against_${against}`)}</Badge></span>}
  </span>
}

function ThisSeason({ matches }: { matches: PlayerMatch[] }) {
  const { t } = useTranslation()
  const c = matchCounts(matches)
  const tiles: [string, string, string?][] = [
    [t('common:matchesPlayed'), t('common:playedOf', { played: c.played, total: c.of })],
    [t('common:jobsDone'), String(c.jobsDone), t('common:andPartly', { count: c.partly })],
    [t('common:aboveExpected'), String(c.above)],
  ]
  return <dl className="m-0 grid grid-cols-3 gap-3">{tiles.map(([label, value, more]) => <div key={label} className={`${card} p-5 laptop:p-6`}>
    <dt className="text-sm text-ink-3">{label}</dt>
    <dd className="m-0 mt-1 text-[22px] font-medium leading-tight tracking-[-0.01em] text-ink tabular-nums">{value}</dd>
    {more && <dd className="m-0 text-sm text-ink-3">{more}</dd>}
  </div>)}</dl>
}

function MatchRows({ matches, me }: { matches: PlayerMatch[]; me: string }) {
  const { t } = useTranslation()
  return <ul className={`m-0 list-none divide-y divide-line overflow-hidden p-0 ${card}`}>
    {matches.map(m => {
      const result = matchOutcome(m.our_score, m.their_score)
      const job = m.played ? m.job?.trim() : ''
      return <li key={m.event_id}>
        <DetailLink to={`${LIST}/${encodeURIComponent(m.event_id)}`}
          className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-raised focus-visible:bg-raised">
          <span className="grid min-w-0 flex-1 gap-1.5">
            <span className="flex flex-wrap items-center gap-2">
              <span className="break-words text-[15px] font-medium text-ink">{matchTitle(m)}</span>
              <Badge tone={result.tone} size="sm">{result.word}</Badge>
              <span className="text-sm tabular-nums text-ink-2">{result.score}</span>
              {m.played && !wasOpened(me, me, 'review', m.event_id, EVER) && <Badge tone="success" size="sm">{t('common:new')}</Badge>}
            </span>
            <span className="text-sm text-ink-3">{matchDay(m, 'EEE d MMM')}</span>
            {job && <span className="break-words text-sm text-ink-2">{t('common:yourJob')}: {job}</span>}
            {m.played ? <Verdicts match={m} /> : <span><Badge size="sm">{t('common:didntPlay')}</Badge></span>}
          </span>
          <ChevronRight size={16} aria-hidden="true" className="flex-none text-ink-3" />
        </DetailLink>
      </li>
    })}
  </ul>
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex items-baseline justify-between gap-3">
    <dt className="text-ink-3">{label}</dt>
    <dd className="m-0 text-right text-ink">{children}</dd>
  </div>
}

function MatchDetail({ match, me }: { match: PlayerMatch; me: string }) {
  const { t } = useTranslation()
  // Opened here, so no longer New in the list, For you or the bell.
  useMarkOpened(me, 'review', match.event_id, match.played)
  const result = matchOutcome(match.our_score, match.their_score)
  const note = match.played ? match.note?.trim() : ''
  const job = match.played ? match.job?.trim() : ''
  return <div className="grid gap-6 pb-6">
    {note && <Part label={t('common:coachsEvaluation')}>
      <blockquote className="m-0 grid gap-2">
        <p className="m-0 whitespace-pre-line break-words text-[15px] text-ink">{note}</p>
        {match.coach_name?.trim() && <footer className="text-sm text-ink-3">{t('common:coachNamed', { name: match.coach_name.trim() })}</footer>}
      </blockquote>
    </Part>}
    {match.played && (job || didJobOf(match) || againstOf(match)) && <Part label={t('common:yourJob')}>
      {job && <p className="m-0 whitespace-pre-line break-words text-[15px] text-ink">{job}</p>}
      <Verdicts match={match} />
    </Part>}
    <Part label={t('common:matchFacts')}>
      <dl className="m-0 grid gap-2 text-[15px]">
        <Fact label={t('common:result')}>{result.word} <span className="tabular-nums">{result.score}</span></Fact>
        {match.played ? <>
          <Fact label={t('common:youPlayed')}>{t(match.started ? 'coachMatches:started' : 'coachMatches:cameOn')}</Fact>
          <Fact label={t('common:goalsAndAssists')}>{t('common:goalsAndAssistsCount', { goals: match.goals, assists: match.assists })}</Fact>
        </> : <Fact label={t('common:youPlayed')}>{t('common:didntPlay')}</Fact>}
      </dl>
    </Part>
  </div>
}

export default function PlayerFrameMatches() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { id } = useParams()
  const matches = usePlayerMatches(user?.id)
  const shown = id ? matches.data?.find(m => m.event_id === id) : undefined
  const look = useFeature('player_look')
  if (!user) return null

  return <MobileShell>
    {look ? <div className="arc grid gap-6 pb-4 laptop:gap-8">
      {/* TRAK-730: the season, Next, then Played. Zeros rather than a second "No matches yet". */}
      <Section label={t('common:thisSeason')} read={matches} what={t('common:yourMatchesWhat')} empty="" isEmpty={() => false} lines={2}>
        {data => <SeasonCard matches={data} />}
      </Section>
      <NextMatch me={user.id} />
      <Section label={t('common:playedMatches')} read={matches} what={t('common:yourMatchesWhat')} empty={t('coachMatches:noMatchesYet')} lines={4}>
        {data => <PlayedRows matches={data} me={user.id} list={LIST} />}
      </Section>
    </div> : <div className="arc grid gap-6 pb-4 laptop:gap-8">
      {/* Zeros rather than a second "No matches yet". */}
      <Section label={t('common:thisSeason')} read={matches} what={t('common:yourMatchesWhat')} empty="" isEmpty={() => false} lines={2}>
        {data => <ThisSeason matches={data} />}
      </Section>
      <Section label={t('common:yourMatches')} read={matches} what={t('common:yourMatchesWhat')} empty={t('coachMatches:noMatchesYet')} lines={4}>
        {data => <MatchRows matches={data} me={user.id} />}
      </Section>
    </div>}
    <DetailOverList list={LIST} title={shown ? matchTitle(shown) : t('common:yourMatches')}
      // The look's pop-up says the day and home or away under the score.
      description={shown && !look ? [matchDay(shown, 'EEEE d MMMM'), shown.home_away && t(shown.home_away === 'away' ? 'coachSchedule:away' : 'coachSchedule:home')]
        .filter(Boolean).join(', ') : undefined}>
      {shown ? look ? <MatchDetailLook match={shown} me={user.id} /> : <MatchDetail match={shown} me={user.id} />
        : matches.isError ? <LoadError what={t('common:yourMatchesWhat')} onRetry={() => { void matches.refetch() }} retrying={matches.isFetching} />
          : matches.data === undefined ? <Skeleton loading lines={4} label={t('coachSquad:fmMatchesLoading')}>{null}</Skeleton>
            : <p className="m-0 pb-6 text-[15px] text-ink-2">{t('common:matchNotFound')}</p>}
    </DetailOverList>
  </MobileShell>
}
