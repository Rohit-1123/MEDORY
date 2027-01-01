import { ClipboardPlus, Plus, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { DashboardStats } from '../../components/DashboardStats'
import { ListSkeleton } from '../../components/LoadingSkeleton'
import { PatientCard } from '../../components/PatientCard'
import { PatientSearch } from '../../components/PatientSearch'
import { linkButtonClass } from '../../components/buttonStyles'
import { Badge, Card, SectionTitle } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import { api, errorMessage } from '../../services/api'
import { localDate, timeLeft } from '../../utils/format'
import { Page } from '../../layouts/AppShell'
import { Logo } from '../../components/Logo'
import { useShortcuts } from '../../utils/shortcuts'
import { useAuth } from '../../services/useAuth'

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

/** The clinician's worklist: patients they're on the care team for (or have emergency access to) right now. */
function MyPatients() {
  const { data, error } = useAsync(() => api.myPatients(), [])
  return (
    <section>
      <SectionTitle>My Patients</SectionTitle>
      {error ? <p className="text-[15px] text-red-700">{errorMessage(error)}</p> : !data ? (
        <ListSkeleton rows={2} label="Loading your patients" />
      ) : data.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center text-[15px] text-slate-600">
          You aren’t on any care team right now. The front desk or a colleague adds you when you take on a patient.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {data.map((p) => (
            <li key={p.patient_id}>
              <Link to={workspaceHref(p.patient_id)} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 hover:bg-slate-50">
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-slate-900">{p.full_name}</span>
                  <span className="font-mono text-[13px] text-slate-500">{p.patient_id}</span>
                </span>
                {p.kind === 'emergency'
                  ? <Badge tone="red">Emergency · ends {timeLeft(p.expires_at)}</Badge>
                  : <span className="shrink-0 text-[13px] text-slate-500">until {localDate(p.expires_at)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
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
  const { can } = useAuth()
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
              {can('record:read') && <MyPatients />}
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
