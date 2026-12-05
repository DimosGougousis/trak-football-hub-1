import { addDays, format, parseISO } from 'date-fns'
import { dayInZone } from '@/lib/evaluation'
import type { PlayerEvent } from '@/lib/player-events'
import type { PlayerMatch } from '@/lib/player-matches'

/* TRAK-737 (Player look 14/15, index TRAK-723): which Home a player sees, every day counted on the academy's clock.
   Matchday: the day of the next match, until its result is in. After a match: from the moment a result is in until
   the end of the next day. Otherwise the usual Home (TRAK-736). A player reads a result only once the coach shares it
   (matches_for_player), so "the result is in" is its published_at. Matchday wins over the day after another match. */

export type HomeDay =
  | { kind: 'matchday'; match: PlayerEvent }
  | { kind: 'after'; result: PlayerMatch; next?: PlayerEvent }
  | { kind: 'usual' }

const isMatch = (event: PlayerEvent) => (event.kind === 'match' || event.kind === 'tournament') && event.status !== 'cancelled'

export function homeDay(events: PlayerEvent[], results: PlayerMatch[], now: Date, zone: string): HomeDay {
  const today = dayInZone(zone, now)
  const shared = new Set(results.map(result => result.event_id))
  const next = events.find(event => isMatch(event) && !shared.has(event.id))
  if (next && (next.academy?.date ?? next.date) === today) return { kind: 'matchday', match: next }
  const yesterday = format(addDays(parseISO(today), -1), 'yyyy-MM-dd')
  const result = results.filter(r => dayInZone(zone, new Date(r.published_at)) >= yesterday)
    .sort((a, b) => b.published_at.localeCompare(a.published_at))[0]
  return result ? { kind: 'after', result, next } : { kind: 'usual' }
}
