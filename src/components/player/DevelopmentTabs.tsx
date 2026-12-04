import { useNavigate } from 'react-router-dom'
import { GlassSegmented } from '@/components/arc/glass-segmented/glass-segmented'
import { useTranslation } from '@/lib/i18n'

/* TRAK-700 (Player frame 7/14): Development's two sub-tabs, Reports and Objectives (development.js's subtabs()), each
   at its own address. The coach's Squad views are the same control. */
export function DevelopmentTabs({ active }: { active: 'reports' | 'objectives' }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return <div className="arc w-full tablet:w-[440px]">
    <GlassSegmented label={t('nav:development')} value={active} fullWidth
      onValueChange={tab => navigate(`/player/development/${tab}`, { replace: true })}
      options={[{ value: 'reports', label: t('common:reports') }, { value: 'objectives', label: t('common:objectives') }]} />
  </div>
}
