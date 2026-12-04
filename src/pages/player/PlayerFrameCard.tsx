import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight } from 'lucide-react'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/contexts/AuthContext'
import { MobileShell } from '@/components/trak'
import { Button } from '@/components/arc/button/button'
import { CategoryBar } from '@/components/trak/CategoryBar'
import { PlayerFace } from '@/components/trak/PlayerFace'
import { useFamilyAcademy } from '@/components/trak/FamilyFrame'
import { Section } from '@/components/player/Section'
import { BandBars } from '@/components/player/LatestEvaluation'
import { useTrainingAttendance, type Attendance } from '@/components/player/SeasonSoFar'
import { markOpened, openedAt } from '@/lib/games/news'
import { seasonYears, useMySeason } from '@/lib/my-season'
import { againstOf, matchDay, matchTitle, seasonTotals, usePlayerMatches, type PlayerMatch } from '@/lib/player-matches'
import { bandChange, overallOf, ratingsOn, useFamilyReports, type FamilyReport } from '@/lib/player-report'
import { rosterSquad } from '@/lib/roster-squad'
import { useTranslation } from '@/lib/i18n'

/* TRAK-706 (Player frame 11/14, index TRAK-690; Imad, 2 Dec, bringing back the Card tab parked on 23 Sep): My card in the
   player frame, from card.js (cardFront, cardBackFace, cardPage, the reveal). The front: the academy and season; the
   player's face, name, position, shirt number and squad; Level, the latest report's overall band, and its six
   categories. The back: the best match (the latest the coach rated Above), goals and assists this season, and trainings
   attended. Flip turns it over. "Your card was updated" shows once, the first visit after a new report changes the
   level; the opened marks remember it, on the account since TRAK-681, so it shows once across devices. Below: the report behind it. No numbers, comparisons, tiers, character values,
   streak or badges (TRAK-691; R1). Switch off: no Card tab (PlayerSection opens Home); /player/passport stays parked. */

const card = 'rounded-2xl border border-line bg-surface p-5 laptop:p-6'
const link = 'rounded-md font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'

/** The card's facts that aren't the report's: the coach's position and season (season plan), shirt number and squad
 *  (the roster), the academy. Each shows when it's there; none holds up the card. */
type Who = { name: string; academy?: string; season?: string | null; position?: string | null; shirt?: number | null; squad?: string | null }

/** A new report changed the level, and the player hasn't been shown that yet. */
function cardUpdateDue(readerId: string, latest: FamilyReport) {
  const way = bandChange(latest.report)?.way
  return (way === 'up' || way === 'down') && openedAt(readerId, readerId, 'card', latest.evaluation_id) === undefined
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex items-baseline justify-between gap-3">
    <dt className="text-ink-3">{label}</dt><dd className="m-0 text-right text-ink tabular-nums">{children}</dd>
  </div>
}

function Front({ who, latest }: { who: Who; latest: FamilyReport }) {
  const { t } = useTranslation()
  const now = ratingsOn(latest.report, latest.report.report_day)
  const facts = [who.position, who.shirt != null ? `#${who.shirt}` : null, who.squad].filter(Boolean).join(', ')
  return <div className="grid gap-5">
    {(who.academy || who.season) && <p className="m-0 flex justify-between gap-3 text-sm text-ink-3">
      <span className="min-w-0 truncate">{who.academy}</span><span>{who.season}</span>
    </p>}
    <div className="flex items-center gap-4">
      <PlayerFace name={who.name || '?'} size="xl" />
      <div className="grid min-w-0 gap-0.5">
        <p className="m-0 truncate text-[20px] font-medium tracking-[-0.01em] text-ink">{who.name}</p>
        {facts && <p className="m-0 text-[15px] text-ink-2">{facts}</p>}
      </div>
    </div>
    {now && <div className="grid gap-4">
      <CategoryBar label={t('common:level')} score={overallOf(now)} />
      <div className="border-t border-line pt-4"><BandBars assessment={now} /></div>
    </div>}
  </div>
}

