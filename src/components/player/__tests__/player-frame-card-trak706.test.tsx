/**
 * TRAK-706 (Player frame 11/14, index TRAK-690): with the player_frame switch on, My card's front follows the latest
 * report (Level, its overall band, and the six categories) with the academy, season, face, name, position, shirt number
 * and squad. "Your card was updated" shows once, the first visit after a new report changes the level, and never when
 * the level stayed the same. Test people are footballers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../../../../tests/support/render-app'
import { signInAs } from '../../../../tests/support/session'
import { server } from '../../../../tests/msw/server'
import { table, rpc, rpcRows } from '../../../../tests/msw/supabase'

const rated = (day: string, score: number) => ({ id: `a-${day}`, day,
  work_rate: score, tactical: score, attitude: score, technical: score, physical: score, coachability: score })
const report = (report_day: string, last_report_day: string | null, assessments: unknown[]) => ({
  squad_player_id: 'sq-706', player_name: 'Rivaldo', squad: 'U18', season_starts_on: '2026-08-01', period_from: last_report_day ?? '2026-08-01',
  report_day, last_report_day, before_season: null, assessments, matches: [], objectives: [], trainings: { attended: 0, total: 0 },
})
const OCT = rated('2026-10-25', 5)
/** October's report, then November's at `score` (7 is Good, up from October's Steady; 5 stays Steady). */
const sent = (score: number) => [
  { evaluation_id: 'ev-oct', sent_at: '2026-10-25T18:00:00Z', note: '', report: report('2026-10-25', null, [OCT]) },
  { evaluation_id: 'ev-nov', sent_at: '2026-11-29T18:00:00Z', note: '', report: report('2026-11-29', '2026-10-25', [OCT, rated('2026-11-29', score)]) },
]

let me = { id: '' }
let n = 0
function backend(reports: Record<string, unknown>[]) {
  server.use(
    table('profiles', [{ id: 'p', user_id: me.id, role: 'player', full_name: 'Rivaldo' }]),
    table('player_details', [{ current_club: null, age_group: 'U18' }]),
    table('squad_players', [{ id: 'sq-706', coach_user_id: 'coach-706', age_group: 'U18', status: 'active', shirt_number: 10 }]),
    table('recognition_awards', []), // TRAK-747: My card reads the player's awards
    table('matches', []), table('coach_assessments', []), table('game_for_family', []), table('game_review_for_family', []),
    table('game_for_player', []), table('event_absences', []), table('report_for_player', reports),
    rpcRows('matches_for_player', []),
    rpcRows('child_events', []), rpcRows('child_training_attendance', [{ attended: 5, total: 6 }]), rpcRows('child_training_plan', []),
    rpc('family_training_history', () => []), rpc('get_player_invites_for_current_user', () => []),
    rpc('my_consent_status', () => ({ required: false, invited_parent: null })),
    rpc('family_feature_on', ({ p_feature }) => p_feature === 'family_look' || p_feature === 'player_frame'),
    rpcRows('family_academy', [{ name: 'Trak Test Academy', logo_url: null }]),
    rpc('my_tasks', () => []),
    rpc('season_plan_for_player', () => [{
      squad_player_id: 'sq-706', squad: 'U18', coach_name: 'Felipe Scolari', time_zone: 'Asia/Dubai', starts_on: '2026-08-01',
      ends_on: '2027-05-31', eval_every: 'month', eval_day: 0, last_evaluation_on: '2026-11-29', position: 'Attacker', also_plays: [], roles: [],
      season_objectives: [], objectives: [], is_new: false, shared_at: '2026-08-01T10:00:00Z',
    }]),
  )
}

beforeEach(() => {
  me = { id: `player-706-${++n}` }
  signInAs(me)
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear() })

const front = () => screen.findByRole('region', { name: 'Your card, front' }, { timeout: 8000 })
/** A CategoryBar's label and band word, read together ("LevelGood"). */
const bar = (card: HTMLElement, label: string) => within(card).getByText(label).parentElement?.textContent

describe('TRAK-706: My card in the player frame', () => {
  it('a new report that changes the level: "Your card was updated" once, then the card from that latest report', async () => {
    backend(sent(7))
    renderApp('/player/card')
    expect(await screen.findByRole('heading', { name: 'Your card was updated' }, { timeout: 8000 })).toBeInTheDocument()
    expect(screen.getByText('Up from Steady in October')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Your card, front' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'See my card' }))

    const card = await front()
    expect(bar(card, 'Level')).toBe('LevelGood')
    expect(bar(card, 'Tactical')).toBe('TacticalGood')
    expect(card).toHaveTextContent('Trak Test Academy')
    expect(card).toHaveTextContent('2026/27')
    expect(card).toHaveTextContent('Rivaldo')
    expect(card).toHaveTextContent('Attacker, #10, U18')
    expect(screen.getByRole('link', { name: /Read the report behind it/ })).toHaveAttribute('href', '/player/development/reports/ev-nov')

    // The next visit, on this device: the card straight away.
    cleanup()
    renderApp('/player/card')
    expect(bar(await front(), 'Level')).toBe('LevelGood')
    expect(screen.queryByRole('heading', { name: 'Your card was updated' })).toBeNull()
  }, 20_000)

  it('a new report at the same level: the card straight away', async () => {
    backend(sent(5))
    renderApp('/player/card')
    expect(bar(await front(), 'Level')).toBe('LevelSteady')
    expect(screen.queryByRole('heading', { name: 'Your card was updated' })).toBeNull()
  }, 15_000)
})
