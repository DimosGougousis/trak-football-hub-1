import { test, expect, type BrowserContext } from '@playwright/test'

// TRAK-706 (Player frame 11/14, index TRAK-690): My card in the player frame, in a real browser on a laptop (1440×900) and
// a phone (390×844): "Your card was updated" after a report that changed the level, then the front; Flip turns it to the
// back (best match, goals, assists, trainings) and back again; the report behind it; the next visit opens on the card;
// nothing scrolls sideways. Production build, synthetic intercepted backend.
const PLAYER = '97706000-0000-4000-8000-000000000001'
const base = { title: 'Match', published_at: '2026-11-29T18:00:00Z', goals: 0, assists: 0, job: null, did_job: null,
  against_expectation: null, note: null, coach_name: null, started: false, played: true }
const MATCHES = [
  { ...base, event_id: 'ev-tur', event_date: '2026-11-22', starts_at: '2026-11-22T15:00:00Z', opponent: 'Turkey', home_away: 'away',
    our_score: 1, their_score: 1, against_expectation: 'met', assists: 1 },
  { ...base, event_id: 'ev-ger', event_date: '2026-11-15', starts_at: '2026-11-15T15:00:00Z', opponent: 'Germany', home_away: 'home',
    our_score: 2, their_score: 0, against_expectation: 'above', goals: 2 },
]
const rated = (day: string, score: number) => ({ id: `a-${day}`, day,
  work_rate: score, tactical: score, attitude: score, technical: score, physical: score, coachability: score })
const report = (report_day: string, last_report_day: string | null, assessments: unknown[]) => ({
  squad_player_id: 'sq-706', player_name: 'Synthetic Player', squad: 'U16', season_starts_on: '2026-08-01', period_from: last_report_day ?? '2026-08-01',
  report_day, last_report_day, before_season: null, assessments, matches: [], objectives: [], trainings: { attended: 0, total: 0 },
})
const OCT = rated('2026-10-25', 5), NOV = rated('2026-11-29', 7)
const REPORTS = [
  { evaluation_id: 'ev-oct', sent_at: '2026-10-25T18:00:00Z', note: '', report: report('2026-10-25', null, [OCT]) },
  { evaluation_id: 'ev-nov', sent_at: '2026-11-29T18:00:00Z', note: '', report: report('2026-11-29', '2026-10-25', [OCT, NOV]) },
]
const PLAN = {
  squad_player_id: 'sq-706', squad: 'U16', coach_name: 'Synthetic Coach', time_zone: 'Asia/Dubai', starts_on: '2026-08-01',
  ends_on: '2027-05-31', eval_every: 'month', eval_day: 0, last_evaluation_on: '2026-11-29', position: 'Attacker', also_plays: [], roles: [],
  season_objectives: [], objectives: [], is_new: false, shared_at: '2026-08-01T10:00:00Z',
}

async function backend(context: BrowserContext, unexpected: string[]) {
  const user = { id: PLAYER, email: 'player@card706.test', email_confirmed_at: '2026-10-01T00:00:00Z',
    created_at: '2026-10-01T00:00:00Z', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: PLAYER, exp, role: 'authenticated' }]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.synthetic'
  await context.addInitScript(session => localStorage.setItem('sb-xbykbqolvqyqmipikuae-auth-token', JSON.stringify(session)),
    { access_token: token, refresh_token: 'synthetic-card706-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user })
  const rows: Record<string, unknown> = {
    '/rest/v1/profiles': [{ user_id: PLAYER, id: PLAYER, role: 'player', full_name: 'Synthetic Player' }],
    '/rest/v1/squad_players': [{ id: 'sq-706', coach_user_id: 'coach-706', age_group: 'U16', status: 'active', shirt_number: 9 }],
    '/rest/v1/report_for_player': REPORTS,
    '/rest/v1/rpc/matches_for_player': MATCHES,
    '/rest/v1/rpc/child_training_attendance': [{ attended: 5, total: 6 }],
    '/rest/v1/rpc/season_plan_for_player': [PLAN],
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
  test(`My card in the player frame, on a ${label}: updated once, the front, Flip to the back and again`, async ({ page, context }) => {
    const unexpected: string[] = [], errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize({ width, height })
    await backend(context, unexpected)
    await page.goto('/player/card')
    await expect(page.getByRole('heading', { name: 'Your card was updated' })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('Up from Steady in October')).toBeVisible()
    await page.getByRole('button', { name: 'See my card' }).click()

    const front = page.getByRole('region', { name: 'Your card, front' })
    await expect(front).toContainText('Trak Test Academy')
    await expect(front).toContainText('2026/27')
    await expect(front).toContainText('Synthetic Player')
    await expect(front).toContainText('Attacker, #9, U16')
    await expect(front.getByText('Level', { exact: true }).locator('..')).toHaveText('LevelGood')
    await expect(page.getByRole('link', { name: 'Read the report behind it' })).toHaveAttribute('href', '/player/development/reports/ev-nov')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

    // Flip: the back, the latest match the coach rated Above, this season's goals and assists, and trainings.
    await page.getByRole('button', { name: 'Flip' }).click()
    const back = page.getByRole('region', { name: 'Your card, back' })
    await expect(back).toBeVisible()
    await expect(front).toHaveCount(0)
    await expect(back.getByRole('link', { name: 'vs Germany, 15 Nov' })).toHaveAttribute('href', '/player/matches/ev-ger')
    await expect(back).toContainText('Goals2')
    await expect(back).toContainText('Assists1')
    await expect(back).toContainText('Trainings attended5 of 6')
    await page.getByRole('button', { name: 'Flip' }).click()
    await expect(front).toBeVisible()

    // The next visit, on this device: the card straight away.
    await page.reload()
    await expect(front).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('heading', { name: 'Your card was updated' })).toHaveCount(0)

    expect(unexpected).toEqual([])
    expect(errors).toEqual([])
  })
}
