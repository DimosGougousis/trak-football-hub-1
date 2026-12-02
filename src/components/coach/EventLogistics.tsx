import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/integrations/supabase/client'
import { askToEmailFamilies } from '@/lib/event-emails'
import { displayEventTime } from '@/lib/event-time'
import { useFeature, useParked } from '@/components/trak/parked'
import { useSideMenuScreen } from '@/lib/side-menu-screen'
import {
  clashMessage, formProblem, formToRow, formatEventDay, isCancelled, lockedMessage, newDraftFields, repeatProblem, rowToForm,
  savedVenues, seriesDates, startedLocked, type EventRow,
} from '@/lib/coach-events'
import { COMPETITION_WORD, EVENT_GROUPS, KIND_WORD, draftOf, failed, inSeries, pastProblem, type EventGroup, type GroupDraft } from '@/lib/event-edit'
import { describeEventKit } from '@/lib/kit-templates'
import { venueParts } from '@/lib/venue-link'
import { KitAnnouncement } from '@/components/trak/kits/KitAnnouncement'
import { BottomSheet } from '@/components/arc/bottom-sheet/bottom-sheet'
import { Button } from '@/components/arc/button/button'
import { EditIcon } from '@/components/trak/IconAction'
import { EventGroupFields, ScopeChoice } from './EventGroupFields'
import { i18n, useTranslation } from '@/lib/i18n'

/* TRAK-689 (Imad, 2 Dec): an event's details are filled in and changed on its own page, a group at a time. This is the
   Logistics list of a match's page, a training's page and any other event's page: each group with its pencil, which
   opens that group only (a sheet at 92% on a phone, in place on a laptop). It took the place of the 4-step event form. */

/** What a save did: the reason it didn't, or how many drafts a new repeat made and how many weeks of a series changed. */
type Saved = { problem?: string; made: number; weeks: number }

/** Writes an editor's draft, as Events' form did: one event; this and the following weeks of its series, each keeping
 *  its own date; or a draft turned into a weekly series. A published event's change goes to families (TRAK-135). */
async function saveGroup(row: EventRow, { form, repeat, scope }: GroupDraft, coachId: string): Promise<Saved> {
  const t = i18n.t
  const events = () => supabase.from('coach_calendar_events')
  const refused = (error: unknown) => clashMessage(error) ?? lockedMessage(error)
  if (scope === 'following' && inSeries(row)) {
    if (form.date !== rowToForm(row).date) return { problem: t('coachSchedule:moveDayOnlyThisWeek'), made: 1, weeks: 0 }
    const weeks = await events().select('*').eq('series_id', row.series_id).gte('event_date', row.event_date).neq('status', 'cancelled')
    if (weeks.error || !weeks.data?.length) return { problem: t('coachSchedule:saveFailed'), made: 1, weeks: 0 }
    const results = await Promise.all(weeks.data.map(week =>
      events().update(formToRow({ ...form, date: displayEventTime(week).date })).eq('id', week.id).select('id')))
    // Even a partial save may have changed a published week.
    if (weeks.data.some(week => week.published)) askToEmailFamilies()
    const saved = results.filter(result => !failed(result.error, result.data)).length
    // Saving again rewrites every week the same way, so it is safe to retry; a clash needs the time changed first.
    return saved < weeks.data.length
      ? { problem: t('coachSchedule:savedSomeWeeks', { saved, total: weeks.data.length, why: results.map(result => refused(result.error)).find(Boolean) ?? t('coachSchedule:checkAndSave') }), made: 1, weeks: saved }
      : { made: 1, weeks: saved }
  }
  const series = repeat.on ? crypto.randomUUID() : null
  const { data, error } = await events().update({ ...formToRow(form), ...(series && { series_id: series }) }).eq('id', row.id).select('id')
  if (failed(error, data)) return { problem: refused(error) ?? t('coachSchedule:saveFailed'), made: 1, weeks: 1 }
  if (row.published) askToEmailFamilies()
  if (!series) return { made: 1, weeks: 1 }
  // The other weeks of the new series, as drafts on the same squad. One insert, so they save whole or not at all; a
  // refusal (a clash) takes this week back out of the series, so nothing is half made.
  const others = seriesDates(form.date, repeat.until, repeat.days).filter(date => date !== form.date)
    .map(date => ({ ...formToRow({ ...form, date }), series_id: series, ...newDraftFields(coachId, row.squad ?? null) }))
  if (!others.length) return { made: 1, weeks: 1 }
  const made = await events().insert(others).select('id')
  if (!failed(made.error, made.data)) return { made: others.length + 1, weeks: 1 }
  await events().update({ series_id: null }).eq('id', row.id)
  return { problem: refused(made.error) ?? t('coachSchedule:saveFailed'), made: 1, weeks: 1 }
}

