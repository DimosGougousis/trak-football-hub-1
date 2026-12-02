/**
 * TRAK-689 (Imad, 2 Dec): an event's details are filled in and changed on its own page. Logistics lists the event in
 * groups (Match, Training or Event; When; Where; Kit; Message), each with a pencil that opens that group only: a sheet
 * on a phone, in place on a laptop. A draft has Publish as its main button and Delete draft in the menu. The 4-step
 * form is gone, and no theme is asked. Test people and clubs are invented or named after footballers.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '../../../../tests/support/render-app'
import { signInAs } from '../../../../tests/support/session'
import { pickDate } from '../../../../tests/support/arc-pickers'
import { server } from '../../../../tests/msw/server'
import { table, rpc, SUPABASE_URL } from '../../../../tests/msw/supabase'
import { SIDE_MENU_QUERY } from '@/lib/side-menu-screen'

// The phone sits in the academy's zone (Dubai), so a day and a time read the same on both.
const phoneTZ = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Dubai' })
afterAll(() => { process.env.TZ = phoneTZ })

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const EVENTS = `${SUPABASE_URL}/rest/v1/coach_calendar_events`
let n = 0
let COACH = { id: 'coach-689' }

/** A Dubai academy's event (UTC+4 all year): its wall clock and its instant. */
function event(id: string, start: number, over: Record<string, unknown> = {}) {
  const at = new Date(start + 4 * 60 * MINUTE).toISOString()
  return {
    id, coach_user_id: COACH.id, squad: 'U16', title: 'vs Parkview Athletic', event_type: 'match', published: true, status: 'scheduled',
    starts_at: new Date(start).toISOString(), ends_at: new Date(start + 90 * MINUTE).toISOString(),
    event_date: at.slice(0, 10), start_time: `${at.slice(11, 16)}:00`, end_time: null, meet_time: null,
    opponent: 'Parkview Athletic', home_away: 'home', venue: 'Rehearsal Park', kit: null, kit_snapshot: null,
    family_note: 'Bring water', notes: null, series_id: null, training_themes: [], cancel_reason: null, competition: null, ...over,
  }
}
const soon = () => Math.ceil((Date.now() + 5 * DAY) / MINUTE) * MINUTE
const eq = (url: URL, key: string) => url.searchParams.get(key)?.match(/^eq\.(.*)$/)?.[1]

/** The events table as the database keeps it; every change the page asks for is kept. */
function events(rows: Record<string, unknown>[]) {
  const asked = { patches: [] as { id?: string; body: Record<string, unknown> }[], inserts: [] as Record<string, unknown>[], deletes: [] as string[], emails: 0 }
  server.use(
    table('season_plans', []),
    http.get(EVENTS, ({ request }) => {
      const url = new URL(request.url)
      return HttpResponse.json(rows.filter(row => (!eq(url, 'id') || row.id === eq(url, 'id')) && (!eq(url, 'series_id') || row.series_id === eq(url, 'series_id'))))
    }),
    http.patch(EVENTS, async ({ request }) => {
      const id = eq(new URL(request.url), 'id')
      asked.patches.push({ id, body: await request.json() as Record<string, unknown> })
      return HttpResponse.json([{ id }])
    }),
    http.post(EVENTS, async ({ request }) => {
      const made = await request.json() as Record<string, unknown>[]
      asked.inserts.push(...made)
      return HttpResponse.json(made.map((_, i) => ({ id: `made-${i}` })))
    }),
    http.delete(EVENTS, ({ request }) => {
      const id = eq(new URL(request.url), 'id')!
      asked.deletes.push(id)
      return HttpResponse.json([{ id }])
    }),
    http.post(`${SUPABASE_URL}/functions/v1/send-event-emails`, () => { asked.emails += 1; return HttpResponse.json({}) }),
  )
  return asked
}

const realMatchMedia = window.matchMedia
const onALaptop = () => {
  window.matchMedia = ((query: string) => ({ ...realMatchMedia(query), matches: query === SIDE_MENU_QUERY })) as typeof window.matchMedia
}

