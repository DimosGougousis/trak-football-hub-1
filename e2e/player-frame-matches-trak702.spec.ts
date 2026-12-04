import { test, expect, type BrowserContext } from '@playwright/test'

// TRAK-702 (Player frame 9/14, index TRAK-690): Matches in the player frame, in a real browser on a laptop (1440×900)
// and a phone (390×844): This season and Your matches; a played match opens over the list at its own link with Coach's
// Evaluation, the job and the facts, and closes back to it; a cold link to a match the player didn't play opens its
// pop-up; nothing scrolls sideways. Production build, synthetic intercepted backend.
const PLAYER = '97702000-0000-4000-8000-000000000001'
const base = { title: 'Match', published_at: '2026-11-29T18:00:00Z', goals: 0, assists: 0, job: null, did_job: null,
  against_expectation: null, note: null, coach_name: null, started: false }
const MATCHES = [
  { ...base, event_id: 'ev-ger', event_date: '2026-11-29', starts_at: '2026-11-29T15:00:00Z', opponent: 'Germany', home_away: 'home',
    our_score: 2, their_score: 0, played: true, started: true, goals: 1, assists: 1, job: 'Win the ball back high', did_job: 'yes',
    against_expectation: 'above', note: 'Your pressing won us the ball.', coach_name: 'Synthetic Coach' },
  { ...base, event_id: 'ev-tur', event_date: '2026-11-22', starts_at: '2026-11-22T15:00:00Z', opponent: 'Turkey', home_away: 'away',
    our_score: 1, their_score: 1, played: false },
]

async function backend(context: BrowserContext, unexpected: string[]) {
  const user = { id: PLAYER, email: 'player@matches702.test', email_confirmed_at: '2026-10-01T00:00:00Z',
    created_at: '2026-10-01T00:00:00Z', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: PLAYER, exp, role: 'authenticated' }]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.synthetic'
  await context.addInitScript(session => localStorage.setItem('sb-xbykbqolvqyqmipikuae-auth-token', JSON.stringify(session)),
    { access_token: token, refresh_token: 'synthetic-matches702-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user })
  const rows: Record<string, unknown> = {
    '/rest/v1/profiles': [{ user_id: PLAYER, id: PLAYER, role: 'player', full_name: 'Synthetic Player' }],
    '/rest/v1/squad_players': [{ id: 'sq-702', coach_user_id: 'coach-702', age_group: 'U16', status: 'active' }],
    '/rest/v1/rpc/matches_for_player': MATCHES,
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
  test(`Matches in the player frame, on a ${label}: This season, the list, a played match and one not played`, async ({ page, context }) => {
    const unexpected: string[] = [], errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize({ width, height })
    await backend(context, unexpected)
    await page.goto('/player/matches')
    const season = page.getByRole('region', { name: 'This season' })
    await expect(season).toContainText('1 of 2', { timeout: 15_000 })
    const list = page.getByRole('region', { name: 'Your matches' })
    const played = list.getByRole('link', { name: /vs Germany/ })
    await expect(played).toContainText('New')
    await expect(list.getByRole('link', { name: /at Turkey/ })).toContainText("Didn't play")
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

    // Over its list, at its own link; Escape closes it back to the list, and it's no longer New.
    await played.click()
    const dialog = page.getByRole('dialog', { name: 'vs Germany' })
    await expect(dialog).toBeVisible()
    await expect(page).toHaveURL(/\/player\/matches\/ev-ger$/)
    await expect(dialog.getByRole('region', { name: "Coach's Evaluation" })).toContainText('Your pressing won us the ball.')
    await expect(dialog.getByRole('region', { name: 'Your job' })).toContainText('Win the ball back high')
    await expect(dialog.getByRole('region', { name: 'Match' })).toContainText('Started')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/\/player\/matches$/)
    await expect(played).not.toContainText('New')

    // A cold link to a match the player didn't play.
    await page.goto('/player/matches/ev-tur')
    const turkey = page.getByRole('dialog', { name: 'at Turkey' })
    await expect(turkey).toBeVisible({ timeout: 15_000 })
    await expect(turkey.getByRole('region', { name: 'Match' })).toContainText("Didn't play")
    await expect(turkey.getByRole('region', { name: "Coach's Evaluation" })).toHaveCount(0)
    await expect(page.locator('a[href="/player/matches/ev-ger"]')).toBeAttached()
    await page.keyboard.press('Escape')
    await expect(turkey).toHaveCount(0)

    expect(unexpected).toEqual([])
    expect(errors).toEqual([])
  })
}
