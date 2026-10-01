import type { PatientStats } from '../types'
import { AnimatedNumber } from './AnimatedNumber'

export function HealthStats({ stats }: { stats: PatientStats }) {
  const tiles = [
    { label: 'Visits', value: stats.visits },
    { label: 'Reports', value: stats.reports },
    { label: 'Prescriptions', value: stats.prescriptions },
    { label: 'Admissions', value: stats.admissions },
  ]
  return (
    <dl className="grid grid-cols-4 gap-2">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-2xl border border-slate-200 bg-white px-1 py-3 text-center shadow-sm">
          <dd className="text-2xl font-bold tabular-nums text-brand-800"><AnimatedNumber value={t.value} /></dd>
          <dt className="text-[12px] font-medium text-slate-600 sm:text-[13px]">{t.label}</dt>
        </div>
      ))}
    </dl>
  )
}
