import { useNavigate } from 'react-router-dom'
import { AddPatientForm } from '../../components/AddPatientForm'
import { PageHeader } from '../../components/PageHeader'
import { useToast } from '../../components/useToast'
import { Page } from '../../layouts/AppShell'
import { api } from '../../services/api'

export function NewPatient() {
  const navigate = useNavigate()
  const toast = useToast()
  return (
    <Page className="max-w-2xl">
      <PageHeader title="New Patient" backTo="/staff/patients" backLabel="Patients" />
      <AddPatientForm
        submitLabel="Create Patient"
        onSubmit={async (values, consent) => {
          const patient = await api.createPatient({ ...values, consent_confirmed: consent })
          toast.success(`Patient created. ID ${patient.patient_id}`)
          await new Promise((r) => setTimeout(r, 450)) // let "Saved ✓" register
          navigate(`/staff/patients/${encodeURIComponent(patient.patient_id)}`, { replace: true })
        }}
      />
    </Page>
  )
}
