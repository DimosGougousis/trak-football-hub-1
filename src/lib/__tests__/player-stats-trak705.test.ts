/**
 * TRAK-705 (Player frame 10/14, index TRAK-690): Stats' season so far counts the matches the player played of the
 * squad's, and the starts, goals and assists in those, never in a match they didn't play. Test people are footballers.
 */
import { describe, expect, it } from 'vitest'
import { seasonTotals, type PlayerMatch } from '@/lib/player-matches'

const match = (over: Partial<PlayerMatch>): PlayerMatch => ({
  event_id: 'm', event_date: '2026-11-29', starts_at: '2026-11-29T15:00:00Z', title: 'Match', opponent: 'Germany', home_away: 'home',
  our_score: 2, their_score: 0, published_at: '2026-11-29T18:00:00Z', played: false, started: false, goals: 0, assists: 0,
  job: null, did_job: null, against_expectation: null, note: null, coach_name: null, ...over,
})

describe('TRAK-705: Stats\' season so far', () => {
  it('counts the matches played of the squad\'s, and starts, goals and assists only in the ones played', () => {
    const started = match({ event_id: 'ev-ger', played: true, started: true, goals: 2, assists: 1 })
    const cameOn = match({ event_id: 'ev-bel', played: true, goals: 0, assists: 2 })
    // A goal credited in a match the player didn't play is not theirs: its pop-up says "Didn't play".
    const missed = match({ event_id: 'ev-tur', goals: 1, assists: 1 })
    expect(seasonTotals([started, missed, cameOn])).toEqual({ played: 2, of: 3, starts: 1, goals: 2, assists: 3 })
  })

  it('no matches yet: all zeros', () => {
    expect(seasonTotals([])).toEqual({ played: 0, of: 0, starts: 0, goals: 0, assists: 0 })
  })
})
