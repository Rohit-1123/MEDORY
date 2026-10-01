import type {
  AuditEntry,
  DashboardStats,
  DataRequestRow,
  Me,
  StaffUser,
  DocumentAccess,
  DocumentMeta,
  MedicalRecord,
  Page,
  Patient,
  PatientDetail,
  PatientInput,
  PatientSummary,
  RecordPayload,
  TimelineFilter,
  TimelineItem,
} from '../types'

// Always same-origin, relative URLs: no localhost:8000, no CORS, no environment-specific config.
const BASE = '/api'

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

let csrfToken = ''
export const setCsrfToken = (t: string) => { csrfToken = t }

/** Lets the UI show "Connection unavailable" without every caller handling it. */
function reportNetwork(ok: boolean) {
  window.dispatchEvent(new CustomEvent('medory:network', { detail: ok }))
}

async function parse(res: Response): Promise<unknown> {
  if (res.status === 204) return undefined
  const text = await res.text()
  try {
    return text ? JSON.parse(text) : undefined
  } catch {
    return undefined
  }
}

function toError(status: number, body: unknown): ApiError {
  const b = (body ?? {}) as { error?: string; message?: string }
  // A dev proxy / gateway error has no JSON body: say what is actually wrong instead of "something went wrong".
  if (body === undefined && (status >= 500 || status === 404)) {
    return new ApiError(
      status,
      'SERVER_UNREACHABLE',
      "Can't reach the MEDORY server. Make sure the backend is running (npm run dev starts both), then try again.",
    )
  }
  return new ApiError(status, b.error ?? 'HTTP_ERROR', b.message ?? 'Something went wrong. Please try again.')
}

const AUTH_PATHS = ['/auth/login', '/auth/patient-login', '/auth/me', '/auth/logout']

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  const method = (init.method ?? 'GET').toUpperCase()
  const headers: Record<string, string> = { ...(init.body ? { 'Content-Type': 'application/json' } : {}) }
  if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken
  try {
    res = await fetch(BASE + path, { ...init, headers, credentials: 'same-origin' })
  } catch {
    reportNetwork(false)
    throw new ApiError(0, 'NETWORK_ERROR', 'Connection unavailable. Check your network and try again.')
  }
  reportNetwork(true)
  const body = await parse(res)
  if (res.status === 401 && !AUTH_PATHS.includes(path)) {
    window.dispatchEvent(new CustomEvent('medory:unauthorized'))
  }
  if (!res.ok) throw toError(res.status, body)
  return body as T
}

const json = (method: string, data: unknown): RequestInit => ({ method, body: JSON.stringify(data) })
const qs = (params: Record<string, string | number | undefined>) =>
  new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]),
  ).toString()

