import { i18n, SOURCE_LANGUAGE } from '@/lib/i18n'
import type { LibraryDrill } from './drills'

/* TRAK-385 (Drill Library 1/11): how Trak fits a Library drill to a squad. Every drill has 8 levels, easiest first;
   Steve's five physical characteristics (area, numbers, targets, direction, conditions) come out of the drill's
   template, the number of players and the level. Ported from the 8 Nov mockup; the numbers are Claude's, not yet
   checked by Steve.
   TRAK-409 (Languages 4/8): the words come from src/locales/<language>/drillFit.json. Every function takes the language
   last, English unless asked: a plan saves English details (fromLibrary) and Who's here compares them with English
   (turnout.ts), so only screens pass the language showing (`shownLanguage()`), and a Greek screen never makes a planned
   drill look changed. */

/** The language a screen shows the Library's words in. */
export const shownLanguage = () => i18n.language || SOURCE_LANGUAGE
const wordsIn = (lang: string) => i18n.getFixedT(lang, 'drillFit')

export const LEVELS = 8
/** Kostas, 8 Nov: every drill starts at the standard level, level 4 of 8 (Trak has no team level to start from). */
export const START_LEVEL = 3
/** The mockup's Players today runs from 8 to 20. */
export const PLAYERS_TODAY = { min: 8, max: 20 } as const
/** A drill fitted to a squad we don't know the size of. */
export const FALLBACK_PLAYERS = 15

/** How many players a squad's drills are fitted to: the roster, kept to what a drill can be drawn for. */
export const squadPlayers = (roster: number | null | undefined) =>
  roster ? Math.min(PLAYERS_TODAY.max, Math.max(PLAYERS_TODAY.min, roster)) : FALLBACK_PLAYERS

/** Steve's five characteristics, in his order. The keys are the plan's own (PlanDrill in ../parts.ts). `name` is English;
 *  screens show detailName(). */
export const DETAILS = [
  { key: 'area', name: 'Area shape and size' },
  { key: 'numbers', name: 'Numbers' },
  { key: 'targets', name: 'Targets' },
  { key: 'direction', name: 'Direction' },
  { key: 'conditions', name: 'Conditions' },
] as const

export type DetailKey = (typeof DETAILS)[number]['key']

/** A characteristic's name in `lang`. */
export const detailName = (key: DetailKey, lang = SOURCE_LANGUAGE as string) => wordsIn(lang)(`detail_${key}`)
export type Details = Record<DetailKey, string>

type Grid = { att: number; def: number }

/** What the pitch picture (TRAK-386) draws, to scale in metres. */
export type Draw =
  | { type: 'scatter'; att: number; def: number; side: number; noBall?: boolean }
  | { type: 'square'; grids: Grid[]; side: number }
  | { type: 'game'; s: number; sb?: number; j: number; L: number; W: number; oneGoal?: boolean; noGoals?: boolean; target?: boolean; keeper: '' | 'left' | 'right' }
  | { type: 'pairs'; pairs: number; odd: boolean; gap: number }
  | { type: 'shoot'; g: number; n: number; dist: number; angle: boolean }

/** Who a dot on the picture is: the main group (attackers, Team A, players), the other group (defenders, Team B) or
 *  the extras (keepers, spare players, the target). The pitch picture (TRAK-386) picks each one's colour. */
export type Role = 'main' | 'other' | 'extra'

export type Fitted = { details: Details; draw: Draw; legend: [role: Role, label: string][] }

