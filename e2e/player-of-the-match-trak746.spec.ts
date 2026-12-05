import { test, expect, type BrowserContext, type Page } from '@playwright/test'

// TRAK-746 (Awards 3/5, index TRAK-743): with the academy's awards switch on, a published match's Evaluation tab, in a
// real browser on a laptop (1440 × 900) and a phone (390 × 844): Player of the match under the published alert; select a
// player from the line-up, Give award; the card says who, and Change moves the same award. Nothing scrolls sideways.
// Production build, synthetic intercepted backend. Test people are named after footballers.
const COACH = '97460000-0000-4000-8000-000000000001'
const DAY = 24 * 60 * 60_000

async function backend(context: BrowserContext, writes: { method: string; body: Record<string, unknown> }[], unexpected: string[]) {
  const user = { id: COACH, email: 'coach@e746.test', email_confirmed_at: '2026-10-01T00:00:00Z',
    created_at: '2026-10-01T00:00:00Z', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: COACH, exp, role: 'authenticated' }]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.synthetic'
  await context.addInitScript(session => localStorage.setItem('sb-xbykbqolvqyqmipikuae-auth-token', JSON.stringify(session)),
    { access_token: token, refresh_token: 'synthetic-e746-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user })
  // Played two days ago at 10:00, 90 minutes; the evaluation is published.
  const kickOff = new Date(Date.now() - 2 * DAY); kickOff.setHours(10, 0, 0, 0)
  const day = kickOff.toLocaleDateString('en-CA')
  const game = { id: 'm-746', coach_user_id: COACH, squad: 'U18', title: 'vs Marina United', event_type: 'match', published: true, status: 'scheduled',
    starts_at: kickOff.toISOString(), ends_at: new Date(kickOff.getTime() + 90 * 60_000).toISOString(), created_at: '2026-11-20T08:00:00Z',
    event_date: day, start_time: '10:00:00', end_time: null, meet_time: null, competition: 'league', opponent: 'Marina United', home_away: 'away',
    venue: 'Marina United Ground', kit: null, kit_snapshot: null, family_note: null, notes: null, series_id: null, training_themes: [], cancel_reason: null }
  const squad = [['casillas', 'Iker Casillas', 1], ['puyol', 'Carles Puyol', 5], ['xavi', 'Xavi Hernández', 6]].map(([id, name, shirt]) =>
    ({ id, coach_user_id: COACH, player_name: name, age_group: 'U18', status: 'active', shirt_number: shirt, position: 'Midfielder', created_at: '2026-10-01T08:00:00Z' }))
  let awards: unknown[] = []
  const named = (id: unknown) => squad.find(p => p.id === id)?.player_name
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url())
    if (url.hostname === '127.0.0.1') return route.continue()
    if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' })
    const json = (rows: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(rows), headers: { 'content-range': '0-0/1' } })
    if (url.hostname !== 'xbykbqolvqyqmipikuae.supabase.co') { unexpected.push(req.url()); return route.abort() }
    const path = url.pathname
    if (path === '/auth/v1/user') return json(user)
    if (path === '/rest/v1/telemetry_events') return route.fulfill({ status: 201, body: '' })
    if (path === '/rest/v1/profiles') return json([{ user_id: COACH, id: COACH, role: 'coach', full_name: 'Alex Ferguson' }])
    if (path === '/rest/v1/coach_details') return json([{ user_id: COACH, organization_id: 'org-746', coach_role: 'Head Coach', team: 'U18' }])
    if (path === '/rest/v1/rpc/my_session_is_live') return json(true)
    if (path === '/rest/v1/rpc/feature_on') return json(['events', 'games', 'training', 'awards'].includes(req.postDataJSON()?.p_feature))
    if (path === '/rest/v1/rpc/coach_squad_player_consent_required') return json(false)
    if (path === '/rest/v1/squad_players') return json(squad)
    if (path === '/rest/v1/coach_calendar_events') return json([game])
    if (path === '/rest/v1/game_plans') return json([{ event_id: game.id, strength: 'similar', their_formation: '4-3-3', key_players: [], scouting: '',
      format: 11, formation: '4-4-2', goals: [{ title: 'Win the second ball', looks_like: '' }], created_at: '2026-11-25T20:15:00Z', updated_at: '2026-11-25T20:15:00Z' }])
    if (path === '/rest/v1/game_plan_players') return json([
      { event_id: game.id, squad_player_id: 'casillas', role: 'starter', slot: 1, job: '', note: '', context: [], expectation: 'usual' },
      { event_id: game.id, squad_player_id: 'puyol', role: 'starter', slot: 2, job: '', note: '', context: [], expectation: 'usual' }])
    if (path === '/rest/v1/game_shares') return json([{ id: 1, event_id: game.id, shared_at: '2026-11-26T15:30:00Z', changed: 0 }])
    if (path === '/rest/v1/game_evaluations') return json([{ event_id: game.id, our_score: 2, their_score: 1, goals: [{ scorer: 'xavi', assist: null }, { scorer: null, assist: null }],
      how_they_scored: '', plan_worked: ['worked'], saved_at: '2026-11-30T15:07:00Z', published_at: '2026-11-30T15:07:30Z' }])
    if (path === '/rest/v1/game_evaluation_players') return json([
      { squad_player_id: 'casillas', played: true, did_job: 'yes', against_expectation: 'met' },
      { squad_player_id: 'puyol', played: true, did_job: 'yes', against_expectation: 'met' }])
    if (path === '/rest/v1/recognition_awards') {
      if (req.method() === 'GET') return json(awards)
      const body = req.postDataJSON() as Record<string, unknown>
      writes.push({ method: req.method(), body })
      awards = [{ id: 'aw-746', squad_player_id: body.squad_player_id, squad_players: { player_name: named(body.squad_player_id) } }]
      return json([{ id: 'aw-746' }], req.method() === 'POST' ? 201 : 200)
    }
    // Layout only: every other read is empty.
    if (path.startsWith('/rest/v1/') && (req.method() === 'GET' || path.startsWith('/rest/v1/rpc/'))) return json([])
    unexpected.push(`${req.method()} ${path}`)
    return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Unmocked request blocked"}' })
  })
}

