import type { RecordType, TimelineItem } from '../types'

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec']
const LONG_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

/** Parse a YYYY-MM-DD string without timezone shifts. */
function parts(iso: string): [number, number, number] {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return [y, m - 1, d]
}

export const cn = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(' ')

/** "29 Sept" */
export function shortDate(iso: string): string {
  const [, m, d] = parts(iso)
  return `${d} ${SHORT_MONTHS[m]}`
}
/** "29 Sept 2026" */
export function mediumDate(iso: string): string {
  const [y, m, d] = parts(iso)
  return `${d} ${SHORT_MONTHS[m]} ${y}`
}
/** "29 September 2026" */
export function longDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = parts(iso)
  return `${d} ${LONG_MONTHS[m]} ${y}`
}
/** "September 2026" */
export function monthLabel(iso: string): string {
  const [y, m] = parts(iso)
  return `${LONG_MONTHS[m]} ${y}`
}
export function dayNumber(iso: string): string {
  return String(parts(iso)[2])
}
export function shortMonth(iso: string): string {
  return SHORT_MONTHS[parts(iso)[1]]
}

/** Server timestamps are naive UTC: "29 Sept 2026, 14:05" in the viewer's local time. */
export function dateTime(iso: string): string {
  const d = new Date(iso.endsWith('Z') ? iso : iso + 'Z')
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** The day part of a server timestamp, in the viewer's time zone (mediumDate would show the UTC day). */
export const localDate = (iso: string) => dateTime(iso).split(',')[0]

/** "in 45 min", "in 3 h", "in 12 days" (for expiries). */
export function timeLeft(iso: string): string {
  const ms = new Date(iso.endsWith('Z') ? iso : iso + 'Z').getTime() - Date.now()
  if (ms <= 0) return 'expired'
  const min = Math.round(ms / 60_000)
  if (min < 60) return `in ${min} min`
  const h = Math.round(min / 60)
  return h < 48 ? `in ${h} h` : `in ${Math.round(h / 24)} days`
}

export function todayISO(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function groupByMonth(items: TimelineItem[]): { label: string; items: TimelineItem[] }[] {
  const groups: { label: string; items: TimelineItem[] }[] = []
  for (const item of items) {
    const label = monthLabel(item.record_date)
    const last = groups[groups.length - 1]
    if (last && last.label === label) last.items.push(item)
    else groups.push({ label, items: [item] })
  }
  return groups
}

/** Medication lists are free text: one per line (or comma / semicolon separated). */
export function splitList(text: string | null | undefined): string[] {
  return (text ?? '').split(/[\n;,]+/).map((s) => s.trim()).filter(Boolean)
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

export function mimeLabel(mime: string): string {
  return mime === 'application/pdf' ? 'PDF' : mime.startsWith('image/') ? 'Image' : 'File'
}

export const RECORD_LABELS: Record<RecordType, string> = {
  consultation: 'Consultation',
  prescription: 'Prescription',
  lab_report: 'Lab Report',
  admission: 'Admission',
  document: 'Document',
}

export const DOCUMENT_TYPES: { value: string; label: string }[] = [
  { value: 'lab_report', label: 'Lab report' },
  { value: 'prescription', label: 'Prescription' },
  { value: 'discharge_summary', label: 'Discharge summary' },
  { value: 'imaging', label: 'Imaging (X-ray, MRI, scan)' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'other', label: 'Other' },
]

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
export const DEPARTMENTS = [
  'General Medicine', 'Cardiology', 'Orthopaedics', 'Paediatrics', 'Gynaecology', 'Dermatology',
  'ENT', 'Neurology', 'Ophthalmology', 'Emergency', 'Radiology', 'Pathology',
]