export const api = {
  // patients
  searchPatients: (q: string) => request<Page<PatientSummary>>(`/patients/search?${qs({ q })}`),
  listPatients: (page = 1, limit = 20) => request<Page<PatientSummary>>(`/patients?${qs({ page, limit })}`),
  getPatient: (id: string) => request<PatientDetail>(`/patients/${encodeURIComponent(id)}`),
  createPatient: (data: PatientInput & { consent_confirmed: boolean }) => request<Patient>('/patients', json('POST', data)),
  updatePatient: (id: string, data: PatientInput) =>
    request<Patient>(`/patients/${encodeURIComponent(id)}`, json('PUT', data)),
  deletePatient: (id: string) => request<void>(`/patients/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // timeline & records
  timeline: (id: string, filter: TimelineFilter, page: number, limit = 25) =>
    request<Page<TimelineItem>>(`/patients/${encodeURIComponent(id)}/timeline?${qs({ filter, page, limit })}`),
  recentRecords: (limit = 30) => request<TimelineItem[]>(`/records?${qs({ limit })}`),
  getRecord: (id: number) => request<MedicalRecord>(`/records/${id}`),
  createRecord: (data: RecordPayload) => request<MedicalRecord>('/records', json('POST', data)),
  updateRecord: (id: number, data: RecordPayload) => request<MedicalRecord>(`/records/${id}`, json('PUT', data)),
  deleteRecord: (id: number) => request<void>(`/records/${id}`, { method: 'DELETE' }),

  // documents
  patientDocuments: (id: string) => request<DocumentMeta[]>(`/patients/${encodeURIComponent(id)}/documents`),
  getDocument: (id: number) => request<DocumentAccess>(`/documents/${id}`),
  deleteDocument: (id: number) => request<void>(`/documents/${id}`, { method: 'DELETE' }),

  // dashboard
  dashboard: () => request<DashboardStats>('/dashboard/stats'),

  // auth
  me: () => request<Me>('/auth/me'),
  login: (email: string, password: string) => request<Me>('/auth/login', json('POST', { email, password })),
  patientLogin: (patient_id: string, date_of_birth: string, phone_last4: string) =>
    request<Me>('/auth/patient-login', json('POST', { patient_id, date_of_birth, phone_last4 })),
  demoLogin: (kind: 'staff' | 'patient') => request<Me>('/auth/demo', json('POST', { kind })),
  register: (name: string, email: string, password: string) =>
    request<{ status: string; message: string }>('/auth/register', json('POST', { name, email, password })),
  logout: () => request<Me>('/auth/logout', { method: 'POST' }),
  changePassword: (current_password: string, new_password: string) =>
    request<{ ok: boolean }>('/auth/change-password', json('POST', { current_password, new_password })),

  // patient rights
  requestData: (kind: 'correction' | 'deletion', message: string) =>
    request<{ id: number }>('/me/requests', json('POST', { kind, message })),

  // admin
  users: () => request<StaffUser[]>('/admin/users'),
  createUser: (d: { name: string; email: string; role: string; password: string }) =>
    request<StaffUser>('/admin/users', json('POST', d)),
  updateUser: (id: number, d: { name?: string; role?: string; is_active?: boolean }) =>
    request<StaffUser>(`/admin/users/${id}`, json('PATCH', d)),
  resetPassword: (id: number, new_password: string) =>
    request<void>(`/admin/users/${id}/reset-password`, json('POST', { new_password })),
  audit: (params: { before_id?: number; action?: string; patient_id?: string; failures_only?: boolean }) =>
    request<AuditEntry[]>(`/admin/audit?${qs({ limit: 50, ...params, failures_only: params.failures_only ? 'true' : undefined })}`),
  dataRequests: (status?: string) => request<DataRequestRow[]>(`/admin/data-requests?${qs({ status })}`),
  resolveDataRequest: (id: number) => request<DataRequestRow>(`/admin/data-requests/${id}/resolve`, { method: 'POST' }),
}

export interface UploadFields {
  patient_id: string
  document_name: string
  document_type: string
  record_id?: number
  record_date?: string
  description?: string
}

/** XHR (not fetch) so we can report upload progress. */
export function uploadDocument(
  file: File,
  fields: UploadFields,
  onProgress?: (fraction: number) => void,
): Promise<DocumentMeta> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    Object.entries(fields).forEach(([k, v]) => v !== undefined && v !== '' && form.append(k, String(v)))
    form.append('file', file)

    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${BASE}/documents`)
    if (csrfToken) xhr.setRequestHeader('X-CSRF-Token', csrfToken)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
    xhr.onerror = () => {
      reportNetwork(false)
      reject(new ApiError(0, 'NETWORK_ERROR', 'Connection unavailable. Check your network and try again.'))
    }
    xhr.onload = () => {
      reportNetwork(true)
      let body: unknown
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        body = undefined
      }
      if (xhr.status === 401) window.dispatchEvent(new CustomEvent('medory:unauthorized'))
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as DocumentMeta)
      else reject(toError(xhr.status, body))
    }
    xhr.send(form)
  })
}

export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : 'Something went wrong. Please try again.'
