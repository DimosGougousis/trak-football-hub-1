import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/integrations/supabase/client'

/* TRAK-765: the player's Profile pages in the player look, at /player/profile/<page> (ProfilePages). Settings sends a
   player's /settings#<section> to the page of the same name. */
export const PROFILE_PAGES = ['calendar', 'language', 'notifications', 'account'] as const
export type ProfilePageId = typeof PROFILE_PAGES[number]
export const isProfilePage = (page: string | undefined): page is ProfilePageId => PROFILE_PAGES.includes(page as ProfilePageId)

/** Whether event reminders are on, for Profile's Notifications row. No row means on, as the switch reads it. */
export const remindersKey = (userId: string) => ['notification-settings', userId, 'event_reminders']
export function useRemindersOn(userId: string, enabled: boolean) {
  return useQuery({
    queryKey: remindersKey(userId),
    enabled,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.from('notification_settings').select('event_reminders').eq('user_id', userId).abortSignal(signal).maybeSingle()
      if (error) throw error
      return data?.event_reminders ?? true
    },
  })
}
