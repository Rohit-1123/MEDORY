import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AddRecordSheet } from '../../components/AddRecordSheet'
import { BottomSheet } from '../../components/BottomSheet'
import { ErrorState } from '../../components/EmptyState'
import { ListSkeleton } from '../../components/LoadingSkeleton'
import { PageHeader } from '../../components/PageHeader'
import { RecordDetail } from '../../components/RecordDetail'
import { RecordHistory } from '../../components/RecordHistory'
import { useToast } from '../../components/useToast'
import { Button, FormError, TextField } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import { Page } from '../../layouts/AppShell'
import { api, errorMessage } from '../../services/api'
import { useAuth } from '../../services/useAuth'

export function StaffRecordPage() {
  const { pid = '', rid = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { can } = useAuth()
  const { data, error, loading, reload } = useAsync(() => api.getRecord(Number(rid)), [rid])
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [historyKey, setHistoryKey] = useState(0)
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

  return (
    <Page className="max-w-2xl">
      <PageHeader title="Record" backTo={back} backLabel="Timeline" />
      {loading && !data ? <ListSkeleton rows={3} label="Loading record" /> : error || !data ? <ErrorState error={error} onRetry={reload} title="Couldn't open record" /> : (
        <div className="space-y-4">
          <RecordDetail record={data} staff={can('record:write')} canDelete={can('record:delete')} canDeleteFiles={can('document:delete')} onEdit={() => setEditing(true)} onDelete={() => setConfirming(true)} onChanged={refresh} />
          <RecordHistory recordId={data.id} reloadKey={historyKey} />
          <AddRecordSheet open={editing} patientId={data.patient_id} editing={data} onClose={() => setEditing(false)}
            onSaved={() => { reload(); setHistoryKey((k) => k + 1) }} />
          <DeleteRecordSheet open={confirming} recordId={data.id} onClose={() => setConfirming(false)}
            onDeleted={() => { toast.success('Record deleted. An administrator can restore it.'); navigate(back, { replace: true }) }} />
        </div>
      )}
    </Page>
  )
}

function DeleteRecordSheet({ open, recordId, onClose, onDeleted }: { open: boolean; recordId: number; onClose: () => void; onDeleted: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try { await api.deleteRecord(recordId, reason.trim()); onDeleted() }
    catch (err) { setError(errorMessage(err)); setBusy(false) }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title="Delete record?" busy={busy}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-[15px] text-slate-700">
          It disappears from the timeline, but medical records are kept for the legal retention period: the record and its
          files are held securely and an administrator can restore them.
        </p>
        <TextField label="Reason" required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Entered on the wrong patient, duplicate" />
        <FormError message={error} />
        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="danger" loading={busy} disabled={!reason.trim()}>Delete</Button>
        </div>
      </form>
    </BottomSheet>
  )
}
