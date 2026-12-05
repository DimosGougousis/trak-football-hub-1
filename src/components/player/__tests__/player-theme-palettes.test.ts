/**
 * The Application theme's other two dark colour sets (Hellenic Olympic and Gold, from the player app proposals). Every
 * text reads on the page and on a card, as the Next-gen look's do (player-look-trak724.test.tsx), and the bands and event
 * kinds still mark on their grounds.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PINE_BANDS } from '@/lib/types'
import { PINE_EVENT_COLOR } from '@/lib/coach-events'

const css = readFileSync(join(__dirname, '..', '..', '..', 'index.css'), 'utf8')
const hex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(' ')
// TRAK-762: the bands and event kinds are tokens, rgb(var(--t-…, r g b)); the r g b after the comma is the dark shade.
const dark = (colour: string) => colour.match(/, (\d+ \d+ \d+)\)\)$/)![1]
const tokens = (palette: string) => {
  const block = css.match(new RegExp(`:root\\.trak-nextgen\\[data-palette="${palette}"\\]\\s*\\{([\\s\\S]*?)\\n\\}`))?.[1] ?? ''
  return Object.fromEntries([...block.matchAll(/--t-([\w-]+):\s*(\d+ \d+ \d+);/g)].map(m => [m[1], m[2]]))
}
const luminance = (rgb: string) => {
  const [r, g, b] = rgb.split(' ').map(Number).map(v => v / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe.each([
  ['hellenic', { ground: '#081224', surface: '#0D1A2E', brand: '#E8BE4B', ink: '#F4F7FB', you: '#38BDF8' }],
  ['gold', { ground: '#0B0A08', surface: '#15130F', brand: '#E5B84B', ink: '#FAF6ED', you: '#7DD3FC' }],
])('the %s Application theme', (palette, from) => {
  const t = tokens(palette)

  it("takes the proposal's colours", () => {
    expect(t).toMatchObject(Object.fromEntries(Object.entries(from).map(([role, value]) => [role, hex(value)])))
  })

  it('sets every colour the Next-gen look sets except the pitch', () => {
    for (const role of ['ground', 'surface', 'raised', 'rail', 'ink', 'ink-2', 'ink-3', 'line', 'line-soft', 'line-strong',
      'brand', 'on-brand', 'you', 'on-you', 'danger', 'success', 'info', 'warning', 'attention', 'orange'])
      expect([role, t[role] !== undefined]).toEqual([role, true])
  })

  it('every text reads on the page and on a card (4.5 to 1); labels on a chip too', () => {
    for (const text of ['ink', 'ink-2', 'ink-3', 'success', 'warning', 'info', 'danger', 'orange'])
      expect([text, [t.ground, t.surface].every(bg => contrast(t[text], bg) >= 4.5)]).toEqual([text, true])
    expect(contrast(t['ink-3'], t.raised)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t['on-brand'], t.brand)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t['on-you'], t.you)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t['line-strong'], t.surface)).toBeGreaterThanOrEqual(3)
  })

  it('the five bands and the three event kinds mark on its grounds (3 to 1), and band words read (4.5 to 1)', () => {
    for (const [word, band] of Object.entries(PINE_BANDS)) {
      expect([word, [t.ground, t.surface].every(bg => contrast(dark(band.color), bg) >= 3)]).toEqual([word, true])
      expect([word, [t.ground, t.surface].every(bg => contrast(dark(band.text), bg) >= 4.5)]).toEqual([word, true])
    }
    for (const [kind, colour] of Object.entries(PINE_EVENT_COLOR))
      expect([kind, [t.ground, t.surface].every(bg => contrast(dark(colour), bg) >= 3)]).toEqual([kind, true])
  })
})
