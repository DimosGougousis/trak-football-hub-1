import { useRef } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { getSettingsAccount } from '@/lib/settings-account'
import { i18n, isLanguage, showLanguage, useLanguage } from '@/lib/i18n'

/**
 * TRAK-406 (Languages 1/8): choosing the language Trak shows. It changes at once on this device, then is saved on the
 * account, so Trak opens in it on every phone and laptop the person signs in on (AccountLanguage). If the words can't
 * load (offline), nothing changes. If only the account save fails, this device keeps the new language and says so.
 * TRAK-765: Settings' switch and a player's Profile › Language rows both choose with it.
 */
export function useChooseLanguage(userId: string) {
  const { t, language } = useLanguage()
  const { refreshProfile } = useAuth()
  const busy = useRef(false)
  return async (value: string) => {
    if (!isLanguage(value) || value === language || busy.current) return
    busy.current = true
    try {
      try { await showLanguage(value) } catch { toast.error(t('settings:languageLoadError')); return }
      // From here the words are the new language's: i18n.t, not this render's t.
      try {
        const { client } = await getSettingsAccount(userId, () => true)
        const { data, error } = await client.from('profiles').update({ language: value })
          .eq('user_id', userId).select('language').maybeSingle()
        if (error || data?.language !== value) throw error ?? new Error('Language save was not confirmed')
        await refreshProfile()
        toast.success(i18n.t('settings:languageNow'))
      } catch { toast.error(i18n.t('settings:languageDeviceOnly')) }
    } finally { busy.current = false }
  }
}
