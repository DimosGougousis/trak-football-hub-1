import { test, expect, type BrowserContext } from '@playwright/test'

// TRAK-697 (Player frame 3/14, index TRAK-690; R7, R8) in a real browser that goes offline (context.setOffline).
// In the player frame: one banner at the top of the page while offline, gone when back online.
// On today's Home (the frame's switch off): every answer button and Undo in My tasks waits while offline and comes
// back online; an answered task says "You said …". Production build, synthetic intercepted backend.
const PLAYER = '97697000-0000-4000-8000-000000000001'
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString()
const OFFLINE = "You're offline. Try again when you're back online."

async function backend(context: BrowserContext, features: string[], unexpected: string[]) {
  const user = { id: PLAYER, email: 'player@offline697.test', email_confirmed_at: '2026-10-01T00:00:00Z',
    created_at: '2026-10-01T00:00:00Z', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: PLAYER, exp, role: 'authenticated' }]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.synthetic'
  await context.addInitScript(session => localStorage.setItem('sb-xbykbqolvqyqmipikuae-auth-token', JSON.stringify(session)),
    { access_token: token, refresh_token: 'synthetic-offline697', expires_in: 3600, expires_at: exp, token_type: 'bearer', user })
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url())
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.continue()
    if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' })
    if (url.hostname !== 'xbykbqolvqyqmipikuae.supabase.co') { unexpected.push(req.url()); return route.abort() }
    const json = (body: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
    const rows = (all: Record<string, unknown>[]) => json(req.headers()['accept']?.includes('vnd.pgrst.object') ? all[0] ?? null : all)
    const path = url.pathname
    if (path === '/rest/v1/telemetry_events' && req.method() === 'POST') return route.fulfill({ status: 201, body: '' })
    if (path === '/auth/v1/user') return json(user)
    if (path === '/rest/v1/profiles') return rows([{ id: PLAYER, user_id: PLAYER, role: 'player', full_name: 'Theodoros Zagorakis' }])
    if (path === '/rest/v1/rpc/my_session_is_live') return json(true)
    if (path === '/rest/v1/rpc/my_consent_status') return json({ required: false, invited_parent: null })
    if (path === '/rest/v1/rpc/family_feature_on') return json(features.includes(req.postDataJSON()?.p_feature))
    if (path === '/rest/v1/rpc/family_academy') return json([{ name: 'Trak Test Academy', logo_url: null }])
    if (path === '/rest/v1/rpc/my_announcements') return json([])
    if (path === '/rest/v1/rpc/my_tasks') return json([
      { task_id: 'video', title: 'Watch the pressing clip before training', answer_kind: 'done', due_at: inDays(2), answered: false },
      { task_id: 'boots', title: 'Bring your boots for the photo', answer_kind: 'got_it', due_at: inDays(3), answered: true },
    ].map(t => ({ ...t, source_type: 'manual', source_id: null, time_zone: 'Asia/Dubai', outdated: false, updated: false, coach_name: 'Otto Rehhagel', sent_at: inDays(-1) })))
    // Every other read is empty.
    if (path.startsWith('/rest/v1/') && (req.method() === 'GET' || path.startsWith('/rest/v1/rpc/'))) return rows([])
    // TRAK-741: what the person has already seen, saved on their account; none here.
    if (path === '/rest/v1/user_seen_marks') return route.fulfill(req.method() === 'GET' ? { contentType: 'application/json', body: '[]' } : { status: 201, body: '' })
    unexpected.push(`${req.method()} ${path}`)
    return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Unmocked request blocked"}' })
  })
}

for (const [width, height] of [[390, 844], [1440, 900]] as const) {
  test(`the player frame at ${width} px: one offline banner while offline, gone when back online`, async ({ context, page }) => {
    const unexpected: string[] = [], errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await backend(context, ['events', 'family_look', 'player_frame', 'tasks'], unexpected)
    await page.setViewportSize({ width, height })
    await page.goto('/player/events')
    await expect(page.getByRole('heading', { level: 1, name: 'Events' })).toBeAttached()
    await expect(page.getByText(OFFLINE)).toHaveCount(0)
    await context.setOffline(true)
    await expect(page.getByText(OFFLINE)).toHaveCount(1)
    await expect(page.getByText(OFFLINE)).toBeVisible()
    await context.setOffline(false)
    await expect(page.getByText(OFFLINE)).toHaveCount(0)
    expect(errors).toEqual([])
    expect(unexpected).toEqual([])
  })
}

test("today's Home at 390 px: My tasks' answer buttons and Undo wait while offline, and come back online", async ({ context, page }) => {
  const unexpected: string[] = [], errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await backend(context, ['events', 'family_look', 'tasks'], unexpected)
  await page.goto('/player/home')
  const region = page.getByRole('region', { name: 'My tasks' })
  const answer = region.getByRole('button', { name: 'Done: Watch the pressing clip before training' })
  await expect(answer).toBeEnabled()
  await region.getByRole('button', { name: 'Answered (1)' }).click()
  await expect(region.getByText('You said “Got it”')).toBeVisible()
  const undo = region.getByRole('button', { name: 'Undo Got it: Bring your boots for the photo' })
  await expect(undo).toBeEnabled()
  await context.setOffline(true)
  await expect(answer).toBeDisabled()
  await expect(undo).toBeDisabled()
  // No frame on today's Home, so My tasks still says it itself, once.
  await expect(page.getByText(OFFLINE)).toHaveCount(1)
  await context.setOffline(false)
  await expect(answer).toBeEnabled()
  await expect(undo).toBeEnabled()
  await expect(page.getByText(OFFLINE)).toHaveCount(0)
  expect(errors).toEqual([])
  expect(unexpected).toEqual([])
})
