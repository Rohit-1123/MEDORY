import { History } from 'lucide-react'
import { useState } from 'react'
import { useAsync } from '../hooks/useAsync'
import { api, errorMessage } from '../services/api'
import type { RecordVersion } from '../types'
import { dateTime, formatBytes } from '../utils/format'
import { RecordDetail } from './RecordDetail'
import { Badge, Card, SectionTitle } from './ui'

const ACTION: Record<RecordVersion['action'], { label: string; tone: 'slate' | 'red' | 'green' }> = {
  update: { label: 'Amended', tone: 'slate' },
  delete: { label: 'Deleted', tone: 'red' },
  restore: { label: 'Restored', tone: 'green' },
}

/** Amendment history: every earlier version of the record, who changed it, when and why. */
export function RecordHistory({ recordId, reloadKey = 0 }: { recordId: number; reloadKey?: number }) {
  const { data, error } = useAsync(() => api.recordVersions(recordId), [recordId, reloadKey])
  const [open, setOpen] = useState<number | null>(null)
  if (error) return <p className="text-[14px] text-red-700">{errorMessage(error)}</p>
  if (!data || data.length === 0) return null
  return (
    <Card>
      <SectionTitle><span className="flex items-center gap-2"><History className="size-5 text-slate-500" aria-hidden />History ({data.length})</span></SectionTitle>
      <ul className="divide-y divide-slate-100">
        {data.map((v) => (
          <li key={v.version} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[15px] text-slate-900">
                <Badge tone={ACTION[v.action].tone}>{ACTION[v.action].label}</Badge> <span className="font-medium">{v.by}</span>
                <span className="text-slate-500"> · {dateTime(v.at)}</span>
              </p>
              <button type="button" className="text-[14px] font-semibold text-brand-700 underline" onClick={() => setOpen(open === v.version ? null : v.version)}>
                {open === v.version ? 'Hide' : 'Show'} version {v.version}
              </button>
            </div>
            {v.reason && <p className="mt-1 text-[14px] text-slate-700">“{v.reason}”</p>}
            {open === v.version && (
              <div className="mt-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-2">
                <p className="px-2 pb-2 text-[13px] font-semibold uppercase tracking-wide text-slate-500">As it was before this change</p>
                <RecordDetail record={{ ...v.snapshot, patient_name: null }} renderFiles={(docs) => (
                  <ul className="space-y-1 text-[14px] text-slate-700">{docs.map((d) => <li key={d.id}>{d.document_name} · {formatBytes(d.file_size)}</li>)}</ul>
                )} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}