/** One group's editor: its fields, what's wrong in words, and Save. `inline` (a laptop) adds Cancel beside Save. */
function GroupForm({ row, group, inline = false, onClose }: { row: EventRow; group: EventGroup; inline?: boolean; onClose: () => void }) {
  const { user } = useAuth()
  const { t } = useTranslation()
  const client = useQueryClient()
  const { parked, comingSoon } = useParked()
  const [draft, setDraft] = useState(() => draftOf(row))
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const venues = useQuery({
    queryKey: ['coach', user?.id, 'venues'], enabled: !!user && group === 'where',
    queryFn: async () => {
      const { data, error } = await supabase.from('coach_calendar_events').select('venue, starts_at').eq('coach_user_id', user!.id).not('venue', 'is', null)
      if (error) throw error
      return savedVenues(data ?? [])
    },
  })
  const children = useQuery({
    queryKey: ['coach', user?.id, 'child-names'], enabled: !!user && group === 'message',
    queryFn: async () => {
      const { data, error } = await supabase.from('squad_players').select('player_name').eq('coach_user_id', user!.id)
      if (error) throw error
      return (data ?? []).map(child => child.player_name ?? '').filter(Boolean)
    },
  })
  const { form, repeat } = draft
  // A new weekly repeat: this event and the others it makes.
  const count = repeat.on && !repeatProblem(form, repeat) ? seriesDates(form.date, repeat.until, repeat.days).filter(date => date !== form.date).length + 1 : 1
  const save = async () => {
    if (parked) return comingSoon()
    if (!user || saving) return
    const wrong = formProblem(form) ?? pastProblem(form, row) ?? repeatProblem(form, repeat)
    if (wrong) return setProblem(wrong)
    setSaving(true)
    const saved = await saveGroup(row, draft, user.id)
    setSaving(false)
    void client.invalidateQueries({ queryKey: ['coach'] })
    if (saved.problem) return setProblem(saved.problem)
    toast.success(saved.weeks > 1 ? t('coachSchedule:savedWeeks', { count: saved.weeks }) + (row.published ? t('coachSchedule:familiesSeeSuffix') : '')
      : saved.made > 1 ? t('coachSchedule:savedSeriesDrafts', { count: saved.made })
      : row.published ? t('coachSchedule:savedFamiliesSee') : t('coachSchedule:draftSaved'))
    onClose()
  }
  return (
    // Not a <form>: the pickers, chips and the kit editor hold buttons of their own, and none of them may save.
    <div className="arc grid gap-5 pb-4">
      {/* A weekly series asks first which weeks change: "This and following" keeps each week's own date. */}
      {inSeries(row) && <ScopeChoice scope={draft.scope} onChange={scope => { setDraft(current => ({ ...current, scope })); setProblem(null) }} />}
      <EventGroupFields group={group} row={row} draft={draft} venues={venues.data ?? []} childNames={children.data ?? null}
        onChange={patch => { setDraft(current => ({ ...current, ...patch })); setProblem(null) }} />
      {problem && <p role="alert" className="text-[13px] text-danger">{problem}</p>}
      <div className="flex justify-end gap-2">
        {inline && <Button variant="secondary" onClick={onClose}>{t('coachSchedule:cancel')}</Button>}
        <Button size={inline ? 'md' : 'lg'} className={inline ? undefined : 'flex-1'} loading={saving} onClick={() => void save()}>
          {count > 1 ? t('coachSchedule:saveDrafts', { count }) : t('common:save')}
        </Button>
      </div>
    </div>
  )
}

