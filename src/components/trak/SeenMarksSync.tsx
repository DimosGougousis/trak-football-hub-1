import { useEffect } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { forgetSeenOwner, pullSeenMarks } from '@/lib/seen-marks'

/* TRAK-681 fix 11: what the signed-in person has already seen comes from their account (src/lib/seen-marks.ts): read
   on sign-in, and again when the page comes back into view after a while, so marks made on another device since show
   here. Signing out stops saving for the person who left. */

const AGAIN_AFTER_MS = 60_000

export function SeenMarksSync() {
  const { user } = useAuth()
  const userId = user?.id
  useEffect(() => {
    if (!userId) { forgetSeenOwner(); return }
    let last = Date.now()
    void pullSeenMarks(userId)
    const back = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < AGAIN_AFTER_MS) return
      last = Date.now()
      void pullSeenMarks(userId)
    }
    document.addEventListener('visibilitychange', back)
    return () => { document.removeEventListener('visibilitychange', back); forgetSeenOwner() }
  }, [userId])
  return null
}
