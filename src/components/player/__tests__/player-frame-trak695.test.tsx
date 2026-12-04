/**
 * TRAK-695 (Player frame 1/14, index TRAK-690; Imad, 2 Dec): behind the academy's player_frame switch, a player gets
 * seven sections in one frame. Off, today's four tabs, unchanged. A laptop: the side menu with all seven; a tablet held
 * sideways: the same menu starting folded; a tablet held upright and a phone: four tabs and More.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../../../../tests/support/render-app'
import { signInAs } from '../../../../tests/support/session'
import { server } from '../../../../tests/msw/server'
import { table, rpc, rpcRows } from '../../../../tests/msw/supabase'
import { SIDE_MENU_QUERY } from '@/lib/side-menu-screen'
import { sectionOf } from '@/components/player/PlayerFrame'

const SECTIONS = ['Home', 'Events', 'Development', 'Matches', 'Stats', 'My card', 'Profile']
const realMatchMedia = window.matchMedia
/** 'laptop' 1440, 'sideways' a tablet held sideways (1024), 'phone' 390. */
function screenIs(kind: 'laptop' | 'sideways' | 'phone') {
  const width = kind === 'laptop' ? 1440 : kind === 'sideways' ? 1024 : 390
  window.matchMedia = ((query: string) => ({
    ...realMatchMedia(query),
    matches: (query === SIDE_MENU_QUERY && kind !== 'phone') || (query === '(max-width: 1279px)' && width <= 1279),
  })) as typeof window.matchMedia
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width)
}
let frameOn = true
let look = true
/** Each test signs in its own player, so the switch is read afresh (its answer is kept between tests). */
let n = 0
function player() {
  const me = { id: `player-frame-${++n}` }
  signInAs(me)
  server.use(table('profiles', [{ id: 'p', user_id: me.id, role: 'player', full_name: 'Giourkas Seitaridis' }]))
}

beforeEach(() => {
  frameOn = true
  look = true
  server.use(
    table('squad_players', []),
    table('matches', []),
    rpcRows('child_events', []),
    rpc('family_training_history', () => []),
    rpc('my_consent_status', () => ({ required: false, invited_parent: null })),
    rpc('family_feature_on', ({ p_feature }) => (p_feature === 'player_frame' && frameOn) || (p_feature === 'family_look' && look)),
    rpcRows('family_academy', [{ name: 'Trak Test Academy', logo_url: null }]),
  )
  player()
})
afterEach(() => { cleanup(); window.matchMedia = realMatchMedia; vi.restoreAllMocks(); delete document.documentElement.dataset.layout; localStorage.clear() })