beforeEach(() => {
  COACH = { id: `coach-689-${++n}` }
  signInAs(COACH)
  server.use(
    table('profiles', [{ id: 'p', user_id: COACH.id, role: 'coach', full_name: 'Fernando Santos', invite_code: 'ABCD' }]),
    table('coach_details', [{ user_id: COACH.id, coach_role: 'Head Coach', team: 'U16', organization_id: 'org-1' }]),
    table('organizations', [{ id: 'org-1', name: 'Rehearsal FC', logo_url: null }]),
    table('squad_players', [{ id: 'sp-1', coach_user_id: COACH.id, player_name: 'Angelos Charisteas', age_group: 'U16', status: 'active' }]),
    table('coach_sessions', []), table('session_attendance', []), table('event_absences', []), table('game_plans', []),
    table('game_plan_players', []), table('event_confirmations', []), table('coach_assessments', []),
    table('squad_player_profiles', []), table('game_evaluations', []), table('game_evaluation_players', []), table('game_evaluation_notes', []), table('game_shares', []),
    rpc('coach_squad_player_consent_required', () => false), rpc('feature_on', () => true), rpc('game_plan_changes', () => []),
  )
})
afterEach(() => { cleanup(); localStorage.clear(); window.matchMedia = realMatchMedia })

const group = (name: string) => screen.getByText(name, { selector: 'dt' }).nextElementSibling as HTMLElement

describe("TRAK-689: an event's Logistics, a pencil per group", { timeout: 20_000 }, () => {
  it('a match lists its groups with what is set, a pencil on each, and no one Edit event', async () => {
    events([event('g1', soon())])
    renderApp('/coach/matches/g1')
    expect(await screen.findByRole('heading', { level: 1, name: 'vs Parkview Athletic' })).toBeInTheDocument()
    expect(group('Match')).toHaveTextContent('Parkview Athletic')
    expect(group('Match')).toHaveTextContent('Home')
    expect(group('Match')).toHaveTextContent('Competition not set')
    expect(group('When')).toHaveTextContent('90 min')
    expect(within(group('Where')).getByRole('link', { name: 'Open in Maps' })).toBeInTheDocument()
    expect(group('Where')).toHaveTextContent('Rehearsal Park')
    expect(group('Kit')).toHaveTextContent('Not set')
    expect(group('Message')).toHaveTextContent('Bring water')
    for (const name of ['Match', 'When', 'Where', 'Kit', 'Message']) expect(screen.getByRole('button', { name: `Edit ${name}` })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit event' })).toBeNull()
    // Published: nothing to publish or delete.
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull()
  })

  it('a pencil opens that group only; Save writes it, tells families of a published event, and stays on the page', async () => {
    const user = userEvent.setup()
    const asked = events([event('g1', soon())])
    renderApp('/coach/matches/g1')
    await user.click(await screen.findByRole('button', { name: 'Edit Match' }))
    const sheet = await screen.findByRole('dialog', { name: 'Match' })
    // Only the Match group: no date, no venue, no message.
    expect(within(sheet).queryByRole('button', { name: /^Date\b/ })).toBeNull()
    expect(within(sheet).queryByLabelText('Venue')).toBeNull()
    const opponent = within(sheet).getByLabelText('Opponent')
    await user.clear(opponent)
    await user.type(opponent, 'Harbour Town')
    await user.click(within(sheet).getByRole('button', { name: 'League' }))
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(asked.patches).toHaveLength(1))
    expect(asked.patches[0]).toMatchObject({ id: 'g1', body: { opponent: 'Harbour Town', competition: 'league', title: 'vs Harbour Town', venue: 'Rehearsal Park', family_note: 'Bring water' } })
    await waitFor(() => expect(asked.emails).toBe(1))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Match' })).toBeNull())
    expect(window.location.pathname).toBe('/coach/matches/g1')
  })

  it('says what is wrong and saves nothing: a match needs its opponent', async () => {
    const user = userEvent.setup()
    const asked = events([event('g1', soon())])
    renderApp('/coach/matches/g1')
    await user.click(await screen.findByRole('button', { name: 'Edit Match' }))
    const sheet = await screen.findByRole('dialog', { name: 'Match' })
    await user.clear(within(sheet).getByLabelText('Opponent'))
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Add the opponent')
    expect(asked.patches).toHaveLength(0)
  })

  it('on a laptop the group opens in place, with Cancel beside Save', async () => {
    onALaptop()
    const user = userEvent.setup()
    events([event('g1', soon())])
    renderApp('/coach/matches/g1')
    await user.click(await screen.findByRole('button', { name: 'Edit Where' }))
    expect(within(group('Where')).getByLabelText('Venue')).toHaveValue('Rehearsal Park')
    expect(screen.queryByRole('dialog', { name: 'Where' })).toBeNull()
    await user.click(within(group('Where')).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByLabelText('Venue')).toBeNull()
    expect(group('Where')).toHaveTextContent('Rehearsal Park')
  })

  it('a draft: Publish is the main button on Logistics, and the menu deletes the draft and leaves for Matches', async () => {
    const user = userEvent.setup()
    const asked = events([event('g1', soon(), { published: false })])
    renderApp('/coach/matches/g1')
    await user.click(await screen.findByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(asked.patches).toEqual([{ id: 'g1', body: { published: true } }]))
    await user.click(screen.getByRole('button', { name: 'More actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete draft' }))
    await waitFor(() => expect(asked.deletes).toEqual(['g1']))
    await waitFor(() => expect(window.location.pathname).toBe('/coach/matches'))
  })

  it('a match that has started has no pencils', async () => {
    events([event('g1', Date.now() - 10 * MINUTE)])
    renderApp('/coach/matches/g1')
    expect(await screen.findByText('Parkview Athletic', { selector: 'dd p' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Edit / })).toBeNull()
  })
})