/** An event's Logistics, in groups with a pencil each. A cancelled or started event is read only (TRAK-230). */
export function EventLogistics({ row }: { row: EventRow }) {
  const { t } = useTranslation()
  const wide = useSideMenuScreen()
  const games = useFeature('games')
  const [params] = useSearchParams()
  const editable = !isCancelled(row) && !startedLocked(row)
  // A link can open a group (?edit=message: Training's message line, TRAK-367). `on` closes the sheet with its title kept.
  const asked = EVENT_GROUPS.find(group => group === params.get('edit'))
  const [edit, setEdit] = useState<{ group: EventGroup; on: boolean }>({ group: asked ?? 'what', on: editable && !!asked })
  const pencils = useRef<Partial<Record<EventGroup, HTMLButtonElement | null>>>({})
  const pencil = useRef<HTMLElement | null>(null)
  const close = () => setEdit(current => ({ ...current, on: false }))
  const form = rowToForm(row)
  const venue = form.venue ? venueParts(form.venue) : null
  const label: Record<EventGroup, string> = {
    what: form.kind === 'other' ? t('coachSchedule:event') : t(KIND_WORD[form.kind]), when: t('coachSchedule:when'), where: t('coachSchedule:where'),
    kit: t('coachSchedule:kit'), message: t('coachSchedule:message'),
  }
  // Each group's first line (null: not set) and the smaller line under it.
  const said: Record<EventGroup, { main: string | null; more?: string }> = {
    what: form.kind === 'match'
      ? { main: form.opponent, more: [form.title, form.homeAway && t(`coachSchedule:${form.homeAway}`), form.competition && t(COMPETITION_WORD[form.competition])].filter(Boolean).join(', ') }
      : { main: row.title },
    when: { main: [formatEventDay(form.date), form.time].filter(Boolean).join(', '),
      more: [form.meetTime && `${t('coachSchedule:meet')} ${form.meetTime}`, t('coachSchedule:lengthMinutes', { count: form.duration })].filter(Boolean).join(', ') },
    where: { main: venue?.text || null },
    kit: { main: form.kitSnapshot ? describeEventKit(form.kitSnapshot) : form.kit.trim() || null },
    message: { main: form.familyNote.trim() || null },
  }
  const group = (name: EventGroup) => {
    const open = wide && edit.on && edit.group === name
    return (
      <div key={name} className="flex items-start gap-3 p-4">
        <dt className={`w-20 shrink-0 pt-0.5 text-[13px] ${open ? 'font-semibold text-ink' : 'text-ink-3'}`}>{label[name]}</dt>
        <dd className="flex min-w-0 flex-1 items-start gap-2">
          {open ? <div className="min-w-0 flex-1"><GroupForm row={row} group={name} inline onClose={close} /></div> : <>
            <div className="min-w-0 flex-1">
              {said[name].main ? <p className="break-words text-[15px] font-semibold text-ink">{said[name].main}</p>
                : <p className="text-[15px] text-ink-3">{t('coachSchedule:notSet')}</p>}
              {said[name].more && <p className="mt-1 text-[13px] text-ink-2">{said[name].more}</p>}
              {name === 'what' && form.kind === 'match' && games && !form.competition && <p className="mt-1 text-[13px] text-ink-3">{t('coachSchedule:competitionNotSet')}</p>}
              {name === 'where' && venue?.text && <a href={venue.mapsUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[13px] text-brand underline">{t('coachSchedule:openInMaps')}</a>}
              {name === 'kit' && form.kitSnapshot && <div className="mt-2"><KitAnnouncement kit={form.kitSnapshot.design} slot={form.kitSnapshot.slot} animated={false} /></div>}
            </div>
            {editable && <EditIcon ref={node => { pencils.current[name] = node }} className="-my-2.5 -mr-2" label={t('coachSchedule:editNamed', { title: label[name] })}
              onClick={() => { pencil.current = pencils.current[name] ?? null; setEdit({ group: name, on: true }) }} />}
          </>}
        </dd>
      </div>
    )
  }
  const card = 'rounded-2xl border border-line bg-surface divide-y divide-line'
  return <>
    {/* A laptop: the fixture beside what players are told to bring and know. A phone: one list. */}
    {wide ? <div className="grid items-start gap-4 pt-4 laptop:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <dl className={card}>{(['what', 'when', 'where'] as const).map(group)}</dl>
      <dl className={card}>{(['kit', 'message'] as const).map(group)}</dl>
    </div> : <dl className={`${card} mt-4`}>{EVENT_GROUPS.map(group)}</dl>}
    {/* TRAK-566: a phone's sheet opens at 92%; TRAK-650: closing gives focus back to the pencil that opened it. */}
    <BottomSheet className="arc" open={!wide && edit.on} onOpenChange={on => { if (!on) close() }} title={label[edit.group]} initialDetent={1} returnFocusTo={pencil}>
      <GroupForm key={edit.group} row={row} group={edit.group} onClose={close} />
    </BottomSheet>
  </>
}
