/**
 * TRAK-652: on a laptop, a player's event page sat under Matches in the side menu and the top bar's trail, whatever
 * the event (seen 30 Nov, fixing TRAK-649). Now it follows TRAK-645's rule, as the phone's bottom menu does: a training
 * sits under Trainings, a match or a tournament under Matches, any other event under Home.
 * Test people are named after footballers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { renderApp } from '../../../../tests/support/render-app'
import { signInAs } from '../../../../tests/support/session'
import { server } from '../../../../tests/msw/server'
import { rpc, rpcRows, table } from '../../../../tests/msw/supabase'
import { SIDE_MENU_QUERY } from '@/lib/side-menu-screen'

const PLAYER = { id: 'laptop-tab-player' }
const realMatchMedia = window.matchMedia
const today = new Date().toLocaleDateString('en-CA')
const event = (id: string, event_type: string) => ({ id, event_type, title: `A ${event_type}`, event_date: today,
  start_time: '23:30:00', status: 'scheduled', sequence: 1, updated_at: '2026-11-26T09:00:00Z', opponent: null })

beforeEach(() => {
  window.matchMedia = ((query: string) => ({ ...realMatchMedia(query), matches: query === SIDE_MENU_QUERY })) as typeof window.matchMedia
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1440)
  signInAs(PLAYER)
  server.use(
    table('profiles', [{ user_id: PLAYER.id, role: 'player', full_name: 'Paolo Maldini' }]),
    table('player_details', [{ position: 'Defender', current_club: 'Rehearsal FC', age_group: 'U18' }]),
    table('squad_players', [{ id: 'squad-1', coach_user_id: 'coach-1' }]), table('coach_assessments', []),
    table('coach_shared_feedback', []), table('game_for_family', []), table('game_for_player', []),
    table('game_review_for_family', []), table('game_review_for_player', []), table('game_lineup_for_players', []),
    table('matches', []), table('event_absences', []),
    rpcRows('season_plan_for_player', []), rpcRows('family_academy', [{ name: 'Rehearsal FC', logo_url: null }]),
    rpcRows('child_training_attendance', []), rpcRows('child_training_plan', []), rpc('family_training_history', () => []),
    rpc('get_player_invites_for_current_user', () => []),
    rpc('my_consent_status', () => ({ required: false, invited_parent: null })),
    rpc('family_feature_on', ({ p_feature }) => p_feature === 'family_look'),
    rpc('my_tasks', () => []),
  )
})
afterEach(() => { cleanup(); window.matchMedia = realMatchMedia; vi.restoreAllMocks(); delete document.documentElement.dataset.layout })

describe("TRAK-652: on a laptop, an event's page sits under its own tab", { timeout: 20_000 }, () => {
  for (const [type, tab, href] of [['training', 'Trainings', '/player/trainings'], ['match', 'Matches', '/player/matches'],
    ['tournament', 'Matches', '/player/matches'], ['other', 'Home', '/player/home']] as const) {
    it(`a ${type}: ${tab} in the side menu and the trail`, async () => {
      server.use(rpcRows('child_events', [event(`ev-${type}`, type)]))
      renderApp(`/player/event/ev-${type}`)
      const menu = await screen.findByRole('navigation', { name: 'Trak' }, { timeout: 5000 })
      // On a laptop the top bar (the frame's <header>) is the trail; its last crumb is the page's title once the event loads.
      const trail = await waitFor(() => {
        const top = screen.getAllByRole('navigation', { name: 'Breadcrumb' }).find(nav => nav.closest('header'))
        expect(top).toHaveTextContent(`A ${type}`)
        return top!
      }, { timeout: 5000 })
      expect(within(trail).getByRole('link', { name: tab })).toHaveAttribute('href', href)
      expect(within(menu).getByRole('button', { name: new RegExp(`^${tab}`) })).toHaveAttribute('aria-current', 'page')
    })
  }
})
