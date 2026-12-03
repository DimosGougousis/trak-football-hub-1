/**
 * TRAK-716 (Imad, 3 Dec): Squad's players as picture tiles where the academy has squad_grid. A tile is the player's
 * picture (or their drawn face on a plain ground), name, position and shirt number: no band, no state tag, no button
 * but the tile itself, which opens the player's page. Search by name or number, position pills and a sort menu. Where
 * the academy has player_pictures, the coach adds or removes a player's picture from the face's sheet.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { SquadPlayer } from '@/components/arc/blocks/team-directory/squad-directory'
import { SquadGrid } from '../SquadGrid'
import { PlayerAvatarEditor } from '../PlayerAvatarEditor'

const messages = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: messages.success, error: messages.error } }))
const bucket = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn(), from: vi.fn() }))
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { storage: { from: (name: string) => { bucket.from(name); return { upload: bucket.upload, remove: bucket.remove } } } },
  SUPABASE_FUNCTIONS_URL: 'https://test.supabase.co/functions/v1', SUPABASE_PUBLISHABLE_KEY: 'test-anon-key',
}))

const player = (id: string, name: string, group: SquadPlayer['group'], shirt: number | null, extra: Partial<SquadPlayer> = {}): SquadPlayer =>
  ({ id, name, group, shirt, position: group ? { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', ATT: 'Attacker' }[group] : '', band: 'Good', move: 1,
    flag: <span>Watching</span>, ...extra })
const SQUAD = [
  player('p9', 'Cristiano Ronaldo', 'ATT', 9),
  player('p1', 'Iker Casillas', 'GK', 1),
  player('p5', 'Xavi Hernandez', 'MID', 5),
  player('p2', 'Paolo Maldini', 'DEF', 2),
  player('pn', 'Alessandro Del Piero', null, null),
  player('pw', 'Andrea Pirlo', 'MID', 21, { waiting: true }),
]
const tiles = () => within(screen.getByRole('list')).getAllByRole('button')
const names = () => tiles().map(tile => tile.getAttribute('aria-label')!.split(',')[0])

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('TRAK-716: the tile', () => {
  it('shows the picture, name, position and shirt number, and nothing else', () => {
    const open = vi.fn()
    render(<SquadGrid players={SQUAD} title="U18 players" pictures={new Map([['p1', 'https://pictures.test.invalid/p1.jpg']])} onOpen={open} />)
    const tile = screen.getByRole('button', { name: 'Iker Casillas, number 1' })
    expect(tile).toHaveTextContent('Iker Casillas')
    expect(tile).toHaveTextContent('Goalkeeper')
    expect(tile).toHaveTextContent('1')
    expect(tile.querySelector('img')).toHaveAttribute('src', 'https://pictures.test.invalid/p1.jpg')
    // No band, no state tag, no Profile button, no position colour behind the picture.
    expect(screen.queryByText('Good')).toBeNull()
    expect(screen.queryByText('Watching')).toBeNull()
    expect(screen.queryByRole('button', { name: /profile/i })).toBeNull()
    expect(tiles()).toHaveLength(6)
    expect(tile.querySelector('[data-face]')).toBeNull()
    fireEvent.click(tile)
    expect(open).toHaveBeenCalledWith('p1')
  })

  it('draws the face where the player has no picture, and says when a player has no position or awaits consent', () => {
    render(<SquadGrid players={SQUAD} title="U18 players" pictures={new Map()} onOpen={() => {}} />)
    const xavi = screen.getByRole('button', { name: 'Xavi Hernandez, number 5' })
    expect(xavi.querySelector('img')).toBeNull()
    expect(xavi.querySelector('[data-face]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Alessandro Del Piero, no shirt number' })).toHaveTextContent('No position yet')
    expect(screen.getByRole('button', { name: 'Andrea Pirlo, number 21' })).toHaveTextContent('Waiting for consent')
    expect(screen.getByRole('heading', { name: 'U18 players 6' })).toBeInTheDocument()
  })
})

describe('TRAK-716: finding a player', () => {
  it('sorts by position (GK to ATT, then no position, then waiting), number or name', () => {
    render(<SquadGrid players={SQUAD} title="U18 players" pictures={new Map()} onOpen={() => {}} />)
    expect(names()).toEqual(['Iker Casillas', 'Paolo Maldini', 'Xavi Hernandez', 'Cristiano Ronaldo', 'Alessandro Del Piero', 'Andrea Pirlo'])
    const sort = screen.getByRole('combobox', { name: 'Sort players' })
    fireEvent.change(sort, { target: { value: 'number' } })
    expect(names()).toEqual(['Iker Casillas', 'Paolo Maldini', 'Xavi Hernandez', 'Cristiano Ronaldo', 'Andrea Pirlo', 'Alessandro Del Piero'])
    fireEvent.change(sort, { target: { value: 'name' } })
    expect(names()).toEqual(['Alessandro Del Piero', 'Andrea Pirlo', 'Cristiano Ronaldo', 'Iker Casillas', 'Paolo Maldini', 'Xavi Hernandez'])
    expect(within(sort).queryByRole('option', { name: /band/i })).toBeNull()
  })

  it('searches by name or number, and filters by position', () => {
    render(<SquadGrid players={SQUAD} title="U18 players" pictures={new Map()} onOpen={() => {}} />)
    const search = screen.getByRole('searchbox', { name: 'Search players' })
    fireEvent.change(search, { target: { value: 'mal' } })
    expect(names()).toEqual(['Paolo Maldini'])
    fireEvent.change(search, { target: { value: '9' } })
    expect(names()).toEqual(['Cristiano Ronaldo'])
    fireEvent.change(search, { target: { value: 'zidane' } })
    expect(screen.getByText('No one matches “zidane”')).toBeInTheDocument()
    fireEvent.change(search, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Midfielders' }))
    expect(names()).toEqual(['Xavi Hernandez', 'Andrea Pirlo'])
    expect(screen.queryByRole('button', { name: 'Needs you' })).toBeNull()
  })
})

describe('TRAK-716: the coach adds and removes a picture', () => {
  const sheet = (picture: string | null | undefined) => render(<QueryClientProvider client={new QueryClient()}>
    <PlayerAvatarEditor playerId="p5" name="Xavi Hernandez" coachId="c1" picture={picture}><span>face</span></PlayerAvatarEditor>
  </QueryClientProvider>)

  it('offers no picture where the academy\'s switch is off', () => {
    sheet(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Edit Xavi\'s avatar' }))
    expect(screen.queryByRole('button', { name: 'Add picture' })).toBeNull()
  })

  it('removes the picture with the bin, by the squad player\'s id', async () => {
    bucket.remove.mockResolvedValue({ data: [], error: null })
    sheet('https://pictures.test.invalid/p5.jpg')
    fireEvent.click(screen.getByRole('button', { name: 'Edit Xavi\'s avatar' }))
    expect(screen.getByRole('button', { name: 'Change picture' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove picture' }))
    await waitFor(() => expect(bucket.remove).toHaveBeenCalledWith(['p5']))
    expect(bucket.from).toHaveBeenCalledWith('player-pictures')
    await waitFor(() => expect(messages.success).toHaveBeenCalledWith('Removed Xavi\'s picture'))
  })

  it('says so when the picture can\'t be saved', async () => {
    bucket.remove.mockResolvedValue({ data: null, error: new Error('refused') })
    sheet('https://pictures.test.invalid/p5.jpg')
    fireEvent.click(screen.getByRole('button', { name: 'Edit Xavi\'s avatar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove picture' }))
    await waitFor(() => expect(messages.error).toHaveBeenCalledWith('Couldn\'t save. Check your connection and try again.'))
  })
})
