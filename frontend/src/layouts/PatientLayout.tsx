import { FileText, FlaskConical, History, Home, ShieldCheck } from 'lucide-react'
import { Outlet, useNavigate, useParams } from 'react-router-dom'
import { ErrorState, PatientNotFound } from '../components/EmptyState'
import { ProfileSkeleton } from '../components/LoadingSkeleton'
import { useAsync } from '../hooks/useAsync'
import { ApiError, api } from '../services/api'
import { useAuth } from '../services/useAuth'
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

  const { signOut } = useAuth()
  const navigate = useNavigate()
  // Sign out first: /patient sends anyone still signed in straight back to their record.
  const exit = async () => { await signOut(); navigate('/patient', { replace: true }) }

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
        <button type="button" onClick={exit} className="flex min-h-11 w-full items-center rounded-xl px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100">
          Not you? Exit record
        </button>
      }
    >
      {loading && !data ? (
        <Page><ProfileSkeleton /></Page>
      ) : error || !data ? (
        <Page>
          {error instanceof ApiError && error.status === 404 ? (
            <>
              <PatientNotFound query={pid} />
              <div className="mt-4 text-center"><button type="button" onClick={exit} className="font-semibold text-brand-700 underline">Try another Patient ID</button></div>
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
