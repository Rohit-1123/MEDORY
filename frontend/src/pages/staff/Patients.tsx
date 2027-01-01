import { Info, Plus } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../components/PageHeader'
import { PatientSearch } from '../../components/PatientSearch'
import { linkButtonClass } from '../../components/buttonStyles'
import { Page } from '../../layouts/AppShell'
import { useAuth } from '../../services/useAuth'

export function Patients() {
  const [params] = useSearchParams()
  const { can } = useAuth()
  const addRecord = params.get('intent') === 'add-record' && can('record:write')

  return (
    <Page className="max-w-3xl">
      <PageHeader
        title="Patients"
        subtitle="Search by Patient ID, name, phone or ABHA"
        actions={
          <Link to="/staff/patients/new" className={linkButtonClass('primary') + ' min-h-11 px-4'}>
            <Plus className="size-5" aria-hidden />New Patient
          </Link>
        }
      />
      {addRecord && (
        <p role="status" className="mb-4 flex items-start gap-2 rounded-xl bg-brand-50 px-4 py-3 text-[15px] font-medium text-brand-900">
          <Info className="mt-0.5 size-5 shrink-0" aria-hidden />
          Choose the patient you want to add a record for.
        </p>
      )}
      <PatientSearch
        autoFocus favoritable
        hrefFor={(id) => `/staff/patients/${encodeURIComponent(id)}${addRecord ? '?add=1' : ''}`}
      />
    </Page>
  )
}
