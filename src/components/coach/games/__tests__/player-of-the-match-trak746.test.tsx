/**
 * TRAK-746 (Awards 3/5, index TRAK-743): Player of the match on a played match's Evaluation tab, once the evaluation is
 * published (Tarek, 5 Dec: not on a draft), where the academy's awards switch is on. The coach selects one of the players in the match; the card then says
 * who, and Change moves the same award (one per match). Switch off: the match page is as today. Test people are named
 * after footballers.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '../../../../../tests/support/render-app'
import { signInAs } from '../../../../../tests/support/session'
import { server } from '../../../../../tests/msw/server'
import { table, rpc, SUPABASE_URL } from '../../../../../tests/msw/supabase'

const phoneTZ = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Dubai' })
afterAll(() => { process.env.TZ = phoneTZ })

const MINUTE = 60_000
let n = 0
let COACH = { id: 'coach-746' }

/** A Dubai match that kicked off two hours ago and lasted 90 minutes. */
function game() {
  const kickOff = Date.now() - 120 * MINUTE
  const at = new Date(kickOff + 4 * 60 * MINUTE).toISOString()
  return {
    id: 'g1', coach_user_id: COACH.id, squad: 'U16', title: 'vs Parkview Athletic', event_type: 'match', published: true, status: 'scheduled',
    starts_at: new Date(kickOff).toISOString(), ends_at: new Date(kickOff + 90 * MINUTE).toISOString(), created_at: '2026-10-20T08:00:00Z',
    event_date: at.slice(0, 10), start_time: at.slice(11, 19), end_time: null, meet_time: null, competition: 'league',
    opponent: 'Parkview Athletic', home_away: 'home', venue: 'Rehearsal Park', kit: null, kit_snapshot: null,
    family_note: null, notes: null, series_id: null, training_themes: [], cancel_reason: null,
  }
}
const child = (id: string, name: string, shirt: number) =>
  ({ id, coach_user_id: COACH.id, player_name: name, age_group: 'U16', status: 'active', shirt_number: shirt, position: 'Midfielder', created_at: '2026-10-01T08:00:00Z' })
const PLAN = {
  event_id: 'g1', strength: 'similar', their_formation: '4-3-3', key_players: [], scouting: '', format: 11, formation: '4-4-2',
  goals: [{ title: 'Win the second ball', looks_like: '' }], created_at: '2026-10-27T09:00:00Z', updated_at: '2026-10-27T09:00:00Z',
}
// The line-up: Dellas and Zagorakis start; Karagounis isn't in it.
const LINE_UP = [
  { event_id: 'g1', squad_player_id: 'zagorakis', role: 'starter', slot: 4, job: '', note: '', context: [], expectation: 'usual' },
  { event_id: 'g1', squad_player_id: 'dellas', role: 'starter', slot: 2, job: '', note: '', context: [], expectation: 'usual' },
  { event_id: 'g1', squad_player_id: 'karagounis', role: 'out', slot: null, job: '', note: '', context: [], expectation: 'usual' },
]
const EVALUATION = { our_score: 2, their_score: 1, goals: [{ scorer: 'zagorakis', assist: null }, { scorer: null, assist: null }],
  how_they_scored: '', plan_worked: ['worked'], saved_at: '2026-10-28T17:40:00Z', published_at: '2026-10-28T18:00:00Z' as string | null }

let awardsOn: boolean
let awards: Record<string, unknown>[]
let writes: { method: string; url: string; body: Record<string, unknown> }[]
let evaluation: typeof EVALUATION | null
let blocked: string[]

beforeEach(() => {
  COACH = { id: `coach-746-${++n}` }
  signInAs(COACH)
  awardsOn = true
  blocked = []
  awards = []
  writes = []
  evaluation = EVALUATION
  server.use(
    table('profiles', [{ id: 'p', user_id: COACH.id, role: 'coach', full_name: 'Otto Rehhagel', invite_code: 'ABCD' }]),
    table('coach_details', [{ user_id: COACH.id, coach_role: 'Head Coach', team: 'U16', organization_id: 'org-1' }]),
    table('organizations', [{ id: 'org-1', name: 'Rehearsal FC', logo_url: null }]),
    table('squad_players', [child('zagorakis', 'Theodoros Zagorakis', 7), child('dellas', 'Traianos Dellas', 5), child('karagounis', 'Giorgos Karagounis', 10)]),
    table('squad_player_profiles', []), table('event_confirmations', []), table('event_absences', []),
    rpc('coach_squad_player_consent_required', () => false),
    rpc('coach_squad_players_awards_blocked', () => blocked),
    table('coach_assessments', []), table('coach_sessions', []), table('session_attendance', []), table('notification_settings', []),
    table('training_plans', []), rpc('game_plan_changes', () => []),
    rpc('feature_on', ({ p_feature }) => p_feature !== 'awards' || awardsOn),
    table('coach_calendar_events', [game()]),
    table('game_plans', [PLAN]),
    table('game_plan_players', LINE_UP),
    table('game_shares', [{ id: 1, event_id: 'g1', shared_at: '2026-10-27T15:30:00Z', changed: 0 }]),
    http.get(`${SUPABASE_URL}/rest/v1/game_evaluations`, () => HttpResponse.json(evaluation ? [evaluation] : [])),
    table('game_evaluation_players', [
      { squad_player_id: 'zagorakis', played: true, did_job: 'yes', against_expectation: 'met' },
      { squad_player_id: 'dellas', played: true, did_job: 'yes', against_expectation: 'met' }]),
    table('game_evaluation_notes', []),
    http.get(`${SUPABASE_URL}/rest/v1/recognition_awards`, () => HttpResponse.json(awards)),
    http.post(`${SUPABASE_URL}/rest/v1/recognition_awards`, async ({ request }) => {
      const body = await request.json() as Record<string, unknown>
      writes.push({ method: 'POST', url: request.url, body })
      awards = [{ id: 'aw-1', squad_player_id: body.squad_player_id, squad_players: { player_name: name(body.squad_player_id) } }]
      return HttpResponse.json([{ id: 'aw-1' }], { status: 201 })
    }),
    http.patch(`${SUPABASE_URL}/rest/v1/recognition_awards`, async ({ request }) => {
      const body = await request.json() as Record<string, unknown>
      writes.push({ method: 'PATCH', url: request.url, body })
      awards = [{ id: 'aw-1', squad_player_id: body.squad_player_id, squad_players: { player_name: name(body.squad_player_id) } }]
      return HttpResponse.json([{ id: 'aw-1' }])
    }),
  )
})
afterEach(() => cleanup())

