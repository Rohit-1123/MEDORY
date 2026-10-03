export type RecordType = 'consultation' | 'prescription' | 'lab_report' | 'admission' | 'document'
export type Gender = 'Male' | 'Female' | 'Other'
export type TimelineFilter =
  | 'all'
  | 'visits'
  | 'prescriptions'
  | 'reports'
  | 'diagnoses'
  | 'admissions'
  | 'documents'

export interface PatientInput {
  full_name: string
  date_of_birth: string
  gender: Gender
  phone: string
  blood_group: string | null
  address: string | null
  emergency_contact_name: string | null
  emergency_contact_phone: string | null
  allergies: string | null
  conditions: string | null
  current_medications: string | null
  abha_number?: string | null
  abha_address?: string | null
}

export interface Patient extends PatientInput {
  patient_id: string
  age: number
  created_at: string
  updated_at: string
}

export interface PatientStats {
  visits: number
  reports: number
  prescriptions: number
  admissions: number
  documents: number
}

export interface PatientDetail extends Patient {
  stats: PatientStats
  last_visit: string | null
  access?: PatientAccess | null
}

export interface PatientSummary {
  patient_id: string
  full_name: string
  age: number
  gender: string
  blood_group: string | null
  phone: string
  last_visit: string | null
}

export interface Page<T> {
  items: T[]
  page: number
  limit: number
  has_more: boolean
}

export interface TimelineItem {
  id: number
  patient_id: string
  patient_name: string | null
  record_type: RecordType
  title: string
  record_date: string
  doctor_name: string | null
  department: string | null
  summary: string | null
  medicine_count: number
  document_count: number
  created_at: string
}

export interface Medicine {
  id?: number
  name: string
  dosage: string
  frequency: string | null
  duration: string | null
  instructions: string | null
}

export interface LabResult {
  name: string
  value: string
  reference?: string | null
}

export interface DocumentMeta {
  id: number
  patient_id: string
  record_id: number | null
  document_name: string
  document_type: string
  mime_type: string
  original_filename: string
  file_size: number
  description: string | null
  created_at: string
}

export interface DocumentAccess extends DocumentMeta {
  view_url: string
  download_url: string
  expires_in: number
}

export interface MedicalRecord {
  id: number
  patient_id: string
  patient_name: string | null
  record_type: RecordType
  title: string
  record_date: string
  doctor_name: string | null
  department: string | null
  description: string | null
  created_at: string
  updated_at: string
  consultation: {
    symptoms: string | null
    diagnosis: string | null
    clinical_notes: string | null
    follow_up: string | null
  } | null
  prescription: { doctor_name: string | null; notes: string | null; medicines: Medicine[] } | null
  lab_report: {
    laboratory_name: string | null
    test_name: string | null
    results: LabResult[]
    notes: string | null
  } | null
  admission: {
    admission_date: string
    discharge_date: string | null
    department: string | null
    reason: string | null
    diagnosis: string | null
    doctor_name: string | null
  } | null
  documents: DocumentMeta[]
}

/** Body for POST /records and PUT /records/{id}. */
export interface RecordPayload {
  amend_reason?: string
  patient_id?: string
  record_type?: RecordType
  record_date: string
  title?: string | null
  doctor_name?: string | null
  department?: string | null
  description?: string | null
  consultation?: { symptoms?: string; diagnosis?: string; clinical_notes?: string; follow_up?: string }
  prescription?: { notes?: string; medicines: Medicine[] }
  lab_report?: {
    laboratory_name?: string
    test_name?: string
    results: LabResult[]
    notes?: string
  }
  admission?: {
    admission_date: string
    discharge_date?: string | null
    reason?: string
    diagnosis?: string
  }
}

export interface DashboardStats {
  total_patients: number
  new_patients_today: number
  records_today: number
  visits_today: number
  reports_today: number
  admissions_today: number
  recent_activity: TimelineItem[]
}

export type Role = 'admin' | 'doctor' | 'nurse' | 'receptionist'

