import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { PlayerAlertsBell } from '@/components/player/PlayerAlertsBell'
import type { NewsItem } from '@/lib/games/news'
import type { PlayerEvent } from '@/lib/player-events'

/**
 * TRAK-682 (Kostas, 1 Dec live look): in the bell, "Read evaluation" beside Mark read and Dismiss didn't fit on one
 * line, so Dismiss wrapped. The bell's button now says "Read"; the title already says the coach evaluated the match.
 * A screen reader still hears "Read evaluation".
 */

afterEach(cleanup)
const match: PlayerEvent = {
  id: 'parkview', kind: 'match', title: 'League', date: '2026-11-14', time: '11:00', meetTime: null, venue: 'Rehearsal Park',
  kit: null, opponent: 'Parkview Athletic U16', homeAway: 'home', status: 'scheduled', cancelReason: null, sequence: 1,
  updatedAt: null, familyNote: null,
}
const review: NewsItem = { kind: 'review', eventId: 'parkview', at: '2026-11-15T15:00:00Z', event: match, role: 'starter',
  coachName: 'Alex Ferguson', score: [2, 1] }

describe('TRAK-682: the bell says "Read" for a match evaluation', () => {
  it('shows "Read", named "Read evaluation" for a screen reader', async () => {
    render(<MemoryRouter><PlayerAlertsBell userId="player-1" events={[]} news={[review]} /></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: /^Alerts/ }))
    const panel = await screen.findByRole('dialog', { name: 'Alerts' })
    await userEvent.click(within(panel).getByRole('button', { name: /^Coach Alex Ferguson evaluated your match, .*Show details$/ }))
    const read = within(panel).getByRole('button', { name: 'Read evaluation' })
    expect(read).toHaveTextContent(/^Read$/)
  })
})
