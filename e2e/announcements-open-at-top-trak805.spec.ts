import { test, expect, type BrowserContext, type Page } from '@playwright/test'

// TRAK-805 (Kostas, 13 Dec): Announcements opens at the top, like every other coach menu page. Until now it jumped
// down to the "Posted" list once that loaded (TRAK-670). Checked on a laptop (from the side menu, after scrolling
// another page) and on a phone, with many announcements so the page is taller than the screen. Synthetic intercepted
// backend. Test people are named after footballers.
const COACH = '98050000-0000-4000-8000-000000000001'

async function backend(context: BrowserContext, posted: Record<string, unknown>[], unexpected: string[]) {
  // Enough posted announcements that the page is much taller than the screen.
  const list: Record<string, unknown>[] = Array.from({ length: 8 }, (_, i) => ({ id: `a-${i + 1}`, squad: 'U16',
    body: `Announcement number ${i + 1}: training moves to the side pitch this week.`, link: null, got_it_by: null,
    published_at: new Date(Date.now() - (i + 1) * 3_600_000).toISOString(), withdrawn_at: null }))
  const user = { id: COACH, email: 'coach@e805.test', email_confirmed_at: '2026-10-01T00:00:00Z',
    created_at: '2026-10-01T00:00:00Z', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: COACH, exp, role: 'authenticated' }]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.synthetic'
  await context.addInitScript(session => localStorage.setItem('sb-xbykbqolvqyqmipikuae-auth-token', JSON.stringify(session)),
    { access_token: token, refresh_token: 'synthetic-e805-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user })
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
    if (path === '/rest/v1/coach_details') return json([{ user_id: COACH, organization_id: 'org-805', coach_role: 'Head Coach', team: 'U16' }])
    if (path === '/rest/v1/rpc/my_session_is_live') return json(true)
    if (path === '/rest/v1/rpc/feature_on') return json(['events', 'games', 'training', 'tasks', 'announcements'].includes(req.postDataJSON()?.p_feature))
    if (path === '/rest/v1/squad_players') return json([{ id: 'sp-1', coach_user_id: COACH, player_name: 'Angelos Charisteas', age_group: 'U16', status: 'active', linked_player_id: 'u-1' }])
    if (path === '/rest/v1/rpc/coach_announcements') return json(list)
    if (path === '/rest/v1/rpc/publish_announcement') {
      const args = req.postDataJSON() as Record<string, unknown>
      posted.push(args)
      list.unshift({ id: `a-${list.length + 1}`, squad: args.p_squad, body: args.p_body, link: null, got_it_by: args.p_got_it_by ?? null, published_at: new Date().toISOString(), withdrawn_at: null })
      return json(`a-${list.length}`)
    }
    // Layout only: every other read is empty.
    if (path.startsWith('/rest/v1/')) return json(req.method() === 'GET' || path.startsWith('/rest/v1/rpc/') ? [] : null)
    // TRAK-741: what the person has already seen, saved on their account; none here.
    if (path === '/rest/v1/user_seen_marks') return route.fulfill(req.method() === 'GET' ? { contentType: 'application/json', body: '[]' } : { status: 201, body: '' })
    unexpected.push(`${req.method()} ${path}`)
    return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Unmocked request blocked"}' })
  })
}

const atTop = (page: Page) => page.evaluate(() => Math.round(window.scrollY))

async function settle(page: Page) {
  // The posted list has loaded, and a little time for anything that would scroll after it.
  await expect(page.getByText('Announcement number 8:', { exact: false })).toBeAttached()
  await page.waitForTimeout(600)
}

test('on a laptop, Announcements from the side menu opens at the top', async ({ page, context }) => {
  const unexpected: string[] = [], errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width: 1280, height: 800 })
  await backend(context, [], unexpected)
  await page.goto('/coach/tasks')
  await page.getByRole('button', { name: 'Announcements', exact: true }).click()
  await expect(page).toHaveURL(/\/coach\/announcements$/)
  await settle(page)
  expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight * 1.5)).toBe(true)
  expect(await atTop(page)).toBe(0)
  await expect(page.getByRole('heading', { name: 'New announcement' })).toBeInViewport()
  expect(errors).toEqual([])
  expect(unexpected).toEqual([])
})

test('on a phone, Announcements opens at the top', async ({ page, context }) => {
  const unexpected: string[] = [], errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width: 390, height: 844 })
  await backend(context, [], unexpected)
  await page.goto('/coach/announcements')
  await settle(page)
  expect(await atTop(page)).toBe(0)
  await expect(page.getByRole('heading', { name: 'New announcement' })).toBeInViewport()
  expect(errors).toEqual([])
  expect(unexpected).toEqual([])
})
