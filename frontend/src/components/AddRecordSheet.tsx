import { ChevronLeft } from 'lucide-react'
import { useCallback, useState } from 'react'
import type { MedicalRecord, RecordType } from '../types'
import { BottomSheet } from './BottomSheet'
import { AdmissionForm, ConsultationForm, DocumentForm, LabReportForm, PrescriptionForm } from './RecordForms'
import { RECORD_META } from './recordMeta'
import { useToast } from './useToast'
import { TextField } from './ui'

const CHOICES: { type: RecordType; blurb: string }[] = [
  { type: 'consultation', blurb: 'Symptoms, diagnosis and notes from a visit' },
  { type: 'prescription', blurb: 'One or more medicines with dosage' },
  { type: 'lab_report', blurb: 'Test results, with the original report' },
  { type: 'admission', blurb: 'Hospital stay and discharge details' },
  { type: 'document', blurb: 'PDF or photo: summaries, scans, insurance' },
]

const TITLES: Record<RecordType, string> = {
  consultation: 'New Consultation',
  prescription: 'New Prescription',
  lab_report: 'New Lab Report',
  admission: 'New Admission',
  document: 'New Document',
}

interface Props {
  open: boolean
  patientId: string
  /** When set, the sheet edits this record instead of creating one. */
  editing?: MedicalRecord | null
  onClose: () => void
  /** Called after a successful save so the caller can refresh the timeline / record. */
  onSaved: () => void
}

export function AddRecordSheet({ open, patientId, editing, onClose, onSaved }: Props) {
  const toast = useToast()
  const [type, setType] = useState<RecordType | null>(null)
  const [busy, setBusy] = useState(false)
  const [amendReason, setAmendReason] = useState('')

  const close = () => {
    setType(null) // the next open starts at the type chooser
    setAmendReason('')
    onClose()
  }

  const done = (message: string) => {
    toast.success(message)
    onSaved()
    close()
  }
  const onBusy = useCallback((b: boolean) => setBusy(b), [])

  const active = editing?.record_type ?? type
  const title = editing ? `Edit ${RECORD_META[editing.record_type].label}` : active ? TITLES[active] : 'Add Record'
  const props = { patientId, editing, onDone: done, onBusy, amendReason: amendReason.trim() }

  return (
    <BottomSheet open={open} onClose={close} title={title} busy={busy}>
      {!active ? (
        <div>
          <p className="mb-3 text-[15px] text-slate-700">What would you like to add?</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {CHOICES.map(({ type: t, blurb }) => {
              const meta = RECORD_META[t]
              const Icon = meta.icon
              return (
                <li key={t}>
                  <button
                    type="button" onClick={() => setType(t)}
                    className="flex min-h-[72px] w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-left hover:border-brand-300 hover:bg-brand-50/40"
                  >
                    <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${meta.chip}`} aria-hidden><Icon className="size-5" /></span>
                    <span>
                      <span className="block text-[16px] font-semibold text-slate-900">{meta.label}</span>
                      <span className="block text-[13px] text-slate-600">{blurb}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        <div>
          {!editing && (
            <button type="button" onClick={() => setType(null)} disabled={busy} className="-ml-2 mb-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-[15px] font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-40">
              <ChevronLeft className="size-4" aria-hidden />Change type
            </button>
          )}
          {editing && editing.record_type !== 'document' && (
            <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <TextField label="Reason for change" maxLength={300} value={amendReason} onChange={(e) => setAmendReason(e.target.value)}
                placeholder="e.g. Lab result corrected, typo in dosage"
                hint="The previous version is kept in the record’s history with your name and this reason." />
            </div>
          )}
          {active === 'consultation' && <ConsultationForm {...props} />}
          {active === 'prescription' && <PrescriptionForm {...props} />}
          {active === 'lab_report' && <LabReportForm {...props} />}
          {active === 'admission' && <AdmissionForm {...props} />}
          {active === 'document' && <DocumentForm {...props} />}
        </div>
      )}
    </BottomSheet>
  )
}

