/**
 * TRAK-645: an event's page marks the bottom menu's tab for its kind. A training's page marked Matches (live check,
 * 29 Nov). Now: a training marks Trainings, a match (or a tournament) Matches, any other event Home.
 * Test people are named after footballers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, within } from '@testing-library/react'
import { renderApp } from '../../../../tests/support/render-app'
import { signInAs } from '../../../../tests/support/session'
import { server } from '../../../../tests/msw/server'
import { rpc, rpcRows, table } from '../../../../tests/msw/supabase'

const PLAYER = { id: 'tab-player' }
const today = new Date().toLocaleDateString('en-CA')
const event = (id: string, event_type: string) => ({ id, event_type, title: `A ${event_type}`, event_date: today,
  start_time: '23:30:00', status: 'scheduled', sequence: 1, updated_at: '2026-11-26T09:00:00Z', opponent: null })

beforeEach(() => {
  signInAs(PLAYER)
  server.use(
    table('profiles', [{ user_id: PLAYER.id, role: 'player', full_name: 'Paolo Maldini' }]),
    table('player_details', [{ position: 'Defender', current_club: 'Rehearsal FC', age_group: 'U18' }]),
    table('squad_players', [{ id: 'squad-1', coach_user_id: 'coach-1' }]), table('coach_assessments', []),
    table('coach_shared_feedback', []), table('game_for_family', []), table('game_for_player', []),
    table('game_review_for_family', []), table('game_review_for_player', []), table('game_lineup_for_players', []),
    table('matches', []), table('event_absences', []),
    rpcRows('season_plan_for_player', []), rpcRows('family_academy', [{ name: 'Rehearsal FC', logo_url: null }]),
    rpcRows('child_training_attendance', []), rpcRows('child_training_plan', []),
    rpc('get_player_invites_for_current_user', () => []),
    rpc('my_consent_status', () => ({ required: false, invited_parent: null })),
    rpc('family_feature_on', ({ p_feature }) => p_feature === 'family_look'),
    rpc('my_tasks', () => []),
  )
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('TRAK-645: an event\'s page marks the tab for its kind', { timeout: 20_000 }, () => {
  for (const [type, tab] of [['training', 'Trainings'], ['match', 'Matches'], ['tournament', 'Matches'], ['other', 'Home']] as const) {
    it(`a ${type} marks ${tab}`, async () => {
      // The page reads one event by id (maybeSingle); the helper ignores the id filter, so only this one is served.
      server.use(rpcRows('child_events', [event(`ev-${type}`, type)]))
      renderApp(`/player/event/ev-${type}`)
      await screen.findAllByText(`A ${type}`, {}, { timeout: 5000 })
      // The bottom menu, not a match page's own tabs.
      const bar = await screen.findByRole('tablist', { name: 'Player' })
      expect(within(bar).getByRole('tab', { selected: true })).toHaveAccessibleName(tab)
    })
  }
})
