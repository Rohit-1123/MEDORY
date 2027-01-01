import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AddPatientForm } from '../../components/AddPatientForm'
import { BottomSheet } from '../../components/BottomSheet'
import { ErrorState } from '../../components/EmptyState'
import { ProfileSkeleton } from '../../components/LoadingSkeleton'
import { PageHeader } from '../../components/PageHeader'
import { useToast } from '../../components/useToast'
import { Button, Card, FormError, TextField } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import { Page } from '../../layouts/AppShell'
import { api, errorMessage } from '../../services/api'
import { useAuth } from '../../services/useAuth'
import type { EraseReason, PatientDetail } from '../../types'
import { cn, longDate } from '../../utils/format'
import { shortcuts } from '../../utils/shortcuts'

export function EditPatient() {
  const { pid = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { data, error, loading, reload } = useAsync(() => api.getPatient(pid), [pid])
  const [erasing, setErasing] = useState(false)
  const back = `/staff/patients/${encodeURIComponent(pid)}`
  const { can } = useAuth()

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
            <h2 className="text-lg font-semibold text-red-900">Erase patient permanently</h2>
            <p className="mt-1 text-[15px] text-slate-700">
              Removes this patient, every record (including deleted ones), all files and consents, for good. Medical records
              must normally be kept for the legal retention period, so a reason is required.
            </p>
            <Button variant="danger" className="mt-3" onClick={() => setErasing(true)}><Trash2 className="size-4" aria-hidden />Erase patient…</Button>
          </Card>}
          <EraseSheet open={erasing} patient={data} onClose={() => setErasing(false)} onErased={() => {
            shortcuts.forget(pid)
            toast.success('Patient erased.')
            navigate('/staff/patients', { replace: true })
          }} />
        </>
      )}
    </Page>
  )
}

function EraseSheet({ open, patient, onClose, onErased }: { open: boolean; patient: PatientDetail; onClose: () => void; onErased: () => void }) {
  const info = useAsync(() => (open ? api.patientRetention(patient.patient_id) : Promise.resolve(undefined)), [open])
  const [reason, setReason] = useState<EraseReason | ''>('')
  const [note, setNote] = useState('')
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const r = info.data

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!reason) return
    setBusy(true); setError(null)
    try { await api.deletePatient(patient.patient_id, reason, note.trim()); onErased() }
    catch (err) { setError(errorMessage(err)); setBusy(false) }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Erase patient permanently" busy={busy}>
      <form onSubmit={submit} className="space-y-4">
        {r ? (
          <p className={cn('rounded-xl px-4 py-3 text-[15px]', r.expired ? 'bg-slate-100 text-slate-800' : 'bg-amber-50 text-amber-950')}>
            Last activity {longDate(r.last_activity)}. Retention ({r.retention_years} years) {r.expired ? 'ended' : 'runs until'} <strong>{longDate(r.retention_until)}</strong>.
          </p>
        ) : <p className="text-[15px] text-slate-500">{info.error ? errorMessage(info.error) : 'Checking retention…'}</p>}
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium text-slate-800">Reason</legend>
          {r && (Object.entries(r.reasons) as [EraseReason, string][]).map(([key, label]) => {
            const blocked = key === 'retention_expired' && !r.expired
            return (
              <label key={key} className={cn('flex min-h-12 items-center gap-3 rounded-xl border px-3', blocked ? 'cursor-not-allowed border-slate-200 text-slate-400' : 'cursor-pointer border-slate-300', reason === key && 'border-red-500 bg-red-50')}>
                <input type="radio" name="reason" className="size-5" disabled={blocked} checked={reason === key} onChange={() => setReason(key)} />
                <span className="text-[15px]">{label}{blocked && ' (not yet)'}</span>
              </label>
            )
          })}
        </fieldset>
        <TextField label={reason === 'legal_order' ? 'Order reference' : 'Note (optional)'} required={reason === 'legal_order'} maxLength={300}
          value={note} onChange={(e) => setNote(e.target.value)} hint="Saved in the audit log." />
        <TextField label={`Type ${patient.patient_id} to confirm`} value={typed} onChange={(e) => setTyped(e.target.value)}
          autoComplete="off" className="[&_input]:font-mono" />
        <FormError message={error} />
        <Button type="submit" variant="danger" block loading={busy}
          disabled={!reason || typed.trim().toUpperCase() !== patient.patient_id || (reason === 'legal_order' && !note.trim())}>
          Erase {patient.full_name}
        </Button>
      </form>
    </BottomSheet>
  )
}
