import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { WeekPicker, type WeekDay } from '../blocks/availability-picker/week-picker'

/**
 * Hallmark audit of /player/home (1 Dec): a cancelled event shows on its day as a hollow red ring, which the legend
 * did not explain and the day's name did not say. DESIGN.md §8 allows no status shown by colour alone.
 */
afterEach(cleanup)

const today: WeekDay = { id: '2026-11-10', short: 'Tue', date: '10', full: 'Tuesday 10 November', today: true,
  events: [{ id: 'ev-1', kind: 'training', title: 'U16 training', time: '18:00', state: 'published', note: 'Main pitch' }] }
const withCancelled: WeekDay = { id: '2026-11-09', short: 'Mon', date: '9', full: 'Monday 9 November',
  events: [{ id: 'ev-2', kind: 'match', title: 'vs Rovers', time: '10:00', state: 'cancelled', note: 'Cancelled' }] }
const show = (days: WeekDay[]) => render(<WeekPicker family title="This week" subtitle="9–15 November" days={days}
  renderDetails={(_, trigger) => trigger} />)

describe('a cancelled event in the week picker is said in words', () => {
  it("the day's name counts its cancelled events", () => {
    show([withCancelled, today])
    expect(screen.getByRole('button', { name: 'Monday 9 November, 1 event, 1 cancelled' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tuesday 10 November, today, 1 event' })).toBeInTheDocument()
  })

  it('the legend names the ring only in a week that has one', () => {
    show([withCancelled, today])
    expect(screen.getByText(/Cancelled/)).toBeInTheDocument()
    cleanup()
    show([today])
    expect(screen.queryByText(/Cancelled/)).toBeNull()
  })
})
