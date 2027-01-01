import { ClipboardList, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState } from '../../components/EmptyState'
import { ListSkeleton } from '../../components/LoadingSkeleton'
import { PageHeader } from '../../components/PageHeader'
import { RECORD_META } from '../../components/recordMeta'
import { linkButtonClass } from '../../components/buttonStyles'
import { useAsync } from '../../hooks/useAsync'
import { Page } from '../../layouts/AppShell'
import { api } from '../../services/api'
import { cn, mediumDate } from '../../utils/format'

export function Records() {
  const { data, error, loading, reload } = useAsync(() => api.recentRecords(40), [])

  return (
    <Page className="max-w-3xl">
      <PageHeader
        title="Records"
        subtitle="Most recently added, for the patients in your care"
        actions={
          <Link to="/staff/patients?intent=add-record" className={linkButtonClass('primary') + ' min-h-11 px-4'}>
            <Plus className="size-5" aria-hidden />Add Record
          </Link>
        }
      />
      {loading && !data ? (
        <ListSkeleton rows={5} label="Loading records" />
      ) : error || !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : data.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No medical records yet" message="Records added for patients in your care will appear here." />
      ) : (
        <ul className="space-y-3">
          {data.map((r, i) => {
            const meta = RECORD_META[r.record_type]
            const Icon = meta.icon
            return (
              <li key={r.id} className="animate-fade-up" style={{ animationDelay: `${Math.min(i, 8) * 20}ms` }}>
                <Link
                  to={`/staff/patients/${encodeURIComponent(r.patient_id)}/records/${r.id}`}
                  className="flex min-h-[76px] items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-200"
                >
                  <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl', meta.chip)} aria-hidden><Icon className="size-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[16px] font-semibold text-slate-900">{meta.label}{r.summary ? ` · ${r.summary}` : ''}</span>
                    <span className="block truncate text-[14px] text-slate-700">{r.patient_name} · <span className="font-mono text-[13px]">{r.patient_id}</span></span>
                    <span className="block text-[13px] text-slate-600">{mediumDate(r.record_date)}{r.doctor_name ? ` · ${r.doctor_name}` : ''}</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Page>
  )
}
