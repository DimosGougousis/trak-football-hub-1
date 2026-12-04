import { useSyncExternalStore } from 'react'

/* TRAK-752: the player's Theme, Dark (the next-gen look's obsidian, the default) or Light (today's light colours). Kept
   on this device, so every open part of the frame changes together. It only chooses colours where the academy's
   player_look switch is on; without the look the frame is light already. */

export type PlayerTheme = 'dark' | 'light'

const KEY = 'trak.player-theme'
const listeners = new Set<() => void>()

function read(): PlayerTheme {
  try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark' } catch { return 'dark' }
}

export function setPlayerTheme(theme: PlayerTheme) {
  try { localStorage.setItem(KEY, theme) } catch { /* private mode: this visit only */ }
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const fromOtherTab = (event: StorageEvent) => { if (event.key === KEY) listener() }
  window.addEventListener('storage', fromOtherTab)
  return () => { listeners.delete(listener); window.removeEventListener('storage', fromOtherTab) }
}

export function usePlayerTheme(): PlayerTheme {
  return useSyncExternalStore(subscribe, read, () => 'dark')
}
