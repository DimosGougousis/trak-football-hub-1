/**
 * TRAK-566 (Imad's phone review, 23 Nov): on a player's page, the profile and avatar pencils opened their sheet at half
 * height, so the top half of the phone still showed the page behind. Imad, 30 Nov: they open at 92%, as Position and
 * roles and the objectives already do (TRAK-353, TRAK-354), and as every tall sheet in Trak.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { PlayerFactsEditor } from '../PlayerFactsEditor'
import { PlayerAvatarEditor } from '../PlayerAvatarEditor'

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {}, SUPABASE_FUNCTIONS_URL: 'https://test.supabase.co/functions/v1', SUPABASE_PUBLISHABLE_KEY: 'test-anon-key',
}))

const PLAYER = '56600000-0000-4000-8000-000000000001'
const COACH = '56600000-0000-4000-8000-0000000000c1'
const onPage = (node: ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>)
afterEach(cleanup)

// The test setup's screen is a phone (no side menu), so each pencil opens the bottom sheet, not the laptop's card.
describe("TRAK-566: a player's page, on a phone", () => {
  it('the profile sheet opens at its tallest stop', async () => {
    // TRAK-565: the page opens it (About's pencil, or the laptop card's menu).
    onPage(<PlayerFactsEditor playerId={PLAYER} name="Paolo Maldini" coachId={COACH} facts={{ foot: null, nationality: null, traits: [], born: null }} open onOpenChange={() => {}} />)
    await screen.findByRole('dialog', { name: "Paolo's profile" })
    expect(screen.getByRole('button', { name: 'Collapse sheet' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('the avatar sheet opens at its tallest stop', async () => {
    onPage(<PlayerAvatarEditor playerId={PLAYER} name="Paolo Maldini" coachId={COACH}><span>face</span></PlayerAvatarEditor>)
    fireEvent.click(screen.getByRole('button', { name: "Edit Paolo's avatar" }))
    await screen.findByRole('dialog', { name: "Paolo's avatar" })
    expect(screen.getByRole('button', { name: 'Collapse sheet' })).toHaveAttribute('aria-expanded', 'true')
  })
})
