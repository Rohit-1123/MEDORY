import { Link } from 'react-router-dom'
import { useAsync } from '../hooks/useAsync'
import { api } from '../services/api'
import { mediumDate } from '../utils/format'
import { AnimatedNumber } from './AnimatedNumber'
import { ErrorState } from './EmptyState'
import { StatsSkeleton } from './LoadingSkeleton'
import { RECORD_META } from './recordMeta'

export function DashboardStats({ tick }: { tick?: number }) {
  const { data, error, loading, reload } = useAsync(() => api.dashboard(), [tick])
  if (loading && !data) return <StatsSkeleton />
  if (error || !data) return <ErrorState error={error} onRetry={reload} title="Couldn't load today's activity" />

  const tiles = [
    { label: 'New Patients', value: data.new_patients_today },
    { label: 'Records Added', value: data.records_today },
    { label: 'Reports Uploaded', value: data.reports_today },
    { label: 'Consultations', value: data.visits_today },
  ]
  return (
    <div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <dd className="text-3xl font-bold tabular-nums text-brand-800"><AnimatedNumber value={t.value} /></dd>
            <dt className="text-sm font-medium text-slate-600">{t.label}</dt>
          </div>
        ))}
      </dl>
      <p className="mt-2 px-1 text-[13px] text-slate-600">
        <strong className="tabular-nums text-slate-800"><AnimatedNumber value={data.total_patients} /></strong> patients in the system
      </p>

      {data.recent_activity.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-600">Live activity</h3>
          <ul className="space-y-2">
            {data.recent_activity.slice(0, 4).map((r, i) => {
              const meta = RECORD_META[r.record_type]
              const Icon = meta.icon
              return (
                <li key={r.id} className="animate-fade-up" style={{ animationDelay: `${i * 40}ms` }}>
                  <Link
                    to={`/staff/patients/${encodeURIComponent(r.patient_id)}/records/${r.id}`}
                    className="flex min-h-14 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 hover:border-brand-200"
                  >
                    <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${meta.chip}`} aria-hidden><Icon className="size-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-slate-900">{r.patient_name} · {meta.label}</span>
                      <span className="block truncate text-[13px] text-slate-600">{r.summary ?? r.title} · {mediumDate(r.record_date)}</span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
