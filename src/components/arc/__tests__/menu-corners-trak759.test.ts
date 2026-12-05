import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/* TRAK-759 (Imad, 5 Dec): a shape close inside a panel follows the panel's corner, panel − border − padding, never
   below half the panel. The items in every Arc menu take it from one shared value. */

const ARC = join(__dirname, '..')
const read = (path: string) => readFileSync(join(ARC, path), 'utf8')

/** The rule's declaration for `selector` (a rule that starts a line) in a stylesheet. */
function rule(css: string, selector: string): string {
  const line = css.split('\n').find(l => l.startsWith(`${selector} {`))
  if (!line) throw new Error(`no ${selector} rule`)
  return line
}

/** Works out a token's max(calc(panel − n), calc(panel / 2)) for a panel corner in px. */
function corner(theme: string, token: string, panel: number): number {
  const match = theme.match(new RegExp(`${token}:\\s*max\\(calc\\(var\\(--radius-panel\\) - (\\d+)px\\), calc\\(var\\(--radius-panel\\) / 2\\)\\);`))
  if (!match) throw new Error(`${token} is not panel − n, floored at half the panel`)
  return Math.max(panel - Number(match[1]), panel / 2)
}

describe('TRAK-759: menu items follow the menu corner', () => {
  const theme = read('arc-theme.css')

  it('works out 10 px for menu items and 9 px for Select items with Trak\'s 16 px panels', () => {
    expect(corner(theme, '--radius-menu-item', 16)).toBe(10)
    expect(corner(theme, '--radius-select-item', 16)).toBe(9)
  })

  it('gives a theme with smaller corners its own result, never below half the panel', () => {
    // Next-gen panels are 8 px; Hellenic and Gold 10 px (src/index.css).
    expect(corner(theme, '--radius-menu-item', 8)).toBe(4)
    expect(corner(theme, '--radius-select-item', 8)).toBe(4)
    expect(corner(theme, '--radius-menu-item', 10)).toBe(5)
    expect(corner(theme, '--radius-select-item', 10)).toBe(5)
  })

  it.each([
    ['dropdown-menu/dropdown-menu.module.css', '.menu', ['.item', '.highlight']],
    ['button-group/button-group.module.css', '.menu', ['.item']],
    ['split-button/split-button.module.css', '.menu', ['.item']],
    ['blocks/page-header/page-header.module.css', '.menu', ['.item', '.highlight']],
    ['time-picker/time-picker.module.css', '.menu', ['.option']],
    ['combobox/combobox.module.css', '.popover', ['.option']],
  ])('%s: the items take --radius-menu-item', (path, panel, selectors) => {
    const css = read(path)
    expect(rule(css, panel)).toMatch(/border: 1px solid/)
    expect(rule(css, panel)).toMatch(/padding: 5px/)
    for (const selector of selectors) expect(rule(css, selector)).toMatch(/border-radius: var\(--radius-menu-item\)/)
  })

  it("select: the items take --radius-select-item", () => {
    const css = read('select/select.module.css')
    expect(rule(css, '.content')).toMatch(/border: 1px solid/)
    expect(rule(css, '.content')).toMatch(/padding: 6px/)
    expect(rule(css, '.item')).toMatch(/border-radius: var\(--radius-select-item\)/)
  })
})
