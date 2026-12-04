/**
 * TRAK-702 (Player frame 9/14, index TRAK-690): with the player_frame switch on, Matches shows This season (matches
 * played of the squad's, jobs done and how many partly, matches above what the coach expected) and the player's own
 * matches newest first: day, vs or at, result and score, New until opened; their job and both verdicts, or "Didn't
 * play". A match's pop-up has its own link: "Coach's Evaluation" (the coach's message), the job with both verdicts,
 * then the result, started or came on, goals and assists. With the switch off, /player/matches is today's tab.
 * Test people are footballers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { renderApp } from '../../../../tests/support/render-app'
import { signInAs } from '../../../../tests/support/session'
import { server } from '../../../../tests/msw/server'
import { table, rpc, rpcRows } from '../../../../tests/msw/supabase'
import { markOpened, wasOpened } from '@/lib/games/news'
import { matchCounts, type PlayerMatch } from '@/lib/player-matches'

const match = (over: Partial<PlayerMatch>): PlayerMatch => ({
  event_id: 'm', event_date: '2026-11-29', starts_at: '2026-11-29T15:00:00Z', title: 'Match', opponent: 'Germany', home_away: 'home',
  our_score: 2, their_score: 0, published_at: '2026-11-29T18:00:00Z', played: false, started: false, goals: 0, assists: 0,
  job: null, did_job: null, against_expectation: null, note: null, coach_name: null, ...over,
})
const GERMANY = match({ event_id: 'ev-ger', played: true, started: true, goals: 1, assists: 1, job: 'Win the ball back high', did_job: 'yes',
  against_expectation: 'above', note: 'Your pressing won us the ball.', coach_name: 'Luiz Felipe Scolari' })
const TURKEY = match({ event_id: 'ev-tur', event_date: '2026-11-22', starts_at: '2026-11-22T15:00:00Z', opponent: 'Turkey', home_away: 'away',
  our_score: 1, their_score: 1 })
const BELGIUM = match({ event_id: 'ev-bel', event_date: '2026-11-15', starts_at: '2026-11-15T15:00:00Z', opponent: 'Belgium', our_score: 0,
  their_score: 1, played: true, job: 'Hold the left', did_job: 'partly', against_expectation: 'met', note: '', coach_name: 'Luiz Felipe Scolari' })

let frameOn = true
let me = { id: '' }
let n = 0

beforeEach(() => {
  frameOn = true
  me = { id: `player-702-${++n}` }
  signInAs(me)
  markOpened(me.id, me.id, 'review', 'ev-bel', Date.parse('2026-11-16T08:00:00Z'))
  server.use(
    table('profiles', [{ id: 'p', user_id: me.id, role: 'player', full_name: 'Ronaldinho' }]),
    table('player_details', [{ current_club: null, age_group: 'U16' }]),
    table('squad_players', [{ id: 'sq-702', coach_user_id: 'coach-702', age_group: 'U16', status: 'active' }]),
    table('matches', []), table('coach_assessments', []), table('game_for_family', []), table('game_review_for_family', []),
    table('game_for_player', []), table('event_absences', []), table('report_for_player', []),
    rpcRows('matches_for_player', [GERMANY, TURKEY, BELGIUM]),
    rpcRows('child_events', []), rpcRows('child_training_attendance', [{ attended: 0, total: 0 }]), rpcRows('child_training_plan', []),
    rpc('family_training_history', () => []), rpc('get_player_invites_for_current_user', () => []),
    rpc('my_consent_status', () => ({ required: false, invited_parent: null })),
    rpc('family_feature_on', ({ p_feature }) => p_feature === 'family_look' || (p_feature === 'player_frame' && frameOn)),
    rpcRows('family_academy', [{ name: 'Trak Test Academy', logo_url: null }]),
    rpc('my_tasks', () => []), rpc('season_plan_for_player', () => []),
  )
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear() })

const region = (name: string) => screen.findByRole('region', { name }, { timeout: 8000 })
const dialog = (name: string) => screen.findByRole('dialog', { name }, { timeout: 8000 })
/** A part of the pop-up by its label. */
const partName = (part: HTMLElement) => document.getElementById(part.getAttribute('aria-labelledby')!)?.textContent

