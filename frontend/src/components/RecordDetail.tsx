import { Pencil, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import type { MedicalRecord } from '../types'
import { longDate, splitList } from '../utils/format'
import { DocumentList } from './DocumentViewer'
import { MedicineList } from './MedicineList'
import { RECORD_META } from './recordMeta'
import { Button, Card, SectionTitle } from './ui'

function Field({ label, children }: { label: string; children: ReactNode }) {
  if (!children) return null
  return (
    <div>
      <dt className="text-sm font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line text-[16px] text-slate-900">{children}</dd>
    </div>
  )
}

interface Props {
  record: MedicalRecord
  /** Staff get edit/delete; patients get a read-only view. */
  staff?: boolean
  canDelete?: boolean
  canDeleteFiles?: boolean
  onEdit?: () => void
  onDelete?: () => void
  onChanged?: () => void
  /** Replaces the signed-in file list (used by the share-code view, which fetches files with the code). */
  renderFiles?: (documents: MedicalRecord['documents']) => ReactNode
}

export function RecordDetail({ record, staff, canDelete = staff, canDeleteFiles = staff, onEdit, onDelete, onChanged, renderFiles }: Props) {
  const meta = RECORD_META[record.record_type]
  const Icon = meta.icon
  const c = record.consultation
  const rx = record.prescription
  const lab = record.lab_report
  const adm = record.admission

  const heading =
    record.record_type === 'admission' ? 'Hospital Admission'
    : record.record_type === 'lab_report' ? record.title
    : record.record_type === 'document' ? record.title
    : meta.label
  const dateLabel = record.record_type === 'admission' && adm ? longDate(adm.admission_date) : longDate(record.record_date)

  return (
    <div className="space-y-4">
      <Card>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-semibold ${meta.chip}`}>
          <Icon className="size-3.5" aria-hidden />{meta.label}
        </span>
        <h1 className="mt-2 text-[26px] font-bold leading-tight text-slate-900">{heading}</h1>
        {record.record_type !== 'admission' && <p className="mt-0.5 text-[16px] text-slate-700">{dateLabel}</p>}
        {record.patient_name && (
          <p className="mt-1 text-[14px] text-slate-600">{record.patient_name} · <span className="font-mono">{record.patient_id}</span></p>
        )}
        {record.record_type !== 'admission' && (record.doctor_name || record.department) && (
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Doctor">{record.doctor_name}</Field>
            <Field label="Department">{record.department}</Field>
          </dl>
        )}
        {staff && (
          <div className="mt-4 flex gap-2 border-t border-slate-100 pt-4">
            <Button variant="secondary" className="flex-1" onClick={onEdit}><Pencil className="size-4" aria-hidden />Edit</Button>
            {canDelete && <Button variant="ghost" className="text-red-700 hover:bg-red-50" onClick={onDelete}><Trash2 className="size-4" aria-hidden />Delete</Button>}
          </div>
        )}
      </Card>

      {c && (
        <Card>
          <dl className="space-y-4">
            {c.symptoms && (
              <div>
                <dt className="text-sm font-semibold uppercase tracking-wide text-slate-500">Symptoms</dt>
                <dd>
                  <ul className="mt-0.5 list-inside list-disc text-[16px] text-slate-900">
                    {splitList(c.symptoms).map((s) => <li key={s}>{s}</li>)}
                  </ul>
                </dd>
              </div>
            )}
            {c.diagnosis && (
              <div>
                <dt className="text-sm font-semibold uppercase tracking-wide text-slate-500">Diagnosis</dt>
                <dd className="mt-0.5 text-[20px] font-bold text-brand-800">{c.diagnosis}</dd>
              </div>
            )}
            <Field label="Clinical Notes">{c.clinical_notes}</Field>
            <Field label="Follow-Up">{c.follow_up}</Field>
          </dl>
        </Card>
      )}

      {rx && (
        <>
          <Card>
            <SectionTitle>Medicines</SectionTitle>
            <MedicineList medicines={rx.medicines} />
            {rx.notes && <div className="mt-4"><dl><Field label="Notes">{rx.notes}</Field></dl></div>}
          </Card>
        </>
      )}

      {lab && (
        <Card>
          <dl className="space-y-4">
            <Field label="Laboratory">{lab.laboratory_name}</Field>
            <Field label="Test">{lab.test_name}</Field>
          </dl>
          {lab.results.length > 0 && (
            <div className="mt-5">
              <SectionTitle>Results</SectionTitle>
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-[16px]">
                  <thead className="bg-slate-50 text-sm text-slate-600">
                    <tr>
                      <th scope="col" className="px-4 py-2 font-semibold">Test</th>
                      <th scope="col" className="px-4 py-2 font-semibold">Result</th>
                      {lab.results.some((r) => r.reference) && <th scope="col" className="hidden px-4 py-2 font-semibold sm:table-cell">Reference</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lab.results.map((r, i) => (
                      <tr key={i}>
                        <th scope="row" className="px-4 py-3 font-medium text-slate-800">{r.name}</th>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {r.value}
                          {r.reference && <span className="block text-[12px] font-normal text-slate-500 sm:hidden">Ref: {r.reference}</span>}
                        </td>
                        {lab.results.some((x) => x.reference) && <td className="hidden px-4 py-3 text-slate-600 sm:table-cell">{r.reference}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {lab.notes && <dl className="mt-4"><Field label="Notes">{lab.notes}</Field></dl>}
        </Card>
      )}

      {adm && (
        <Card>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Field label="Admission">{longDate(adm.admission_date)}</Field>
            <Field label="Discharge">{adm.discharge_date ? longDate(adm.discharge_date) : 'Not yet discharged'}</Field>
            <Field label="Department">{adm.department}</Field>
            <Field label="Doctor">{adm.doctor_name}</Field>
            <Field label="Reason">{adm.reason}</Field>
            <div>
              {adm.diagnosis && (
                <>
                  <dt className="text-sm font-semibold uppercase tracking-wide text-slate-500">Diagnosis</dt>
                  <dd className="mt-0.5 text-[20px] font-bold text-brand-800">{adm.diagnosis}</dd>
                </>
              )}
            </div>
          </dl>
        </Card>
      )}

      {record.record_type === 'document' && record.description && (
        <Card><dl><Field label="Description">{record.description}</Field></dl></Card>
      )}
      {record.record_type !== 'document' && record.description && (
        <Card><dl><Field label="Notes">{record.description}</Field></dl></Card>
      )}

      {record.documents.length > 0 && (
        <Card>
          <SectionTitle>{record.record_type === 'lab_report' ? 'Original Report' : 'Files'}</SectionTitle>
          {renderFiles ? renderFiles(record.documents) : <DocumentList
            documents={record.documents} canDelete={canDeleteFiles} onChanged={onChanged}
            viewLabel={record.record_type === 'lab_report' ? 'View Report' : 'View'}
          />}
        </Card>
      )}
    </div>
  )
}
