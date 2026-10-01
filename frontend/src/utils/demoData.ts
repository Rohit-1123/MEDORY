import type { RecordType } from '../types'

/** Fictional sample data for the landing-page demo. Nothing here touches the API. */
export interface DemoEvent {
  id: number
  type: RecordType
  date: string
  title: string
  who?: string
  details: [string, string][]
}
export interface DemoPatient {
  id: string
  name: string
  age: number
  gender: string
  blood: string
  phone: string
  allergies: string
  conditions: string
  events: DemoEvent[]
}

export const DEMO_PATIENTS: DemoPatient[] = [
  {
    id: 'MED-2026-001245', name: 'Rohit Kumar', age: 20, gender: 'Male', blood: 'O+', phone: '9876543210',
    allergies: 'None recorded', conditions: 'Asthma',
    events: [
      { id: 1, type: 'consultation', date: '2026-09-29', title: 'Viral infection', who: 'Dr. Sharma · General Medicine',
        details: [['Symptoms', 'Fever · Cough'], ['Diagnosis', 'Viral infection'], ['Follow-up', 'Review after five days']] },
      { id: 2, type: 'prescription', date: '2026-09-25', title: 'Paracetamol 500 mg, Cetirizine 10 mg', who: 'Dr. Sharma',
        details: [['Paracetamol', '500 mg · twice daily · 5 days · after food'], ['Cetirizine', '10 mg · once daily · 5 days · at night']] },
      { id: 3, type: 'lab_report', date: '2026-09-21', title: 'Complete Blood Count', who: 'ABC Diagnostics',
        details: [['Hemoglobin', '13.8 g/dL'], ['WBC', '7,200 /µL'], ['Platelets', '250,000 /µL']] },
      { id: 4, type: 'admission', date: '2026-08-12', title: 'Asthma exacerbation', who: 'Dr. Sharma · General Medicine',
        details: [['Admitted', '12 August 2026'], ['Discharged', '16 August 2026'], ['Reason', 'Respiratory symptoms']] },
    ],
  },
  {
    id: 'MED-2026-001311', name: 'Rohit Sharma', age: 24, gender: 'Male', blood: 'B+', phone: '9123456780',
    allergies: 'Penicillin', conditions: 'None recorded',
    events: [
      { id: 5, type: 'consultation', date: '2026-09-22', title: 'Ligament strain', who: 'Dr. Rao · Orthopaedics',
        details: [['Symptoms', 'Knee pain'], ['Diagnosis', 'Ligament strain'], ['Follow-up', 'Physiotherapy for two weeks']] },
      { id: 6, type: 'document', date: '2026-09-22', title: 'Knee X-ray', who: 'Uploaded scan',
        details: [['File', 'knee-xray.jpg · Image'], ['Note', 'No fracture visible']] },
    ],
  },
  {
    id: 'MED-2026-001246', name: 'Ananya Sharma', age: 31, gender: 'Female', blood: 'A+', phone: '9988776655',
    allergies: 'None recorded', conditions: 'Hypothyroidism',
    events: [
      { id: 7, type: 'lab_report', date: '2026-09-10', title: 'Thyroid Profile', who: 'Metro Labs',
        details: [['TSH', '2.8 mIU/L'], ['Free T4', '1.2 ng/dL']] },
      { id: 8, type: 'prescription', date: '2026-09-10', title: 'Thyroxine 50 mcg', who: 'Dr. Iyer',
        details: [['Thyroxine', '50 mcg · once daily · ongoing · empty stomach']] },
    ],
  },
]
