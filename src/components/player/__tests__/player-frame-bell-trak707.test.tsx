/**
 * TRAK-707 (Player frame 13/14, index TRAK-690): in the player frame, each alert in the bell opens its place there: an
 * event or a training plan its pop-up in Events, a report its pop-up in Development, a match's evaluation
 * today's event page, which shows it (until Matches has its pop-up, TRAK-702), a task from "+" Home (it names no event). A task's Got it is AnswerButton, so it waits while offline (Kostas, 3 Dec).
 * Opening an alert closes the panel. Switch off: as today. Test people are footballers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { PlayerAlertsBell } from '@/components/player/PlayerAlertsBell'
import type { PlayerEvent } from '@/lib/player-events'
import type { NewsItem } from '@/lib/games/news'
import type { FamilyReport } from '@/lib/player-report'
import type { MyTask } from '@/lib/tasks'
import type { Announcement } from '@/lib/announcements'

const event = (over: Partial<PlayerEvent> = {}): PlayerEvent => ({
  id: 'ev-1', kind: 'training', title: 'Finishing', date: '2099-12-08', time: '19:00', meetTime: null, venue: 'Pitch 2',
  kit: null, opponent: null, homeAway: null, status: 'scheduled', cancelReason: null, sequence: 1,
  updatedAt: '2026-12-01T16:00:00Z', familyNote: null, startsAt: null, ...over,
})
const match = (id: string, opponent: string) => event({ id, kind: 'match', title: null, opponent, homeAway: 'home' })
const NEWS: NewsItem[] = [
  { kind: 'review', eventId: 'm-1', at: '2026-12-02T10:00:00Z', event: match('m-1', 'Lakeside Athletic'), role: 'starter', coachName: 'Otto Rehhagel', score: [3, 1] },
  { kind: 'plan', eventId: 'm-2', at: '2026-12-02T11:00:00Z', event: match('m-2', 'Palm City'), role: 'starter', coachName: 'Otto Rehhagel', score: null },
] as NewsItem[]
const REPORT = { evaluation_id: 'rep-1', sent_at: '2026-12-01T09:00:00Z', note: '', coachName: 'Otto Rehhagel',
  report: { report_day: '2026-11-30', objectives: [] } } as unknown as FamilyReport
const task = (over: Partial<MyTask>): MyTask => ({ task_id: 't', title: '', source_type: 'manual', source_id: null, answer_kind: 'got_it',
  answered: false, outdated: false, updated: false, due_at: '2099-01-01T00:00:00Z', sent_at: '2026-12-02T12:00:00Z', coach_name: 'Otto Rehhagel',
  time_zone: 'Asia/Dubai', ...over })
const TASKS = [
  task({ task_id: 't-plan', title: 'Training plan', source_type: 'training_plan', source_id: 'ev-1', sent_at: '2026-12-02T13:00:00Z' }),
  task({ task_id: 't-kits', title: 'Bring both kits', sent_at: '2026-12-02T14:00:00Z' }),
  task({ task_id: 't-ann', title: 'Pitch moves to Field 3', source_type: 'announcement', source_id: 'ann-1' }),
]
const ANNOUNCEMENTS = [{ id: 'ann-1', body: 'Pitch moves to Field 3 on Saturday.', coach_name: 'Otto Rehhagel', published_at: '2026-12-02T15:00:00Z', link: null }] as unknown as Announcement[]

let gotIt = vi.fn()
function Where() { return <output data-testid="at">{useLocation().pathname}</output> }
function bell(frame: boolean) {
  render(<MemoryRouter initialEntries={['/player/home']}>
    <PlayerAlertsBell userId="player-707" events={[event()]} news={NEWS} report={REPORT} frame={frame}
      announcements={{ list: ANNOUNCEMENTS, tasks: TASKS, gotIt }} />
    <Where />
  </MemoryRouter>)
}
/** Opens the bell, then the nth alert (newest first) whose title matches, and returns the panel. The three from Coach
 *  Otto Rehhagel are, newest first, the announcement, the task from "+" and the training plan. */
async function alertNamed(title: RegExp, nth = 0) {
  await userEvent.click(screen.getByRole('button', { name: /^Alerts/ }))
  const panel = await screen.findByRole('dialog', { name: 'Alerts' })
  await userEvent.click(within(panel).getAllByRole('button', { name: new RegExp(`^${title.source}.*Show details$`) })[nth])
  return panel
}
/** Opens the alert, selects its action, and says where it landed and whether the panel closed. */
async function opens(title: RegExp, action: RegExp, nth = 0) {
  const panel = await alertNamed(title, nth)
  await userEvent.click(within(panel).getByRole('button', { name: action }))
  return { at: screen.getByTestId('at').textContent, closed: !screen.queryByRole('dialog', { name: 'Alerts' }) }
}

beforeEach(() => { localStorage.clear(); gotIt = vi.fn() })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('TRAK-707: the bell in the player frame', () => {
  it('an event opens its pop-up in Events, and the panel closes', async () => {
    bell(true)
    expect(await opens(/.*Finishing/, /^Open event$/)).toEqual({ at: '/player/events/ev-1', closed: true })
  })

  it("a training plan opens its training's pop-up in Events", async () => {
    bell(true)
    expect((await opens(/From Coach Otto Rehhagel/, /^Open plan$/, 2)).at).toBe('/player/events/ev-1')
  })

  it('a report opens its pop-up in Development', async () => {
    bell(true)
    expect((await opens(/New report from Coach Otto Rehhagel/, /^Open report$/)).at).toBe('/player/development/reports/rep-1')
  })

  it("a match's evaluation opens today's event page, which shows it; a shared game plan its event's pop-up", async () => {
    bell(true)
    expect((await opens(/Coach Otto Rehhagel evaluated your match/, /^Read evaluation$/)).at).toBe('/player/event/m-1')
    expect((await opens(/Your game plan is in/, /^Open game plan$/)).at).toBe('/player/events/m-2')
  })

  it('a task from "+" opens Home; its Got it is AnswerButton, which waits while offline', async () => {
    bell(true)
    const panel = await alertNamed(/From Coach Otto Rehhagel/, 1)
    const answer = within(panel).getByRole('button', { name: 'Got it: Bring both kits' })
    await userEvent.click(answer)
    expect(gotIt).toHaveBeenCalledWith('t-kits')
    cleanup()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    bell(true)
    const offline = await alertNamed(/From Coach Otto Rehhagel/, 1)
    expect(within(offline).getByRole('button', { name: 'Got it: Bring both kits' })).toBeDisabled()
    await userEvent.click(within(offline).getByRole('button', { name: 'My tasks' }))
    expect(screen.getByTestId('at').textContent).toBe('/player/home')
  })

  it("an announcement stays as today: its Got it is AnswerButton, and it opens nothing", async () => {
    bell(true)
    const panel = await alertNamed(/From Coach Otto Rehhagel/, 0)
    expect(within(panel).getByText('Pitch moves to Field 3 on Saturday.')).toBeInTheDocument()
    await userEvent.click(within(panel).getByRole('button', { name: 'Got it: Pitch moves to Field 3' }))
    expect(gotIt).toHaveBeenCalledWith('t-ann')
    expect(screen.getByTestId('at').textContent).toBe('/player/home')
  })

  it("switch off: as today, an event opens its page and a report its page", async () => {
    bell(false)
    expect((await opens(/.*Finishing/, /^Open event$/)).at).toBe('/player/event/ev-1')
    expect((await opens(/New report from Coach Otto Rehhagel/, /^Open report$/)).at).toBe('/player/report/rep-1')
  })
})
