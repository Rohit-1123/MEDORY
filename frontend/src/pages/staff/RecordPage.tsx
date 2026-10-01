import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AddRecordSheet } from '../../components/AddRecordSheet'
import { ConfirmDialog } from '../../components/BottomSheet'
import { ErrorState } from '../../components/EmptyState'
import { ListSkeleton } from '../../components/LoadingSkeleton'
import { PageHeader } from '../../components/PageHeader'
import { RecordDetail } from '../../components/RecordDetail'
import { useToast } from '../../components/Toast'
import { useAsync } from '../../hooks/useAsync'
import { Page } from '../../layouts/AppShell'
import { api, errorMessage } from '../../services/api'
import { useAuth } from '../../services/auth'

export function StaffRecordPage() {
  const { pid = '', rid = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { can } = useAuth()
  const { data, error, loading, reload } = useAsync(() => api.getRecord(Number(rid)), [rid])
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const back = `/staff/patients/${encodeURIComponent(pid)}`

  // Deleting the last file of a standalone "document" record removes the record too.
  const refresh = async () => {
    try {
      await api.getRecord(Number(rid))
      reload()
    } catch {
      navigate(back, { replace: true })
    }
  }

  const remove = async () => {
    setDeleting(true)
    try {
      await api.deleteRecord(Number(rid))
      toast.success('Record deleted.')
      navigate(back, { replace: true })
    } catch (e) {
      toast.error(errorMessage(e))
      setDeleting(false)
      setConfirming(false)
    }
  }

  return (
    <Page className="max-w-2xl">
      <PageHeader title="Record" backTo={back} backLabel="Timeline" />
      {loading && !data ? <ListSkeleton rows={3} label="Loading record" /> : error || !data ? <ErrorState error={error} onRetry={reload} title="Couldn't open record" /> : (
        <>
          <RecordDetail record={data} staff={can('record:write')} canDelete={can('record:delete')} canDeleteFiles={can('document:delete')} onEdit={() => setEditing(true)} onDelete={() => setConfirming(true)} onChanged={refresh} />
          <AddRecordSheet open={editing} patientId={data.patient_id} editing={data} onClose={() => setEditing(false)} onSaved={reload} />
          <ConfirmDialog
            open={confirming} title="Delete Record?" loading={deleting}
            message="This will remove the record from the patient's timeline."
            onCancel={() => setConfirming(false)} onConfirm={remove}
          />
        </>
      )}
    </Page>
  )
}
