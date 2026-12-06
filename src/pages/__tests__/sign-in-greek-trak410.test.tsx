import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../../../tests/support/render-app'
import { i18n, showLanguage, SOURCE_LANGUAGE } from '@/lib/i18n'
import { passwordHint, validatePassword } from '@/lib/password'
import { recoveryText } from '@/lib/password-recovery'

/* TRAK-410 (Languages 5/8, part 1): before signing in. The sign-in page has its own English / Ελληνικά switch, kept on
   this device; the sign-in page, the password rules, the reset link's messages and the email-code page are in the
   language showing, and English is as it was. */

beforeEach(() => {
  localStorage.clear()
  vi.stubEnv('DEV', false)
})
afterEach(async () => {
  cleanup()
  vi.unstubAllEnvs()
  await i18n.changeLanguage(SOURCE_LANGUAGE)
  localStorage.clear()
})

describe('TRAK-410: signing in, in Greek', () => {
  it('switches the sign-in page to Greek and back, and keeps the pick on this device', async () => {
    renderApp('/')
    await screen.findByLabelText('Email or username')
    const switcher = screen.getByRole('group', { name: 'Language' })
    expect(switcher).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(screen.getByRole('button', { name: 'Ελληνικά' }))
    expect(await screen.findByLabelText('Email ή όνομα χρήστη')).toBeInTheDocument()
    expect(screen.getByLabelText('Κωδικός')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Σύνδεση' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ξεχάσατε τον κωδικό;' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ελληνικά' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('group', { name: 'Γλώσσα' })).toBeInTheDocument()
    expect(localStorage.getItem('trak.language')).toBe('el')
    // The fields keep their ids, whatever the language.
    expect(screen.getByLabelText('Κωδικός')).toHaveAttribute('id', 'password')

    await userEvent.click(screen.getByRole('button', { name: 'Δημιουργία λογαριασμού' }))
    expect(screen.getByText('Είμαι…')).toBeInTheDocument()
    expect(screen.getByText('Γονέας')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(await screen.findByText('I am a…')).toBeInTheDocument()
    expect(localStorage.getItem('trak.language')).toBe('en')
  })

  it('says what a password is missing in the language showing', async () => {
    expect(validatePassword('short')).toBe('Password must be at least 8 characters')
    expect(validatePassword('longenough')).toBe('Password needs an uppercase letter, a number and a symbol (e.g. !)')
    expect(validatePassword('Longenough1')).toBe('Password needs a symbol (e.g. !)')
    expect(passwordHint()).toBe('Password (8+ chars, upper, lower, number, symbol)')
    await showLanguage('el')
    expect(validatePassword('short')).toBe('Ο κωδικός χρειάζεται τουλάχιστον 8 χαρακτήρες')
    expect(validatePassword('longenough')).toBe('Ο κωδικός χρειάζεται ένα κεφαλαίο γράμμα, έναν αριθμό και ένα σύμβολο (π.χ. !)')
    expect(validatePassword('Longenough1')).toBe('Ο κωδικός χρειάζεται ένα σύμβολο (π.χ. !)')
    expect(validatePassword('Longenough1!')).toBeNull()
  })

  it('words a reset link\'s message when it is shown, and keeps Auth\'s own text as it came', async () => {
    const invalid = { word: 'resetLinkInvalid' } as const
    expect(recoveryText(invalid)).toMatch(/^This reset link is invalid/)
    await showLanguage('el')
    expect(recoveryText(invalid)).toMatch(/^Αυτός ο σύνδεσμος επαναφοράς δεν ισχύει/)
    expect(recoveryText({ text: 'Password is known to be weak' })).toBe('Password is known to be weak')
    expect(recoveryText(null)).toBeNull()
  })

  it('shows a reset page opened without a working link in Greek', async () => {
    await showLanguage('el')
    renderApp('/reset-password')
    expect(await screen.findByText('Νέος κωδικός')).toBeInTheDocument()
    expect(screen.getByText(/^Αυτός ο σύνδεσμος επαναφοράς δεν ισχύει/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Επιστροφή στο Trak' })).toBeInTheDocument()
  })

  it('shows the email-code page in Greek', async () => {
    await showLanguage('el')
    renderApp(`/auth/code?${new URLSearchParams({ type: 'recovery', email: 'a@example.test', redirect_to: `${window.location.origin}/reset-password` })}`)
    expect(await screen.findByRole('heading', { name: 'Επαναφορά κωδικού' })).toBeInTheDocument()
    expect(screen.getByText('Γράψτε τον κωδικό από το email επαναφοράς.')).toBeInTheDocument()
    expect(screen.getByLabelText('Κωδικός')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Συνέχεια' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Γράψτε τον κωδικό από το email. Είναι αριθμός, όπως 12345678.')
  })

  it('shows a broken code link in Greek', async () => {
    await showLanguage('el')
    renderApp('/auth/code?type=nonsense')
    expect(await screen.findByRole('heading', { name: 'Η σελίδα δεν άνοιξε' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Στη σύνδεση' })).toBeInTheDocument()
  })
})
