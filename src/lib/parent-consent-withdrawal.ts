import { supabase } from '@/integrations/supabase/client'
import { createOnboardingSession } from './onboarding-session'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/integrations/supabase/types'

// Generated types predate these existing September RPC/table contracts.
// Keep this narrow adapter local; runtime responses are validated below.
type WithdrawalDatabase = Database & { public: {
  Tables: { parental_consents: {
    Row: { id: string; parent_user_id: string; player_user_id: string; withdrawn_at: string | null
      relationship_declared: string; purposes: unknown; notice_version: string; consent_text: string }
    Insert: never
    Update: never
    Relationships: []
  } }
  Functions: {
    withdraw_parental_consent: { Args: { p_player_user_id: string }; Returns: number }
    withdraw_roster_consent: { Args: { p_roster_child_id: string }; Returns: number }
    guardian_consent_applies: { Args: { p_child: string }; Returns: boolean }
  }
} }

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function parentAccount(parentId: string, signal: AbortSignal) {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
  if (!data.session || data.session.user.id !== parentId) throw new Error('Your account changed')
  const account = await createOnboardingSession(data.session)
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
  if (!account.user.email_confirmed_at) throw new Error('Verify your email first')
  const { data: profile, error: profileError } = await account.client.from('profiles')
    .select('role').eq('user_id', parentId).abortSignal(signal).retry(false).maybeSingle()
  if (profileError) throw profileError
  if (profile?.role !== 'parent') throw new Error('Use your parent account')
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
  return account.client as unknown as SupabaseClient<WithdrawalDatabase>
}

/** TRAK-768: this guardian's active approval. `awards` is its Recognition awards answer; no answer saved is false.
 *  `again` is what record_parental_consent needs to save the same approval with another answer, when the row has it. */
export type OwnConsent = {
  awards: boolean
  again: { relationship: 'parent' | 'legal_guardian'; purposes: Record<string, unknown>; noticeVersion: string; text: string } | null
}

/** Own approval only: another guardian's approval is a separate record. Null when there is none. */
export async function ownConsent(parentId: string, childId: string, signal: AbortSignal): Promise<OwnConsent | null> {
  const client = await parentAccount(parentId, signal)
  const { data, error } = await client.from('parental_consents').select('id, relationship_declared, purposes, notice_version, consent_text')
    .eq('parent_user_id', parentId).eq('player_user_id', childId).is('withdrawn_at', null)
    .abortSignal(signal).retry(false)
  if (error) throw error
  if (!Array.isArray(data) || data.some(row => !row || typeof row.id !== 'string' || !uuid.test(row.id))) {
    throw new Error('Unconfirmed consent status')
  }
  const row = data[0]
  if (!row) return null
  const purposes = row.purposes && typeof row.purposes === 'object' ? row.purposes as Record<string, unknown> : null
  const relationship = row.relationship_declared
  const complete = purposes && (relationship === 'parent' || relationship === 'legal_guardian')
    && typeof row.notice_version === 'string' && typeof row.consent_text === 'string'
  return { awards: purposes?.recognition === true,
    again: complete ? { relationship, purposes, noticeVersion: row.notice_version, text: row.consent_text } : null }
}

export async function hasOwnConsent(parentId: string, childId: string, signal: AbortSignal): Promise<boolean> {
  return (await ownConsent(parentId, childId, signal)) !== null
}

/** TRAK-177: false only for a child at or over their academy's consent age, who
 *  decides alone. Not knowing counts as applying: the line stays, never hidden by a guess. */
export async function guardianConsentApplies(parentId: string, childId: string, signal: AbortSignal): Promise<boolean> {
  const client = await parentAccount(parentId, signal)
  const { data, error } = await client.rpc('guardian_consent_applies', { p_child: childId }).abortSignal(signal).retry(false)
  return Boolean(error) || data !== false
}

export async function withdrawOwnConsent(parentId: string, childId: string, signal: AbortSignal): Promise<void> {
  const client = await parentAccount(parentId, signal)
  const { data, error } = await client.rpc('withdraw_parental_consent', { p_player_user_id: childId })
    .abortSignal(signal).retry(false)
  if (error) throw error
  // Zero is a confirmed idempotent completion; null or a string is not.
  if (typeof data !== 'number' || !Number.isSafeInteger(data) || data < 0) throw new Error('Unconfirmed withdrawal')
}

/** TRAK-98: withdraw for a rostered child who has no account yet. Own approval only. */
export async function withdrawRosterConsent(parentId: string, rosterChildId: string, signal: AbortSignal): Promise<void> {
  const client = await parentAccount(parentId, signal)
  const { data, error } = await client.rpc('withdraw_roster_consent', { p_roster_child_id: rosterChildId })
    .abortSignal(signal).retry(false)
  if (error) throw error
  // Zero is a confirmed idempotent completion; null or a string is not.
  if (typeof data !== 'number' || !Number.isSafeInteger(data) || data < 0) throw new Error('Unconfirmed withdrawal')
}

/** Bound UI recovery even if an earlier Auth SDK lookup ignores cancellation. */
export async function consentRequest<T>(request: AbortController, action: () => Promise<T>): Promise<T> {
  let rejectAbort!: (error: Error) => void
  const cancelled = new Promise<never>((_, reject) => { rejectAbort = reject })
  const abort = () => rejectAbort(new DOMException('Consent request cancelled', 'AbortError'))
  request.signal.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(() => request.abort(), 20_000)
  try {
    if (request.signal.aborted) throw new DOMException('Cancelled', 'AbortError')
    return await Promise.race([action(), cancelled])
  } finally {
    clearTimeout(timer)
    request.signal.removeEventListener('abort', abort)
  }
}
