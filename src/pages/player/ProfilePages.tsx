import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { Check, LogOut } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { MobileShell } from '@/components/trak'
import { useFrameTrail } from '@/components/trak/FamilyFrame'
import { CalendarSettings } from '@/components/trak/AddToCalendar'
import { Button } from '@/components/arc/button/button'
import { EventReminders } from '@/pages/Settings'
import { OwnConsentSettings } from '@/components/player/OwnConsentCard'
import { SectionLabel } from '@/components/trak/standard/SectionLabel'
import { useAccountActions } from '@/hooks/use-account-actions'
import { useChooseLanguage } from '@/hooks/use-choose-language'
import type { ProfilePageId } from '@/lib/profile-pages'
import { isTechnicalChildAddress, childUsername } from '@/lib/child-login'
import { LANGUAGES, useLanguage } from '@/lib/i18n'

/* TRAK-765 (Imad, 5 Dec): in the player look, Settings folds into Profile. Each of Profile's rows with an arrow opens
   its own page here, at /player/profile/<page>, in one column: the frame's top bar names it and leads back to Profile
   (useFrameTrail), and the side menu keeps Profile chosen. No top tabs, no glass highlight, no helper lines beyond one.
   The logic is Settings' own: the calendar part (CalendarSettings), the language choice, the reminders switch and the
   account's three actions (useAccountActions). */

const card = 'rounded-2xl border border-line bg-surface'

function Page({ title, children }: { title: string; children: ReactNode }) {
  useFrameTrail(title, '/player/profile')
  return <MobileShell width="page">
    <div className="arc grid grid-cols-[minmax(0,1fr)] gap-6 pb-4 laptop:pt-6">{children}</div>
  </MobileShell>
}

/** A label on the left; what it is, or its one action, on the right. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return <li className="flex min-h-[60px] items-center justify-between gap-3 px-5 py-3 text-[15px]">
    <span className="text-ink-2">{label}</span>
    <span className="min-w-0 truncate text-right text-ink">{children}</span>
  </li>
}

function Rows({ children }: { children: ReactNode }) {
  return <ul className={`${card} m-0 list-none divide-y divide-line overflow-hidden p-0`}>{children}</ul>
}

function CalendarPage() {
  const { t } = useLanguage()
  return <Page title={t('common:calendar')}><CalendarSettings look /></Page>
}

/** English and Greek as two rows, a tick on the chosen one. */
function LanguagePage({ userId }: { userId: string }) {
  const { t, language } = useLanguage()
  const choose = useChooseLanguage(userId)
  return <Page title={t('settings:language')}>
    <ul role="radiogroup" aria-label={t('settings:language')} className={`${card} m-0 list-none divide-y divide-line overflow-hidden p-0`}>
      {LANGUAGES.map(option => {
        const chosen = option.code === language
        return <li key={option.code}>
          <button type="button" role="radio" aria-checked={chosen} onClick={() => { void choose(option.code) }}
            className="flex min-h-[56px] w-full items-center gap-3 px-5 py-3 text-left text-[15px] text-ink hover:bg-raised focus-visible:bg-raised">
            <span className="flex-1">{option.name}</span>
            {chosen && <Check size={18} aria-hidden="true" className="flex-none text-brand" />}
          </button>
        </li>
      })}
    </ul>
  </Page>
}

/** Event reminders with its switch and one line. A child's username login gets no email, so it has no such page and
    Profile no such row (TRAK-136). */
function NotificationsPage({ userId, childLogin }: { userId: string; childLogin: boolean }) {
  const { t } = useLanguage()
  if (childLogin) return <Navigate to="/player/profile" replace />
  return <Page title={t('settings:notifications')}>
    <div className={`${card} px-5 py-1`}><EventReminders userId={userId} hint={t('settings:eventRemindersShort')} /></div>
  </Page>
}

/** A 15–17 player who agreed for themselves withdraws here (TRAK-177); it shows nothing for anyone else. */
function ConsentPart({ label, children }: { label: string; children: ReactNode }) {
  return <section className="grid gap-3">
    <SectionLabel>{label}</SectionLabel>
    <div className={`${card} p-5`}>{children}</div>
  </section>
}

/** Your email (or username); Password with Send reset email; This phone with Sign out; Leave Trak with Delete my account. */
function AccountPage({ userId }: { userId: string }) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const { pending, childLogin, changePassword, deleteAccount, signOutAccount } = useAccountActions(userId)
  return <Page title={t('settings:account')}>
    <Rows>
      <Row label={childLogin ? t('settings:username') : t('settings:email')}>{childLogin ? childUsername(user?.email) : user?.email || '—'}</Row>
      <Row label={t('settings:password')}>
        <Button type="button" variant="secondary" size="sm" onClick={() => { void changePassword() }} disabled={!!pending}>
          {childLogin ? t('settings:askGuardian') : t('settings:sendResetEmail')}
        </Button>
      </Row>
      <Row label={t('settings:thisPhone')}>
        <Button type="button" variant="secondary" size="sm" onClick={() => { void signOutAccount() }} disabled={!!pending}>
          <LogOut size={15} strokeWidth={1.8} aria-hidden="true" />{t('settings:signOut')}
        </Button>
      </Row>
      <Row label={t('settings:leaveTrak')}>
        <Button type="button" variant="danger" size="sm" onClick={() => { void deleteAccount() }} disabled={!!pending}>{t('settings:deleteAccount')}</Button>
      </Row>
    </Rows>
    <OwnConsentSettings Section={ConsentPart} />
  </Page>
}

export function ProfilePage({ page, userId }: { page: ProfilePageId; userId: string }) {
  const { user } = useAuth()
  const childLogin = isTechnicalChildAddress(user?.email)
  return page === 'calendar' ? <CalendarPage />
    : page === 'language' ? <LanguagePage userId={userId} />
      : page === 'notifications' ? <NotificationsPage userId={userId} childLogin={childLogin} />
        : <AccountPage userId={userId} />
}
