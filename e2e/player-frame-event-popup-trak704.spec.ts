import { test, expect, type BrowserContext } from '@playwright/test'

// TRAK-704 (Player frame 6/14, index TRAK-690): an event in its pop-up, in a real browser on a laptop (1440×900) and a
// phone (390×844). A cold link to a match opens it over Events: the meeting time, the player's job before what the team
// will try, and Can't make it at the foot; Escape leaves the list. A training opened from Home's This week shows its
// plan, and Close leaves Events. Nothing scrolls sideways. Production build, synthetic intercepted backend.
const PLAYER = '97704000-0000-4000-8000-000000000001'

const pad = (n: number) => String(n).padStart(2, '0')
const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const base = { status: 'scheduled', sequence: 1, start_time: '23:30:00' }
const EVENTS = [
  { ...base, id: 'ev-tr', event_type: 'training', title: 'Pressing triggers', event_date: day(0), venue: 'Pitch 2' },
  { ...base, id: 'ev-m', event_type: 'match', title: null, opponent: 'Harbour Athletic', home_away: 'away', event_date: day(3),
    start_time: '10:00:00', meet_time: '09:00:00', venue: 'Harbour Park' },
]
const PRACTICE = { event_id: 'ev-tr', event_date: day(0), session_id: null, position: 1, part: 'Warm-up', name: 'Rondo 4v1', minutes: 15,
  area: '10x10 m', numbers: '5 players', conditions: 'Two touches', direction: '', how: 'Keep the ball', targets: '', trak_drill: null, trak_level: null }

async function backend(context: BrowserContext, unexpected: string[]) {
  const user = { id: PLAYER, email: 'player@events704.test', email_confirmed_at: '2026-10-01T00:00:00Z',
    created_at: '2026-10-01T00:00:00Z', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: PLAYER, exp, role: 'authenticated' }]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.synthetic'
  await context.addInitScript(session => localStorage.setItem('sb-xbykbqolvqyqmipikuae-auth-token', JSON.stringify(session)),
    { access_token: token, refresh_token: 'synthetic-events704-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user })
  const rows: Record<string, unknown[]> = {
    '/rest/v1/profiles': [{ user_id: PLAYER, id: PLAYER, role: 'player', full_name: 'Kostas Katsouranis' }],
    '/rest/v1/squad_players': [{ id: 'sq-704', coach_user_id: 'coach-704', age_group: 'U18', status: 'active' }],
    '/rest/v1/rpc/family_academy': [{ name: 'Trak Test Academy', logo_url: null }],
    // What Share wrote for him: a starter with a job, and the team's instructions.
    '/rest/v1/game_for_family': [{ event_id: 'ev-m', squad_player_id: 'sq-704', role: 'starter', job: '', has_note: false,
      shared_at: '2026-12-02T15:30:00Z', changed_at: null, coach_name: 'Otto Rehhagel' }],
    '/rest/v1/game_for_player': [{ event_id: 'ev-m', squad_player_id: 'sq-704', goals: [{ title: 'Win the second ball', looks_like: '' }],
      job: 'Screen their number 10.', note: '', shared_at: '2026-12-02T15:30:00Z', changed_at: null }],
  }
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url())
    if (url.origin === 'http://127.0.0.1:4189') return route.continue()
    if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' })
    // A read for one row (maybeSingle) gets the row or null, as PostgREST answers it.
    const one = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object')
    const json = (body: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body), headers: { 'content-range': '0-0/1' } })
    const list = (items: unknown[]) => json(one ? items[0] ?? null : items)
    if (url.hostname !== 'xbykbqolvqyqmipikuae.supabase.co') { unexpected.push(req.url()); return route.abort() }
    const path = url.pathname
    if (path === '/auth/v1/user') return json(user)
    if (path === '/rest/v1/telemetry_events') return route.fulfill({ status: 201, body: '' })
    if (path === '/rest/v1/rpc/family_feature_on') return json(['events', 'player_frame'].includes(req.postDataJSON()?.p_feature))
    if (path === '/rest/v1/rpc/my_consent_status') return json({ required: false, age: 16, consent_age: 15, threshold: 18, own_choice: null })
    if (path === '/rest/v1/rpc/my_session_is_live') return json(true)
    if (path === '/rest/v1/rpc/feature_on') return json(false)
    if (path === '/rest/v1/rpc/child_events') {
      const id = url.searchParams.get('id')?.replace(/^eq\./, '')
      return list(id ? EVENTS.filter(e => e.id === id) : EVENTS)
    }
    if (path === '/rest/v1/rpc/child_training_plan') return json(req.postDataJSON()?.p_event === 'ev-tr' ? [PRACTICE] : [])
    if (path in rows) return list(rows[path])
    // Every other read is empty.
    if (path.startsWith('/rest/v1/')) return json(req.method() === 'GET' || path.startsWith('/rest/v1/rpc/') ? (one ? null : []) : null)
    // TRAK-741: what the person has already seen, saved on their account; none here.
    if (path === '/rest/v1/user_seen_marks') return route.fulfill(req.method() === 'GET' ? { contentType: 'application/json', body: '[]' } : { status: 201, body: '' })
    unexpected.push(`${req.method()} ${path}`)
    return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Unmocked request blocked"}' })
  })
}

for (const [width, height, label] of [[1440, 900, 'laptop'], [390, 844, 'phone']] as const) {
  test(`An event in its pop-up, on a ${label}: from a cold link and from Home's week`, async ({ page, context }) => {
    const unexpected: string[] = [], errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize({ width, height })
    await backend(context, unexpected)

    // A cold link to a match: its pop-up over Events.
    await page.goto('/player/events/ev-m')
    const match = page.getByRole('dialog', { name: /Harbour Athletic/ })
    await expect(match).toBeVisible({ timeout: 15_000 })
    await expect(match.getByRole('list', { name: 'Event details' }).getByText('Meet')).toBeVisible()
    const plan = match.getByRole('region', { name: 'Game plan' })
    const [job, team] = await Promise.all([plan.getByText('Screen their number 10.'), plan.getByText(/Win the second ball/)]
      .map(async part => (await part.boundingBox())!))
    expect(team.y, "the team's instructions under the player's job").toBeGreaterThan(job.y)
    await expect(match.getByRole('button', { name: "Can't make it" })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/player\/events$/)
    await expect(match).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Coming up' })).toBeVisible()

    // From Home's This week: choose today's training, then Details opens it with its plan.
    await page.goto('/player/home')
    const week = page.getByRole('region', { name: 'This week' })
    await week.getByRole('button', { name: /Pressing triggers/ }).click({ timeout: 15_000 })
    await week.getByRole('button', { name: 'Details' }).click()
    await expect(page).toHaveURL(/\/player\/events\/ev-tr$/)
    const training = page.getByRole('dialog', { name: 'Pressing triggers' })
    await expect(training.getByText('Rondo 4v1')).toBeVisible({ timeout: 15_000 })
    await training.getByRole('button', { name: 'Close' }).click()
    await expect(page).toHaveURL(/\/player\/events$/)

    expect(unexpected).toEqual([])
    expect(errors).toEqual([])
  })
}