const name = (id: unknown) => ({ zagorakis: 'Theodoros Zagorakis', dellas: 'Traianos Dellas' } as Record<string, string>)[id as string]
const card = () => screen.findByRole('region', { name: 'Player of the match' }, { timeout: 8000 })
async function select(region: HTMLElement, option: string) {
  const user = userEvent.setup()
  await user.click(within(region).getByRole('combobox', { name: 'Player' }))
  await user.click(await screen.findByRole('option', { name: option }))
}

describe('TRAK-746: Player of the match on the Evaluation tab', { timeout: 30_000 }, () => {
  it('picks a player from the match: the award names the match, and the card says who', async () => {
    renderApp('/coach/matches/g1?tab=evaluation')
    const region = await card()
    // A player first.
    await userEvent.click(within(region).getByRole('button', { name: 'Give award' }))
    expect(await within(region).findByRole('alert')).toHaveTextContent('Select a player.')
    // The players in the match: the line-up, in its order.
    await userEvent.click(within(region).getByRole('combobox', { name: 'Player' }))
    expect((await screen.findAllByRole('option')).map(o => o.textContent)).toEqual(['Traianos Dellas', 'Theodoros Zagorakis'])
    await userEvent.click(screen.getByRole('option', { name: 'Theodoros Zagorakis' }))
    await userEvent.click(within(region).getByRole('button', { name: 'Give award' }))
    await waitFor(() => expect(writes.map(w => [w.method, w.body])).toEqual([['POST', { coach_user_id: COACH.id, coach_name_snapshot: 'Otto Rehhagel',
      squad_player_id: 'zagorakis', award_type: 'player_of_match', event_id: 'g1' }]]))
    expect(await within(region).findByText('Theodoros Zagorakis')).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: 'Change' })).toBeInTheDocument()
    expect(within(region).queryByRole('combobox')).toBeNull()
  })

  it('Change moves the same award to another player, never a second one', async () => {
    awards = [{ id: 'aw-1', squad_player_id: 'dellas', squad_players: { player_name: 'Traianos Dellas' } }]
    renderApp('/coach/matches/g1?tab=evaluation')
    const region = await card()
    expect(await within(region).findByText('Traianos Dellas')).toBeInTheDocument()
    await userEvent.click(within(region).getByRole('button', { name: 'Change' }))
    await select(region, 'Theodoros Zagorakis')
    await userEvent.click(within(region).getByRole('button', { name: 'Give award' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].method).toBe('PATCH')
    expect(new URL(writes[0].url).searchParams.get('id')).toBe('eq.aw-1')
    expect(writes[0].body).toEqual({ squad_player_id: 'zagorakis' })
    expect(await within(region).findByText('Theodoros Zagorakis')).toBeInTheDocument()
  })

  it('TRAK-767: doesn\'t offer a player whose family hasn\'t said yes to awards', async () => {
    blocked = ['dellas']
    renderApp('/coach/matches/g1?tab=evaluation')
    const region = await card()
    await userEvent.click(within(region).getByRole('combobox', { name: 'Player' }))
    expect((await screen.findAllByRole('option')).map(o => o.textContent)).toEqual(['Theodoros Zagorakis'])
  })

  it('says so when the database refuses, and keeps the card', async () => {
    server.use(http.post(`${SUPABASE_URL}/rest/v1/recognition_awards`, () =>
      HttpResponse.json({ code: '23505', message: 'duplicate key value violates unique constraint' }, { status: 409 })))
    renderApp('/coach/matches/g1?tab=evaluation')
    const region = await card()
    await select(region, 'Traianos Dellas')
    await userEvent.click(within(region).getByRole('button', { name: 'Give award' }))
    await waitFor(() => expect(within(region).getByRole('alert')).toHaveTextContent('Couldn\'t save Player of the match. Try again.'))
    expect(within(region).getByRole('combobox', { name: 'Player' })).toBeInTheDocument()
  })

  it.each([['a saved draft', { ...EVALUATION, published_at: null }], ['nothing saved', null]])('not before publishing: %s', async (_case, saved) => {
    evaluation = saved
    renderApp('/coach/matches/g1?tab=evaluation')
    expect(await screen.findByRole('button', { name: 'Next: Player evaluation' }, { timeout: 8000 })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Player of the match' })).toBeNull()
  })

  it('switch off: the match page is as today', async () => {
    awardsOn = false
    renderApp('/coach/matches/g1?tab=evaluation')
    expect(await screen.findByText('Published to 2 players and their families. The loop is closed.', {}, { timeout: 8000 })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Player of the match' })).toBeNull()
  })
})
