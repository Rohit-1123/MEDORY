import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { api, errorMessage, uploadDocument } from '../services/api'
import type { UploadFields } from '../services/api'
import type { LabResult, MedicalRecord, Medicine, RecordPayload } from '../types'
import { DEPARTMENTS, DOCUMENT_TYPES, todayISO } from '../utils/format'
import { FilePicker } from './FilePicker'
import { SaveButton } from './SaveButton'
import type { SavePhase } from './SaveButton'
import { Button, FormError, SelectField, TextArea, TextField } from './ui'

// ---- shared save flow ------------------------------------------------------------------------------

class UploadError extends Error {}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const nn = (s: string) => s.trim() || undefined

interface FlowOptions {
  onDone: (message: string) => void
  onBusy?: (busy: boolean) => void
}

/** Save -> (Upload) -> Saved ✓, with retry-able upload failures that don't lose the saved record. */
function useSaveFlow({ onDone, onBusy }: FlowOptions) {
  const [phase, setPhase] = useState<SavePhase>('idle')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [uploadFailed, setUploadFailed] = useState<string | null>(null)

  useEffect(() => {
    onBusy?.(phase === 'saving' || phase === 'uploading')
  }, [phase, onBusy])

  const run = async (task: (upload: (file: File, fields: UploadFields) => Promise<void>) => Promise<string>) => {
    setError(null)
    setUploadFailed(null)
    setPhase('saving')
    try {
      const message = await task(async (file, fields) => {
        setPhase('uploading')
        setProgress(0)
        try {
          await uploadDocument(file, fields, setProgress)
        } catch (e) {
          throw new UploadError(errorMessage(e))
        }
      })
      setPhase('saved')
      await sleep(550)
      onDone(message)
    } catch (e) {
      if (e instanceof UploadError) setUploadFailed(e.message)
      else setError(errorMessage(e))
      setPhase('idle')
    }
  }
  return { phase, progress, error, uploadFailed, run }
}

function UploadFailedPanel({ detail, onRetry, onSkip }: { detail: string; onRetry: () => void; onSkip?: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4">
      <h3 className="font-semibold text-red-900">Upload Failed</h3>
      <p className="mt-0.5 text-[15px] text-red-800">The document could not be uploaded.</p>
      <p className="mt-0.5 text-[13px] text-red-800">{detail}</p>
      <div className="mt-3 flex gap-2">
        <Button type="button" onClick={onRetry}>Try Again</Button>
        {onSkip && <Button type="button" variant="secondary" onClick={onSkip}>Continue without file</Button>}
      </div>
    </div>
  )
}

/** PUT replaces the whole record: start from what it holds, so fields a form doesn't show aren't erased. */
const keep = (r: MedicalRecord) => ({ title: r.title, doctor_name: r.doctor_name, department: r.department, description: r.description })

interface FormProps {
  patientId: string
  editing?: MedicalRecord | null
  onDone: (message: string) => void
  onBusy?: (busy: boolean) => void
  /** When editing: why the record is being changed (kept in the amendment history). */
  amendReason?: string
}

function Errors({ flowError, count }: { flowError: string | null; count: number }) {
  return <FormError message={flowError ?? (count ? 'Please fix the highlighted fields.' : null)} />
}

function DoctorFields({ v, set, errors }: {
  v: { doctor: string; department: string }
  set: (k: 'doctor' | 'department') => (e: { target: { value: string } }) => void
  errors: Record<string, string>
}) {
  return (
    <>
      <TextField label="Doctor" value={v.doctor} onChange={set('doctor')} error={errors.doctor} placeholder="Dr. Sharma" autoComplete="off" />
      <TextField label="Department" value={v.department} onChange={set('department')} list="departments" autoComplete="off" />
      <datalist id="departments">{DEPARTMENTS.map((d) => <option key={d} value={d} />)}</datalist>
    </>
  )
}

// ---- Consultation ------------------------------------------------------------------------------

