import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { atMorningToday } from '../../../../tests/support/clock'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '../../../../tests/support/render-app'
import { signInAs } from '../../../../tests/support/session'
import { server } from '../../../../tests/msw/server'
import { table, rpc, SUPABASE_URL } from '../../../../tests/msw/supabase'
import { localTodayISO, toInstant } from '@/lib/event-time'
import { SIDE_MENU_QUERY } from '@/lib/side-menu-screen'

/**
 * TRAK-658 (live run, 30 Nov): on a laptop, Events' smaller pop-ups (Cancel event, Publish/Delete for a weekly
 * series and four more) rose from the bottom like a phone's, and Escape left them open with focus behind them.
 * A laptop now gets the centred pop-up New event is; a phone keeps the sheet. Escape closes without saving.
 */
const COACH = { id: 'coach-658' }
const today = localTodayISO()
const row = (over: Record<string, unknown>) => ({
  coach_user_id: COACH.id, event_type: 'training', starts_at: toInstant(today, '17:00'), ends_at: null,
  event_date: today, start_time: '17:00:00', venue: 'Academy Pitch 2', opponent: null, notes: null,
  published: true, source: 'manual', meet_time: null, kit: null, home_away: null, status: 'scheduled',
  cancel_reason: null, series_id: null, ...over,
})

const realMatchMedia = window.matchMedia
const screenIs = (laptop: boolean) => {
  window.matchMedia = ((query: string) => ({ ...realMatchMedia(query), matches: laptop && query === SIDE_MENU_QUERY })) as typeof window.matchMedia
}
let writes = 0

afterEach(() => { cleanup(); window.matchMedia = realMatchMedia; vi.useRealTimers() })
beforeEach(() => {
  writes = 0
  atMorningToday()
  signInAs(COACH)
  server.use(
    table('profiles', [{ id: 'p', user_id: COACH.id, role: 'coach', full_name: 'Coach', invite_code: 'ABCD' }]),
    http.get(`${SUPABASE_URL}/rest/v1/coach_calendar_events`, () => HttpResponse.json([
      row({ id: 'one-1', title: 'Finishing' }),
      row({ id: 'wk-1', title: 'Weekly', published: false, series_id: 'series-1', starts_at: toInstant(today, '19:00'), start_time: '19:00:00' }),
    ])),
    http.patch(`${SUPABASE_URL}/rest/v1/coach_calendar_events`, () => { writes++; return HttpResponse.json([]) }),
    table('coach_sessions', []),
    table('squad_players', []),
    rpc('feature_on', () => true),
  )
})

describe('TRAK-658: Events pop-ups on a laptop and a phone', () => {
  for (const [link, name] of [['cancel=one-1', 'Cancel event'], ['publish=wk-1', 'Publish event']] as const) {
    it(`${name}: a centred pop-up on a laptop; focus inside; Escape closes it without saving`, async () => {
      screenIs(true)
      renderApp(`/coach/schedule?${link}`)
      const dialog = await screen.findByRole('dialog', { name })
      expect(dialog).toHaveClass('rounded-2xl')
      expect(dialog).not.toHaveClass('rounded-t-2xl')
      expect(dialog.parentElement).toHaveClass('items-center')
      await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement))

      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('dialog', { name })).toBeNull())
      expect(writes).toBe(0)
    })

    it(`${name}: a phone keeps the bottom sheet, and Escape closes it`, async () => {
      screenIs(false)
      renderApp(`/coach/schedule?${link}`)
      const dialog = await screen.findByRole('dialog', { name })
      expect(dialog).toHaveClass('rounded-t-2xl')
      expect(dialog.parentElement).toHaveClass('items-end')
      await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement))

      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('dialog', { name })).toBeNull())
    })
  }
})
