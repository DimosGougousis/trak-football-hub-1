import { createContext, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { CalendarDays, ChartColumn, ChevronLeft, ChevronRight, Ellipsis, House, IdCard, Moon, Sun, TrendingUp, UserRound, type LucideIcon } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { SidebarRail } from '@/components/arc/blocks/sidebar-rail/sidebar-rail'
import { GlassTabBar } from '@/components/arc/glass-tabbar/glass-tabbar'
import { BottomSheet } from '@/components/arc/bottom-sheet/bottom-sheet'
import { Avatar } from '@/components/arc/avatar/avatar'
import { PitchIcon } from '@/components/icons/PitchIcon'
import { PageTitle } from '@/components/coach/PageTop'
import { FamilyLook, useFamilyAcademy, type FramePage } from '@/components/trak/FamilyFrame'
import { useFeature } from '@/components/trak/parked'
import { FamilyFramed } from '@/components/trak/NavBar'
import { OfflineBanner, PageSaysOffline } from '@/components/player/OfflineBanner'
import { useSideMenuScreen } from '@/lib/side-menu-screen'
import { useTranslation } from '@/lib/i18n'
import { usePlayerShirt } from '@/lib/player-shirt'
import { bandOfScore, overallOf, ratingsOn, useFamilyReports } from '@/lib/player-report'
import { useMySeason } from '@/lib/my-season'
import { ShirtBadge } from '@/components/player/ShirtBadge'
import { setPlayerTheme, usePlayerPalette, usePlayerTheme } from '@/lib/player-theme'

/* TRAK-695 (Player frame 1/14, index TRAK-690; Imad, 2 Dec): the player app's seven sections in one frame, from
   shell.js in player_app_proposal_gold.html, behind the academy's player_frame switch. Structure only: today's look,
   Trak's names (R2: Schedule is Events, Games is Matches). R5, three sizes:
   - a laptop: the side menu with all seven, the academy at the top, the player at the bottom, Theme in the top bar (TRAK-752);
   - a tablet held sideways (1,024–1,279 px): the same menu, starting folded to its icon rail;
   - a tablet held upright and a phone: Home, Events, Development and Matches in the tab bar, and More, a sheet with
     Stats, My card and Profile. More stays marked on those three.
   The sections themselves are Phase 2 (slices 4–13): until then each page is only its title. */

export type PlayerSectionId = 'home' | 'events' | 'development' | 'matches' | 'stats' | 'card' | 'profile'

type Section = { id: PlayerSectionId; path: string; word: 'home' | 'events' | 'development' | 'matches' | 'stats' | 'myCard' | 'profile'; Icon: LucideIcon | typeof PitchIcon }

/** The seven sections, in the menu's order. Matches keeps Trak's pitch (TRAK-265) and Events its calendar. */
export const PLAYER_SECTIONS: Section[] = [
  { id: 'home', path: '/player/home', word: 'home', Icon: House },
  { id: 'events', path: '/player/events', word: 'events', Icon: CalendarDays },
  { id: 'development', path: '/player/development', word: 'development', Icon: TrendingUp },
  { id: 'matches', path: '/player/matches', word: 'matches', Icon: PitchIcon },
  { id: 'stats', path: '/player/stats', word: 'stats', Icon: ChartColumn },
  { id: 'card', path: '/player/card', word: 'myCard', Icon: IdCard },
  { id: 'profile', path: '/player/profile', word: 'profile', Icon: UserRound },
]

/** A tablet held upright and a phone: these four in the tab bar; the rest sit behind More. */
export const PORTRAIT_TABS: PlayerSectionId[] = ['home', 'events', 'development', 'matches']

/** Below this width a laptop-size screen is a tablet held sideways, where the menu starts as its icon rail. */
const FOLDED_BELOW = '(max-width: 1279px)'

/** Today's player pages that sit one step in, and the section each belongs to, until slice 14 moves their links. */
const UNDER: [RegExp, PlayerSectionId][] = [
  [/^\/player\/match\//, 'matches'],
  [/^\/player\/(event\/|calendar|trainings)/, 'events'],
  [/^\/player\/(feedback|report)\//, 'development'],
  [/^\/player\/(season|passport)/, 'home'],
]

/** The section a page belongs to: its own, or the one it sits under. */
export function sectionOf(pathname: string): PlayerSectionId {
  const own = PLAYER_SECTIONS.find(section => pathname === section.path || pathname.startsWith(`${section.path}/`))
  return own?.id ?? UNDER.find(([page]) => page.test(pathname))?.[1] ?? 'home'
}

/** True inside the new frame: a section's route shows the new section, not today's page. */
const InPlayerFrame = createContext(false)

/**
 * A section's route. In the new frame, `framed`, the section's page (only its title, which the frame draws, until its
 * slice builds it). Outside it, today's page for the routes a player already has (Home, Matches, Profile), and Home for
 * the new ones, so a new link never opens an empty page for an academy with the switch off.
 */
export function PlayerSection({ children, framed }: { children?: ReactNode; framed?: ReactNode }) {
  if (useContext(InPlayerFrame)) return framed ?? null
  return children ? <>{children}</> : <Navigate to="/player/home" replace />
}

function useMedia(query: string) {
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const list = window.matchMedia(query)
    const change = () => setMatches(list.matches)
    change()
    list.addEventListener?.('change', change)
    return () => list.removeEventListener?.('change', change)
  }, [query])
  return matches
}

/** TRAK-752: Theme, where the bell was. One press changes Dark to Light and back; the icon shows the theme on now. */
function ThemeToggle() {
  const { t } = useTranslation()
  const theme = usePlayerTheme()
  const now = t(theme === 'dark' ? 'common:themeDark' : 'common:themeLight')
  const Icon = theme === 'dark' ? Moon : Sun
  return <button type="button" aria-label={t('common:themeIs', { theme: now })} title={t('common:themeIs', { theme: now })}
    onClick={() => setPlayerTheme(theme === 'dark' ? 'light' : 'dark')}
    className="grid min-h-11 min-w-11 place-items-center rounded-xl text-ink-2 hover:bg-raised hover:text-ink focus-visible:ring-2 focus-visible:ring-brand">
    <Icon size={20} aria-hidden="true" />
  </button>
}

export function PlayerFrame() {
  const { t } = useTranslation()
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const wide = useSideMenuScreen()
  const folded = useMedia(FOLDED_BELOW)
  const academy = useFamilyAcademy('player')
  // A page one step in (an event, a match) names itself; the header then leads back to its section (useFrameTrail).
  const [page, setPage] = useState<FramePage | null>(null)
  const [more, setMore] = useState(false)

  // The coach's page widths and laptop sizes (src/index.css), as today's family frame.
  useLayoutEffect(() => {
    if (!wide) return
    const root = document.documentElement
    root.dataset.layout = 'coach'
    return () => { delete root.dataset.layout }
  }, [wide])
  // TRAK-724: the academy's player_look switch turns the frame the next-gen look (.trak-nextgen in src/index.css). On <html>, so
  // sheets, dialogs and toasts portalled to <body> take it too; gone when the frame closes. TRAK-726: data-theme="dark"
  // gives Arc's own materials (the tab bar's glass, scrims, badges) their dark set; Tailwind's dark: needs .dark, untouched.
  // TRAK-752: the player's Theme can turn the look's dark colours off; the rest of the look stays.
  const look = useFeature('player_look')
  const playerTheme = usePlayerTheme()
  const dark = look && playerTheme === 'dark'
  // The Application theme (Profile): which dark colours. Next-gen is the look's own; the others are data-palette.
  const palette = usePlayerPalette()
  useLayoutEffect(() => {
    if (!dark) return
    const root = document.documentElement
    root.classList.add('trak-nextgen')
    root.dataset.theme = 'dark'
    if (palette !== 'nextgen') root.dataset.palette = palette
    return () => { root.classList.remove('trak-nextgen'); delete root.dataset.theme; delete root.dataset.palette }
  }, [dark, palette])
  // TRAK-726: in the look the frame carries the player: his shirt number (the badge), squad and academy, and in More his
  // latest level and position. Read only where the look is on.
  const shirt = usePlayerShirt(look ? user?.id : undefined).data
  const latest = useFamilyReports(look ? user?.id : undefined, true).data?.[0]
  const position = useMySeason(undefined, look).data?.position
  const setRail = useCallback((width: number) => document.documentElement.style.setProperty('--rail-w', `${width}px`), [])
  useEffect(() => { if (!wide) document.documentElement.style.removeProperty('--rail-w') }, [wide])
  useEffect(() => () => { document.documentElement.style.removeProperty('--rail-w') }, [])
  // A page changing closes the More sheet.
  useEffect(() => setMore(false), [pathname])

  const name = profile?.full_name ?? ''
  const where = [shirt?.squad, academy?.name].filter(Boolean).join(', ')
  const badge = (small?: boolean) => <ShirtBadge shirt={shirt?.shirt} name={name} small={small} />
  const toCard = <Link to="/player/card" aria-label={t('nav:myCard')} className="grid min-h-11 min-w-11 flex-none place-items-center rounded-xl">{badge()}</Link>
  const rated = latest ? ratingsOn(latest.report, latest.report.report_day) : null
  const band = rated ? bandOfScore(overallOf(rated)).word : null
  const cardLine = band ? [band, position?.toLowerCase()].filter(Boolean).join(', ') : position
  const label = (section: Section) => t(`nav:${section.word}`)
  const active = page?.under ? sectionOf(page.under) : sectionOf(pathname)
  const current = PLAYER_SECTIONS.find(section => section.id === active)!
  const title = page?.title ?? label(current)
  // TRAK-752: no bell in the frame; in the look, Theme takes its place.
  const theme = look ? <ThemeToggle /> : null
  const go = (id: string) => { const section = PLAYER_SECTIONS.find(s => s.id === id); if (section) navigate(section.path) }
  const brand = academy?.name || t('nav:trak')
  // TRAK-697 (R7): one offline banner at the top of every page; the page's parts don't say it again.
  const body = <PageSaysOffline.Provider value={true}>
    <div className={wide ? 'mx-auto w-full trak-wide px-5 tablet:px-8 pt-4 empty:hidden' : 'mx-auto trak-page px-5 pb-3 empty:hidden'}><OfflineBanner /></div>
    <Suspense fallback={<div className="min-h-screen bg-ground" />}><Outlet /></Suspense>
  </PageSaysOffline.Provider>
  const context = { framed: true, actions: null, trail: setPage }

  if (wide) {
    const items = PLAYER_SECTIONS.map(section => ({ id: section.id, label: label(section), icon: section.Icon }))
    return <InPlayerFrame.Provider value={true}><FamilyFramed.Provider value={true}><FamilyLook.Provider value={context}>
      <SidebarRail label={t('nav:player')} title={title} onWidthChange={setRail} startFolded={folded}
        trail={page ? [<Link key={current.id} to={current.path}>{label(current)}</Link>] : undefined}
        brand={{ name: brand, logo: <Avatar name={brand} src={academy?.logo_url ?? undefined} size="sm" /> }}
        items={items.slice(0, -1)} footerItem={items[items.length - 1]}
        profile={look
          ? { name, detail: where || t('nav:player'), avatar: badge(true) }
          : { name, detail: t('nav:player'), avatar: <Avatar name={name} size="sm" /> }}
        active={active} onSelect={go} actions={theme && <div className="flex items-center gap-2">{theme}</div>}>
        {/* The top bar shows the title; the page still has its one heading. */}
        <h1 className="sr-only">{title}</h1>
        {body}
      </SidebarRail>
    </FamilyLook.Provider></FamilyFramed.Provider></InPlayerFrame.Provider>
  }

  const inMore = !PORTRAIT_TABS.includes(active)
  const tabs = PLAYER_SECTIONS.filter(section => PORTRAIT_TABS.includes(section.id))
  const behind = PLAYER_SECTIONS.filter(section => !PORTRAIT_TABS.includes(section.id))
  // TRAK-726: in the look, My card leads More.
  const rest = look ? [...behind.filter(section => section.id === 'card'), ...behind.filter(section => section.id !== 'card')] : behind
  // TRAK-726: in the look, Home's top bar is the player (badge, first name, squad and academy) with Theme; every other
  // section has its title and the badge, and My card and Profile only their title.
  const lookHome = look && active === 'home' && !page
  const right = !look || active === 'card' || active === 'profile' ? null : toCard
  return <InPlayerFrame.Provider value={true}><FamilyFramed.Provider value={true}><FamilyLook.Provider value={context}>
    <div className="min-h-screen bg-ground pb-28">
      {lookHome ? <header className="arc mx-auto flex trak-page items-center justify-between gap-3 px-5 pb-4 pt-3">
        <h1 className="sr-only">{title}</h1>
        <div className="flex min-w-0 items-center gap-3">
          {toCard}
          <div className="min-w-0">
            <p className="truncate text-[17px] font-semibold text-ink">{name.trim().split(/\s+/)[0]}</p>
            {where && <p className="truncate text-sm text-ink-2">{where}</p>}
          </div>
        </div>
        <div className="flex flex-none items-center">{theme}</div>
      </header> : <header className="arc mx-auto flex trak-page items-end justify-between gap-3 px-5 pb-4 pt-3">
        <div className="min-w-0">
          {page && <Link to={current.path} className="mb-1 inline-flex min-h-11 items-center gap-1 text-[15px] font-medium text-ink-2 hover:text-ink">
            <ChevronLeft size={18} aria-hidden="true" />{label(current)}
          </Link>}
          <PageTitle>{title}</PageTitle>
        </div>
        {right && <div className="flex flex-none items-center">{right}</div>}
      </header>}
      {body}
    </div>
    <div className="arc fixed inset-x-0 z-50 px-3 pointer-events-none" style={{ bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }}>
      <div className="mx-auto max-w-[406px]">
        <GlassTabBar label={t('nav:player')} value={inMore ? 'more' : active}
          onValueChange={value => value === 'more' ? setMore(true) : go(value)}
          onReselect={value => value === 'more' ? setMore(true) : pathname !== current.path && go(value)}
          style={{ ['--glass-active' as string]: 'rgb(var(--t-brand))' }}
          items={[
            ...tabs.map(section => ({ value: section.id, label: label(section), icon: <section.Icon /> })),
            { value: 'more', label: t('nav:more'), icon: <Ellipsis /> },
          ]} />
      </div>
    </div>
    <BottomSheet className="arc" open={more} onOpenChange={setMore} title={t('nav:more')}>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface mb-4">
        {rest.map(section => <li key={section.id}>
          <Link to={section.path} aria-current={section.id === active ? 'page' : undefined} onClick={() => setMore(false)}
            className="flex min-h-[52px] w-full items-center gap-3 px-5 py-3 text-left text-[15px] text-ink hover:bg-raised focus-visible:bg-raised">
            {look && section.id === 'card' ? <>
              {badge()}
              <span className="flex-1"><span className="block">{label(section)}</span>{cardLine && <span className="block text-sm text-ink-2">{cardLine}</span>}</span>
            </> : <>
              <section.Icon size={22} aria-hidden="true" className="flex-none" />
              <span className="flex-1">{label(section)}</span>
            </>}
            <ChevronRight size={16} aria-hidden="true" className="flex-none text-ink-3" />
          </Link>
        </li>)}
      </ul>
    </BottomSheet>
  </FamilyLook.Provider></FamilyFramed.Provider></InPlayerFrame.Provider>
}
