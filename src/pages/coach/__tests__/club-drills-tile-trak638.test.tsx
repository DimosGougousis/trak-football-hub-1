/**
 * TRAK-638 (Club drills 2/7, parent TRAK-636): Training › Drills gets a third tile, Club drills, when the academy has
 * its own drills, and Find a drill finds them first, with the club's picture. No club drills (or the switch off, which
 * the database turns into none): the tab is as before. The drills here are invented. Test people are named after
 * footballers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '../../../../tests/support/render-app'
import { signInAs } from '../../../../tests/support/session'
import { server } from '../../../../tests/msw/server'
import { table, rpc, SUPABASE_URL } from '../../../../tests/msw/supabase'
import { LIBRARY } from '@/lib/training/library'
import { searchClubDrills, clubDrillFromRow, playersAndTime } from '@/lib/training/club'

let n = 0
let COACH = { id: 'coach-638' }
const ORG = 'org-638'
const row = (i: number, extra: Record<string, unknown> = {}) => ({
  id: `club-${i}`, organization_id: ORG, name: `Club drill ${i}`, their_name: '', kind: 'skill', club_group: 'defending',
  time_label: '4×2′', minutes: 8, players: '20 players', pitches: '2', area: '', why: 'Win it back fast.',
  how: ['The coach starts each go.'], watch: ['Stay on your feet.'], pictures: [`${ORG}/club-${i}/1.jpg`], position: i,
  created_at: '2026-11-29T00:00:00Z', updated_at: '2026-11-29T00:00:00Z', ...extra,
})
const DRILLS = [
  row(1, { name: 'Press the receiver', their_name: 'Pressão ao recetor', how: ['Two touches, then press.'] }),
  row(2, { name: 'Wide overload', kind: 'game', club_group: 'attacking', time_label: '2×12′', players: '20 + 2 GK' }),
]
/** Signed links for the club's pictures, as Storage answers them. */
const signing = http.post(`${SUPABASE_URL}/storage/v1/object/sign/club-drills`, async ({ request }) => {
  const { paths } = await request.json() as { paths: string[] }
  return HttpResponse.json(paths.map(path => ({ path, signedURL: `/object/sign/club-drills/${path}?token=t`, error: null })))
})

beforeEach(() => {
  COACH = { id: `coach-638-${++n}` }
  signInAs(COACH)
  server.use(
    table('profiles', [{ id: 'p', user_id: COACH.id, role: 'coach', full_name: 'Eusébio', invite_code: 'ABCD' }]),
    table('coach_details', [{ user_id: COACH.id, coach_role: 'Head Coach', team: 'U23', organization_id: ORG }]),
    table('organizations', [{ id: ORG, name: 'Lisbon Athletic', logo_url: null }]),
    http.get(`${SUPABASE_URL}/rest/v1/coach_calendar_events`, () => HttpResponse.json([])),
    table('squad_player_profiles', []), table('training_plan_practices', []), table('coach_sessions', []), table('session_attendance', []), table('event_absences', []), table('training_plans', []),
    table('training_notes', []), table('training_plan_drafts', []), table('coach_drill_bookmarks', []), table('coach_drills', []),
    table('squad_players', Array.from({ length: 12 }, (_, i) => ({ id: `sp-${i}`, coach_user_id: COACH.id, player_name: `P ${i}`, age_group: 'U23', status: 'active' }))),
    rpc('feature_on', () => true),
    signing,
  )
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

describe('TRAK-638: the Club drills tile', { timeout: 20_000 }, () => {
  it('an academy with club drills gets a third tile, with its name and how many', async () => {
    server.use(table('club_drills', DRILLS))
    renderApp('/coach/training/drills')
    const tile = await screen.findByRole('link', { name: /Club drills.*Lisbon Athletic’s own, 2 in all/ })
    expect(tile).toHaveAttribute('href', '/coach/training/drills/club')
    // Kostas, 28 Nov: the third tile, between My drills and All drills.
    const tiles = within(tile.parentElement!).getAllByRole('link').map(a => a.getAttribute('href'))
    expect(tiles).toEqual(['/coach/training/drills/mine', '/coach/training/drills/club', '/coach/training/drills/all'])
  })

  it('no club drills (or the switch off): no tile, and the tab is as before', async () => {
    renderApp('/coach/training/drills')
    expect(await screen.findByRole('link', { name: new RegExp(`All drills.*${LIBRARY.length} in all`) })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Club drills/ })).toBeNull()
  })
})

describe('TRAK-638: Find a drill finds club drills first', { timeout: 20_000 }, () => {
  it('club drills come first, with the club picture, then the Trak Library; the count covers both', async () => {
    server.use(table('club_drills', DRILLS))
    const user = userEvent.setup()
    renderApp('/coach/training/drills')
    await screen.findByRole('link', { name: /Club drills/ })
    await user.type(screen.getByRole('searchbox', { name: 'Search drills' }), 'press')
    const club = await screen.findByRole('list', { name: 'Club drills found' })
    const card = within(club).getByRole('link', { name: /Press the receiver/ })
    expect(card).toHaveAttribute('href', '/coach/training/drills/club/club-1')
    expect(within(card).getByText('Skill')).toBeInTheDocument()
    expect(await within(card).findByRole('presentation')).toHaveAttribute('src', expect.stringContaining('/club-drills/org-638/club-1/1.jpg'))
    const library = screen.getByRole('list', { name: 'Drills found' })
    expect(screen.getByRole('heading', { name: 'Trak Library' })).toBeInTheDocument()
    const total = 1 + within(library).getAllByRole('listitem').length
    expect(screen.getByText(`${total} drills found.`)).toBeInTheDocument()
  })

  it('a club drill is found by the staff\'s own name, accents or not', async () => {
    server.use(table('club_drills', DRILLS))
    const user = userEvent.setup()
    renderApp('/coach/training/drills')
    await screen.findByRole('link', { name: /Club drills/ })
    await user.type(screen.getByRole('searchbox', { name: 'Search drills' }), 'pressao recetor')
    const club = await screen.findByRole('list', { name: 'Club drills found' })
    expect(within(club).getAllByRole('link').map(a => a.getAttribute('href'))).toEqual(['/coach/training/drills/club/club-1'])
  })
})

describe('TRAK-638: club drill search and wording', () => {
  const drills = DRILLS.map(clubDrillFromRow)
  it('every word must appear: name, their name, why, how or watch', () => {
    expect(searchClubDrills('receiver', drills).map(d => d.id)).toEqual(['club-1'])
    expect(searchClubDrills('touches press', drills).map(d => d.id)).toEqual(['club-1'])
    expect(searchClubDrills('stay feet', drills).map(d => d.id)).toEqual(['club-1', 'club-2'])
    expect(searchClubDrills('receiver overload', drills)).toEqual([])
    expect(searchClubDrills('   ', drills)).toEqual([])
  })
  it('players and time in the staff\'s wording, whichever there are', () => {
    expect(playersAndTime(drills[1])).toBe('20 + 2 GK · 2×12′')
    expect(playersAndTime({ players: '', timeLabel: '15′' })).toBe('15′')
  })
  it('an unknown kind or group from the database still shows', () => {
    const odd = clubDrillFromRow({ ...DRILLS[0], kind: 'mystery', club_group: 'other', how: null, watch: null, pictures: null } as never)
    expect([odd.kind, odd.group, odd.how, odd.pictures]).toEqual(['game', 'both', [], []])
  })
})
