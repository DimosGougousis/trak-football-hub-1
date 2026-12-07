/**
 * TRAK-775 (Stats and Development 2/6, index TRAK-773): with player_frame and player_look on, Development opens on
 * Objectives and its tabs are Objectives, then Reports. Switch off (look): Development opens on Reports, tabs Reports,
 * then Objectives, as TRAK-700 built it. Test people are footballers.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import { renderApp } from '../../../../tests/support/render-app'
import { signInAs } from '../../../../tests/support/session'
import { server } from '../../../../tests/msw/server'
import { table, rpc, rpcRows } from '../../../../tests/msw/supabase'

const PLAN = {
  squad_player_id: 'sq-775', squad: 'U16', coach_name: 'Xabi Alonso', time_zone: 'Europe/London', starts_on: '2026-08-01',
  ends_on: '2027-05-31', eval_every: 'month', eval_day: 0, last_evaluation_on: '2026-11-29', position: 'Midfielder', also_plays: [], roles: [],
  season_objectives: [], is_new: false, shared_at: '2026-08-01T10:00:00Z',
  objectives: [{ id: 'Press first', slot: 1, title: 'Press first', status: 'open', current: 'on_track', supports: null, history: [] }],
}

let n = 0
function backend(look: boolean) {
  const me = { id: `player-775-${++n}` }
  signInAs(me)
  const on = ['family_look', 'player_frame', ...(look ? ['player_look'] : [])]
  server.use(
    table('profiles', [{ id: 'p', user_id: me.id, role: 'player', full_name: 'Jamal Musiala' }]),
    table('player_details', [{ current_club: null, age_group: 'U16' }]),
    table('squad_players', [{ id: 'sq-775', coach_user_id: 'coach-775', age_group: 'U16', status: 'active' }]),
    table('matches', []), table('coach_assessments', []), table('game_for_family', []), table('game_review_for_family', []),
    table('game_for_player', []), table('event_absences', []), table('report_for_player', []),
    rpcRows('child_events', []), rpcRows('child_training_attendance', [{ attended: 0, total: 0 }]), rpcRows('child_training_plan', []),
    rpc('family_training_history', () => []), rpc('get_player_invites_for_current_user', () => []),
    rpc('my_consent_status', () => ({ required: false, invited_parent: null })),
    rpc('family_feature_on', ({ p_feature }) => on.includes(p_feature as string)),
    rpcRows('family_academy', [{ name: 'Crescent Park', logo_url: null }]),
    rpc('my_tasks', () => []), rpc('season_plan_for_player', () => [PLAN]),
  )
}

afterEach(() => { cleanup(); localStorage.clear() })

const tabs = async () => (await screen.findAllByRole('radio', {}, { timeout: 8000 })).map(r => [r.textContent, r.getAttribute('aria-checked')])

describe('TRAK-775: Development with the look on', () => {
  it('opens on Objectives, with Objectives first and Reports second', async () => {
    backend(true)
    renderApp('/player/development')
    await waitFor(() => expect(window.location.pathname).toBe('/player/development/objectives'), { timeout: 8000 })
    expect(await tabs()).toEqual([['Objectives', 'true'], ['Play It Right', 'false'], ['Reports', 'false']])
    expect(await screen.findByText('Press first')).toBeInTheDocument()
  }, 20_000)

  it('Reports keeps the same order of tabs', async () => {
    backend(true)
    renderApp('/player/development/reports')
    expect(await tabs()).toEqual([['Objectives', 'false'], ['Play It Right', 'false'], ['Reports', 'true']])
  }, 20_000)
})

describe('TRAK-775: look off', () => {
  it('opens on Reports, with Reports first, as before', async () => {
    backend(false)
    renderApp('/player/development')
    expect(await tabs()).toEqual([['Reports', 'true'], ['Objectives', 'false']])
    expect(window.location.pathname).toBe('/player/development')
  }, 20_000)
})
