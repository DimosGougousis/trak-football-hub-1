import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/contexts/AuthContext'
import type { PlayerEvent } from '@/lib/player-events'
import { lineUpOf, sharedPlan, type LineUp, type SharedPlan } from './share'

/* TRAK-286 (Games 4/8): a child's shared game plans, read as the child or as one of their guardians. The database
   opens only that child's copies, and the job and the note to the child alone (game_for_family, game_for_player); a match that's
   cancelled, or an academy with Games off, opens none. Read through the child's roster rows, as "Can't make it" is. */

/** The child's roster rows: their copies are keyed by these. Also read by the reviews (TRAK-289). */
export async function rosterRows(childId: string, signal: AbortSignal) {
  const { data, error } = await supabase.from('squad_players').select('id').eq('linked_player_id', childId)
    .abortSignal(signal).retry(false)
  if (error) throw error
  return data ?? []
}

/** One match's plan as this reader may read it, or null when it isn't shared with this child. The coach's name comes
 *  with the copy: a player can't read their coach's profile (TRAK-300). TRAK-441: a player reads the squad's line-up
 *  too; a guardian's page never asks for it (the database wouldn't open it either). */
export async function fetchSharedPlan(childId: string, eventId: string, asPlayer: boolean, signal: AbortSignal):
  Promise<{ plan: SharedPlan; coachName: string | null; lineUp: LineUp | null } | null> {
  const rows = await rosterRows(childId, signal)
  if (!rows.length) return null
  const { data: family, error } = await supabase.from('game_for_family').select('squad_player_id, role, changed_at, coach_name')
    .eq('event_id', eventId).in('squad_player_id', rows.map(row => row.id)).abortSignal(signal).retry(false).maybeSingle()
  if (error) throw error
  if (!family) return null
  const player = asPlayer ? await supabase.from('game_for_player').select('goals, job, note, changed_at').eq('event_id', eventId)
    .eq('squad_player_id', family.squad_player_id).abortSignal(signal).retry(false).maybeSingle() : null
  if (player?.error) throw player.error
  const lineUp = asPlayer ? await supabase.from('game_lineup_for_players').select('squad_player_id, role, slot, name, formation')
    .eq('event_id', eventId).abortSignal(signal).retry(false) : null
  if (lineUp?.error) throw lineUp.error
  return { plan: sharedPlan(family, player?.data ?? null), coachName: family.coach_name.trim() || null,
    lineUp: lineUpOf(lineUp?.data ?? [], family.squad_player_id) }
}

/** The child's matches with a shared plan: true when a later share changed it for this reader. */
export async function fetchSharedPlans(childId: string, asPlayer: boolean, signal: AbortSignal): Promise<Map<string, boolean>> {
  const ids = (await rosterRows(childId, signal)).map(row => row.id)
  if (!ids.length) return new Map()
  const [family, player] = await Promise.all([
    supabase.from('game_for_family').select('event_id, changed_at').in('squad_player_id', ids).abortSignal(signal).retry(false),
    asPlayer ? supabase.from('game_for_player').select('event_id, changed_at').in('squad_player_id', ids).abortSignal(signal).retry(false) : null,
  ])
  if (family.error) throw family.error
  if (player?.error) throw player.error
  const plans = new Map((family.data ?? []).map(row => [row.event_id, row.changed_at != null]))
  for (const row of player?.data ?? []) if (row.changed_at != null && plans.has(row.event_id)) plans.set(row.event_id, true)
  return plans
}

/** TRAK-441 slice 4: the child's place in each match whose plan is shared (starter, bench, not_selected), for the
 *  family lists' badges. The same copies a guardian reads; no job, no note. */
export async function fetchSharedRoles(childId: string, signal: AbortSignal): Promise<Map<string, string>> {
  const ids = (await rosterRows(childId, signal)).map(row => row.id)
  if (!ids.length) return new Map()
  const { data, error } = await supabase.from('game_for_family').select('event_id, role').in('squad_player_id', ids).abortSignal(signal).retry(false)
  if (error) throw error
  // Not attending never reaches a family: the database's copy reads Not selected (20261107100000).
  return new Map((data ?? []).map(row => [row.event_id, row.role === 'not_attending' ? 'not_selected' : row.role]))
}

/** TRAK-728: where the child starts in each match whose line-up is shared with players: the formation and their slot,
 *  for "You're starting, defender" (lineName). The same read as the event pop-up's line-up (TRAK-704), the child's own
 *  rows only. */
export async function fetchOwnSlots(childId: string, signal: AbortSignal): Promise<Map<string, { formation: string; slot: number }>> {
  const ids = (await rosterRows(childId, signal)).map(row => row.id)
  if (!ids.length) return new Map()
  const { data, error } = await supabase.from('game_lineup_for_players').select('event_id, slot, formation')
    .in('squad_player_id', ids).eq('role', 'starter').abortSignal(signal).retry(false)
  if (error) throw error
  const slots = new Map<string, { formation: string; slot: number }>()
  for (const row of data ?? []) if (row.formation && row.slot != null) slots.set(row.event_id, { formation: row.formation, slot: row.slot })
  return slots
}

export function useOwnSlots(childId: string | undefined) {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['own-slots', user?.id, childId],
    queryFn: ({ signal }) => fetchOwnSlots(childId!, signal),
    enabled: !!user && !!childId,
    networkMode: 'always',
  })
}

export function useSharedRoles(childId: string | undefined) {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['shared-roles', user?.id, childId],
    queryFn: ({ signal }) => fetchSharedRoles(childId!, signal),
    enabled: !!user && !!childId,
    networkMode: 'always',
  })
}

export function useSharedPlan(event: PlayerEvent, childId: string, asPlayer: boolean) {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['shared-plan', user?.id, childId, event.id, asPlayer],
    queryFn: ({ signal }) => fetchSharedPlan(childId, event.id, asPlayer, signal),
    enabled: !!user && event.kind === 'match',
    networkMode: 'always',
  })
}

export function useSharedPlans(childId: string | undefined, asPlayer: boolean) {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['shared-plans', user?.id, childId, asPlayer],
    queryFn: ({ signal }) => fetchSharedPlans(childId!, asPlayer, signal),
    enabled: !!user && !!childId,
    networkMode: 'always',
  })
}

/** The event card's badge: none, Plan shared, or Updated, which lasts until kick-off (Imad, 28 Oct). */
export const planBadge = (updated: boolean | undefined, event: Pick<PlayerEvent, 'startsAt'>, now = Date.now()) =>
  updated === undefined ? null : updated && (!event.startsAt || now < Date.parse(event.startsAt)) ? 'updated' as const : 'shared' as const
