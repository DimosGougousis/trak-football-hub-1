import { useSyncExternalStore } from 'react'

/* The Application theme (Profile): which dark colours the player look has, where the academy's player_look switch is on.
   Trak, the default, is dark Pine with Instrument Sans, as TRAK-723 to TRAK-727 built it (.trak-pine in src/index.css).
   Next-gen (obsidian and mint), Hellenic Olympic (Aegean night and Olympic gold) and Gold (warm obsidian and
   championship gold) come from the three player app proposals (.trak-nextgen, the last two with data-palette).
   Kept on this device, so every open part of the frame changes together. */

export type PlayerPalette = 'trak' | 'nextgen' | 'hellenic' | 'gold'

export const PLAYER_PALETTES: PlayerPalette[] = ['trak', 'nextgen', 'hellenic', 'gold']

const DEFAULT: PlayerPalette = 'trak'
const PALETTE_KEY = 'trak.player-palette'
const listeners = new Set<() => void>()

function readPalette(): PlayerPalette {
  try {
    const stored = localStorage.getItem(PALETTE_KEY)
    return PLAYER_PALETTES.includes(stored as PlayerPalette) ? stored as PlayerPalette : DEFAULT
  } catch { return DEFAULT }
}

export function setPlayerPalette(palette: PlayerPalette) {
  try { localStorage.setItem(PALETTE_KEY, palette) } catch { /* private mode: this visit only */ }
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const fromOtherTab = (event: StorageEvent) => { if (event.key === PALETTE_KEY) listener() }
  window.addEventListener('storage', fromOtherTab)
  return () => { listeners.delete(listener); window.removeEventListener('storage', fromOtherTab) }
}

export function usePlayerPalette(): PlayerPalette {
  return useSyncExternalStore(subscribe, readPalette, () => DEFAULT)
}
