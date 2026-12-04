import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/integrations/supabase/client'
import type { Database } from '@/integrations/supabase/types'
import type { Against, DidJob } from '@/lib/games/evaluation'

/* TRAK-702 (Player frame 9/14, index TRAK-690): the player's own matches, newest first: each published evaluation of
   their squad's matches, played or not (matches_for_player, the caller's rows only). Stats (TRAK-705) and My card
   (TRAK-706) read the same. */

export type PlayerMatch = Database['public']['Functions']['matches_for_player']['Returns'][number]

export const usePlayerMatches = (playerId: string | undefined) => useQuery({
  queryKey: ['player-matches', playerId],
  queryFn: async ({ signal }) => {
    const { data, error } = await supabase.rpc('matches_for_player').abortSignal(signal)
    if (error) throw error
    return data ?? []
  },
  enabled: !!playerId,
})

/** TRAK-447: no job, no "did the job". */
export const didJobOf = (match: PlayerMatch) => (match.played && match.job?.trim() ? match.did_job as DidJob | null : null)
export const againstOf = (match: PlayerMatch) => (match.played ? match.against_expectation as Against | null : null)

/** This season: matches played of the squad's, jobs done (and how many partly), and the matches above what the coach
 *  expected. shortcut: every published match counts, as the pilot has one season; filter by the season's dates when a
 *  second season starts. */
export function matchCounts(matches: PlayerMatch[]) {
  const did = matches.map(didJobOf)
  return {
    played: matches.filter(m => m.played).length,
    of: matches.length,
    jobsDone: did.filter(d => d === 'yes').length,
    partly: did.filter(d => d === 'partly').length,
    above: matches.filter(m => againstOf(m) === 'above').length,
  }
}
