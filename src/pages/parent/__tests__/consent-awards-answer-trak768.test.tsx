/**
 * TRAK-768: on the parent's Profile, each approved child's consent shows Recognition awards with the family's current
 * answer (no answer saved shows as off). Changing it saves the same approval again, with the notice and wording the
 * guardian approved, and only the awards answer changed. Test people are named after footballers.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '../../../../tests/support/render-app'
import { signInAs } from '../../../../tests/support/session'
import { server } from '../../../../tests/msw/server'
import { rpc, rpcRows, table, SUPABASE_URL } from '../../../../tests/msw/supabase'

let n = 0
let PARENT = { id: 'awards-answer-parent' }
const CHILD = 'child-zagorakis-768'
const CONSENT_ID = '7b0e3c3a-4a3c-4a6b-9d2a-3d1f0c2b1a68'
let purposes: Record<string, boolean>
let saved: Record<string, unknown>[]
let saveFails: boolean

beforeEach(() => {
  PARENT = { id: `awards-answer-parent-${++n}` }
  signInAs(PARENT)
  purposes = { coaching_records: true }
  saved = []
  saveFails = false
  server.use(
    http.get(`${SUPABASE_URL}/rest/v1/profiles`, ({ request }) => {
      const asked = new URL(request.url).searchParams.get('user_id') ?? ''
      if (asked.includes(PARENT.id)) return HttpResponse.json({ id: 'p', user_id: PARENT.id, role: 'parent', full_name: 'Traianos Dellas', nationality: null })
      return HttpResponse.json([{ user_id: CHILD, full_name: 'Theodoros Zagorakis' }])
    }),
    http.get(`${SUPABASE_URL}/rest/v1/parental_consents`, () => HttpResponse.json([{ id: CONSENT_ID, relationship_declared: 'legal_guardian',
      purposes, notice_version: '2026-10-09.1', consent_text: 'The wording Traianos approved.' }])),
    rpc('record_parental_consent', body => {
      if (saveFails) return { status: 503, body: { message: 'Synthetic outage' } }
      saved.push(body)
      purposes = body.p_purposes as Record<string, boolean>
      return '7b0e3c3a-4a3c-4a6b-9d2a-3d1f0c2b1a69'
    }),
    table('player_parent_links', [{ player_user_id: CHILD }]),
    table('player_details', [{ position: 'Midfielder', current_club: 'Rehearsal FC', age_group: 'U16' }]),
    table('squad_players', []), table('coach_assessments', []), table('coach_shared_feedback', []),
    table('recognition_awards', []), table('matches', []), table('game_for_family', []), table('game_review_for_family', []),
    table('notification_settings', [{ event_reminders: true }]),
    rpcRows('child_events', []), rpcRows('family_training_history', []), rpcRows('get_children_awaiting_consent', []),
    rpcRows('get_roster_children_awaiting_consent', []), rpcRows('get_my_child_logins', []), rpcRows('get_my_approved_children_awaiting_signup', []),
    rpcRows('season_plan_for_player', []), rpcRows('family_academy', [{ name: 'Rehearsal FC', logo_url: null }]),
    rpcRows('my_calendar_link', []),
    rpc('guardian_consent_applies', () => true),
    rpc('family_feature_on', () => false),
  )
})
afterEach(() => cleanup())

async function awardsSwitch() {
  renderApp('/parent/profile')
  const card = await screen.findByRole('region', { name: 'Consent for Theodoros Zagorakis' }, { timeout: 8000 })
  return within(card).findByRole('switch', { name: 'Recognition awards' })
}

describe('TRAK-768: a family changes their Recognition awards answer on Profile', { timeout: 20_000 }, () => {
  it('shows the current answer: no answer saved is off, a yes is on', async () => {
    expect(await awardsSwitch()).not.toBeChecked()
    expect(screen.getByText('Things like player of the week, seen by you and Theodoros.')).toBeInTheDocument()
    cleanup()
    purposes = { coaching_records: true, recognition: true }
    PARENT = { id: `awards-answer-parent-${++n}` }
    signInAs(PARENT)
    expect(await awardsSwitch()).toBeChecked()
  })

  it('saves the same approval with only the awards answer changed', async () => {
    const toggle = await awardsSwitch()
    await userEvent.click(toggle)
    await waitFor(() => expect(saved).toEqual([{ p_player_user_id: CHILD, p_relationship: 'legal_guardian',
      p_purposes: { coaching_records: true, recognition: true }, p_notice_version: '2026-10-09.1', p_consent_text: 'The wording Traianos approved.' }]))
    await waitFor(() => expect(toggle).toBeChecked())
    await userEvent.click(toggle)
    await waitFor(() => expect(saved[1]).toMatchObject({ p_purposes: { coaching_records: true, recognition: false } }))
    await waitFor(() => expect(toggle).not.toBeChecked())
  })

  it('says so when the answer couldn\'t be saved, and shows the answer the database holds', async () => {
    saveFails = true
    await userEvent.click(await awardsSwitch())
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn\'t save your answer. Check your connection and try again.')
    expect(await screen.findByRole('switch', { name: 'Recognition awards' })).not.toBeChecked()
  })
})
