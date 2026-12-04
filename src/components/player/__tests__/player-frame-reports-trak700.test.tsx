/**
 * TRAK-700 (Player frame 7/14, index TRAK-690): with the player_frame switch on, Development opens on Reports, with
 * Reports | Objectives sub-tabs. The reports newest first, each with its month, date and overall band, New until it's
 * opened and Updated when the coach sent it again after; the overall band at each report on the five-band ladder, in
 * words; the band key. A report's pop-up has its own link: the overall band and its change from the report before
 * ("Up from Steady in October"), the six bands, the coach's message, the report's objectives with their answers, and a
 * link to Objectives. With the switch off, these routes open Home and /player/report/<id> is today's page.
 * Test people are footballers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { renderApp } from '../../../../tests/support/render-app'
import { signInAs } from '../../../../tests/support/session'
import { server } from '../../../../tests/msw/server'
import { table, rpc, rpcRows } from '../../../../tests/msw/supabase'
import { markOpened, wasOpened } from '@/lib/games/news'
import type { PlayerReport, ReportAssessment, ReportObjective } from '@/lib/player-report'

/** The six areas all at one score: 5 is Steady, 7 Good, 3 Developing. */
const rated = (day: string, score: number): ReportAssessment => ({ id: `a-${day}`, day,
  work_rate: score, tactical: score, attitude: score, technical: score, physical: score, coachability: score })
const report = (report_day: string, last_report_day: string | null, assessments: ReportAssessment[], objectives: ReportObjective[] = []): PlayerReport => ({
  squad_player_id: 'sq-700', player_name: 'Theodoros Zagorakis', squad: 'U18', season_starts_on: '2026-08-01', period_from: last_report_day ?? '2026-08-01',
  report_day, last_report_day, before_season: null, matches: [], objectives, trainings: { attended: 0, total: 0 }, assessments,
})
const SEP = rated('2026-09-27', 5), OCT = rated('2026-10-25', 5)
const NEAR_POST: ReportObjective = { id: 'po-1', title: 'Attacks the near post on every cross', at_last_report: 'not_yet', now: 'some_progress' }

let frameOn = true
let november = rated('2026-11-29', 7)
let me = { id: '' }
let n = 0
const sent = () => [
  // September was sent again on 2 Oct, after the player opened it on 28 Sep: Updated.
  { evaluation_id: 'ev-sep', sent_at: '2026-10-02T09:00:00Z', note: '', report: report('2026-09-27', null, [SEP]) },
  { evaluation_id: 'ev-oct', sent_at: '2026-10-25T18:00:00Z', note: '', report: report('2026-10-25', '2026-09-27', [SEP, OCT]) },
  { evaluation_id: 'ev-nov', sent_at: '2026-11-29T18:00:00Z', note: 'Your pressing set the tone in every match.',
    report: report('2026-11-29', '2026-10-25', [SEP, OCT, november], [NEAR_POST]) },
]

beforeEach(() => {
  frameOn = true
  november = rated('2026-11-29', 7)
  me = { id: `player-700-${++n}` }
  signInAs(me)
  markOpened(me.id, me.id, 'report', 'ev-sep', Date.parse('2026-09-28T08:00:00Z'))
  markOpened(me.id, me.id, 'report', 'ev-oct', Date.parse('2026-10-26T08:00:00Z'))
  server.use(
    table('profiles', [{ id: 'p', user_id: me.id, role: 'player', full_name: 'Theodoros Zagorakis' }]),
    table('player_details', [{ current_club: null, age_group: 'U18' }]),
    table('squad_players', [{ id: 'sq-700', coach_user_id: 'coach-700', age_group: 'U18', status: 'active' }]),
    table('matches', []), table('coach_assessments', []), table('game_for_family', []), table('game_review_for_family', []),
    table('game_for_player', []), table('event_absences', []),
    table('report_for_player', sent()),
    rpcRows('child_events', []), rpcRows('child_training_attendance', [{ attended: 0, total: 0 }]), rpcRows('child_training_plan', []),
    rpc('family_training_history', () => []), rpc('get_player_invites_for_current_user', () => []),
    rpc('my_consent_status', () => ({ required: false, invited_parent: null })),
    rpc('family_feature_on', ({ p_feature }) => p_feature === 'family_look' || (p_feature === 'player_frame' && frameOn)),
    rpcRows('family_academy', [{ name: 'Trak Test Academy', logo_url: null }]),
    rpc('my_tasks', () => []),
    rpc('season_plan_for_player', () => [{
      squad_player_id: 'sq-700', squad: 'U18', coach_name: 'Otto Rehhagel', time_zone: 'Asia/Dubai', starts_on: '2026-08-01',
      ends_on: '2027-05-31', eval_every: 'month', eval_day: 0, last_evaluation_on: '2026-11-29', position: 'Midfielder', also_plays: [], roles: [],
      season_objectives: [], is_new: false, shared_at: '2026-08-01T10:00:00Z',
      objectives: [{ id: 'po-1', slot: 1, title: NEAR_POST.title, status: 'open', current: 'some_progress', supports: null,
        shared_at: '2026-08-02T10:00:00Z', history: [] }],
    }]),
  )
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear() })

