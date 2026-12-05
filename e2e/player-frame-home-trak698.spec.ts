import { test, expect, type BrowserContext, type Page } from '@playwright/test'

// TRAK-698 (Player frame 4/14, index TRAK-690): Home in the player frame, in a real browser on a laptop (1440×900) and
// a phone (390×844): today's line, This week, My tasks, This season, My development, Season so far and Latest from
// your coach, in that order, each linking where the issue says; nothing scrolls sideways. Production build, synthetic
// intercepted backend.
const PLAYER = '97698000-0000-4000-8000-000000000001'

const pad = (n: number) => String(n).padStart(2, '0')
const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const ratings = (n: number) => ({ work_rate: n, technical: n, physical: n, coachability: n, attitude: n, tactical: n })
const REPORT = {
  squad_player_id: 'sq-698', player_name: 'Synthetic Player', squad: 'U18', season_starts_on: '2026-08-01',
  period_from: '2026-10-26', report_day: '2026-11-29', last_report_day: '2026-10-25', before_season: null, matches: [],
  objectives: [], trainings: { attended: 0, total: 0 },
  assessments: [{ id: 'a-oct', day: '2026-10-25', ...ratings(5) }, { id: 'a-nov', day: '2026-11-29', ...ratings(8) }],
}
const PLAN = {
  squad_player_id: 'sq-698', squad: 'U18', coach_name: 'Synthetic Coach', time_zone: 'Asia/Dubai', starts_on: '2026-08-01',
  ends_on: '2027-05-31', eval_every: 'month', eval_day: 0, last_evaluation_on: null, position: 'Midfielder', also_plays: [], roles: [],
  season_objectives: [], is_new: false, shared_at: '2026-11-01T10:00:00Z',
  objectives: [{ id: 'po-1', slot: 1, title: 'Scans before receiving', status: 'open', current: 'some_progress', supports: null, history: [] }],
}

async function backend(context: BrowserContext, unexpected: string[]) {
  const user = { id: PLAYER, email: 'player@home698.test', email_confirmed_at: '2026-10-01T00:00:00Z',
    created_at: '2026-10-01T00:00:00Z', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: PLAYER, exp, role: 'authenticated' }]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.synthetic'
  await context.addInitScript(session => localStorage.setItem('sb-xbykbqolvqyqmipikuae-auth-token', JSON.stringify(session)),
    { access_token: token, refresh_token: 'synthetic-home698-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user })
  const events = [
    { id: 'ev-today', event_type: 'training', title: null, event_date: day(0), start_time: '17:00:00', status: 'scheduled', sequence: 1, kit: 'Blue kit and water' },
    { id: 'ev-match', event_type: 'match', title: null, event_date: day(3), start_time: '15:00:00', status: 'scheduled', sequence: 1, opponent: 'Rehearsal FC', home_away: 'away' },
  ]
  const rows: Record<string, unknown> = {
    '/rest/v1/profiles': [{ user_id: PLAYER, id: PLAYER, role: 'player', full_name: 'Synthetic Player' }],
    '/rest/v1/squad_players': [{ id: 'sq-698', coach_user_id: 'coach-698', age_group: 'U18', status: 'active' }],
    '/rest/v1/report_for_player': [{ evaluation_id: 'ev-nov', sent_at: '2026-11-29T18:00:00Z', report: REPORT, note: 'Great month. Keep scanning.' }],
    '/rest/v1/rpc/child_events': events,
    '/rest/v1/rpc/season_plan_for_player': [PLAN],
    '/rest/v1/rpc/child_training_attendance': [{ attended: 5, total: 6 }],
    '/rest/v1/rpc/my_tasks': [{ task_id: 't-1', title: 'Bring your shin pads', source_type: 'manual', source_id: null, answer_kind: 'got_it',
      due_at: `${day(2)}T12:00:00Z`, time_zone: 'Asia/Dubai', answered: false, outdated: false, updated: false }],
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

/** The y of each part's top, in the order the issue lists them. */
async function partTops(page: Page) {
  const parts = [
    page.getByText('Training today at 17:00. Bring: Blue kit and water.'),
    page.getByText('This week', { exact: true }).first(),
    page.getByRole('region', { name: 'My tasks' }),
    page.getByRole('region', { name: 'This season' }),
    page.getByRole('region', { name: 'My development' }),
    page.getByRole('region', { name: 'Season so far' }),
    page.getByRole('region', { name: 'Latest from your coach' }),
  ]
  for (const part of parts) await expect(part).toBeVisible()
  return Promise.all(parts.map(async part => (await part.boundingBox())!))
}

for (const [width, height, label] of [[1440, 900, 'laptop'], [390, 844, 'phone']] as const) {
  test(`Home in the player frame, on a ${label}: seven parts in order, each linking where it should`, async ({ page, context }) => {
    const unexpected: string[] = [], errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize({ width, height })
    await backend(context, unexpected)
    await page.goto('/player/home')
    await expect(page.getByRole('region', { name: 'Latest from your coach' }).getByText('Great month. Keep scanning.')).toBeVisible({ timeout: 15_000 })

    const boxes = await partTops(page)
    // TRAK-754: one column on every screen: each part starts below the one before. The five sections share a left
    // edge; today's line and This week are text inside their cards, so they only need to start in that column's left half.
    for (let i = 1; i < boxes.length; i++) expect(boxes[i].y, `part ${i + 1} below part ${i}`).toBeGreaterThan(boxes[i - 1].y)
    const column = boxes[2]
    for (const i of [3, 4, 5, 6]) expect(Math.abs(boxes[i].x - column.x), `part ${i + 1} in the same column`).toBeLessThan(2)
    for (const i of [0, 1]) expect(boxes[i].x, `part ${i + 1} in the same column`).toBeLessThan(column.x + column.width / 2)

    const season = page.getByRole('region', { name: 'This season' })
    await expect(season.getByText('Midfielder, U18')).toBeVisible()
    await expect(season.getByText('Up from Steady in October')).toBeVisible()
    await expect(page.getByRole('region', { name: 'My development' }).getByRole('link', { name: /Open my objectives/ })).toHaveAttribute('href', '/player/development/objectives')
    await expect(page.getByRole('region', { name: 'Season so far' }).getByRole('link')).toHaveCount(3)
    await expect(page.getByRole('region', { name: 'Latest from your coach' }).getByRole('link', { name: /Read your report/ })).toHaveAttribute('href', '/player/development/reports/ev-nov')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

    await season.getByRole('link', { name: 'Match vs Rehearsal FC (away)' }).click()
    await expect(page).toHaveURL(/\/player\/events\/ev-match$/)
    expect(unexpected).toEqual([])
    expect(errors).toEqual([])
  })
}
