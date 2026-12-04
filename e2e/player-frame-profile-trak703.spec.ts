import { test, expect, type BrowserContext } from '@playwright/test'

// TRAK-703 (Player frame 12/14, index TRAK-690): Profile in the player frame, in a real browser on a laptop (1440×900)
// and a phone (390×844): You, Who can see your Trak, Calendar and Settings, the parent invite card, and no reports
// list; nothing scrolls sideways. Production build, synthetic intercepted backend.
const PLAYER = '97703000-0000-4000-8000-000000000001'
const PLAN = {
  squad_player_id: 'sq-703', squad: 'U16', coach_name: 'Synthetic Coach', time_zone: 'Asia/Dubai', starts_on: '2026-08-01',
  ends_on: '2027-05-31', eval_every: 'month', eval_day: 0, last_evaluation_on: null, position: 'Right back', also_plays: [], roles: [],
  season_objectives: [], objectives: [], is_new: false, shared_at: '2026-11-01T10:00:00Z',
}

async function backend(context: BrowserContext, unexpected: string[]) {
  const user = { id: PLAYER, email: 'player@profile703.test', email_confirmed_at: '2026-10-01T00:00:00Z',
    created_at: '2026-10-01T00:00:00Z', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: PLAYER, exp, role: 'authenticated' }]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.synthetic'
  await context.addInitScript(session => localStorage.setItem('sb-xbykbqolvqyqmipikuae-auth-token', JSON.stringify(session)),
    { access_token: token, refresh_token: 'synthetic-profile703-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user })
  const rows: Record<string, unknown> = {
    '/rest/v1/squad_players': [{ id: 'sq-703', coach_user_id: 'coach-703', age_group: 'U16', status: 'active' }],
    '/rest/v1/player_parent_links': [{ parent_user_id: 'parent-703' }],
    '/rest/v1/report_for_player': [{ evaluation_id: 'ev-oct', sent_at: '2026-10-25T18:00:00Z', note: '', report: {
      squad_player_id: 'sq-703', player_name: 'Synthetic Player', squad: 'U16', season_starts_on: '2026-08-01', period_from: '2026-08-01',
      report_day: '2026-10-25', last_report_day: null, before_season: null, assessments: [], matches: [], objectives: [], trainings: { attended: 0, total: 0 } } }],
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
    // The player's own profile, or the names of their coach and parent (Who can see your Trak).
    if (path === '/rest/v1/profiles') return json(url.searchParams.get('user_id') === `eq.${PLAYER}`
      ? [{ user_id: PLAYER, id: PLAYER, role: 'player', full_name: 'Synthetic Player' }]
      : [{ user_id: 'coach-703', full_name: 'Synthetic Coach' }, { user_id: 'parent-703', full_name: 'Synthetic Parent' }])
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
  test(`Profile in the player frame, on a ${label}: four parts, the invite card, no reports list`, async ({ page, context }) => {
    const unexpected: string[] = [], errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize({ width, height })
    await backend(context, unexpected)
    await page.goto('/player/profile')
    const you = page.getByRole('region', { name: 'You', exact: true })
    await expect(you.getByText('Synthetic Coach')).toBeVisible({ timeout: 15_000 })

    const parts = [you, page.getByRole('region', { name: 'Who can see your Trak' }),
      page.getByRole('region', { name: 'Calendar' }), page.getByRole('region', { name: 'Settings' })]
    for (const part of parts) await expect(part).toBeVisible()
    const boxes = await Promise.all(parts.map(async part => (await part.boundingBox())!))
    if (label === 'phone') {
      for (let i = 1; i < boxes.length; i++) expect(boxes[i].y, `part ${i + 1} below part ${i}`).toBeGreaterThan(boxes[i - 1].y)
    } else {
      // Two columns: You and Who can see on the left, Calendar and Settings on the right.
      expect(boxes[2].x).toBeGreaterThan(boxes[0].x)
      expect(boxes[1].y).toBeGreaterThan(boxes[0].y)
      expect(boxes[3].y).toBeGreaterThan(boxes[2].y)
    }

    await expect(you.getByText('Right back, U16')).toBeVisible()
    await expect(you.getByText('Trak Test Academy')).toBeVisible()
    await expect(you.getByText('2026/27')).toBeVisible()
    await expect(you.getByRole('button')).toHaveCount(0)
    await expect(parts[1].getByText('Synthetic Parent')).toBeVisible()
    await expect(parts[1].getByText('Your coaches at Trak Test Academy')).toBeVisible()
    await expect(parts[2].getByText('Not added yet')).toBeVisible()
    await expect(parts[3].getByRole('button', { name: 'Sign out' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Parent invitations' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Reports' })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    expect(unexpected).toEqual([])
    expect(errors).toEqual([])
  })
}
