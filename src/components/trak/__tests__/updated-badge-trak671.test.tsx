/**
 * TRAK-671 (coach–player rename 3/6, Makis's contract for P03): a changed event says "Updated 12 Nov" to the player,
 * the day of the coach's change on the academy's clock, through UpdatedBadge. Greek too. A parent's screens keep
 * "Changed" (they never get UpdatedBadge: ParentEvent passes no `updated`).
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { UpdatedBadge, updatedWords } from '@/components/trak'
import { showLanguage } from '@/lib/i18n'

afterEach(async () => { cleanup(); await showLanguage('en') })

// 21:30 UTC on 11 Nov is already 12 Nov in Dubai (UTC+4), still 11 Nov in Athens (UTC+2).
const AT = '2026-11-11T21:30:00Z'

describe('TRAK-671: UpdatedBadge', () => {
  it('renders "Updated 12 Nov" on the academy\'s clock', () => {
    render(<UpdatedBadge at={AT} timeZone="Asia/Dubai" />)
    expect(screen.getByText('Updated 12 Nov')).toBeInTheDocument()
  })

  it("names the academy's day, not the phone's", () => {
    expect(updatedWords(AT, 'Asia/Dubai')).toBe('Updated 12 Nov')
    expect(updatedWords(AT, 'Europe/Athens')).toBe('Updated 11 Nov')
  })

  it('says just "Updated" when the day is not known', () => {
    expect(updatedWords(null, 'Asia/Dubai')).toBe('Updated')
    expect(updatedWords('not a date')).toBe('Updated')
  })

  it('a time zone the phone does not know falls back to its own clock', () => {
    expect(updatedWords(AT, 'Not/AZone')).toMatch(/^Updated 1[12] Nov$/)
  })

  it('in Greek', async () => {
    await showLanguage('el')
    expect(updatedWords(AT, 'Asia/Dubai')).toMatch(/^Ενημερώθηκε 12 Νοε/)
  })
})