/* Each template's numbers, level by level (easiest first). */
const SQ = [[.2, 24, 0], [.25, 19, 3], [.25, 15, 3], [.25, 15, 2], [.3, 12, 2], [.33, 10, 2], [.36, 9, 1], [.4, 8, 1]] // defenders' share, room per player (m²), touches
const BE = [[.15, 24], [.2, 20], [.2, 16], [.25, 16], [.25, 13], [.3, 13], [.3, 11], [.35, 11]] // defenders' share, room per player
const GA = [[2, 120, 0], [2, 100, 0], [1, 100, 0], [1, 85, 0], [1, 70, 3], [0, 70, 2], [0, 55, 2], [0, 45, 1]] // spare players, room per player, touches
const PR = [[6, 3, 'footStronger'], [8, 3, 'footStronger'], [8, 2, 'footStronger'], [10, 2, 'footEither'], [12, 2, 'footEither'], [12, 1, 'footEither'], [15, 1, 'footEither'], [15, 1, 'footWeaker']] as const // gap (m), touches, foot
const SH = [[8, 'serveStill2'], [10, 'serveStill2'], [12, 'serveStill2'], [12, 'serveRolling2'], [14, 'serveRolling2'], [14, 'serveRolling1'], [16, 'serveRolling1'], [16, 'serveSide1']] as const
const KP = [[16, 'serveChest'], [14, 'serveChest'], [14, 'serveLow'], [12, 'serveLow'], [12, 'serveDriven'], [10, 'serveDriven'], [10, 'serveDrivenSides'], [8, 'serveDrivenSides']] as const
const GR = [[10, 0], [10, 3], [12, 3], [12, 2], [14, 2], [14, 2], [16, 1], [16, 1]] // square size (m), touches
const FN = [[3, 1, 40, 30, 0], [3, 1, 35, 30, 0], [3, 2, 35, 30, 0], [4, 2, 35, 30, 0], [4, 3, 35, 25, 3], [4, 3, 30, 25, 2], [5, 4, 30, 25, 2], [5, 4, 30, 25, 1]] // attackers, defenders, length, width, touches
const FM = [[3, 40, 30, 0], [4, 35, 30, 0], [4, 35, 30, 0], [5, 35, 30, 0], [5, 35, 25, 3], [6, 30, 25, 2], [6, 30, 25, 2], [7, 30, 25, 1]] // players each side, length, width, touches
const FR = [22, 22, 20, 20, 18, 18, 16, 15] // box size (m)
const LP = [20, 20, 25, 25, 30, 30, 35, 40] // long passes and keepers' distribution: gap (m), TRAK-388

const MAIN: Role = 'main', OTHER: Role = 'other', EXTRA: Role = 'extra'

const round5 = (x: number) => Math.max(15, Math.round(x / 5) * 5)
const join = (...parts: string[]) => parts.filter(Boolean).join('. ')
const level = (i: number) => Math.min(LEVELS - 1, Math.max(0, Math.round(i)))

/** The drill's own rule at a level. */
export const ruleAt = (d: Pick<LibraryDrill, 'rule'>, i: number) =>
  d.rule === undefined ? '' : typeof d.rule === 'string' ? d.rule : d.rule[level(i)]

const details = (area: string, numbers: string, targets: string, direction: string, conditions: string): Details =>
  ({ area, numbers, targets, direction, conditions })

/** The drill fitted to `n` players at level `i` (0–7), in `lang`. A screen passes the drill as shown (shownDrill) with
 *  shownLanguage(), so its own rule and targets read in the same language. */
