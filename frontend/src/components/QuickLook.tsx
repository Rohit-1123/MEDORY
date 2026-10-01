import { useAsync } from '../hooks/useAsync'
import { api } from '../services/api'
import type { MedicalRecord } from '../types'
import { longDate, splitList } from '../utils/format'
import { Skeleton } from './LoadingSkeleton'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  if (!children) return null
  return (
    <div>
      <dt className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="text-[15px] text-slate-900">{children}</dd>
    </div>
  )
}

function Body({ r }: { r: MedicalRecord }) {
  const { consultation: c, prescription: rx, lab_report: lab, admission: a } = r
  return (
    <dl className="space-y-2">
      {c && (
        <>
          <Row label="Symptoms">{splitList(c.symptoms).join(' · ')}</Row>
          <Row label="Diagnosis"><strong className="text-brand-800">{c.diagnosis}</strong></Row>
          <Row label="Follow-up">{c.follow_up}</Row>
        </>
      )}
      {rx && (
        <Row label="Medicines">
          <ul className="space-y-0.5">
            {rx.medicines.map((m, i) => (
              <li key={i}><strong>{m.name}</strong> {m.dosage}{[m.frequency, m.duration].filter(Boolean).length ? ` — ${[m.frequency, m.duration].filter(Boolean).join(', ')}` : ''}</li>
            ))}
          </ul>
        </Row>
      )}
      {lab && (
        <>
          <Row label="Laboratory">{lab.laboratory_name}</Row>
          {lab.results.length > 0 && (
            <Row label="Results">
              <ul>{lab.results.slice(0, 5).map((x, i) => <li key={i}>{x.name}: <strong>{x.value}</strong></li>)}</ul>
            </Row>
          )}
        </>
      )}
      {a && (
        <>
          <Row label="Stay">{longDate(a.admission_date)} → {a.discharge_date ? longDate(a.discharge_date) : 'still admitted'}</Row>
          <Row label="Diagnosis"><strong className="text-brand-800">{a.diagnosis}</strong></Row>
        </>
      )}
      {r.record_type === 'document' && <Row label="Description">{r.description}</Row>}
    </dl>
  )
}

/** Inline preview inside a timeline card; the full record is one tap away. */
export function QuickLook({ recordId }: { recordId: number }) {
  const { data, error, loading } = useAsync(() => api.getRecord(recordId), [recordId])
  if (loading) return <div className="space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-4 w-1/2" /></div>
  if (error || !data) return <p className="text-sm text-red-700">Couldn&apos;t load the preview.</p>
  return <Body r={data} />
}

export { Body as QuickLookBody }