const region = (name: string) => screen.findByRole('region', { name }, { timeout: 8000 })
const dialog = (name: string) => screen.findByRole('dialog', { name }, { timeout: 8000 })

describe('TRAK-700: Development › Reports in the player frame', () => {
  it('switch on: Development opens on Reports: newest first with month, date, band, New and Updated; the ladder; the key', async () => {
    renderApp('/player/development')
    const reports = await region('Reports')
    const rows = await within(reports).findAllByRole('link')
    expect(rows.map(r => r.getAttribute('href'))).toEqual(
      ['/player/development/reports/ev-nov', '/player/development/reports/ev-oct', '/player/development/reports/ev-sep'])
    expect(rows[0]).toHaveTextContent('November')
    expect(rows[0]).toHaveTextContent('29 Nov')
    expect(rows[0]).toHaveTextContent('Good')
    expect(within(rows[0]).getByText('New')).toBeInTheDocument()
    expect(rows[1]).toHaveTextContent('Steady')
    expect(within(rows[1]).queryByText(/^(New|Updated)$/)).toBeNull()
    expect(within(rows[2]).getByText('Updated')).toBeInTheDocument()

    const season = screen.getByRole('region', { name: 'Your season so far' })
    expect(within(season).getByRole('img', { name: 'Your overall level: Steady in September, Steady in October, Good in November' })).toBeInTheDocument()
    const key = screen.getByRole('region', { name: 'Bands' })
    expect(within(key).getAllByRole('listitem').map(item => item.textContent)).toEqual(['Exceptional', 'Good', 'Steady', 'Developing', 'Difficult'])

    // The sub-tabs: Reports is on; Objectives opens Objectives, which shows the same tabs.
    const tabs = screen.getByRole('radiogroup', { name: 'Development' })
    expect(within(tabs).getByRole('radio', { name: 'Reports' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(within(tabs).getByRole('radio', { name: 'Objectives' }))
    expect(await region('Your objectives')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/player/development/objectives')
    expect(within(screen.getByRole('radiogroup', { name: 'Development' })).getByRole('radio', { name: 'Objectives' })).toHaveAttribute('aria-checked', 'true')
  }, 20_000)

  it("a report's pop-up from its own link: the band and \"Up from\", six bands, the message, the objectives, a link to Objectives", async () => {
    renderApp('/player/development/reports/ev-nov')
    const nov = await dialog('November report')
    expect(nov).toHaveTextContent('Up from Steady in October')
    const level = within(nov).getByRole('region', { name: 'Your level' })
    for (const word of ['Overall', 'Work Rate', 'Tactical', 'Attitude', 'Technical', 'Physical', 'Coachability']) expect(within(level).getByText(word)).toBeInTheDocument()
    expect(within(level).getAllByText('Good')).toHaveLength(7)
    expect(within(nov).getByRole('region', { name: 'From your coach' })).toHaveTextContent('Your pressing set the tone in every match.')
    const objectives = within(nov).getByRole('region', { name: 'Your objectives in this report' })
    expect(within(objectives).getByText(NEAR_POST.title)).toBeInTheDocument()
    expect(within(objectives).getByText('Some progress')).toBeInTheDocument()
    expect(within(nov).getByRole('link', { name: 'Open my objectives' })).toHaveAttribute('href', '/player/development/objectives')
    // Showing it opens it: no longer New on this device.
    await waitFor(() => expect(wasOpened(me.id, me.id, 'report', 'ev-nov', '2026-11-29T18:00:00Z')).toBe(true))
  }, 20_000)

  it('the change line says down when the band fell', async () => {
    november = rated('2026-11-29', 3)
    server.use(table('report_for_player', sent()))
    renderApp('/player/development/reports/ev-nov')
    expect(await dialog('November report')).toHaveTextContent('Down from Steady in October')
  }, 20_000)

  it('the change line says the same, and nothing at the first report', async () => {
    renderApp('/player/development/reports/ev-oct')
    expect(await dialog('October report')).toHaveTextContent('Same as in September')
    cleanup()

    renderApp('/player/development/reports/ev-sep')
    const first = await dialog('September report')
    expect(await within(first).findByRole('region', { name: 'Your level' })).toHaveTextContent('Steady')
    expect(first).not.toHaveTextContent(/(Up from|Down from|Same as in)/)
    // The first report has no message and no objectives: neither part shows.
    expect(within(first).queryByRole('region', { name: 'From your coach' })).toBeNull()
    expect(within(first).queryByRole('region', { name: 'Your objectives in this report' })).toBeNull()
  }, 20_000)

  it("switch off: Development's routes open today's Home, and /player/report/<id> is today's page", async () => {
    frameOn = false
    renderApp('/player/development/reports/ev-nov')
    expect(await region('My season')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    cleanup()

    renderApp('/player/report/ev-nov')
    expect(await screen.findByRole('heading', { name: 'November report' }, { timeout: 8000 })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  }, 20_000)
})