export function fit(d: LibraryDrill, n: number, i: number, lang = SOURCE_LANGUAGE as string): Fitted {
  i = level(i)
  const rule = ruleAt(d, i), w = wordsIn(lang)
  const touches = (t: number) => t === 0 ? w('touchesAny') : w('touches', { count: t })
  const square = (side: number) => w('square', { side }), rect = (L: number, W: number) => w('rect', { L, W })
  const pairsOf = (pairs: number, odd: boolean) => odd ? w('pairsAndThree', { pairs: pairs - 1 }) : w('pairs', { pairs })
  switch (d.template) {
    case 'warm':
      return { details: details(square(20), w('players', { n }), w('none'), w('nonDir'), rule),
        draw: { type: 'scatter', att: n, def: 0, side: 20, noBall: true }, legend: [[MAIN, w('legendPlayers')]] }
    case 'free': {
      // TRAK-388: `solo` drills give everyone a ball and no partner (Dribble through the gates).
      const side = FR[i], pairs = Math.floor(n / 2)
      const numbers = d.solo ? w('ballEach', { n }) : pairsOf(pairs, n % 2 === 1)
      return { details: details(square(side), numbers, d.targets || w('noneFollow'), w('nonDir'), rule),
        draw: { type: 'scatter', att: n, def: 0, side }, legend: [[MAIN, w('legendPlayers')]] }
    }
    case 'groups': {
      const [side, t] = GR[i], g = Math.max(2, Math.round(n / 5)), base = Math.floor(n / g), extra = n % g
      const grids = Array.from({ length: g }, (_, k) => {
        const s = base + (k < extra ? 1 : 0), def = d.shadow ? (s >= 6 ? 2 : 1) : 0
        return { att: s - def, def }
      })
      return { details: details(w('squareEach', { side }), w('groups', { n, g }), w('nextCone'), w('nonDirRound'), join(touches(t), rule)),
        draw: { type: 'square', grids, side }, legend: d.shadow ? [[MAIN, w('legendPassers')], [OTHER, w('legendMovers')]] : [[MAIN, w('legendPlayers')]] }
    }
    case 'func': {
      // TRAK-388: `group` fixes the numbers in each turn (1 v 1 to goal); the level still sets the room and touches.
      const [a0, b0, L0, W0, t] = FN[i], [a, b] = d.group ?? [a0, b0]
      // 10 Nov read-through: fewer players in each turn get a smaller area, in proportion (1 v 1 is about 20x15 m).
      const k = Math.sqrt((a + b) / (a0 + b0)), L = round5(L0 * k), W = round5(W0 * k)
      return { details: details(rect(L, W), w('funcTurns', { n, a, b }), w('oneGoal'), w('attackGoal'), join(touches(t), rule)),
        draw: { type: 'game', s: a, sb: b, j: 0, L, W, oneGoal: true, keeper: '' }, legend: [[MAIN, w('legendAttackers')], [OTHER, w('legendDefenders')]] }
    }
    case 'funcm': {
      // 10 Nov read-through: at most about three wait to rotate in, so an easier level never leaves half the squad idle.
      const [a0, L, W, t] = FM[i], half = Math.floor((n - 1) / 2), a = Math.min(half, Math.max(a0, half - 1)), rest = n - a * 2 - 1
      return { details: details(rect(L, W), rest ? w('funcmRest', { n, a, rest }) : w('funcm', { n, a }), w('oneGoal'), w('attackGoal'), join(touches(t), rule)),
        draw: { type: 'game', s: a, sb: a, j: 0, L, W, oneGoal: true, keeper: 'right' }, legend: [[MAIN, w('legendAttackers')], [OTHER, w('legendDefenders')], [EXTRA, w('legendKeeper')]] }
    }
    case 'square': {
      if (d.ballEach) {
        const [r, a] = BE[i], def = Math.max(1, Math.round(n * r)), side = Math.round(Math.sqrt(a * n))
        return { details: details(square(side), w('ballHunting', { with: n - def, def }), w('keepYourBall'), w('nonDir'), rule),
          draw: { type: 'scatter', att: n - def, def, side }, legend: [[MAIN, w('legendWithBall')], [OTHER, w('legendDefenders')]] }
      }
      const [r, a, t] = SQ[i], g = d.grids === 2 ? 2 : d.third ? 1 : n >= 14 ? 2 : 1
      const sizes = g === 2 ? [Math.ceil(n / 2), Math.floor(n / 2)] : [n]
      const grids = sizes.map(s => { const def = Math.max(1, Math.round(s * (d.third ? 1 / 3 : r))); return { att: s - def, def } })
      // 10 Nov read-through: a three-team game plays inside the area, so it needs far more room than a rondo round it.
      const side = Math.round(Math.sqrt(a * (d.third ? 2.5 : 1) * sizes[0]))
      const vs = (k: number) => `${grids[k].att}v${grids[k].def}`
      const ov = g === 1 ? vs(0)
        : grids[0].att === grids[1].att && grids[0].def === grids[1].def ? w('ovEach', { ov: vs(0) })
        : w('ovAnd', { first: vs(0), second: vs(1) })
      return { details: details(g === 2 ? w('squareEach', { side }) : square(side), w('playersOv', { n, ov }), d.targets || w('keepBall'), w('nonDir'), join(touches(t), rule)),
        draw: { type: 'square', grids, side }, legend: [[MAIN, w('legendAttackers')], [OTHER, w('legendDefenders')]] }
    }
    case 'game': {
      const [j0, a, t] = GA[i], N = n - (d.keeper ? 1 : 0)
      const j = d.keeper ? N % 2 : (N - j0) % 2 ? j0 + 1 : j0, s = (N - j) / 2
      const L = round5(Math.sqrt(n * a * 1.5)), W = round5(L / 1.5)
      const legend: Fitted['legend'] = [[MAIN, w('legendTeamA')], [OTHER, w('legendTeamB')]]
      if (j) legend.push([EXTRA, w('legendSpare')])
      if (d.keeper) legend.push([EXTRA, w('legendKeeper')])
      const numbers = j ? w(d.keeper ? 'gameSpareKeeper' : 'gameSpare', { n, s, j }) : w(d.keeper ? 'gameKeeper' : 'game', { n, s })
      return {
        details: details(rect(L, W), numbers,
          d.targets || (d.noGoals ? w('keepBall') : w('twoGoals')), d.noGoals ? w('nonDir') : w('attackEnd'), join(touches(t), rule)),
        draw: { type: 'game', s, j, L, W, noGoals: d.noGoals, target: d.overlay === 'target', keeper: d.keeper ? 'left' : '' }, legend,
      }
    }
    case 'pairs': {
      // TRAK-388: `long` drills (long passes, a keeper's throws and kicks) are 20 to 40 m apart.
      const [gap0, t, foot] = PR[i], gap = d.long ? LP[i] : gap0, pairs = Math.floor(n / 2), odd = n % 2 === 1
      return { details: details(w('gap', { gap }), pairsOf(pairs, odd), w('yourPartner'), w('backForth'), d.rule ? rule : w('touchesFoot', { touches: touches(t), foot: w(foot) })),
        draw: { type: 'pairs', pairs, odd, gap }, legend: [[MAIN, w('legendPlayers')]] }
    }
    case 'shoot': {
      const [dist, c] = (d.focus === 'goalkeeping' ? KP : SH)[i], g = n > 10 ? 2 : 1
      // TRAK-388: a drill's own rule replaces the serve (Sweep behind the line).
      return { details: details(w('fromGoal', { dist }), w(g === 2 ? 'shootTwo' : 'shootOne', { n }), w('oneGoal'), w('atGoal'), d.rule ? rule : w(c)),
        draw: { type: 'shoot', g, n, dist, angle: !!d.angle }, legend: [[MAIN, w(d.focus === 'goalkeeping' ? 'legendServers' : 'legendShooters')], [EXTRA, w('legendKeeper')]] }
    }
  }
}

