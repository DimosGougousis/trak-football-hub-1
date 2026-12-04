import { useSyncExternalStore } from 'react'

/* TRAK-752: the player's Theme, Dark (the look's colours, the default) or Light (today's light colours). Kept on this
   device, so every open part of the frame changes together. It only chooses colours where the academy's player_look
   switch is on; without the look the frame is light already.
   The Application theme (Profile) chooses which dark colours the look has: Next-gen (obsidian and mint, the default),
   Hellenic Olympic (Aegean night and Olympic gold) or Gold (warm obsidian and championship gold), from the three player
   app proposals. Choosing one turns Dark back on, so the choice shows at once. */

export type PlayerTheme = 'dark' | 'light'
export type PlayerPalette = 'nextgen' | 'hellenic' | 'gold'

export const PLAYER_PALETTES: PlayerPalette[] = ['nextgen', 'hellenic', 'gold']

const THEME_KEY = 'trak.player-theme'
const PALETTE_KEY = 'trak.player-palette'
const listeners = new Set<() => void>()

function readTheme(): PlayerTheme {
  try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark' } catch { return 'dark' }
}

function readPalette(): PlayerPalette {
  try {
    const stored = localStorage.getItem(PALETTE_KEY)
    return PLAYER_PALETTES.includes(stored as PlayerPalette) ? stored as PlayerPalette : 'nextgen'
  } catch { return 'nextgen' }
}

function store(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* private mode: this visit only */ }
}

export function setPlayerTheme(theme: PlayerTheme) {
  store(THEME_KEY, theme)
  listeners.forEach(listener => listener())
}

export function setPlayerPalette(palette: PlayerPalette) {
  store(PALETTE_KEY, palette)
  store(THEME_KEY, 'dark')
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const fromOtherTab = (event: StorageEvent) => { if (event.key === THEME_KEY || event.key === PALETTE_KEY) listener() }
  window.addEventListener('storage', fromOtherTab)
  return () => { listeners.delete(listener); window.removeEventListener('storage', fromOtherTab) }
}

export function usePlayerTheme(): PlayerTheme {
  return useSyncExternalStore(subscribe, readTheme, () => 'dark')
}

export function usePlayerPalette(): PlayerPalette {
  return useSyncExternalStore(subscribe, readPalette, () => 'nextgen')
}
