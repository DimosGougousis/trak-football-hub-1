/**
 * TRAK-409 (Languages 4/8), part 2: the words Trak builds around a Library drill (its five details, the picture's key,
 * Easier / Harder and why, the screen-reader line) in Greek. Screens pass the language showing; everything else gets
 * English, so a plan saves English details and Who's here keeps comparing English with English.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { i18n, showLanguage, SOURCE_LANGUAGE } from '@/lib/i18n'
import { changedBy, describePitch, detailName, DETAILS, fit, LIBRARY, libraryDrill, refit, shownDrill, shownLanguage, START_LEVEL, step } from '@/lib/training/library'
import { fromLibrary } from '@/lib/training/parts'
import { adapt } from '@/lib/training/turnout'
import english from '@/locales/en/drillFit.json'
import greek from '@/locales/el/drillFit.json'

afterEach(async () => { await i18n.changeLanguage(SOURCE_LANGUAGE) })

const keepTheBall = libraryDrill('lib-keep-the-ball')!
// Words Greek coaches use as they are: joker (a spare player), overlap, and Trak itself.
const LOANWORDS = /\b(joker|overlap|Trak)\b/gi
const LATIN = { test: (s: string) => /[A-Za-z]{3,}/.test(s.replace(LOANWORDS, '')) }

describe('TRAK-409: the Library\'s own words around a drill, in Greek', () => {
  it('has every English word in Greek, with the same {{…}} slots', () => {
    expect(Object.keys(greek).sort()).toEqual(Object.keys(english).sort())
    for (const [key, words] of Object.entries(english)) {
      const slots = (s: string) => [...s.matchAll(/{{(\w+)}}/g)].map(m => m[1]).sort()
      expect(slots((greek as Record<string, string>)[key]), key).toEqual(slots(words))
    }
  })

  it('stays English unless a language is asked for, even with Greek showing', async () => {
    const before = fit(keepTheBall, 12, START_LEVEL)
    await showLanguage('el')
    expect(fit(keepTheBall, 12, START_LEVEL)).toEqual(before)
    expect(before.details).toEqual({ area: '13x13 m', numbers: '12 players, 9v3', targets: 'Keep the ball', direction: 'Non-directional', conditions: '2 touches' })
  })

  it('every drill, at every size and level, reads in Greek: no English word left but the v in 9v3', async () => {
    await showLanguage('el')
    expect(shownLanguage()).toBe('el')
    for (const d of LIBRARY) for (const n of [8, 11, 15, 20]) for (let level = 0; level < 8; level++) {
      const shown = shownDrill(d), f = fit(shown, n, level, 'el')
      for (const key of DETAILS.map(x => x.key)) expect(LATIN.test(f.details[key]), `${d.id} ${n} ${level} ${key}: ${f.details[key]}`).toBe(false)
      for (const [, label] of f.legend) expect(LATIN.test(label), `${d.id} legend: ${label}`).toBe(false)
      expect(LATIN.test(describePitch(shown, f, 'el')), `${d.id} picture`).toBe(false)
    }
  })

  it('Easier, Harder and Players today say what changed, and why, in Greek', async () => {
    await showLanguage('el')
    const shown = shownDrill(keepTheBall)
    const harder = step(shown, 12, START_LEVEL, 1, 'el')!
    const said = changedBy(1, harder.changes, 'el')
    expect(said.title).toBe('Πιο δύσκολο. Τι άλλαξε το Trak:')
    expect(harder.changes.map(c => c.name)).toContain(detailName('area', 'el'))
    for (const c of harder.changes) expect(LATIN.test(`${c.name} ${c.from} ${c.to} ${c.why}`), c.key).toBe(false)
    expect(refit(shown, 12, 13, START_LEVEL, 'el').every(c => !LATIN.test(`${c.name} ${c.from} ${c.to}`))).toBe(true)
  })

  it('a plan saved with Greek showing is English, and Who\'s here compares it as before', async () => {
    const saved = fromLibrary(keepTheBall, 12, START_LEVEL)
    const sameDay = adapt(saved, 12, 12).status, moreCame = adapt(saved, 15, 12)
    await showLanguage('el')
    const planned = fromLibrary(keepTheBall, 12, START_LEVEL)
    expect(planned).toEqual(saved)
    expect(planned.numbers).toBe('12 players, 9v3')
    expect(adapt(planned, 12, 12).status).toBe(sameDay)
    const now = adapt(planned, 15, 12)
    expect(now.status).toBe(moreCame.status)
    expect('details' in now && now.details).toEqual('details' in moreCame && moreCame.details)
  })
})
