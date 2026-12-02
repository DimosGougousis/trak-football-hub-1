import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { atMorningToday } from '../../../../tests/support/clock'
import { screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '../../../../tests/support/render-app'
import { signInAs } from '../../../../tests/support/session'
import { server } from '../../../../tests/msw/server'
import { table, rpc, SUPABASE_URL } from '../../../../tests/msw/supabase'
import { localTodayISO, toInstant } from '@/lib/event-time'

/**
 * Live check, 29 Nov: on Events, an event's sheet sends Edit and Cancel to Events' own forms while the sheet is still
 * open. The open sheet blocks every tap outside itself, so the form showed but nothing in it could be tapped.
 * Events now closes the sheet when it opens the form.
 */
const COACH = { id: 'coach-taps' }
const today = localTodayISO()
const ROW = {
  id: 'ev-1', coach_user_id: COACH.id, event_type: 'training', title: 'Finishing', starts_at: toInstant(today, '17:00'),
  ends_at: null, event_date: today, start_time: '17:00:00', end_time: null, venue: 'Academy Pitch 2', opponent: null,
  notes: null, published: true, source: 'manual', meet_time: null, kit: null, home_away: null, status: 'scheduled',
  cancel_reason: null, series_id: null, squad: null, sequence: 1, updated_at: toInstant(today, '08:00'),
}

afterEach(() => vi.useRealTimers())
beforeEach(() => {
  atMorningToday()
  signInAs(COACH)
  server.use(
    table('profiles', [{ id: 'p', user_id: COACH.id, role: 'coach', full_name: 'Coach', invite_code: 'ABCD' }]),
    // The list asks for many rows; the sheet asks for one by id (maybeSingle).
    http.get(`${SUPABASE_URL}/rest/v1/coach_calendar_events`, ({ request }) =>
      new URL(request.url).searchParams.get('id') === 'eq.ev-1' ? HttpResponse.json(ROW) : HttpResponse.json([ROW])),
    table('coach_sessions', []),
    table('squad_players', []),
    table('event_absences', []),
    table('coach_details', []),
    table('game_evaluations', []),
    table('squad_player_profiles', []),
    table('training_notes', []),
    rpc('feature_on', () => true),
  )
})

describe('Events: the event sheet\'s Edit and Cancel open forms that can be tapped', () => {
  it('Cancel event closes the sheet, so the form takes taps', async () => {
    const user = userEvent.setup()
    renderApp('/coach/schedule')
    await user.click(await screen.findByRole('button', { name: 'Finishing' }))
    const sheet = await screen.findByRole('dialog', { name: /Finishing/ })
    await user.click(await within(sheet).findByRole('button', { name: 'Cancel event' }))
    expect(await screen.findByRole('dialog', { name: 'Cancel event' })).toBeInTheDocument()
    // The sheet's modal layer sets pointer-events: none on <body>; with it gone, the page takes taps again.
    await waitFor(() => expect(document.body.style.pointerEvents).not.toBe('none'))
    expect(screen.queryByRole('dialog', { name: /Finishing/ })).toBeNull()
  })

  // TRAK-689: Edit event leaves for the event's own page, where its details are changed.
  it("Edit event opens the event's own page", async () => {
    const user = userEvent.setup()
    renderApp('/coach/schedule')
    await user.click(await screen.findByRole('button', { name: 'Finishing' }))
    const sheet = await screen.findByRole('dialog', { name: /Finishing/ })
    await user.click(await within(sheet).findByRole('button', { name: 'Edit event' }))
    await waitFor(() => expect(window.location.pathname).toMatch(/^\/coach\/(events|training)\/ev-1$/))
  })
})
