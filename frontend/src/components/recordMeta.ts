import { BedDouble, FileText, FlaskConical, Pill, Stethoscope } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { RecordType } from '../types'

/** Record-type colours are identity, not status: green/amber/red are reserved for clinical meaning. */
export const RECORD_META: Record<RecordType, { label: string; icon: LucideIcon; chip: string; dot: string }> = {
  consultation: { label: 'Consultation', icon: Stethoscope, chip: 'bg-brand-50 text-brand-800', dot: 'bg-brand-600' },
  prescription: { label: 'Prescription', icon: Pill, chip: 'bg-mint-50 text-mint-700', dot: 'bg-mint-600' },
  lab_report: { label: 'Lab Report', icon: FlaskConical, chip: 'bg-indigo-50 text-indigo-800', dot: 'bg-indigo-600' },
  admission: { label: 'Admission', icon: BedDouble, chip: 'bg-slate-200 text-slate-800', dot: 'bg-slate-600' },
  document: { label: 'Document', icon: FileText, chip: 'bg-slate-100 text-slate-700', dot: 'bg-slate-500' },
}
