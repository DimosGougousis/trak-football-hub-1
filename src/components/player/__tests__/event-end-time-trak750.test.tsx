import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { EventDetails } from '../EventDetails'
import { toPlayerEvent, type PlayerEvent } from '@/lib/player-events'

/**
 * TRAK-750 (Imad, 4 Dec): an event shows its end time. The coach sets the length when creating it, and child_events()
 * now returns the stored end (ends_at). The end is the start plus that length, on the start's own clock.
 */

afterEach(cleanup)

const row = (over: Record<string, unknown> = {}) => ({
  id: 'ev-1', event_type: 'training', title: 'Pressing triggers', event_date: '2054-11-02', start_time: '20:00',
  starts_at: '2054-11-02T16:00:00Z', ends_at: '2054-11-02T17:30:00Z', venue: 'Pitch 2', ...over,
})
const plus = (hhmm: string, minutes: number) => {
  const at = (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) + minutes) % 1440
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`
}
const time = () => within(screen.getByRole('list', { name: 'Event details' })).getAllByRole('listitem')
  .map(li => [...li.children].map(c => c.textContent)).find(([label]) => label === 'Time')?.[1]

describe('TRAK-750: an event shows its end time', () => {
  it('reads the end as the start plus the length, on the start\'s clock', () => {
    const event = toPlayerEvent(row())!
    expect(event.endTime).toBe(plus(event.time!, 90))
  })

  it('keeps the length across midnight', () => {
    const event = toPlayerEvent(row({ ends_at: '2054-11-02T20:30:00Z' }))!
    expect(event.endTime).toBe(plus(event.time!, 270))
  })

  it('has no end with no end stored, no start time, or a length of a day or more', () => {
    expect(toPlayerEvent(row({ ends_at: null }))!.endTime).toBeNull()
    expect(toPlayerEvent(row({ start_time: null, starts_at: null }))!.endTime).toBeNull()
    expect(toPlayerEvent(row({ ends_at: '2054-11-03T16:00:00Z' }))!.endTime).toBeNull()
  })

  it('says "10:00–11:30" in the event\'s facts, and the start only without an end', () => {
    const match: PlayerEvent = {
      id: 'ev-2', kind: 'match', title: null, date: '2054-11-07', time: '10:00', meetTime: null, venue: 'Main pitch',
      kit: null, opponent: 'Harbour Athletic', homeAway: 'home', status: 'scheduled', cancelReason: null, sequence: 1,
      updatedAt: null, familyNote: null, endTime: '11:30',
    }
    render(<EventDetails event={match} />)
    expect(time()).toBe('10:00–11:30')
    cleanup()
    render(<EventDetails event={{ ...match, endTime: null }} />)
    expect(time()).toBe('10:00')
  })
})
