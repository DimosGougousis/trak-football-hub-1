import type { ReactNode } from 'react'
import { Navigate, useParams, useSearchParams, type Params } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { useFeatureState } from '@/components/trak/parked'
import { usePlayerMatches } from '@/lib/player-matches'
import { PLAY_IT_RIGHT } from '@/lib/play-it-right-player'

/* TRAK-708 step 1 (Player frame 14/14, index TRAK-690): with the academy's player_frame switch on, a player's old
   address lands in its new place in the frame, so the app's own old links, bookmarks and home-screen icons keep
   working. With the switch off, today's page, unchanged (R4). The landing replaces the old address, so Back doesn't
   bounce through it, and a pop-up it opens closes to its list. */

/** Where an old address goes: a fixed place, or one from its params; null while that's still being worked out. */
type To = string | ((params: Readonly<Params<string>>) => string | null)

/** An old player address. Until the switch answers, nothing, as FamilyFrame; a failed read counts as off. */
export function OldPlayerLink({ to, children }: { to: To; children: ReactNode }) {
  const frame = useFeatureState('player_frame')
  const params = useParams()
  if (!frame.known) return null
  if (!frame.on) return <>{children}</>
  const target = typeof to === 'string' ? to : to(params)
  return target === null ? null : <Navigate to={target} replace />
}

/** /player/event/<id>: a match in Matches (a published evaluation of the player's squad) opens its pop-up there; any
 *  other event, or a match not evaluated yet, its pop-up in Events. If Matches can't be read, Events. */
export function OldEventLink({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const frame = useFeatureState('player_frame')
  const matches = usePlayerMatches(frame.on ? user?.id : undefined)
  const decided = matches.data !== undefined || matches.isError
  return <OldPlayerLink to={({ id = '' }) => decided
    ? `/player/${matches.data?.some(m => m.event_id === id) ? 'matches' : 'events'}/${encodeURIComponent(id)}`
    : null}>{children}</OldPlayerLink>
}

/** TRAK-779 (Stats and Development 6/6, index TRAK-773): /player/trainings?page=play-it-right, the old player Play It
 *  Right, opens Development › Play It Right with the player look on. The rest of the old Trainings page, and Play It Right
 *  without the look (there's no Play It Right tab then), land in Events as before. Nothing until the look's switch answers. */
export function OldTrainingsLink({ children }: { children: ReactNode }) {
  const look = useFeatureState('player_look')
  const [params] = useSearchParams()
  const playItRight = params.get('page') === 'play-it-right'
  return <OldPlayerLink to={() => playItRight && !look.known ? null : playItRight && look.on ? PLAY_IT_RIGHT : '/player/events'}>{children}</OldPlayerLink>
}

/** /player/report/<id>: with the player look on, that report's Full report (TRAK-764); without it, the report over
 *  Reports, as before. Nothing until the look's switch answers. */
export function OldReportLink({ children }: { children: ReactNode }) {
  const look = useFeatureState('player_look')
  return <OldPlayerLink to={({ evaluationId = '' }) => !look.known ? null
    : `/player/development/reports/${encodeURIComponent(evaluationId)}${look.on ? '/full' : ''}`}>{children}</OldPlayerLink>
}