export interface Me {
  authenticated: boolean
  kind?: 'staff' | 'patient'
  user?: { id: number; name: string; email: string; role: Role } | null
  patient_id?: string | null
  permissions?: string[]
  must_change_password?: boolean
  mfa_enabled?: boolean
  mfa_setup_required?: boolean
  csrf_token?: string
  idle_minutes?: number
  demo_mode?: boolean
  registration_open?: boolean
}

export interface StaffUser {
  id: number
  name: string
  email: string
  role: Role
  is_active: boolean
  must_change_password: boolean
  pending_approval: boolean
  mfa_enabled: boolean
  last_login_at: string | null
  created_at: string
}

export interface AuditEntry {
  id: number
  at: string
  actor_kind: string
  actor_label: string | null
  action: string
  resource_type: string | null
  resource_id: string | null
  patient_id: string | null
  ip: string | null
  success: boolean
  detail: string | null
}

export interface DataRequestRow {
  id: number
  patient_id: string
  kind: string
  message: string | null
  status: string
  created_at: string
  resolved_at: string | null
  resolved_by: string | null
}

// ---- Privacy core & patient rights ---------------------------------------------------------------

export interface PatientAccess {
  clinical: boolean
  via: 'care' | 'emergency' | 'own' | null
  expires_at: string | null
  can_break_glass: boolean
}

export interface CareGrant {
  id: number
  user_id: number
  user_name: string
  user_role: Role
  patient_id: string
  kind: 'care' | 'emergency'
  reason: string | null
  granted_by: string
  created_at: string
  expires_at: string
}

export interface MyPatient {
  patient_id: string
  full_name: string
  kind: 'care' | 'emergency'
  expires_at: string
}

export interface Clinician {
  id: number
  name: string
  role: Role
}

export interface BreakGlassEvent {
  id: number
  user_id: number
  user_name: string
  patient_id: string
  reason: string | null
  created_at: string
  expires_at: string
  reviewed_at: string | null
  reviewed_by: string | null
  review_outcome: 'justified' | 'concern' | null
  review_note: string | null
}

export interface AuditVerify {
  ok: boolean
  checked: number
  legacy: number
  broken_at_id: number | null
  head?: string | null
}

export type ConsentPurpose = 'treatment' | 'external_sharing'

export interface ConsentState {
  purpose: ConsentPurpose
  description: string
  granted: boolean
  at: string | null
  by: string | null
}

export interface ConsentEvent {
  id: number
  purpose: ConsentPurpose
  action: 'grant' | 'withdraw'
  at: string
  actor_kind: string
  actor_label: string
  notice_version: string
}

export interface Consents {
  current: ConsentState[]
  history: ConsentEvent[]
}

export interface ShareLink {
  id: number
  recipient: string | null
  record_types: RecordType[]
  created_at: string
  expires_at: string
  open_count: number
  last_opened_at: string | null
}

export interface AccessLogEntry {
  id: number
  at: string
  action: string
  who: string
  role: Role | null
  success: boolean
  emergency: boolean
}

export interface MyCareTeamMember {
  name: string
  role: Role
  kind: 'care' | 'emergency'
  since: string
  until: string
}

export interface SharedView {
  patient: Pick<PatientInput, 'full_name' | 'gender' | 'blood_group' | 'allergies' | 'conditions' | 'current_medications'> & { age: number }
  record_types: RecordType[]
  expires_at: string
  records: MedicalRecord[]
}

export interface MfaChallenge {
  authenticated: false
  mfa_required: true
  mfa_ticket: string
}

// ---- Compliance: amendment history, deleted items, retention -------------------------------------

export interface RecordVersion {
  version: number
  action: 'update' | 'delete' | 'restore'
  at: string
  by: string
  reason: string | null
  snapshot: MedicalRecord
}

export interface DeletedItem {
  kind: 'record' | 'document'
  id: number
  patient_id: string
  title: string
  record_type: RecordType | null
  deleted_at: string
  deleted_by: string | null
  reason: string | null
}

export type EraseReason = 'registered_in_error' | 'retention_expired' | 'legal_order'

export interface RetentionInfo {
  last_activity: string
  retention_until: string
  retention_years: number
  expired: boolean
  reasons: Record<EraseReason, string>
}

export interface RetentionReport {
  retention_years: number
  patients: { patient_id: string; full_name: string; last_activity: string; retention_until: string }[]
}