describe("TRAK-689: an event's own page", { timeout: 20_000 }, () => {
  const other = (id: string, start: number, over: Record<string, unknown> = {}) =>
    event(id, start, { title: 'Team photo', event_type: 'other', opponent: null, home_away: null, published: false, ...over })

  it('an event that is neither a match nor a training has a page: its name, Draft, and its Logistics', async () => {
    events([other('o1', soon())])
    renderApp('/coach/events/o1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Team photo' })).toBeInTheDocument()
    expect(screen.getByText('Draft')).toBeInTheDocument()
    expect(group('Event')).toHaveTextContent('Team photo')
    expect(screen.getByRole('button', { name: 'Publish' })).toBeInTheDocument()
  })

  it('a training asks for its title and no theme', async () => {
    const user = userEvent.setup()
    events([other('t1', soon(), { title: 'Finishing in the box', event_type: 'training', training_themes: ['attacking'] })])
    renderApp('/coach/events/t1')
    await user.click(await screen.findByRole('button', { name: 'Edit Training' }))
    const sheet = await screen.findByRole('dialog', { name: 'Training' })
    expect(within(sheet).getByLabelText('Title')).toHaveValue('Finishing in the box')
    expect(within(sheet).queryByText(/theme/i)).toBeNull()
    expect(within(sheet).queryByRole('checkbox')).toBeNull()
  })

  it('When on a draft makes a weekly series as drafts and says how many', async () => {
    const user = userEvent.setup()
    const start = soon()
    const asked = events([other('o1', start)])
    renderApp('/coach/events/o1')
    await user.click(await screen.findByRole('button', { name: 'Edit When' }))
    const sheet = await screen.findByRole('dialog', { name: 'When' })
    await user.click(within(sheet).getByRole('switch', { name: 'Repeats weekly' }))
    const day = (ms: number) => new Date(ms + 4 * 60 * MINUTE).toISOString().slice(0, 10)
    await pickDate(user, 'Ends on', day(start + 14 * DAY))
    await user.click(within(sheet).getByRole('button', { name: 'Save 3 drafts' }))
    await waitFor(() => expect(asked.inserts).toHaveLength(2))
    const series = asked.patches[0].body.series_id
    expect(series).toEqual(expect.any(String))
    expect(asked.patches[0].id).toBe('o1')
    expect(asked.inserts.map(row => row.event_date)).toEqual([day(start + 7 * DAY), day(start + 14 * DAY)])
    for (const row of asked.inserts) expect(row).toMatchObject({ series_id: series, published: false, coach_user_id: COACH.id, squad: 'U16', title: 'Team photo' })
  })

  it('an event in a weekly series asks which weeks; This and following writes each week on its own date', async () => {
    const user = userEvent.setup()
    const start = soon()
    const weeks = [other('w1', start, { series_id: 's1' }), other('w2', start + 7 * DAY, { series_id: 's1' })]
    const asked = events(weeks)
    renderApp('/coach/events/w1')
    await user.click(await screen.findByRole('button', { name: 'Edit Where' }))
    const sheet = await screen.findByRole('dialog', { name: 'Where' })
    await user.click(within(within(sheet).getByRole('group', { name: 'Which weeks' })).getByRole('button', { name: 'This and following weeks' }))
    const venue = within(sheet).getByLabelText('Venue')
    await user.clear(venue)
    await user.type(venue, 'Clubhouse')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(asked.patches).toHaveLength(2))
    expect(asked.patches.map(patch => [patch.id, patch.body.venue, patch.body.event_date]).sort()).toEqual(
      weeks.map(week => [week.id, 'Clubhouse', week.event_date]).sort())
  })
})
