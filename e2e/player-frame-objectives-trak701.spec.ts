import { test, expect, type BrowserContext } from '@playwright/test'

// TRAK-701 (Player frame 8/14, index TRAK-690): Development › Objectives in the player frame, in a real browser on a
// laptop (1440×900) and a phone (390×844): Your objectives, Done this season and Squad objectives; an objective opens
// over the list at its own link and closes back to it; a cold link opens the same pop-up; nothing scrolls sideways.
// Production build, synthetic intercepted backend.
const PLAYER = '97701000-0000-4000-8000-000000000001'
const report = (report_day: string, objectives: unknown[]) => ({
  squad_player_id: 'sq-701', player_name: 'Synthetic Player', squad: 'U16', season_starts_on: '2026-08-01', period_from: '2026-08-01',
  report_day, last_report_day: null, before_season: null, assessments: [], matches: [], objectives, trainings: { attended: 0, total: 0 },
})
const PLAN = {
  squad_player_id: 'sq-701', squad: 'U16', coach_name: 'Synthetic Coach', time_zone: 'Asia/Dubai', starts_on: '2026-08-01',
  ends_on: '2027-05-31', eval_every: 'month', eval_day: 0, last_evaluation_on: '2026-11-29', position: 'Attacker', also_plays: [], roles: [],
  season_objectives: [{ id: 'so-1', place: 1, title: 'Win it back within five seconds', looks_like: '' },
    { id: 'so-2', place: 2, title: 'Play out from the back', looks_like: '' }],
  objectives: [
    { id: 'po-open', slot: 1, title: 'Attacks the near post on every cross', status: 'open', current: 'some_progress', supports: null,
      history: [{ due_on: '2026-10-25', status: 'some_progress' }] },
    { id: 'po-met', slot: 2, title: 'Runs in behind', status: 'met', current: 'met', supports: null,
      history: [{ due_on: '2026-10-25', status: 'on_track' }, { due_on: '2026-11-29', status: 'met' }] },
  ],
  is_new: false, shared_at: '2026-11-01T10:00:00Z',
}

async function backend(context: BrowserContext, unexpected: string[]) {
  const user = { id: PLAYER, email: 'player@objectives701.test', email_confirmed_at: '2026-10-01T00:00:00Z',
    created_at: '2026-10-01T00:00:00Z', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: PLAYER, exp, role: 'authenticated' }]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.synthetic'
  await context.addInitScript(session => localStorage.setItem('sb-xbykbqolvqyqmipikuae-auth-token', JSON.stringify(session)),
    { access_token: token, refresh_token: 'synthetic-objectives701-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user })
  const rows: Record<string, unknown> = {
    '/rest/v1/profiles': [{ user_id: PLAYER, id: PLAYER, role: 'player', full_name: 'Synthetic Player' }],
    '/rest/v1/squad_players': [{ id: 'sq-701', coach_user_id: 'coach-701', age_group: 'U16', status: 'active' }],
    '/rest/v1/report_for_player': [{ evaluation_id: 'ev-nov', sent_at: '2026-11-29T18:00:00Z', note: '', report: report('2026-11-29', [
      { id: 'po-open', title: 'Attacks the near post on every cross', at_last_report: null, now: 'some_progress' },
      { id: 'po-met', title: 'Runs in behind', at_last_report: 'on_track', now: 'met' }]) }],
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
    // TRAK-741: what the person has already seen, saved on their account; none here.
    if (path === '/rest/v1/user_seen_marks') return route.fulfill(req.method() === 'GET' ? { contentType: 'application/json', body: '[]' } : { status: 201, body: '' })
    unexpected.push(`${req.method()} ${path}`)
    return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Unmocked request blocked"}' })
  })
}

for (const [width, height, label] of [[1440, 900, 'laptop'], [390, 844, 'phone']] as const) {
  test(`Objectives in the player frame, on a ${label}: three parts, an objective over its list and from its own link`, async ({ page, context }) => {
    const unexpected: string[] = [], errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize({ width, height })
    await backend(context, unexpected)
    await page.goto('/player/development/objectives')
    const mine = page.getByRole('region', { name: 'Your objectives' })
    const row = mine.getByRole('link', { name: /Attacks the near post/ })
    await expect(row).toBeVisible({ timeout: 15_000 })

    const done = page.getByRole('region', { name: 'Done this season' })
    const squad = page.getByRole('region', { name: 'Squad objectives' })
    await expect(done.getByRole('link', { name: /Runs in behind/ })).toBeVisible()
    await expect(squad.getByText('Play out from the back')).toBeVisible()
    const [a, b, c] = await Promise.all([mine, done, squad].map(async part => (await part.boundingBox())!))
    expect(b.y, 'Done this season below Your objectives').toBeGreaterThan(a.y)
    if (label === 'laptop') expect(c.x, 'Squad objectives in the second column').toBeGreaterThan(a.x)
    else expect(c.y, 'Squad objectives below Done this season').toBeGreaterThan(b.y)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

    // Over its list, at its own link; Escape closes it back to the list.
    await row.click()
    const dialog = page.getByRole('dialog', { name: 'Attacks the near post on every cross' })
    await expect(dialog).toBeVisible()
    await expect(page).toHaveURL(/\/player\/development\/objectives\/po-open$/)
    await expect(dialog.getByRole('region', { name: 'Latest check-in' })).toContainText('Report, 29 Nov')
    // The list stays drawn under it (out of the accessibility tree while the pop-up is open).
    const underneath = page.locator('a[href="/player/development/objectives/po-met"]')
    await expect(underneath).toBeAttached()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/\/player\/development\/objectives$/)

    // A cold link draws the list with the pop-up over it.
    await page.goto('/player/development/objectives/po-met')
    const met = page.getByRole('dialog', { name: 'Runs in behind' })
    await expect(met).toBeVisible({ timeout: 15_000 })
    await expect(met.getByText('Sun 29 Nov 2026')).toBeVisible()
    await expect(underneath).toBeAttached()

    expect(unexpected).toEqual([])
    expect(errors).toEqual([])
  })
}