function Back({ matches, training }: { matches: PlayerMatch[]; training: Attendance }) {
  const { t } = useTranslation()
  const best = matches.find(m => againstOf(m) === 'above')
  const c = seasonTotals(matches)
  return <dl className="m-0 grid gap-3 text-[15px]">
    {best && <Row label={t('common:bestMatch')}>
      <Link to={`/player/matches/${encodeURIComponent(best.event_id)}`} className={`${link} hover:underline`}>{matchTitle(best)}, {matchDay(best, 'd MMM')}</Link>
    </Row>}
    <Row label={t('common:goals')}>{c.goals}</Row>
    <Row label={t('common:assists')}>{c.assists}</Row>
    {/* As Stats: nothing while no training counts. */}
    {training?.total ? <Row label={t('common:trainingsAttended')}>{t('common:attendedOf', { attended: training.attended, total: training.total })}</Row> : null}
  </dl>
}

function MyCard({ who, latest, matches, training, readerId }: { who: Who; latest: FamilyReport; matches: PlayerMatch[]; training: Attendance; readerId: string }) {
  const { t } = useTranslation()
  // Decided once, on arriving: marking it shown below mustn't swap it for the card before the player moves on.
  const [reveal, setReveal] = useState(() => cardUpdateDue(readerId, latest))
  const [back, setBack] = useState(false)
  useEffect(() => { if (reveal) markOpened(readerId, readerId, 'card', latest.evaluation_id) }, [reveal, readerId, latest.evaluation_id])
  const change = bandChange(latest.report)

  if (reveal && change) return <div className={`${card} grid justify-items-start gap-4`}>
    <h2 className="m-0 text-[20px] font-medium tracking-[-0.01em] text-ink">{t('common:yourCardUpdated')}</h2>
    <p className="m-0 text-[15px] text-ink-2">{t(change.way === 'up' ? 'common:levelUp' : 'common:levelDown', { band: change.before.word, month: change.month })}</p>
    <Button onClick={() => setReveal(false)}>{t('common:seeMyCard')}</Button>
  </div>

  return <div className="grid gap-4">
    <section aria-label={t(back ? 'common:cardBack' : 'common:cardFront')} className={`${card} grid gap-5`}>
      {back ? <Back matches={matches} training={training} /> : <Front who={who} latest={latest} />}
      <Button variant="secondary" className="justify-self-start" onClick={() => setBack(b => !b)}>{t('common:flip')}</Button>
    </section>
    <Link to={`/player/development/reports/${encodeURIComponent(latest.evaluation_id)}`}
      className={`${link} inline-flex min-h-11 items-center gap-1 justify-self-start text-sm text-brand`}>
      {t('common:readReportBehind')} <ArrowRight size={16} aria-hidden="true" />
    </Link>
  </div>
}

export default function PlayerFrameCard() {
  const { t } = useTranslation()
  const { user, profile } = useAuth()
  const reports = useFamilyReports(user?.id, true)
  const matches = usePlayerMatches(user?.id)
  const training = useTrainingAttendance(user?.id)
  const academy = useFamilyAcademy('player')
  const plan = useMySeason().data
  const roster = useQuery({
    queryKey: ['player-card', 'roster', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from('squad_players').select('age_group, status, shirt_number').eq('linked_player_id', user!.id)
      if (error) throw error
      return { squad: rosterSquad(data), shirt: data.find(row => row.status === 'active' && row.shirt_number != null)?.shirt_number ?? null }
    },
  })
  if (!user) return null

  // One section over three reads: the card shows once all are in, and its Retry reads them all again.
  const read = {
    data: reports.data && matches.data && training.data !== undefined
      ? { reports: reports.data, matches: matches.data, training: training.data } : undefined,
    isError: reports.isError || matches.isError || training.isError,
    isFetching: reports.isFetching || matches.isFetching || training.isFetching,
    refetch: () => Promise.all([reports.refetch(), matches.refetch(), training.refetch()]),
  }
  const who: Who = { name: profile?.full_name ?? '', academy: academy?.name, season: plan ? seasonYears(plan) : null,
    position: plan?.position, ...roster.data }

  return <MobileShell>
    <div className="arc grid pb-4">
      <Section read={read} empty={t('common:noReportYet')} isEmpty={data => data.reports.length === 0} lines={6}>
        {/* Keyed by the report, so a newer one arriving while open is decided afresh. */}
        {data => <MyCard key={data.reports[0].evaluation_id} who={who} latest={data.reports[0]} matches={data.matches} training={data.training} readerId={user.id} />}
      </Section>
    </div>
  </MobileShell>
}
