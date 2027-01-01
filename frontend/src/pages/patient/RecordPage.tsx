import { useOutletContext, useParams } from 'react-router-dom'
import { ErrorState } from '../../components/EmptyState'
import { ListSkeleton } from '../../components/LoadingSkeleton'
import { PageHeader } from '../../components/PageHeader'
import { RecordDetail } from '../../components/RecordDetail'
import { RecordHistory } from '../../components/RecordHistory'
import { useAsync } from '../../hooks/useAsync'
import type { PatientContext } from '../../layouts/PatientLayout'
import { Page } from '../../layouts/AppShell'
import { ApiError, api } from '../../services/api'

export function PatientRecordPage() {
  const { rid = '' } = useParams()
  const { patient, base } = useOutletContext<PatientContext>()
  const { data, error, loading, reload } = useAsync(async () => {
    const record = await api.getRecord(Number(rid))
    // Patients may only open records that belong to their own profile.
    if (record.patient_id !== patient.patient_id) throw new ApiError(404, 'RECORD_NOT_FOUND', 'That record does not exist or was deleted.')
    return record
  }, [rid, patient.patient_id])

  return (
    <Page className="max-w-2xl">
      <PageHeader title="Record" backTo={`${base}/history`} backLabel="Your Health Journey" />
      {loading && !data ? <ListSkeleton rows={3} label="Loading record" /> : error || !data ? <ErrorState error={error} onRetry={reload} title="Couldn't open record" /> : <div className="space-y-4"><RecordDetail record={data} /><RecordHistory recordId={data.id} /></div>}
    </Page>
  )
}
