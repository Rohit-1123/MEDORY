import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { FilterChips, MedicalTimeline } from '../../components/MedicalTimeline'
import { PageHeader } from '../../components/PageHeader'
import type { PatientContext } from '../../layouts/PatientLayout'
import { Page } from '../../layouts/AppShell'
import type { TimelineFilter } from '../../types'

export function PatientHistory() {
  const { patient, base } = useOutletContext<PatientContext>()
  const [filter, setFilter] = useState<TimelineFilter>('all')
  return (
    <Page className="max-w-3xl">
      <PageHeader title="Your Health Journey" subtitle="Everything on your record, newest first" />
      <div className="mb-4"><FilterChips value={filter} onChange={setFilter} /></div>
      <MedicalTimeline patientId={patient.patient_id} filter={filter} personal hrefFor={(item) => `${base}/records/${item.id}`} />
    </Page>
  )
}
