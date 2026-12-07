import { differenceInCalendarWeeks } from 'date-fns'
import { MOMENTS, PARTS, type Moment, type Part } from '@/lib/library/play-it-right'

/* TRAK-776 (Stats and Development 3/6, index TRAK-773): Play It Right for players, in Development. The old weekly plan
   has 18 weeks, each on one part of the code (week 1 Commitment, 2 Behaviour and attitude, 3 Sportsmanship…, week 7
   Commitment again). A player's week 1 is the week their account started; after week 18 the plan goes round again.
   Only "make the call" moments for now (Kostas, 6 Dec); the rank moments and the 17–20 stories can come later. Nothing
   here is shown to a coach (Kostas, 5 Dec). */

/** The weeks of the old plan. */
export const PLAN_WEEKS = 18

/** "Make the call" moments, in the content's order. */
export const CALLS: Moment[] = MOMENTS.filter(m => m.type === 'mcq')

/** The plan's week (1–18) for a player whose account started on `started`, on `today`. Weeks start on Monday. */
export function planWeek(started: Date | null, today: Date = new Date()): number {
  const weeks = started ? differenceInCalendarWeeks(today, started, { weekStartsOn: 1 }) : 0
  return (((weeks % PLAN_WEEKS) + PLAN_WEEKS) % PLAN_WEEKS) + 1
}

/** A plan week's moments to play, in order. */
export const weekCalls = (week: number) => CALLS.filter(m => m.wk === week)

/** The part a plan week is on. */
export function partOfWeek(week: number): Part {
  const sec = weekCalls(week)[0]?.sec
  return PARTS.find(p => p.id === sec) ?? PARTS[0]
}

/** A part's moments to play, in the order the weeks bring them. */
export const partCalls = (part: Part) => CALLS.filter(m => m.sec === part.id).sort((a, b) => a.wk - b.wk)

/** Where Development's Play It Right lives. */
export const PLAY_IT_RIGHT = '/player/development/play-it-right'
