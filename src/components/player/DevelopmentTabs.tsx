import { useNavigate } from 'react-router-dom'
import { GlassSegmented } from '@/components/arc/glass-segmented/glass-segmented'
import { useTranslation } from '@/lib/i18n'

/* TRAK-700 (Player frame 7/14): Development's two sub-tabs, Reports and Objectives (development.js's subtabs()), each
   at its own address. The coach's Squad views are the same control.
   TRAK-775 (Stats and Development 2/6, index TRAK-773): with the player look on, "what do I do next?" comes first:
   Objectives, then Reports. TRAK-776: Play It Right, the player's own practice, sits between them. */
export function DevelopmentTabs({ active, look = false }: { active: 'reports' | 'objectives' | 'play-it-right'; look?: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const reports = { value: 'reports', label: t('common:reports') }
  const objectives = { value: 'objectives', label: t('common:objectives') }
  return <div className="arc w-full tablet:w-[440px]">
    <GlassSegmented label={t('nav:development')} value={active} fullWidth
      onValueChange={tab => navigate(`/player/development/${tab}`, { replace: true })}
      options={look ? [objectives, { value: 'play-it-right', label: t('playItRight:tab') }, reports] : [reports, objectives]} />
  </div>
}
