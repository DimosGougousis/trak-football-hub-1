/**
 * TRAK-697 (Player frame 3/14, index TRAK-690; R7, R8): the three pieces every Phase 2 section uses.
 * - Section: a skeleton while it loads, its empty line when there's nothing, and on a failed read its own Retry that
 *   reads only that section again, while the rest of the page keeps working.
 * - OfflineBanner: one line while the device is offline; every AnswerButton and Undo waits meanwhile.
 * - AnswerButton: the ask's word; once answered "You said …" with Undo until it's due; `primary` is the view's one
 *   main button.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { MotionGlobalConfig } from 'motion/react'
import { Section } from '@/components/player/Section'
import { OfflineBanner, PageSaysOffline, useSaysOffline } from '@/components/player/OfflineBanner'
import { AnswerButton } from '@/components/trak/AnswerButton'

let online = true
beforeEach(() => {
  online = true
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })
const goOffline = (off: boolean) => act(() => { online = !off; window.dispatchEvent(new Event(off ? 'offline' : 'online')) })

const withQueries = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>)

/** A section reading `rows` through its own query: `fail` makes its next reads fail, `calls` counts them. */
function Reads({ name, rows, fail, calls }: { name: string; rows: string[]; fail: { on: boolean }; calls: { n: number } }) {
  const read = useQuery({
    queryKey: ['trak697', name],
    queryFn: async () => { calls.n++; await new Promise(resolve => setTimeout(resolve, 10)); if (fail.on) throw new Error('down'); return rows },
  })
  return <Section label={name} read={read} empty={`No ${name.toLowerCase()} yet.`} what={name.toLowerCase()}>
    {data => <ul>{data.map(row => <li key={row}>{row}</li>)}</ul>}
  </Section>
}

describe('TRAK-697: Section', () => {
  it('shows a skeleton while it loads, then grows into its body', async () => {
    const calls = { n: 0 }
    withQueries(<Reads name="This week" rows={['Training Tuesday']} fail={{ on: false }} calls={calls} />)
    expect(screen.getByRole('status', { name: 'Loading…' })).toBeInTheDocument()
    expect(await screen.findByText('Training Tuesday')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Loading…' })).toBeNull())
    expect(screen.getByRole('region', { name: 'This week' })).toBeInTheDocument()
  })

  it('says its own empty line when there is nothing', async () => {
    withQueries(<Reads name="Reports" rows={[]} fail={{ on: false }} calls={{ n: 0 }} />)
    expect(await screen.findByText('No reports yet.')).toBeInTheDocument()
  })

  it('a failed read shows Retry in that section only; Retry reads only that section again', async () => {
    const failing = { on: true }, reportsCalls = { n: 0 }, weekCalls = { n: 0 }
    withQueries(<>
      <Reads name="This week" rows={['Training Tuesday']} fail={{ on: false }} calls={weekCalls} />
      <Reads name="Reports" rows={['October report']} fail={failing} calls={reportsCalls} />
    </>)
    const reports = screen.getByRole('region', { name: 'Reports' })
    expect(await within(reports).findByRole('alert')).toBeInTheDocument()
    // The rest of the page keeps working.
    expect(await screen.findByText('Training Tuesday')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'This week' })).queryByRole('alert')).toBeNull()
    failing.on = false
    const before = { week: weekCalls.n, reports: reportsCalls.n }
    await userEvent.click(within(reports).getByRole('button', { name: /Retry/ }))
    expect(await within(reports).findByText('October report')).toBeInTheDocument()
    expect(reportsCalls.n).toBe(before.reports + 1)
    expect(weekCalls.n).toBe(before.week)
  })
})

describe('TRAK-697: the offline banner', () => {
  // The banner's closing animation never finishes in jsdom; the browser spec sees it close for real.
  beforeEach(() => { MotionGlobalConfig.skipAnimations = true })
  afterEach(() => { MotionGlobalConfig.skipAnimations = false })
  it('one line while offline, and every answer button and Undo waits; both come back online', async () => {
    render(<PageSaysOffline.Provider value={true}>
      <OfflineBanner />
      <AnswerButton label="Got it" name="Bring water" answered={false} onAnswer={vi.fn()} />
      <AnswerButton label="Done" name="Stretch" answered onAnswer={vi.fn()} onUndo={vi.fn()} />
    </PageSaysOffline.Provider>)
    expect(screen.queryByText(/You're offline/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Got it: Bring water' })).toBeEnabled()
    goOffline(true)
    expect(await screen.findAllByText("You're offline. Try again when you're back online.")).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Got it: Bring water' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Undo Done: Stretch' })).toBeDisabled()
    goOffline(false)
    await waitFor(() => expect(screen.queryByText(/You're offline/)).toBeNull())
    expect(screen.getByRole('button', { name: 'Got it: Bring water' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Undo Done: Stretch' })).toBeEnabled()
  })

  it('a part of a page with the banner does not say offline again; elsewhere it still does', () => {
    const Says = () => <p>{useSaysOffline() ? 'says it' : 'banner says it'}</p>
    render(<><Says /><PageSaysOffline.Provider value={true}><Says /></PageSaysOffline.Provider></>)
    expect(screen.getByText('says it')).toBeInTheDocument()
    expect(screen.getByText('banner says it')).toBeInTheDocument()
  })
})

describe('TRAK-697: AnswerButton', () => {
  it('asks with its word, then says "You said …" with Undo', async () => {
    const onAnswer = vi.fn(), onUndo = vi.fn()
    const { rerender } = render(<AnswerButton label="Ready for review" name="Clip of Saturday" answered={false} onAnswer={onAnswer} onUndo={onUndo} />)
    await userEvent.click(screen.getByRole('button', { name: 'Ready for review: Clip of Saturday' }))
    expect(onAnswer).toHaveBeenCalledOnce()
    rerender(<AnswerButton label="Ready for review" name="Clip of Saturday" answered onAnswer={onAnswer} onUndo={onUndo} />)
    expect(screen.getByText('You said “Ready for review”')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Undo Ready for review: Clip of Saturday' }))
    expect(onUndo).toHaveBeenCalledOnce()
  })

  it('Undo stays until it is due, then goes', () => {
    const soon = new Date(Date.now() + 3_600_000).toISOString(), past = new Date(Date.now() - 60_000).toISOString()
    const { rerender } = render(<AnswerButton label="Got it" name="Bring water" answered undoUntil={soon} onAnswer={vi.fn()} onUndo={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Undo Got it: Bring water' })).toBeInTheDocument()
    rerender(<AnswerButton label="Got it" name="Bring water" answered undoUntil={past} onAnswer={vi.fn()} onUndo={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull()
    expect(screen.getByText('You said “Got it”')).toBeInTheDocument()
  })

  it('primary is the view\'s one main button; every other answer is secondary', () => {
    render(<><AnswerButton primary label="Got it" name="Main" answered={false} onAnswer={vi.fn()} />
      <AnswerButton label="Done" name="Other" answered={false} onAnswer={vi.fn()} /></>)
    expect(screen.getByRole('button', { name: 'Got it: Main' }).className).toMatch(/primary/)
    expect(screen.getByRole('button', { name: 'Done: Other' }).className).toMatch(/secondary/)
  })

  it('a changed ask asks again, even when answered', () => {
    render(<AnswerButton label="Got it" name="Plan" answered outdated onAnswer={vi.fn()} onUndo={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Got it: Plan' })).toBeInTheDocument()
    expect(screen.queryByText(/You said/)).toBeNull()
  })
})
