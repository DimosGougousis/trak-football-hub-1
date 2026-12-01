import { useSyncExternalStore } from 'react'
import { i18n } from '@/lib/i18n'

/* TRAK-676: whether the phone is online, redrawn when it goes on or off line. Moved out of My tasks (TRAK-579) so every
   place a player answers a task waits the same way while offline (Makis's rules for every player screen). */

const onlineStore = {
  subscribe: (changed: () => void) => {
    window.addEventListener('online', changed)
    window.addEventListener('offline', changed)
    return () => { window.removeEventListener('online', changed); window.removeEventListener('offline', changed) }
  },
  read: () => navigator.onLine,
}

export function useOnline(): boolean {
  return useSyncExternalStore(onlineStore.subscribe, onlineStore.read)
}

/** The line under answer buttons that wait while offline, in the language showing (TRAK-677). */
export const offlineLine = () => i18n.t('common:offlineTryAgain')
