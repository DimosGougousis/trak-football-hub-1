import { createContext, useContext } from 'react'
import { WifiOff } from 'lucide-react'
import { Alert } from '@/components/arc/alert/alert'
import { offlineLine, useOnline } from '@/lib/online'

/* TRAK-697 (Player frame 3/14, index TRAK-690, R7): one line at the top of the page while the device is offline, from
   states.js's pageBanner() in player_app_proposal_gold.html. It says it once for the whole page; meanwhile every
   AnswerButton and its Undo wait. It closes by itself when the device is back online. */

export function OfflineBanner() {
  const online = useOnline()
  return <Alert className="arc" open={!online} tone="warning" icon={WifiOff} title={offlineLine()} />
}

/** True on a page that shows the banner (the player frame), so a part of it doesn't say "offline" a second time (R9). */
export const PageSaysOffline = createContext(false)
/** Whether this part should say "offline" itself: only where no banner says it for the page. */
export const useSaysOffline = () => !useContext(PageSaysOffline)
