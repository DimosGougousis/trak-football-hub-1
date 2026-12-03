import { useState } from 'react'
import { Search } from 'lucide-react'
import { FaceDrawing } from '@/components/trak/PlayerFace'
import type { SquadPlayer } from '@/components/arc/blocks/team-directory/squad-directory'
import { FOCUS, PILL } from '@/components/coach/pitch-ready'
import { useTranslation } from '@/lib/i18n'

const GROUPS = [['GK', 'coachSquad:groupGK'], ['DEF', 'coachSquad:groupDEF'], ['MID', 'coachSquad:groupMID'], ['ATT', 'coachSquad:groupATT']] as const
const RANK = { GK: 0, DEF: 1, MID: 2, ATT: 3 } as const
type Sort = 'position' | 'number' | 'name'
const SORT_WORD = { position: 'coachSquad:sortPosition', number: 'coachSquad:sortNumber', name: 'coachSquad:sortName' } as const

const byName = (a: SquadPlayer, b: SquadPlayer) => a.name.localeCompare(b.name)
// Players with no number follow, by name (Infinity - Infinity is NaN, which falls through to the name).
const byShirt = (a: SquadPlayer, b: SquadPlayer) => (a.shirt ?? Infinity) - (b.shirt ?? Infinity) || byName(a, b)
// GK to ATT, then anyone with no position yet, then anyone waiting for consent: today's clusters, in one grid.
const rank = (p: SquadPlayer) => (p.waiting ? 5 : p.group ? RANK[p.group] : 4)
const SORTS: Record<Sort, (a: SquadPlayer, b: SquadPlayer) => number> = {
  position: (a, b) => rank(a) - rank(b) || byShirt(a, b), number: byShirt, name: byName,
}

/**
 * TRAK-716 (Imad, 3 Dec), behind the academy's squad_grid switch: Squad's players as picture tiles, from the round 2
 * mockup's "Facebook grid". A tile is the player's picture (or, without one, their drawn face on a plain ground), name,
 * position and shirt number. Nothing else: no band, no state tag, no button. Tapping it opens the player's page.
 */
export function SquadGrid({ players, title, pictures, onOpen }: {
  players: SquadPlayer[]
  title: string
  /** The coach's pictures, by squad player id (player_pictures). */
  pictures: ReadonlyMap<string, string>
  onOpen: (id: string) => void
}) {
  const { t } = useTranslation()
  const [group, setGroup] = useState<'ALL' | keyof typeof RANK>('ALL')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('position')
  const q = query.trim().toLowerCase()
  const shown = players
    .filter(p => (group === 'ALL' || p.group === group) && (!q || `${p.name} ${p.shirt ?? ''}`.toLowerCase().includes(q)))
    .sort(SORTS[sort])

  return <section aria-label={title} className="grid grid-cols-1 gap-4 pt-2">
    {/* On a phone the page's squad badge already says the squad and its count: nothing said twice. */}
    <h2 className="hidden items-center gap-2.5 text-2xl font-black tracking-tight text-ink laptop:flex">
      {title} <span className="rounded-full bg-raised px-2.5 py-0.5 text-sm font-semibold tabular-nums text-ink-2">{players.length}</span>
    </h2>

    <div className="flex items-center gap-3">
      <label className={`flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full border-2 border-line bg-surface px-4 text-ink-2 focus-within:border-ink`}>
        <Search size={18} aria-hidden="true" />
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} aria-label={t('coachSquad:searchPlayers')}
          placeholder={t('coachSquad:searchPlaceholder')} className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-3" />
      </label>
      <select aria-label={t('coachSquad:sortPlayers')} value={sort} onChange={event => setSort(event.target.value as Sort)}
        className={`min-h-11 shrink-0 rounded-full border-2 border-line bg-surface px-3.5 text-sm font-semibold text-ink ${FOCUS}`}>
        {(Object.keys(SORT_WORD) as Sort[]).map(key => <option key={key} value={key}>{t(SORT_WORD[key])}</option>)}
      </select>
    </div>

    <div role="group" aria-label={t('coachSquad:filterByPosition')} className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={group === 'ALL'} className={PILL(group === 'ALL')} onClick={() => setGroup('ALL')}>{t('coachSquad:filterAll')}</button>
      {GROUPS.map(([key, word]) => <button key={key} type="button" aria-pressed={group === key} className={PILL(group === key)} onClick={() => setGroup(key)}>
        {t(word)}
      </button>)}
    </div>

    {shown.length === 0 ? <p className="py-6 text-base font-semibold text-ink-2">{q ? t('coachSquad:noOneMatchesQuery', { query: query.trim() }) : t('coachSquad:noOneMatches')}</p>
      : <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-[repeat(auto-fill,minmax(172px,1fr))] sm:gap-4">
        {shown.map(p => {
          const picture = pictures.get(p.id)
          return <li key={p.id} className="min-w-0">
            <button type="button" onClick={() => onOpen(p.id)}
              aria-label={p.shirt != null ? t('coachSquad:playerTile', { name: p.name, shirt: p.shirt }) : t('coachSquad:playerTileNoShirt', { name: p.name })}
              className={`flex size-full flex-col overflow-hidden rounded-2xl border-2 border-line bg-surface text-left shadow-sm transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-ink motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${FOCUS} ${p.waiting ? 'opacity-60' : ''}`}>
              <span className="relative block aspect-[1/0.86] overflow-hidden bg-raised">
                {picture ? <img src={picture} alt="" loading="lazy" decoding="async" data-picture="" className="absolute inset-0 size-full object-cover" />
                  : <span className="absolute left-1/2 top-1/2 block aspect-square h-[68%] -translate-x-1/2 -translate-y-1/2"><FaceDrawing name={p.name} playerId={p.id} /></span>}
                {p.shirt != null && <span aria-hidden="true" className="absolute left-2.5 top-2.5 grid h-7 min-w-7 place-items-center rounded-full bg-surface/90 px-2 text-sm font-bold tabular-nums text-ink">
                  {p.shirt}
                </span>}
              </span>
              <span className="grid gap-0.5 px-3.5 py-3">
                <span className="break-words text-base font-semibold leading-tight text-ink">{p.name}</span>
                <span className="text-sm text-ink-2">{p.waiting ? t('coachSquad:waitingForConsent') : p.position || t('coachSquad:noPositionYet')}</span>
              </span>
            </button>
          </li>
        })}
      </ul>}
  </section>
}
