import { ChevronRight, Pill } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { TimelineItem } from '../types'
import { mediumDate } from '../utils/format'

export function PrescriptionCard({ item, to }: { item: TimelineItem; to: string }) {
  return (
    <Link
      to={to}
      className="flex min-h-[76px] items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-200"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-mint-50 text-mint-700" aria-hidden>
        <Pill className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-semibold text-slate-900">{mediumDate(item.record_date)}</span>
        <span className="block text-[15px] text-slate-700">{item.doctor_name ?? 'Doctor not recorded'}</span>
        <span className="block text-[14px] text-slate-600">
          {item.medicine_count} {item.medicine_count === 1 ? 'Medicine' : 'Medicines'}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1 text-[15px] font-semibold text-brand-700">
        View Prescription<ChevronRight className="size-4" aria-hidden />
      </span>
    </Link>
  )
}
