import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/contexts/AuthContext'
import { MobileShell } from '@/components/trak'
import { SectionLabel } from '@/components/trak/standard/SectionLabel'
import { PlayerFace } from '@/components/trak/PlayerFace'
import { CalendarSettings } from '@/components/trak/AddToCalendar'
import { useFamilyAcademy } from '@/components/trak/FamilyFrame'
import { FamilyRows, familyCard, familyColumns, familyStack } from '@/components/trak/FamilyPage'
import { Section } from '@/components/player/Section'
import { ParentInviteCard } from '@/components/player/ParentInviteCard'
import { loadConnections } from '@/components/player/PlayerConnections'
import { seasonYears, useMySeason } from '@/lib/my-season'
import { rosterSquad } from '@/lib/roster-squad'
import { useSideMenuScreen } from '@/lib/side-menu-screen'
import { languageOf, useLanguage } from '@/lib/i18n'

/* TRAK-703 (Player frame 12/14, index TRAK-690; Imad, 2 Dec): Profile inside the player frame, from profile.js. Four
   parts: You (read only: the coach keeps these details), Who can see your Trak, Calendar (Settings' add-to-calendar,
   which also takes over Home's calendar prompt) and Settings (today's Account rows). The parent invite card stays. The
   reports list moves to Development › Reports (slice 7). profile.js's helper lines are left out (R9), and so is its
   Alerts setting, which Trak doesn't have (R3). With the switch off, today's Profile. */

export default function PlayerFrameProfile() {
  const { t, language } = useLanguage()
  const { user, profile, signOut } = useAuth()
  const wide = useSideMenuScreen()
  const academy = useFamilyAcademy('player')
  // TRAK-437: the position the coach set, nothing if none.
  const plan = useMySeason().data
  // The same read (and cache) as today's Profile: active coaches and linked parents, a name RLS hides left undefined.
  const connections = useQuery({
    queryKey: ['player-connections', user?.id],
    queryFn: ({ signal }) => loadConnections(user!.id, signal),
    enabled: !!user,
  })
  // TRAK-674: the squad the coach put the player in, never the sign-up copy.
  const squad = useQuery({
    queryKey: ['player-profile', 'squad', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from('squad_players').select('age_group, status').eq('linked_player_id', user!.id)
      if (error) throw error
      return rosterSquad(data)
    },
  })
  if (!user) return null
  const name = profile?.full_name || ''
  // A linked person whose name RLS hides is still linked (as today's Profile).
  const named = (names: (string | undefined)[]) => names.map(n => n || t('common:linked')).join(', ')
  return <MobileShell width={wide ? 'wide' : 'page'}>
    <div className={`arc pb-4 ${familyColumns}`}>
      <div className={familyStack}>
        <Section label={t('common:you')} read={connections} empty="" isEmpty={() => false} lines={4}>
          {({ coaches }) => <div className={`${familyCard} grid gap-4`}>
            <div className="flex items-center gap-4">
              <PlayerFace name={name || '?'} size="xl" />
              <div className="grid min-w-0 gap-0.5">
                <p className="truncate text-[20px] font-medium tracking-[-0.01em] text-ink">{name}</p>
                {(plan?.position || squad.data) && <p className="text-[15px] text-ink-2">{[plan?.position, squad.data].filter(Boolean).join(', ')}</p>}
              </div>
            </div>
            <dl className="m-0 grid gap-3 border-t border-line pt-4">
              {([[t('common:academy'), academy?.name], [t('nav:coach'), coaches.length ? named(coaches) : null],
                [t('common:season'), plan ? seasonYears(plan) : null]] as const)
                .filter(([, value]) => value).map(([label, value]) => <div key={label} className="flex justify-between gap-3 text-[15px]">
                  <dt className="text-ink-3">{label}</dt><dd className="m-0 text-right text-ink">{value}</dd>
                </div>)}
            </dl>
          </div>}
        </Section>
        <Section label={t('common:whoCanSee')} read={connections} empty="" isEmpty={() => false}>
          {({ coaches, parents }) => <FamilyRows rows={[
            { label: t('common:you') },
            ...(parents.length ? [{ label: t(parents.length > 1 ? 'common:yourParents' : 'common:yourParent'), value: named(parents) }] : []),
            ...(coaches.length ? [{ label: academy?.name ? t('common:yourCoachesAt', { academy: academy.name }) : t('common:yourCoaches'), value: named(coaches) }] : []),
          ]} />}
        </Section>
        <ParentInviteCard />
      </div>
      <div className={familyStack}>
        <section aria-labelledby="profile-calendar" className="grid gap-3">
          <SectionLabel id="profile-calendar">{t('common:calendar')}</SectionLabel>
          <div className={familyCard}><CalendarSettings /></div>
        </section>
        <section aria-labelledby="profile-settings" className="grid gap-3">
          <SectionLabel id="profile-settings">{t('nav:settings')}</SectionLabel>
          <FamilyRows rows={[
            { label: t('settings:language'), to: '/settings#language', value: languageOf(language).name },
            { label: t('nav:howTrakWorks'), to: '/how-it-works' },
            { label: t('common:allSettings'), to: '/settings' },
            { label: t('settings:signOut'), onClick: () => {
              void signOut(user.id).then(({ error }) => { if (error) toast.error(t('settings:signOutError')) })
            } },
          ]} />
        </section>
      </div>
    </div>
  </MobileShell>
}
