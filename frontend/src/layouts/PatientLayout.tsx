import { FileText, FlaskConical, History, Home, ShieldCheck } from 'lucide-react'
import { Link, Outlet, useParams } from 'react-router-dom'
import { ErrorState, PatientNotFound } from '../components/EmptyState'
import { ProfileSkeleton } from '../components/LoadingSkeleton'
import { useAsync } from '../hooks/useAsync'
import { ApiError, api } from '../services/api'
import type { PatientDetail } from '../types'
import { AppShell, Page } from './AppShell'
import type { NavItem } from './AppShell'

export interface PatientContext {
  patient: PatientDetail
  base: string
}

export function PatientLayout() {
  const { pid = '' } = useParams()
  const base = `/patient/${encodeURIComponent(pid)}`
  const { data, error, loading, reload } = useAsync(() => api.getPatient(pid), [pid])

  const items: NavItem[] = [
    { to: base, label: 'Home', icon: Home, end: true },
    { to: `${base}/history`, label: 'History', icon: History },
    { to: `${base}/reports`, label: 'Reports', icon: FlaskConical },
    { to: `${base}/documents`, label: 'Documents', icon: FileText },
    { to: `${base}/privacy`, label: 'Privacy', icon: ShieldCheck },
  ]

  return (
    <AppShell
      subtitle="My Health Record" items={items}
      sidebarFooter={
        <Link to="/patient" className="flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100">
          Not you? Exit record
        </Link>
      }
    >
      {loading && !data ? (
        <Page><ProfileSkeleton /></Page>
      ) : error || !data ? (
        <Page>
          {error instanceof ApiError && error.status === 404 ? (
            <>
              <PatientNotFound query={pid} />
              <div className="mt-4 text-center"><Link to="/patient" className="font-semibold text-brand-700 underline">Try another Patient ID</Link></div>
            </>
          ) : (
            <ErrorState error={error} onRetry={reload} />
          )}
        </Page>
      ) : (
        <Outlet context={{ patient: data, base } satisfies PatientContext} />
      )}
    </AppShell>
  )
}