describe('TRAK-702: Matches in the player frame', () => {
  it('the three counts: played of the squad\'s, jobs done and partly, above what was expected', () => {
    // A match played with no job has no "did the job" (TRAK-447), so it counts in neither.
    const noJob = match({ event_id: 'ev-nojob', played: true, job: '', did_job: 'yes', against_expectation: 'above' })
    expect(matchCounts([GERMANY, TURKEY, BELGIUM, noJob])).toEqual({ played: 3, of: 4, jobsDone: 1, partly: 1, above: 2 })
    expect(matchCounts([])).toEqual({ played: 0, of: 0, jobsDone: 0, partly: 0, above: 0 })
  })

  it('switch on: This season, then the matches newest first with result, score, New, the job and verdicts, or Didn\'t play', async () => {
    renderApp('/player/matches')
    const season = await region('This season')
    expect((await within(season).findByText('Matches played')).nextElementSibling).toHaveTextContent('2 of 3')
    expect(within(season).getByText('Jobs done').parentElement).toHaveTextContent('Jobs done1and 1 partly')
    expect(within(season).getByText('Above what was expected').nextElementSibling).toHaveTextContent('1')

    const rows = within(await region('Your matches')).getAllByRole('link')
    expect(rows.map(r => r.getAttribute('href'))).toEqual(['/player/matches/ev-ger', '/player/matches/ev-tur', '/player/matches/ev-bel'])
    expect(rows[0]).toHaveTextContent('vs Germany')
    expect(rows[0]).toHaveTextContent('Won')
    expect(rows[0]).toHaveTextContent('2–0')
    expect(rows[0]).toHaveTextContent('Sun 29 Nov')
    expect(within(rows[0]).getByText('New')).toBeInTheDocument()
    expect(rows[0]).toHaveTextContent('Your job: Win the ball back high')
    expect(rows[0]).toHaveTextContent('Did the jobYes')
    expect(rows[0]).toHaveTextContent("Coach's viewAbove")
    expect(rows[1]).toHaveTextContent('at Turkey')
    expect(rows[1]).toHaveTextContent('Drew')
    expect(rows[1]).toHaveTextContent("Didn't play")
    expect(rows[1]).not.toHaveTextContent(/Your job|Did the job|New/)
    // Opened before: no longer New.
    expect(within(rows[2]).queryByText('New')).toBeNull()
    expect(rows[2]).toHaveTextContent('Did the jobPartly')
    expect(rows[2]).toHaveTextContent("Coach's viewMet")
  }, 20_000)

  it("a played match's pop-up from its own link: Coach's Evaluation, the job and verdicts, then the facts", async () => {
    renderApp('/player/matches/ev-ger')
    const ger = await dialog('vs Germany')
    expect(ger).toHaveTextContent('Sunday 29 November, Home')
    const parts = within(ger).getAllByRole('region')
    expect(parts.map(partName)).toEqual(["Coach's Evaluation", 'Your job', 'Match'])
    expect(parts[0]).toHaveTextContent('Your pressing won us the ball.')
    expect(parts[0]).toHaveTextContent('Coach Luiz Felipe Scolari')
    expect(parts[1]).toHaveTextContent('Win the ball back high')
    expect(parts[1]).toHaveTextContent('Did the jobYes')
    expect(parts[1]).toHaveTextContent("Coach's viewAbove")
    expect(parts[2]).toHaveTextContent('ResultWon 2–0')
    expect(parts[2]).toHaveTextContent('You playedStarted')
    expect(parts[2]).toHaveTextContent('Goals and assists1 and 1')
    // Showing it opens it: no longer New, in the list, For you or the bell.
    await waitFor(() => expect(wasOpened(me.id, me.id, 'review', 'ev-ger', '2026-11-29T18:00:00Z')).toBe(true))
  }, 20_000)

  it("a match the player didn't play, and a played one without a message", async () => {
    renderApp('/player/matches/ev-tur')
    const tur = await dialog('at Turkey')
    expect(tur).toHaveTextContent('Sunday 22 November, Away')
    expect(within(tur).getAllByRole('region').map(partName)).toEqual(['Match'])
    expect(tur).toHaveTextContent('ResultDrew 1–1')
    expect(tur).toHaveTextContent("You playedDidn't play")
    expect(tur).not.toHaveTextContent(/Goals and assists|Your job/)
    cleanup()

    renderApp('/player/matches/ev-bel')
    const bel = await dialog('vs Belgium')
    expect(within(bel).getAllByRole('region').map(partName)).toEqual(['Your job', 'Match'])
    expect(bel).toHaveTextContent('You playedCame on')
  }, 20_000)

  it("switch off: /player/matches is today's Matches tab, without the new read", async () => {
    frameOn = false
    renderApp('/player/matches')
    expect(await screen.findByRole('heading', { name: 'Next match' }, { timeout: 8000 })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Your matches' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  }, 20_000)
})
