// Password rules must mirror the Supabase Auth policy for this project.
// The server requires a lowercase letter, an uppercase letter, a digit and a
// symbol; validating only length client-side meant users were rejected by
// Supabase with a raw error that dumps the full character sets, e.g.
//   "Password should contain at least one character of each:
//    abcdefghijklmnopqrstuvwxyz, ABCDEFGHIJKLMNOPQRSTUVWXYZ, 0123456789, !@#$…"
// Keep these in sync if the Auth policy changes.
//
// TRAK-410: the words are in signIn.json, read when shown, so they follow the
// language showing. English is as it was.

import { i18n } from '@/lib/i18n'

export const PASSWORD_MIN = 8

/** Shown in placeholders and helper text so the rule is visible before submit. */
export const PASSWORD_HINT = 'Password (8+ chars, upper, lower, number, symbol)'

/** PASSWORD_HINT in the language showing (TRAK-410). */
export const passwordHint = () => i18n.t('signIn:pwHint')

const SYMBOLS = "!@#$%^&*()_+\\-=\\[\\]{};':\"|<>?,./`~"

/** Returns a human-readable error, or null when the password is acceptable. */
export function validatePassword(password: string): string | null {
  if (password.length < PASSWORD_MIN) {
    return i18n.t('signIn:pwTooShort', { min: PASSWORD_MIN })
  }
  const missing: string[] = []
  if (!/[a-z]/.test(password)) missing.push(i18n.t('signIn:pwLower'))
  if (!/[A-Z]/.test(password)) missing.push(i18n.t('signIn:pwUpper'))
  if (!/[0-9]/.test(password)) missing.push(i18n.t('signIn:pwNumber'))
  if (!new RegExp(`[${SYMBOLS}]`).test(password)) missing.push(i18n.t('signIn:pwSymbol'))

  if (missing.length === 0) return null
  if (missing.length === 1) return i18n.t('signIn:pwNeedsOne', { what: missing[0] })
  return i18n.t('signIn:pwNeedsMany', { list: missing.slice(0, -1).join(', '), last: missing[missing.length - 1] })
}
