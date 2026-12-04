import { test, expect, type BrowserContext } from '@playwright/test'

// TRAK-700 (Player frame 7/14, index TRAK-690): Development › Reports in the player frame, in a real browser on a laptop
// (1440×900) and a phone (390×844): Development opens on Reports with its sub-tabs, the reports, the ladder and the band
// key; a report opens over the list at its own link and closes back to it; a cold link opens the same pop-up; the
// Objectives sub-tab opens Objectives; nothing scrolls sideways. Production build, synthetic intercepted backend.
const PLAYER = '97700000-0000-4000-8000-000000000001'
const rated = (day: string, score: number) => ({ id: `a-${day}`, day,
  work_rate: score, tactical: score, attitude: score, technical: score, physical: score, coachability: score })
const report = (report_day: string, last_report_day: string | null, assessments: unknown[], objectives: unknown[] = []) => ({
  squad_player_id: 'sq-700', player_name: 'Synthetic Player', squad: 'U16', season_starts_on: '2026-08-01', period_from: last_report_day ?? '2026-08-01',
  report_day, last_report_day, before_season: null, assessments, matches: [], objectives, trainings: { attended: 0, total: 0 },
})
const OCT = rated('2026-10-25', 5), NOV = rated('2026-11-29', 7)
const REPORTS = [
  { evaluation_id: 'ev-oct', sent_at: '2026-10-25T18:00:00Z', note: '', report: report('2026-10-25', null, [OCT]) },
  { evaluation_id: 'ev-nov', sent_at: '2026-11-29T18:00:00Z', note: 'Your pressing set the tone.', report: report('2026-11-29', '2026-10-25', [OCT, NOV],
    [{ id: 'po-open', title: 'Attacks the near post on every cross', at_last_report: 'not_yet', now: 'some_progress' }]) },
]
const PLAN = {
  squad_player_id: 'sq-700', squad: 'U16', coach_name: 'Synthetic Coach', time_zone: 'Asia/Dubai', starts_on: '2026-08-01',
  ends_on: '2027-05-31', eval_every: 'month', eval_day: 0, last_evaluation_on: '2026-11-29', position: 'Attacker', also_plays: [], roles: [],
  season_objectives: [],
  objectives: [{ id: 'po-open', slot: 1, title: 'Attacks the near post on every cross', status: 'open', current: 'some_progress', supports: null,
    shared_at: '2026-08-02T10:00:00Z', history: [{ due_on: '2026-11-29', status: 'some_progress' }] }],
  is_new: false, shared_at: '2026-08-01T10:00:00Z',
}

async function backend(context: BrowserContext, unexpected: string[]) {
  const user = { id: PLAYER, email: 'player@reports700.test', email_confirmed_at: '2026-10-01T00:00:00Z',
    created_at: '2026-10-01T00:00:00Z', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: PLAYER, exp, role: 'authenticated' }]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.synthetic'
  await context.addInitScript(session => localStorage.setItem('sb-xbykbqolvqyqmipikuae-auth-token', JSON.stringify(session)),
    { access_token: token, refresh_token: 'synthetic-reports700-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user })
  const rows: Record<string, unknown> = {
    '/rest/v1/profiles': [{ user_id: PLAYER, id: PLAYER, role: 'player', full_name: 'Synthetic Player' }],
    '/rest/v1/squad_players': [{ id: 'sq-700', coach_user_id: 'coach-700', age_group: 'U16', status: 'active' }],
    '/rest/v1/report_for_player': REPORTS,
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
  test(`Reports in the player frame, on a ${label}: the list, the ladder, a report over its list and from its own link`, async ({ page, context }) => {
    const unexpected: string[] = [], errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize({ width, height })
    await backend(context, unexpected)
    await page.goto('/player/development')
    const reports = page.getByRole('region', { name: 'Reports' })
    const row = reports.getByRole('link', { name: /November/ })
    await expect(row).toBeVisible({ timeout: 15_000 })
    await expect(row).toContainText('Good')

    const season = page.getByRole('region', { name: 'Your season so far' })
    await expect(season.getByRole('img', { name: 'Your overall level: Steady in October, Good in November' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Bands' })).toContainText('Exceptional')
    const [a, b] = await Promise.all([reports, season].map(async part => (await part.boundingBox())!))
    if (label === 'laptop') expect(b.x, 'Your season so far in the second column').toBeGreaterThan(a.x)
    else expect(b.y, 'Your season so far below Reports').toBeGreaterThan(a.y)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

    // Over its list, at its own link; Escape closes it back to the list.
    await row.click()
    const dialog = page.getByRole('dialog', { name: 'November report' })
    await expect(dialog).toBeVisible()
    await expect(page).toHaveURL(/\/player\/development\/reports\/ev-nov$/)
    await expect(dialog).toContainText('Up from Steady in October')
    await expect(dialog.getByRole('region', { name: 'From your coach' })).toContainText('Your pressing set the tone.')
    // The list stays drawn under it (out of the accessibility tree while the pop-up is open).
    const underneath = page.locator('a[href="/player/development/reports/ev-oct"]')
    await expect(underneath).toBeAttached()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/\/player\/development$/)

    // A cold link draws the list with the pop-up over it.
    await page.goto('/player/development/reports/ev-oct')
    const october = page.getByRole('dialog', { name: 'October report' })
    await expect(october).toBeVisible({ timeout: 15_000 })
    await expect(october.getByRole('region', { name: 'Your level' })).toContainText('Steady')
    await expect(underneath).toBeAttached()
    await page.keyboard.press('Escape')
    await expect(october).toHaveCount(0)

    // The Objectives sub-tab opens Objectives.
    await page.getByRole('radiogroup', { name: 'Development' }).getByRole('radio', { name: 'Objectives' }).click()
    await expect(page).toHaveURL(/\/player\/development\/objectives$/)
    await expect(page.getByRole('region', { name: 'Your objectives' })).toBeVisible()

    expect(unexpected).toEqual([])
    expect(errors).toEqual([])
  })
}