export function ConsultationForm({ patientId, editing, onDone, onBusy, amendReason }: FormProps) {
  const c = editing?.consultation
  const [v, setV] = useState({
    doctor: editing?.doctor_name ?? '', department: editing?.department ?? '', date: editing?.record_date ?? todayISO(),
    symptoms: c?.symptoms ?? '', diagnosis: c?.diagnosis ?? '', notes: c?.clinical_notes ?? '', followUp: c?.follow_up ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const flow = useSaveFlow({ onDone, onBusy })
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((cur) => ({ ...cur, [k]: e.target.value }))

  const submit = (ev: FormEvent) => {
    ev.preventDefault()
    const e: Record<string, string> = {}
    if (!v.date) e.date = 'Choose the consultation date.'
    if (!v.symptoms.trim() && !v.diagnosis.trim()) e.diagnosis = 'Enter symptoms or a diagnosis.'
    setErrors(e)
    if (Object.keys(e).length) return
    flow.run(async () => {
      const payload: RecordPayload = {
        record_date: v.date, doctor_name: nn(v.doctor), department: nn(v.department),
        consultation: { symptoms: nn(v.symptoms), diagnosis: nn(v.diagnosis), clinical_notes: nn(v.notes), follow_up: nn(v.followUp) },
      }
      if (editing) await api.updateRecord(editing.id, { ...keep(editing), ...payload, amend_reason: amendReason || undefined })
      else await api.createRecord({ ...payload, patient_id: patientId, record_type: 'consultation' })
      return editing ? 'Record updated successfully.' : 'Consultation added successfully.'
    })
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <DoctorFields v={v} set={set} errors={errors} />
      <TextField label="Date" type="date" required max={todayISO()} value={v.date} onChange={set('date')} error={errors.date} />
      <TextArea label="Symptoms" value={v.symptoms} onChange={set('symptoms')} hint="One per line, e.g. Fever, Cough." />
      <TextArea label="Diagnosis" value={v.diagnosis} onChange={set('diagnosis')} error={errors.diagnosis} rows={2} />
      <TextArea label="Clinical Notes" value={v.notes} onChange={set('notes')} />
      <TextArea label="Follow-up" value={v.followUp} onChange={set('followUp')} rows={2} placeholder="Review after five days." />
      <Errors flowError={flow.error} count={Object.keys(errors).length} />
      <SaveButton phase={flow.phase} label={editing ? 'Save Changes' : 'Save Consultation'} />
    </form>
  )
}

// ---- Prescription ------------------------------------------------------------------------------

interface MedRow extends Medicine { key: number }
let rowKey = 1
const blankMed = (): MedRow => ({ key: rowKey++, name: '', dosage: '', frequency: '', duration: '', instructions: '' })
const DURATION_WORDS = ['ongoing', 'continuous', 'continuing', 'lifelong', 'as needed', 'sos', 'prn']
const FREQUENCIES = ['Once daily', 'Twice daily', 'Three times daily', 'Four times daily', 'Every 8 hours', 'At night', 'As needed']
const INSTRUCTIONS = ['After food', 'Before food', 'With food', 'At night', 'Empty stomach']

export function PrescriptionForm({ patientId, editing, onDone, onBusy, amendReason }: FormProps) {
  const [v, setV] = useState({ doctor: editing?.doctor_name ?? '', department: editing?.department ?? '', date: editing?.record_date ?? todayISO(), notes: editing?.prescription?.notes ?? '' })
  const [meds, setMeds] = useState<MedRow[]>(
    editing?.prescription?.medicines.length
      ? editing.prescription.medicines.map((m) => ({ ...m, key: rowKey++, frequency: m.frequency ?? '', duration: m.duration ?? '', instructions: m.instructions ?? '' }))
      : [blankMed()],
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const flow = useSaveFlow({ onDone, onBusy })
  const set = (k: 'doctor' | 'department' | 'date' | 'notes') => (e: { target: { value: string } }) => setV((cur) => ({ ...cur, [k]: e.target.value }))
  const setMed = (key: number, k: keyof Medicine, value: string) => setMeds((cur) => cur.map((m) => (m.key === key ? { ...m, [k]: value } : m)))

  const submit = (ev: FormEvent) => {
    ev.preventDefault()
    const e: Record<string, string> = {}
    if (!v.date) e.date = 'Choose the prescription date.'
    meds.forEach((m) => {
      if (!m.name.trim()) e[`name${m.key}`] = 'Medicine name is required.'
      if (!m.dosage.trim()) e[`dosage${m.key}`] = 'Dosage is required.'
      const d = (m.duration ?? '').trim()
      if (d && !/\d/.test(d) && !DURATION_WORDS.includes(d.toLowerCase())) e[`duration${m.key}`] = "Use e.g. '5 days' or 'ongoing'."
    })
    setErrors(e)
    if (Object.keys(e).length) return
    flow.run(async () => {
      const payload: RecordPayload = {
        record_date: v.date, doctor_name: nn(v.doctor), department: nn(v.department),
        prescription: {
          notes: nn(v.notes),
          medicines: meds.map((m) => ({
            name: m.name.trim(), dosage: m.dosage.trim(), frequency: nn(m.frequency ?? '') ?? null,
            duration: nn(m.duration ?? '') ?? null, instructions: nn(m.instructions ?? '') ?? null,
          })),
        },
      }
      if (editing) await api.updateRecord(editing.id, { ...keep(editing), ...payload, amend_reason: amendReason || undefined })
      else await api.createRecord({ ...payload, patient_id: patientId, record_type: 'prescription' })
      return editing ? 'Record updated successfully.' : 'Prescription added successfully.'
    })
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <DoctorFields v={v} set={set} errors={errors} />
      <TextField label="Date" type="date" required max={todayISO()} value={v.date} onChange={set('date')} error={errors.date} />
      <TextArea label="Notes" value={v.notes} onChange={set('notes')} rows={2} />

      <div className="space-y-3">
        <h3 className="text-base font-semibold text-slate-900">Medicines</h3>
        {meds.map((m, i) => (
          <div key={m.key} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-700">Medicine {i + 1}</span>
              {meds.length > 1 && (
                <button type="button" onClick={() => setMeds((cur) => cur.filter((x) => x.key !== m.key))} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-red-700 hover:bg-red-50">
                  <Trash2 className="size-4" aria-hidden />Remove<span className="sr-only"> medicine {i + 1}</span>
                </button>
              )}
            </div>
            <TextField label="Medicine Name" required value={m.name} onChange={(e) => setMed(m.key, 'name', e.target.value)} error={errors[`name${m.key}`]} autoComplete="off" />
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Dosage" required value={m.dosage} onChange={(e) => setMed(m.key, 'dosage', e.target.value)} error={errors[`dosage${m.key}`]} placeholder="500 mg" autoComplete="off" />
              <TextField label="Duration" value={m.duration ?? ''} onChange={(e) => setMed(m.key, 'duration', e.target.value)} error={errors[`duration${m.key}`]} placeholder="5 days" autoComplete="off" />
            </div>
            <TextField label="Frequency" value={m.frequency ?? ''} onChange={(e) => setMed(m.key, 'frequency', e.target.value)} list="frequencies" autoComplete="off" />
            <TextField label="Instructions" value={m.instructions ?? ''} onChange={(e) => setMed(m.key, 'instructions', e.target.value)} list="med-instructions" autoComplete="off" />
          </div>
        ))}
        <datalist id="frequencies">{FREQUENCIES.map((f) => <option key={f} value={f} />)}</datalist>
        <datalist id="med-instructions">{INSTRUCTIONS.map((f) => <option key={f} value={f} />)}</datalist>
        <Button type="button" variant="secondary" block onClick={() => setMeds((cur) => [...cur, blankMed()])}>
          <Plus className="size-5" aria-hidden />Add Medicine
        </Button>
      </div>

      <Errors flowError={flow.error} count={Object.keys(errors).length} />
      <SaveButton phase={flow.phase} label={editing ? 'Save Changes' : 'Save Prescription'} />
    </form>
  )
}

// ---- Lab report --------------------------------------------------------------------------------

interface ResultRow extends LabResult { key: number }
const blankResult = (): ResultRow => ({ key: rowKey++, name: '', value: '', reference: '' })

export function LabReportForm({ patientId, editing, onDone, onBusy, amendReason }: FormProps) {
  const lab = editing?.lab_report
  const [v, setV] = useState({
    title: editing?.title ?? '', date: editing?.record_date ?? todayISO(), laboratory: lab?.laboratory_name ?? '',
    test: lab?.test_name ?? '', notes: lab?.notes ?? '', doctor: editing?.doctor_name ?? '',
  })
  const [rows, setRows] = useState<ResultRow[]>(
    lab?.results.length ? lab.results.map((r) => ({ ...r, key: rowKey++, reference: r.reference ?? '' })) : [blankResult()],
  )
  const [file, setFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const saved = useRef<MedicalRecord | null>(null) // survives upload retries so we never create the report twice
  const flow = useSaveFlow({ onDone, onBusy })
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((cur) => ({ ...cur, [k]: e.target.value }))
  const setRow = (key: number, k: 'name' | 'value' | 'reference', value: string) => setRows((cur) => cur.map((r) => (r.key === key ? { ...r, [k]: value } : r)))

  const submit = (ev?: FormEvent) => {
    ev?.preventDefault()
    const e: Record<string, string> = {}
    if (!v.title.trim()) e.title = 'Enter a report name.'
    if (!v.date) e.date = 'Choose the test date.'
    rows.forEach((r) => {
      const touched = r.name.trim() || r.value.trim() || (r.reference ?? '').trim()
      if (touched && !r.name.trim()) e[`rname${r.key}`] = 'Name the test.'
      if (touched && !r.value.trim()) e[`rvalue${r.key}`] = 'Enter the result.'
    })
    setErrors(e)
    if (Object.keys(e).length) return
    flow.run(async (upload) => {
      if (!saved.current) {
        const payload: RecordPayload = {
          record_date: v.date, title: v.title.trim(), doctor_name: nn(v.doctor),
          lab_report: {
            laboratory_name: nn(v.laboratory), test_name: nn(v.test) ?? v.title.trim(), notes: nn(v.notes),
            results: rows.filter((r) => r.name.trim() && r.value.trim()).map((r) => ({ name: r.name.trim(), value: r.value.trim(), reference: nn(r.reference ?? '') ?? null })),
          },
        }
        saved.current = editing
          ? await api.updateRecord(editing.id, { ...keep(editing), ...payload, amend_reason: amendReason || undefined })
          : await api.createRecord({ ...payload, patient_id: patientId, record_type: 'lab_report' })
      }
      if (file) {
        await upload(file, { patient_id: patientId, record_id: saved.current.id, document_name: v.title.trim(), document_type: 'lab_report' })
      }
      return editing ? 'Record updated successfully.' : 'Report added successfully.'
    })
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <TextField label="Report Name" required value={v.title} onChange={set('title')} error={errors.title} placeholder="Blood Report" autoComplete="off" />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Test Date" type="date" required max={todayISO()} value={v.date} onChange={set('date')} error={errors.date} />
        <TextField label="Laboratory" value={v.laboratory} onChange={set('laboratory')} placeholder="ABC Diagnostics" autoComplete="off" />
      </div>
      <TextField label="Test" value={v.test} onChange={set('test')} placeholder="Complete Blood Count" autoComplete="off" />
      <TextField label="Ordering Doctor" value={v.doctor} onChange={set('doctor')} autoComplete="off" />

      <div className="space-y-3">
        <h3 className="text-base font-semibold text-slate-900">Results</h3>
        {rows.map((r, i) => (
          <div key={r.key} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Test" value={r.name} onChange={(e) => setRow(r.key, 'name', e.target.value)} error={errors[`rname${r.key}`]} placeholder="Hemoglobin" autoComplete="off" />
              <TextField label="Result" value={r.value} onChange={(e) => setRow(r.key, 'value', e.target.value)} error={errors[`rvalue${r.key}`]} placeholder="13.8 g/dL" autoComplete="off" />
            </div>
            <div className="flex items-end gap-3">
              <TextField className="flex-1" label="Reference range (optional)" value={r.reference ?? ''} onChange={(e) => setRow(r.key, 'reference', e.target.value)} placeholder="13.0 – 17.0" autoComplete="off" />
              {rows.length > 1 && (
                <button type="button" onClick={() => setRows((cur) => cur.filter((x) => x.key !== r.key))} aria-label={`Remove result ${i + 1}`} className="flex size-12 shrink-0 items-center justify-center rounded-xl text-red-700 hover:bg-red-50">
                  <Trash2 className="size-5" />
                </button>
              )}
            </div>
          </div>
        ))}
        <Button type="button" variant="secondary" block onClick={() => setRows((cur) => [...cur, blankResult()])}>
          <Plus className="size-5" aria-hidden />Add Result
        </Button>
      </div>

      <TextArea label="Notes" value={v.notes} onChange={set('notes')} rows={2} />
      <FilePicker file={file} onChange={setFile} label={editing ? 'Add another file' : 'Upload Report'} />

      {flow.uploadFailed && (
        <UploadFailedPanel detail={flow.uploadFailed} onRetry={() => submit()} onSkip={() => onDone('Report saved without the original file.')} />
      )}
      <Errors flowError={flow.error} count={Object.keys(errors).length} />
      <SaveButton phase={flow.phase} progress={flow.progress} label={editing ? 'Save Changes' : 'Save Report'} />
    </form>
  )
}

// ---- Admission ---------------------------------------------------------------------------------

export function AdmissionForm({ patientId, editing, onDone, onBusy, amendReason }: FormProps) {
  const a = editing?.admission
  const [v, setV] = useState({
    admitted: a?.admission_date ?? todayISO(), discharged: a?.discharge_date ?? '', department: editing?.department ?? '',
    doctor: editing?.doctor_name ?? '', reason: a?.reason ?? '', diagnosis: a?.diagnosis ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const flow = useSaveFlow({ onDone, onBusy })
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((cur) => ({ ...cur, [k]: e.target.value }))

  const submit = (ev: FormEvent) => {
    ev.preventDefault()
    const e: Record<string, string> = {}
    if (!v.admitted) e.admitted = 'Choose the admission date.'
    if (v.discharged && v.discharged < v.admitted) e.discharged = 'Discharge cannot be before admission.'
    setErrors(e)
    if (Object.keys(e).length) return
    flow.run(async () => {
      const payload: RecordPayload = {
        record_date: v.admitted, doctor_name: nn(v.doctor), department: nn(v.department),
        admission: { admission_date: v.admitted, discharge_date: v.discharged || null, reason: nn(v.reason), diagnosis: nn(v.diagnosis) },
      }
      if (editing) await api.updateRecord(editing.id, { ...keep(editing), ...payload, amend_reason: amendReason || undefined })
      else await api.createRecord({ ...payload, patient_id: patientId, record_type: 'admission' })
      return editing ? 'Record updated successfully.' : 'Admission added successfully.'
    })
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Admission Date" type="date" required max={todayISO()} value={v.admitted} onChange={set('admitted')} error={errors.admitted} />
        <TextField label="Discharge Date" type="date" value={v.discharged} onChange={set('discharged')} error={errors.discharged} hint="Leave blank if still admitted." />
      </div>
      <DoctorFields v={v} set={set} errors={errors} />
      <TextArea label="Reason" value={v.reason} onChange={set('reason')} rows={2} />
      <TextArea label="Diagnosis" value={v.diagnosis} onChange={set('diagnosis')} rows={2} />
      <Errors flowError={flow.error} count={Object.keys(errors).length} />
      <SaveButton phase={flow.phase} label={editing ? 'Save Changes' : 'Save Admission'} />
    </form>
  )
}

// ---- Document ----------------------------------------------------------------------------------

export function DocumentForm({ patientId, editing, onDone, onBusy }: FormProps) {
  const [v, setV] = useState({
    name: editing?.title ?? '', type: editing?.documents[0]?.document_type ?? 'other', date: editing?.record_date ?? todayISO(),
    description: editing?.description ?? '',
  })
  const [file, setFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const flow = useSaveFlow({ onDone, onBusy })
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((cur) => ({ ...cur, [k]: e.target.value }))

  const submit = (ev?: FormEvent) => {
    ev?.preventDefault()
    const e: Record<string, string> = {}
    if (!v.name.trim()) e.name = 'Enter a document name.'
    if (!v.date) e.date = 'Choose the document date.'
    if (!editing && !file) e.file = 'Choose a file to upload.'
    setErrors(e)
    if (Object.keys(e).length) return
    flow.run(async (upload) => {
      if (editing) {
        await api.updateRecord(editing.id, { ...keep(editing), record_date: v.date, title: v.name.trim(), description: nn(v.description) ?? null })
        if (file) await upload(file, { patient_id: patientId, record_id: editing.id, document_name: v.name.trim(), document_type: v.type })
        return 'Record updated successfully.'
      }
      // A standalone upload creates its own "document" event on the timeline, atomically.
      await upload(file!, { patient_id: patientId, document_name: v.name.trim(), document_type: v.type, record_date: v.date, description: nn(v.description) })
      return 'Document added successfully.'
    })
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <TextField label="Document Name" required value={v.name} onChange={set('name')} error={errors.name} placeholder="Discharge Summary" autoComplete="off" />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Document Type" value={v.type} onChange={set('type')}>
          {DOCUMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </SelectField>
        <TextField label="Date" type="date" required max={todayISO()} value={v.date} onChange={set('date')} error={errors.date} />
      </div>
      <TextArea label="Description" value={v.description} onChange={set('description')} rows={2} />
      <FilePicker file={file} onChange={setFile} required={!editing} error={errors.file} label={editing ? 'Add another file' : 'Upload File'} />
      {flow.uploadFailed && <UploadFailedPanel detail={flow.uploadFailed} onRetry={() => submit()} />}
      <Errors flowError={flow.error} count={Object.keys(errors).length} />
      <SaveButton phase={flow.phase} progress={flow.progress} label={editing ? 'Save Changes' : 'Save Document'} />
    </form>
  )
}
