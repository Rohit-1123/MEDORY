import { AlertTriangle, SearchX } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { errorMessage } from '../services/api'
import { Button } from './ui'

export function EmptyState({
  icon: Icon, title, message, action,
}: { icon: LucideIcon; title: string; message: string; action?: ReactNode }) {
  return (
    <div className="animate-fade-in rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      <span className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-700">
        <Icon className="size-6" aria-hidden />
      </span>
      <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
      <p className="mx-auto mt-1 max-w-sm text-[15px] text-slate-600">{message}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}

export function ErrorState({
  error, onRetry, title = 'Something went wrong',
}: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-6 py-8 text-center">
      <AlertTriangle className="mx-auto mb-2 size-7 text-red-700" aria-hidden />
      <h3 className="text-lg font-semibold text-red-900">{title}</h3>
      <p className="mt-1 text-[15px] text-red-800">{errorMessage(error)}</p>
      {onRetry && (
        <Button variant="secondary" className="mt-4" onClick={onRetry}>Try Again</Button>
      )}
    </div>
  )
}

export function PatientNotFound({ query }: { query: string }) {
  return (
    <div className="animate-fade-in rounded-2xl border border-slate-200 bg-white px-6 py-8 text-center">
      <SearchX className="mx-auto mb-2 size-8 text-slate-500" aria-hidden />
      <h3 className="text-lg font-semibold text-slate-900">Patient Not Found</h3>
      <p className="mt-1 text-[15px] text-slate-600">We couldn&apos;t find a patient matching:</p>
      <p className="mt-1 break-all font-mono text-[15px] font-semibold text-slate-900">{query}</p>
      <p className="mt-4 text-sm font-medium text-slate-700">Try searching with:</p>
      <ul className="mt-1 text-[15px] text-slate-600">
        <li>Patient ID</li>
        <li>Full name</li>
        <li>Phone number</li>
      </ul>
    </div>
  )
}
