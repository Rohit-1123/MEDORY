import type {
  AccessLogEntry,
  AuditEntry,
  AuditVerify,
  BreakGlassEvent,
  CareGrant,
  Clinician,
  ConsentPurpose,
  Consents,
  DeletedItem,
  EraseReason,
  RecordVersion,
  RetentionInfo,
  RetentionReport,
  MfaChallenge,
  MyCareTeamMember,
  MyPatient,
  RecordType,
  ShareLink,
  SharedView,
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

/** On this machine the usual cause isn't the network: the dev servers were stopped while the page stayed open. */
const networkMessage = () =>
  ['localhost', '127.0.0.1'].includes(window.location.hostname)
    ? "Can't reach the MEDORY server. Start it again with `npm run dev` in the project folder, then reload this page."
    : 'Connection unavailable. Check your network and try again.'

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

const AUTH_PATHS = ['/auth/login', '/auth/login/mfa', '/auth/patient-login', '/auth/me', '/auth/logout', '/share/open', '/share/document']

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  const method = (init.method ?? 'GET').toUpperCase()
  const headers: Record<string, string> = { ...(init.body ? { 'Content-Type': 'application/json' } : {}) }
  if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken
  try {
    res = await fetch(BASE + path, { ...init, headers, credentials: 'same-origin' })
  } catch {
    reportNetwork(false)
    throw new ApiError(0, 'NETWORK_ERROR', networkMessage())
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
  deletePatient: (id: string, reason: EraseReason, note?: string) =>
    request<void>(`/patients/${encodeURIComponent(id)}?${qs({ reason, note: note || undefined })}`, { method: 'DELETE' }),
  patientRetention: (id: string) => request<RetentionInfo>(`/patients/${encodeURIComponent(id)}/retention`),

  // timeline & records
  timeline: (id: string, filter: TimelineFilter, page: number, limit = 25) =>
    request<Page<TimelineItem>>(`/patients/${encodeURIComponent(id)}/timeline?${qs({ filter, page, limit })}`),
  recentRecords: (limit = 30) => request<TimelineItem[]>(`/records?${qs({ limit })}`),
  getRecord: (id: number) => request<MedicalRecord>(`/records/${id}`),
  createRecord: (data: RecordPayload) => request<MedicalRecord>('/records', json('POST', data)),
  updateRecord: (id: number, data: RecordPayload) => request<MedicalRecord>(`/records/${id}`, json('PUT', data)),
  deleteRecord: (id: number, reason?: string) =>
    request<void>(`/records/${id}?${qs({ reason: reason || undefined })}`, { method: 'DELETE' }),
  recordVersions: (id: number) => request<RecordVersion[]>(`/records/${id}/versions`),

  // documents
  patientDocuments: (id: string) => request<DocumentMeta[]>(`/patients/${encodeURIComponent(id)}/documents`),
  getDocument: (id: number) => request<DocumentAccess>(`/documents/${id}`),
  deleteDocument: (id: number) => request<void>(`/documents/${id}`, { method: 'DELETE' }),

  // dashboard
  dashboard: () => request<DashboardStats>('/dashboard/stats'),

  // auth
  me: () => request<Me>('/auth/me'),
  login: (email: string, password: string) => request<Me | MfaChallenge>('/auth/login', json('POST', { email, password })),
  loginMfa: (ticket: string, code: string) => request<Me>('/auth/login/mfa', json('POST', { ticket, code })),
  mfaSetup: () => request<{ secret: string; otpauth_uri: string }>('/auth/mfa/setup', { method: 'POST' }),
  mfaEnable: (code: string) => request<Me>('/auth/mfa/enable', json('POST', { code })),
  mfaDisable: (password: string) => request<Me>('/auth/mfa/disable', json('POST', { password })),
  patientLogin: (patient_id: string, date_of_birth: string, phone_last4: string) =>
    request<Me>('/auth/patient-login', json('POST', { patient_id, date_of_birth, phone_last4 })),
  demoLogin: (kind: 'staff' | 'patient') => request<Me>('/auth/demo', json('POST', { kind })),
  register: (name: string, email: string, password: string) =>
    request<{ status: string; message: string }>('/auth/register', json('POST', { name, email, password })),
  logout: () => request<Me>('/auth/logout', { method: 'POST' }),
  changePassword: (current_password: string, new_password: string) =>
    request<{ ok: boolean }>('/auth/change-password', json('POST', { current_password, new_password })),

  // care team & emergency access
  careTeam: (pid: string) => request<CareGrant[]>(`/patients/${encodeURIComponent(pid)}/care-team`),
  assignCare: (pid: string, user_id: number, reason?: string, days?: number) =>
    request<CareGrant>(`/patients/${encodeURIComponent(pid)}/care-team`, json('POST', { user_id, reason: reason || undefined, days })),
  removeCare: (pid: string, grantId: number) =>
    request<void>(`/patients/${encodeURIComponent(pid)}/care-team/${grantId}`, { method: 'DELETE' }),
  breakGlass: (pid: string, reason: string) =>
    request<CareGrant>(`/patients/${encodeURIComponent(pid)}/break-glass`, json('POST', { reason })),
  myPatients: () => request<MyPatient[]>('/care/my-patients'),
  clinicians: () => request<Clinician[]>('/care/clinicians'),

  // consent (staff view)
  patientConsents: (pid: string) => request<Consents>(`/patients/${encodeURIComponent(pid)}/consents`),
  recordConsent: (pid: string, purpose: ConsentPurpose, action: 'grant' | 'withdraw') =>
    request<Consents>(`/patients/${encodeURIComponent(pid)}/consents`, json('POST', { purpose, action })),

  // patient rights
  requestData: (kind: 'correction' | 'deletion', message: string) =>
    request<{ id: number }>('/me/requests', json('POST', { kind, message })),
  myConsents: () => request<Consents>('/me/consents'),
  setMyConsent: (purpose: ConsentPurpose, action: 'grant' | 'withdraw') =>
    request<Consents>('/me/consents', json('POST', { purpose, action })),
  myShares: () => request<ShareLink[]>('/me/shares'),
  createShare: (d: { recipient?: string; hours: number; record_types: RecordType[] }) =>
    request<{ code: string; share: ShareLink }>('/me/shares', json('POST', d)),
  revokeShare: (id: number) => request<void>(`/me/shares/${id}`, { method: 'DELETE' }),
  myCareTeam: () => request<MyCareTeamMember[]>('/me/care-team'),
  myAccessLog: (before_id?: number) => request<AccessLogEntry[]>(`/me/access-log?${qs({ before_id })}`),

  // outside clinician with a share code (no account)
  openShare: (code: string) => request<SharedView>('/share/open', json('POST', { code })),
  sharedDocument: async (code: string, document_id: number): Promise<Blob> => {
    const res = await fetch(`${BASE}/share/document`, {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, document_id }),
    })
    if (!res.ok) throw toError(res.status, await parse(res))
    return res.blob()
  },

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
  resetMfa: (id: number) => request<void>(`/admin/users/${id}/reset-mfa`, { method: 'POST' }),
  deletedItems: () => request<DeletedItem[]>('/admin/deleted'),
  restoreItem: (kind: DeletedItem['kind'], id: number) =>
    request<void>(`/admin/deleted/${kind}/${id}/restore`, { method: 'POST' }),
  retentionReport: () => request<RetentionReport>('/admin/retention'),
  verifyAudit: () => request<AuditVerify>('/admin/audit/verify'),
  breakGlassEvents: (pending: boolean) => request<BreakGlassEvent[]>(`/admin/break-glass?${qs({ pending: String(pending) })}`),
  reviewBreakGlass: (id: number, outcome: 'justified' | 'concern', note?: string) =>
    request<BreakGlassEvent>(`/admin/break-glass/${id}/review`, json('POST', { outcome, note: note || undefined })),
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
      reject(new ApiError(0, 'NETWORK_ERROR', networkMessage()))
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
