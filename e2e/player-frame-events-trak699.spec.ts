import { test, expect, type BrowserContext } from '@playwright/test'

// TRAK-699 (Player frame 5/14, index TRAK-690): Events in the player frame, in a real browser on a laptop (1440×900)
// and a phone (390×844): Coming up, then Month, in one column, and no week picker (TRAK-740: This week is Home's only); Coming up stops at 5 and leaves
// out cancelled events; a cancelled event in the month's day list is struck through; the month moves on; an event opens
// /player/events/<id> in its pop-up (TRAK-704) and the list stays; nothing scrolls sideways. Production build, synthetic intercepted backend.
const PLAYER = '97699000-0000-4000-8000-000000000001'

const pad = (n: number) => String(n).padStart(2, '0')
const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const event = (id: string, offset: number, title: string | null, over: Record<string, unknown> = {}) =>
  ({ id, event_type: 'training', title, event_date: day(offset), start_time: '17:30:00', status: 'scheduled', sequence: 1, venue: 'Pitch 2', ...over })
const EVENTS = [
  event('ev-today', 0, 'Rondos', { status: 'cancelled' }),
  event('ev-1', 1, 'Pressing triggers'),
  event('ev-2', 2, null, { event_type: 'match', opponent: 'Harbour Athletic', home_away: 'away' }),
  event('ev-3', 3, 'Team photo', { event_type: 'other', status: 'cancelled' }),
  event('ev-4', 4, 'Crossing and finishing'),
  event('ev-5', 5, 'Small-sided games'),
  event('ev-6', 6, 'Set pieces'),
  event('ev-7', 7, 'Recovery session'),
]

async function backend(context: BrowserContext, unexpected: string[]) {
  const user = { id: PLAYER, email: 'player@events699.test', email_confirmed_at: '2026-10-01T00:00:00Z',
    created_at: '2026-10-01T00:00:00Z', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: PLAYER, exp, role: 'authenticated' }]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.synthetic'
  await context.addInitScript(session => localStorage.setItem('sb-xbykbqolvqyqmipikuae-auth-token', JSON.stringify(session)),
    { access_token: token, refresh_token: 'synthetic-events699-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user })
  const rows: Record<string, unknown> = {
    '/rest/v1/profiles': [{ user_id: PLAYER, id: PLAYER, role: 'player', full_name: 'Giorgos Karagounis' }],
    '/rest/v1/squad_players': [{ id: 'sq-699', coach_user_id: 'coach-699', age_group: 'U18', status: 'active' }],
    '/rest/v1/rpc/child_events': EVENTS,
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
  test(`Events in the player frame, on a ${label}: coming up and the month, in one column`, async ({ page, context }) => {
    const unexpected: string[] = [], errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize({ width, height })
    await backend(context, unexpected)
    await page.goto('/player/events')
    const coming = page.getByRole('region', { name: 'Coming up' })
    await expect(coming.getByRole('link')).toHaveCount(5, { timeout: 15_000 })
    await expect(coming.getByRole('link').first()).toHaveAttribute('href', '/player/events/ev-1')
    await expect(coming.getByText('Rondos')).toHaveCount(0)
    await expect(coming.getByText('Team photo')).toHaveCount(0)
    await expect(coming.getByText('Recovery session')).toHaveCount(0)

    // One column: the two parts share a left edge, one under the other; the week picker is Home's only (TRAK-740).
    const month = page.getByRole('region', { name: 'Month', exact: true })
    await expect(month.getByRole('grid')).toBeVisible()
    await expect(page.getByText('This week', { exact: true })).toHaveCount(0)
    const [b, c] = await Promise.all([coming, month].map(async part => (await part.boundingBox())!))
    expect(c.y, 'Month under Coming up').toBeGreaterThan(b.y)
    expect(Math.abs(b.x - c.x), 'one left edge').toBeLessThan(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

    // Today's cancelled event, under the month, struck through.
    const rondos = month.getByRole('button', { name: /Rondos/ })
    await rondos.scrollIntoViewIfNeeded()
    expect(await rondos.locator('.truncate').evaluate(node => getComputedStyle(node).textDecorationLine)).toBe('line-through')

    // The month moves on.
    const before = await month.getByRole('grid').getAttribute('aria-label')
    await month.getByRole('button', { name: /next month/i }).click()
    await expect(month.getByRole('grid')).not.toHaveAttribute('aria-label', before!)

    // An event opens its own link, in its pop-up (TRAK-704) over the list, which stays drawn behind it.
    await coming.getByRole('link').nth(1).click()
    await expect(page).toHaveURL(/\/player\/events\/ev-2$/)
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByText('Pressing triggers').first()).toBeAttached()

    expect(unexpected).toEqual([])
    expect(errors).toEqual([])
  })
}
