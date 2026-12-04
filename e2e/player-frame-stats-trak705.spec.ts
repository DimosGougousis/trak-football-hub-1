import { test, expect, type BrowserContext } from '@playwright/test'

// TRAK-705 (Player frame 10/14, index TRAK-690): Stats in the player frame, in a real browser on a laptop (1440×900) and
// a phone (390×844): Season so far, Match by match newest first with "Didn't play", a match opening its pop-up in
// Matches, and the level ladder with its link to Reports; nothing scrolls sideways. Production build, synthetic
// intercepted backend.
const PLAYER = '97705000-0000-4000-8000-000000000001'
const base = { title: 'Match', published_at: '2026-11-29T18:00:00Z', goals: 0, assists: 0, job: null, did_job: null,
  against_expectation: null, note: null, coach_name: null, started: false, played: false }
const MATCHES = [
  { ...base, event_id: 'ev-ger', event_date: '2026-11-29', starts_at: '2026-11-29T15:00:00Z', opponent: 'Germany', home_away: 'home',
    our_score: 2, their_score: 0, played: true, started: true, goals: 1, assists: 1, job: 'Win the ball back high', did_job: 'yes' },
  { ...base, event_id: 'ev-tur', event_date: '2026-11-22', starts_at: '2026-11-22T15:00:00Z', opponent: 'Turkey', home_away: 'away',
    our_score: 1, their_score: 1 },
  { ...base, event_id: 'ev-bel', event_date: '2026-11-15', starts_at: '2026-11-15T15:00:00Z', opponent: 'Belgium', home_away: 'home',
    our_score: 0, their_score: 1, played: true, assists: 2, job: 'Hold the left', did_job: 'partly' },
]
const rated = (day: string, score: number) => ({ id: `a-${day}`, day,
  work_rate: score, tactical: score, attitude: score, technical: score, physical: score, coachability: score })
const report = (report_day: string, last_report_day: string | null, assessments: unknown[]) => ({
  squad_player_id: 'sq-705', player_name: 'Synthetic Player', squad: 'U16', season_starts_on: '2026-08-01', period_from: last_report_day ?? '2026-08-01',
  report_day, last_report_day, before_season: null, assessments, matches: [], objectives: [], trainings: { attended: 0, total: 0 },
})
const OCT = rated('2026-10-25', 5), NOV = rated('2026-11-29', 7)
const REPORTS = [
  { evaluation_id: 'ev-oct', sent_at: '2026-10-25T18:00:00Z', note: '', report: report('2026-10-25', null, [OCT]) },
  { evaluation_id: 'ev-nov', sent_at: '2026-11-29T18:00:00Z', note: '', report: report('2026-11-29', '2026-10-25', [OCT, NOV]) },
]

async function backend(context: BrowserContext, unexpected: string[]) {
  const user = { id: PLAYER, email: 'player@stats705.test', email_confirmed_at: '2026-10-01T00:00:00Z',
    created_at: '2026-10-01T00:00:00Z', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: PLAYER, exp, role: 'authenticated' }]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.synthetic'
  await context.addInitScript(session => localStorage.setItem('sb-xbykbqolvqyqmipikuae-auth-token', JSON.stringify(session)),
    { access_token: token, refresh_token: 'synthetic-stats705-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user })
  const rows: Record<string, unknown> = {
    '/rest/v1/profiles': [{ user_id: PLAYER, id: PLAYER, role: 'player', full_name: 'Synthetic Player' }],
    '/rest/v1/squad_players': [{ id: 'sq-705', coach_user_id: 'coach-705', age_group: 'U16', status: 'active' }],
    '/rest/v1/report_for_player': REPORTS,
    '/rest/v1/rpc/matches_for_player': MATCHES,
    '/rest/v1/rpc/child_training_attendance': [{ attended: 5, total: 6 }],
    '/rest/v1/rpc/my_consent_status': { required: false, granted: true, invited_parent: null },
    '/rest/v1/rpc/my_session_is_live': true,
    '/rest/v1/rpc/feature_on': false,
    '/rest/v1/rpc/family_academy': [{ name: 'Trak Test Academy', logo_url: null }],
  }
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url())
    if (url.origin === 'http://127.0.0.1:4189') return route.continue()
    if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' })
    const json = (body: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body), headers: { 'content-range': '0-0/1' } })
    if (url.hostname !== 'xbykbqolvqyqmipikuae.supabase.co') { unexpected.push(req.url()); return route.abort() }
    const path = url.pathname
    if (path === '/auth/v1/user') return json(user)
    if (path === '/rest/v1/telemetry_events') return route.fulfill({ status: 201, body: '' })
    if (path === '/rest/v1/rpc/family_feature_on') return json(['events', 'family_look', 'player_frame'].includes(req.postDataJSON()?.p_feature))
    if (path in rows) return json(rows[path])
    // Every other read is empty.
    if (path.startsWith('/rest/v1/')) return json(req.method() === 'GET' || path.startsWith('/rest/v1/rpc/') ? [] : null)
    unexpected.push(`${req.method()} ${path}`)
    return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Unmocked request blocked"}' })
  })
}

for (const [width, height, label] of [[1440, 900, 'laptop'], [390, 844, 'phone']] as const) {
  test(`Stats in the player frame, on a ${label}: season so far, match by match, a match's pop-up and the level ladder`, async ({ page, context }) => {
    const unexpected: string[] = [], errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize({ width, height })
    await backend(context, unexpected)
    await page.goto('/player/stats')
    await expect(page.getByRole('heading', { level: 1, name: 'Stats' })).toBeVisible({ timeout: 15_000 })

    const season = page.getByRole('region', { name: 'Season so far' })
    const tile = (name: string) => season.locator('dl > div', { has: page.getByText(name, { exact: true }) })
    await expect(tile('Matches played')).toHaveText('Matches played2 of 3', { timeout: 15_000 })
    await expect(tile('Starts')).toHaveText('Starts1')
    await expect(tile('Goals')).toHaveText('Goals1')
    await expect(tile('Assists')).toHaveText('Assists3')
    await expect(tile('Trainings attended')).toHaveText('Trainings attended5 of 6')

    // Newest first; a missed match says so instead of numbers.
    const table = page.getByRole('region', { name: 'Match by match' }).getByRole('table')
    const rows = table.getByRole('row')
    await expect(rows).toHaveCount(4)
    await expect(rows.nth(1)).toContainText('vs Germany')
    await expect(rows.nth(1).getByRole('cell')).toHaveText(['1', '1', 'Yes'])
    await expect(rows.nth(2)).toContainText('at Turkey')
    await expect(rows.nth(2).getByRole('cell')).toHaveText(["Didn't play"])
    await expect(rows.nth(3).getByRole('cell')).toHaveText(['0', '2', 'Partly'])

    const level = page.getByRole('region', { name: 'Your level this season' })
    await expect(level.getByRole('img', { name: /^Your overall level:/ })).toBeVisible()
    await expect(level.getByRole('link', { name: 'Open my reports' })).toHaveAttribute('href', '/player/development/reports')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    // A match opens its pop-up in Matches, at its own link.
    await table.getByRole('link', { name: 'vs Germany' }).click()
    await expect(page).toHaveURL(/\/player\/matches\/ev-ger$/)
    await expect(page.getByRole('dialog', { name: 'vs Germany' })).toBeVisible()

    expect(unexpected).toEqual([])
    expect(errors).toEqual([])
  })
}
