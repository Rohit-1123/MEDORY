import { FileText, FlaskConical, Pill } from 'lucide-react'
import { useOutletContext } from 'react-router-dom'
import { DocumentList } from '../../components/DocumentViewer'
import { EmptyState, ErrorState } from '../../components/EmptyState'
import { ListSkeleton } from '../../components/LoadingSkeleton'
import { PageHeader } from '../../components/PageHeader'
import { PrescriptionCard } from '../../components/PrescriptionCard'
import { ReportCard } from '../../components/ReportCard'
import { useAsync } from '../../hooks/useAsync'
import type { PatientContext } from '../../layouts/PatientLayout'
import { Page } from '../../layouts/AppShell'
import { api } from '../../services/api'

export function PatientReports() {
  const { patient, base } = useOutletContext<PatientContext>()
  const { data, error, loading, reload } = useAsync(() => api.timeline(patient.patient_id, 'reports', 1, 100), [patient.patient_id])
  return (
    <Page className="max-w-3xl">
      <PageHeader title="Reports" subtitle="Blood tests, scans and other results" />
      {loading && !data ? <ListSkeleton rows={3} label="Loading reports" /> : error || !data ? <ErrorState error={error} onRetry={reload} /> : data.items.length === 0 ? (
        <EmptyState icon={FlaskConical} title="No reports available" message="Laboratory and medical reports will appear here once uploaded." />
      ) : (
        <ul className="space-y-3">
          {data.items.map((r) => <li key={r.id} className="animate-fade-up"><ReportCard item={r} to={`${base}/records/${r.id}`} /></li>)}
        </ul>
      )}
    </Page>
  )
}

export function PatientPrescriptions() {
  const { patient, base } = useOutletContext<PatientContext>()
  const { data, error, loading, reload } = useAsync(() => api.timeline(patient.patient_id, 'prescriptions', 1, 100), [patient.patient_id])
  return (
    <Page className="max-w-3xl">
      <PageHeader title="Prescriptions" subtitle="Medicines prescribed to you" />
      {loading && !data ? <ListSkeleton rows={3} label="Loading prescriptions" /> : error || !data ? <ErrorState error={error} onRetry={reload} /> : data.items.length === 0 ? (
        <EmptyState icon={Pill} title="No prescriptions yet" message="Prescriptions from your doctors will appear here." />
      ) : (
        <ul className="space-y-3">
          {data.items.map((r) => <li key={r.id} className="animate-fade-up"><PrescriptionCard item={r} to={`${base}/records/${r.id}`} /></li>)}
        </ul>
      )}
    </Page>
  )
}

export function PatientDocuments() {
  const { patient } = useOutletContext<PatientContext>()
  const { data, error, loading, reload } = useAsync(() => api.patientDocuments(patient.patient_id), [patient.patient_id])
  return (
    <Page className="max-w-3xl">
      <PageHeader title="Documents" subtitle="Summaries, scans and uploaded files" />
      {loading && !data ? <ListSkeleton rows={3} label="Loading documents" /> : error || !data ? <ErrorState error={error} onRetry={reload} /> : data.length === 0 ? (
        <EmptyState icon={FileText} title="No documents available" message="Uploaded documents will appear here." />
      ) : (
        <DocumentList documents={data} />
      )}
    </Page>
  )
}