describe('TRAK-695: the player frame', () => {
  it('switch off: today\'s four tabs, on a laptop and on a phone', async () => {
    frameOn = false
    screenIs('laptop')
    renderApp('/player/matches')
    const menu = await screen.findByRole('navigation', { name: 'Trak' }, { timeout: 5000 })
    expect(within(menu).getAllByRole('button').map(b => b.textContent?.trim()).filter(t => ['Home', 'Matches', 'Trainings', 'Profile', ...SECTIONS].includes(t ?? '')))
      .toEqual(['Home', 'Matches', 'Trainings', 'Profile'])
    cleanup()
    player()
    look = false
    screenIs('phone')
    renderApp('/player/matches')
    const bar = await screen.findByRole('tablist', { name: 'Player' }, { timeout: 5000 })
    expect(within(bar).getAllByRole('tab').map(tab => tab.textContent?.trim())).toEqual(['Home', 'Matches', 'Trainings', 'Profile'])
  }, 15_000)

  it('switch off: a new section\'s link opens Home', async () => {
    frameOn = false
    look = false
    screenIs('phone')
    renderApp('/player/stats')
    await waitFor(() => expect(window.location.pathname).toBe('/player/home'), { timeout: 5000 })
  })

  it('a laptop: the seven sections, the academy at the top, the player at the foot, no bell (TRAK-752)', async () => {
    screenIs('laptop')
    renderApp('/player/home')
    const menu = await screen.findByRole('navigation', { name: 'Player' }, { timeout: 5000 })
    for (const section of SECTIONS) expect(within(menu).getByRole('button', { name: new RegExp(`^${section}`) })).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: /^Home/ })).toHaveAttribute('aria-current', 'page')
    expect(await screen.findByText('Trak Test Academy')).toBeInTheDocument()
    expect(screen.getAllByText('Giourkas Seitaridis').length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /alerts|notifications|bell/i })).toBeNull()
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(within(menu).getByRole('button', { name: /^Stats/ }))
    await waitFor(() => expect(window.location.pathname).toBe('/player/stats'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Stats' })).toBeInTheDocument()
  }, 15_000)

  for (const kind of ['laptop', 'phone'] as const) {
    it(`TRAK-752: in the look, Theme takes the bell's place and switches Dark and Light (${kind})`, async () => {
      server.use(rpc('family_feature_on', ({ p_feature }) => ['player_frame', 'player_look', 'family_look'].includes(p_feature as string)))
      screenIs(kind)
      renderApp('/player/home')
      const toggle = await screen.findByRole('button', { name: 'Theme: Dark' }, { timeout: 5000 })
      expect(document.documentElement).toHaveClass('trak-nextgen')
      expect(screen.queryByRole('button', { name: /alerts|notifications|bell/i })).toBeNull()
      await userEvent.click(toggle)
      expect(await screen.findByRole('button', { name: 'Theme: Light' })).toBeInTheDocument()
      expect(document.documentElement).not.toHaveClass('trak-nextgen')
      expect(document.documentElement.dataset.theme).toBeUndefined()
      expect(localStorage.getItem('trak.player-theme')).toBe('light')
      await userEvent.click(screen.getByRole('button', { name: 'Theme: Light' }))
      expect(await screen.findByRole('button', { name: 'Theme: Dark' })).toBeInTheDocument()
      expect(document.documentElement).toHaveClass('trak-nextgen')
    }, 15_000)
  }

  it('a tablet held sideways: the same menu, starting folded to its rail', async () => {
    screenIs('sideways')
    renderApp('/player/events')
    await screen.findByRole('navigation', { name: 'Player' }, { timeout: 5000 })
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('a phone: four tabs and More; More lists Stats, My card and Profile, and stays marked on them', async () => {
    screenIs('phone')
    renderApp('/player/development')
    const bar = await screen.findByRole('tablist', { name: 'Player' }, { timeout: 5000 })
    expect(within(bar).getAllByRole('tab').map(tab => tab.textContent?.trim())).toEqual(['Home', 'Events', 'Development', 'Matches', 'More'])
    expect(within(bar).getByRole('tab', { name: 'Development' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('heading', { level: 1, name: 'Development' })).toBeInTheDocument()
    await userEvent.click(within(bar).getByRole('tab', { name: 'More' }))
    const sheet = await screen.findByRole('dialog', { name: 'More' })
    expect(within(sheet).getAllByRole('link').map(link => link.textContent?.trim())).toEqual(['Stats', 'My card', 'Profile'])
    await userEvent.click(within(sheet).getByRole('link', { name: 'My card' }))
    await waitFor(() => expect(window.location.pathname).toBe('/player/card'))
    expect(await screen.findByRole('heading', { level: 1, name: 'My card' })).toBeInTheDocument()
    expect(within(screen.getByRole('tablist', { name: 'Player' })).getByRole('tab', { name: 'More' })).toHaveAttribute('aria-selected', 'true')
  }, 15_000)

  it('each route belongs to its section; a page one step in to the section it sits under', () => {
    expect(sectionOf('/player/home')).toBe('home')
    expect(sectionOf('/player/events')).toBe('events')
    expect(sectionOf('/player/development')).toBe('development')
    expect(sectionOf('/player/development/objectives')).toBe('development')
    expect(sectionOf('/player/matches')).toBe('matches')
    expect(sectionOf('/player/stats')).toBe('stats')
    expect(sectionOf('/player/card')).toBe('card')
    expect(sectionOf('/player/profile')).toBe('profile')
    expect(sectionOf('/player/match/m-1')).toBe('matches')
    expect(sectionOf('/player/event/e-1')).toBe('events')
    expect(sectionOf('/player/report/r-1')).toBe('development')
  })
})
