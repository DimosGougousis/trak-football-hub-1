import { afterEach, describe, expect, it } from 'vitest'
import { academyClock, phoneEventTime } from '@/lib/event-time'
import { buildCalendarFeed, type FeedEvent } from '../../supabase/functions/_shared/ical-feed'
import { lookupFromRpc } from '../../supabase/functions/calendar-feed/handler'

/**
 * TRAK-646: an academy can run on Lisbon time (Portugal), beside Dubai, Athens and Madrid. A phone elsewhere shows the
 * event on its own clock with the academy's as a second line, named after the academy's own clock in winter and in
 * summer, and the calendar feed writes the event in Lisbon time with Portugal's two clocks.
 */

const original = process.env.TZ
afterEach(() => { process.env.TZ = original })

const row = (e: { date: string; time: string; startsAt: string }) =>
  ({ event_date: e.date, start_time: `${e.time}:00`, starts_at: e.startsAt })

// 19:00 in Lisbon on Tue 1 Dec 2026 is 19:00 UTC (winter, UTC+0); on Tue 2 Jun 2026 it is 18:00 UTC (summer, UTC+1).
const LISBON_WINTER = { date: '2026-12-01', time: '19:00', startsAt: '2026-12-01T19:00:00+00:00' }
const LISBON_SUMMER = { date: '2026-06-02', time: '19:00', startsAt: '2026-06-02T18:00:00+00:00' }
// 19:00 in Madrid on Tue 2 Jun 2026 is 17:00 UTC (summer, UTC+2): the gap Athens has in winter.
const MADRID_SUMMER = { date: '2026-06-02', time: '19:00', startsAt: '2026-06-02T17:00:00+00:00' }

describe('a Lisbon academy on another phone', () => {
  it('reads 19:00 Lisbon in winter as 14:00 on a phone in New York, with "19:00 Lisbon time" beside it', () => {
    process.env.TZ = 'America/New_York'
    expect(phoneEventTime(row(LISBON_WINTER))).toEqual({ date: '2026-12-01', time: '14:00' })
    expect(academyClock(LISBON_WINTER)).toBe('19:00 Lisbon time')
  })

  it('reads 19:00 Lisbon in summer as 22:00 on a phone in Dubai, as Lisbon time, not Madrid time', () => {
    process.env.TZ = 'Asia/Dubai'
    expect(phoneEventTime(row(LISBON_SUMMER))).toEqual({ date: '2026-06-02', time: '22:00' })
    expect(academyClock(LISBON_SUMMER)).toBe('19:00 Lisbon time')
  })

  it('shows 19:00 and nothing more on a phone in Portugal', () => {
    process.env.TZ = 'Europe/Lisbon'
    expect(phoneEventTime(row(LISBON_WINTER))).toEqual({ date: '2026-12-01', time: '19:00' })
    expect(academyClock(LISBON_WINTER)).toBeNull()
    expect(academyClock(LISBON_SUMMER)).toBeNull()
  })
})

describe('the "… time" line names the academy\'s own clock', () => {
  it('reads a Madrid event in summer as Madrid time, not Athens time', () => {
    process.env.TZ = 'Asia/Dubai'
    expect(academyClock(MADRID_SUMMER)).toBe('19:00 Madrid time')
  })
})

describe('the calendar feed for a Lisbon academy', () => {
  const event: FeedEvent = {
    id: '0f8a1c2e-0000-4000-8000-0000000000bb', kind: 'training', squadLabel: 'U23', date: '2026-12-01', startTime: '19:00',
    endTime: '20:30', meetTime: null, opponent: null, homeAway: null, venue: 'Training ground',
    kit: null, status: 'scheduled', sequence: 0, updatedAt: '2026-11-29T10:00:00.000Z', timeZone: 'Europe/Lisbon',
  }
  const feed = () => buildCalendarFeed([event]).replace(/\r\n[ \t]/g, '').split('\r\n')

  it('writes the start in Lisbon time and describes Portugal\'s clocks', () => {
    const all = feed()
    expect(all).toContain('DTSTART;TZID=Europe/Lisbon:20261201T190000')
    const zone = all.slice(all.indexOf('TZID:Europe/Lisbon'), all.indexOf('END:VTIMEZONE') + 1)
    expect(zone).toEqual(expect.arrayContaining(['TZOFFSETFROM:+0000', 'TZOFFSETTO:+0100', 'TZNAME:WEST', 'TZNAME:WET']))
  })

  it('accepts a Lisbon event from the database instead of refusing it', () => {
    expect(lookupFromRpc({ events: [event], child_names: [] })).toEqual({ found: true, events: [event], childNames: [] })
  })
})
