import { ClipboardPlus, Plus, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { DashboardStats } from '../../components/DashboardStats'
import { ListSkeleton } from '../../components/LoadingSkeleton'
import { PatientCard } from '../../components/PatientCard'
import { PatientSearch } from '../../components/PatientSearch'
import { Card, SectionTitle, linkButtonClass } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import { api } from '../../services/api'
import { Page } from '../../layouts/AppShell'
import { Logo } from '../../components/Logo'
import { useShortcuts } from '../../utils/shortcuts'
import { useAuth } from '../../services/auth'

const workspaceHref = (id: string) => `/staff/patients/${encodeURIComponent(id)}`

function RecentPatients() {
  const { recent, favorites } = useShortcuts()
  // Nothing opened on this device yet: fall back to the newest patients in the system.
  const fallback = useAsync(() => (recent.length ? Promise.resolve(undefined) : api.listPatients(1, 3)), [recent.length])
  const list = recent.length ? recent.slice(0, 3) : fallback.data?.items.slice(0, 3)

  return (
    <div className="space-y-6">
      {favorites.length > 0 && (
        <section>
          <SectionTitle>Favorites</SectionTitle>
          <ul className="space-y-3">
            {favorites.map((p) => (
              <li key={p.patient_id}><PatientCard patient={p} to={workspaceHref(p.patient_id)} favoritable /></li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <SectionTitle>{recent.length ? 'Recent Patients' : 'Recently Added Patients'}</SectionTitle>
        {!list ? (
          <ListSkeleton rows={3} label="Loading recent patients" />
        ) : list.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center text-[15px] text-slate-600">
            No patients yet. Create the first one with <strong>New Patient</strong>.
          </p>
        ) : (
          <ul className="space-y-3">
            {list.map((p) => (
              <li key={p.patient_id}><PatientCard patient={p} to={workspaceHref(p.patient_id)} favoritable /></li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function QuickActions() {
  const { can } = useAuth()
  return (
    <section aria-label="Quick actions" className={`grid gap-2 sm:gap-3 ${can('record:write') ? 'grid-cols-3' : 'grid-cols-2'}`}>
      <Link to="/staff/patients/new" className={linkButtonClass('primary', true) + ' flex-col gap-1 px-2 py-3 text-center text-[15px] sm:flex-row'}>
        <Plus className="size-5" aria-hidden />New Patient
      </Link>
      {can('record:write') && <Link to="/staff/patients?intent=add-record" className={linkButtonClass('secondary', true) + ' flex-col gap-1 px-2 py-3 text-center text-[15px] sm:flex-row'}>
        <ClipboardPlus className="size-5" aria-hidden />Add Record
      </Link>}
      <Link to="/staff/patients" className={linkButtonClass('secondary', true) + ' flex-col gap-1 px-2 py-3 text-center text-[15px] sm:flex-row'}>
        <Users className="size-5" aria-hidden />Patients
      </Link>
    </section>
  )
}

export function Dashboard() {
  return (
    <Page className="max-w-3xl">
      <header className="mb-5 flex items-center justify-between lg:hidden">
        <Logo />
        <span className="text-sm font-semibold text-slate-600">Hospital Workspace</span>
      </header>
      <h1 className="mb-3 text-[28px] font-bold text-slate-900">Find Patient</h1>
      <Card className="p-3 sm:p-4">
        <PatientSearch
          autoFocus large favoritable hrefFor={workspaceHref}
          whenEmpty={
            <div className="space-y-7 pt-2">
              <QuickActions />
              <section>
                <SectionTitle>Today&apos;s Activity</SectionTitle>
                <DashboardStats />
              </section>
              <RecentPatients />
            </div>
          }
        />
      </Card>
    </Page>
  )
}
