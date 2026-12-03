import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { createMemoryRouter, RouterProvider, useParams } from 'react-router-dom'
import { BottomSheet } from '@/components/arc/bottom-sheet/bottom-sheet'
import { DetailLink, DetailOverList } from '@/components/player/DetailOverList'

// TRAK-696 (Player frame 2/14, R6): a detail opens over its list at a link of its own. A test list at /list/:id?.

function Layer() {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" onClick={() => setOpen(true)}>Open a layer</button>
    <BottomSheet open={open} onOpenChange={setOpen} title="A layer on top"><p>On top</p></BottomSheet>
  </>
}

function List() {
  const { id } = useParams()
  return <main>
    <h1>The list</h1>
    {['1', '2', '3'].map(row => <DetailLink key={row} to={`/list/${row}`}>Row {row}</DetailLink>)}
    <DetailOverList list="/list" title={`Row ${id}`}><Layer /></DetailOverList>
  </main>
}

function start(path: string) {
  const router = createMemoryRouter([{ path: '/list/:id?', element: <List /> }, { path: '/home', element: <h1>Home</h1> }], { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

const dialog = () => screen.queryByRole('dialog', { name: /^Row / })

afterEach(() => { cleanup(); window.matchMedia = matchMediaOff })
const matchMediaOff = window.matchMedia

describe('TRAK-696: a detail over its list, at its own link', () => {
  it('a cold link draws the list with the pop-up open; the title has focus; Close leaves the list in its place', async () => {
    const user = userEvent.setup()
    const router = start('/list/2')
    // The list is drawn behind it (hidden from screen readers while the pop-up is open).
    expect(screen.getByRole('heading', { name: 'The list', hidden: true })).toBeInTheDocument()
    await waitFor(() => expect(within(dialog()!).getByRole('heading', { name: 'Row 2' })).toHaveFocus())
    // A phone: the 92% sheet, its only height.
    expect(dialog()!.closest('[data-card]')).toBeNull()
    await user.click(within(dialog()!).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(dialog()).toBeNull())
    expect(router.state.location.pathname).toBe('/list')
    // replace: Back from here leaves the list, it doesn't reopen the pop-up.
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('opened from a row: Escape steps Back to the list and focus returns to that row', async () => {
    const user = userEvent.setup()
    const router = start('/list')
    const row = screen.getByRole('link', { name: 'Row 3' })
    await user.click(row)
    await waitFor(() => expect(within(dialog()!).getByRole('heading', { name: 'Row 3' })).toHaveFocus())
    expect(router.state.location.pathname).toBe('/list/3')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(dialog()).toBeNull())
    expect(router.state.location.pathname).toBe('/list')
    expect(router.state.historyAction).toBe('POP')
    await waitFor(() => expect(row).toHaveFocus())
  })

  it("the browser's Back closes the pop-up and gives focus back to the row", async () => {
    const user = userEvent.setup()
    const router = start('/list')
    const row = screen.getByRole('link', { name: 'Row 1' })
    await user.click(row)
    await waitFor(() => expect(dialog()).not.toBeNull())
    await act(() => router.navigate(-1))
    await waitFor(() => expect(dialog()).toBeNull())
    expect(router.state.location.pathname).toBe('/list')
    await waitFor(() => expect(row).toHaveFocus())
  })

  it('a link from elsewhere (Home, the bell): Close puts the list in its place, not Home', async () => {
    const user = userEvent.setup()
    const router = start('/home')
    await act(() => router.navigate('/list/2'))
    await waitFor(() => expect(dialog()).not.toBeNull())
    await user.click(within(dialog()!).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(dialog()).toBeNull())
    expect(router.state.location.pathname).toBe('/list')
    await act(() => router.navigate(-1))
    expect(router.state.location.pathname).toBe('/home')
  })

  it('Escape shuts a layer opened on top (the bell panel, More) first, then the pop-up', async () => {
    const user = userEvent.setup()
    const router = start('/list/1')
    await waitFor(() => expect(dialog()).not.toBeNull())
    await user.click(within(dialog()!).getByRole('button', { name: 'Open a layer' }))
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'A layer on top' })).toBeInTheDocument())
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'A layer on top' })).toBeNull())
    expect(dialog()).not.toBeNull()
    expect(router.state.location.pathname).toBe('/list/1')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(dialog()).toBeNull())
    expect(router.state.location.pathname).toBe('/list')
  })

  it('a laptop or a tablet held sideways: the centred pop-up, its title focused', async () => {
    window.matchMedia = ((query: string) => ({ ...matchMediaOff(query), matches: true })) as typeof window.matchMedia
    start('/list/3')
    await waitFor(() => expect(within(dialog()!).getByRole('heading', { name: 'Row 3' })).toHaveFocus())
    expect(dialog()!.hasAttribute('data-card')).toBe(true)
  })
})
