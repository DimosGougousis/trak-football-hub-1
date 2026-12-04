/**
 * TRAK-681 fix 11: what a person has already seen is saved on their account. The account's marks merge into the
 * browser's on sign-in (read anywhere is read, dismissed anywhere stays dismissed, the earliest first-seen and the
 * latest opened win); marks only this browser has go up; a change here is saved once, a moment later, merged with the
 * account's copy; only the signed-in person's own marks move, and a failed read changes nothing.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '../../../tests/msw/server'
import { SUPABASE_URL } from '../../../tests/msw/supabase'
import { forgetSeenOwner, mergeFor, pullSeenMarks } from '@/lib/seen-marks'
import { readBellState, setAlertRead } from '@/lib/alert-read-state'
import { markOpened, wasOpened } from '@/lib/games/news'

const ME = '11111111-1111-4111-8111-111111111111'
const CHILD = '22222222-2222-4222-8222-222222222222'
const OTHER = '33333333-3333-4333-8333-333333333333'
const bell = `trak:player-alerts-seen:${ME}`
const opened = `trak:family-news-opened:${ME}`
const firstSeen = `trak:player-alerts-events:${ME}`

let account: Record<string, unknown>
let saved: { mark_key: string; value: unknown }[][]
let failRead = false
beforeEach(() => {
  account = {}
  saved = []
  failRead = false
  localStorage.clear()
  server.use(
    http.get(`${SUPABASE_URL}/rest/v1/user_seen_marks`, ({ request }) => {
      if (failRead) return HttpResponse.json({ message: 'refused' }, { status: 400 })
      const only = new URL(request.url).searchParams.get('mark_key')
      const keys = only?.startsWith('in.(') ? only.slice(4, -1).split(',').map(k => k.replace(/^"|"$/g, '')) : null
      return HttpResponse.json(Object.entries(account).filter(([key]) => !keys || keys.includes(key)).map(([mark_key, value]) => ({ mark_key, value })))
    }),
    http.post(`${SUPABASE_URL}/rest/v1/user_seen_marks`, async ({ request }) => {
      const rows = await request.json() as { mark_key: string; value: unknown }[]
      saved.push(rows)
      for (const row of rows) account[row.mark_key] = row.value
      return new HttpResponse(null, { status: 201 })
    }),
  )
})
afterEach(() => { forgetSeenOwner(); localStorage.clear() })

const here = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null')

describe('TRAK-681 fix 11: how two copies of a mark merge', () => {
  it('read anywhere is read; dismissed anywhere stays dismissed', () => {
    expect(mergeFor(`${bell}:read`)!({ a: false, b: true }, { a: true, c: false })).toEqual({ a: true, b: true, c: false })
    expect(mergeFor(`trak:parent-alerts-seen:${ME}:${CHILD}:dismissed`)!(['x'], ['y', 'x'])).toEqual(['y', 'x'])
  })
  it('the earliest first-seen and the latest opened win', () => {
    expect(mergeFor(firstSeen)!({ ev: 3, here: 1 }, { ev: 1 })).toEqual({ ev: 1, here: 1 })
    expect(mergeFor(opened)!({ r: 5 }, { r: 9, s: 2 })).toEqual({ r: 9, s: 2 })
  })
  it("only the marks Trak syncs: not the sidebar, not an event's change numbers", () => {
    expect(mergeFor(`trak:sidebar-folded:${ME}`)).toBeNull()
    expect(mergeFor(`trak:player-events-seen:${ME}`)).toBeNull()
    expect(mergeFor(`trak:event-snapshots:${ME}`)).toBeNull()
  })
})

describe('TRAK-681 fix 11: a new device', () => {
  it("on sign-in, the account's marks arrive: the report opened on the laptop isn't New on the phone", async () => {
    account[opened] = { [`${ME}:report:ev-nov`]: Date.parse('2026-11-30T10:00:00Z') }
    account[`${bell}:read`] = { 'report-ev-nov@2026-11-29T18:00:00Z': true }
    expect(wasOpened(ME, ME, 'report', 'ev-nov', '2026-11-29T18:00:00Z')).toBe(false)
    await pullSeenMarks(ME)
    expect(wasOpened(ME, ME, 'report', 'ev-nov', '2026-11-29T18:00:00Z')).toBe(true)
    expect(readBellState(bell).overrides).toEqual({ 'report-ev-nov@2026-11-29T18:00:00Z': true })
    // Nothing new here, so nothing is saved back.
    await new Promise(resolve => setTimeout(resolve, 1200))
    expect(saved).toEqual([])
  })

  it('marks only this browser has go up to the account, merged', async () => {
    localStorage.setItem(firstSeen, JSON.stringify({ ev1: 2 }))
    account[firstSeen] = { ev1: 1, ev2: 4 }
    localStorage.setItem(`trak:player-alerts-seen:${OTHER}:read`, JSON.stringify({ x: true }))
    await pullSeenMarks(ME)
    expect(here(firstSeen)).toEqual({ ev1: 1, ev2: 4 })
    await waitFor(() => expect(saved.length).toBe(0), { timeout: 1500 })
    // This browser's own-only mark goes up; another person's never does.
    localStorage.setItem(`${bell}:dismissed`, JSON.stringify(['old@']))
    await pullSeenMarks(ME)
    await waitFor(() => expect(saved.flat().map(row => row.mark_key)).toEqual([`${bell}:dismissed`]), { timeout: 2500 })
    expect(account[`${bell}:dismissed`]).toEqual(['old@'])
  })

  it('a change here is saved once, a moment later, merged with what another device saved meanwhile', async () => {
    await pullSeenMarks(ME)
    setAlertRead(bell, { id: 'ev-1', date: '2026-12-01' }, true)
    markOpened(ME, CHILD, 'review', 'ev-2', 1000)
    // Meanwhile the laptop read another alert.
    account[`${bell}:read`] = { 'ev-9@2026-12-02': true }
    setAlertRead(bell, { id: 'ev-3', date: '2026-12-01' }, true)
    await waitFor(() => expect(saved.length).toBe(1), { timeout: 2500 })
    expect(saved[0].map(row => row.mark_key).sort()).toEqual([`${bell}:read`, opened].sort())
    expect(account[`${bell}:read`]).toEqual({ 'ev-9@2026-12-02': true, 'ev-1@2026-12-01': true, 'ev-3@2026-12-01': true })
    // And the laptop's mark now shows here too.
    expect(readBellState(bell).overrides['ev-9@2026-12-02']).toBe(true)
  })

  it('signed out, or before sign-in: nothing is saved', async () => {
    setAlertRead(bell, { id: 'ev-1', date: null }, true)
    await new Promise(resolve => setTimeout(resolve, 1200))
    expect(saved).toEqual([])
  })

  it("a failed read changes nothing: this browser's marks still work", async () => {
    failRead = true
    localStorage.setItem(`${bell}:read`, JSON.stringify({ a: true }))
    await pullSeenMarks(ME)
    expect(readBellState(bell).overrides).toEqual({ a: true })
  })
})
