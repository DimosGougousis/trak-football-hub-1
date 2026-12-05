/**
 * TRAK-737 (Player look 14/15): which Home shows, with the clock fixed. The academy is in Dubai (UTC+4). The match is
 * Sun 6 Dec at 16:00 there (12:00 UTC); the coach shares its result at 20:00 there (16:00 UTC). The next match is the
 * Sunday after. Test people are footballers.
 */
import { describe, expect, it } from 'vitest'
import { homeDay } from '@/lib/home-day'
import type { PlayerEvent } from '@/lib/player-events'
import type { PlayerMatch } from '@/lib/player-matches'

const ZONE = 'Asia/Dubai'
const event = (id: string, date: string, kind: PlayerEvent['kind'] = 'match'): PlayerEvent => ({
  id, kind, title: null, date, time: '16:00', meetTime: null, academy: { date, time: '16:00' }, venue: null, kit: null,
  opponent: 'Palm City', homeAway: 'away', status: 'scheduled', cancelReason: null, sequence: 1, updatedAt: null, familyNote: null,
})
const MATCH = event('ev-6', '2026-12-06')
const NEXT = event('ev-13', '2026-12-13')
const TRAINING = event('tr-5', '2026-12-05', 'training')
const RESULT = {
  event_id: 'ev-6', event_date: '2026-12-06', starts_at: '2026-12-06T12:00:00Z', title: 'Match', opponent: 'Palm City', home_away: 'away',
  our_score: 3, their_score: 1, published_at: '2026-12-06T16:00:00Z', played: true, started: true, goals: 1, assists: 1,
  job: null, did_job: null, against_expectation: null, note: null, coach_name: 'Xabi Alonso',
} as PlayerMatch
const at = (iso: string) => new Date(iso)

describe('TRAK-737: which Home shows', () => {
  it('the day before: the usual Home', () => {
    expect(homeDay([TRAINING, MATCH, NEXT], [], at('2026-12-05T10:00:00Z'), ZONE)).toEqual({ kind: 'usual' })
  })

  it('matchday morning: matchday, for the next match', () => {
    expect(homeDay([MATCH, NEXT], [], at('2026-12-06T05:00:00Z'), ZONE)).toEqual({ kind: 'matchday', match: MATCH })
  })

  it("already matchday in Dubai while it's still the day before in UTC", () => {
    // 21:30 UTC on the 5th is 01:30 on the 6th in Dubai.
    expect(homeDay([MATCH, NEXT], [], at('2026-12-05T21:30:00Z'), ZONE)).toEqual({ kind: 'matchday', match: MATCH })
  })

  it('still matchday after kick-off, until the result is in', () => {
    expect(homeDay([MATCH, NEXT], [], at('2026-12-06T15:00:00Z'), ZONE).kind).toBe('matchday')
  })

  it('an hour after the result: after the match, with the next match to drop under From Coach', () => {
    expect(homeDay([MATCH, NEXT], [RESULT], at('2026-12-06T17:00:00Z'), ZONE)).toEqual({ kind: 'after', result: RESULT, next: NEXT })
  })

  it('the next day, to its last minute in Dubai: still after the match', () => {
    expect(homeDay([NEXT], [RESULT], at('2026-12-07T19:59:00Z'), ZONE).kind).toBe('after')
    expect(homeDay([NEXT], [RESULT], at('2026-12-07T20:00:00Z'), ZONE)).toEqual({ kind: 'usual' })
  })

  it('two days after: the usual Home', () => {
    expect(homeDay([NEXT], [RESULT], at('2026-12-08T10:00:00Z'), ZONE)).toEqual({ kind: 'usual' })
  })

  it('a cancelled match is no matchday', () => {
    expect(homeDay([{ ...MATCH, status: 'cancelled' }], [], at('2026-12-06T05:00:00Z'), ZONE)).toEqual({ kind: 'usual' })
  })

  it("matchday wins over the day after yesterday's match", () => {
    const tomorrow = event('ev-7', '2026-12-07')
    expect(homeDay([tomorrow], [RESULT], at('2026-12-07T05:00:00Z'), ZONE)).toEqual({ kind: 'matchday', match: tomorrow })
  })
})