const sameDetails = (a: Details, b: Details) => DETAILS.every(({ key }) => a[key] === b[key])

/** Easier (-1) or Harder (+1): the next level that really changes something for `n` players, so the button never
 *  does nothing; null at the end of the scale. */
export function nextLevel(d: LibraryDrill, n: number, i: number, by: -1 | 1): number | null {
  const now = fit(d, n, i).details
  for (let k = level(i) + by; k >= 0 && k < LEVELS; k += by) if (!sameDetails(now, fit(d, n, k).details)) return k
  return null
}

export type Direction = 'easier' | 'harder'

/** The sentence that teaches: why a change makes the drill easier or harder. Empty when there's nothing to say. */
export function reason(key: DetailKey, dir: Direction, d: Pick<LibraryDrill, 'template' | 'focus'>, lang = SOURCE_LANGUAGE as string): string {
  const shoot = d.template === 'shoot', pairs = d.template === 'pairs', keeper = d.focus === 'goalkeeping'
  const w = wordsIn(lang), why = (which: 'GroupsArea' | 'Pace' | 'FunctionNumbers' | 'Keeper' | 'Shoot' | 'Pairs' | 'Area' | 'Numbers' | 'Conditions') =>
    w(`why${which}${dir === 'harder' ? 'Harder' : 'Easier'}`)
  if (d.template === 'groups' && key === 'area') return why('GroupsArea')
  if ((d.template === 'warm' || d.template === 'free') && key === 'conditions') return why('Pace')
  if (d.template === 'funcm' && key === 'numbers') return why('FunctionNumbers')
  switch (key) {
    case 'area':
      if (keeper) return why('Keeper')
      if (shoot) return why('Shoot')
      if (pairs) return why('Pairs')
      return why('Area')
    case 'numbers': return why('Numbers')
    case 'conditions': return why('Conditions')
    default: return ''
  }
}

export type Change = { key: DetailKey; name: string; from: string; to: string; why: string }

/** What the last press changed, as the drill page and View drill say it: Easier, Harder or Players today. */
export type Changed = { title: string; items: Change[] }

export const changedBy = (by: -1 | 1, items: Change[], lang = SOURCE_LANGUAGE as string): Changed =>
  ({ title: wordsIn(lang)(by > 0 ? 'harderTitle' : 'easierTitle'), items })

/** What changed between two fits of the same drill, detail by detail. `dir` adds the why; null (Players today) leaves
 *  it out, because more players isn't easier or harder. */
export function changes(a: Fitted, b: Fitted, dir: Direction | null, d: Pick<LibraryDrill, 'template' | 'focus'>, lang = SOURCE_LANGUAGE as string): Change[] {
  return DETAILS.filter(({ key }) => a.details[key] !== b.details[key])
    .map(({ key }) => ({ key, name: detailName(key, lang), from: a.details[key], to: b.details[key], why: dir ? reason(key, dir, d, lang) : '' }))
}

/** Easier or Harder in one go: the new level and what changed, or null when there's no further to go. */
export function step(d: LibraryDrill, n: number, i: number, by: -1 | 1, lang = SOURCE_LANGUAGE as string): { level: number; changes: Change[] } | null {
  const to = nextLevel(d, n, i, by)
  return to === null ? null : { level: to, changes: changes(fit(d, n, i, lang), fit(d, n, to, lang), by > 0 ? 'harder' : 'easier', d, lang) }
}

/** Players today: the drill refitted for `to` players at the same level, and what changed. */
export function refit(d: LibraryDrill, from: number, to: number, i: number, lang = SOURCE_LANGUAGE as string): Change[] {
  return changes(fit(d, from, i, lang), fit(d, to, i, lang), null, d, lang)
}
