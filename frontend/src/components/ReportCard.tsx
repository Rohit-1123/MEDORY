import { ChevronRight, FlaskConical, Paperclip } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { TimelineItem } from '../types'
import { mediumDate } from '../utils/format'

export function ReportCard({ item, to }: { item: TimelineItem; to: string }) {
  return (
    <Link
      to={to}
      className="flex min-h-[76px] items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-200"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-700" aria-hidden>
        <FlaskConical className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-semibold text-slate-900">{item.title}</span>
        <span className="block text-[15px] text-slate-700">{mediumDate(item.record_date)}</span>
        {item.summary && item.summary !== item.title && <span className="block truncate text-[14px] text-slate-600">{item.summary}</span>}
        {item.document_count > 0 && (
          <span className="mt-0.5 inline-flex items-center gap-1 text-[13px] font-medium text-slate-600">
            <Paperclip className="size-3.5" aria-hidden />Original report attached
          </span>
        )}
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
    </Link>
  )
}
