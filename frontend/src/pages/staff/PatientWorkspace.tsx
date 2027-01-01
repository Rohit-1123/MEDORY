import { Pencil, Plus, Star } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../services/useAuth'
import { AddRecordSheet } from '../../components/AddRecordSheet'
import { CareTeamCard, ConsentCard, EmergencyBanner, RestrictedPanel } from '../../components/CareAccess'
import { ErrorState, PatientNotFound } from '../../components/EmptyState'
import { HealthStats } from '../../components/HealthStats'
import { ProfileSkeleton } from '../../components/LoadingSkeleton'
import { FilterChips, MedicalTimeline } from '../../components/MedicalTimeline'
import { PageHeader } from '../../components/PageHeader'
import { PatientOverview } from '../../components/PatientOverview'
import { linkButtonClass } from '../../components/buttonStyles'
import { Button } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import { Page } from '../../layouts/AppShell'
import { ApiError, api } from '../../services/api'
import type { TimelineFilter } from '../../types'
import { cn } from '../../utils/format'
import { shortcuts, useShortcuts } from '../../utils/shortcuts'

export function PatientWorkspace() {
  const { pid = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const { data: patient, error, loading, reload } = useAsync(() => api.getPatient(pid), [pid])
  const { favorites } = useShortcuts()
  const { can } = useAuth()
  // The server decides: role AND care-team (or emergency) access for this particular patient.
  const clinical = patient?.access?.clinical ?? false
  const canWrite = clinical && can('record:write')
  const [filter, setFilter] = useState<TimelineFilter>('all')
  const [sheetOpen, setSheetOpen] = useState(params.get('add') === '1')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (patient) shortcuts.markOpened({ patient_id: patient.patient_id, full_name: patient.full_name })
  }, [patient])

  const closeSheet = () => {
    setSheetOpen(false)
    if (params.has('add')) setParams({}, { replace: true })
  }
  const saved = () => { setReloadKey((k) => k + 1); reload() }

  if (loading && !patient) return <Page><ProfileSkeleton /></Page>
  if (error || !patient) {
    return (
      <Page className="max-w-2xl">
        <PageHeader title="Patient" backTo="/staff/patients" backLabel="Patients" />
        {error instanceof ApiError && error.status === 404 ? <PatientNotFound query={pid} /> : <ErrorState error={error} onRetry={reload} />}
      </Page>
    )
  }

  const isFav = favorites.some((f) => f.patient_id === patient.patient_id)
  const base = `/staff/patients/${encodeURIComponent(patient.patient_id)}`

  return (
    <Page>
      <PageHeader
        title="Patient"
        backTo="/staff/patients" backLabel="Patients"
        actions={
          <>
            <button
              type="button" aria-pressed={isFav}
              aria-label={isFav ? `Remove ${patient.full_name} from favorites` : `Add ${patient.full_name} to favorites`}
              onClick={() => shortcuts.toggleFavorite({ patient_id: patient.patient_id, full_name: patient.full_name })}
              className="flex size-12 items-center justify-center rounded-xl border border-slate-300 bg-white hover:bg-slate-50"
            >
              <Star className={cn('size-5', isFav ? 'fill-amber-400 text-amber-500' : 'text-slate-500')} />
            </button>
            <Link to={`${base}/edit`} className={linkButtonClass('secondary') + ' px-4'}>
              <Pencil className="size-4" aria-hidden />Edit
            </Link>
          </>
        }
      />

      <EmergencyBanner patient={patient} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[380px_minmax(0,1fr)] xl:items-start">
        <div className="space-y-4 xl:col-start-1 xl:row-start-1">
          <PatientOverview patient={patient} showClinical={clinical} />
          {clinical && <HealthStats stats={patient.stats} />}
        </div>

        {/* Phones: after the timeline (clinical history first). Desktop: under the overview, in the left column. */}
        <div className="order-last space-y-4 xl:order-none xl:col-start-1 xl:row-start-2">
          <CareTeamCard patientId={patient.patient_id} onChanged={reload} />
          <ConsentCard patientId={patient.patient_id} />
        </div>

        {clinical ? <section aria-label="Medical timeline" className="xl:col-start-2 xl:row-span-2 xl:row-start-1">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-slate-900">Medical Timeline</h2>
            {canWrite && <div className="hidden lg:block">
              <Button className="min-h-11" onClick={() => setSheetOpen(true)}>
                <Plus className="size-5" aria-hidden />Add Record
              </Button>
            </div>}
          </div>
          <div className="mb-4"><FilterChips value={filter} onChange={setFilter} /></div>
          <MedicalTimeline
            patientId={patient.patient_id} filter={filter} reloadKey={reloadKey}
            hrefFor={(item) => `${base}/records/${item.id}`}
            onAddFirst={canWrite ? () => setSheetOpen(true) : undefined}
          />
        </section> : <div className="xl:col-start-2 xl:row-span-2 xl:row-start-1"><RestrictedPanel patient={patient} onUnlocked={saved} /></div>}
      </div>

      {/* Sticky primary action on phones */}
      {canWrite && <div className="pb-safe pointer-events-none fixed inset-x-0 bottom-[68px] z-30 flex justify-end px-4 lg:hidden">
        <Button className="pointer-events-auto min-h-14 rounded-full px-6 shadow-lg" onClick={() => setSheetOpen(true)}>
          <Plus className="size-5" aria-hidden />Add Record
        </Button>
      </div>}

      <AddRecordSheet open={sheetOpen && canWrite} patientId={patient.patient_id} onClose={closeSheet} onSaved={saved} />
    </Page>
  )
}
