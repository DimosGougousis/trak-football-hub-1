/**
 * The next-gen player look's finishes (docs/superpowers/specs/2026-12-04-player-nextgen-look-design.md): small
 * corners, the mint square before a section label, mint big figures, the selected week day and the main button
 * glowing, the soft gradient canvas. Shared pieces carry a marker everywhere; only :root.trak-nextgen styles it.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { SectionLabel } from '@/components/trak/standard/SectionLabel'
import { NumberBlock } from '@/components/trak/standard/NumberBlock'
import { SeasonSoFarTiles } from '@/components/player/SeasonSoFar'
import { Button } from '@/components/arc/button/button'

const css = readFileSync(join(__dirname, '..', '..', '..', 'index.css'), 'utf8')
/** The body of the one rule with exactly this selector. */
const rule = (selector: string) => {
  const at = css.indexOf(`\n${selector} {`)
  expect([selector, at]).not.toEqual([selector, -1])
  return css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at))
}

afterEach(cleanup)

describe('the markers on shared pieces', () => {
  it('a section label, a big figure, season tiles and an Arc button carry their marker', () => {
    render(<>
      <SectionLabel>Season</SectionLabel>
      <NumberBlock value={3} caption="matches" />
      <SeasonSoFarTiles data={{ matches: 4, starts: 2, training: null } as never} />
      <Button>Save</Button>
    </>)
    expect(screen.getByRole('heading', { name: 'Season' })).toHaveAttribute('data-section-label')
    expect(screen.getByText('3')).toHaveAttribute('data-figure')
    expect(screen.getByText('4')).toHaveAttribute('data-figure')
    expect(screen.getByText('2')).toHaveAttribute('data-figure')
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('data-variant', 'primary')
  })
})

describe('the finishes, inside the look only', () => {
  it('Arc pieces and Tailwind cards take 8 px and 6 px corners', () => {
    const arc = rule(':root.trak-nextgen .arc')
    expect(arc).toMatch(/--radius-control:\s*6px/)
    expect(arc).toMatch(/--radius-panel:\s*8px/)
    expect(arc).toMatch(/--radius-surface:\s*8px/)
    expect(rule(':root.trak-nextgen .rounded-2xl')).toMatch(/border-radius:\s*8px/)
    expect(rule(':root.trak-nextgen .rounded-xl')).toMatch(/border-radius:\s*6px/)
  })

  it('a mint square before each section label, and mint big figures', () => {
    const square = rule(':root.trak-nextgen [data-section-label]::before')
    expect(square).toMatch(/width:\s*6px/)
    expect(square).toMatch(/height:\s*6px/)
    expect(square).toMatch(/background:\s*rgb\(var\(--t-brand\)\)/)
    expect(rule(':root.trak-nextgen [data-figure]')).toMatch(/color:\s*rgb\(var\(--t-brand\)\)/)
  })

  it('the selected week day and the main button glow; the canvas has the soft gradient', () => {
    const day = rule(':root.trak-nextgen .arc-week button[aria-pressed="true"]')
    expect(day).toMatch(/border:\s*1\.5px solid rgb\(var\(--t-brand\)\)/)
    expect(day).toMatch(/box-shadow:/)
    expect(rule(':root.trak-nextgen [data-variant="primary"]')).toMatch(/box-shadow:/)
    expect(rule(':root.trak-nextgen .bg-ground')).toMatch(/background-image:\s*radial-gradient/)
  })

  it('no rule outside the look uses the markers', () => {
    const selectors = [...css.matchAll(/^([^\n{}]*)\{/gm)].map(m => m[1].trim())
    const using = selectors.filter(s => /\[data-(section-label|figure|variant)/.test(s))
    expect(using.length).toBeGreaterThan(0)
    for (const s of using) expect([s, s.startsWith(':root.trak-nextgen ')]).toEqual([s, true])
  })
})
