import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AddPatientForm } from '../../components/AddPatientForm'
import { ConfirmDialog } from '../../components/BottomSheet'
import { ErrorState } from '../../components/EmptyState'
import { ProfileSkeleton } from '../../components/LoadingSkeleton'
import { PageHeader } from '../../components/PageHeader'
import { useToast } from '../../components/Toast'
import { Button, Card } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import { Page } from '../../layouts/AppShell'
import { api, errorMessage } from '../../services/api'
import { useAuth } from '../../services/auth'
import { shortcuts } from '../../utils/shortcuts'

export function EditPatient() {
  const { pid = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { data, error, loading, reload } = useAsync(() => api.getPatient(pid), [pid])
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const back = `/staff/patients/${encodeURIComponent(pid)}`
  const { can } = useAuth()

  const remove = async () => {
    setDeleting(true)
    try {
      await api.deletePatient(pid)
      shortcuts.forget(pid)
      toast.success('Patient deleted.')
      navigate('/staff/patients', { replace: true })
    } catch (e) {
      toast.error(errorMessage(e))
      setDeleting(false)
      setConfirming(false)
    }
  }

  return (
    <Page className="max-w-2xl">
      <PageHeader title="Edit Patient" subtitle={<span className="font-mono">{pid}</span>} backTo={back} backLabel="Patient" />
      {loading && !data ? <ProfileSkeleton /> : error || !data ? <ErrorState error={error} onRetry={reload} /> : (
        <>
          <AddPatientForm
            initial={data} submitLabel="Save Changes" clinical={!!data.access?.clinical}
            onSubmit={async (values) => {
              await api.updatePatient(pid, values)
              toast.success('Patient updated successfully.')
              await new Promise((r) => setTimeout(r, 450))
              navigate(back, { replace: true })
            }}
          />
          {can('patient:delete') && <Card className="mt-6 border-red-200">
            <h2 className="text-lg font-semibold text-red-900">Delete patient</h2>
            <p className="mt-1 text-[15px] text-slate-700">Permanently removes this patient, all of their records and uploaded documents.</p>
            <Button variant="danger" className="mt-3" onClick={() => setConfirming(true)}><Trash2 className="size-4" aria-hidden />Delete Patient</Button>
          </Card>}
          <ConfirmDialog
            open={confirming} title="Delete patient?" loading={deleting}
            message={`This will permanently delete ${data.full_name} (${data.patient_id}) and everything on file. This cannot be undone.`}
            onCancel={() => setConfirming(false)} onConfirm={remove}
          />
        </>
      )}
    </Page>
  )
}