const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

for (const [width, height, label] of [[1440, 900, 'laptop'], [390, 844, 'phone']] as const) {
  test(`${label}: Player of the match on the published Evaluation tab, given and then changed`, async ({ page, context }) => {
    const unexpected: string[] = [], errors: string[] = [], writes: { method: string; body: Record<string, unknown> }[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize({ width, height })
    await backend(context, writes, unexpected)
    await page.goto('/coach/matches/m-746?tab=evaluation')
    const card = page.getByRole('region', { name: 'Player of the match' })
    await expect(card).toBeVisible({ timeout: 15_000 })
    // Under the published alert, above History.
    const alert = page.getByText('Published to 2 players and their families. The loop is closed.')
    const history = page.getByRole('heading', { name: 'History' })
    const [a, c, h] = [await alert.boundingBox(), await card.boundingBox(), await history.boundingBox()]
    expect(c!.y).toBeGreaterThan(a!.y)
    expect(h!.y).toBeGreaterThan(c!.y + c!.height)

    // The players in the match, as the evaluation reads them: the starters, then the bench (a player the plan doesn't place).
    await card.getByRole('combobox', { name: 'Player' }).click()
    await expect(page.getByRole('option')).toHaveText(['Iker Casillas', 'Carles Puyol', 'Xavi Hernández'])
    await page.getByRole('option', { name: 'Iker Casillas' }).click()
    await page.waitForTimeout(400) // the list's close
    expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0)
    await card.screenshot({ path: `test-results/trak746-to-give-${label}.png` })
    await card.getByRole('button', { name: 'Give award' }).click()
    await expect(card.getByRole('button', { name: 'Change' })).toBeVisible()
    await expect(card.getByRole('combobox')).toHaveCount(0)
    await expect(card.getByText('Iker Casillas')).toBeVisible()
    expect(writes).toEqual([{ method: 'POST', body: { coach_user_id: COACH, coach_name_snapshot: 'Alex Ferguson', squad_player_id: 'casillas',
      award_type: 'player_of_match', event_id: 'm-746' } }])
    expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0)
    await page.screenshot({ path: `test-results/trak746-given-${label}.png` })

    // Change moves the same award.
    await card.getByRole('button', { name: 'Change' }).click()
    await card.getByRole('combobox', { name: 'Player' }).click()
    await page.getByRole('option', { name: 'Carles Puyol' }).click()
    await card.getByRole('button', { name: 'Give award' }).click()
    await expect(card.getByRole('button', { name: 'Change' })).toBeVisible()
    await expect(card.getByText('Carles Puyol')).toBeVisible()
    expect(writes.map(w => w.method)).toEqual(['POST', 'PATCH'])
    expect(writes[1].body).toEqual({ squad_player_id: 'puyol' })
    expect(errors).toEqual([])
    expect(unexpected).toEqual([])
  })
}
